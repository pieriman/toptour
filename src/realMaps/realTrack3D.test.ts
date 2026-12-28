import test from 'node:test';
import assert from 'node:assert/strict';
import { VehiclePhysicsEngine } from '../physics/vehiclePhysics';
import { DEFAULT_VEHICLE_SETUP, TIRE_COMPOUND_PROFILES, VEHICLE_PRESETS } from '../physics/vehicleConfig';
import { SURFACE_CATALOG } from '../physics/surfaces';
import {
  ROAD_DECK_Y_OFFSET,
  buildRoadEdgeLinesGeometry,
  classifyBuildingFacadeStyle,
  computeNonFoldingEdgePoints,
  computeRealTrackBrakeMarkers,
  computeVisualTerrainVertexY,
  generateAltitudeTreePlacements,
  selectAltitudeTreeArchetype,
} from './realTrack3D';
import {
  ROAD_CENTER_LINE_MIN_WIDTH_M,
  appendDashedCenterLineQuads,
  shouldDrawRoadCenterLine,
} from './realWorldVisuals';
import {
  MAX_SKID_CONNECT_DIST_M,
  MAX_SKID_Y_JUMP_M,
  SKID_GROUND_OFFSET_M,
  computeTireParticleFloorY,
  computeTireSkidGroundY,
  shouldConnectSkidPoints,
} from '../scene/tireEffects';
import {
  MAX_ASPHALT_UNDULATION_M,
  MAX_MANHOLE_BUMP_M,
  MAX_PATCH_BUMP_M,
  compileRealWorldTrack,
  createRealWorldGroundSampler,
  createRealWorldObstacleCollider,
  evaluateNaturalTerrainHeightOnly,
  sampleCompiledRoadLayerAt,
} from './realTrackPhysics';
import {
  DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  type RealMapScenario,
  type RealWorldTrackData,
  type RealWorldTrackPoint,
} from './types';

function makePoint(
  x: number,
  y: number,
  z: number,
  opts?: Partial<RealWorldTrackPoint>
): RealWorldTrackPoint {
  return {
    lat: 45 + -z / 111111,
    lon: 10 + x / 78500,
    x,
    y,
    z,
    rawElevationM: opts?.rawElevationM ?? 200 + y,
    widthM: opts?.widthM ?? 10,
    rawWidthM: (opts?.widthM ?? 10) / 1.25,
    surface: opts?.surface ?? 'dry_asphalt',
    osmSurface: opts?.surface === 'dirt_mud' ? 'gravel' : 'asphalt',
    roadClass: opts?.roadClass ?? 'secondary',
    roadUse: 'road',
    laneCount: 2,
    isBridge: opts?.isBridge ?? false,
    isTunnel: false,
    streetName: opts?.streetName,
  };
}

function makeBaseTrack(
  points: RealWorldTrackPoint[],
  overrides?: {
    scenario?: RealMapScenario;
    buildings?: RealWorldTrackData['buildings'];
    waterPolygons?: RealWorldTrackData['waterPolygons'];
    sideStreets?: RealWorldTrackData['sideStreets'];
    isClosedLoop?: boolean;
    closureDistanceM?: number;
    minElevationM?: number;
  }
): RealWorldTrackData {
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(...points.map((p) => p.y));
  const baseEle = points[0].rawElevationM - points[0].y;
  return {
    id: 'test_rw_track',
    version: 1,
    extractedAt: Date.now(),
    originLat: points[0].lat,
    originLon: points[0].lon,
    config: {
      name: 'Test Circuito Reale',
      scenario: overrides?.scenario ?? 'circuit',
      topology: overrides?.isClosedLoop ? 'loop_gp' : 'point_to_point',
      widthMode: 'real_125',
      fixedWidthM: 10,
      surfacePref: 'auto_osm',
    },
    waypoints: [
      { id: 'wp0', lat: points[0].lat, lon: points[0].lon, label: 'Start' },
      {
        id: 'wp1',
        lat: points[points.length - 1].lat,
        lon: points[points.length - 1].lon,
        label: 'Finish',
      },
    ],
    routingProvider: 'valhalla',
    warnings: [],
    points,
    buildings: overrides?.buildings ?? [],
    waterPolygons: overrides?.waterPolygons ?? [],
    sideStreets: overrides?.sideStreets,
    weather: null,
    stats: {
      totalLengthKm: 1.5,
      totalLengthM: 1500,
      elevationGainM: Math.max(0, maxY - minY),
      elevationLossM: 0,
      minElevationM: overrides?.minElevationM ?? baseEle + minY,
      maxElevationM: baseEle + maxY,
      maxSlopePct: 8,
      minWidthM: 10,
      maxWidthM: 10,
      asphaltPct: 100,
      dirtPct: 0,
      buildingCount: overrides?.buildings?.length ?? 0,
      waterCount: overrides?.waterPolygons?.length ?? 0,
      isClosedLoop: overrides?.isClosedLoop ?? false,
      closureDistanceM: overrides?.closureDistanceM ?? 150,
    },
    readyForStep2: true,
  };
}

test('Real track dynamic arena bound expands beyond 600m for multi-km routes', () => {
  const pts: RealWorldTrackPoint[] = [];
  for (let i = 0; i <= 40; i++) {
    pts.push(makePoint(i * 60, i * 1.5, -i * 25)); // Extends to x=2400, z=-1000
  }
  const compiled = compileRealWorldTrack(makeBaseTrack(pts));
  assert.ok(compiled.boundM >= 2700, `Expected dynamic boundM >= 2700, got ${compiled.boundM}`);

  const physics = new VehiclePhysicsEngine();
  physics.setCustomGroundSampler(
    createRealWorldGroundSampler(compiled),
    compiled.boundM,
    createRealWorldObstacleCollider(compiled)
  );
  assert.equal(physics.getTrackBoundM(), compiled.boundM);

  // Reset far beyond 600m (e.g. x=1200) and verify car is NOT clamped back to 600m
  physics.reset(1200, -500, -1.1, 30);
  physics.step(1 / 60, { throttle: 0.4, brake: 0, steer: 0, handbrake: false });
  const tel = physics.getTelemetrySnapshot();
  assert.ok(tel.posX > 1100, `Car should remain past 600m arena limit, got posX=${tel.posX}`);
});

test('Overpass and underpass layer sampling selects deck by yHint and leaves tunnel open', () => {
  // Lower road runs along Z=0 from X=0 to X=200 at y=0
  // Loop climbs smoothly to y=+8 and crosses over (X=100, Z=0) going North->South
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0),
    makePoint(50, 0, 0),
    makePoint(100, 0, 0),
    makePoint(150, 0, 0),
    makePoint(200, 0, 0),
    makePoint(220, 3, -60),
    makePoint(170, 6.5, -120),
    makePoint(100, 8.2, -90, { isBridge: true }),
    makePoint(100, 8.2, -30, { isBridge: true }),
    makePoint(100, 8.2, 0, { isBridge: true }),
    makePoint(100, 8.2, 40, { isBridge: true }),
    makePoint(100, 7.0, 90),
  ];

  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'circuit' }));
  const lowerSample = sampleCompiledRoadLayerAt(compiled, 100, 0, 0.4);
  const upperSample = sampleCompiledRoadLayerAt(compiled, 100, 0, 8.2);
  const meshGroundY = evaluateNaturalTerrainHeightOnly(compiled, 100, 0);

  assert.ok(lowerSample.onAsphalt, 'Car beneath bridge should detect lower asphalt');
  assert.ok(Math.abs(lowerSample.height) < 0.6, `Lower road height expected ~0m, got ${lowerSample.height}`);
  assert.ok(upperSample.onAsphalt && upperSample.onBridge, 'Car atop bridge should detect upper bridge deck');
  assert.ok(upperSample.height > 7.4, `Upper bridge height expected >7.4m, got ${upperSample.height}`);
  assert.ok(meshGroundY < 1.2, `Terrain mesh under bridge must stay low (<=1.2m), got ${meshGroundY}`);

  // No bridge pier should stand inside the lower roadway at (100, 0)
  for (const pier of compiled.bridgePiers) {
    const distFromUnderpassCenter = Math.abs(pier.z);
    if (Math.abs(pier.x - 100) < 12) {
      assert.ok(
        distFromUnderpassCenter >= 5.5,
        `Bridge pier at (${pier.x.toFixed(1)}, ${pier.z.toFixed(1)}) must stay outside lower road`
      );
    }
  }
});

test('Hairpin corner miterScale clamps strictly <= 1.25 to prevent curb/barrier wings', () => {
  // Sharp 180-deg hairpin turning right back parallel 12m away
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0),
    makePoint(0, 0, -40),
    makePoint(0, 0, -80),
    makePoint(6, 0, -90),
    makePoint(12, 0, -80),
    makePoint(12, 0, -40),
    makePoint(12, 0, 0),
  ];
  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'track' }));
  assert.ok(compiled.stations.length >= 20);
  for (const st of compiled.stations) {
    assert.ok(
      st.miterScale >= 1.0 && st.miterScale <= 1.250001,
      `miterScale out of [1.0, 1.25]: ${st.miterScale}`
    );
  }
});

test('Start portal & spawnPose align strictly with tangent(0)', () => {
  // Start heading northeast (+X, -Z diagonal)
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0),
    makePoint(40, 0, -40),
    makePoint(80, 0, -80),
    makePoint(120, 0, -120),
  ];
  const compiled = compileRealWorldTrack(makeBaseTrack(pts));
  const fwdX = -Math.sin(compiled.spawnPose.yawRad);
  const fwdZ = -Math.cos(compiled.spawnPose.yawRad);
  const dot = fwdX * compiled.startTangent.x + fwdZ * compiled.startTangent.z;
  assert.ok(dot > 0.99, `Expected spawn heading aligned with curve.getTangentAt(0), dot=${dot}`);
});

