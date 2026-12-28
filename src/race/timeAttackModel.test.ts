import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackCheckpoints,
  computeLiveGhostDeltaSec,
  countArchivedRecordsForTrack,
  estimateTrackProgressM,
  evaluateGateCrossing,
  evaluateGateInsideCut,
  extractGhostVehicleDims,
  findGhostForTrackLayout,
  findRecordForTrackLayout,
  formatGhostDeltaSec,
  formatLapTimeSec,
  formatSetupGhostLabel,
  getFlyingLapStartPose,
  interpolateGhostPose,
  shouldAutoUpdateGhostReference,
  type GhostRecording,
} from './timeAttackModel';
import {
  loadStoredGhosts,
  loadTimeAttackRecords,
  saveGhostToStorage,
  saveTimeAttackLapRecord,
} from './timeAttackStorage';
import { DEFAULT_VEHICLE_SETUP } from '../physics/vehicleConfig';
import { PRESET_MIXED_CIRCUIT, cloneTrack } from '../tracks/trackPresets';
import {
  computeSnappedPlacement,
  computeTrackLayoutHash,
  getBlockPorts,
  type CustomTrack,
  type TrackBlock,
} from '../tracks/trackModel';

function makePointToPointTrack(): CustomTrack {
  const start: TrackBlock = {
    id: 'p2p_start',
    type: 'start',
    entryX: 0,
    entryY: 0,
    entryZ: 0,
    entryYawRad: 0,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: 13,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };
  const port1 = getBlockPorts(start).exit;
  const s1Place = computeSnappedPlacement(port1, {
    type: 'straight_long',
    mirror: false,
    roadWidthM: 13,
  });
  const s1: TrackBlock = {
    id: 'p2p_s1',
    type: 'straight_long',
    entryX: s1Place.entryX,
    entryY: s1Place.entryY,
    entryZ: s1Place.entryZ,
    entryYawRad: s1Place.entryYawRad,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: s1Place.entryWidthM,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };
  const port2 = getBlockPorts(s1).exit;
  const s2Place = computeSnappedPlacement(port2, {
    type: 'straight_long',
    mirror: false,
    roadWidthM: 13,
  });
  const s2: TrackBlock = {
    id: 'p2p_s2',
    type: 'straight_long',
    entryX: s2Place.entryX,
    entryY: s2Place.entryY,
    entryZ: s2Place.entryZ,
    entryYawRad: s2Place.entryYawRad,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: s2Place.entryWidthM,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };

  return {
    id: 'test_p2p',
    name: 'Test Point to Point',
    updatedAt: 1,
    roadWidthM: 13,
    blocks: [start, s1, s2],
  };
}

test('buildTrackCheckpoints detects closed circuit on PRESET_MIXED_CIRCUIT with sequential gates', () => {
  const plan = buildTrackCheckpoints(PRESET_MIXED_CIRCUIT);
  assert.equal(plan.isClosedCircuit, true);
  assert.ok(plan.gates.length >= 6, `expected >= 6 gates, got ${plan.gates.length}`);
  assert.ok(plan.totalLengthM > 200);
  assert.equal(plan.gates[plan.gates.length - 1].isFinish, true);
  for (let i = 1; i < plan.gates.length; i++) {
    assert.ok(
      plan.gates[i].distanceM > plan.gates[i - 1].distanceM,
      'gate distances must strictly increase'
    );
    assert.equal(plan.gates[i - 1].isFinish, false);
  }
});

test('buildTrackCheckpoints supports open point-to-point tracks', () => {
  const track = makePointToPointTrack();
  const plan = buildTrackCheckpoints(track);
  assert.equal(plan.isClosedCircuit, false);
  assert.ok(plan.gates.length >= 2);
  assert.equal(plan.gates[plan.gates.length - 1].isFinish, true);
});

