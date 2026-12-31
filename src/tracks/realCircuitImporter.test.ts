import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REAL_CIRCUIT_V1_FORMAT,
  isRealCircuitV1Payload,
  mapRealSurfaceToGame1,
  mapRealWidthToRoadWidthOption,
  parseRealCircuitV1ToTrack,
  parseRealWeatherSuggestion,
} from './realCircuitImporter';
import {
  computeTrackLayoutHash,
  computeTrackStats,
  evaluateTrackObstacleCollisions,
  findTrackStreetNameAt,
  getBlockBarrierSpec,
  getBlockPorts,
  getTrackExtentM,
  isTrackClosedLoop,
  type CustomTrack,
} from './trackModel';
import {
  exportTrackToJson,
  parseTrackFromJson,
  validateTrackPayload,
} from './trackStorage';
import { PRESET_MIXED_CIRCUIT, cloneTrack } from './trackPresets';
import { VehiclePhysicsEngine } from '../physics/vehiclePhysics';

function makeClosedLoopFixture() {
  // Elliptical loop spanning ~620m x 440m with mixed surfaces, widths, bridge, barriers, street names, and buildings
  const rawPoints = [
    { x: 0, y: 0, z: 0, widthM: 18, surface: 'dry_asphalt', level: 3, barrierStyle: 'circuit', streetName: 'Rettilineo Principale' },
    { x: 160, y: 0, z: 0, widthM: 18, surface: 'dry_asphalt', level: 2, barrierStyle: 'circuit', streetName: 'Curva Nord' },
    { x: 300, y: 0, z: 120, widthM: 13, surface: 'wet_asphalt', level: 2, barrierStyle: 'guardrail', streetName: 'Via dei Ponti' },
    { x: 320, y: 0, z: 260, widthM: 13, surface: 'wet_asphalt', level: 2, barrierStyle: 'guardrail', isBridge: true, streetName: 'Viadotto Centrale' },
    { x: 220, y: 0, z: 420, widthM: 8, surface: 'dirt_mud', level: 1, barrierStyle: 'none', streetName: 'Tratto Sterrato' },
    { x: 0, y: 0, z: 540, widthM: 8, surface: 'snow_ice', level: 1, barrierStyle: 'guardrail', streetName: 'Passo Ghiacciato' },
    { x: -240, y: 0, z: 460, widthM: 13, surface: 'grass', level: 2, barrierStyle: 'none', streetName: 'Prato Ovest' },
    { x: -290, y: 0, z: 220, widthM: 13, surface: 'dry_asphalt', level: 2, barrierStyle: 'circuit', streetName: 'Curva Sud' },
    { x: -160, y: 0, z: 40, widthM: 18, surface: 'dry_asphalt', level: 3, barrierStyle: 'circuit', streetName: 'Rettilineo Principale' },
  ];

  return {
    format: REAL_CIRCUIT_V1_FORMAT,
    id: 'real_monza_demo',
    name: 'Circuito Urbano Reale',
    closed: true,
    weatherSuggestion: {
      weather: 'snow',
      temperatureC: -2,
      windSpeedKmh: 22,
      windDirectionDeg: 135,
    },
    points: rawPoints,
    buildings: [
      // Safe building well off the road
      { id: 'b_tower', x: 75, z: 120, widthM: 22, depthM: 18, heightM: 28, yawDeg: 15 },
      // Overlapping building right on top of the main straight (must be filtered out)
      { id: 'b_overlap', x: 40, z: 0, widthM: 14, depthM: 14, heightM: 10, yawDeg: 0 },
    ],
  };
}

test('auto-detection recognizes sim_guida_real_circuit_v1 while preserving native vdl-track-v2 import', () => {
  const realJson = JSON.stringify(makeClosedLoopFixture());
  const parsedReal = parseTrackFromJson(realJson);
  assert.equal(parsedReal.ok, true, parsedReal.error);
  assert.ok(parsedReal.track);
  assert.equal(parsedReal.track.name, 'Circuito Urbano Reale');
  assert.ok(parsedReal.weatherSuggestion);
  assert.equal(parsedReal.weatherSuggestion.weather, 'snow');

  // Native Game 1 track JSON remains 100% compatible
  const nativeTrack = cloneTrack(PRESET_MIXED_CIRCUIT);
  const nativeJson = exportTrackToJson(nativeTrack);
  assert.equal(isRealCircuitV1Payload(JSON.parse(nativeJson)), false);
  const parsedNative = parseTrackFromJson(nativeJson);
  assert.equal(parsedNative.ok, true, parsedNative.error);
  assert.ok(parsedNative.track);
  assert.equal(
    computeTrackLayoutHash(parsedNative.track),
    computeTrackLayoutHash(nativeTrack),
    'native vdl-track-v2 round-trip must preserve layout hash identically'
  );
});

