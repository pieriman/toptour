import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evalLocalCenterline,
  getBlockPorts,
  getNaturalTrackTerrainHeightAt,
  getTrackTerrainSampleAt,
  localPointToWorld,
  type CustomTrack,
  type TrackBlock,
} from './trackModel';
import {
  computeBrakeMarkerPlacements,
  conformBlockToTerrain,
  getBlockCurbCoverage,
  liftTrackAboveFlatGround,
} from './trackRoadFeatures';
import { convertSplineToTrackBlocks } from './freeDrawSpline';

function makeBlock(
  id: string,
  type: TrackBlock['type'],
  entryX: number,
  entryY: number,
  entryZ: number,
  entryYawRad = 0,
  overrides: Partial<TrackBlock> = {}
): TrackBlock {
  return {
    id,
    type,
    entryX,
    entryY,
    entryZ,
    entryYawRad,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: 13,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
    ...overrides,
  };
}

function makeChain(
  specs: Array<{ type: TrackBlock['type']; mirror?: boolean; id?: string }>,
  barrierMode: 'circuit' | 'road' = 'circuit'
): CustomTrack {
  const blocks: TrackBlock[] = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let yaw = 0;

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const blk = makeBlock(s.id ?? `b_${i}`, s.type, x, y, z, yaw, {
      mirror: Boolean(s.mirror),
    });
    blocks.push(blk);
    const ports = getBlockPorts(blk);
    x = ports.exit.x;
    y = ports.exit.y;
    z = ports.exit.z;
    yaw = ports.exit.yawRad;
  }

  return {
    id: 'chain_test',
    name: 'Chain Test',
    updatedAt: 1,
    roadWidthM: 13,
    barrierMode,
    terrainProfile: 'flat',
    terrainSeed: 1,
    blocks,
  };
}

test('liftTrackAboveFlatGround lifts negative-Y valley tracks cleanly above y=0 while preserving overpasses', () => {
  const valleyTrack: CustomTrack = {
    id: 'lift_test',
    name: 'Lift Test',
    updatedAt: 1,
    roadWidthM: 13,
    barrierMode: 'circuit',
    terrainProfile: 'flat',
    terrainSeed: 1,
    blocks: [
      makeBlock('b0', 'straight', 0, -12.4, 0),
      makeBlock('b1', 'straight', 0, -4.0, -20),
      makeBlock('b2', 'straight', 0, 6.0, -40),
    ],
  };

  const res = liftTrackAboveFlatGround(valleyTrack);
  assert.ok(res.shiftedY >= 12.4 && res.shiftedY <= 12.5, `shiftedY=${res.shiftedY}`);
  assert.ok(res.track.blocks[0].entryY >= 0, 'Lowest valley block must sit >= 0m');
  assert.ok(
    Math.abs((res.track.blocks[2].entryY - res.track.blocks[0].entryY) - 18.4) < 0.01,
    'Relative elevation difference (overpass height) must be preserved'
  );

  // Already-positive track stays untouched
  const highTrack = makeChain([{ type: 'start' }, { type: 'straight' }]);
  const noLift = liftTrackAboveFlatGround(highTrack);
  assert.equal(noLift.shiftedY, 0);
});

test('conformBlockToTerrain seats blocks onto undulating terrain and preserves snapped entryY', () => {
  const hilly: CustomTrack = {
    id: 'hill_conform',
    name: 'Hill Conform',
    updatedAt: 1,
    roadWidthM: 13,
    barrierMode: 'road',
    terrainProfile: 'mountainous',
    terrainSeed: 11,
    blocks: [],
  };

  const rawStart = makeBlock('st', 'start', 20, 0, -15, 0.25);
  const conformedStart = conformBlockToTerrain(hilly, rawStart, { preserveEntryY: false });
  assert.equal(conformedStart.type, 'connector');
  assert.equal(conformedStart.isStart, true);

  const gEntry = getNaturalTrackTerrainHeightAt(hilly, rawStart.entryX, rawStart.entryZ);
  assert.ok(
    Math.abs(conformedStart.entryY - gEntry) < 0.15,
    `entryY=${conformedStart.entryY} must match ground=${gEntry}`
  );

  const exitLocal = evalLocalCenterline(conformedStart, 1);
  const exitW = localPointToWorld(conformedStart, exitLocal.x, exitLocal.y, exitLocal.z);
  const gExit = getNaturalTrackTerrainHeightAt(hilly, exitW.wx, exitW.wz);
  assert.ok(
    Math.abs(exitW.wy - gExit) < 0.15,
    `exitY=${exitW.wy} must match ground=${gExit}`
  );

  // Snapped continuation preserves entryY for a zero-step seam
  const nextRaw = makeBlock('nx', 'curve_45', exitW.wx, 7.5, exitW.wz, 0.25);
  const conformedNext = conformBlockToTerrain(hilly, nextRaw, { preserveEntryY: true });
  assert.equal(conformedNext.entryY, 7.5);
  assert.equal(conformedNext.type, 'connector');

  // Explicit ramp is never altered
  const ramp = makeBlock('rp', 'ramp_gentle', 0, 0, 0, 0);
  assert.equal(conformBlockToTerrain(hilly, ramp), ramp);
});