test('evaluateGateCrossing blocks corner cutting and reverse crossing', () => {
  const gate = {
    index: 0,
    blockId: 'b1',
    x: 0,
    y: 0,
    z: -40,
    fx: 0,
    fz: -1,
    rx: 1,
    rz: 0,
    halfWidthM: 6.5,
    distanceM: 40,
    isFinish: false,
  };

  // Valid forward crossing within road corridor
  assert.equal(
    evaluateGateCrossing({ x: 2, y: 0.4, z: -39.5 }, { x: 2, y: 0.4, z: -40.5 }, gate),
    true
  );

  // Reverse crossing must fail
  assert.equal(
    evaluateGateCrossing({ x: 2, y: 0.4, z: -40.5 }, { x: 2, y: 0.4, z: -39.5 }, gate),
    false
  );

  // Corner cut far outside lateral road corridor must fail
  assert.equal(
    evaluateGateCrossing({ x: 18, y: 0.4, z: -39.5 }, { x: 18, y: 0.4, z: -40.5 }, gate),
    false
  );

  // Wrong elevation (e.g. under a bridge far below gate) must fail
  assert.equal(
    evaluateGateCrossing({ x: 0, y: 8.5, z: -39.5 }, { x: 0, y: 8.5, z: -40.5 }, gate),
    false
  );
});

test('evaluateGateCrossing and evaluateGateInsideCut allow wide outside exits and flag inside cuts', () => {
  // Right-turn intermediate gate: inside apex is RIGHT (+1, x > 0), outside is LEFT (x < 0)
  const rightTurnGate = {
    index: 0,
    blockId: 'corner_r',
    x: 0,
    y: 0,
    z: -40,
    fx: 0,
    fz: -1,
    rx: 1,
    rz: 0,
    halfWidthM: 6.5,
    distanceM: 40,
    isFinish: false,
    insideSide: 1 as const,
  };

  // Running wide on the OUTSIDE (-12m left) loses time -> stays VALID
  assert.equal(
    evaluateGateCrossing({ x: -12, y: 0.4, z: -39.5 }, { x: -12, y: 0.4, z: -40.5 }, rightTurnGate),
    true
  );
  assert.equal(
    evaluateGateInsideCut({ x: -12, y: 0.4, z: -39.5 }, { x: -12, y: 0.4, z: -40.5 }, rightTurnGate),
    false
  );

  // Cutting strictly past the INSIDE right apex (+9.5m right) -> INVALID & flagged as inside cut
  assert.equal(
    evaluateGateCrossing({ x: 9.5, y: 0.4, z: -39.5 }, { x: 9.5, y: 0.4, z: -40.5 }, rightTurnGate),
    false
  );
  assert.equal(
    evaluateGateInsideCut({ x: 9.5, y: 0.4, z: -39.5 }, { x: 9.5, y: 0.4, z: -40.5 }, rightTurnGate),
    true
  );

  // Mixed circuit should identify insideSide on curved intermediate checkpoints
  const plan = buildTrackCheckpoints(PRESET_MIXED_CIRCUIT);
  const curvedGates = plan.gates.filter((g) => !g.isFinish && g.insideSide !== 0 && g.insideSide !== undefined);
  assert.ok(curvedGates.length > 0, 'expected curved gates with insideSide set on PRESET_MIXED_CIRCUIT');

  // Distant unrelated leg (e.g. +40m past edge on a figure-8 track) must NOT trigger a false inside cut
  assert.equal(
    evaluateGateInsideCut({ x: 40, y: 0.4, z: -39.5 }, { x: 40, y: 0.4, z: -40.5 }, rightTurnGate),
    false
  );
});

test('getFlyingLapStartPose places car >= 100m behind finish line on closed circuits and faces forward', () => {
  const closedPlan = buildTrackCheckpoints(PRESET_MIXED_CIRCUIT);
  assert.equal(closedPlan.isClosedCircuit, true);
  const flyPose = getFlyingLapStartPose(closedPlan, 105);
  assert.ok(Number.isFinite(flyPose.x) && Number.isFinite(flyPose.z) && Number.isFinite(flyPose.yawRad));
  const distFromStart = Math.hypot(
    flyPose.x - closedPlan.startGridPos.x,
    flyPose.z - closedPlan.startGridPos.z
  );
  assert.ok(distFromStart > 10, `expected flying start away from finish line, got ${distFromStart.toFixed(1)}m`);

  // Verify the car faces forward along the centerline (heading toward the finish line along the track)
  const targetDist = closedPlan.totalLengthM - 105;
  const fwdNode = closedPlan.progressNodes.find((n) => n.distanceM >= targetDist + 6) ?? closedPlan.progressNodes[closedPlan.progressNodes.length - 1];
  const carFwdX = -Math.sin(flyPose.yawRad);
  const carFwdZ = -Math.cos(flyPose.yawRad);
  const dirX = fwdNode.x - flyPose.x;
  const dirZ = fwdNode.z - flyPose.z;
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  const dot = carFwdX * (dirX / dirLen) + carFwdZ * (dirZ / dirLen);
  assert.ok(dot > 0.7, `expected car to face forward along track (dot=${dot.toFixed(2)})`);

  // Open point-to-point tracks fall back to startGridPos
  const openPlan = buildTrackCheckpoints(makePointToPointTrack());
  assert.equal(openPlan.isClosedCircuit, false);
  const openPose = getFlyingLapStartPose(openPlan, 105);
  assert.deepEqual(openPose, openPlan.startGridPos);
});

