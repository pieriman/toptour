import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  classifyExtractedBuildings,
  classifyPoiHint,
} from './buildingClassification';
import {
  MAX_ROAD_POIS,
  POI_SIGN_HEIGHT_M,
  classifyRoadPoiCategory,
  computePoiSignPlacements,
  selectRoadPoisForSigns,
  type RawPoiCandidate,
} from './poiSigns';
import { buildArtOfRallyBuildingMeshes } from './realBuildings3D';
import { fetchOverpassCityData } from './realMapExtractor';
import { compileRealWorldTrack } from './realTrackPhysics';
import type { RealWorldBuildingPolygon, RealWorldTrackData } from './types';

function makeMinimalTrack(overrides?: Partial<RealWorldTrackData>): RealWorldTrackData {
  const lat0 = 43.3186;
  const lon0 = 11.3308;
  const pts = [];
  for (let z = 0; z >= -140; z -= 10) {
    pts.push({
      lat: lat0 - z / 111320,
      lon: lon0,
      x: 0,
      y: 0,
      z,
      rawElevationM: 0,
      widthM: 8,
      rawWidthM: 8,
      surface: 'dry_asphalt' as const,
      osmSurface: 'asphalt',
      roadClass: 'secondary',
      roadUse: 'road',
      laneCount: 2,
      isBridge: false,
      isTunnel: false,
      streetName: 'Via Test',
    });
  }
  return {
    id: 'rw_poi_test',
    version: 1,
    extractedAt: 1,
    originLat: lat0,
    originLon: lon0,
    config: {
      name: 'POI Test',
      scenario: 'circuit',
      topology: 'point_to_point',
      widthMode: 'fixed',
      fixedWidthM: 8,
      surfacePref: 'asphalt',
    },
    waypoints: [],
    routingProvider: 'osrm',
    warnings: [],
    points: pts,
    buildings: [],
    waterPolygons: [],
    weather: null,
    stats: {
      totalLengthKm: 0.14,
      totalLengthM: 140,
      elevationGainM: 0,
      elevationLossM: 0,
      minElevationM: 0,
      maxElevationM: 0,
      maxSlopePct: 0,
      minWidthM: 8,
      maxWidthM: 8,
      asphaltPct: 100,
      dirtPct: 0,
      buildingCount: 0,
      waterCount: 0,
      isClosedLoop: false,
      closureDistanceM: 140,
    },
    ...overrides,
  };
}

test('classifyRoadPoiCategory maps all 6 signage categories and rejects noise', () => {
  assert.equal(classifyRoadPoiCategory({ subclass: 'cafe' }), 'food');
  assert.equal(classifyRoadPoiCategory({ className: 'restaurant' }), 'food');
  assert.equal(classifyRoadPoiCategory({ subclass: 'pharmacy' }), 'pharmacy');
  assert.equal(classifyRoadPoiCategory({ subclass: 'fuel' }), 'fuel');
  assert.equal(classifyRoadPoiCategory({ subclass: 'hotel' }), 'hotel');
  assert.equal(classifyRoadPoiCategory({ className: 'shop', subclass: 'books' }), 'shop');
  assert.equal(classifyRoadPoiCategory({ historic: 'monument' }), 'monument');
  assert.equal(classifyRoadPoiCategory({ tourism: 'museum' }), 'monument');
  assert.equal(classifyRoadPoiCategory({ subclass: 'place_of_worship' }), 'monument');
  assert.equal(classifyRoadPoiCategory({ className: 'amenity', subclass: 'bench' }), null);
  assert.equal(classifyRoadPoiCategory({ subclass: 'waste_basket' }), null);
});

