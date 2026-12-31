import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CompiledBuildingCollider } from './realTrackPhysics';
import {
  FREE_ROAM_ARCH_CLEARANCE_M,
  FREE_ROAM_BRIDGE_CLEARANCE_M,
  FREE_ROAM_MAX_KEEP_CHEBYSHEV,
  FREE_ROAM_PRELOAD_RADIUS,
  FREE_ROAM_PRESETS,
  FREE_ROAM_ROAD_CARVE_DEPTH_M,
  FREE_ROAM_SOLID_BUILDING_MAX_MIN_HEIGHT_M,
  FreeRoamWorldEngine,
  type FreeRoamRoadSegment,
  adjustArchBuildingMinHeight,
  applyBridgeOverpassRamps,
  carveTerrainGridForRoads,
  classifyFreeRoamRoadSurface,
  computeBridgeLinearElevations,
  decodeTerrariumHeightM,
  estimateFreeRoamRoadWidthM,
  findNearestDrivableRoadPose,
  gpsScreenClickToWorldXZ,
  isBridgeRoadFeature,
  isDrivableFreeRoamRoad,
  listDesiredChunkCoords,
  resolveFreeRoamBuildingCollision,
  sampleBilinearElevationGrid,
  shouldUnloadChunk,
  smoothElevationGrid3x3,
  smoothElevationGridGaussian5x5,
} from './freeRoamEngine';

test('decodeTerrariumHeightM matches AWS Terrarium formula (R*256 + G + B/256 - 32768)', () => {
  // Sea level 0 m => 32768 => R=128, G=0, B=0
  assert.equal(decodeTerrariumHeightM(128, 0, 0), 0);
  // 100.5 m => 32868.5 => R=128, G=100, B=128
  assert.ok(Math.abs(decodeTerrariumHeightM(128, 100, 128) - 100.5) < 1e-6);
  // Negative bathymetry -50 m => 32718 => R=127, G=206, B=0
  assert.equal(decodeTerrariumHeightM(127, 206, 0), -50);
});

test('smoothElevationGrid3x3 attenuates isolated terrain spikes cleanly', () => {
  const size = 5;
  const grid = new Float32Array(size * size);
  grid.fill(100);
  grid[2 * size + 2] = 180; // sharp +80m spike in center

  const smoothed = smoothElevationGrid3x3(grid, size);
  // Weighted kernel: center has weight 4 out of 16 => 100 + 80 * 4/16 = 120
  assert.equal(smoothed[2 * size + 2], 120);
  // Corner remains flat 100
  assert.equal(smoothed[0], 100);
});

test('sampleBilinearElevationGrid interpolates smoothly across cell interiors', () => {
  const size = 2;
  const grid = new Float32Array([
    0, 10,
    20, 30,
  ]);
  assert.equal(sampleBilinearElevationGrid(grid, size, 0, 0), 0);
  assert.equal(sampleBilinearElevationGrid(grid, size, 1, 0), 10);
  assert.equal(sampleBilinearElevationGrid(grid, size, 0, 1), 20);
  assert.equal(sampleBilinearElevationGrid(grid, size, 1, 1), 30);
  assert.equal(sampleBilinearElevationGrid(grid, size, 0.5, 0.5), 15);
  // Clamped safely at out-of-bounds u/v
  assert.equal(sampleBilinearElevationGrid(grid, size, -0.5, 0), 0);
  assert.equal(sampleBilinearElevationGrid(grid, size, 1.5, 1.5), 30);
});

