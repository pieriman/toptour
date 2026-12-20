import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COASTAL_ISLAND_SHORE_M,
  SCENERY_CATALOG,
  TRACK_WORLD_LIMIT_M,
  computeRoadCarvedTerrainHeightAt,
  computeSnappedPlacement,
  computeTrackContentSignature,
  computeTrackLayoutHash,
  computeTrackStats,
  evalProceduralTerrainAt,
  evaluateConformedTrackTerrainAt,
  evaluateTrackBlockAtWorld,
  evaluateTrackObstacleCollisions,
  getBlockBarrierSpec,
  getBlockPorts,
  getNaturalTrackTerrainHeightAt,
  getReliefDimensions,
  getTrackTerrainSampleAt,
  reconcileTrackPortConnections,
  type CustomTrack,
  type TrackBlock,
} from './trackModel';
import { PRESET_MIXED_CIRCUIT, cloneTrack } from './trackPresets';
import {
  exportTrackToJson,
  loadSavedTracks,
  parseTrackFromJson,
  renameTrackInStorage,
  resolveTrackSaveTarget,
  saveTrackToStorage,
} from './trackStorage';
import { VehiclePhysicsEngine } from '../physics/vehiclePhysics';

function makeLocalStorageShim() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

function makeLinearClimbTrack(): CustomTrack {
  const b0: TrackBlock = {
    id: 'blk_start',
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
  const p1 = getBlockPorts(b0).exit;
  const s1 = computeSnappedPlacement(p1, {
    type: 'ramp_gentle',
    mirror: false,
    roadWidthM: 13,
  });
  const b1: TrackBlock = {
    id: 'blk_r1',
    type: 'ramp_gentle',
    entryX: s1.entryX,
    entryY: s1.entryY,
    entryZ: s1.entryZ,
    entryYawRad: s1.entryYawRad,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: s1.entryWidthM,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };
  const p2 = getBlockPorts(b1).exit;
  const s2 = computeSnappedPlacement(p2, {
    type: 'ramp_steep',
    mirror: false,
    roadWidthM: 18,
  });
  const b2: TrackBlock = {
    id: 'blk_r2',
    type: 'ramp_steep',
    entryX: s2.entryX,
    entryY: s2.entryY,
    entryZ: s2.entryZ,
    entryYawRad: s2.entryYawRad,
    mirror: false,
    roadWidthM: 18,
    entryWidthM: s2.entryWidthM,
    surfaceType: 'wet_asphalt',
    surfaceLevel: 3,
    hasCurbs: true,
  };

  return {
    id: 'custom_climb',
    name: 'Salita Test',
    updatedAt: 1000,
    roadWidthM: 13,
    biome: 'alpine_valley',
    barrierMode: 'circuit',
    blocks: reconcileTrackPortConnections([b0, b1, b2]),
    scenery: [],
  };
}

test('computeTrackStats computes exact length, elevation gain, max slope, width range, and surface percentages', () => {
  const emptyStats = computeTrackStats({
    id: 'empty',
    name: 'Vuota',
    updatedAt: 1,
    roadWidthM: 13,
    blocks: [],
  });
  assert.equal(emptyStats.blockCount, 0);
  assert.equal(emptyStats.totalLengthM, 0);
  assert.equal(emptyStats.topologyLabel, 'Pista Vuota');
  assert.equal(emptyStats.surfaces.length, 0);

  const climb = makeLinearClimbTrack();
  const stats = computeTrackStats(climb);
  assert.equal(stats.blockCount, 3);
  assert.ok(Math.abs(stats.totalLengthM - 60) < 0.05, `expected 60m, got ${stats.totalLengthM}`);
  assert.ok(Math.abs(stats.totalLengthKm - 0.06) < 0.001);
  assert.ok(Math.abs(stats.minElevationM - 0) < 1e-4);
  assert.ok(Math.abs(stats.maxElevationM - 6) < 0.05, `expected maxY=6m, got ${stats.maxElevationM}`);
  assert.ok(Math.abs(stats.elevationGainM - 6) < 0.05);
  assert.ok(stats.maxSlopePct >= 18 && stats.maxSlopePct <= 25, `unexpected slope ${stats.maxSlopePct}`);
  assert.equal(stats.minWidthM, 13);
  assert.equal(stats.maxWidthM, 18);
  assert.equal(stats.topologyLabel, 'Tappa Aperta');
  assert.equal(stats.isClosedCircuit, false);
  assert.equal(stats.surfaces.length, 2);
  assert.equal(stats.surfaces[0].surfaceType, 'dry_asphalt');
  assert.ok(Math.abs(stats.surfaces[0].percentage - (40 / 60) * 100) < 0.2);
  assert.equal(stats.surfaces[1].surfaceType, 'wet_asphalt');
  assert.ok(Math.abs(stats.surfaces[1].percentage - (20 / 60) * 100) < 0.2);

  const presetStats = computeTrackStats(PRESET_MIXED_CIRCUIT);
  assert.equal(presetStats.isClosedCircuit, true);
  assert.equal(presetStats.topologyLabel, 'Circuito Chiuso');
  assert.ok(presetStats.totalLengthM > 200);
});

test('computeTrackLayoutHash stays invariant to metadata/name/scenery but changes on geometry/width/surface/barrier edits', () => {
  const base = cloneTrack(PRESET_MIXED_CIRCUIT);
  const hashBase = computeTrackLayoutHash(base);

  const renamed = {
    ...cloneTrack(base),
    id: 'custom_other_id',
    name: 'Nome Completamente Diverso',
    updatedAt: 99999999,
    biome: 'coastal_island' as const,
    scenery: [{ id: 's1', type: 'tree_single' as const, x: 50, z: 50, yawRad: 1.2, scale: 1.1 }],
  };
  assert.equal(
    computeTrackLayoutHash(renamed),
    hashBase,
    'renaming or changing scenery/biome/timestamp must not alter trackLayoutHash'
  );

  // Content signature MUST detect name/scenery edits for Editor dirty tracking
  assert.notEqual(computeTrackContentSignature(renamed), computeTrackContentSignature(base));

  // Changing surface on one block changes layout hash
  const resurfaced = cloneTrack(base);
  resurfaced.blocks[0] = { ...resurfaced.blocks[0], surfaceType: 'snow_ice', surfaceLevel: 1 };
  assert.notEqual(computeTrackLayoutHash(resurfaced), hashBase);

  // Changing width changes layout hash
  const widened = cloneTrack(base);
  widened.blocks[1] = { ...widened.blocks[1], roadWidthM: 18 };
  assert.notEqual(computeTrackLayoutHash(widened), hashBase);

  // Changing barrier mode changes layout hash
  const roadBarriers = { ...cloneTrack(base), barrierMode: 'road' as const };
  assert.notEqual(computeTrackLayoutHash(roadBarriers), hashBase);

  // Adding a block changes layout hash
  const extended = makeLinearClimbTrack();
  const extendedHash = computeTrackLayoutHash(extended);
  const shorter = { ...extended, blocks: extended.blocks.slice(0, 2) };
  assert.notEqual(computeTrackLayoutHash(shorter), extendedHash);
});

test('resolveTrackSaveTarget enforces anti-overwrite rule on name change & preserves old save in storage', () => {
  const prevWin = (globalThis as Record<string, unknown>).window;
  const localStorage = makeLocalStorageShim();
  (globalThis as Record<string, unknown>).window = { localStorage };

  try {
    const trackA: CustomTrack = {
      ...makeLinearClimbTrack(),
      id: 'custom_alpha',
      name: 'Circuito Alpha',
    };
    saveTrackToStorage(trackA);

    // 1. Same name -> updates existing ID in place
    const sameNameRes = resolveTrackSaveTarget({
      currentTrack: trackA,
      baselineTrackId: 'custom_alpha',
      baselineName: 'Circuito Alpha',
    });
    assert.equal(sameNameRes.isNewFile, false);
    assert.equal(sameNameRes.reason, 'updated_existing');
    assert.equal(sameNameRes.trackToSave.id, 'custom_alpha');

    // 2. Modified name -> creates NEW trackId and keeps Circuito Alpha untouched
    const editedWithNewName: CustomTrack = {
      ...trackA,
      name: 'Circuito Beta',
      blocks: trackA.blocks.slice(0, 2),
    };
    const renamedSaveRes = resolveTrackSaveTarget({
      currentTrack: editedWithNewName,
      baselineTrackId: 'custom_alpha',
      baselineName: 'Circuito Alpha',
      newId: 'custom_beta',
    });
    assert.equal(renamedSaveRes.isNewFile, true);
    assert.equal(renamedSaveRes.reason, 'new_from_name_change');
    assert.equal(renamedSaveRes.trackToSave.id, 'custom_beta');
    saveTrackToStorage(renamedSaveRes.trackToSave);

    const saved = loadSavedTracks();
    assert.equal(saved.length, 2);
    const alphaInStore = saved.find((t) => t.id === 'custom_alpha');
    const betaInStore = saved.find((t) => t.id === 'custom_beta');
    assert.ok(alphaInStore && alphaInStore.name === 'Circuito Alpha' && alphaInStore.blocks.length === 3);
    assert.ok(betaInStore && betaInStore.name === 'Circuito Beta' && betaInStore.blocks.length === 2);

    // 3. Presets always create a new custom ID
    const presetRes = resolveTrackSaveTarget({
      currentTrack: cloneTrack(PRESET_MIXED_CIRCUIT),
      baselineTrackId: null,
      baselineName: PRESET_MIXED_CIRCUIT.name,
      newId: 'custom_from_preset',
    });
    assert.equal(presetRes.isNewFile, true);
    assert.equal(presetRes.reason, 'new_from_preset');
    assert.equal(presetRes.trackToSave.id, 'custom_from_preset');

    // 4. Rename in storage updates title without duplicating
    const { list, renamedTrack } = renameTrackInStorage('custom_alpha', 'Circuito Alpha R1');
    assert.equal(list.length, 2);
    assert.equal(renamedTrack?.id, 'custom_alpha');
    assert.equal(renamedTrack?.name, 'Circuito Alpha R1');
  } finally {
    if (prevWin === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWin;
    }
  }
});

test('Phase 6C-1: doubled Track Editor area allows far blocks past +/-260m and per-block circuit/road/off barrier overrides', () => {
  assert.ok(TRACK_WORLD_LIMIT_M >= 440, `Expected doubled world limit >= 440m, got ${TRACK_WORLD_LIMIT_M}`);
  assert.ok(COASTAL_ISLAND_SHORE_M >= 440, `Expected doubled coastal island >= 440m, got ${COASTAL_ISLAND_SHORE_M}`);

  // Build straight track extending out to z = -390m (well beyond the legacy 260m invisible wall)
  const blocks: TrackBlock[] = [];
  for (let i = 0; i < 10; i++) {
    blocks.push({
      id: `far_st_${i}`,
      type: i === 0 ? 'start' : 'straight_long',
      entryX: 0,
      entryY: 0,
      entryZ: -i * 40,
      entryYawRad: 0,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: 13,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    });
  }
  const farTrack: CustomTrack = {
    id: 'far_arena_test',
    name: 'Test Area Doppia',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'green_plains',
    barrierMode: 'road',
    blocks,
    scenery: [],
  };

  const eng = new VehiclePhysicsEngine();
  eng.setTrack(farTrack);
  assert.ok(eng.getTrackBoundM() >= 600, `Physics arena bound must be >= 600m, got ${eng.getTrackBoundM()}`);

  // Start at z = -255m heading north (-Z) and drive well past legacy 260m limit
  eng.reset(0, -255, 0);
  eng.vel.z = -35; // 126 km/h straight toward z = -290m+
  for (let step = 0; step < 120; step++) {
    eng.step(1 / 120, { throttle: 0.8, brake: 0, steer: 0, handbrake: false });
  }
  const snap = eng.getTelemetrySnapshot();
  assert.ok(
    eng.pos.z < -280,
    `Vehicle must drive smoothly past -280m without hitting legacy 260m wall, pos.z=${eng.pos.z.toFixed(1)}`
  );
  assert.ok(snap.speedKmh > 90, `Vehicle speed dropped unexpectedly at old boundary: ${snap.speedKmh.toFixed(1)} km/h`);

  // Per-block barrierOverride: 'circuit', 'road', 'off'
  const circuitBlockOnRoadTrack: TrackBlock = {
    ...blocks[1],
    barrierOverride: 'circuit',
  };
  const circuitSpec = getBlockBarrierSpec({ barrierMode: 'road' }, circuitBlockOnRoadTrack);
  assert.equal(circuitSpec.mode, 'circuit');
  assert.equal(circuitSpec.hasCurbs, true);
  assert.equal(circuitSpec.leftBarrier, true);
  assert.equal(circuitSpec.rightBarrier, true);
  assert.equal(circuitSpec.barrierStyle, 'circuit_wall');

  const roadStraightOnCircuitTrack: TrackBlock = {
    ...blocks[1],
    barrierOverride: 'road',
  };
  const roadSpec = getBlockBarrierSpec({ barrierMode: 'circuit' }, roadStraightOnCircuitTrack);
  assert.equal(roadSpec.mode, 'road');
  assert.equal(roadSpec.hasCurbs, false);
  assert.equal(roadSpec.leftBarrier, false);
  assert.equal(roadSpec.rightBarrier, false);

  const roadCurveOnCircuitTrack: TrackBlock = {
    ...blocks[1],
    type: 'curve_wide',
    barrierOverride: 'road',
  };
  const roadCurveSpec = getBlockBarrierSpec({ barrierMode: 'circuit' }, roadCurveOnCircuitTrack);
  assert.equal(roadCurveSpec.mode, 'road');
  assert.equal(roadCurveSpec.hasCurbs, false);
  assert.equal(roadCurveSpec.leftBarrier, true);
  assert.equal(roadCurveSpec.barrierStyle, 'road_guardrail');

  const offBlock: TrackBlock = {
    ...blocks[1],
    barrierOverride: 'off',
  };
  const offSpec = getBlockBarrierSpec({ barrierMode: 'circuit' }, offBlock);
  assert.equal(offSpec.hasCurbs, false);
  assert.equal(offSpec.leftBarrier, false);
  assert.equal(offSpec.rightBarrier, false);

  // JSON round-trip preserves 'circuit' and 'road' per-block overrides
  const overrideTrack: CustomTrack = {
    ...farTrack,
    blocks: [blocks[0], circuitBlockOnRoadTrack, roadStraightOnCircuitTrack, offBlock],
  };
  const parsed = parseTrackFromJson(exportTrackToJson(overrideTrack));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.track?.blocks[1].barrierOverride, 'circuit');
  assert.equal(parsed.track?.blocks[2].barrierOverride, 'road');
  assert.equal(parsed.track?.blocks[3].barrierOverride, 'off');
});