test('Step 2.2 scenario rules: circuit hybrid (urban walls + countryside open curbs), track runoff+walls, rally tight/bridge guardrails only', () => {
  const pts: RealWorldTrackPoint[] = [];
  // Straight near urban cluster (z: 0..-40), then open straight (z: -100..-180), then tight country corner (z: -200..-222)
  for (let i = 0; i <= 10; i++) pts.push(makePoint(0, 0, -i * 20));
  pts.push(makePoint(18, 0, -218));
  pts.push(makePoint(42, 0, -222));
  pts.push(makePoint(65, 0, -200));

  const urbanBuilding = {
    id: 'b_urban_1',
    pointsXZ: [
      { x: 14, z: -25 },
      { x: 26, z: -25 },
      { x: 26, z: -45 },
      { x: 14, z: -45 },
    ],
    pointsLatLon: [],
    centroidX: 20,
    centroidZ: -35,
    heightM: 14,
    minHeightM: 0,
    isPart: false,
  };

  // 1. Circuit: urban stretch (<35m) has concrete walls; open countryside (!isUrbanZone) drops walls while keeping curbs
  const circuitCompiled = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'circuit', buildings: [urbanBuilding] })
  );
  assert.equal(circuitCompiled.buildings.length, 1);
  const urbanStations = circuitCompiled.stations.filter((s) => s.isUrbanZone);
  const countryStations = circuitCompiled.stations.filter((s) => !s.isUrbanZone && !s.isBridge);
  assert.ok(urbanStations.length > 0 && countryStations.length > 0);
  assert.ok(
    urbanStations.every((s) => s.barrierStyle === 'concrete' && s.hasLeftBarrier && s.hasRightBarrier),
    'Circuit urban zones (<35m) must have concrete racing barriers'
  );
  assert.ok(
    countryStations.every((s) => s.barrierStyle === 'none' && !s.hasLeftBarrier),
    'Circuit open countryside must remove walls'
  );
  assert.ok(
    circuitCompiled.stations.some((s) => s.hasCurbs),
    'Circuit curves must receive realistic apex/exit curbs'
  );
  assert.ok(
    circuitCompiled.stations.some((s) => !s.hasCurbs),
    'Circuit pure straights must NOT have continuous curbs'
  );

  // 2. Track: removes all urban houses, adds curbs + gravel runoff + outer concrete walls
  const trackCompiled = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'track', buildings: [urbanBuilding] })
  );
  assert.equal(trackCompiled.buildings.length, 0, 'Track scenario must remove urban buildings');
  assert.ok(trackCompiled.stations.some((s) => s.runoffRightM >= 3.2));
  assert.ok(trackCompiled.stations.every((s) => s.barrierStyle === 'concrete'));
  assert.ok(trackCompiled.stations.some((s) => s.hasCurbs), 'Track curves must have curbs');
  assert.ok(trackCompiled.stations.some((s) => !s.hasCurbs), 'Track straights must stay curb-free');
  const runoffSample = sampleCompiledRoadLayerAt(trackCompiled, 7.5, -40, 0);
  assert.equal(runoffSample.surfaceType, 'dirt_mud', 'Track scenario runoff should sample gravel/dirt');

  // 3. Rally: keeps buildings, zero curbs, guardrails ONLY on tight/exposed bends & bridges outside towns
  const rallyCompiled = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'rally', buildings: [urbanBuilding] })
  );
  assert.equal(rallyCompiled.buildings.length, 1);
  assert.ok(rallyCompiled.stations.every((s) => !s.hasCurbs), 'Rally must have zero racing curbs');
  assert.ok(
    rallyCompiled.barrierSegments.every((b) => b.style === 'guardrail'),
    'Rally barriers must be metallic guardrails only'
  );
  const rallyUrban = rallyCompiled.stations.filter((s) => s.isUrbanZone && !s.isBridge);
  const rallyCountryStraight = rallyCompiled.stations.filter(
    (s) => !s.isUrbanZone && !s.isBridge && !s.isTightCorner && Math.abs(s.tanY) <= 0.065
  );
  const rallyCountryTight = rallyCompiled.stations.filter((s) => !s.isUrbanZone && s.isTightCorner);
  assert.ok(rallyUrban.every((s) => s.barrierStyle === 'none'), 'Rally town stretches have no guardrails');
  assert.ok(
    rallyCountryStraight.every((s) => s.barrierStyle === 'none'),
    'Rally gentle/straight country stretches stay natural without guardrails'
  );
  assert.ok(
    rallyCountryTight.length > 0 && rallyCountryTight.every((s) => s.barrierStyle === 'guardrail'),
    'Rally tight country corners must place metallic highway guardrails'
  );
});

test('Coastal sea plane and water polygon -8m basin + altitude tree archetypes', () => {
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { rawElevationM: 12 }),
    makePoint(60, 0, 0, { rawElevationM: 12 }),
    makePoint(120, 0, 0, { rawElevationM: 12 }),
  ];
  const harborPoly = {
    id: 'harbor',
    pointsXZ: [
      { x: 10, z: 30 },
      { x: 90, z: 30 },
      { x: 90, z: 100 },
      { x: 10, z: 100 },
    ],
    pointsLatLon: [],
    waterClass: 'ocean',
    intermittent: false,
  };

  const compiled = compileRealWorldTrack(
    makeBaseTrack(pts, { waterPolygons: [harborPoly], minElevationM: 0 })
  );
  assert.equal(compiled.hasCoastalSea, true);
  assert.equal(compiled.seaLevelLocalY, -12);

  const basinY = evaluateNaturalTerrainHeightOnly(compiled, 50, 60);
  assert.ok(basinY <= -19.9, `Water polygon terrain should carve to -8m below sea (-20m), got ${basinY}`);

  assert.equal(selectAltitudeTreeArchetype(1600, 0.2), 'conifer');
  assert.equal(selectAltitudeTreeArchetype(450, 0.2), 'broadleaf');
  assert.equal(selectAltitudeTreeArchetype(18, 0.8), 'coastal_palm');
});

test('Live VehiclePhysicsEngine drives smoothly along real sloped asphalt + dirt route and collides horizontally with buildings', () => {
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { surface: 'dry_asphalt', widthM: 12 }),
    makePoint(0, 1.5, -60, { surface: 'dry_asphalt', widthM: 12 }),
    makePoint(0, 3.0, -120, { surface: 'dirt_mud', widthM: 12 }),
    makePoint(0, 4.5, -180, { surface: 'dirt_mud', widthM: 12 }),
  ];
  const sideHouse = {
    id: 'b_side',
    pointsXZ: [
      { x: 11, z: -20 },
      { x: 22, z: -20 },
      { x: 22, z: -38 },
      { x: 11, z: -38 },
    ],
    pointsLatLon: [],
    centroidX: 16.5,
    centroidZ: -29,
    heightM: 10,
    minHeightM: 0,
    isPart: false,
  };

  const compiled = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'circuit', buildings: [sideHouse] })
  );
  const physics = new VehiclePhysicsEngine();
  physics.setVehicleSetup(VEHICLE_PRESETS[1].setup);
  physics.setCustomGroundSampler(
    createRealWorldGroundSampler(compiled),
    compiled.boundM,
    createRealWorldObstacleCollider(compiled)
  );
  physics.reset(
    compiled.spawnPose.x,
    compiled.spawnPose.z,
    compiled.spawnPose.yawRad,
    compiled.spawnPose.y
  );

  // Accelerate straight up the climb into the dirt section (7 seconds)
  let hitDirtSurface = false;
  for (let i = 0; i < 420; i++) {
    physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    const tel = physics.getTelemetrySnapshot();
    if (tel.wheels.FL.surfaceType === 'dirt_mud') hitDirtSurface = true;
  }
  const endTel = physics.getTelemetrySnapshot();
  assert.ok(endTel.speedKmh > 55, `Vehicle should accelerate past 55 km/h on real track, got ${endTel.speedKmh}`);
  assert.ok(endTel.posZ < -85, `Vehicle should climb along -Z route, got posZ=${endTel.posZ}`);
  assert.ok(endTel.posY > 1.5, `Vehicle should gain real elevation along spline, got posY=${endTel.posY}`);
  assert.ok(hitDirtSurface, 'Vehicle tires should detect OSM dirt_mud surface transition');

  // Verify building horizontal collision pushes horizontally without NaN or vertical flip
  const collider = createRealWorldObstacleCollider(compiled);
  const obsHit = collider.evaluateObstacle(11.2, 0.5, -28, 0.9, 2.1, 1, 0);
  assert.ok(obsHit !== null && obsHit.pushX < 0, 'Expected horizontal push away from building wall');
});

test('Step 2.1: Continuous CatmullRomCurve3 physics sampler is transversely flat with zero asphalt roughness', () => {
  // Smooth S-bend climb
  const pts: RealWorldTrackPoint[] = [];
  for (let i = 0; i <= 32; i++) {
    const z = -i * 10;
    const x = Math.sin(i * 0.16) * 28;
    const y = i * 0.75 + Math.sin(i * 0.2) * 0.8;
    pts.push(makePoint(x, y, z, { widthM: 9.2, roadClass: 'residential' }));
  }

  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'rally' }));
  const groundSampler = createRealWorldGroundSampler(compiled);

  // Verify dense station resolution (<= 2.2m average chord step) and enforced >= 8.5m width floor
  const avgStep = compiled.totalLengthM / Math.max(1, compiled.stations.length - 1);
  assert.ok(avgStep <= 2.2, `Expected dense <= 2.2m station step, got ${avgStep.toFixed(2)}m`);
  assert.ok(compiled.stations.every((s) => s.widthM >= 8.5), 'Expected >= 8.5m road width');

  // Check cross-section flatness & purely longitudinal normal at multiple curved climb stations
  for (const idx of [20, 45, 70, 95]) {
    const st = compiled.stations[Math.min(compiled.stations.length - 1, idx)];
    const center = sampleCompiledRoadLayerAt(compiled, st.x, st.z, st.y);
    const leftEdge = sampleCompiledRoadLayerAt(
      compiled,
      st.x - st.rightX * 3.0,
      st.z - st.rightZ * 3.0,
      st.y
    );
    const rightEdge = sampleCompiledRoadLayerAt(
      compiled,
      st.x + st.rightX * 3.0,
      st.z + st.rightZ * 3.0,
      st.y
    );

    assert.ok(center.onAsphalt && leftEdge.onAsphalt && rightEdge.onAsphalt);
    // Zero lateral camber across straight/curved climb
    assert.ok(
      Math.abs(leftEdge.height - rightEdge.height) < 0.08,
      `Road cross-section should be transversely flat: L=${leftEdge.height.toFixed(3)}, R=${rightEdge.height.toFixed(3)}`
    );
    const crossSlopeDot = Math.abs(st.rightX * center.normalX + st.rightZ * center.normalZ);
    assert.ok(crossSlopeDot < 0.03, `Normal should be purely longitudinal, dot=${crossSlopeDot}`);

    // Zero asphalt roughness micro-bump even at high speed (42 m/s ~ 151 km/h)
    const sampleFast = groundSampler(st.x, st.z, st.y, 42);
    assert.equal(sampleFast.surface.roughnessAmplitude, 0);
    assert.equal(sampleFast.height, center.height);
  }
});

