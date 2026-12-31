import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRealMapRoute,
  extractDivergingSideStreetsFromPolylines,
  extractRealWorldTrackData,
  searchRealMapPlaces,
  type FetchLike,
} from './realMapExtractor';
import {
  classifyRealRoadSurface,
  cleanRealRouteLatLonPoints,
  computeRealWorldTrackStats,
  detectRouteBacktracking,
  estimateRoadWidthM,
  isBuildingClearOfRoute,
  latLonToLocalXZ,
  removeServiceRoadUTurnDetours,
  smoothElevations,
} from './realMapMath';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function encodePolyline(coords: Array<{ lat: number; lon: number }>, precision = 6): string {
  const factor = Math.pow(10, precision);
  let lastLat = 0;
  let lastLon = 0;
  let out = '';

  const encodeVal = (v: number) => {
    let sgn = v < 0 ? ~(v << 1) : v << 1;
    while (sgn >= 0x20) {
      out += String.fromCharCode((0x20 | (sgn & 0x1f)) + 63);
      sgn >>= 5;
    }
    out += String.fromCharCode(sgn + 63);
  };

  for (const c of coords) {
    const lat = Math.round(c.lat * factor);
    const lon = Math.round(c.lon * factor);
    encodeVal(lat - lastLat);
    encodeVal(lon - lastLon);
    lastLat = lat;
    lastLon = lon;
  }
  return out;
}

test('estimateRoadWidthM applies >= 1.35x scaling with 8.5m absolute floor and 10-13m main avenues', () => {
  const narrowUrban = estimateRoadWidthM({
    roadClass: 'residential',
    roadUse: 'road',
    laneCount: 1,
    widthMode: 'real_125',
    fixedWidthM: 11,
  });
  assert.equal(narrowUrban.rawWidthM, 5.0);
  assert.equal(narrowUrban.scaledWidthM, 8.5);

  const narrowPrimary = estimateRoadWidthM({
    roadClass: 'primary',
    roadUse: 'road',
    laneCount: 1,
    widthMode: 'real_125',
    fixedWidthM: 11,
  });
  assert.ok(narrowPrimary.scaledWidthM >= 10.2 && narrowPrimary.scaledWidthM <= 13.0);

  const twoLaneSecondary = estimateRoadWidthM({
    roadClass: 'secondary',
    roadUse: 'road',
    laneCount: 2,
    widthMode: 'real_125',
    fixedWidthM: 11,
  });
  assert.equal(twoLaneSecondary.rawWidthM, 6.5);
  assert.equal(twoLaneSecondary.scaledWidthM, 10.2);

  const threeLaneMotorway = estimateRoadWidthM({
    roadClass: 'motorway',
    roadUse: 'road',
    laneCount: 3,
    widthMode: 'real_125',
    fixedWidthM: 11,
  });
  assert.equal(threeLaneMotorway.rawWidthM, 11.25);
  assert.equal(threeLaneMotorway.scaledWidthM, 13.0);

  const fixed = estimateRoadWidthM({
    roadClass: 'motorway',
    roadUse: 'road',
    laneCount: 3,
    widthMode: 'fixed',
    fixedWidthM: 12,
  });
  assert.equal(fixed.scaledWidthM, 12);

  const fixedFloored = estimateRoadWidthM({
    roadClass: 'residential',
    roadUse: 'road',
    laneCount: 1,
    widthMode: 'fixed',
    fixedWidthM: 6,
  });
  assert.equal(fixedFloored.scaledWidthM, 8.5);
});