test('isDrivableFreeRoamRoad strictly excludes pedestrian/cycle/tunnel/non-car classes', () => {
  // Excluded classes
  for (const cls of [
    'footway',
    'steps',
    'path',
    'pedestrian',
    'cycleway',
    'bridleway',
    'corridor',
    'via_ferrata',
    'ferry',
    'rail',
    'transit',
    'raceway',
  ]) {
    assert.equal(isDrivableFreeRoamRoad({ class: cls }), false, `${cls} must be excluded`);
  }
  assert.equal(isDrivableFreeRoamRoad({ class: 'primary', brunnel: 'tunnel' }), false);
  assert.equal(isDrivableFreeRoamRoad({ class: 'service', service: 'parking_aisle' }), false);
  assert.equal(isDrivableFreeRoamRoad({ class: 'service', service: 'driveway' }), false);

  // Included drivable classes
  for (const cls of [
    'motorway',
    'trunk',
    'primary',
    'secondary',
    'tertiary',
    'minor',
    'residential',
    'unclassified',
    'living_street',
    'service',
    'track',
  ]) {
    assert.equal(isDrivableFreeRoamRoad({ class: cls }), true, `${cls} must be drivable`);
    assert.ok(estimateFreeRoamRoadWidthM(cls) >= 4.0);
  }
  assert.equal(isDrivableFreeRoamRoad({ class: 'secondary', brunnel: 'bridge' }), true);
});

test('classifyFreeRoamRoadSurface maps paved vs unpaved tracks accurately', () => {
  assert.equal(classifyFreeRoamRoadSurface({ class: 'primary' }), 'dry_asphalt');
  assert.equal(classifyFreeRoamRoadSurface({ class: 'residential', surface: 'asphalt' }), 'dry_asphalt');
  assert.equal(classifyFreeRoamRoadSurface({ class: 'track' }), 'dirt_mud');
  assert.equal(classifyFreeRoamRoadSurface({ class: 'unclassified', surface: 'gravel' }), 'gravel');
  assert.equal(classifyFreeRoamRoadSurface({ class: 'track', surface: 'fine_gravel' }), 'gravel');
  assert.equal(classifyFreeRoamRoadSurface({ class: 'service', surface: 'dirt' }), 'dirt_mud');
});

test('computeBridgeLinearElevations interpolates linearly with zero artificial +5.5m jump', () => {
  const pts = [
    { x: 0, z: 0 },
    { x: 25, z: 0 },
    { x: 100, z: 0 },
  ];
  const elevs = computeBridgeLinearElevations(pts, 10, 14);
  assert.equal(elevs.length, 3);
  assert.equal(elevs[0], 10);
  assert.equal(elevs[1], 11); // 25% of arc length => 10 + 0.25 * 4
  assert.equal(elevs[2], 14);
});

test('listDesiredChunkCoords returns 3x3 ring sorted closest-first & shouldUnloadChunk evicts > 2', () => {
  const ring = listDesiredChunkCoords(8600, 5900, FREE_ROAM_PRELOAD_RADIUS);
  assert.equal(ring.length, 9);
  assert.deepEqual({ x: ring[0].x, y: ring[0].y }, { x: 8600, y: 5900 });

  assert.equal(shouldUnloadChunk(10, 10, 12, 10, FREE_ROAM_MAX_KEEP_CHEBYSHEV), false);
  assert.equal(shouldUnloadChunk(10, 10, 12, 12, FREE_ROAM_MAX_KEEP_CHEBYSHEV), false);
  assert.equal(shouldUnloadChunk(10, 10, 13, 10, FREE_ROAM_MAX_KEEP_CHEBYSHEV), true);
  assert.equal(shouldUnloadChunk(10, 10, 10, 7, FREE_ROAM_MAX_KEEP_CHEBYSHEV), true);
});

function makeSquareBuilding(minHeightM: number, heightM = 14): CompiledBuildingCollider {
  return {
    id: 'test_b',
    polygon: [
      { x: -10, z: -5 },
      { x: 10, z: -5 },
      { x: 10, z: 5 },
      { x: -10, z: 5 },
    ],
    centroidX: 0,
    centroidZ: 0,
    minX: -10,
    maxX: 10,
    minZ: -5,
    maxZ: 5,
    groundY: 0,
    minY: minHeightM,
    maxY: heightM,
    heightM,
    minHeightM,
    isPart: false,
  };
}