test('Step 2.1: Continuous soft-sliding barriers contain fast vehicle smoothly without rollover and terrain has gentle 12m shoulders', () => {
  const pts: RealWorldTrackPoint[] = [];
  for (let i = 0; i <= 36; i++) {
    pts.push(makePoint(0, i * 0.25, -i * 10, { widthM: 10.5, roadClass: 'secondary' }));
  }
  // Place urban buildings along the test stretch so 'circuit' places flush concrete racing barriers
  const urbanBuildings = [0, -50, -100, -150, -200].map((bz, idx) => ({
    id: `step21_b_${idx}`,
    pointsXZ: [
      { x: 18, z: bz + 10 },
      { x: 28, z: bz + 10 },
      { x: 28, z: bz - 10 },
      { x: 18, z: bz - 10 },
    ],
    pointsLatLon: [],
    centroidX: 23,
    centroidZ: bz,
    heightM: 14,
    minHeightM: 0,
    isPart: false,
  }));
  const compiled = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'circuit', buildings: urbanBuildings })
  );

  // Check gentle leveled shoulder at +9m outside road edge (halfW=5.25 -> edge at x=5.25, +9.25m = x=14.5)
  const shoulderY = evaluateNaturalTerrainHeightOnly(compiled, 14.5, -100);
  const deckY = sampleCompiledRoadLayerAt(compiled, 0, -100, 2.5).height;
  assert.ok(
    Math.abs(shoulderY - deckY) < 0.25,
    `12m terrain shoulder should sit level with road (${deckY.toFixed(2)}), got ${shoulderY.toFixed(2)}`
  );

  const physics = new VehiclePhysicsEngine();
  physics.setVehicleSetup(VEHICLE_PRESETS[1].setup);
  physics.setCustomGroundSampler(
    createRealWorldGroundSampler(compiled),
    compiled.boundM,
    createRealWorldObstacleCollider(compiled)
  );
  // Spawn angled slightly toward the right urban racing barrier and accelerate into it for 6s
  physics.reset(2.8, -10, -0.18, compiled.spawnPose.y);
  for (let i = 0; i < 360; i++) {
    physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const tel = physics.getTelemetrySnapshot();
  assert.ok(Number.isFinite(tel.posX) && Number.isFinite(tel.posY) && Number.isFinite(tel.posZ));
  assert.ok(tel.posX <= 7.2, `Continuous barrier should contain car horizontally, posX=${tel.posX.toFixed(2)}`);
  assert.ok(tel.speedKmh > 55, `Soft sliding barrier scrape should preserve speed, got ${tel.speedKmh.toFixed(1)} km/h`);
  assert.ok(tel.posZ < -65, `Car should slide forward along track, got posZ=${tel.posZ.toFixed(1)}`);

  // Also verify 'track' scenario outer wall behind gravel runoff contains vehicle smoothly without rollover
  const trackCompiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'track' }));
  physics.setCustomGroundSampler(
    createRealWorldGroundSampler(trackCompiled),
    trackCompiled.boundM,
    createRealWorldObstacleCollider(trackCompiled)
  );
  physics.reset(2.8, -10, -0.18, trackCompiled.spawnPose.y);
  for (let i = 0; i < 360; i++) {
    physics.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const telTrack = physics.getTelemetrySnapshot();
  assert.ok(telTrack.posX <= 10.3, `Track outer barrier should contain car past runoff, posX=${telTrack.posX.toFixed(2)}`);
  assert.ok(telTrack.speedKmh > 15 && telTrack.speedKmh < 75, `Track sand/gravel runoff should decelerate car realistically while staying movable, got ${telTrack.speedKmh.toFixed(1)} km/h`);
});

test('Step 2.1-bis: Centripetal spline + <5m/>145deg cleaner prevents bow-tie twists and skips barriers crossing distant road asphalt', () => {
  // Outbound leg goes north (x=0, z=0..-160) with a noisy <5m point and >145deg micro-zigzag spike,
  // loops around at top, and returns parallel overlapping/adjacent at x=3, z=-160..0 at same Y=0!
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 10 }),
    makePoint(0, 0, -40, { widthM: 10 }),
    makePoint(0.5, 0, -41.5, { widthM: 10 }), // < 5m noisy duplicate
    makePoint(0, 0, -80, { widthM: 10 }),
    makePoint(0.4, 0, -68, { widthM: 10 }), // > 145deg local backtrack spike
    makePoint(0, 0, -120, { widthM: 10 }),
    makePoint(0, 0, -160, { widthM: 10 }),
    makePoint(35, 0, -195, { widthM: 10 }),
    makePoint(70, 0, -160, { widthM: 10 }),
    makePoint(50, 0, -90, { widthM: 10 }),
    makePoint(14, 0, -70, { widthM: 10 }),
    makePoint(2, 0, -60, { widthM: 10 }), // Crosses straight across outbound x=0 leg at z=-60
    makePoint(-16, 0, -50, { widthM: 10 }),
  ];

  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'circuit' }));
  assert.equal(compiled.curve.curveType, 'centripetal');

  // Every adjacent station must preserve positive right-normal dot product (never swap left & right!)
  for (let i = 1; i < compiled.stations.length; i++) {
    const prev = compiled.stations[i - 1];
    const cur = compiled.stations[i];
    const dotRight = prev.rightX * cur.rightX + prev.rightZ * cur.rightZ;
    assert.ok(
      dotRight > 0,
      `Left/Right XZ normal inverted between stations ${i - 1} and ${i}: dot=${dotRight}`
    );
    assert.ok(cur.miterScale <= 1.250001);
  }

  // No ground-level barrier segment may cut across the lower carriageway at (x=0, z=-60);
  // any upper bridge parapet passing overhead must sit cleanly elevated (>= +5.0m).
  for (const b of compiled.barrierSegments) {
    const mx = (b.ax + b.bx) * 0.5;
    const mz = (b.az + b.bz) * 0.5;
    if (Math.abs(mz - -60) < 1.2 && Math.abs(mx) < 4.2) {
      assert.ok(
        b.isBridge && b.ay >= 5.0 && b.by >= 5.0,
        `Ground-level barrier midpoint (${mx.toFixed(2)}, ${mz.toFixed(2)}, y=${b.ay.toFixed(2)}) cuts across lower carriageway!`
      );
    }
  }
});

test('Step 2.1-ter: Visual road deck matches physics sampler height to 0.00m and terrain stays <= nearestRoadY - 0.12m near curved roads', () => {
  assert.equal(ROAD_DECK_Y_OFFSET, 0, 'Visual road deck offset must be 0.00m');

  const pts: RealWorldTrackPoint[] = [];
  for (let i = 0; i <= 28; i++) {
    const angle = (i / 28) * Math.PI * 1.1;
    const x = Math.sin(angle) * 45;
    const z = -Math.cos(angle) * 45 + 45;
    const y = i * 0.35;
    pts.push(makePoint(x, y, z, { widthM: 10 }));
  }
  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'rally' }));

  // 1. Exact 0.00m agreement between visual road vertex Y (st.y + ROAD_DECK_Y_OFFSET) and physics sampler
  for (const idx of [0, 8, 22, compiled.stations.length - 1]) {
    const st = compiled.stations[idx];
    const visualY = st.y + ROAD_DECK_Y_OFFSET;
    const phys = sampleCompiledRoadLayerAt(compiled, st.x, st.z, st.y);
    assert.ok(phys.onAsphalt);
    assert.ok(
      Math.abs(visualY - phys.height) < 0.005,
      `Visual road Y (${visualY.toFixed(4)}) and physics height (${phys.height.toFixed(4)}) must match within millimeters`
    );
  }

  // 2. Terrain vertices within halfW + 4.5m of any ground-level road point stay strictly <= nearestRoadY - 0.12m
  const samples = compiled.splineClearance.samples;
  for (let i = 0; i < samples.length; i += 3) {
    const s = samples[i];
    for (const dx of [-s.halfW - 3.0, -s.halfW - 0.5, 0, s.halfW + 0.5, s.halfW + 3.0]) {
      for (const dz of [-2.0, 2.0]) {
        const wx = s.x + dx;
        const wz = s.z + dz;
        const { meshH } = computeVisualTerrainVertexY(compiled, wx, wz, 12);
        // Find true nearest ground road Y around (wx, wz)
        let nearestRoadY = Infinity;
        for (const cand of samples) {
          if (Math.hypot(wx - cand.x, wz - cand.z) <= cand.halfW + 4.5) {
            if (cand.y < nearestRoadY) nearestRoadY = cand.y;
          }
        }
        if (nearestRoadY < Infinity) {
          assert.ok(
            meshH <= nearestRoadY - 0.12 + 1e-6,
            `Terrain vertex at (${wx.toFixed(1)}, ${wz.toFixed(1)}) has meshH=${meshH.toFixed(3)} > nearestRoadY - 0.12 (${(nearestRoadY - 0.12).toFixed(3)})`
          );
        }
      }
    }
  }
});