test('selectRoadPoisForSigns filters <=35m, deduplicates, prioritizes monuments, and caps at 48', () => {
  const route = [
    { x: 0, z: 0, widthM: 8 },
    { x: 0, z: -1200, widthM: 8 },
  ];
  const candidates: RawPoiCandidate[] = [
    // Too far (> 35m from edge at x=4 => x > 39)
    { id: 'far', name: 'Bar Lontano', subclass: 'bar', x: 52, z: -20 },
    // Duplicate name nearby
    { id: 'dup1', name: 'Caffe Centrale', subclass: 'cafe', x: 8, z: -40 },
    { id: 'dup2', name: 'Caffe Centrale', subclass: 'cafe', x: 10, z: -45 },
    // Crowded spot where monument should beat shop
    { id: 'shop_crowd', name: 'Tabacchi Angolo', className: 'shop', x: 7, z: -90 },
    { id: 'mon_crowd', name: 'Torre del Mangia', historic: 'tower', x: 11, z: -93 },
  ];
  for (let i = 0; i < 60; i++) {
    candidates.push({
      id: `p_${i}`,
      name: `Negozio ${i + 1}`,
      className: 'shop',
      x: 9,
      z: -115 - i * 14,
    });
  }

  const selected = selectRoadPoisForSigns(candidates, route);
  assert.equal(selected.length, MAX_ROAD_POIS);
  assert.equal(selected.some((p) => p.id === 'far'), false);
  assert.equal(selected.filter((p) => p.name === 'Caffe Centrale').length, 1);
  assert.equal(selected.some((p) => p.id === 'mon_crowd'), true);
  assert.equal(selected.some((p) => p.id === 'shop_crowd'), false);
});

test('computePoiSignPlacements hides signs in track mode and mounts isolated vs building signs at 3.4m', () => {
  const trackData = makeMinimalTrack({
    buildings: [
      {
        id: 'b_adj',
        pointsXZ: [
          { x: 6, z: -48 },
          { x: 16, z: -48 },
          { x: 16, z: -34 },
          { x: 6, z: -34 },
        ],
        pointsLatLon: [],
        centroidX: 11,
        centroidZ: -41,
        heightM: 10,
        minHeightM: 0,
        isPart: false,
        buildingCategory: 'apartment',
      },
    ],
    roadPois: [
      { id: 'p_bld', name: 'Bar Piazza', category: 'food', x: 8, z: -41, distanceToRoadM: 4 },
      { id: 'p_iso', name: 'IP Benzina', category: 'fuel', x: -10, z: -95, distanceToRoadM: 6 },
    ],
  });

  const circuitCompiled = compileRealWorldTrack(trackData);
  const circuitPlacements = computePoiSignPlacements(circuitCompiled);
  assert.equal(circuitPlacements.length, 2);

  const bldSign = circuitPlacements.find((p) => p.poi.id === 'p_bld')!;
  const isoSign = circuitPlacements.find((p) => p.poi.id === 'p_iso')!;
  assert.equal(bldSign.mountedOnBuilding, true);
  assert.equal(isoSign.mountedOnBuilding, false);
  assert.ok(Math.abs(bldSign.y - bldSign.groundY - POI_SIGN_HEIGHT_M) < 0.01);
  assert.ok(Math.abs(isoSign.y - isoSign.groundY - POI_SIGN_HEIGHT_M) < 0.01);
  // Both double-sided blade signs must face along road tangent (±Z) so oncoming drivers read them head-on
  assert.ok(Math.abs(Math.cos(bldSign.yawRad)) > 0.9);
  assert.ok(Math.abs(Math.cos(isoSign.yawRad)) > 0.9);
  assert.ok(bldSign.wallAnchorX !== undefined && bldSign.wallAnchorZ !== undefined);

  // Pista pura ('track') hides all POI signs
  const pureTrack = compileRealWorldTrack(
    makeMinimalTrack({
      config: { ...trackData.config, scenario: 'track' },
      roadPois: trackData.roadPois,
    })
  );
  assert.equal(computePoiSignPlacements(pureTrack).length, 0);
});

test('classifyExtractedBuildings propagates named historic monument & tourism tags', () => {
  const hint = classifyPoiHint({
    x: 20,
    z: -40,
    tourism: 'attraction',
    name: 'Colosseo',
  });
  assert.ok(hint);
  assert.equal(hint!.isHistoric, true);
  assert.equal(hint!.name, 'Colosseo');

  const buildings: RealWorldBuildingPolygon[] = [
    {
      id: 'col_1',
      pointsXZ: [
        { x: 10, z: -50 },
        { x: 30, z: -50 },
        { x: 30, z: -30 },
        { x: 10, z: -30 },
      ],
      pointsLatLon: [],
      centroidX: 20,
      centroidZ: -40,
      heightM: 24,
      minHeightM: 0,
      isPart: false,
    },
  ];
  classifyExtractedBuildings(buildings, [hint!], []);
  assert.equal(buildings[0].buildingCategory, 'historic_monument');
  assert.equal(buildings[0].name, 'Colosseo');
});

