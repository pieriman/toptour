import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyExtractedBuildings,
  classifyPoiHint,
  classifyRealWorldBuilding,
  computeBuildingFootprintMetrics,
  ensureBuildingClassification,
} from './buildingClassification';
import {
  fetchOverpassCityData,
  fetchOverpassLandmarkHints,
  type FetchLike,
} from './realMapExtractor';
import { isBoxStrictlyInsidePolygonXZ, shrinkPolygonInwardXZ } from './realBuildings3D';
import { compileRealWorldTrack } from './realTrackPhysics';
import type { RealWorldBuildingPolygon, RealWorldTrackData } from './types';

function makeRectXZ(cx: number, cz: number, w: number, d: number, yawRad = 0) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return [
    { x: cx + -hw * c - -hd * s, z: cz + -hw * s + -hd * c },
    { x: cx + hw * c - -hd * s, z: cz + hw * s + -hd * c },
    { x: cx + hw * c - hd * s, z: cz + hw * s + hd * c },
    { x: cx + -hw * c - hd * s, z: cz + -hw * s + hd * c },
  ];
}

test('computeBuildingFootprintMetrics handles rotated rectangles accurately', () => {
  const poly = makeRectXZ(20, -10, 30, 12, 0.45);
  const m = computeBuildingFootprintMetrics(poly);
  assert.ok(Math.abs(m.areaM2 - 360) < 1.0, `area=${m.areaM2}`);
  assert.ok(Math.abs(m.majorLenM - 30) < 0.5, `major=${m.majorLenM}`);
  assert.ok(Math.abs(m.minorLenM - 12) < 0.5, `minor=${m.minorLenM}`);
  assert.ok(Math.abs(m.centerX - 20) < 0.2);
  assert.ok(Math.abs(m.centerZ + 10) < 0.2);
});

test('Torre del Mangia-style slim tall building classifies as historic_tower even without tags', () => {
  const poly = makeRectXZ(0, 0, 8, 8);
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 88,
    minHeightM: 0,
  });
  assert.equal(res.buildingCategory, 'historic_tower');
  assert.equal(res.roofStyle, 'spire_belfry');
  assert.equal(res.isChurchLike, false);
});

test('historic tower with Overpass tower tag (height >= 18m) classifies as historic_tower and rejects < 18m', () => {
  const poly = makeRectXZ(0, 0, 14, 14);
  const hint = classifyPoiHint({
    x: 2,
    z: -1,
    manMade: 'tower',
    historic: 'monument',
    name: 'Torre Civica',
  });
  assert.ok(hint && hint.isTower);
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 20,
    minHeightM: 0,
    poiHints: [hint!],
  });
  assert.equal(res.buildingCategory, 'historic_tower');
  assert.equal(res.isTrueMonument, true);
  assert.equal(res.roofStyle, 'spire_belfry');

  // Short 12m building with pure man_made=tower (no historic=monument tag) is rejected (< 18m)
  const pureTowerHint = classifyPoiHint({
    x: 2,
    z: -1,
    manMade: 'tower',
    name: 'Torretta Bassa',
  });
  const shortRes = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 12,
    minHeightM: 0,
    poiHints: [pureTowerHint!],
  });
  assert.notEqual(shortRes.isTrueMonument, true);
  assert.notEqual(shortRes.buildingCategory, 'historic_tower');
});

test('church/cathedral classifies as historic_monument with dome roofStyle', () => {
  const poly = makeRectXZ(10, 10, 26, 18);
  const hint = classifyPoiHint({
    x: 11,
    z: 9,
    amenity: 'place_of_worship',
    buildingTag: 'cathedral',
    name: 'Duomo',
  });
  assert.ok(hint && hint.isChurchLike && hint.isHistoric);
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 10,
    centroidZ: 10,
    heightM: 18,
    minHeightM: 0,
    poiHints: [hint!],
  });
  assert.equal(res.buildingCategory, 'historic_monument');
  assert.equal(res.isChurchLike, true);
  assert.equal(res.roofStyle, 'dome');
});