test('Step 2.1-ter: 3m spline clearance keeps all trees and buildings >= halfW + 4.5m clear across parallel/loopback streets', () => {
  // Two parallel legs 22m apart (outbound x=0, return x=22) so trees offset 8.5..44m from x=0 would land on x=22 without global 3m spline check!
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 10 }),
    makePoint(0, 0, -50, { widthM: 10 }),
    makePoint(0, 0, -100, { widthM: 10 }),
    makePoint(0, 0, -150, { widthM: 10 }),
    makePoint(11, 0, -172, { widthM: 10 }),
    makePoint(22, 0, -150, { widthM: 10 }),
    makePoint(22, 0, -100, { widthM: 10 }),
    makePoint(22, 0, -50, { widthM: 10 }),
    makePoint(22, 0, 0, { widthM: 10 }),
  ];

  const badMedianBuilding = {
    id: 'b_road_center',
    pointsXZ: [
      { x: 18, z: -80 },
      { x: 26, z: -80 },
      { x: 26, z: -72 },
      { x: 18, z: -72 },
    ],
    pointsLatLon: [],
    centroidX: 22,
    centroidZ: -76,
    heightM: 10,
    minHeightM: 0,
    isPart: false,
  };
  const validOuterBuilding = {
    id: 'b_outer_ok',
    pointsXZ: [
      { x: 32, z: -80 },
      { x: 42, z: -80 },
      { x: 42, z: -70 },
      { x: 32, z: -70 },
    ],
    pointsLatLon: [],
    centroidX: 37,
    centroidZ: -75,
    heightM: 12,
    minHeightM: 0,
    isPart: false,
  };

  const compiled = compileRealWorldTrack(
    makeBaseTrack(pts, {
      scenario: 'circuit',
      buildings: [badMedianBuilding, validOuterBuilding],
    })
  );
  assert.equal(compiled.buildings.length, 1);
  assert.equal(compiled.buildings[0].id, 'b_outer_ok');

  const trees = generateAltitudeTreePlacements(compiled, false);
  assert.ok(trees.length > 0, 'Expected roadside trees outside corridor');
  for (const t of trees) {
    for (const s of compiled.splineClearance.samples) {
      const dist = Math.hypot(t.x - s.x, t.z - s.z);
      assert.ok(
        dist >= s.halfW + 4.5 - 1e-4,
        `Tree at (${t.x.toFixed(1)}, ${t.z.toFixed(1)}) is too close (${dist.toFixed(2)}m < ${(s.halfW + 4.5).toFixed(2)}m) to spline at (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`
      );
    }
  }
});

test('Step 2.2: <80m coastal sea, >24m glass tower facade classification, winter vegetation & negative-Y skidmark anchor math', () => {
  // 1. Coastal sea threshold (< 80m ASL) even without explicit ocean polygon
  const coastalPts = [
    makePoint(0, 0, 0, { rawElevationM: 55 }),
    makePoint(50, 0, 0, { rawElevationM: 55 }),
    makePoint(100, 0, 0, { rawElevationM: 55 }),
  ];
  const coastalCompiled = compileRealWorldTrack(makeBaseTrack(coastalPts, { minElevationM: 55 }));
  assert.equal(coastalCompiled.hasCoastalSea, true);
  assert.equal(coastalCompiled.seaLevelLocalY, -55);

  const highlandPts = [
    makePoint(0, 0, 0, { rawElevationM: 220 }),
    makePoint(50, 0, 0, { rawElevationM: 220 }),
    makePoint(100, 0, 0, { rawElevationM: 220 }),
  ];
  const highlandCompiled = compileRealWorldTrack(makeBaseTrack(highlandPts, { minElevationM: 220 }));
  assert.equal(highlandCompiled.hasCoastalSea, false);

  // 2. Building facade style (>24m -> glass_tower vs <=24m -> masonry)
  assert.equal(classifyBuildingFacadeStyle(14), 'masonry');
  assert.equal(classifyBuildingFacadeStyle(24), 'masonry');
  assert.equal(classifyBuildingFacadeStyle(28), 'glass_tower');

  // 3. Altitude + winter vegetation archetypes
  assert.equal(selectAltitudeTreeArchetype(450, 0.2, false), 'broadleaf');
  assert.equal(selectAltitudeTreeArchetype(450, 0.85, false), 'cypress');
  assert.equal(selectAltitudeTreeArchetype(25, 0.4, false), 'maritime_pine');
  assert.equal(selectAltitudeTreeArchetype(25, 0.8, false), 'coastal_palm');
  assert.equal(selectAltitudeTreeArchetype(25, 0.8, true), 'conifer');

  // 4. Tire skidmarks & particle floors follow negative-Y downhill slopes without clamping above 0
  const downhillWheelWorldY = -18.5;
  const wheelRadius = 0.34;
  const skidY = computeTireSkidGroundY(downhillWheelWorldY, wheelRadius);
  const floorY = computeTireParticleFloorY(downhillWheelWorldY, wheelRadius);
  assert.ok(Math.abs(skidY - (-18.5 - 0.34 + SKID_GROUND_OFFSET_M)) < 1e-6);
  assert.ok(skidY < -18.0 && floorY < -18.0);
});

test('Step 2.2-bis: 0.000m linear roadSamples physics/mesh sync, automatic +5.5m cosine overpass bridges & 1.2m skidmark guards', () => {
  // 1. Exact 0.000m match between visual ribbon segment lerp(s0.y, s1.y, segT) and physics ground sampler mid-segment
  const rampPts: RealWorldTrackPoint[] = [];
  for (let i = 0; i <= 20; i++) {
    const x = Math.sin(i * 0.14) * 35;
    const z = -i * 15;
    const y = Math.sin((i / 20) * Math.PI) * 12;
    rampPts.push(makePoint(x, y, z, { widthM: 10 }));
  }
  const rampCompiled = compileRealWorldTrack(makeBaseTrack(rampPts, { scenario: 'circuit' }));
  const sampler = createRealWorldGroundSampler(rampCompiled);
  for (const segIdx of [3, 18, 42, 75]) {
    const seg = rampCompiled.segments[Math.min(rampCompiled.segments.length - 1, segIdx)];
    for (const segT of [0.25, 0.5, 0.78]) {
      const px = seg.ax + seg.abx * segT;
      const pz = seg.az + seg.abz * segT;
      const visualTriY = seg.ay + (seg.by - seg.ay) * segT + ROAD_DECK_Y_OFFSET;
      const phys = sampler(px, pz, visualTriY, 20);
      assert.ok(
        Math.abs(phys.height - visualTriY) < 0.005,
        `Mid-segment height mismatch at seg=${segIdx} t=${segT}: phys=${phys.height.toFixed(6)}, visual=${visualTriY.toFixed(6)}`
      );
    }
  }

  // 2. Two streets crossing at (0, -90) initially BOTH at flat DEM elevation y=0 without isBridge tags:
  // must auto-detect crossing (|i-j| > 30) and smoothly elevate upper bridge to >= +5.5m with ~60m cosine ramp!
  const crossPts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 10 }),
    makePoint(0, 0, -45, { widthM: 10 }),
    makePoint(0, 0, -90, { widthM: 10 }), // underpass crossing point
    makePoint(0, 0, -135, { widthM: 10 }),
    makePoint(0, 0, -180, { widthM: 10 }),
    makePoint(55, 0, -180, { widthM: 10 }),
    makePoint(90, 0, -135, { widthM: 10 }),
    makePoint(90, 0, -90, { widthM: 10 }),
    makePoint(45, 0, -90, { widthM: 10 }),
    makePoint(0, 0, -90, { widthM: 10 }), // upper crossing point (> 60m later)
    makePoint(-45, 0, -90, { widthM: 10 }),
    makePoint(-90, 0, -90, { widthM: 10 }),
  ];
  const crossCompiled = compileRealWorldTrack(makeBaseTrack(crossPts, { scenario: 'circuit' }));
  const lowerAtCross = sampleCompiledRoadLayerAt(crossCompiled, 0, -90, 0.2);
  const upperAtCross = sampleCompiledRoadLayerAt(crossCompiled, 0, -90, 5.7);
  assert.ok(lowerAtCross.onAsphalt, 'Lower road at crossing must be drivable asphalt');
  assert.ok(upperAtCross.onAsphalt, 'Upper bridge at crossing must be drivable asphalt');
  assert.ok(
    lowerAtCross.height < 0.8,
    `Lower road should stay near ground y=0, got ${lowerAtCross.height.toFixed(2)}`
  );
  assert.ok(
    upperAtCross.height >= lowerAtCross.height + 5.45,
    `Upper bridge must lift >= +5.5m above lower road (${lowerAtCross.height.toFixed(2)}), got ${upperAtCross.height.toFixed(2)}`
  );

  // Verify car drives straight through lower road underneath bridge at 60+ km/h with zero wall/pier collision
  const physics = new VehiclePhysicsEngine();
  physics.setVehicleSetup(VEHICLE_PRESETS[1].setup);
  physics.setCustomGroundSampler(
    createRealWorldGroundSampler(crossCompiled),
    crossCompiled.boundM,
    createRealWorldObstacleCollider(crossCompiled)
  );
  physics.reset(0, -10, 0, lowerAtCross.height);
  for (let i = 0; i < 480; i++) {
    physics.step(1 / 60, { throttle: 0.9, brake: 0, steer: 0, handbrake: false });
  }
  const tel = physics.getTelemetrySnapshot();
  assert.ok(
    tel.posZ < -105 && tel.posY < 1.2 && tel.speedKmh > 75,
    `Vehicle should drive cleanly under the +5.5m overpass past z=-90: z=${tel.posZ.toFixed(1)}, y=${tel.posY.toFixed(2)}, v=${tel.speedKmh.toFixed(1)}`
  );

  // 3. Parallel opposing lanes (11m apart at y=0) must NOT lift into a bridge
  const parallelPts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 9 }),
    makePoint(0, 0, -50, { widthM: 9 }),
    makePoint(0, 0, -100, { widthM: 9 }),
    makePoint(0, 0, -150, { widthM: 9 }),
    makePoint(5.5, 0, -172, { widthM: 9 }),
    makePoint(11, 0, -150, { widthM: 9 }),
    makePoint(11, 0, -100, { widthM: 9 }),
    makePoint(11, 0, -50, { widthM: 9 }),
    makePoint(11, 0, 0, { widthM: 9 }),
  ];
  const parallelCompiled = compileRealWorldTrack(makeBaseTrack(parallelPts, { scenario: 'circuit' }));
  assert.ok(
    parallelCompiled.maxY < 1.0,
    `Parallel divided boulevard should stay flat, got maxY=${parallelCompiled.maxY.toFixed(2)}`
  );

  // 4. Skidmark non-bridging & groundHeight + 0.025m invariants
  assert.equal(MAX_SKID_CONNECT_DIST_M, 1.2);
  assert.equal(SKID_GROUND_OFFSET_M, 0.025);
  assert.equal(shouldConnectSkidPoints(0, 0, 0, 0.8, 0.05, 0), true);
  assert.equal(shouldConnectSkidPoints(0, 0, 0, 1.5, 0, 0), false, 'Must reject gaps > 1.2m');
  assert.equal(
    shouldConnectSkidPoints(0, 0, 0, 0.5, MAX_SKID_Y_JUMP_M + 0.2, 0),
    false,
    'Must reject sudden height jumps'
  );
  assert.equal(shouldConnectSkidPoints(0, 0, NaN, 0.4, 0, 0), false, 'Must reject NaN coordinates');
});

