import test from 'node:test';
import assert from 'node:assert/strict';
import type { CompiledRealWorldTrack, CompiledTrackStation } from './realTrackPhysics';
import type { RealWorldTrackData } from './types';
import { isGhostMatchingTrack, type GhostRecording } from '../race/timeAttackModel';
import {
  buildRealTrackCheckpoints,
  buildRealTrackMinimapGeometry,
  computeRallyPaceNoteAtStation,
  computeRealTrackLayoutHash,
  computeRealTrackStats,
  createRealTrackMetadataProxy,
  queryRealTrackNavigationAt,
  realWeatherToEnvironmentConfig,
} from './realTrackNavModel';

function makeTrackStub(closedLoop = false): {
  track: RealWorldTrackData;
  compiled: CompiledRealWorldTrack;
} {
  const stations: CompiledTrackStation[] = [];
  let x = 0;
  let z = 0;
  let y = 0;
  let arcM = 0;
  const segLen = 10;
  // 0..10: heading north (-Z), Via Roma
  // 11..13: sharp right turn east (+X), heading into Via Garibaldi
  // 14..26: heading east (+X) downhill at -8%
  for (let i = 0; i <= 26; i++) {
    let tx = 0;
    let tz = -1;
    let slope = 0;
    if (i <= 10) {
      tx = 0;
      tz = -1;
    } else if (i === 11) {
      tx = Math.SQRT1_2;
      tz = -Math.SQRT1_2;
    } else if (i === 12) {
      tx = 1;
      tz = 0;
    } else {
      tx = 1;
      tz = 0;
      slope = -0.08;
    }
    if (i > 0) {
      x += tx * segLen;
      z += tz * segLen;
      y += slope * segLen;
      arcM += segLen;
    }
    stations.push({
      index: i,
      u: i / 26,
      t: i / 26,
      arcM,
      x,
      y,
      z,
      rawElevationM: 100 + y,
      tanX: tx,
      tanY: slope,
      tanZ: tz,
      rightX: -tz,
      rightZ: tx,
      miterDirX: -tz,
      miterDirZ: tx,
      miterScale: 1,
      widthM: 8,
      halfW: 4,
      surface: 'dry_asphalt',
      roadClass: 'secondary',
      streetName: i === 1 ? undefined : i <= 11 ? 'Via Roma' : 'Via Garibaldi',
      isBridge: false,
    } as CompiledTrackStation);
  }

  const track: RealWorldTrackData = {
    id: 'real_test_1',
    version: 1,
    extractedAt: 1700000000000,
    originLat: 43.3188,
    originLon: 11.3308,
    config: {
      name: 'Test Siena',
      scenario: 'rally',
      topology: closedLoop ? 'loop_gp' : 'point_to_point',
      widthMode: 'real_125',
      fixedWidthM: 9,
      surfacePref: 'auto_osm',
    },
    waypoints: [],
    routingProvider: 'osrm',
    warnings: [],
    points: stations.map((s) => ({
      lat: 43.3188,
      lon: 11.3308,
      x: s.x,
      y: s.y,
      z: s.z,
      rawElevationM: s.rawElevationM,
      widthM: s.widthM,
      rawWidthM: s.widthM,
      surface: s.surface,
      osmSurface: 'asphalt',
      roadClass: s.roadClass,
      roadUse: 'road',
      laneCount: 2,
      isBridge: false,
      isTunnel: false,
      streetName: s.streetName,
    })),
    buildings: [],
    waterPolygons: [],
    weather: {
      weather: 'light_rain',
      weatherCode: 61,
      weatherLabel: 'Pioggia Leggera',
      temperatureC: -2.4,
      windSpeedKmh: 28.2,
      windDirectionDeg: -45,
      isDay: true,
    },
    stats: {
      totalLengthKm: arcM / 1000,
      totalLengthM: arcM,
      elevationGainM: 0,
      elevationLossM: Math.abs(y),
      minElevationM: 100 + y,
      maxElevationM: 100,
      maxSlopePct: 8,
      minWidthM: 8,
      maxWidthM: 8,
      asphaltPct: 100,
      dirtPct: 0,
      buildingCount: 0,
      waterCount: 0,
      isClosedLoop: closedLoop,
      closureDistanceM: 200,
    },
  };

  const compiled = {
    source: track,
    scenario: track.config.scenario,
    closedLoop,
    stations,
    totalLengthM: arcM,
    spawnPose: { x: 0, y: 0, z: 0, yawRad: 0 },
  } as unknown as CompiledRealWorldTrack;

  return { track, compiled };
}

test('computeRealTrackLayoutHash is deterministic with rw_ prefix', () => {
  const { track } = makeTrackStub(false);
  const h1 = computeRealTrackLayoutHash(track);
  const h2 = computeRealTrackLayoutHash({ ...track, config: { ...track.config, name: 'Renamed' } });
  assert.match(h1, /^rw_[0-9a-z]+$/);
  assert.equal(h1, h2);
});

test('realWeatherToEnvironmentConfig clamps values and normalizes wind angle', () => {
  const { track } = makeTrackStub(false);
  const patch = realWeatherToEnvironmentConfig(track.weather!);
  assert.equal(patch.weather, 'light_rain');
  assert.equal(patch.temperatureC, -2);
  assert.equal(patch.windSpeedKmh, 28);
  assert.equal(patch.windDirectionDeg, 315);
});

