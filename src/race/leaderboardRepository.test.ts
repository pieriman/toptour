import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ENVIRONMENT_CONFIG } from '../physics/environment';
import {
  DEFAULT_VEHICLE_SETUP,
  GARAGE_CATALOG,
  VEHICLE_BODY_TEMPLATES,
  VEHICLE_PRESETS,
  type VehicleBodyType,
  type VehicleSetup,
} from '../physics/vehicleConfig';
import {
  cloneVehicleSetupSafely,
  computeSetupSignature,
  isSetupModifiedFromPreset,
} from './setupSignature';
import {
  clearMemoryGhostFallbackForTests,
  getAllGhostsFromIndexedDb,
  getGhostFromIndexedDb,
  putGhostInIndexedDb,
} from './ghostIndexedDb';
import {
  getSetupGhostId,
  getSortedTrackLeaderboard,
  getTrackDualRecords,
  OnlineLeaderboardRepository,
  resolveTrackGhostsForMode,
  submitLocalLeaderboardLapSync,
} from './leaderboardRepository';
import {
  extractGhostVehicleDims,
  formatSetupGhostLabel,
  type GhostRecording,
} from './timeAttackModel';

function installMockLocalStorage(): () => void {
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
  return () => {
    if (prevWin === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWin;
    }
  };
}

function makeSetup(
  bodyType: VehicleBodyType,
  overrides: Partial<VehicleSetup> = {}
): VehicleSetup {
  const tpl = VEHICLE_BODY_TEMPLATES[bodyType];
  return {
    ...DEFAULT_VEHICLE_SETUP,
    bodyType,
    axleCount: tpl.defaultAxleCount,
    ...overrides,
    dimensions: {
      ...tpl.dimensions,
      ...(overrides.dimensions ?? {}),
    },
    bodyShape: {
      ...tpl.bodyShape,
      ...(overrides.bodyShape ?? {}),
    },
    suspension: {
      ...tpl.suspension,
      ...(overrides.suspension ?? {}),
    },
    brakes: {
      ...DEFAULT_VEHICLE_SETUP.brakes,
      ...(overrides.brakes ?? {}),
    },
    aids: {
      ...DEFAULT_VEHICLE_SETUP.aids,
      ...(overrides.aids ?? {}),
    },
  };
}

function makeGhost(
  id: string,
  trackId: string,
  trackLayoutHash: string,
  setup: VehicleSetup,
  durationSec: number
): GhostRecording {
  return {
    id,
    trackId,
    trackName: 'Circuito Test',
    trackLayoutHash,
    setupSignature: computeSetupSignature(setup),
    createdAt: 1000,
    durationSec,
    totalDistanceM: 400,
    setupLabel: formatSetupGhostLabel(setup),
    vehicleDims: extractGhostVehicleDims(setup),
    samples: [
      { t: 0, d: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, steer: 0 },
      {
        t: durationSec,
        d: 400,
        x: 0,
        y: 0,
        z: -400,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        steer: 0,
      },
    ],
  };
}

test('computeSetupSignature ignores cosmetic paint/name but changes on technical specs or aids', () => {
  const base = makeSetup('sportiva', {
    customName: 'Rossa 1',
    bodyShape: { ...VEHICLE_BODY_TEMPLATES.sportiva.bodyShape, paintColor: '#ef4444' },
  });
  const repainted = makeSetup('sportiva', {
    customName: 'Verde 2',
    bodyShape: { ...VEHICLE_BODY_TEMPLATES.sportiva.bodyShape, paintColor: '#22c55e' },
  });
  assert.equal(computeSetupSignature(base), computeSetupSignature(repainted));

  const diffTire = makeSetup('sportiva', { tireCompound: 'winter' });
  const diffPower = makeSetup('sportiva', { powerHp: base.powerHp + 20 });
  const diffWidth = makeSetup('sportiva', {
    dimensions: {
      ...base.dimensions,
      tireSectionWidthMm: base.dimensions.tireSectionWidthMm + 20,
    },
  });
  const diffEsp = makeSetup('sportiva', { aids: { ...base.aids, esp: !base.aids.esp } });

  assert.notEqual(computeSetupSignature(base), computeSetupSignature(diffTire));
  assert.notEqual(computeSetupSignature(base), computeSetupSignature(diffPower));
  assert.notEqual(computeSetupSignature(base), computeSetupSignature(diffWidth));
  assert.notEqual(computeSetupSignature(base), computeSetupSignature(diffEsp));
});