test('getBlockCurbCoverage draws white edge lines on straights/road mode and curbs on curves/exits in circuit mode', () => {
  // Road mode: zero curbs anywhere
  const roadTrack = makeChain([{ type: 'straight_long' }, { type: 'curve_tight' }, { type: 'straight_long' }], 'road');
  for (let i = 0; i < roadTrack.blocks.length; i++) {
    const cov = getBlockCurbCoverage(roadTrack.blocks, i, false, 'road', roadTrack.blocks[i]);
    assert.equal(cov.left, null);
    assert.equal(cov.right, null);
  }

  // Circuit mode: straight -> right curve_90 -> straight exit -> pure straight
  const circuit = makeChain(
    [
      { type: 'straight_long' },
      { type: 'curve_tight', mirror: false }, // right turn (+1), outer edge is LEFT (-1)
      { type: 'straight_long' },
      { type: 'straight_long' },
    ],
    'circuit'
  );

  // Pure approach straight: no curbs (white outer lines only)
  assert.deepEqual(
    getBlockCurbCoverage(circuit.blocks, 0, false, 'circuit', circuit.blocks[0]),
    { left: null, right: null }
  );
  // Corner block (right turn): full inside apex curb on RIGHT, exit-only curb on LEFT
  assert.deepEqual(
    getBlockCurbCoverage(circuit.blocks, 1, false, 'circuit', circuit.blocks[1]),
    { left: { uStart: 0.5, uEnd: 1 }, right: { uStart: 0, uEnd: 1 } }
  );
  // Straight immediately exiting right turn: outer LEFT curb runout, RIGHT stays white line
  const exitCov = getBlockCurbCoverage(circuit.blocks, 2, false, 'circuit', circuit.blocks[2]);
  assert.ok(exitCov.left !== null && exitCov.left.uStart === 0 && exitCov.left.uEnd > 0 && exitCov.left.uEnd < 1);
  assert.equal(exitCov.right, null);
  // Following pure straight: back to crisp white edge lines only
  assert.deepEqual(
    getBlockCurbCoverage(circuit.blocks, 3, false, 'circuit', circuit.blocks[3]),
    { left: null, right: null }
  );
});

test('computeBrakeMarkerPlacements emits 200/150/100/50m boards strictly when preceding straight > 200m', () => {
  // 160m straight (4 x 40m) before a curve -> NO boards
  const shortTrack = makeChain([
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'curve_tight', mirror: false },
  ]);
  assert.equal(computeBrakeMarkerPlacements(shortTrack).length, 0);

  // Exactly 200m straight (5 x 40m) -> NOT strictly > 200m -> NO boards
  const exact200Track = makeChain([
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'curve_tight', mirror: false },
  ]);
  assert.equal(computeBrakeMarkerPlacements(exact200Track).length, 0);

  // 240m straight (6 x 40m) before a RIGHT turn -> 4 boards on outer LEFT side (-1)
  const longRight = makeChain([
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'curve_tight', mirror: false },
  ]);
  const markersR = computeBrakeMarkerPlacements(longRight);
  assert.deepEqual(
    markersR.map((m) => m.distanceM),
    [200, 150, 100, 50]
  );
  // Straight heads -Z (0,0,-1); oncoming traffic faces +Z -> yawRad = 0 (sin=0, cos=1)
  for (const m of markersR) {
    assert.equal(m.side, -1, 'Right turn braking boards belong on outer left side');
    assert.ok(m.x < -6, `Expected outside left edge, got x=${m.x}`);
    assert.ok(Math.abs(m.yawRad) < 0.01, `Expected board facing +Z oncoming driver, got yaw=${m.yawRad}`);
  }
  // Exact spacing: 200m board at z = -40, 150m at -90, 100m at -140, 50m at -190
  assert.deepEqual(
    markersR.map((m) => Math.round(m.z)),
    [-40, -90, -140, -190]
  );

  // 240m straight before a LEFT turn -> 4 boards on outer RIGHT side (+1)
  const longLeft = makeChain([
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'straight_long' },
    { type: 'curve_tight', mirror: true },
  ]);
  const markersL = computeBrakeMarkerPlacements(longLeft);
  assert.equal(markersL.length, 4);
  for (const m of markersL) {
    assert.equal(m.side, 1, 'Left turn braking boards belong on outer right side');
    assert.ok(m.x > 6, `Expected outside right edge, got x=${m.x}`);
  }
});

test('undulating free-drawn spline smoothing & spatial grid terrain sampling run fast and stay finite', () => {
  const nodes = [];
  const count = 48;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const rx = 210 + Math.sin(ang * 3) * 35;
    const rz = 170 + Math.cos(ang * 2) * 28;
    nodes.push({
      id: `n_${i}`,
      x: Math.cos(ang) * rx,
      y: 0,
      z: Math.sin(ang) * rz,
      manualY: false,
    });
  }

  const hillyTrack: CustomTrack = {
    id: 'perf_spline_test',
    name: 'Perf Spline Test',
    updatedAt: 1,
    roadWidthM: 13,
    barrierMode: 'circuit',
    terrainProfile: 'mountainous',
    terrainSeed: 21,
    blocks: [],
  };

  const t0 = performance.now();
  const blocks = convertSplineToTrackBlocks({
    nodes,
    closed: true,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    roadWidthM: 13,
    barrierOverride: 'auto',
    followTerrain: {
      enabled: true,
      sampleNaturalY: (x, z) => getNaturalTrackTerrainHeightAt(hillyTrack, x, z),
      smoothRadiusM: 10,
    },
  });
  hillyTrack.blocks = blocks;

  for (let i = 0; i < 400; i++) {
    const b = blocks[i % blocks.length];
    const s = getTrackTerrainSampleAt(hillyTrack, b.entryX, b.entryZ, b.entryY + 0.5, 25);
    assert.ok(Number.isFinite(s.height) && Number.isFinite(s.normalY));
  }
  const elapsedMs = performance.now() - t0;

  assert.ok(blocks.length >= 20, `Expected rich loop of blocks, got ${blocks.length}`);
  assert.ok(elapsedMs < 1500, `Spline generation + 400 terrain samples took too long: ${elapsedMs.toFixed(1)}ms`);
});