test('adjustArchBuildingMinHeight lifts arches over drivable roads to +4.8m and leaves non-crossed buildings intact', () => {
  const crossed = makeSquareBuilding(0, 12);
  const roadThrough = [{ pointsXZ: [{ x: 0, z: -20 }, { x: 0, z: 20 }], widthM: 6 }];
  const raised = adjustArchBuildingMinHeight(crossed, roadThrough);
  assert.equal(raised.minHeightM, FREE_ROAM_ARCH_CLEARANCE_M);
  assert.ok(raised.heightM > raised.minHeightM);

  const farRoad = [{ pointsXZ: [{ x: 40, z: -20 }, { x: 40, z: 20 }], widthM: 6 }];
  const untouched = adjustArchBuildingMinHeight(crossed, farRoad);
  assert.equal(untouched.minHeightM, 0);
});

test('resolveFreeRoamBuildingCollision blocks solid buildings and lets vehicles drive freely under +4.8m arches', () => {
  const solid = makeSquareBuilding(0, 12);
  const hitSolid = resolveFreeRoamBuildingCollision(0, 0, 0, 1.5, [solid]);
  assert.ok(hitSolid !== null, 'solid building must push vehicle out');
  assert.equal(hitSolid?.tag, 'building');

  const arch = makeSquareBuilding(FREE_ROAM_ARCH_CLEARANCE_M, 14);
  assert.ok(arch.minHeightM >= FREE_ROAM_SOLID_BUILDING_MAX_MIN_HEIGHT_M);
  const hitArch = resolveFreeRoamBuildingCollision(0, 0, 0, 1.5, [arch]);
  assert.equal(hitArch, null, 'vehicle must pass freely beneath raised +4.8m arch');
});

test('FREE_ROAM_PRESETS includes all 4 quick Italian destinations with valid coordinates', () => {
  assert.equal(FREE_ROAM_PRESETS.length, 4);
  const names = FREE_ROAM_PRESETS.map((p) => p.name);
  assert.deepEqual(names, [
    'Siena',
    'Passo dello Stelvio',
    'Milano Viali',
    'Costiera Amalfitana',
  ]);
  for (const preset of FREE_ROAM_PRESETS) {
    assert.ok(preset.lat > 35 && preset.lat < 48);
    assert.ok(preset.lon > 6 && preset.lon < 19);
  }
});

test('findNearestDrivableRoadPose picks nearest segment, interpolates Y, matches lane yaw, and reads street label', () => {
  assert.equal(findNearestDrivableRoadPose([], 0, 0), null);

  const chunks = [
    {
      roads: [
        {
          id: 'r_far',
          pointsXZ: [
            { x: -100, z: -200 },
            { x: 100, z: -200 },
          ],
          elevationsY: [0, 0],
          widthM: 7,
          surface: 'dry_asphalt' as const,
          roadClass: 'primary',
          isBridge: false,
          minX: -100,
          maxX: 100,
          minZ: -200,
          maxZ: -200,
        },
        {
          id: 'r_near',
          pointsXZ: [
            { x: 0, z: 0 },
            { x: 100, z: 0 },
          ],
          elevationsY: [10, 20],
          widthM: 6.5,
          surface: 'dry_asphalt' as const,
          roadClass: 'secondary',
          isBridge: false,
          minX: 0,
          maxX: 100,
          minZ: 0,
          maxZ: 0,
        },
      ],
      streetLabels: [
        {
          name: 'Via del Campo',
          x: 52,
          z: 4,
          dirX: 1,
          dirZ: 0,
          roadClass: 'secondary',
        },
      ],
    },
  ];

  const pose = findNearestDrivableRoadPose(chunks, 50, 12);
  assert.ok(pose !== null);
  assert.ok(Math.abs(pose.x - 50) < 1e-6);
  assert.ok(Math.abs(pose.z - 0) < 1e-6);
  assert.ok(Math.abs(pose.y - 15) < 1e-6);
  assert.equal(pose.roadName, 'Via del Campo');
  // Tangent is (+1, 0); VehiclePhysicsEngine forward = (-sin(yaw), 0, -cos(yaw)) => yaw = -PI/2
  const fwdX = -Math.sin(pose.yawRad);
  const fwdZ = -Math.cos(pose.yawRad);
  assert.ok(Math.abs(fwdX - 1) < 1e-6, `expected fwdX=1, got ${fwdX}`);
  assert.ok(Math.abs(fwdZ - 0) < 1e-6, `expected fwdZ=0, got ${fwdZ}`);
});