test('Step 2.2-ter: 0.8m building retention in circuit & rally, smooth bridge ramps, zero cross-slope normal & dry_asphalt Lv.2 stability', () => {
  // 1. Buildings sitting 1.2m outside halfW (halfW = 5m -> x = 6.2m) are KEPT in BOTH circuit & rally, hidden in track.
  //    Buildings overlapping asphalt (< 5.8m) are still discarded.
  const straightPts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 10 }),
    makePoint(0, 0, -40, { widthM: 10 }),
    makePoint(0, 0, -80, { widthM: 10 }),
    makePoint(0, 0, -120, { widthM: 10 }),
  ];
  const closeFrontBuilding = {
    id: 'b_streetfront_1_2m',
    pointsXZ: [
      { x: 6.2, z: -50 },
      { x: 14, z: -50 },
      { x: 14, z: -38 },
      { x: 6.2, z: -38 },
    ],
    pointsLatLon: [],
    centroidX: 10.1,
    centroidZ: -44,
    heightM: 14,
    minHeightM: 0,
    isPart: false,
  };
  const invadingBuilding = {
    id: 'b_on_asphalt_0_4m',
    pointsXZ: [
      { x: 5.4, z: -85 },
      { x: 12, z: -85 },
      { x: 12, z: -75 },
      { x: 5.4, z: -75 },
    ],
    pointsLatLon: [],
    centroidX: 8.7,
    centroidZ: -80,
    heightM: 10,
    minHeightM: 0,
    isPart: false,
  };
  const centerBlockedBuilding = {
    id: 'b_center_blocked',
    pointsXZ: [
      { x: -3, z: -108 },
      { x: 3, z: -108 },
      { x: 3, z: -100 },
      { x: -3, z: -100 },
    ],
    pointsLatLon: [],
    centroidX: 0.8, // < 2.3m from road centerline -> MUST be discarded!
    centroidZ: -104,
    heightM: 9,
    minHeightM: 0,
    isPart: false,
  };

  const circuitCompiled = compileRealWorldTrack(
    makeBaseTrack(straightPts, {
      scenario: 'circuit',
      buildings: [closeFrontBuilding, invadingBuilding, centerBlockedBuilding],
    })
  );
  const rallyCompiled = compileRealWorldTrack(
    makeBaseTrack(straightPts, {
      scenario: 'rally',
      buildings: [closeFrontBuilding, invadingBuilding, centerBlockedBuilding],
    })
  );
  const trackCompiled = compileRealWorldTrack(
    makeBaseTrack(straightPts, {
      scenario: 'track',
      buildings: [closeFrontBuilding, invadingBuilding, centerBlockedBuilding],
    })
  );

  // Track-priority rule: road keeps its real width; encroaching buildings are shifted cleanly to the roadside
  assert.ok(circuitCompiled.buildings.length >= 2, 'Expected roadside buildings kept after shifting');
  assert.ok(rallyCompiled.buildings.length >= 2, 'Expected roadside buildings kept in rally after shifting');
  assert.equal(trackCompiled.buildings.length, 0);

  // Every vertex of every compiled building must sit strictly outside halfW + curb/barrier clearance
  for (const b of circuitCompiled.buildings) {
    for (const p of b.polygon) {
      const st = circuitCompiled.stations.find((s) => Math.abs(s.z - p.z) <= 2.0);
      if (!st) continue;
      const lat = Math.abs(p.x - st.x);
      assert.ok(
        lat >= st.halfW + 1.95,
        `Circuit building ${b.id} vertex x=${p.x.toFixed(2)} encroaches road/barrier (lat=${lat.toFixed(2)} < ${(st.halfW + 1.95).toFixed(2)})`
      );
    }
  }
  for (const b of rallyCompiled.buildings) {
    for (const p of b.polygon) {
      const st = rallyCompiled.stations.find((s) => Math.abs(s.z - p.z) <= 2.0);
      if (!st) continue;
      const lat = Math.abs(p.x - st.x);
      assert.ok(
        lat >= st.halfW + 1.35,
        `Rally building ${b.id} vertex x=${p.x.toFixed(2)} encroaches road/curb (lat=${lat.toFixed(2)} < ${(st.halfW + 1.35).toFixed(2)})`
      );
    }
  }

  // Real track width is preserved intact without pinching around buildings
  const narrowStation = circuitCompiled.stations.find((s) => Math.abs(s.z - -80) <= 2.0);
  const wideStation = circuitCompiled.stations.find((s) => Math.abs(s.z - -10) <= 2.0);
  assert.ok(narrowStation && wideStation);
  assert.ok(
    Math.abs(wideStation.halfW - narrowStation.halfW) < 0.05,
    `Expected real road width preserved intact (${wideStation.halfW.toFixed(2)} vs ${narrowStation.halfW.toFixed(2)})`
  );

  // Track sand/gravel runoff has realistic slowing drag (peakGripMu=0.62, lateralGripRatio=0.85, rollingResistanceCoeff=0.24)
  const trackWideSt = trackCompiled.stations.find((s) => s.runoffRightM > 2);
  assert.ok(trackWideSt, 'Expected sand runoff on track scenario');
  const trackSampler = createRealWorldGroundSampler(trackCompiled);
  const sandSample = trackSampler(
    trackWideSt.x + trackWideSt.halfW + 2.0,
    trackWideSt.z,
    trackWideSt.y,
    25
  );
  assert.equal(sandSample.surface.peakGripMu, 0.62);
  assert.equal(sandSample.surface.lateralGripRatio, 0.85);
  assert.equal(sandSample.surface.rollingResistanceCoeff, 0.24);

  // 2. Long smooth crossing bridge ramp (>= 90m) keeps plateau >= +5.5m with gentle grade transitions & zero cross-slope
  const crossPts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 10 }),
    makePoint(0, 0, -60, { widthM: 10 }),
    makePoint(0, 0, -120, { widthM: 10 }), // underpass
    makePoint(0, 0, -210, { widthM: 10 }),
    makePoint(80, 0, -250, { widthM: 10 }),
    makePoint(140, 0, -180, { widthM: 10 }),
    makePoint(120, 0, -120, { widthM: 10 }),
    makePoint(60, 0, -120, { widthM: 10 }),
    makePoint(0, 0, -120, { widthM: 10 }), // upper crossing
    makePoint(-60, 0, -120, { widthM: 10 }),
    makePoint(-130, 0, -120, { widthM: 10 }),
  ];
  const crossCompiled = compileRealWorldTrack(makeBaseTrack(crossPts, { scenario: 'circuit' }));
  const lowerAtCross = sampleCompiledRoadLayerAt(crossCompiled, 0, -120, 0.2);
  const upperAtCross = sampleCompiledRoadLayerAt(crossCompiled, 0, -120, 5.7);
  assert.ok(upperAtCross.height >= lowerAtCross.height + 5.45);
  assert.equal(upperAtCross.surfaceLevel, 2);

  // Confirm smooth longitudinal slope across upper approach & zero cross-slope (right · normal === 0)
  for (const px of [10, 25, 45, 70, 95]) {
    const sm = sampleCompiledRoadLayerAt(crossCompiled, px, -120, 3.0);
    assert.ok(sm.onAsphalt);
    // Heading roughly (-1, 0, 0) -> lateral axis is (0, 0, 1); normalZ must be ~0
    assert.ok(
      Math.abs(sm.normalZ) < 0.02,
      `Expected zero cross-slope normalZ on bridge ramp at x=${px}, got ${sm.normalZ.toFixed(4)}`
    );
  }

  // 3. Real dry_asphalt uses Lv.2 (peakGripMu === 1.08, roughnessAmplitude === 0) & smooth drive without false squeal
  const sampler = createRealWorldGroundSampler(circuitCompiled);
  const surfSample = sampler(0, -50, 0, 25);
  assert.equal(surfSample.surface.peakGripMu, 1.08);
  assert.equal(surfSample.surface.roughnessAmplitude, 0);

  const physics = new VehiclePhysicsEngine();
  physics.setCustomGroundSampler(
    sampler,
    circuitCompiled.boundM,
    createRealWorldObstacleCollider(circuitCompiled)
  );
  physics.reset(0, -10, 0, 0);
  let maxLateralSlip = 0;
  for (let i = 0; i < 240; i++) {
    physics.step(1 / 60, { throttle: 0.75, brake: 0, steer: 0, handbrake: false });
    if (i > 40) {
      const tel = physics.getTelemetrySnapshot();
      for (const w of Object.values(tel.wheels)) {
        maxLateralSlip = Math.max(maxLateralSlip, Math.abs(w.slipAngleDeg));
      }
    }
  }
  assert.ok(
    maxLateralSlip < 1.5,
    `Straight drive on real dry_asphalt Lv.2 should have negligible slip angle (< 1.5°), got ${maxLateralSlip.toFixed(2)}°`
  );
});