test('Dual records isolate Record Assoluto vs Record Configurazione Attuale and preserve layout hashes', () => {
  const restore = installMockLocalStorage();
  try {
    const sportSetup = makeSetup('sportiva', {
      engineType: 'petrol_turbo',
      cylinders: 8,
      powerHp: 560,
      drivetrain: 'AWD',
      tireCompound: 'slick',
    });
    const utilSetup = makeSetup('utilitaria', {
      engineType: 'petrol',
      cylinders: 4,
      powerHp: 115,
      drivetrain: 'FWD',
      tireCompound: 'street',
    });

    const sportSig = computeSetupSignature(sportSetup);
    const utilSig = computeSetupSignature(utilSetup);

    // 1) Sportiva sets fast lap 44.20s -> both Absolute and Sport setup record
    const r1 = submitLocalLeaderboardLapSync({
      trackId: 'trk_1',
      trackName: 'Circuito Misto',
      trackLayoutHash: 'hash_v1',
      driverName: 'Marco',
      lapSec: 44.2,
      setup: sportSetup,
      environment: DEFAULT_ENVIRONMENT_CONFIG,
      ghostId: getSetupGhostId('trk_1', 'hash_v1', sportSig),
    });
    assert.equal(r1.isNewAbsoluteRecord, true);
    assert.equal(r1.isNewSetupRecord, true);

    // 2) Utilitaria sets slower 58.90s -> NOT Absolute record, YES Utilitaria setup record
    const r2 = submitLocalLeaderboardLapSync({
      trackId: 'trk_1',
      trackName: 'Circuito Misto',
      trackLayoutHash: 'hash_v1',
      driverName: 'Marco',
      lapSec: 58.9,
      setup: utilSetup,
      environment: DEFAULT_ENVIRONMENT_CONFIG,
      ghostId: getSetupGhostId('trk_1', 'hash_v1', utilSig),
    });
    assert.equal(r2.isNewAbsoluteRecord, false);
    assert.equal(r2.isNewSetupRecord, true);

    // 3) Utilitaria improves to 57.10s -> still NOT Absolute record, YES Utilitaria setup record
    const r3 = submitLocalLeaderboardLapSync({
      trackId: 'trk_1',
      trackName: 'Circuito Misto',
      trackLayoutHash: 'hash_v1',
      driverName: 'Marco',
      lapSec: 57.1,
      setup: utilSetup,
      environment: DEFAULT_ENVIRONMENT_CONFIG,
      ghostId: getSetupGhostId('trk_1', 'hash_v1', utilSig),
    });
    assert.equal(r3.isNewAbsoluteRecord, false);
    assert.equal(r3.isNewSetupRecord, true);

    const dualUtil = getTrackDualRecords(r3.allEntries, 'trk_1', 'hash_v1', utilSig);
    assert.equal(dualUtil.entries.length, 2);
    assert.equal(dualUtil.absoluteRecord?.bestLapSec, 44.2);
    assert.equal(dualUtil.setupRecord?.bestLapSec, 57.1);
    assert.equal(dualUtil.setupRecord?.lapsCompleted, 2);

    // Loading a saved vehicle snapshot preserves its exact setupSignature
    const reloadedUtil = cloneVehicleSetupSafely(dualUtil.setupRecord!.setupSnapshot);
    assert.equal(computeSetupSignature(reloadedUtil), utilSig);

    // Different layout hash stays cleanly isolated
    const otherHash = getSortedTrackLeaderboard(r3.allEntries, 'trk_1', 'hash_v2');
    assert.equal(otherHash.length, 0);
  } finally {
    restore();
  }
});