test('classifyRealRoadSurface maps gravel and unpaved OSM tags and respects manual overrides', () => {
  for (const tag of ['compacted', 'gravel', 'fine_gravel', 'pebblestone']) {
    assert.equal(
      classifyRealRoadSurface({
        osmSurface: tag,
        roadUse: 'road',
        roadClass: 'unclassified',
        preference: 'auto_osm',
      }),
      'gravel'
    );
  }
  for (const tag of ['dirt', 'unpaved', 'earth', 'mud']) {
    assert.equal(
      classifyRealRoadSurface({
        osmSurface: tag,
        roadUse: 'road',
        roadClass: 'unclassified',
        preference: 'auto_osm',
      }),
      'dirt_mud'
    );
  }
  assert.equal(
    classifyRealRoadSurface({
      osmSurface: 'paved',
      roadUse: 'track',
      roadClass: 'service_other',
      preference: 'auto_osm',
    }),
    'dirt_mud'
  );
  assert.equal(
    classifyRealRoadSurface({
      osmSurface: 'gravel',
      roadUse: 'track',
      roadClass: 'unclassified',
      preference: 'asphalt',
    }),
    'dry_asphalt'
  );
  assert.equal(
    classifyRealRoadSurface({
      osmSurface: 'asphalt',
      roadUse: 'road',
      roadClass: 'primary',
      preference: 'dirt',
    }),
    'dirt_mud'
  );
});

test('smoothElevations damps DEM stair-steps and V-kinks while keeping genuine elevation climb', () => {
  const coords = Array.from({ length: 24 }, (_, i) => ({
    lat: 46.5 + i * 0.00018, // ~20m spacing
    lon: 10.45,
  }));
  // Combine steady climb with a 30m DEM stair-step & sharp V-kink spike at index 10
  const raw = coords.map((_, i) => 1000 + Math.floor(i / 3) * 12 + (i === 10 ? 18 : 0));
  const smoothed = smoothElevations(raw, coords, false);
  assert.ok(smoothed[10] < raw[10] - 4, 'V-kink spike should be strongly damped');
  assert.ok(smoothed[smoothed.length - 1] > smoothed[0] + 55, 'Overall climb must be preserved');

  // Verify zero sharp slope reversals / V-elbows remain along interior climb
  for (let i = 1; i < smoothed.length - 1; i++) {
    const sPrev = (smoothed[i] - smoothed[i - 1]) / 20;
    const sNext = (smoothed[i + 1] - smoothed[i]) / 20;
    assert.ok(
      Math.abs(sNext - sPrev) < 0.06,
      `Slope delta at idx=${i} too sharp: ${sPrev.toFixed(4)} -> ${sNext.toFixed(4)}`
    );
  }
});

test('detectRouteBacktracking flags 180-deg dead-end U-turns without false positives on 90-deg turns', () => {
  const cleanCorner = [
    { lat: 43.7295, lon: 7.42 },
    { lat: 43.73, lon: 7.42 },
    { lat: 43.7305, lon: 7.42 },
    { lat: 43.7305, lon: 7.4207 },
  ];
  assert.equal(detectRouteBacktracking(cleanCorner).hasBacktrack, false);

  const deadEndTurnaround = [
    { lat: 43.7295, lon: 7.42 },
    { lat: 43.73, lon: 7.42 },
    { lat: 43.7306, lon: 7.42 },
    { lat: 43.73, lon: 7.42001 },
  ];
  const res = detectRouteBacktracking(deadEndTurnaround);
  assert.equal(res.hasBacktrack, true);
  assert.deepEqual(res.backtrackIndices, [2]);
});

test('isBuildingClearOfRoute removes buildings intersecting road corridor and keeps roadside ones', () => {
  const routeXZ = [
    { x: 0, z: 0, widthM: 10 },
    { x: 0, z: -100, widthM: 10 },
  ];
  const overlapping = {
    centroidX: 2.5,
    centroidZ: -40,
    pointsXZ: [
      { x: 1, z: -42 },
      { x: 4, z: -42 },
      { x: 4, z: -38 },
      { x: 1, z: -38 },
    ],
  };
  assert.equal(isBuildingClearOfRoute(overlapping, routeXZ, 1.5), false);

  const roadside = {
    centroidX: 16,
    centroidZ: -40,
    pointsXZ: [
      { x: 13, z: -43 },
      { x: 19, z: -43 },
      { x: 19, z: -37 },
      { x: 13, z: -37 },
    ],
  };
  assert.equal(isBuildingClearOfRoute(roadside, routeXZ, 1.5), true);
});