test('Step 2.2-quater B: Rally-only side streets stay outside main asphalt, follow terrain, and barricades push back softly', () => {
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 0, { widthM: 10 }),
    makePoint(0, 0, -60, { widthM: 10 }),
    makePoint(0, 0, -120, { widthM: 10 }),
    makePoint(0, 0, -180, { widthM: 10 }),
  ];

  const sideStreets: NonNullable<RealWorldTrackData['sideStreets']> = [
    {
      id: 'side_east_90',
      pointsXZ: [
        { x: 0, z: -90 },
        { x: 25, z: -90 },
        { x: 60, z: -90 },
      ],
      junctionX: 0,
      junctionZ: -90,
      outDirX: 1,
      outDirZ: 0,
      widthM: 6.0,
      roadClass: 'residential',
      surface: 'dry_asphalt',
    },
    {
      id: 'side_west_90_dirt',
      pointsXZ: [
        { x: 0, z: -90 },
        { x: -30, z: -92 },
        { x: -62, z: -95 },
      ],
      junctionX: 0,
      junctionZ: -90,
      outDirX: -1,
      outDirZ: 0,
      widthM: 4.5,
      roadClass: 'track',
      surface: 'dirt_mud',
    },
  ];

  const rallyCompiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'rally', sideStreets }));
  const circuitCompiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'circuit', sideStreets }));
  const trackCompiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'track', sideStreets }));

  assert.equal(circuitCompiled.sideStreets.length, 2, 'Circuit mode must compile continuing city cross-streets');
  assert.equal(trackCompiled.sideStreets.length, 0, 'Track mode must NOT compile side streets');
  assert.equal(rallyCompiled.sideStreets.length, 2, 'Rally mode must compile both side streets');

  for (const ss of rallyCompiled.sideStreets) {
    assert.ok(ss.points.length >= 2);
    // Every vertex must sit strictly outside the main road asphalt half-width
    for (const p of ss.points) {
      const roadLayer = sampleCompiledRoadLayerAt(rallyCompiled, p.x, p.z, p.y);
      assert.equal(
        roadLayer.onAsphalt,
        false,
        `Side street vertex (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) overlaps main road asphalt`
      );
      const terrY = evaluateNaturalTerrainHeightOnly(rallyCompiled, p.x, p.z);
      assert.ok(
        Number.isFinite(p.y) && Math.abs(p.y - terrY) < 4.0,
        `Side street elevation ${p.y.toFixed(2)} drifted from terrain ${terrY.toFixed(2)}`
      );
    }

    // Soft barricade collision must detect car pressing into the barricade and push inward toward main road
    const bar = ss.barricade;
    const outX = -bar.nx;
    const outZ = -bar.nz;
    const collider = createRealWorldObstacleCollider(rallyCompiled);
    const hit = collider.evaluateBarrierHull(
      bar.cx - bar.nx * 0.2,
      bar.cy + 0.5,
      bar.cz - bar.nz * 0.2,
      0.85,
      2.1,
      2.1,
      outX,
      outZ
    );
    assert.ok(hit !== null, `Expected soft collision against Rally barricade for ${ss.id}`);
    assert.ok(
      hit.normalX * outX + hit.normalZ * outZ < -0.5,
      `Barricade normal (${hit.normalX.toFixed(2)}, ${hit.normalZ.toFixed(2)}) must push back onto main stage`
    );
    // Verify flush junctionAnchor sits directly on main road centerline (slightly below main road deck)
    assert.ok(ss.junctionAnchor, 'Expected junctionAnchor for gap-free Rally side-street connection');
    assert.ok(Math.abs(ss.junctionAnchor.x) < 0.2, `Expected junctionAnchor near main centerline x=0, got ${ss.junctionAnchor.x}`);
    assert.ok(ss.junctionAnchor.y <= 0.001, 'junctionAnchor must sit slightly below main road deck to prevent Z-fighting');
  }
});

test('DEFAULT_VEHICLE_SETUP starts on utilitaria_fwd with street tires', () => {
  assert.equal(DEFAULT_VEHICLE_SETUP.presetId, 'utilitaria_fwd');
  assert.equal(DEFAULT_VEHICLE_SETUP.garagePresetId, 'utilitaria_fwd');
  assert.equal(DEFAULT_VEHICLE_SETUP.drivetrain, 'FWD');
  assert.equal(DEFAULT_VEHICLE_SETUP.tireCompound, 'street');
});

test('computeNonFoldingEdgePoints eliminates backward-folding edges on tight hairpins', () => {
  // Very tight right-hand hairpin with radius 3.5m < halfW (6m) where naive miter folds violently backward
  const pts: RealWorldTrackPoint[] = [
    makePoint(0, 0, 20, { widthM: 12 }),
    makePoint(0, 0, 0, { widthM: 12 }),
    makePoint(3.5, 0, -4, { widthM: 12 }),
    makePoint(7, 0, 0, { widthM: 12 }),
    makePoint(7, 0, 20, { widthM: 12 }),
  ];
  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'track' }));
  for (const side of [-1, 1] as const) {
    const edge = computeNonFoldingEdgePoints(compiled, side, (s) => s.halfW);
    for (let i = 0; i < compiled.stations.length - 1; i++) {
      const s0 = compiled.stations[i];
      const s1 = compiled.stations[i + 1];
      const cx = s1.x - s0.x;
      const cz = s1.z - s0.z;
      const cLen = Math.hypot(cx, cz);
      if (cLen < 1e-4) continue;
      const fwd = (edge[i + 1].x - edge[i].x) * (cx / cLen) + (edge[i + 1].z - edge[i].z) * (cz / cLen);
      assert.ok(
        fwd >= -1e-3,
        `Edge side=${side} folded backward at station ${i}: fwd=${fwd.toFixed(4)}`
      );
    }
  }
});