test('universal monument filter rejects small museums/residential blocks and propagates to monument building:part', () => {
  const poly = makeRectXZ(0, 0, 32, 22);
  const castleHint = classifyPoiHint({
    x: 0,
    z: 0,
    historic: 'castle',
  });
  const castleRes = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 16,
    minHeightM: 0,
    poiHints: [castleHint!],
  });
  assert.equal(castleRes.buildingCategory, 'historic_monument');
  assert.equal(castleRes.isTrueMonument, true);
  assert.equal(castleRes.roofStyle, 'pitched');

  // Small museum / attraction (<22m and <800m²) stays a normal Art of Rally building!
  const smallAttraction = classifyPoiHint({
    x: 0,
    z: 0,
    tourism: 'attraction',
    name: 'Piccolo Museo',
  });
  const smallRes = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 14, 12), // 168 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 10,
    minHeightM: 0,
    poiHints: [smallAttraction!],
  });
  assert.equal(smallRes.buildingCategory, 'apartment');
  assert.notEqual(smallRes.isTrueMonument, true);

  // Monumental attraction (Colosseo scale >= 800m²) passes as true monument
  const colosseoHint = classifyPoiHint({
    x: 0,
    z: 0,
    tourism: 'attraction',
    name: 'Colosseo',
  });
  const colosseoBase: RealWorldBuildingPolygon = {
    id: 'col_base',
    pointsXZ: makeRectXZ(0, 0, 42, 30), // 1260 m²
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 18,
    minHeightM: 0,
    isPart: false,
  };
  const colosseoUpper: RealWorldBuildingPolygon = {
    id: 'col_tier2',
    pointsXZ: makeRectXZ(0, 0, 28, 20), // upper building:part with no direct POI tag
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 32,
    minHeightM: 18,
    isPart: true,
  };
  const normalNeighbor: RealWorldBuildingPolygon = {
    id: 'siena_house',
    pointsXZ: makeRectXZ(26, 0, 10, 10), // adjacent non-part normal house
    pointsLatLon: [],
    centroidX: 26,
    centroidZ: 0,
    heightM: 9,
    minHeightM: 0,
    isPart: false,
  };
  classifyExtractedBuildings([colosseoBase, colosseoUpper, normalNeighbor], [colosseoHint!], []);
  assert.equal(colosseoBase.isTrueMonument, true);
  assert.equal(colosseoUpper.isTrueMonument, true);
  assert.equal(colosseoUpper.buildingCategory, 'historic_monument');
  assert.equal(colosseoUpper.name, 'Colosseo');
  assert.equal(normalNeighbor.isTrueMonument, false);
  assert.equal(normalNeighbor.buildingCategory, 'apartment');

  // Explicit residential tag never becomes a monument even next to a castle/monument hint
  const resPalazzo = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 16,
    minHeightM: 0,
    osmKind: 'apartments',
    poiHints: [castleHint!],
  });
  assert.equal(resPalazzo.buildingCategory, 'apartment');

  // Legacy saved Siena false-positive monument is demoted back to apartment
  const demoted = ensureBuildingClassification({
    polygon: makeRectXZ(0, 0, 16, 14), // 224 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 12,
    minHeightM: 0,
    buildingCategory: 'historic_monument',
    osmKind: 'historic',
  });
  assert.equal(demoted.buildingCategory, 'apartment');
  assert.equal(demoted.isTrueMonument, false);
});

test('factory requires industrial signal or huge standalone warehouse; Italian rowhouses stay residential', () => {
  // Historic Siena/Ravacciano terraced rowhouse block (924 m², 9m) must NEVER become a factory!
  const rowhouseBlock = makeRectXZ(0, 0, 42, 22);
  const inResidential = classifyRealWorldBuilding({
    pointsXZ: rowhouseBlock,
    centroidX: 0,
    centroidZ: 0,
    heightM: 9,
    minHeightM: 0,
    landuseZones: [
      { pointsXZ: makeRectXZ(0, 0, 200, 200), landuseClass: 'residential' },
    ],
  });
  assert.notEqual(inResidential.buildingCategory, 'factory');
  assert.equal(inResidential.buildingCategory, 'apartment');

  // Even without landuse metadata, a 924 m² block stays apartment rather than factory
  const untaggedBlock = classifyRealWorldBuilding({
    pointsXZ: rowhouseBlock,
    centroidX: 0,
    centroidZ: 0,
    heightM: 9,
    minHeightM: 0,
  });
  assert.equal(untaggedBlock.buildingCategory, 'apartment');

  // Huge standalone non-residential warehouse (2600 m², 9m, rectangular) classifies as factory
  const standaloneWarehouse = makeRectXZ(0, 0, 65, 40);
  const byGeom = classifyRealWorldBuilding({
    pointsXZ: standaloneWarehouse,
    centroidX: 0,
    centroidZ: 0,
    heightM: 9,
    minHeightM: 0,
  });
  assert.equal(byGeom.buildingCategory, 'factory');
  assert.equal(byGeom.roofStyle, 'sawtooth');
  assert.equal(byGeom.chimneyCount, 2);

  // Explicit industrial landuse classifies even smaller warehouses as factory
  const byLanduse = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 50, 32), // 1600 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 11,
    minHeightM: 0,
    landuseZones: [
      { pointsXZ: makeRectXZ(0, 0, 200, 200), landuseClass: 'industrial' },
    ],
  });
  assert.equal(byLanduse.buildingCategory, 'factory');
  assert.equal(byLanduse.chimneyCount, 2);
});