test('searchRealMapPlaces uses Photon first and falls back to Open-Meteo Geocoding on failure', async () => {
  const photonMock: FetchLike = async (url) => {
    const s = String(url);
    assert.ok(s.includes('photon.komoot.io'));
    return jsonResponse({
      features: [
        {
          geometry: { coordinates: [11.716, 44.343] },
          properties: {
            osm_id: 101,
            name: 'Autodromo Enzo e Dino Ferrari',
            city: 'Imola',
            country: 'Italia',
          },
        },
      ],
    });
  };
  const photonRes = await searchRealMapPlaces('Imola', photonMock);
  assert.equal(photonRes.length, 1);
  assert.equal(photonRes[0].source, 'photon');
  assert.equal(photonRes[0].label, 'Autodromo Enzo e Dino Ferrari');

  const fallbackMock: FetchLike = async (url) => {
    const s = String(url);
    if (s.includes('photon.komoot.io')) {
      return new Response('unavailable', { status: 503 });
    }
    assert.ok(s.includes('geocoding-api.open-meteo.com'));
    return jsonResponse({
      results: [
        {
          id: 99,
          name: 'Passo dello Stelvio',
          latitude: 46.5286,
          longitude: 10.453,
          admin1: 'Lombardia',
          country: 'Italia',
        },
      ],
    });
  };
  const omRes = await searchRealMapPlaces('Stelvio', fallbackMock);
  assert.equal(omRes.length, 1);
  assert.equal(omRes[0].source, 'open_meteo');
  assert.equal(omRes[0].label, 'Passo dello Stelvio');
});

test('computeRealMapRoute uses Valhalla primary ignoring one-ways/restrictions and falls back to OSRM', async () => {
  const waypoints = [
    { id: 'a', lat: 43.7347, lon: 7.4205, label: 'A' },
    { id: 'b', lat: 43.739, lon: 7.426, label: 'B' },
    { id: 'c', lat: 43.735, lon: 7.43, label: 'C' },
  ];

  // 1. Primary: Valhalla /route with ignore_oneways: true, ignore_restrictions: true, service_penalty: 2000, alley_factor: 5
  let valhallaBody: Record<string, unknown> | null = null;
  let osrmCalled = false;
  const primaryValhallaFetch: FetchLike = async (url, init) => {
    const s = String(url);
    if (s.includes('valhalla1.openstreetmap.de/route')) {
      valhallaBody = JSON.parse(String(init?.body ?? '{}'));
      const valCoords = [
        { lat: 43.7347, lon: 7.4205 },
        { lat: 43.739, lon: 7.426 },
        { lat: 43.735, lon: 7.43 },
        { lat: 43.73475, lon: 7.42055 },
      ];
      return jsonResponse({
        trip: {
          summary: { length: 2.1 },
          legs: [
            {
              shape: encodePolyline(valCoords, 6),
              maneuvers: [{ street_names: ['Via Simone Martini'], begin_shape_index: 0 }],
            },
          ],
        },
      });
    }
    if (s.includes('router.project-osrm.org')) {
      osrmCalled = true;
    }
    return new Response('not found', { status: 404 });
  };

  const valRoute = await computeRealMapRoute(waypoints, 'loop_gp', primaryValhallaFetch);
  assert.equal(valRoute.provider, 'valhalla');
  assert.equal(osrmCalled, false, 'OSRM must not be called when Valhalla succeeds');
  assert.equal(valRoute.isClosedLoop, true);
  assert.equal(valRoute.warnings.length, 0);
  assert.ok(valhallaBody);
  assert.equal(
    (valhallaBody as Record<string, unknown>).exclude_locations,
    undefined,
    'Clean initial Valhalla request must not pass exclude_locations'
  );
  const firstLoc = ((valhallaBody as Record<string, unknown>).locations as Array<Record<string, unknown>>)[0];
  assert.equal(typeof firstLoc.heading, 'number');
  const costingOpts = (valhallaBody as Record<string, unknown>).costing_options as {
    auto?: {
      ignore_oneways?: boolean;
      ignore_restrictions?: boolean;
      service_penalty?: number;
      alley_factor?: number;
    };
  };
  assert.equal(costingOpts?.auto?.ignore_oneways, true);
  assert.equal(costingOpts?.auto?.ignore_restrictions, true);
  assert.equal(costingOpts?.auto?.service_penalty, 2000);
  assert.equal(costingOpts?.auto?.alley_factor, 5);

  // 2. Fallback: when Valhalla fails, OSRM handles routing cleanly
  let osrmUrlSeen = '';
  const fallbackOsrmFetch: FetchLike = async (url) => {
    const s = String(url);
    if (s.includes('valhalla1.openstreetmap.de/route')) {
      return new Response('server error', { status: 503 });
    }
    osrmUrlSeen = s;
    return jsonResponse({
      code: 'Ok',
      routes: [
        {
          distance: 1850,
          geometry: {
            coordinates: [
              [7.4205, 43.7347],
              [7.423, 43.737],
              [7.426, 43.739],
              [7.43, 43.735],
              [7.42055, 43.73475],
            ],
          },
          legs: [
            {
              steps: [
                {
                  name: 'Boulevard Albert 1er',
                  geometry: { coordinates: [[7.4205, 43.7347], [7.423, 43.737]] },
                },
              ],
            },
          ],
        },
      ],
    });
  };
  const fallbackRoute = await computeRealMapRoute(waypoints, 'loop_gp', fallbackOsrmFetch);
  assert.ok(osrmUrlSeen.includes('continue_straight=true'));
  assert.equal(fallbackRoute.provider, 'osrm');
  assert.equal(fallbackRoute.isClosedLoop, true);
  assert.equal(fallbackRoute.warnings.length, 0);
});