test('resolveTrackGhostsForMode resolves distinct Absolute, Setup, and A/B ghosts', () => {
  const restore = installMockLocalStorage();
  try {
    const sportSetup = makeSetup('sportiva', { powerHp: 520, drivetrain: 'RWD' });
    const utilSetup = makeSetup('utilitaria', { powerHp: 110, drivetrain: 'FWD' });
    const sportSig = computeSetupSignature(sportSetup);
    const utilSig = computeSetupSignature(utilSetup);

    const sportGhostId = getSetupGhostId('trk_1', 'hash_v1', sportSig);
    const utilGhostId = getSetupGhostId('trk_1', 'hash_v1', utilSig);
    const abGhostId = 'ghost_ab_custom';

    submitLocalLeaderboardLapSync({
      trackId: 'trk_1',
      trackName: 'Circuito',
      trackLayoutHash: 'hash_v1',
      driverName: 'Pilot',
      lapSec: 45.0,
      setup: sportSetup,
      environment: DEFAULT_ENVIRONMENT_CONFIG,
      ghostId: sportGhostId,
    });
    const res = submitLocalLeaderboardLapSync({
      trackId: 'trk_1',
      trackName: 'Circuito',
      trackLayoutHash: 'hash_v1',
      driverName: 'Pilot',
      lapSec: 59.0,
      setup: utilSetup,
      environment: DEFAULT_ENVIRONMENT_CONFIG,
      ghostId: utilGhostId,
    });

    const ghostsById: Record<string, GhostRecording> = {
      [sportGhostId]: makeGhost(sportGhostId, 'trk_1', 'hash_v1', sportSetup, 45.0),
      [utilGhostId]: makeGhost(utilGhostId, 'trk_1', 'hash_v1', utilSetup, 59.0),
      [abGhostId]: makeGhost(abGhostId, 'trk_1', 'hash_v1', sportSetup, 46.2),
    };

    const modeAbs = resolveTrackGhostsForMode({
      mode: 'absolute',
      ghostsById,
      entries: res.trackEntries,
      trackId: 'trk_1',
      trackLayoutHash: 'hash_v1',
      setupSignature: utilSig,
      abGhostId,
    });
    assert.equal(modeAbs.activeGhost?.id, sportGhostId);
    assert.equal(modeAbs.absoluteGhost?.id, sportGhostId);
    assert.equal(modeAbs.setupGhost?.id, utilGhostId);
    assert.equal(modeAbs.abGhost?.id, abGhostId);

    const modeSetup = resolveTrackGhostsForMode({
      mode: 'setup',
      ghostsById,
      entries: res.trackEntries,
      trackId: 'trk_1',
      trackLayoutHash: 'hash_v1',
      setupSignature: utilSig,
      abGhostId,
    });
    assert.equal(modeSetup.activeGhost?.id, utilGhostId);

    const modeAb = resolveTrackGhostsForMode({
      mode: 'ab',
      ghostsById,
      entries: res.trackEntries,
      trackId: 'trk_1',
      trackLayoutHash: 'hash_v1',
      setupSignature: utilSig,
      abGhostId,
    });
    assert.equal(modeAb.activeGhost?.id, abGhostId);

    const modeOff = resolveTrackGhostsForMode({
      mode: 'off',
      ghostsById,
      entries: res.trackEntries,
      trackId: 'trk_1',
      trackLayoutHash: 'hash_v1',
      setupSignature: utilSig,
      abGhostId,
    });
    assert.equal(modeOff.activeGhost, null);
    assert.equal(modeOff.absoluteGhost?.id, sportGhostId);
  } finally {
    restore();
  }
});

test('ghostIndexedDb round-trips and compacts 20Hz samples cleanly in fallback mode', async () => {
  clearMemoryGhostFallbackForTests();
  const g = makeGhost('g_test_idb', 'trk_1', 'hash_v1', DEFAULT_VEHICLE_SETUP, 32.125);
  await putGhostInIndexedDb(g);
  const loaded = await getGhostFromIndexedDb('g_test_idb');
  assert.ok(loaded);
  assert.equal(loaded.id, 'g_test_idb');
  assert.equal(loaded.durationSec, 32.125);
  const all = await getAllGhostsFromIndexedDb();
  assert.ok(all['g_test_idb']);
});

test('OnlineLeaderboardRepository stays unconfigured with zero fake entries by default', async () => {
  const repo = new OnlineLeaderboardRepository();
  const status = repo.getStatus();
  assert.equal(status.configured, false);
  assert.equal(status.label, 'Pronto per connessione server');
  const rows = await repo.getTrackLeaderboard('trk_1', 'hash_v1');
  assert.deepEqual(rows, []);
});