test('house, skyscraper, and residential mid-high apartment classify cleanly', () => {
  const house = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 10, 9),
    centroidX: 0,
    centroidZ: 0,
    heightM: 7,
    minHeightM: 0,
  });
  assert.equal(house.buildingCategory, 'house');
  assert.equal(house.roofStyle, 'pitched');

  // 28m block inside residential Italian neighborhood stays warm apartment (no glass skyscraper!)
  const resTall = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 24, 20),
    centroidX: 0,
    centroidZ: 0,
    heightM: 28,
    minHeightM: 0,
    landuseZones: [
      { pointsXZ: makeRectXZ(0, 0, 200, 200), landuseClass: 'residential' },
    ],
  });
  assert.equal(resTall.buildingCategory, 'apartment');

  const skyscraper = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 24, 20), // 480 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 48,
    minHeightM: 0,
  });
  assert.equal(skyscraper.buildingCategory, 'skyscraper');
  assert.equal(skyscraper.roofStyle, 'penthouse');

  const commSkyscraper = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 24, 20),
    centroidX: 0,
    centroidZ: 0,
    heightM: 26,
    minHeightM: 0,
    landuseZones: [
      { pointsXZ: makeRectXZ(0, 0, 200, 200), landuseClass: 'commercial' },
    ],
  });
  assert.equal(commSkyscraper.buildingCategory, 'skyscraper');

  const apartment = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 20, 14), // 280 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 16,
    minHeightM: 0,
  });
  assert.equal(apartment.buildingCategory, 'apartment');
  assert.equal(apartment.roofStyle, 'parapet');
});

test('classifyExtractedBuildings keeps tall modern skyscraper crown parts as skyscraper', () => {
  const base: RealWorldBuildingPolygon = {
    id: 'base',
    pointsXZ: makeRectXZ(0, 0, 28, 22),
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 36,
    minHeightM: 0,
    isPart: false,
  };
  const crown: RealWorldBuildingPolygon = {
    id: 'crown',
    pointsXZ: makeRectXZ(0, 0, 10, 10), // slim part on top
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 52,
    minHeightM: 36,
    isPart: true,
  };
  classifyExtractedBuildings([base, crown], [], []);
  assert.equal(base.buildingCategory, 'skyscraper');
  assert.equal(crown.buildingCategory, 'skyscraper');
});

test('ensureBuildingClassification backfills legacy saved buildings without buildingCategory', () => {
  const legacy = ensureBuildingClassification({
    polygon: makeRectXZ(0, 0, 7, 7),
    centroidX: 0,
    centroidZ: 0,
    heightM: 56,
    minHeightM: 0,
  });
  assert.equal(legacy.buildingCategory, 'historic_tower');
  assert.equal(legacy.roofStyle, 'spire_belfry');
});

test('L-shaped building roof shrink and penthouse containment stay strictly inside polygon', () => {
  // Classic L-shaped Siena terraced block (missing upper-right quadrant!)
  const lShape = [
    { x: 0, z: 0 },
    { x: 30, z: 0 },
    { x: 30, z: 12 },
    { x: 12, z: 12 },
    { x: 12, z: 28 },
    { x: 0, z: 28 },
  ];
  const shrunk = shrinkPolygonInwardXZ(lShape, 1.5);
  assert.ok(shrunk && shrunk.length === lShape.length);
  // Every vertex of shrunk roof MUST stay strictly inside original footprint
  for (const p of shrunk!) {
    assert.ok(p.x > 0 && p.x < 30 && p.z > 0 && p.z < 28);
    assert.ok(!(p.x > 12 && p.z > 12), `vertex leaked into empty quadrant: ${p.x},${p.z}`);
  }
  // A penthouse centered at OBB midpoint (15, 14) lies OUTSIDE the L-shape and must be rejected!
  assert.equal(isBoxStrictlyInsidePolygonXZ(15, 14, 10, 10, 0, lShape, 0.3), false);
  // A compact box inside the horizontal wing (18, 6) is accepted
  assert.equal(isBoxStrictlyInsidePolygonXZ(18, 6, 6, 6, 0, lShape, 0.3), true);
});