test('extractRealWorldTrackData batches Open-Meteo Elevation <= 80 points and merges Valhalla/Weather/Stats', async () => {
  // Build a > 95 point route so resampling produces > 80 points and triggers >= 2 elevation batches
  const osrmCoords: Array<[number, number]> = [];
  for (let i = 0; i <= 110; i++) {
    const lon = 10.44 + i * 0.00025;
    const lat = 46.525 + Math.sin(i * 0.08) * 0.0012;
    osrmCoords.push([lon, lat]);
  }

  const elevationBatchLengths: number[] = [];
  const mockFetch: FetchLike = async (url) => {
    const s = String(url);
    if (s.includes('router.project-osrm.org')) {
      return jsonResponse({
        code: 'Ok',
        routes: [
          {
            distance: 2450,
            geometry: { coordinates: osrmCoords },
            legs: [
              {
                steps: [
                  {
                    name: 'SS38 dello Stelvio',
                    geometry: { coordinates: osrmCoords.slice(0, 20) },
                  },
                ],
              },
            ],
          },
        ],
      });
    }
    if (s.includes('valhalla1.openstreetmap.de/trace_attributes')) {
      const matchedPoints = Array.from({ length: 111 }, (_, idx) => ({
        edge_index: idx < 60 ? 0 : 1,
      }));
      return jsonResponse({
        edges: [
          {
            road_class: 'secondary',
            surface: 'paved_smooth',
            use: 'road',
            lane_count: 2,
            bridge: false,
            tunnel: false,
            names: ['SS38 dello Stelvio'],
          },
          {
            road_class: 'unclassified',
            surface: 'gravel',
            use: 'track',
            lane_count: 1,
            bridge: true,
            tunnel: false,
            names: ['Strada Bianca Monte'],
          },
        ],
        matched_points: matchedPoints,
      });
    }
    if (s.includes('api.open-meteo.com/v1/elevation')) {
      const parsed = new URL(s);
      const latCount = (parsed.searchParams.get('latitude') ?? '').split(',').filter(Boolean).length;
      elevationBatchLengths.push(latCount);
      return jsonResponse({
        elevation: Array.from({ length: latCount }, (_, i) => 1850 + i * 1.5),
      });
    }
    if (s.includes('api.open-meteo.com/v1/forecast')) {
      return jsonResponse({
        current: {
          temperature_2m: 14.2,
          weather_code: 2,
          wind_speed_10m: 16,
          wind_direction_10m: 225,
          is_day: 1,
        },
      });
    }
    if (s.includes('tiles.openfreemap.org/planet')) {
      if (s.endsWith('/planet')) {
        return jsonResponse({
          tiles: ['https://tiles.openfreemap.org/planet/test_v1/{z}/{x}/{y}.pbf'],
        });
      }
      return new Response('', { status: 404 });
    }
    return new Response('', { status: 404 });
  };

  const extracted = await extractRealWorldTrackData({
    waypoints: [
      { id: 'wp1', lat: osrmCoords[0][1], lon: osrmCoords[0][0], label: 'A' },
      { id: 'wp2', lat: osrmCoords[110][1], lon: osrmCoords[110][0], label: 'B' },
    ],
    config: {
      name: 'Test Stelvio Reale',
      scenario: 'rally',
      topology: 'point_to_point',
      widthMode: 'real_125',
      fixedWidthM: 11,
      surfacePref: 'auto_osm',
    },
    fetchImpl: mockFetch,
  });

  assert.ok(elevationBatchLengths.length >= 2, 'Expected >= 2 elevation batches for >80 points');
  for (const len of elevationBatchLengths) {
    assert.ok(len <= 80 && len > 0, `Elevation batch size ${len} exceeded 80`);
  }

  assert.equal(extracted.config.name, 'Test Stelvio Reale');
  assert.ok(extracted.points.length > 80);
  assert.ok(extracted.points.some((p) => p.surface === 'dry_asphalt'));
  assert.ok(extracted.points.some((p) => p.surface === 'gravel'));
  assert.ok(extracted.points.some((p) => p.isBridge));
  assert.ok(extracted.stats.totalLengthM > 1500);
  assert.ok(extracted.stats.elevationGainM > 50);
  assert.equal(extracted.weather?.temperatureC, 14.2);
  assert.equal(extracted.weather?.weatherLabel, 'Parzialmente Nuvoloso');

  // Verify tangent plane projection preserves orientation (+X east, -Z north)
  const north = latLonToLocalXZ(46.526, 10.44, 46.525, 10.44);
  assert.ok(north.z < 0 && Math.abs(north.x) < 1e-6);

  // Verify stats helper handles empty points safely
  const emptyStats = computeRealWorldTrackStats({
    points: [],
    buildingCount: 0,
    waterCount: 0,
    isClosedLoop: false,
    closureDistanceM: 0,
  });
  assert.equal(emptyStats.totalLengthM, 0);
});