test('formatLapTimeSec and formatGhostDeltaSec format centiseconds and signs clearly', () => {
  assert.equal(formatLapTimeSec(null), '--:--.--');
  assert.equal(formatLapTimeSec(0), '00:00.00');
  assert.equal(formatLapTimeSec(75.432), '01:15.43');

  const ahead = formatGhostDeltaSec(-0.45);
  assert.equal(ahead.status, 'ahead');
  assert.equal(ahead.text, '-0.45s');
  assert.equal(ahead.label, 'Vantaggio');

  const behind = formatGhostDeltaSec(0.82);
  assert.equal(behind.status, 'behind');
  assert.equal(behind.text, '+0.82s');
  assert.equal(behind.label, 'Ritardo');

  const even = formatGhostDeltaSec(0.005);
  assert.equal(even.status, 'even');
});

test('Ghost interpolation and live delta A/B comparison stay accurate', () => {
  const ghost: GhostRecording = {
    id: 'g1',
    trackId: 't1',
    trackName: 'Track 1',
    createdAt: 1,
    durationSec: 10,
    totalDistanceM: 100,
    setupLabel: formatSetupGhostLabel(DEFAULT_VEHICLE_SETUP),
    vehicleDims: extractGhostVehicleDims(DEFAULT_VEHICLE_SETUP),
    samples: [
      { t: 0, d: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 },
      { t: 5, d: 50, x: 0, y: 2, z: -50, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0.2 },
      { t: 10, d: 100, x: 0, y: 0, z: -100, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 },
    ],
  };

  const mid = interpolateGhostPose(ghost, 2.5);
  assert.ok(mid !== null);
  assert.ok(Math.abs(mid.z - -25) < 1e-4);
  assert.ok(Math.abs(mid.y - 1) < 1e-4);
  assert.ok(Math.abs(mid.steer - 0.1) < 1e-4);
  assert.equal(mid.finished, false);

  const end = interpolateGhostPose(ghost, 12);
  assert.ok(end !== null);
  assert.equal(end.finished, true);
  assert.equal(end.z, -100);

  // Player reaches d=50m in 4.2s vs Ghost 5.0s -> -0.8s (ahead)
  const deltaAhead = computeLiveGhostDeltaSec(ghost, 50, 4.2);
  assert.ok(deltaAhead !== null && Math.abs(deltaAhead - -0.8) < 1e-4);

  // Player reaches d=50m in 5.6s vs Ghost 5.0s -> +0.6s (behind)
  const deltaBehind = computeLiveGhostDeltaSec(ghost, 50, 5.6);
  assert.ok(deltaBehind !== null && Math.abs(deltaBehind - 0.6) < 1e-4);
});

test('estimateTrackProgressM advances monotonically within current checkpoint bracket', () => {
  const plan = buildTrackCheckpoints(makePointToPointTrack());
  const d0 = estimateTrackProgressM(plan, 0, { x: 0, y: 0, z: -20 }, 0);
  assert.ok(d0 > 5);
  const d1 = estimateTrackProgressM(plan, 0, { x: 0, y: 0, z: -10 }, d0);
  assert.equal(d1, d0, 'monotonic progress must not go backwards');
});