test('fetchOverpassLandmarkHints and fetchOverpassCityData parse POIs, city walls, and city gates', async () => {
  const routeCoords = [
    { lat: 43.3182, lon: 11.3314 },
    { lat: 43.3201, lon: 11.3332 },
  ];
  const okFetch: FetchLike = async () =>
    new Response(
      JSON.stringify({
        elements: [
          {
            center: { lat: 43.3184, lon: 11.3321 },
            tags: { man_made: 'tower', historic: 'yes', name: 'Torre del Mangia' },
          },
          {
            lat: 43.3177,
            lon: 11.3289,
            tags: { building: 'cathedral', amenity: 'place_of_worship' },
          },
          {
            type: 'node',
            id: 42,
            lat: 43.3168,
            lon: 11.3396,
            tags: { historic: 'city_gate', name: 'Porta Pispini' },
          },
          {
            type: 'way',
            id: 99,
            geometry: [
              { lat: 43.3165, lon: 11.3392 },
              { lat: 43.3172, lon: 11.3401 },
            ],
            tags: { barrier: 'city_wall', name: 'Mura di Siena', height: '10' },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const city = await fetchOverpassCityData({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: okFetch,
    timeoutMs: 1000,
  });
  assert.equal(city.hints.length, 2);
  assert.equal(city.hints[0].isTower, true);
  assert.equal(city.hints[1].isChurchLike, true);
  assert.equal(city.cityGates.length, 1);
  assert.equal(city.cityGates[0].name, 'Porta Pispini');
  assert.equal(city.cityWalls.length, 1);
  assert.equal(city.cityWalls[0].pointsXZ.length, 2);
  assert.equal(city.cityWalls[0].heightM, 10);

  const hints = await fetchOverpassLandmarkHints({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: okFetch,
    timeoutMs: 1000,
  });
  assert.equal(hints.length, 2);

  const failingFetch: FetchLike = async () => {
    throw new Error('network error');
  };
  const fallback = await fetchOverpassLandmarkHints({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: failingFetch,
    timeoutMs: 500,
  });
  assert.deepEqual(fallback, []);

  const err500Fetch: FetchLike = async () => new Response('busy', { status: 504 });
  const fallback500 = await fetchOverpassLandmarkHints({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: err500Fetch,
    timeoutMs: 500,
  });
  assert.deepEqual(fallback500, []);
});

test('compileRealWorldTrack preserves a building wedged tightly inside a hairpin bend', () => {
  // Hairpin turning tightly around (0, 20): two parallel legs only 28m apart
  const pts = [
    { x: -14, z: -40 },
    { x: -14, z: -15 },
    { x: -14, z: 10 },
    { x: -10, z: 22 },
    { x: 0, z: 26 },
    { x: 10, z: 22 },
    { x: 14, z: 10 },
    { x: 14, z: -15 },
    { x: 14, z: -40 },
  ].map((p) => ({
    lat: 43.318,
    lon: 11.331,
    x: p.x,
    y: 0,
    z: p.z,
    rawElevationM: 300,
    widthM: 8.5,
    rawWidthM: 8.5,
    surface: 'dry_asphalt' as const,
    osmSurface: 'asphalt',
    roadClass: 'residential',
    roadUse: 'road',
    laneCount: 2,
    isBridge: false,
    isTunnel: false,
  }));

  // Dense Siena block sitting inside the hairpin, slightly encroaching on both legs!
  const wedgedBuilding: RealWorldBuildingPolygon = {
    id: 'rav_hairpin_block',
    pointsXZ: makeRectXZ(0, 0, 19.5, 22),
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 12,
    minHeightM: 0,
    isPart: false,
    buildingCategory: 'apartment',
  };

  const trackData: RealWorldTrackData = {
    id: 'test_hairpin',
    version: 1,
    extractedAt: 1,
    originLat: 43.318,
    originLon: 11.331,
    config: {
      name: 'Ravacciano Test',
      scenario: 'circuit',
      topology: 'point_to_point',
      widthMode: 'fixed',
      fixedWidthM: 8.5,
      surfacePref: 'asphalt',
    },
    waypoints: [],
    routingProvider: 'osrm',
    warnings: [],
    points: pts,
    buildings: [wedgedBuilding],
    waterPolygons: [],
    weather: null,
    stats: {
      totalLengthKm: 0.14,
      totalLengthM: 140,
      elevationGainM: 0,
      elevationLossM: 0,
      minElevationM: 300,
      maxElevationM: 300,
      maxSlopePct: 0,
      minWidthM: 8.5,
      maxWidthM: 8.5,
      asphaltPct: 100,
      dirtPct: 0,
      buildingCount: 1,
      waterCount: 0,
      isClosedLoop: false,
      closureDistanceM: 28,
    },
  };

  const compiled = compileRealWorldTrack(trackData);
  assert.equal(compiled.buildings.length, 1, 'wedged hairpin building must be retained via retraction, not deleted');
});