test('cleanRealRouteLatLonPoints removes <5m points and >145deg micro-zigzag reversals while keeping smooth turns', () => {
  const dirty = [
    { lat: 43.3188, lon: 11.3308 },
    { lat: 43.3191, lon: 11.3308 }, // ~33m north
    { lat: 43.319115, lon: 11.330805 }, // ~1.7m duplicate (< 5m)
    { lat: 43.3195, lon: 11.3308 }, // ~44m north
    { lat: 43.31925, lon: 11.33082 }, // ~28m south reversal spike (> 145deg!)
    { lat: 43.3199, lon: 11.3308 }, // north again
    { lat: 43.3202, lon: 11.3312 }, // northeast smooth 45deg turn
  ];
  const cleaned = cleanRealRouteLatLonPoints(dirty, false, 5.0, 145);
  assert.equal(cleaned.length, 5, `Expected 5 clean points, got ${cleaned.length}`);
  assert.deepEqual(cleaned[0], dirty[0]);
  assert.deepEqual(cleaned[cleaned.length - 1], dirty[dirty.length - 1]);
  // Reversal spike (dirty[4]) and <5m duplicate (dirty[2]) must both be absent
  assert.ok(!cleaned.includes(dirty[2]));
  assert.ok(!cleaned.includes(dirty[4]));
});