test('buildRealTrackMinimapGeometry produces valid bounds and start/finish line', () => {
  const { compiled } = makeTrackStub(false);
  const geom = buildRealTrackMinimapGeometry(compiled);
  assert.ok(geom.points.length >= 2);
  assert.ok(geom.startFinish !== null);
  assert.ok(geom.bounds.maxX > geom.bounds.minX);
  assert.ok(geom.bounds.maxZ > geom.bounds.minZ);
});

test('buildRealTrackCheckpoints marks final gate as finish for open stage and closed loop', () => {
  const open = makeTrackStub(false).compiled;
  const openPlan = buildRealTrackCheckpoints(open);
  assert.ok(openPlan.gates.length >= 2);
  assert.equal(openPlan.gates[openPlan.gates.length - 1].isFinish, true);
  assert.equal(openPlan.isClosedCircuit, false);

  const loop = makeTrackStub(true).compiled;
  const loopPlan = buildRealTrackCheckpoints(loop);
  assert.equal(loopPlan.gates[loopPlan.gates.length - 1].isFinish, true);
  assert.equal(loopPlan.isClosedCircuit, true);
});

test('queryRealTrackNavigationAt borrows street name and emits right-turn downhill Rally pacenote', () => {
  const { compiled } = makeTrackStub(false);
  const nav = queryRealTrackNavigationAt(compiled, 0, -10, 0);
  assert.ok(nav !== null);
  assert.equal(nav.streetName, 'Via Roma');
  assert.ok(nav.pacenote !== null);
  assert.equal(nav.pacenote.direction, 'right');
  assert.ok(nav.pacenote.severity <= 3);
  assert.match(nav.pacenote.fullText, /Destra/);
  assert.match(nav.pacenote.fullText, /Discesa/);

  const note = computeRallyPaceNoteAtStation(compiled, 0, true);
  assert.ok(note && note.urgency === 'danger');
});

test('isGhostMatchingTrack validates real-world, scenario-isolated, and custom/exported ghosts', () => {
  const { track } = makeTrackStub(true);
  const rallyHash = computeRealTrackLayoutHash(track);
  const circuitHash = computeRealTrackLayoutHash({
    ...track,
    config: { ...track.config, scenario: 'circuit' },
  });
  assert.notEqual(rallyHash, circuitHash);

  const sample = { t: 0, d: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 };
  const realGhost = {
    id: `ghost_setup::${track.id}::${rallyHash}::sig`,
    trackId: track.id,
    trackName: track.config.name,
    trackLayoutHash: rallyHash,
    setupSignature: 'sig',
    createdAt: 1700000000000,
    durationSec: 42.5,
    totalDistanceM: 260,
    setupLabel: 'Utilitaria FWD',
    vehicleDims: {} as GhostRecording['vehicleDims'],
    samples: [sample, { ...sample, t: 1, d: 15, z: -15 }],
  } satisfies GhostRecording;

  assert.equal(isGhostMatchingTrack(realGhost, track.id, rallyHash), true);
  assert.equal(isGhostMatchingTrack(realGhost, track.id, circuitHash), false);
  assert.equal(isGhostMatchingTrack(realGhost, 'other_track', rallyHash), false);
  assert.equal(isGhostMatchingTrack({ ...realGhost, samples: [sample] }, track.id, rallyHash), false);
  assert.equal(isGhostMatchingTrack(null, track.id, rallyHash), false);

  const exportedGhost: GhostRecording = {
    ...realGhost,
    id: 'ghost_exp',
    trackId: 'custom_exp_1',
    trackLayoutHash: 'lh_abc123',
  };
  assert.equal(isGhostMatchingTrack(exportedGhost, 'custom_exp_1', 'lh_abc123'), true);
  assert.equal(isGhostMatchingTrack(exportedGhost, 'custom_exp_1', 'lh_other'), false);
});

test('computeRealTrackStats and createRealTrackMetadataProxy expose accurate real-world metrics and layout hash', () => {
  const { track } = makeTrackStub(true);
  track.config.scenario = 'rally';
  track.stats = {
    ...track.stats,
    totalLengthM: 1250,
    totalLengthKm: 1.25,
    minElevationM: 180,
    maxElevationM: 245,
    elevationGainM: 65,
    maxSlopePct: 12.4,
    minWidthM: 7.5,
    maxWidthM: 11,
    asphaltPct: 60,
    dirtPct: 40,
  };

  const stats = computeRealTrackStats(track);
  assert.equal(stats.totalLengthM, 1250);
  assert.equal(stats.totalLengthKm, 1.25);
  assert.equal(stats.minElevationM, 180);
  assert.equal(stats.maxElevationM, 245);
  assert.equal(stats.elevationGainM, 65);
  assert.equal(stats.maxSlopePct, 12.4);
  assert.equal(stats.minWidthM, 7.5);
  assert.equal(stats.maxWidthM, 11);
  assert.equal(stats.isClosedCircuit, true);
  assert.equal(stats.topologyLabel, 'Circuito Chiuso');
  assert.equal(stats.barrierMode, 'road');
  assert.equal(stats.surfaces.length, 2);
  assert.equal(stats.surfaces[0].surfaceType, 'dry_asphalt');
  assert.equal(Math.round(stats.surfaces[0].percentage), 60);
  assert.equal(stats.surfaces[1].surfaceType, 'dirt_mud');
  assert.equal(Math.round(stats.surfaces[1].percentage), 40);

  const proxy = createRealTrackMetadataProxy(track);
  assert.equal(proxy.isRealWorldProxy, true);
  assert.equal(proxy.realWorldLayoutHash, computeRealTrackLayoutHash(track));
  assert.equal(proxy.realWorldStats.totalLengthM, 1250);
  assert.equal(proxy.realWorldStats.surfaces.length, 2);
});