test('Manholes, asphalt patches & roughness physics: urban density, Rally/Circuit only, <=0.014m undulation, slippery wet manholes', () => {
  assert.equal(DEFAULT_ROAD_IMPERFECTION_SETTINGS.enabled, true);
  assert.equal(DEFAULT_ROAD_IMPERFECTION_SETTINGS.roughnessPct, 30);

  const pts: RealWorldTrackPoint[] = Array.from({ length: 14 }, (_, i) =>
    makePoint(0, 0, -i * 20, { widthM: 10 })
  );
  // Dense urban buildings along z = -40 .. -160; open countryside elsewhere
  const urbanBuildings: RealWorldTrackData['buildings'] = [];
  for (let z = -40; z >= -160; z -= 18) {
    for (const side of [-18, 18]) {
      urbanBuildings.push({
        id: `urb_${side}_${z}`,
        centroidX: side,
        centroidZ: z,
        heightM: 12,
        minHeightM: 0,
        isPart: false,
        pointsXZ: [
          { x: side - 5, z: z - 5 },
          { x: side + 5, z: z - 5 },
          { x: side + 5, z: z + 5 },
          { x: side - 5, z: z + 5 },
        ],
        pointsLatLon: [],
      });
    }
  }

  const circuitUrban = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'circuit', buildings: urbanBuildings })
  );
  const rallyUrban = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'rally', buildings: urbanBuildings })
  );
  const trackUrban = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'track', buildings: urbanBuildings })
  );
  const circuitRural = compileRealWorldTrack(
    makeBaseTrack(pts, { scenario: 'circuit', buildings: [] })
  );

  // Track pura MUST have zero manholes and zero patches
  assert.equal(trackUrban.manholes.length, 0);
  assert.equal(trackUrban.asphaltPatches.length, 0);

  // Rural open countryside with no buildings MUST have zero manholes
  assert.equal(circuitRural.manholes.length, 0);

  // Urban circuit & rally MUST generate both manholes and asphalt repair patches (>= +50% denser!)
  assert.ok(circuitUrban.manholes.length >= 2, `Expected urban manholes, got ${circuitUrban.manholes.length}`);
  assert.ok(rallyUrban.manholes.length >= 2, `Expected rally urban manholes, got ${rallyUrban.manholes.length}`);
  assert.ok(circuitUrban.asphaltPatches.length >= 10, `Expected denser urban patches, got ${circuitUrban.asphaltPatches.length}`);
  const patchShapes = new Set(circuitUrban.asphaltPatches.map((p) => p.shapeKind));
  assert.ok(patchShapes.size >= 2, `Expected varied organic patch shapes, got ${Array.from(patchShapes).join(',')}`);
  for (const p of circuitUrban.asphaltPatches) {
    assert.ok(p.widthM >= 1.0 && p.widthM <= 6.0, `Patch width ${p.widthM}m out of [1..6]m`);
    assert.ok(p.lengthM >= 2.0 && p.lengthM <= 53.0, `Patch length ${p.lengthM}m out of [2..50]m`);
    assert.ok(p.endStationIdx > p.startStationIdx, 'Patch must span >= 1 road station');
  }

  // Ground sampler: OFF / 0% -> 100% smooth asphalt; 100% -> bounded continuous undulation + patches + manholes
  const offSampler = createRealWorldGroundSampler(circuitUrban, () => ({ enabled: false, roughnessPct: 100 }));
  const zeroSampler = createRealWorldGroundSampler(circuitUrban, () => ({ enabled: true, roughnessPct: 0 }));
  const fullSampler = createRealWorldGroundSampler(circuitUrban, () => ({ enabled: true, roughnessPct: 100 }), () => 0);
  const wetSampler = createRealWorldGroundSampler(circuitUrban, () => ({ enabled: true, roughnessPct: 100 }), () => 1);
  const maxSafeDelta = MAX_ASPHALT_UNDULATION_M + MAX_PATCH_BUMP_M + MAX_MANHOLE_BUMP_M + 0.002;

  for (let z = -20; z >= -240; z -= 10) {
    const base = sampleCompiledRoadLayerAt(circuitUrban, 0, z, 0).height;
    assert.equal(offSampler(0, z, 0, 20).height, base);
    assert.equal(zeroSampler(0, z, 0, 20).height, base);
    const dFull = Math.abs(fullSampler(0, z, 0, 20).height - base);
    assert.ok(dFull <= maxSafeDelta, `Unexpected spike ${dFull.toFixed(4)}m at z=${z}`);
  }

  // Exact manhole contact check: recessed/proud bump + Tombino Ghisa label + slippery dry/wet cast-iron grip
  const m = circuitUrban.manholes[0];
  const baseAtM = sampleCompiledRoadLayerAt(circuitUrban, m.x, m.z, m.y).height;
  const smoothMu = offSampler(m.x, m.z, m.y, 20).surface.peakGripMu;
  const dryManhole = fullSampler(m.x, m.z, m.y, 20);
  const wetManhole = wetSampler(m.x, m.z, m.y, 20);
  assert.equal(dryManhole.surface.label, 'Tombino Ghisa');
  assert.ok(dryManhole.surface.peakGripMu < smoothMu * 0.75, 'Dry manhole should lower grip');
  assert.ok(wetManhole.surface.peakGripMu < dryManhole.surface.peakGripMu * 0.65, 'Wet manhole should be even slipperier');
  assert.ok(Math.abs(dryManhole.height - baseAtM) <= maxSafeDelta);

  // Exact asphalt patch check: active O(1) asphaltPatchGrid, height change & Toppa Asfalto label
  assert.ok(circuitUrban.asphaltPatchGrid.size > 0, 'asphaltPatchGrid must be populated');
  const p = circuitUrban.asphaltPatches[0];
  const stStart = circuitUrban.stations[p.startStationIdx];
  const stEnd = circuitUrban.stations[p.endStationIdx];
  const midX = (stStart.x + stEnd.x) * 0.5 + stStart.rightX * ((p.latOffsetStartM + p.latOffsetEndM) * 0.5);
  const midZ = (stStart.z + stEnd.z) * 0.5 + stStart.rightZ * ((p.latOffsetStartM + p.latOffsetEndM) * 0.5);
  const midY = (stStart.y + stEnd.y) * 0.5;
  const dryPatch = fullSampler(midX, midZ, midY, 20);
  assert.ok(
    dryPatch.surface.label === 'Toppa Asfalto' || dryPatch.surface.label === 'Tombino Ghisa',
    `Expected physical patch/manhole hit at patch midpoint, got "${dryPatch.surface.label}"`
  );
  const baseAtPatch = sampleCompiledRoadLayerAt(circuitUrban, midX, midZ, midY).height;
  assert.ok(
    Math.abs(dryPatch.height - baseAtPatch) > 0.002,
    `Expected tangible vertical deflection on patch, got ${(dryPatch.height - baseAtPatch).toFixed(4)}m`
  );

  // End-to-end VehiclePhysicsEngine: default 30% city road produces real L/R suspension work & vertical G activity
  const driveAndMeasure = (enabled: boolean, roughnessPct: number) => {
    const sampler = createRealWorldGroundSampler(
      circuitUrban,
      () => ({ enabled, roughnessPct }),
      () => 0
    );
    const eng = new VehiclePhysicsEngine();
    eng.setVehicleSetup(DEFAULT_VEHICLE_SETUP);
    eng.setCustomGroundSampler(sampler);
    eng.reset(0, -10, 0, 0);
    let maxLRDiff = 0;
    let maxVertGDev = 0;
    const hitLabels = new Set<string>();
    for (let step = 0; step < 360; step++) {
      eng.step(1 / 60, { throttle: 0.65, brake: 0, steer: 0, handbrake: false });
      const snap = eng.getTelemetrySnapshot();
      if (snap.speedKmh > 25) {
        const diff = Math.abs(
          snap.wheels.FL.suspensionCompression - snap.wheels.FR.suspensionCompression
        );
        if (diff > maxLRDiff) maxLRDiff = diff;
        const gDev = Math.abs(snap.gVertical - 1.0);
        if (gDev > maxVertGDev) maxVertGDev = gDev;
        for (const w of snap.allWheels) hitLabels.add(w.surfaceLabel);
      }
    }
    return { maxLRDiff, maxVertGDev, hitLabels };
  };

  const smoothRun = driveAndMeasure(false, 0);
  const roughDefaultRun = driveAndMeasure(true, 30);
  assert.ok(
    roughDefaultRun.maxLRDiff > smoothRun.maxLRDiff + 0.008,
    `Expected tangible L/R suspension differential on default 30% city road: rough=${roughDefaultRun.maxLRDiff.toFixed(4)} smooth=${smoothRun.maxLRDiff.toFixed(4)}`
  );
  assert.ok(
    roughDefaultRun.maxVertGDev > smoothRun.maxVertGDev + 0.015,
    `Expected tangible vertical G response on default 30% city road: rough=${roughDefaultRun.maxVertGDev.toFixed(4)} smooth=${smoothRun.maxVertGDev.toFixed(4)}`
  );

  // Verify wet manhole preserves 'Tombino Ghisa' label & low slippery grip even under heavy rain
  const rainEngine = new VehiclePhysicsEngine();
  rainEngine.setVehicleSetup(DEFAULT_VEHICLE_SETUP);
  rainEngine.setEnvironmentConfig({
    temperatureC: 14,
    weather: 'storm',
    windSpeedKmh: 0,
    windDirectionDeg: 0,
    lightingMode: 'manual',
    manualTimeMinutes: 720,
  });
  const rainSampler = createRealWorldGroundSampler(
    circuitUrban,
    () => ({ enabled: true, roughnessPct: 100 }),
    () => 0.9
  );
  rainEngine.setCustomGroundSampler(rainSampler);
  // Align the left tire track (FL/RL) directly over the first cast-iron manhole!
  const targetM = circuitUrban.manholes[0];
  const halfTrack = DEFAULT_VEHICLE_SETUP.dimensions.trackWidthM * 0.5;
  rainEngine.reset(targetM.x + halfTrack, targetM.z + 18, 0, targetM.y);
  let sawFrontManhole = false;
  let sawRearManhole = false;
  let sawFrontDefect = false;
  let sawRearDefect = false;
  let maxLoadSpreadKg = 0;
  let maxSteerKickRad = 0;
  for (let step = 0; step < 360; step++) {
    rainEngine.step(1 / 60, { throttle: 0.75, brake: 0, steer: 0, handbrake: false });
    const events = rainEngine.consumeRoadDefectEvents();
    for (const ev of events) {
      if (ev.isFront) sawFrontDefect = true;
      else sawRearDefect = true;
      if (ev.kind === 'manhole') {
        if (ev.isFront) sawFrontManhole = true;
        else sawRearManhole = true;
      }
    }
    const disp = rainEngine.getDisplayTelemetrySnapshot();
    const loads = disp.allWheels.map((w) => w.verticalLoadKg);
    const spread = Math.max(...loads) - Math.min(...loads);
    if (spread > maxLoadSpreadKg) maxLoadSpreadKg = spread;
    if (Math.abs(disp.steerWheelAngleRad) > maxSteerKickRad) {
      maxSteerKickRad = Math.abs(disp.steerWheelAngleRad);
    }
  }
  assert.ok(sawFrontDefect && sawRearDefect, `Expected front & rear defect events (front=${sawFrontDefect}, rear=${sawRearDefect})`);
  assert.ok(sawFrontManhole && sawRearManhole, `Expected FL->RL manhole tu-tum events in storm (front=${sawFrontManhole}, rear=${sawRearManhole})`);
  assert.ok(maxLoadSpreadKg >= 50, `Expected visible vertical load kg variation, got ${maxLoadSpreadKg} kg`);
  assert.ok(maxSteerKickRad > 0.02, `Expected subtle steering wheel kick over manhole/rough road, got ${maxSteerKickRad.toFixed(4)} rad`);
});

test('Smooth bounce-free uphill driving across track, circuit and rally (no segment-snap steps)', () => {
  const pts: RealWorldTrackPoint[] = [];
  for (let i = 0; i <= 120; i++) {
    const s = i * 2.5;
    pts.push(makePoint(0, s * 0.14, -s, { widthM: 10 }));
  }

  for (const scenario of ['track', 'circuit', 'rally'] as const) {
    const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario }));
    const sampler = createRealWorldGroundSampler(compiled, () => ({ enabled: false, roughnessPct: 0 }), () => 0);
    const eng = new VehiclePhysicsEngine();
    eng.setVehicleSetup(DEFAULT_VEHICLE_SETUP);
    eng.setCustomGroundSampler(sampler);
    const s0 = compiled.stations[10];
    eng.reset(s0.x, s0.z, 0, s0.y);

    let pitchFlips = 0;
    let prevPitch: number | null = null;
    let prevDir = 0;
    let minLoad = Infinity;
    let maxLoad = 0;

    for (let i = 0; i < 360; i++) {
      eng.step(1 / 60, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
      if (i <= 40) continue;
      const t = eng.getTelemetrySnapshot();
      const pitchDeg = (t.pitchRad * 180) / Math.PI;
      for (const w of t.allWheels) {
        if (w.verticalLoadKg < minLoad) minLoad = w.verticalLoadKg;
        if (w.verticalLoadKg > maxLoad) maxLoad = w.verticalLoadKg;
      }
      if (prevPitch !== null) {
        const dp = pitchDeg - prevPitch;
        if (Math.abs(dp) > 0.05 && prevDir !== 0 && Math.sign(dp) !== Math.sign(prevDir)) {
          pitchFlips++;
        }
        if (Math.abs(dp) > 0.05) prevDir = dp;
      }
      prevPitch = pitchDeg;
    }

    assert.equal(pitchFlips, 0, `${scenario}: expected 0 pitch reversals on straight 14% uphill, got ${pitchFlips}`);
    assert.ok(minLoad >= 200, `${scenario}: wheel unloaded to ${minLoad}kg on straight 14% uphill`);
    assert.ok(maxLoad <= 450, `${scenario}: load spiked to ${maxLoad}kg on straight 14% uphill`);
  }
});

test('Tight sloped hairpin (R=4m, 12% grade) has zero vertical cliffs across overlapping legs', () => {
  const pts: RealWorldTrackPoint[] = [];
  let arc = 0;
  for (let i = 0; i < 60; i++) {
    pts.push(makePoint(-4, arc * 0.12, 150 - i * 2.5, { widthM: 10 }));
    arc += 2.5;
  }
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI - (i / 20) * Math.PI;
    pts.push(makePoint(Math.cos(a) * 4, arc * 0.12, -Math.sin(a) * 4, { widthM: 10 }));
    arc += (Math.PI * 4) / 20;
  }
  for (let i = 1; i <= 60; i++) {
    pts.push(makePoint(4, arc * 0.12, i * 2.5, { widthM: 10 }));
    arc += 2.5;
  }

  const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'rally' }));
  const midY = compiled.stations[Math.floor(compiled.stations.length / 2)].y;
  let maxStepY = 0;
  for (let z = 30; z >= -10; z -= 0.25) {
    let prev: ReturnType<typeof sampleCompiledRoadLayerAt> | null = null;
    for (let x = -10; x <= 10; x += 0.25) {
      const cur = sampleCompiledRoadLayerAt(compiled, x, z, midY);
      if (prev && prev.onAsphalt && cur.onAsphalt) {
        const dY = Math.abs(cur.height - prev.height);
        if (dY > maxStepY) maxStepY = dY;
      }
      prev = cur;
    }
  }
  assert.ok(maxStepY < 0.08, `Expected smooth sloped hairpin (step < 0.08m per 25cm), got ${maxStepY.toFixed(4)}m`);
  // Genuine climb along approach & exit must still be preserved
  assert.ok(
    compiled.stations[compiled.stations.length - 1].y - compiled.stations[0].y > 20,
    'Expected genuine elevation climb preserved outside hairpin'
  );
});