test('Modifying any single technical parameter on a catalog preset marks it distinct and [Modificata]', () => {
  // Every untouched factory preset (DEFAULT_VEHICLE_SETUP, VEHICLE_PRESETS, GARAGE_CATALOG) must NOT be flagged [Modificata]
  assert.equal(isSetupModifiedFromPreset(DEFAULT_VEHICLE_SETUP), false);
  assert.equal(formatSetupGhostLabel(DEFAULT_VEHICLE_SETUP).includes('[Modificata]'), false);
  for (const vp of VEHICLE_PRESETS) {
    assert.equal(isSetupModifiedFromPreset(vp.setup), false, `Quick preset ${vp.id} wrongly flagged [Modificata]`);
  }
  for (const gp of GARAGE_CATALOG) {
    assert.equal(isSetupModifiedFromPreset(gp.setup), false, `Garage preset ${gp.id} wrongly flagged [Modificata]`);
  }

  const preset = GARAGE_CATALOG[0];
  const base = cloneVehicleSetupSafely(preset.setup);
  const baseSig = computeSetupSignature(base);
  assert.equal(isSetupModifiedFromPreset(base), false);
  assert.equal(formatSetupGhostLabel(base).includes('[Modificata]'), false);

  // Cosmetic-only edits keep exact signature & unmodified preset status
  const repainted = cloneVehicleSetupSafely(base);
  repainted.bodyShape.paintColor = '#0ea5e9';
  repainted.customName = 'Vernice Speciale';
  assert.equal(computeSetupSignature(repainted), baseSig);
  assert.equal(isSetupModifiedFromPreset(repainted), false);
  assert.equal(formatSetupGhostLabel(repainted).includes('[Modificata]'), false);

  const singleTweaks: Array<[string, (s: VehicleSetup) => void]> = [
    ['powerHp', (s) => { s.powerHp += 1; }],
    ['cylinders', (s) => { s.cylinders = s.cylinders === 4 ? 6 : 4; }],
    ['payloadKg', (s) => { s.payloadKg = (s.payloadKg ?? 0) + 25; }],
    ['chassisMassOffsetKg', (s) => { s.chassisMassOffsetKg = (s.chassisMassOffsetKg ?? 0) - 40; }],
    ['shiftMode', (s) => { s.shiftMode = s.shiftMode === 'sport' ? 'eco' : 'sport'; }],
    ['suspension.springStiffnessMult', (s) => { s.suspension.springStiffnessMult += 0.05; }],
    ['suspension.rideHeightM', (s) => { s.suspension.rideHeightM += 0.01; }],
    ['brakes.discDiameterMm', (s) => { s.brakes.discDiameterMm += 10; }],
    ['brakes.brakeBiasFront', (s) => { s.brakes.brakeBiasFront = Math.min(0.85, s.brakes.brakeBiasFront + 0.02); }],
    ['aeroShape.hoodHeightM', (s) => { s.bodyShape.hoodHeightM += 0.02; }],
    ['dimensions.wheelbaseM', (s) => { s.dimensions.wheelbaseM += 0.03; }],
    ['finalDriveMult', (s) => { s.finalDriveMult = (s.finalDriveMult ?? 1) + 0.04; }],
    ['turboLagMult', (s) => { s.turboLagMult = (s.turboLagMult ?? 1) + 0.1; }],
    ['redlineRpmOverride', (s) => { s.redlineRpmOverride = (s.redlineRpmOverride ?? 6500) + 250; }],
    ['topSpeedCapKmh', (s) => { s.topSpeedCapKmh = (s.topSpeedCapKmh ?? 220) + 15; }],
    ['aids.abs', (s) => { s.aids.abs = !s.aids.abs; }],
  ];

  for (const [label, apply] of singleTweaks) {
    const tweaked = cloneVehicleSetupSafely(base);
    apply(tweaked);
    assert.notEqual(
      computeSetupSignature(tweaked),
      baseSig,
      `Expected signature change for single tweak: ${label}`
    );
    assert.equal(
      isSetupModifiedFromPreset(tweaked),
      true,
      `Expected isSetupModifiedFromPreset=true for ${label}`
    );
    assert.ok(
      formatSetupGhostLabel(tweaked).includes('[Modificata]'),
      `Expected [Modificata] in ghost label for ${label}: ${formatSetupGhostLabel(tweaked)}`
    );
  }
});
