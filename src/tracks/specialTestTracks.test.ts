import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SURFACE_LEVELS,
  PROVING_GROUND_HALF_SIZE,
} from '../physics/surfaces';
import { buildTrackCheckpoints } from '../race/timeAttackModel';
import {
  BUILTIN_TRACKS,
  PRESET_CONNECTED_TEST_TRACK,
  PRESET_TOP_GEAR_DUNSFOLD,
} from './trackPresets';
import {
  CONNECTED_TEST_TRACK_ID,
  TEST_TRACK_FEEDER,
  TOP_GEAR_NAMED_CHECKPOINTS,
  TOP_GEAR_TRACK_ID,
  TOP_GEAR_TRANSFORM,
  createConnectedProvingGroundCollider,
  createConnectedProvingGroundSampler,
} from './specialTestTracks';
import {
  computeTrackStats,
  findTrackStreetNameAt,
  getBlockBarrierSpec,
  getOpenTrackPorts,
  getTrackSpawnPoint,
  getTrackTerrainSampleAt,
} from './trackModel';

test('Both new tracks are registered in BUILTIN_TRACKS with valid closed loops and spawns', () => {
  const ids = BUILTIN_TRACKS.map((t) => t.id);
  assert.ok(ids.includes(CONNECTED_TEST_TRACK_ID), 'Connected Test Track must be in BUILTIN_TRACKS');
  assert.ok(ids.includes(TOP_GEAR_TRACK_ID), 'Top Gear Test Track must be in BUILTIN_TRACKS');

  for (const track of [PRESET_CONNECTED_TEST_TRACK, PRESET_TOP_GEAR_DUNSFOLD]) {
    const open = getOpenTrackPorts(track.blocks);
    assert.equal(open.openExits.length, 0, `${track.name} must have 0 open exits`);
    assert.equal(open.openEntries.length, 0, `${track.name} must have 0 open entries`);
    const sp = getTrackSpawnPoint(track);
    assert.equal(sp.y, 0, `${track.name} spawn must sit at y = 0`);
  }
});

test('Pista Test Completa features ~900m acceleration straight, technical mix, smooth bumps, and open East portal', () => {
  const stats = computeTrackStats(PRESET_CONNECTED_TEST_TRACK);
  assert.ok(stats.totalLengthM >= 2400, `Expected full test track >= 2400m, got ${stats.totalLengthM.toFixed(0)}m`);

  // Check 900m straight runs unobstructed along x ≈ 240 from z ≈ 435 to z ≈ -460
  const straightZs = PRESET_CONNECTED_TEST_TRACK.blocks
    .filter((b) => b.streetName?.includes('Rettilineo 900m'))
    .map((b) => b.entryZ);
  const straightSpan = Math.max(...straightZs) - Math.min(...straightZs);
  assert.ok(straightSpan >= 800, `Acceleration straight must span >= 800m, got ${straightSpan.toFixed(1)}m`);

  // Verify required technical sectors exist via streetName labels
  const labels = new Set(PRESET_CONNECTED_TEST_TRACK.blocks.map((b) => b.streetName));
  for (const expected of ['Curvone Veloce', 'Curva 90°', 'Doppia Chicane', 'Tornante 180°', 'Curva a Stringere', 'Dossi Sospensioni']) {
    assert.ok(labels.has(expected), `Missing technical sector "${expected}"`);
  }

  // Gentle suspension bumps stay strictly <= 0.30m high and >= 0
  const bumpBlocks = PRESET_CONNECTED_TEST_TRACK.blocks.filter(
    (b) => b.streetName === 'Dossi Sospensioni'
  );
  assert.ok(bumpBlocks.length >= 2);
  for (const b of bumpBlocks) {
    assert.ok(b.entryY >= 0 && b.entryY <= 0.30, `Suspension bump height out of range: ${b.entryY}`);
  }

  // East portal doorway lets vehicles drive seamlessly from Piazzale -> feeder -> 900m straight with 0 walls & 0.000m seam
  const collider = createConnectedProvingGroundCollider();
  for (const x of [170, 178, 180, 185, 220, 240]) {
    const hit = collider.evaluateObstacle(x, 0.5, TEST_TRACK_FEEDER.centerZ, 0.9, 2.1, 1, 0);
    assert.equal(hit, null, `East doorway / feeder at x=${x} must never block vehicle`);
  }
  // North/West/South borders remain enclosed
  assert.ok(
    (collider.evaluateObstacle(-PROVING_GROUND_HALF_SIZE + 4.2, 0.5, 0, 0.9, 2.1, -1, 0)?.penetrationM ?? 0) > 0,
    'West border must stay enclosed'
  );
  assert.ok(
    (collider.evaluateObstacle(PROVING_GROUND_HALF_SIZE - 4.2, 0.5, -120, 0.9, 2.1, 1, 0)?.penetrationM ?? 0) > 0,
    'East border outside doorway must stay enclosed'
  );

  // Unified sampler gives flat dry asphalt across the feeder and valid track terrain beyond x > 180
  const sampler = createConnectedProvingGroundSampler(() => ({
    levels: { ...DEFAULT_SURFACE_LEVELS },
    globalOverride: null,
  }));
  for (const x of [40, 140, 180, 210, 240]) {
    const samp = sampler(x, TEST_TRACK_FEEDER.centerZ, 0.5, 15);
    assert.equal(samp.surface.type, 'dry_asphalt', `Feeder at x=${x} must be dry_asphalt`);
    assert.ok(Math.abs(samp.height) < 0.02, `Feeder height at x=${x} must be 0.00m, got ${samp.height}`);
  }
});