test('Dashed white center line renders only on circuit/rally/free_roam dry asphalt >= 6.4m (never track/dirt/narrow)', () => {
  assert.equal(ROAD_CENTER_LINE_MIN_WIDTH_M, 6.4);
  assert.equal(shouldDrawRoadCenterLine(7.0, 'dry_asphalt', 'circuit'), true);
  assert.equal(shouldDrawRoadCenterLine(6.4, 'dry_asphalt', 'rally'), true);
  assert.equal(shouldDrawRoadCenterLine(8.2, 'dry_asphalt', 'free_roam'), true);
  assert.equal(shouldDrawRoadCenterLine(12.0, 'dry_asphalt', 'track'), false);
  assert.equal(shouldDrawRoadCenterLine(9.0, 'dirt_mud', 'rally'), false);
  assert.equal(shouldDrawRoadCenterLine(6.39, 'dry_asphalt', 'free_roam'), false);

  const straightSamples = Array.from({ length: 12 }, (_, i) => ({
    x: 0,
    y: i * 0.1,
    z: -i * 4,
    widthM: 7.5,
    surface: 'dry_asphalt' as const,
  }));

  // Allowed on circuit, rally, free_roam
  for (const scenario of ['circuit', 'rally', 'free_roam'] as const) {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    appendDashedCenterLineQuads(straightSamples, scenario, pos, norm, idx);
    assert.ok(idx.length >= 12, `Expected dashed quads for ${scenario}, got ${idx.length} indices`);
    assert.equal(pos.length / 3, norm.length / 3);
    // Verify upward normal winding (+Y) on first triangle
    const [a, b, c] = [idx[0] * 3, idx[1] * 3, idx[2] * 3];
    const ux = pos[b] - pos[a], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vz = pos[c + 2] - pos[a + 2];
    const crossY = uz * vx - ux * vz;
    assert.ok(crossY > 0, `Expected upward triangle winding (+Y) for ${scenario}, got crossY=${crossY}`);
  }

  // Suppressed on track mode, dirt_mud, and narrow (< 6.4m) roads
  const trackPos: number[] = [], trackNorm: number[] = [], trackIdx: number[] = [];
  appendDashedCenterLineQuads(straightSamples, 'track', trackPos, trackNorm, trackIdx);
  assert.equal(trackIdx.length, 0, 'Track mode must emit zero center line quads');

  const narrowSamples = straightSamples.map((s) => ({ ...s, widthM: 5.5 }));
  const nPos: number[] = [], nNorm: number[] = [], nIdx: number[] = [];
  appendDashedCenterLineQuads(narrowSamples, 'free_roam', nPos, nNorm, nIdx);
  assert.equal(nIdx.length, 0, 'Narrow roads (< 6.4m) must emit zero center line quads');

  const dirtSamples = straightSamples.map((s) => ({ ...s, surface: 'dirt_mud' as const }));
  const dPos: number[] = [], dNorm: number[] = [], dIdx: number[] = [];
  appendDashedCenterLineQuads(dirtSamples, 'rally', dPos, dNorm, dIdx);
  assert.equal(dIdx.length, 0, 'Unpaved dirt roads must emit zero center line quads');
});

test('v2.9.2: White outer edge lines render on curb-free asphalt in circuit, track, and rally without duplicating curbs', () => {
  const pts: RealWorldTrackPoint[] = [];
  // Long straight (z: 0..-120) then tight right curve
  for (let i = 0; i <= 6; i++) pts.push(makePoint(0, 0, -i * 20, { widthM: 10 }));
  pts.push(makePoint(18, 0, -142, { widthM: 10 }));
  pts.push(makePoint(45, 0, -148, { widthM: 10 }));
  pts.push(makePoint(70, 0, -130, { widthM: 10 }));

  for (const scenario of ['circuit', 'track', 'rally'] as const) {
    const compiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario }));
    const edgeGeo = buildRoadEdgeLinesGeometry(compiled);
    assert.ok(edgeGeo, `Expected edge lines geometry for scenario=${scenario}`);
    const pos = edgeGeo.getAttribute('position');
    const idx = edgeGeo.getIndex();
    assert.ok(pos && pos.count >= 8 && idx && idx.count >= 12);

    // Every triangle normal should point UP (+Y) and contain only finite coordinates
    for (let t = 0; t < Math.min(idx.count, 36); t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      assert.ok(Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(az));
      const ux = bx - ax, uz = bz - az;
      const vx = cx - ax, vz = cz - az;
      const crossY = uz * vx - ux * vz;
      assert.ok(crossY > 0, `Expected upward triangle winding (+Y) on ${scenario}, got ${crossY}`);
    }

    // Straight curb-free stations should count strictly more quads in rally (zero curbs anywhere) than circuit/track (curbed corners)
    if (scenario === 'rally') {
      const circuitCompiled = compileRealWorldTrack(makeBaseTrack(pts, { scenario: 'circuit' }));
      const circuitGeo = buildRoadEdgeLinesGeometry(circuitCompiled);
      assert.ok(
        circuitGeo && pos.count > circuitGeo.getAttribute('position').count,
        `Rally (no curbs) should draw more white edge line vertices (${pos.count}) than circuit (${circuitGeo?.getAttribute('position').count})`
      );
    }

    // Edge lines must NOT be emitted inside fully curbed sides
    const curbedStations = compiled.stations.filter((s) => s.hasLeftCurb && s.hasRightCurb);
    for (const st of curbedStations) {
      for (let v = 0; v < pos.count; v++) {
        const d = Math.hypot(pos.getX(v) - st.x, pos.getZ(v) - st.z);
        assert.ok(
          d > st.halfW * 0.4,
          `Edge line vertex unexpectedly close to curbed centerline in ${scenario}`
        );
      }
    }
  }

  // Unpaved dirt track emits zero white edge lines
  const dirtPts = [
    makePoint(0, 0, 0, { surface: 'dirt_mud', widthM: 9 }),
    makePoint(0, 0, -40, { surface: 'dirt_mud', widthM: 9 }),
    makePoint(0, 0, -80, { surface: 'dirt_mud', widthM: 9 }),
  ];
  const dirtCompiled = compileRealWorldTrack(makeBaseTrack(dirtPts, { scenario: 'rally' }));
  assert.equal(buildRoadEdgeLinesGeometry(dirtCompiled), null);
});

test('v2.9.2: Brake markers 200/150/100/50m appear on the outside of turns only when straight >= 200m', () => {
  const buildStraightIntoRightTurn = (straightLenM: number): RealWorldTrackPoint[] => {
    const pts: RealWorldTrackPoint[] = [];
    const steps = Math.ceil(straightLenM / 20);
    for (let i = 0; i <= steps; i++) {
      pts.push(makePoint(0, 0, -Math.min(i * 20, straightLenM), { widthM: 10 }));
    }
    const zEnd = -straightLenM;
    pts.push(makePoint(18, 0, zEnd - 24, { widthM: 10 }));
    pts.push(makePoint(48, 0, zEnd - 30, { widthM: 10 }));
    pts.push(makePoint(76, 0, zEnd - 12, { widthM: 10 }));
    return pts;
  };

  // Long straight (260m) -> all four [200, 150, 100, 50] boards on the OUTSIDE (left, side === -1) in all 3 scenarios
  const longPts = buildStraightIntoRightTurn(260);
  for (const scenario of ['circuit', 'track', 'rally'] as const) {
    const compiled = compileRealWorldTrack(makeBaseTrack(longPts, { scenario }));
    const boards = computeRealTrackBrakeMarkers(compiled);
    assert.deepEqual(
      boards.map((b) => b.distanceM),
      [200, 150, 100, 50],
      `Expected [200, 150, 100, 50] boards for 260m straight in ${scenario}`
    );
    for (const b of boards) {
      assert.equal(b.side, -1, `Right turn boards in ${scenario} should sit on the left (outside)`);
      assert.ok(b.x < -5.5, `Expected board outside left road edge, got x=${b.x.toFixed(2)}`);
      // Facing back toward oncoming traffic (+Z): local front +Z rotated by yawRad gives (sin(yaw), cos(yaw))
      assert.ok(Math.cos(b.yawRad) > 0.9, `Expected board facing oncoming traffic (+Z), yaw=${b.yawRad}`);
      assert.ok(Number.isFinite(b.groundY));
    }
  }

  // Short straight (140m < 200m) -> zero brake boards
  const shortPts = buildStraightIntoRightTurn(140);
  for (const scenario of ['circuit', 'track', 'rally'] as const) {
    const compiled = compileRealWorldTrack(makeBaseTrack(shortPts, { scenario }));
    const boards = computeRealTrackBrakeMarkers(compiled);
    assert.equal(boards.length, 0, `140m straight in ${scenario} must emit zero braking boards`);
  }
});

test('v2.9.2: Grass grip and rolling resistance reduce snap-spins while staying meaningfully below dry asphalt', () => {
  const dryAsphalt = SURFACE_CATALOG.dry_asphalt.levels[2];
  const grassDry = SURFACE_CATALOG.grass.levels[1];
  const grassWet = SURFACE_CATALOG.grass.levels[2];
  const grassSoaked = SURFACE_CATALOG.grass.levels[3];

  assert.equal(grassDry.peakGripMu, 0.76);
  assert.equal(grassDry.rollingResistanceCoeff, 0.038);
  assert.equal(grassWet.peakGripMu, 0.56);
  assert.equal(grassSoaked.peakGripMu, 0.42);
  assert.ok(grassDry.peakGripMu < dryAsphalt.peakGripMu * 0.75, 'Grass must remain clearly slipperier than dry asphalt');
  assert.ok(grassWet.peakGripMu < grassDry.peakGripMu && grassSoaked.peakGripMu < grassWet.peakGripMu);
  assert.ok(grassDry.rollingResistanceCoeff < 0.05, 'Dry grass rolling drag must not violently snatch one wheel');
  assert.equal(TIRE_COMPOUND_PROFILES.slick.gripBySurface.grass, 0.85);
});