test('fetchOverpassCityData parses tourism=attraction landmarks with name', async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        elements: [
          {
            type: 'way',
            id: 77,
            center: { lat: 43.3186, lon: 11.3309 },
            tags: { tourism: 'attraction', name: 'Colosseo' },
          },
        ],
      }),
      { status: 200 }
    );

  const res = await fetchOverpassCityData({
    routeCoords: [
      { lat: 43.3186, lon: 11.3308 },
      { lat: 43.319, lon: 11.3312 },
    ],
    originLat: 43.3186,
    originLon: 11.3308,
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.hints.length, 1);
  assert.equal(res.hints[0].isNamedAttraction, true);
  assert.equal(res.hints[0].name, 'Colosseo');
});

test('Art of Rally Maquette generates limestone body, subtle edges, plinths, and animated coral diamond markers', () => {
  let animatedFn: ((t: number) => void) | undefined;
  const objs = buildArtOfRallyBuildingMeshes({
    buildings: [
      {
        id: 't1',
        polygon: [
          { x: -16, z: -36 },
          { x: -10, z: -36 },
          { x: -10, z: -30 },
          { x: -16, z: -30 },
        ],
        centroidX: -13,
        centroidZ: -33,
        minX: -16,
        maxX: -10,
        minZ: -36,
        maxZ: -30,
        groundY: 0,
        minY: 0,
        maxY: 36,
        heightM: 36,
        minHeightM: 0,
        isPart: false,
        buildingCategory: 'historic_tower',
        isTrueMonument: true,
        roofStyle: 'spire_belfry',
      },
      {
        id: 'm1',
        polygon: [
          { x: 10, z: -50 },
          { x: 26, z: -50 },
          { x: 26, z: -34 },
          { x: 10, z: -34 },
        ],
        centroidX: 18,
        centroidZ: -42,
        minX: 10,
        maxX: 26,
        minZ: -50,
        maxZ: -34,
        groundY: 0,
        minY: 0,
        maxY: 24,
        heightM: 24,
        minHeightM: 0,
        isPart: false,
        buildingCategory: 'historic_monument',
        isTrueMonument: true,
        roofStyle: 'dome',
      },
    ],
    maxAnisotropy: 1,
    isSoftwareGl: true,
    onAnimatedUpdate: (fn) => {
      animatedFn = fn;
    },
    mergeGeometries: (geoms) => {
      let total = 0;
      for (const g of geoms) total += g.getAttribute('position').count;
      const pos = new Float32Array(total * 3);
      const norm = new Float32Array(total * 3);
      const col = new Float32Array(total * 3);
      let off = 0;
      for (const g of geoms) {
        const p = g.getAttribute('position');
        const n = g.getAttribute('normal');
        const c = g.getAttribute('color');
        pos.set(p.array as Float32Array, off * 3);
        if (n) norm.set(n.array as Float32Array, off * 3);
        if (c) col.set(c.array as Float32Array, off * 3);
        off += p.count;
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return out;
    },
  });

  const edges = objs.find((o) => o.name === 'monuments_maquette_edges');
  const plinths = objs.find((o) => o.name === 'monuments_maquette_plinths');
  const diamonds = objs.find((o) => o.name === 'monuments_maquette_diamonds');
  assert.ok(edges && (edges as THREE.LineSegments).isLineSegments);
  const edgeMat = (edges as THREE.LineSegments).material as THREE.LineBasicMaterial;
  assert.ok(Math.abs(edgeMat.opacity - 0.22) < 0.02);
  assert.ok(plinths && (plinths as THREE.Mesh).isMesh);
  assert.ok(diamonds && (diamonds as THREE.InstancedMesh).isInstancedMesh);
  assert.equal((diamonds as THREE.InstancedMesh).count, 2);
  assert.ok(animatedFn);
  animatedFn!(1.5);
});