test('Top Gear Dunsfold Test Track matches 2.82 km flat figure-8 geometry, zero crossing barriers, and 8 ordered checkpoints', () => {
  const stats = computeTrackStats(PRESET_TOP_GEAR_DUNSFOLD);
  assert.ok(
    stats.totalLengthM >= 2740 && stats.totalLengthM <= 2900,
    `Top Gear lap length must be ~2820m, got ${stats.totalLengthM.toFixed(1)}m`
  );

  // Check overall aerodrome footprint (~1050m x 650m)
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of PRESET_TOP_GEAR_DUNSFOLD.blocks) {
    assert.equal(b.entryY, 0, 'Top Gear airfield must stay strictly flat at y = 0');
    const bs = getBlockBarrierSpec(PRESET_TOP_GEAR_DUNSFOLD, b);
    assert.equal(bs.leftBarrier, false, 'Top Gear must have zero blocking left barriers');
    assert.equal(bs.rightBarrier, false, 'Top Gear must have zero blocking right barriers');
    minX = Math.min(minX, b.entryX);
    maxX = Math.max(maxX, b.entryX);
    minZ = Math.min(minZ, b.entryZ);
    maxZ = Math.max(maxZ, b.entryZ);
  }
  const widthM = maxX - minX;
  const depthM = maxZ - minZ;
  assert.ok(widthM > 850 && widthM < 1250, `Expected aerodrome width ~1050m, got ${widthM.toFixed(0)}m`);
  assert.ok(depthM > 500 && depthM < 780, `Expected aerodrome depth ~650m, got ${depthM.toFixed(0)}m`);

  // Verify the central figure-8 runway crossing samples completely flat dry asphalt (y = 0, normal = +Y)
  const crossPt = TOP_GEAR_TRANSFORM.uvToWorld(0.56, 0.52);
  const crossSamp = getTrackTerrainSampleAt(PRESET_TOP_GEAR_DUNSFOLD, crossPt.x, crossPt.z, 0.5, 25);
  assert.ok(Math.abs(crossSamp.height) < 0.02, `Crossing must be flat y=0, got ${crossSamp.height}`);
  assert.ok(crossSamp.normalY > 0.99, 'Crossing surface normal must point straight up');

  // Verify exact 8 ordered named checkpoints + Finish line
  const plan = buildTrackCheckpoints(PRESET_TOP_GEAR_DUNSFOLD);
  assert.equal(plan.isClosedCircuit, true);
  assert.equal(plan.gates.length, 9, 'Top Gear plan must have 8 named corners + 1 Finish gate');
  const expectedLabels = TOP_GEAR_NAMED_CHECKPOINTS.map((c) => `${c.order}. ${c.label}`);
  for (let i = 0; i < 8; i++) {
    assert.equal(plan.gates[i].label, expectedLabels[i]);
    if (i > 0) {
      assert.ok(
        plan.gates[i].distanceM > plan.gates[i - 1].distanceM,
        `Checkpoint ${expectedLabels[i]} must strictly follow ${expectedLabels[i - 1]}`
      );
    }
  }
  assert.equal(plan.gates[8].isFinish, true);

  // Verify corner names resolve cleanly via findTrackStreetNameAt
  const hammerPt = TOP_GEAR_TRANSFORM.uvToWorld(0.088, 0.942);
  assert.equal(
    findTrackStreetNameAt(PRESET_TOP_GEAR_DUNSFOLD, hammerPt.x, hammerPt.z),
    'Hammerhead'
  );
  const gambonPt = TOP_GEAR_TRANSFORM.uvToWorld(0.892, 0.056);
  assert.equal(
    findTrackStreetNameAt(PRESET_TOP_GEAR_DUNSFOLD, gambonPt.x, gambonPt.z),
    'Gambon'
  );
});