test('VehiclePhysicsEngine disables square bound clamp when setCustomGroundSampler receives Infinity', async () => {
  const { VehiclePhysicsEngine } = await import('../physics/vehiclePhysics');
  const { getSurfaceSpec } = await import('../physics/surfaces');
  const drySpec = getSurfaceSpec('dry_asphalt', 2);
  const flatDry = () => ({
    height: 0,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    surface: drySpec,
    onRamp: false,
  });

  const engine = new VehiclePhysicsEngine();
  engine.setCustomGroundSampler(flatDry, Infinity);
  // Teleport far beyond legacy 8000m wall and step physics
  engine.reset(9500, 9500, -Math.PI / 2, 0);
  const before = engine.getTelemetrySnapshot();
  assert.ok(before.posX >= 9499, `expected posX >= 9499 after reset, got ${before.posX}`);
  for (let i = 0; i < 60; i++) {
    engine.step(1 / 60, { throttle: 0.7, brake: 0, steer: 0, handbrake: false });
  }
  const after = engine.getTelemetrySnapshot();
  assert.ok(after.posX > 9500, `expected unbounded driving past 9500m, got ${after.posX}`);
});

test('smoothElevationGridGaussian5x5 (3 passes) attenuates noise ripples strongly while keeping flat plains exact', () => {
  const size = 9;
  const flat = new Float32Array(size * size);
  flat.fill(245.5);
  const smoothedFlat = smoothElevationGridGaussian5x5(flat, size, 3);
  assert.ok(Math.abs(smoothedFlat[40] - 245.5) < 1e-4);

  const spiky = new Float32Array(size * size);
  spiky.fill(100);
  spiky[4 * size + 4] = 180;
  const g1 = smoothElevationGridGaussian5x5(spiky, size, 1);
  const g3 = smoothElevationGridGaussian5x5(spiky, size, 3);
  assert.ok(g3[4 * size + 4] < g1[4 * size + 4], '3 passes must smooth more than 1 pass');
  assert.ok(g3[4 * size + 4] < 118, `expected peak strongly damped, got ${g3[4 * size + 4]}`);
});

test('carveTerrainGridForRoads lowers terrain vertices >= 0.42m below road within halfW + 6m without modifying raw grid', () => {
  const size = 11; // 10m spacing over [-50, +50]
  const raw = new Float32Array(size * size);
  raw.fill(100);
  const road = {
    id: 'r_flat',
    roadClass: 'primary',
    surface: 'dry_asphalt' as const,
    widthM: 8,
    isBridge: false,
    pointsXZ: [
      { x: 0, z: -40 },
      { x: 0, z: 40 },
    ],
    elevationsY: [0, 0], // baseElevationM = 100 => 100m ASL
    minX: 0,
    maxX: 0,
    minZ: -40,
    maxZ: 40,
  };
  const carved = carveTerrainGridForRoads(raw, size, -50, 50, -50, 50, [road], 100);
  // Raw array must stay intact for buildings
  assert.equal(raw[5 * size + 5], 100);
  // Centerline vertex (0,0) and adjacent (10,0) [halfW + 6m = 10m] must be lowered >= 0.42m
  assert.ok(
    carved[5 * size + 5] <= 100 - FREE_ROAM_ROAD_CARVE_DEPTH_M + 1e-4,
    `center vertex got ${carved[5 * size + 5]}`
  );
  assert.ok(
    carved[5 * size + 6] <= 100 - FREE_ROAM_ROAD_CARVE_DEPTH_M + 1e-4,
    `shoulder vertex got ${carved[5 * size + 6]}`
  );
  // Far corner (-50, -50) stays untouched
  assert.equal(carved[0], 100);
});