test('surface, width, weather suggestion, and bridge mappers map all 6 surfaces & conditions accurately', () => {
  assert.deepEqual(mapRealSurfaceToGame1('dry_asphalt', 3), { surfaceType: 'dry_asphalt', surfaceLevel: 3 });
  assert.deepEqual(mapRealSurfaceToGame1('wet', 2), { surfaceType: 'wet_asphalt', surfaceLevel: 2 });
  assert.deepEqual(mapRealSurfaceToGame1('gravel', 1), { surfaceType: 'gravel', surfaceLevel: 1 });
  assert.deepEqual(mapRealSurfaceToGame1('mud', 2), { surfaceType: 'dirt_mud', surfaceLevel: 2 });
  assert.deepEqual(mapRealSurfaceToGame1('black_ice', 1), { surfaceType: 'snow_ice', surfaceLevel: 1 });
  assert.deepEqual(mapRealSurfaceToGame1('grass', 3), { surfaceType: 'grass', surfaceLevel: 3 });

  assert.equal(mapRealWidthToRoadWidthOption(7.5), 8);
  assert.equal(mapRealWidthToRoadWidthOption(12.5), 13);
  assert.equal(mapRealWidthToRoadWidthOption(19), 18);

  const ws = parseRealWeatherSuggestion({ weather: 'snow', temperatureC: -2, windSpeedKmh: 22 });
  assert.ok(ws);
  assert.equal(ws.weather, 'snow');
  assert.equal(ws.temperatureC, -2);
  assert.equal(ws.windSpeedKmh, 22);
  assert.match(ws.summaryLabel, /-2°C.*Neve.*22 km\/h/);
});

test('reconstructs closed C1 loop, variable widths, bridges, barriers, street names, and large extent > 460m', () => {
  const payload = makeClosedLoopFixture();
  const res = parseRealCircuitV1ToTrack(payload);
  assert.equal(res.ok, true, res.error);
  const track = res.track!;

  // Closed circuit topology & C1 continuity
  assert.equal(isTrackClosedLoop(track.blocks), true);
  assert.equal(track.blocks[0].isStart, true);

  const stats = computeTrackStats(track);
  assert.equal(stats.isClosedCircuit, true);
  assert.equal(stats.topologyLabel, 'Circuito Chiuso');
  assert.equal(stats.minWidthM, 8);
  assert.equal(stats.maxWidthM, 18);
  assert.ok(stats.totalLengthM > 1400, `expected > 1400m loop, got ${stats.totalLengthM}`);

  // All 5 surface types present
  const surfaceSet = new Set(track.blocks.map((b) => b.surfaceType));
  assert.equal(surfaceSet.has('dry_asphalt'), true);
  assert.equal(surfaceSet.has('wet_asphalt'), true);
  assert.equal(surfaceSet.has('dirt_mud'), true);
  assert.equal(surfaceSet.has('snow_ice'), true);
  assert.equal(surfaceSet.has('grass'), true);

  // Bridge segment gets elevated deck + road_bridge barrier spec
  const bridgeBlocks = track.blocks.filter((b) => b.streetName === 'Viadotto Centrale');
  assert.ok(bridgeBlocks.length >= 1);
  assert.ok(bridgeBlocks.some((b) => b.entryY >= 2.5), 'bridge block must elevate cleanly for viaduct piers');
  const bridgeSpec = getBlockBarrierSpec(track, bridgeBlocks[0]);
  assert.equal(bridgeSpec.isElevated, true);
  assert.equal(bridgeSpec.barrierStyle, 'road_bridge');

  // Circuit & off barrier overrides respected
  const circuitBlock = track.blocks.find((b) => b.streetName === 'Rettilineo Principale')!;
  assert.equal(getBlockBarrierSpec(track, circuitBlock).barrierStyle, 'circuit_wall');
  assert.equal(getBlockBarrierSpec(track, circuitBlock).hasCurbs, true);

  const openBlock = track.blocks.find((b) => b.streetName === 'Prato Ovest')!;
  const openSpec = getBlockBarrierSpec(track, openBlock);
  assert.equal(openSpec.leftBarrier, false);
  assert.equal(openSpec.rightBarrier, false);
  assert.equal(openSpec.hasCurbs, false);

  // Street name lookup works along centerline of block
  const b0 = track.blocks[0];
  const exit0 = getBlockPorts(b0).exit;
  const midX = (b0.entryX + exit0.x) * 0.5;
  const midZ = (b0.entryZ + exit0.z) * 0.5;
  assert.equal(findTrackStreetNameAt(track, midX, midZ), b0.streetName);

  // Extent expands dynamically beyond default 460m for large tracks
  const extent = getTrackExtentM(track);
  assert.ok(extent > 460, `expected track extent > 460m, got ${extent}`);
});

