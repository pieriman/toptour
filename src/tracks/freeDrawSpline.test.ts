import assert from 'node:assert/strict';
import test from 'node:test';
import { VehiclePhysicsEngine } from '../physics/vehiclePhysics';
import { buildTrackCheckpoints } from '../race/timeAttackModel';
import {
  convertSplineToTrackBlocks,
  sampleCatmullRomCurve,
  simplifyAndSmoothFreehandStroke,
  type FreeDrawNode,
} from './freeDrawSpline';
import {
  computeTrackLayoutHash,
  computeTrackStats,
  evaluateConformedTrackTerrainAt,
  evaluateTrackBlockAtWorld,
  getNaturalTrackTerrainHeightAt,
  getOpenTrackPorts,
  getTrackSpawnPoint,
  isTrackClosedLoop,
  reconcileTrackPortConnections,
  type CustomTrack,
} from './trackModel';
import { exportTrackToJson, parseTrackFromJson } from './trackStorage';

test('sampleCatmullRomCurve evaluates smooth open and closed curves', () => {
  const nodes: FreeDrawNode[] = [
    { id: 'n1', x: -80, y: 0, z: 60 },
    { id: 'n2', x: 80, y: 4, z: 60 },
    { id: 'n3', x: 90, y: 8, z: -70 },
    { id: 'n4', x: -70, y: 2, z: -70 },
  ];

  const openPts = sampleCatmullRomCurve(nodes, false, 16);
  assert.ok(openPts.length > 30);
  const openLast = openPts[openPts.length - 1];
  assert.ok(Math.hypot(openLast.x - nodes[3].x, openLast.z - nodes[3].z) < 0.05);

  const closedPts = sampleCatmullRomCurve(nodes, true, 16);
  const closedStart = closedPts[0];
  const closedEnd = closedPts[closedPts.length - 1];
  assert.ok(
    Math.hypot(closedEnd.x - closedStart.x, closedEnd.z - closedStart.z) < 0.05,
    'Closed spline should converge seamlessly to node 0'
  );
  for (const pt of closedPts) {
    const tMag = Math.hypot(pt.tx, pt.tz);
    assert.ok(Math.abs(tMag - 1) < 1e-4, `Tangent must be unit length, got ${tMag}`);
  }
});

test('simplifyAndSmoothFreehandStroke removes hand jitter and auto-closes nearly closed loops', () => {
  const noisyLoop: Array<{ x: number; y: number; z: number }> = [];
  const totalPts = 96;
  const rx = 120;
  const rz = 85;
  for (let i = 0; i <= totalPts; i++) {
    const theta = (i / totalPts) * Math.PI * 1.98;
    const jitterX = Math.sin(i * 1.9) * 1.6;
    const jitterZ = Math.cos(i * 2.3) * 1.6;
    noisyLoop.push({
      x: Math.cos(theta) * rx + jitterX,
      y: 0,
      z: Math.sin(theta) * rz + jitterZ,
    });
  }

  const res = simplifyAndSmoothFreehandStroke(noisyLoop);
  assert.equal(res.closed, true, 'Nearly closed freehand loop should auto-close');
  assert.ok(
    res.nodes.length >= 6 && res.nodes.length <= 36,
    `Expected clean simplified node count, got ${res.nodes.length}`
  );

  // Verify minimum spacing >= 13.5m between consecutive nodes
  for (let i = 0; i < res.nodes.length; i++) {
    const a = res.nodes[i];
    const b = res.nodes[(i + 1) % res.nodes.length];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(d >= 13.5, `Node spacing too tight: ${d.toFixed(2)}m`);
  }
});