test('Step 2.1-ter: removeServiceRoadUTurnDetours cuts <65m parking/service U-turn spurs while preserving true 180-deg mountain hairpins', () => {
  // 1. Main road going East (lat=43.735), dipping 22m north into a parking spur (total arc ~48m, return dist ~4m) and continuing East
  const parkingRoute = [
    { lat: 43.735, lon: 7.4200 },
    { lat: 43.735, lon: 7.4205 },
    { lat: 43.735, lon: 7.4210 },   // entry i (east)
    { lat: 43.7352, lon: 7.42102 }, // +22m north into parking aisle
    { lat: 43.73501, lon: 7.42105 }, // ~4m east of entry, back on main road
    { lat: 43.735, lon: 7.4216 },
    { lat: 43.735, lon: 7.4222 },
  ];
  const cleanedParking = removeServiceRoadUTurnDetours(parkingRoute, false);
  assert.equal(cleanedParking.length, 6, 'Parking spur vertex should be excised');
  assert.ok(!cleanedParking.some((p) => p.lat > 43.7351));

  // 2. Genuine mountain hairpin: road goes East (-70m to 0), turns 180 deg onto upper switchback lane 10m north, and continues West (-70m)
  const mountainHairpin = [
    { lat: 46.5280, lon: 10.4500 },
    { lat: 46.5280, lon: 10.4506 },
    { lat: 46.5280, lon: 10.4510 },
    { lat: 46.528045, lon: 10.45115 },
    { lat: 46.52809, lon: 10.4510 },
    { lat: 46.52809, lon: 10.4506 },
    { lat: 46.52809, lon: 10.4500 },
  ];
  const preservedHairpin = removeServiceRoadUTurnDetours(mountainHairpin, false);
  assert.equal(
    preservedHairpin.length,
    mountainHairpin.length,
    'True 180-deg mountain switchback hairpin must NOT be truncated'
  );
});

test('smoothElevations bridges >100m straight gaps without cliff steps and clamps closed-loop wrap grade', () => {
  // Simulate Siena's 135m straight gap (points 7->8) separating two plateaus with a 15m DEM step
  const coords = [
    ...Array.from({ length: 8 }, (_, i) => ({ lat: 43.318 + i * 0.00006, lon: 11.33 })),
    ...Array.from({ length: 8 }, (_, i) => ({ lat: 43.3197 + i * 0.00006, lon: 11.33 })),
  ];
  const raw = coords.map((_, i) => (i < 8 ? 328.8 : 343.8));
  const smoothed = smoothElevations(raw, coords, false);

  // Adjacent dense points near both sides of the 135m gap must transition smoothly (no hard step stuck flat)
  assert.ok(smoothed[7] > raw[7] + 1.0, `Expected pre-gap point to lift smoothly, got ${smoothed[7]}`);
  assert.ok(smoothed[8] < raw[8] - 1.0, `Expected post-gap point to ease smoothly, got ${smoothed[8]}`);

  // Also test closed loop with sharp 30m jump at end->start wraparound
  const loopCoords = Array.from({ length: 24 }, (_, i) => {
    const ang = (i / 24) * Math.PI * 2;
    return { lat: 43.32 + Math.sin(ang) * 0.001, lon: 11.33 + Math.cos(ang) * 0.0013 };
  });
  const loopRaw = loopCoords.map((_, i) => 300 + (i / 23) * 35);
  const loopSmoothed = smoothElevations(loopRaw, loopCoords, true);
  const closeDy = Math.abs(loopSmoothed[0] - loopSmoothed[loopSmoothed.length - 1]);
  assert.ok(closeDy < 5.0, `Expected smooth closed-loop wraparound elevation delta, got ${closeDy.toFixed(2)}m`);
});