test('city_building filtering removes road-overlapping buildings and preserves solid OBB collision on off-road buildings', () => {
  const res = parseRealCircuitV1ToTrack(makeClosedLoopFixture());
  assert.equal(res.ok, true);
  const track = res.track!;

  const scenery = track.scenery ?? [];
  const ids = scenery.map((s) => s.id);
  assert.equal(ids.includes('b_tower'), true, 'off-road building must be preserved');
  assert.equal(ids.includes('b_overlap'), false, 'road-overlapping building must be filtered out');

  const tower = scenery.find((s) => s.id === 'b_tower')!;
  assert.equal(tower.type, 'city_building');
  assert.equal(tower.widthM, 22);
  assert.equal(tower.depthM, 18);
  assert.equal(tower.heightM, 28);

  // Solid OBB collision against city_building
  const hit = evaluateTrackObstacleCollisions(track, tower.x + 8, 1.0, tower.z, 1.0, 2.2, 0, -1);
  assert.ok(hit && hit.penetrationM > 0, 'vehicle intersecting city_building must register solid collision');

  // Native JSON round-trip preserves city_building custom dimensions, streetName, and weatherSuggestion
  const roundTrip = validateTrackPayload(JSON.parse(exportTrackToJson(track)));
  assert.equal(roundTrip.ok, true, roundTrip.error);
  const rtTower = (roundTrip.track!.scenery ?? []).find((s) => s.id === 'b_tower')!;
  assert.equal(rtTower.widthM, 22);
  assert.equal(rtTower.depthM, 18);
  assert.equal(rtTower.heightM, 28);
  assert.equal(roundTrip.track!.blocks[0].streetName, track.blocks[0].streetName);
  assert.equal(roundTrip.track!.weatherSuggestion?.weather, 'snow');
  assert.equal(roundTrip.track!.weatherSuggestion?.temperatureC, -2);
});

test('recenters large GPS coordinates and rebases high ASL elevations cleanly', () => {
  const res = parseRealCircuitV1ToTrack({
    format: REAL_CIRCUIT_V1_FORMAT,
    name: 'Passo Alpino GPS',
    closed: false,
    points: [
      { x: 520000, y: 1850, z: 5040000, widthM: 10, surface: 'dry_asphalt', level: 2 },
      { x: 520140, y: 1856, z: 5040080, widthM: 10, surface: 'dry_asphalt', level: 2 },
      { x: 520290, y: 1864, z: 5040020, widthM: 10, surface: 'snow_ice', level: 1 },
    ],
  });
  assert.equal(res.ok, true, res.error);
  const track = res.track!;
  assert.equal(isTrackClosedLoop(track.blocks), false);
  const extent = getTrackExtentM(track);
  assert.ok(extent <= 600, `recentered track should sit near world origin, got extent ${extent}`);
  const stats = computeTrackStats(track);
  assert.ok(stats.minElevationM >= 0 && stats.minElevationM < 2, `ASL elevation should rebase to ~0m, got ${stats.minElevationM}`);
  assert.ok(stats.elevationGainM > 10, `relative climb (+14m) must remain intact, got ${stats.elevationGainM}`);
});

test('VehiclePhysicsEngine drives smoothly on imported sim_guida_real_circuit_v1 track with surface adhesion telemetry', () => {
  const res = parseRealCircuitV1ToTrack(makeClosedLoopFixture());
  assert.equal(res.ok, true);
  const track = res.track!;

  const engine = new VehiclePhysicsEngine();
  engine.setTrack(track);
  engine.resetToTrackStart();

  // Step with full throttle for 2 seconds and verify forward motion + road surface adherence
  for (let i = 0; i < 120; i++) {
    engine.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const snap = engine.getTelemetrySnapshot();
  assert.ok(snap.speedKmh > 35, `expected vehicle to accelerate cleanly on imported road, got ${snap.speedKmh} km/h`);
  assert.ok(Number.isFinite(snap.posX) && Number.isFinite(snap.posY) && Number.isFinite(snap.posZ));
  assert.equal(snap.allWheels.some((w) => w.surfaceType === 'dry_asphalt'), true);
  assert.equal(findTrackStreetNameAt(track, snap.posX, snap.posZ), 'Rettilineo Principale');
});