test('isBridgeRoadFeature and applyBridgeOverpassRamps detect layer > 0 bridges and raise deck +5.0m with smooth ramps', () => {
  assert.equal(isBridgeRoadFeature({ brunnel: 'bridge' }), true);
  assert.equal(isBridgeRoadFeature({ layer: 1 }), true);
  assert.equal(isBridgeRoadFeature({ layer: '2' }), true);
  assert.equal(isBridgeRoadFeature({ layer: 0 }), false);
  assert.equal(isBridgeRoadFeature({}), false);

  const lower = {
    id: 'r_low',
    roadClass: 'primary',
    surface: 'dry_asphalt' as const,
    widthM: 8,
    isBridge: false,
    pointsXZ: [
      { x: -80, z: 0 },
      { x: 80, z: 0 },
    ],
    elevationsY: [0, 0],
    minX: -80,
    maxX: 80,
    minZ: 0,
    maxZ: 0,
  };
  const bridge: FreeRoamRoadSegment = {
    id: 'r_bridge',
    roadClass: 'secondary',
    surface: 'dry_asphalt' as const,
    widthM: 7,
    isBridge: true,
    pointsXZ: [
      { x: 0, z: -70 },
      { x: 0, z: 70 },
    ],
    elevationsY: [0, 0],
    minX: 0,
    maxX: 0,
    minZ: -70,
    maxZ: 70,
  };
  applyBridgeOverpassRamps([lower, bridge]);
  assert.equal(bridge.hasBridgeCrossing, true);
  // Endpoints remain grounded at 0m
  assert.ok(Math.abs(bridge.elevationsY[0]) < 1e-4);
  assert.ok(Math.abs(bridge.elevationsY[bridge.elevationsY.length - 1]) < 1e-4);
  // Midpoint over lower road rises cleanly to +5.0m clearance
  const midIdx = Math.floor(bridge.elevationsY.length / 2);
  assert.ok(
    bridge.elevationsY[midIdx] >= FREE_ROAM_BRIDGE_CLEARANCE_M - 1e-3,
    `expected deck >= +5.0m, got ${bridge.elevationsY[midIdx]}`
  );
});

test('sampleGround syncs road surface to 0.000m, disambiguates bridge vs underpass with yHint, and never jumps to 0 past tile edge', () => {
  const engine = new FreeRoamWorldEngine();
  const size = 5;
  const rawGrid = new Float32Array(size * size);
  rawGrid.fill(250); // 250m ASL plateau
  const elev = {
    size,
    rawSmoothedAslM: rawGrid,
    heightsAslM: rawGrid,
    minX: -100,
    maxX: 100,
    minZ: -100,
    maxZ: 100,
  };
  const lower = {
    id: 'r_low',
    roadClass: 'primary',
    surface: 'dry_asphalt' as const,
    widthM: 8,
    isBridge: false,
    pointsXZ: [
      { x: -80, z: 0 },
      { x: 80, z: 0 },
    ],
    elevationsY: [10, 14], // sloped road -> midpoint (0,0) = 12.000m
    minX: -80,
    maxX: 80,
    minZ: 0,
    maxZ: 0,
  };
  const overpass = {
    id: 'r_over',
    roadClass: 'secondary',
    surface: 'dry_asphalt' as const,
    widthM: 7,
    isBridge: true,
    pointsXZ: [
      { x: 0, z: -60 },
      { x: 0, z: 60 },
    ],
    elevationsY: [12, 12],
    minX: 0,
    maxX: 0,
    minZ: -60,
    maxZ: 60,
  };
  applyBridgeOverpassRamps([lower, overpass]);
  // Inject synthetic chunk directly into engine for pure unit testing
  (engine as unknown as { baseElevationM: number; loadedChunks: Map<string, unknown> }).baseElevationM = 200;
  (engine as unknown as { loadedChunks: Map<string, unknown> }).loadedChunks.set('14/0/0', {
    data: {
      key: '14/0/0',
      coord: { z: 14, x: 0, y: 0 },
      elevation: elev,
      roads: [lower, overpass],
      minorPaths: [],
      buildings: [],
      parks: [],
      waterPolygons: [],
      streetLabels: [],
      hasWater: false,
      hasSea: false,
      rawPois: [],
    },
  });

  // Exact 0.000m sync along lower road away from crossing: x = 40 -> 10 + 4 * (120/160) = 13.000m
  const onRoad = engine.sampleGround(40, 0, 13.0, 0);
  assert.ok(Math.abs(onRoad.height - 13.0) < 1e-6, `expected exact 13.0m, got ${onRoad.height}`);

  // At crossing (0, 0): yHint near 12 -> stays on lower road (~12m); yHint near 17 -> stays on overpass (~17m)
  const under = engine.sampleGround(0, 0, 12.1, 0);
  const over = engine.sampleGround(0, 0, 17.1, 0);
  assert.ok(Math.abs(under.height - 12.0) < 0.05, `expected underpass ~12m, got ${under.height}`);
  assert.ok(over.height >= 16.9, `expected overpass >= 17m, got ${over.height}`);

  // Outside tile edge (500, 500): must clamp to nearest loaded chunk elevation (+50m local), NEVER 0!
  const edgeFallback = engine.sampleGround(500, 500, 50, 0);
  assert.ok(Math.abs(edgeFallback.height - 50) < 1e-4, `expected clamped 50m, got ${edgeFallback.height}`);
});