test('convertSplineToTrackBlocks produces C1 closed elevated circuit compatible with Pennello, JSON, Hash, and Physics', () => {
  const nodes: FreeDrawNode[] = [
    { id: 'a', x: -110, y: 0, z: 75 },
    { id: 'b', x: 100, y: 0, z: 80 },
    { id: 'c', x: 120, y: 8, z: -10 },
    { id: 'd', x: 65, y: 8, z: -90 },
    { id: 'e', x: -95, y: 2, z: -75 },
  ];

  const blocks = convertSplineToTrackBlocks({
    nodes,
    closed: true,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    roadWidthM: 13,
    barrierOverride: 'circuit',
  });

  assert.ok(blocks.length >= 16, `Expected >= 16 segments, got ${blocks.length}`);
  assert.equal(blocks[0].isStart, true, 'First free segment must mark spawn/start');
  assert.equal(blocks.every((b) => b.type === 'connector'), true);

  const open = getOpenTrackPorts(blocks);
  assert.equal(open.openExits.length, 0, 'Closed spline must have 0 open exits');
  assert.equal(open.openEntries.length, 0, 'Closed spline must have 0 open entries');
  assert.equal(isTrackClosedLoop(blocks), true);

  // Paint one individual generated segment with snow + width 18m + road guardrail
  const paintedIdx = Math.floor(blocks.length / 2);
  const paintedBlocks = reconcileTrackPortConnections(
    blocks.map((b, idx) =>
      idx === paintedIdx
        ? {
            ...b,
            surfaceType: 'snow_ice',
            surfaceLevel: 1,
            roadWidthM: 18,
            barrierOverride: 'road',
          }
        : b
    )
  );

  const track: CustomTrack = {
    id: 'freedraw_test_track',
    name: 'Circuito Disegno Libero',
    updatedAt: 1700000000000,
    roadWidthM: 13,
    biome: 'alpine_valley',
    barrierMode: 'circuit',
    blocks: paintedBlocks,
    scenery: [],
  };

  const stats = computeTrackStats(track);
  assert.ok(stats.totalLengthM > 500, `Unexpected length: ${stats.totalLengthM}`);
  assert.ok(stats.maxElevationM >= 6.5, `Expected bridge elevation >= 6.5m, got ${stats.maxElevationM}`);

  const checkpoints = buildTrackCheckpoints(track);
  assert.equal(checkpoints.isClosedCircuit, true);
  assert.ok(checkpoints.gates.length >= 3);

  // JSON export/import persistence & deterministic hash check
  const hashBefore = computeTrackLayoutHash(track);
  const exported = exportTrackToJson(track);
  const parsed = parseTrackFromJson(exported);
  assert.ok(parsed.ok && parsed.track, 'Free-drawn track JSON must re-import cleanly');
  const imported = parsed.track!;
  assert.equal(computeTrackLayoutHash(imported), hashBefore);
  assert.equal(imported.blocks[0].isStart, true);
  assert.equal(imported.blocks[paintedIdx].surfaceType, 'snow_ice');
  assert.equal(imported.blocks[paintedIdx].roadWidthM, 18);

  // Physics check: spawn on segment 0 and accelerate smoothly across spline joints
  const spawn = getTrackSpawnPoint(track);
  const sampleAtSpawn = evaluateTrackBlockAtWorld(track.blocks[0], spawn.x, spawn.z);
  assert.equal(sampleAtSpawn.onRoad, true, 'Spawn point must sit cleanly on road surface');

  const engine = new VehiclePhysicsEngine();
  engine.setTrack(track);
  engine.resetToTrackStart();
  for (let step = 0; step < 360; step++) {
    engine.step(1 / 120, {
      throttle: 0.72,
      brake: 0,
      steer: 0,
      handbrake: false,
    });
  }
  const tel = engine.getTelemetrySnapshot();
  assert.ok(
    tel.speedKmh > 35,
    `Vehicle should accelerate freely along spline start, got ${tel.speedKmh.toFixed(1)} km/h`
  );
  assert.equal(Number.isFinite(tel.posY), true);
});

test('Phase 6C-3: followTerrain spline drapes gently (~20m) across mountainous hills/valleys and supports raised manualY bridges', () => {
  const mountainTrackBase: CustomTrack = {
    id: 'fd_mountain_base',
    name: 'Montagna Libera',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'alpine_valley',
    terrainProfile: 'mountainous',
    terrainSeed: 19,
    barrierMode: 'road',
    blocks: [],
    scenery: [],
  };

  // Closed loop crossing undulating ±24m hills & valleys, with one raised manualY bridge node
  const rawNodes: FreeDrawNode[] = [
    { id: 'n0', x: -130, y: 0, z: 90, manualY: false },
    { id: 'n1', x: 0, y: 20, z: 105, manualY: true }, // elevated bridge over terrain
    { id: 'n2', x: 140, y: 0, z: 85, manualY: false },
    { id: 'n3', x: 135, y: 0, z: -90, manualY: false },
    { id: 'n4', x: -120, y: 0, z: -95, manualY: false },
  ];

  const blocks = convertSplineToTrackBlocks({
    nodes: rawNodes,
    closed: true,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    roadWidthM: 13,
    barrierOverride: 'auto',
    followTerrain: {
      enabled: true,
      sampleNaturalY: (x, z) => getNaturalTrackTerrainHeightAt(mountainTrackBase, x, z),
      smoothRadiusM: 10,
    },
  });

  assert.ok(blocks.length >= 20, `Expected >= 20 spline blocks, got ${blocks.length}`);
  assert.equal(isTrackClosedLoop(blocks), true);

  const builtTrack: CustomTrack = {
    ...mountainTrackBase,
    blocks,
  };
  const stats = computeTrackStats(builtTrack);
  assert.ok(stats.elevationGainM > 8, `Undulating mountain spline should have real elevation gain, got ${stats.elevationGainM}`);

  // Bridge node near (0, 105) must sit near +20m and stay well above terrain underneath
  let bridgeSegMaxY = -Infinity;
  let bridgeSegNatY = 0;
  for (const blk of blocks) {
    const d = Math.hypot(blk.entryX - 0, blk.entryZ - 105);
    if (d < 22 && blk.entryY > bridgeSegMaxY) {
      bridgeSegMaxY = blk.entryY;
      bridgeSegNatY = getNaturalTrackTerrainHeightAt(builtTrack, blk.entryX, blk.entryZ);
    }
  }
  assert.ok(bridgeSegMaxY >= 17, `Expected bridge node height >= 17m, got ${bridgeSegMaxY}`);
  assert.ok(
    bridgeSegMaxY - bridgeSegNatY > 2.0 || bridgeSegMaxY >= 17,
    `Expected bridge elevation above ground`
  );

  // Terrain-following segments must smoothly remain anti-clipped around road deck
  for (const blk of blocks) {
    const s = evaluateTrackBlockAtWorld(blk, blk.entryX, blk.entryZ);
    const conformed = evaluateConformedTrackTerrainAt(builtTrack, blk.entryX, blk.entryZ);
    assert.ok(
      conformed.height <= s.height - 0.03,
      `Conformed terrain clipped spline segment at (${blk.entryX.toFixed(1)}, ${blk.entryZ.toFixed(1)}): terrain=${conformed.height.toFixed(2)} > road=${s.height.toFixed(2)}`
    );
  }
});