test('Step 2.2-quater B: extractDivergingSideStreetsFromPolylines keeps diverging stubs, ignores parallel duplicates, deduplicates, and caps count', () => {
  // Main route heading straight north along x = 0 from z = 0 to z = -220
  const routeXZ = Array.from({ length: 23 }, (_, i) => ({
    x: 0,
    z: -i * 10,
    widthM: 10,
  }));

  const lines = [
    // 1. Perpendicular cross road at z = -80 extending both east (+95m) and west (-95m)
    {
      id: 'cross_80',
      pointsXZ: [
        { x: -95, z: -80 },
        { x: -30, z: -80 },
        { x: 0, z: -80 },
        { x: 30, z: -80 },
        { x: 95, z: -80 },
      ],
      roadClass: 'secondary',
      surface: 'dry_asphalt' as const,
      widthM: 6.5,
    },
    // 2. Duplicate near-same junction at z = -86 heading east (should deduplicate)
    {
      id: 'dup_86_east',
      pointsXZ: [
        { x: 0, z: -86 },
        { x: 75, z: -86 },
      ],
      roadClass: 'residential',
      surface: 'dry_asphalt' as const,
      widthM: 5.0,
    },
    // 3. Parallel duplicate carriageway hugging main route at x = 6 (should be rejected)
    {
      id: 'parallel_dup',
      pointsXZ: [
        { x: 6, z: -10 },
        { x: 6, z: -120 },
        { x: 6, z: -210 },
      ],
      roadClass: 'primary',
      surface: 'dry_asphalt' as const,
      widthM: 7.0,
    },
    // 4. Separate dirt track branching west at z = -150
    {
      id: 'dirt_branch_150',
      pointsXZ: [
        { x: 2, z: -150 },
        { x: -40, z: -165 },
        { x: -90, z: -180 },
      ],
      roadClass: 'track',
      surface: 'dirt_mud' as const,
      widthM: 4.0,
    },
    // 5. Third branch east at z = -190
    {
      id: 'branch_190',
      pointsXZ: [
        { x: 0, z: -190 },
        { x: 80, z: -195 },
      ],
      roadClass: 'tertiary',
      surface: 'dry_asphalt' as const,
      widthM: 6.0,
    },
  ];

  const streets = extractDivergingSideStreetsFromPolylines(lines, routeXZ, {
    junctionRadiusM: 12,
    minReachFromRouteM: 20,
    maxStubLenM: 68,
    maxCount: 80,
  });

  // Expect east & west stubs at z=-80, dirt west stub at z=-150, east stub at z=-190 (dup_86_east & parallel_dup removed)
  assert.equal(streets.length, 4, `Expected 4 diverging stubs, got ${streets.length}`);
  assert.ok(streets.some((s) => s.surface === 'dirt_mud'), 'Expected dirt side track to be preserved');
  assert.ok(streets.some((s) => s.outDirX > 0.8 && Math.abs(s.junctionZ + 80) < 2));
  assert.ok(streets.some((s) => s.outDirX < -0.8 && Math.abs(s.junctionZ + 80) < 2));
  assert.ok(!streets.some((s) => s.id.startsWith('parallel_dup')), 'Parallel duplicate lane must be ignored');
  assert.ok(!streets.some((s) => s.id.startsWith('dup_86_east')), 'Duplicate nearby junction must be deduplicated');

  // Every stub must be clipped to <= maxStubLenM (~68m + tiny rounding)
  for (const s of streets) {
    let arcLen = 0;
    for (let i = 1; i < s.pointsXZ.length; i++) {
      arcLen += Math.hypot(s.pointsXZ[i].x - s.pointsXZ[i - 1].x, s.pointsXZ[i].z - s.pointsXZ[i - 1].z);
    }
    assert.ok(arcLen <= 68.5, `Stub ${s.id} exceeded maxStubLenM: ${arcLen.toFixed(2)}m`);
    assert.ok(arcLen >= 20, `Stub ${s.id} unexpectedly short: ${arcLen.toFixed(2)}m`);
  }

  // maxCount cap respected
  const capped = extractDivergingSideStreetsFromPolylines(lines, routeXZ, {
    junctionRadiusM: 12,
    minReachFromRouteM: 20,
    maxStubLenM: 68,
    maxCount: 2,
  });
  assert.equal(capped.length, 2, 'maxCount cap must be respected');
});