test('gpsScreenClickToWorldXZ exactly inverts Heading-Up rotation across arbitrary yaw angles', () => {
  const cx = 170;
  const cy = 176.8;
  const pxPerM = (340 * 0.52) / 180;
  const carX = 123.4;
  const carZ = -87.2;
  const targetX = 195.8;
  const targetZ = -31.5;

  for (const yaw of [0, 0.72, -1.57, 2.65, Math.PI]) {
    const cosY = Math.cos(-yaw);
    const sinY = Math.sin(-yaw);
    const dx = targetX - carX;
    const dz = targetZ - carZ;
    const clickX = cx + (dx * cosY - dz * sinY) * pxPerM;
    const clickY = cy + (dx * sinY + dz * cosY) * pxPerM;
    const back = gpsScreenClickToWorldXZ(clickX, clickY, cx, cy, pxPerM, carX, carZ, yaw);
    assert.ok(Math.abs(back.x - targetX) < 1e-6, `yaw=${yaw} x mismatch: ${back.x} vs ${targetX}`);
    assert.ok(Math.abs(back.z - targetZ) < 1e-6, `yaw=${yaw} z mismatch: ${back.z} vs ${targetZ}`);
  }
});

test('adjustArchBuildingMinHeight clears highest uphill crossing road by +4.8m when centroid is downhill', () => {
  const downhillBuilding = {
    id: 'b_hill_arch',
    polygon: [
      { x: -12, z: -12 },
      { x: 12, z: -12 },
      { x: 12, z: 12 },
      { x: -12, z: 12 },
    ],
    centroidX: 0,
    centroidZ: 0,
    minX: -12,
    maxX: 12,
    minZ: -12,
    maxZ: 12,
    groundY: 10, // Downhill centroid is 4m lower than the uphill crossing road
    minY: 10,
    maxY: 24,
    heightM: 14,
    minHeightM: 0,
    color: '#d9c2a3',
    isPart: false,
  };
  const crossingRoads = [
    {
      pointsXZ: [
        { x: -20, z: -8 },
        { x: 20, z: -8 },
      ],
      widthM: 6,
      elevationsY: [10.5, 10.5], // Lower crossing
    },
    {
      pointsXZ: [
        { x: -20, z: 8 },
        { x: 20, z: 8 },
      ],
      widthM: 6,
      elevationsY: [13.2, 14.0], // Highest uphill crossing at 14.0m
    },
  ];

  const raised = adjustArchBuildingMinHeight(downhillBuilding, crossingRoads);
  assert.ok(
    raised.minY >= 14.0 + 4.8 - 1e-6,
    `expected arch minY >= 18.8m (maxRoadY 14.0 + 4.8), got ${raised.minY}`
  );
  assert.ok(
    raised.minHeightM >= 8.8 - 1e-6,
    `expected minHeightM >= 8.8m, got ${raised.minHeightM}`
  );
  assert.ok(raised.heightM >= raised.minHeightM + 2.0 - 1e-6);
});