test('shouldAutoUpdateGhostReference preserves pinned and cross-setup Ghost A/B references', () => {
  const baseDims = extractGhostVehicleDims(DEFAULT_VEHICLE_SETUP);
  const makeGhost = (id: string, durationSec: number, setupLabel: string): GhostRecording => ({
    id,
    trackId: 't1',
    trackName: 'Track 1',
    createdAt: 1,
    durationSec,
    totalDistanceM: 100,
    setupLabel,
    vehicleDims: baseDims,
    samples: [{ t: 0, d: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 }],
  });

  const setupA = 'Sportiva RWD · Gomme Sport · V6';
  const setupB = 'Sportiva AWD · Gomme Slick · V8';
  const prevA = makeGhost('gA', 52.0, setupA);
  const fasterA = makeGhost('gA2', 50.5, setupA);
  const slowerA = makeGhost('gA3', 54.0, setupA);
  const fasterB = makeGhost('gB', 49.0, setupB);

  assert.deepEqual(
    shouldAutoUpdateGhostReference({
      previousGhost: null,
      completedGhost: prevA,
      isNewRecord: true,
      ghostPinned: false,
    }),
    { shouldUpdateGhost: true, reason: 'first_ghost' }
  );

  assert.deepEqual(
    shouldAutoUpdateGhostReference({
      previousGhost: prevA,
      completedGhost: fasterA,
      isNewRecord: true,
      ghostPinned: true,
    }),
    { shouldUpdateGhost: false, reason: 'pinned' }
  );

  assert.deepEqual(
    shouldAutoUpdateGhostReference({
      previousGhost: prevA,
      completedGhost: fasterB,
      isNewRecord: true,
      ghostPinned: false,
    }),
    { shouldUpdateGhost: false, reason: 'different_setup' }
  );

  assert.deepEqual(
    shouldAutoUpdateGhostReference({
      previousGhost: prevA,
      completedGhost: fasterA,
      isNewRecord: true,
      ghostPinned: false,
    }),
    { shouldUpdateGhost: true, reason: 'faster_same_setup' }
  );

  assert.deepEqual(
    shouldAutoUpdateGhostReference({
      previousGhost: prevA,
      completedGhost: slowerA,
      isNewRecord: false,
      ghostPinned: false,
    }),
    { shouldUpdateGhost: false, reason: 'slower' }
  );
});

test('TimeAttackRecord and GhostRecording isolate cleanly by trackId + trackLayoutHash', () => {
  const store = new Map<string, string>();
  const prevWin = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    const trackV1 = makePointToPointTrack();
    const hashV1 = computeTrackLayoutHash(trackV1);

    const trackV2 = cloneTrack(trackV1);
    trackV2.blocks[1] = { ...trackV2.blocks[1], roadWidthM: 18 };
    const hashV2 = computeTrackLayoutHash(trackV2);
    assert.notEqual(hashV1, hashV2);

    const ghostV1: GhostRecording = {
      id: 'g_v1',
      trackId: trackV1.id,
      trackName: trackV1.name,
      trackLayoutHash: hashV1,
      createdAt: 1000,
      durationSec: 12.34,
      totalDistanceM: 100,
      setupLabel: formatSetupGhostLabel(DEFAULT_VEHICLE_SETUP),
      vehicleDims: extractGhostVehicleDims(DEFAULT_VEHICLE_SETUP),
      samples: [
        { t: 0, d: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 },
        { t: 12.34, d: 100, x: 0, y: 0, z: -100, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 },
      ],
    };

    saveTimeAttackLapRecord(trackV1.id, trackV1.name, hashV1, 12.34, ghostV1.setupLabel);
    saveGhostToStorage(ghostV1);

    const records1 = loadTimeAttackRecords();
    const ghosts1 = loadStoredGhosts();

    // Matches v1 hash
    assert.equal(findRecordForTrackLayout(records1, trackV1.id, hashV1)?.bestLapSec, 12.34);
    assert.equal(findGhostForTrackLayout(ghosts1, trackV1.id, hashV1)?.id, 'g_v1');

    // Does NOT contaminate modified v2 hash
    assert.equal(findRecordForTrackLayout(records1, trackV2.id, hashV2), null);
    assert.equal(findGhostForTrackLayout(ghosts1, trackV2.id, hashV2), null);
    assert.equal(countArchivedRecordsForTrack(records1, trackV2.id, hashV2), 1);

    // Saving a lap on v2 leaves v1 archived and intact
    saveTimeAttackLapRecord(trackV2.id, trackV2.name, hashV2, 11.8, ghostV1.setupLabel);
    const records2 = loadTimeAttackRecords();
    assert.equal(findRecordForTrackLayout(records2, trackV1.id, hashV1)?.bestLapSec, 12.34);
    assert.equal(findRecordForTrackLayout(records2, trackV2.id, hashV2)?.bestLapSec, 11.8);
  } finally {
    if (prevWin === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWin;
    }
  }
});