test('Phase 6C-3: procedural terrain profiles, seed variation, layout hash compatibility, and JSON round-trip', () => {
  const base = cloneTrack(PRESET_MIXED_CIRCUIT);
  const flatHash = computeTrackLayoutHash(base);

  // Legacy tracks without terrainProfile match explicit 'flat'
  const explicitFlat: CustomTrack = { ...cloneTrack(base), terrainProfile: 'flat', terrainSeed: 1 };
  assert.equal(computeTrackLayoutHash(explicitFlat), flatHash);
  assert.equal(evalProceduralTerrainAt('flat', 1, 'green_plains', 120, -85), 0);

  // Undulating terrain profiles cover expected physical amplitude bands
  const sampleBounds = (profile: 'rolling_hills' | 'valleys_bumps' | 'mountainous', seed: number) => {
    let minH = Infinity;
    let maxH = -Infinity;
    for (let x = -320; x <= 320; x += 40) {
      for (let z = -320; z <= 320; z += 40) {
        const h = evalProceduralTerrainAt(profile, seed, 'alpine_valley', x, z);
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
    return { minH, maxH };
  };

  const rolling = sampleBounds('rolling_hills', 12);
  assert.ok(rolling.maxH > 5.0 && rolling.maxH <= 8.5, `rolling_hills maxH=${rolling.maxH}`);
  assert.ok(rolling.minH < -5.0 && rolling.minH >= -8.5, `rolling_hills minH=${rolling.minH}`);

  const valleys = sampleBounds('valleys_bumps', 12);
  assert.ok(valleys.maxH > 9.5 && valleys.maxH <= 14.5, `valleys_bumps maxH=${valleys.maxH}`);
  assert.ok(valleys.minH < -9.5 && valleys.minH >= -14.5, `valleys_bumps minH=${valleys.minH}`);

  const mountain = sampleBounds('mountainous', 12);
  assert.ok(mountain.maxH > 16.0 && mountain.maxH <= 24.6, `mountainous maxH=${mountain.maxH}`);
  assert.ok(mountain.minH < -16.0 && mountain.minH >= -24.6, `mountainous minH=${mountain.minH}`);

  // Different seeds shift hills/valleys
  const hSeed1 = evalProceduralTerrainAt('mountainous', 1, 'green_plains', 95, -140);
  const hSeed37 = evalProceduralTerrainAt('mountainous', 37, 'green_plains', 95, -140);
  assert.ok(Math.abs(hSeed1 - hSeed37) > 1.0, 'Seed must alter procedural terrain heights');

  // Non-flat terrain changes layoutHash so Time Attack leaderboards isolate flat vs hilly physics
  const hillyTrack: CustomTrack = {
    ...cloneTrack(base),
    terrainProfile: 'mountainous',
    terrainSeed: 29,
  };
  assert.notEqual(computeTrackLayoutHash(hillyTrack), flatHash);
  assert.notEqual(
    computeTrackLayoutHash(hillyTrack),
    computeTrackLayoutHash({ ...hillyTrack, terrainSeed: 42 })
  );

  // JSON export/import preserves terrainProfile & terrainSeed cleanly
  const parsed = parseTrackFromJson(exportTrackToJson(hillyTrack));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.track?.terrainProfile, 'mountainous');
  assert.equal(parsed.track?.terrainSeed, 29);
});

test('Phase 6C-3: anti-clipping (halfWidth+5m) clears mountainous road decks while leaving valleys open below bridges', () => {
  // Build a curved/straight elevated corridor cutting across mountainous terrain and a placed mountain_rock
  const roadBlocks: TrackBlock[] = [];
  for (let i = 0; i < 6; i++) {
    roadBlocks.push({
      id: `anti_clip_${i}`,
      type: i === 0 ? 'start' : i === 3 ? 'curve_wide' : 'straight',
      entryX: 0,
      entryY: i >= 4 ? 12 : -4, // first 4 segments low (-4m), last 2 segments bridge (+12m)
      entryZ: -i * 20,
      entryYawRad: 0,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: 13,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    });
  }

  const track: CustomTrack = {
    id: 'anti_clip_mountain_test',
    name: 'Anti Clipping Montagna',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'alpine_valley',
    terrainProfile: 'mountainous',
    terrainSeed: 17,
    barrierMode: 'circuit',
    blocks: roadBlocks,
    scenery: [
      {
        id: 'm_clip',
        type: 'mountain_rock',
        x: 4,
        z: -30, // directly overlapping low segment roadBlocks[1]
        yawRad: 0.4,
        scale: 1.3,
      },
    ],
  };

  // On low segment (-4m) colliding with mountain_rock + mountainous terrain, conformed terrain MUST stay below deck
  for (const z of [-10, -24, -30, -36, -50]) {
    for (const x of [-6, 0, 6]) {
      const roadSample = evaluateTrackBlockAtWorld(roadBlocks[1], x, z);
      if (roadSample.insideCell && roadSample.onRoad) {
        const conformed = evaluateConformedTrackTerrainAt(track, x, z);
        assert.ok(
          conformed.height <= roadSample.height - 0.04,
          `Terrain clipped through asphalt at (${x},${z}): terrain=${conformed.height.toFixed(2)}m > road=${roadSample.height.toFixed(2)}m`
        );
      }
    }
  }

  // On high bridge segment (+12m) over a deep valley (< +2m natural terrain), valley floor underneath stays open
  const bridgeCheckX = 0;
  const bridgeCheckZ = -90;
  const natUnderBridge = getNaturalTrackTerrainHeightAt(track, bridgeCheckX, bridgeCheckZ);
  if (12 - natUnderBridge > 4.0) {
    const conformedUnderBridge = evaluateConformedTrackTerrainAt(track, bridgeCheckX, bridgeCheckZ);
    assert.ok(
      conformedUnderBridge.height < 12 - 2.0,
      `Valley underneath bridge should stay open: conformed=${conformedUnderBridge.height.toFixed(2)}m vs bridge=12m`
    );
  }
});

test('Phase 6C-3: solid climbable hills, ground-anchored scenery colliders, and negative valley driving', () => {
  const valleyTrack: CustomTrack = {
    id: 'valley_drive_test',
    name: 'Valle Profonda Test',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'alpine_valley',
    terrainProfile: 'rolling_hills',
    terrainSeed: 5,
    barrierMode: 'circuit',
    blocks: [
      {
        id: 'v_start',
        type: 'start',
        entryX: 0,
        entryY: -14,
        entryZ: 0,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
      {
        id: 'v_straight',
        type: 'straight_long',
        entryX: 0,
        entryY: -14,
        entryZ: -20,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
    ],
    scenery: [
      {
        id: 'hill_1',
        type: 'hill_gentle',
        x: 65,
        z: -20,
        yawRad: 0,
        scale: 1.0,
      },
      {
        id: 'tree_on_hill',
        type: 'tree_single',
        x: 65,
        z: -20,
        yawRad: 0,
        scale: 1.0,
      },
    ],
  };

  // Hill crest rises smoothly above surrounding natural height & gives gentle climbable slope normal
  const baseGround = evalProceduralTerrainAt('rolling_hills', 5, 'alpine_valley', 65, -20);
  const hillCrest = evaluateConformedTrackTerrainAt(valleyTrack, 65, -20);
  assert.ok(hillCrest.height > baseGround + 3.5, `Expected solid hill_gentle crest, got ${hillCrest.height}`);
  assert.ok(hillCrest.normalY > 0.85, `Expected gentle normalY > 0.85, got ${hillCrest.normalY}`);

  // Tree placed on top of hill anchors its trunk collider above hillCrest height
  const treeHitLow = evaluateTrackObstacleCollisions(valleyTrack, 65, baseGround + 0.2, -20, 0.9, 2.1, 0, -1);
  assert.equal(treeHitLow, null, 'Tree trunk collider must be anchored at hill crest, not buried at old ground');
  const treeHitTop = evaluateTrackObstacleCollisions(valleyTrack, 65, hillCrest.height + 0.8, -20, 0.9, 2.1, 0, -1);
  assert.ok(treeHitTop !== null, 'Tree trunk collider at hill crest height must collide');

  // Steep mountain_rock flank produces steep slope normal that blocks climbing naturally
  const rockyTrack: CustomTrack = {
    ...valleyTrack,
    scenery: [
      ...valleyTrack.scenery!,
      { id: 'm_steep', type: 'mountain_rock', x: -80, z: -20, yawRad: 0, scale: 1.2 },
    ],
  };
  const mountainFlank = evaluateConformedTrackTerrainAt(rockyTrack, -80 + 12, -20);
  assert.equal(mountainFlank.isMountainRock, true);
  assert.ok(mountainFlank.normalY < 0.78, `Expected steep mountain_rock flank normalY < 0.78, got ${mountainFlank.normalY}`);

  // Negative -14m valley road sampler & bridge barrier check
  const sample = getTrackTerrainSampleAt(valleyTrack, 0, -10, -13.5, 10);
  assert.ok(Math.abs(sample.height - -14) < 0.25, `Expected valley road at -14m, got ${sample.height}`);

  // Physics vehicle drives through -14m valley smoothly without jumping up to y=0
  const eng = new VehiclePhysicsEngine();
  eng.setTrack(valleyTrack);
  eng.resetToTrackStart();
  for (let i = 0; i < 300; i++) {
    eng.step(1 / 120, { throttle: 0.75, brake: 0, steer: 0, handbrake: false });
  }
  const tel = eng.getTelemetrySnapshot();
  assert.ok(tel.posY < -11.5 && tel.posY > -15.5, `Car must remain in -14m valley, posY=${tel.posY.toFixed(2)}`);
  assert.ok(tel.speedKmh > 30, `Car must accelerate smoothly in -14m valley, speed=${tel.speedKmh.toFixed(1)}`);

  // getBlockBarrierSpec on non-flat valley track does NOT falsely mark a ground-level -14m road as elevated bridge
  const bSpec = getBlockBarrierSpec(valleyTrack, valleyTrack.blocks[0]);
  assert.equal(bSpec.isElevated, false);
});

test('Editor large hills & mountains (1x-5x): 160-240m diameter, 45-75m height, solid normals & road-over-hill carving', () => {
  assert.equal(SCENERY_CATALOG.hill_gentle.minScale, 1.0);
  assert.equal(SCENERY_CATALOG.hill_gentle.maxScale, 5.0);
  assert.equal(SCENERY_CATALOG.mountain_rock.minScale, 1.0);
  assert.equal(SCENERY_CATALOG.mountain_rock.maxScale, 5.0);

  const hill5 = getReliefDimensions('hill_gentle', 5.0);
  assert.ok(hill5.rx * 2 >= 160 && hill5.rx * 2 <= 240, `hill 5x diameter=${hill5.rx * 2}`);
  assert.ok(hill5.maxH >= 20 && hill5.maxH <= 35, `hill 5x height=${hill5.maxH}`);

  const mtn5 = getReliefDimensions('mountain_rock', 5.0);
  assert.ok(mtn5.rx * 2 >= 160 && mtn5.rx * 2 <= 240, `mountain 5x diameter=${mtn5.rx * 2}`);
  assert.ok(mtn5.maxH >= 45 && mtn5.maxH <= 75, `mountain 5x height=${mtn5.maxH}`);

  const trackWithGiantReliefs: CustomTrack = {
    id: 'giant_mountains_test',
    name: 'Grandi Montagne Test',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'alpine_valley',
    terrainProfile: 'flat',
    terrainSeed: 1,
    barrierMode: 'road',
    blocks: [
      {
        id: 'gm_start',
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
        hasCurbs: false,
      },
      {
        id: 'gm_straight_over_hill',
        type: 'straight_long',
        entryX: 0,
        entryY: 0,
        entryZ: -20,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: false,
      },
    ],
    scenery: [
      {
        id: 'giant_hill',
        type: 'hill_gentle',
        x: 30,
        z: -40, // wide 90m radius skirt extends across road around z=-40
        yawRad: 0,
        scale: 5.0,
      },
      {
        id: 'giant_mountain',
        type: 'mountain_rock',
        x: -220,
        z: -120,
        yawRad: 0.2,
        scale: 5.0,
      },
    ],
  };

  // Solid 5x mountain peak reaches 75m and matches computeRoadCarvedTerrainHeightAt exactly
  const mtnPeakPhysics = getTrackTerrainSampleAt(trackWithGiantReliefs, -220, -120, 76, 5);
  assert.ok(Math.abs(mtnPeakPhysics.height - 75) < 0.25, `Expected 75m peak, got ${mtnPeakPhysics.height}`);
  const singlePassMtn = computeRoadCarvedTerrainHeightAt(trackWithGiantReliefs, -220, -120);
  const fullMtn = evaluateConformedTrackTerrainAt(trackWithGiantReliefs, -220, -120);
  assert.equal(singlePassMtn.height, fullMtn.height);
  assert.equal(singlePassMtn.isMountainRock, true);
  assert.ok(singlePassMtn.mountainRelFrac > 0.99);

  // Mid-flank of 5x mountain has steep blocking normal and rock surface
  const mtnFlank = getTrackTerrainSampleAt(trackWithGiantReliefs, -220 + 50, -120, 40, 5);
  assert.ok(mtnFlank.height > 20 && mtnFlank.height < 60);
  assert.ok(mtnFlank.normalY < 0.85, `Expected steep mountain flank normalY < 0.85, got ${mtnFlank.normalY}`);

  // Wide 5x hill crest (away from road) stays climbable with gentle normalY > 0.88
  const hillCrest = getTrackTerrainSampleAt(trackWithGiantReliefs, 30, -40, 26, 5);
  assert.ok(hillCrest.height > 24.5 && hillCrest.height <= 25.1, `Expected ~25m 5x hill, got ${hillCrest.height}`);
  assert.ok(hillCrest.normalY > 0.95, `Expected smooth crest normalY, got ${hillCrest.normalY}`);

  // Road intersecting wide 5x hill skirt at (0, -40) stays cleanly carved below deck height (0m)
  const carvedUnderRoad = evaluateConformedTrackTerrainAt(trackWithGiantReliefs, 0, -40);
  assert.ok(carvedUnderRoad.height <= -0.1, `Road over 5x hill must stay clear of terrain, got ${carvedUnderRoad.height}`);
});



