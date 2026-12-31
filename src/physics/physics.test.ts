import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  computeAirDensity,
  computeCombustionAirPowerFactor,
  getTireThermalState,
  resolveEffectiveSurfaceSpec,
  stepTireSurfaceTempC,
} from './environment';
import {
  SURFACE_CATALOG,
  SURFACE_ORDER,
  getTerrainSampleAt,
  DEFAULT_SURFACE_LEVELS,
  type SurfaceLevel,
} from './surfaces';
import { computeAquaplaningLoss, computeTireReferenceLoadN, solveTireForces } from './tireModel';
import {
  AERO_PROFILES,
  CREATE_FROM_SCRATCH_BASE,
  ENGINE_SPECS,
  GARAGE_CATALOG,
  GARAGE_CATEGORIES,
  VEHICLE_BODY_ORDER,
  VEHICLE_PRESETS,
  computeEngineTorqueNm,
  computeAutomaticShiftDecision,
  computeVehicleEngineeringEstimate,
  createSetupFromBodyType,
  getGearRatiosForSetup,
  getPresetBaselineForSetup,
  resolveEffectivePowertrain,
  resolveGearCount,
} from './vehicleConfig';
import { sanitizeSetup } from './customVehicleStorage';
import { computeSetupSignature } from '../race/setupSignature';
import { PARAMETER_HELP } from '../components/workshopParameterDocs';
import {
  buildTrackMinimapGeometry,
  computeMinimapProjection,
  getProvingGroundMinimapData,
  projectWorldPointToMinimap,
} from '../components/minimapModel';
import { runVehicleTrackBenchTest } from './physicsDiagnostics';
import { VehiclePhysicsEngine } from './vehiclePhysics';
import {
  BIOME_RIVER_CENTER_X,
  BLOCK_CATALOG,
  COASTAL_ISLAND_SHORE_M,
  autoCloseTrackLoop,
  computeSnappedPlacement,
  evalJoinedRampProfile,
  evalLocalCenterline,
  evalPlacedReliefAt,
  evalSmoothRampProfile,
  evaluateTrackBarrierHullCollision,
  evaluateTrackGuardrailContact,
  evaluateTrackObstacleCollisions,
  getBiomeRiverCenterXAtZ,
  getBlockBarrierSpec,
  getBlockHalfWidthAtU,
  getBlockPorts,
  getOpenTrackPorts,
  getTrackRoadWidth,
  getTrackSpawnPoint,
  getTrackTerrainSampleAt,
  getTrackWaterDepthAt,
  localPointToWorld,
  reconcileTrackPortConnections,
  type CustomTrack,
  type TrackBlock,
} from '../tracks/trackModel';
import {
  BUILTIN_TRACKS,
  PRESET_EXTREME_CLIMB,
  PRESET_HIGH_SPEED_OVAL,
  PRESET_MIXED_CIRCUIT,
} from '../tracks/trackPresets';
import { exportTrackToJson, parseTrackFromJson } from '../tracks/trackStorage';

test('surface dictionary contains all 6 surface types with 3 calibrated levels each', () => {
  assert.equal(SURFACE_ORDER.length, 6);
  for (const type of SURFACE_ORDER) {
    const info = SURFACE_CATALOG[type];
    assert.ok(info, `Missing surface ${type}`);
    for (const lvl of [1, 2, 3] as SurfaceLevel[]) {
      const spec = info.levels[lvl];
      assert.ok(spec.peakGripMu > 0);
      assert.ok(spec.rollingResistanceCoeff > 0);
    }
  }

  // Dry asphalt level 3 > level 2 > level 1 grip
  assert.ok(
    SURFACE_CATALOG.dry_asphalt.levels[3].peakGripMu >
      SURFACE_CATALOG.dry_asphalt.levels[2].peakGripMu
  );
  assert.ok(
    SURFACE_CATALOG.dry_asphalt.levels[2].peakGripMu >
      SURFACE_CATALOG.dry_asphalt.levels[1].peakGripMu
  );

  // Black ice level 3 has near-zero grip and very low rolling resistance
  assert.ok(SURFACE_CATALOG.snow_ice.levels[3].peakGripMu < 0.12);
  assert.ok(SURFACE_CATALOG.snow_ice.levels[3].rollingResistanceCoeff < 0.01);

  // Deep wet mud level 3 has the highest rolling resistance and stays matte
  assert.ok(SURFACE_CATALOG.dirt_mud.levels[3].rollingResistanceCoeff > 0.15);
  assert.ok(SURFACE_CATALOG.dirt_mud.levels[3].visual.roughness >= 0.82);
  assert.ok(SURFACE_CATALOG.dirt_mud.levels[3].visual.clearcoat <= 0.06);

  // Gravel levels step down in grip and up in rolling resistance
  assert.ok(
    SURFACE_CATALOG.gravel.levels[1].peakGripMu >
      SURFACE_CATALOG.gravel.levels[2].peakGripMu &&
      SURFACE_CATALOG.gravel.levels[2].peakGripMu >
        SURFACE_CATALOG.gravel.levels[3].peakGripMu
  );
  assert.ok(
    SURFACE_CATALOG.gravel.levels[1].rollingResistanceCoeff <
      SURFACE_CATALOG.gravel.levels[3].rollingResistanceCoeff
  );
});

test('aquaplaning on wet asphalt level 3 degrades tire grip significantly above 60 km/h', () => {
  const wet3 = SURFACE_CATALOG.wet_asphalt.levels[3];
  const lossAt45Kmh = computeAquaplaningLoss(45 / 3.6, wet3);
  const lossAt110Kmh = computeAquaplaningLoss(110 / 3.6, wet3);

  assert.equal(lossAt45Kmh, 0);
  assert.ok(lossAt110Kmh > 0.5, `Expected >50% aquaplaning loss at 110 km/h, got ${lossAt110Kmh}`);

  const tireSlow = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 45 / 3.6,
    lateralVelMs: 2.5,
    wheelLinearSpeedMs: 45 / 3.6,
    surface: wet3,
    handbrakeFactor: 0,
  });

  const tireFast = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 110 / 3.6,
    lateralVelMs: 2.5,
    wheelLinearSpeedMs: 110 / 3.6,
    surface: wet3,
    handbrakeFactor: 0,
  });

  assert.ok(tireFast.effectiveMu < tireSlow.effectiveMu * 0.55);
  assert.equal(tireFast.gripState, 'slip');
});

test('vehicle settles cleanly on flat ground and transfers vertical load forward during braking', () => {
  const engine = new VehiclePhysicsEngine();
  engine.reset(0, 40, 0);

  const staticSnap = engine.getTelemetrySnapshot();
  const totalStaticKg =
    staticSnap.wheels.FL.verticalLoadKg +
    staticSnap.wheels.FR.verticalLoadKg +
    staticSnap.wheels.RL.verticalLoadKg +
    staticSnap.wheels.RR.verticalLoadKg;

  const expectedMass = engine.getVehicleSetup().massKg;
  assert.ok(
    Math.abs(totalStaticKg - expectedMass) < 40,
    `Total static wheel load should be ~${expectedMass} kg, got ${totalStaticKg}`
  );
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    assert.equal(staticSnap.wheels[id].gripState, 'grip', `Parked wheel ${id} should report GRIP`);
  }

  // Accelerate for 3.0 seconds (realistic 95 CV / 1190 kg Utilitaria reaches >30 km/h)
  for (let i = 0; i < 360; i++) {
    engine.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const accelSnap = engine.getTelemetrySnapshot();
  assert.ok(accelSnap.speedKmh > 30, `Vehicle should accelerate past 30 km/h in 3s, got ${accelSnap.speedKmh}`);
  assert.ok(accelSnap.gLongitudinal > 0.25, 'Acceleration should produce positive longitudinal G');

  // Hard braking for 0.35 seconds -> weight transfers forward (FL+FR > RL+RR)
  for (let i = 0; i < 42; i++) {
    engine.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
  }
  const brakeSnap = engine.getTelemetrySnapshot();
  const frontLoadKg = brakeSnap.wheels.FL.verticalLoadKg + brakeSnap.wheels.FR.verticalLoadKg;
  const rearLoadKg = brakeSnap.wheels.RL.verticalLoadKg + brakeSnap.wheels.RR.verticalLoadKg;

  assert.ok(
    frontLoadKg > rearLoadKg + 220,
    `Braking should transfer load to front wheels: front=${frontLoadKg}kg rear=${rearLoadKg}kg`
  );
  assert.ok(brakeSnap.gLongitudinal < -0.4, 'Braking should produce negative longitudinal G');
});

test('cornering transfers vertical load to outer wheels', () => {
  const engine = new VehiclePhysicsEngine();
  engine.reset(0, 60, 0);

  // Accelerate up to speed
  for (let i = 0; i < 240; i++) {
    engine.step(1 / 120, { throttle: 0.9, brake: 0, steer: 0, handbrake: false });
  }

  // Steer hard left (steer = -1 -> car turns left -> load shifts to right outer wheels FR + RR)
  for (let i = 0; i < 72; i++) {
    engine.step(1 / 120, { throttle: 0.35, brake: 0, steer: -1, handbrake: false });
  }

  const snap = engine.getTelemetrySnapshot();
  const rightLoad = snap.wheels.FR.verticalLoadKg + snap.wheels.RR.verticalLoadKg;
  const leftLoad = snap.wheels.FL.verticalLoadKg + snap.wheels.RL.verticalLoadKg;

  assert.ok(
    rightLoad > leftLoad + 140,
    `Left turn should load outer right wheels: right=${rightLoad}kg left=${leftLoad}kg`
  );
});

test('deep wet mud rolling resistance brakes coasting vehicle much faster than black ice', () => {
  // Run coasting test on global Mud Lv3 vs Black Ice Lv3
  const runCoastTest = (surfaceType: 'dirt_mud' | 'snow_ice', startVelMs: number) => {
    const eng = new VehiclePhysicsEngine();
    eng.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, dirt_mud: 3, snow_ice: 3 },
      globalOverride: surfaceType,
    });
    eng.reset(0, 80, 0);
    eng.vel.z = -startVelMs;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      // spin wheels at ground speed
      void id;
    }
    for (let i = 0; i < 240; i++) {
      eng.step(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    }
    return eng.getTelemetrySnapshot().speedKmh;
  };

  const mudEndSpeed = runCoastTest('dirt_mud', 18);
  const iceEndSpeed = runCoastTest('snow_ice', 18);

  assert.ok(
    mudEndSpeed < iceEndSpeed - 8,
    `Mud Lv.3 (${mudEndSpeed.toFixed(1)} km/h) should brake coasting car much faster than Black Ice (${iceEndSpeed.toFixed(1)} km/h)`
  );
});

test('driving over suspension ramp elevates wheels smoothly without NaN', () => {
  const engine = new VehiclePhysicsEngine();
  engine.reset(0, 6, 0);

  let sawRamp = false;
  for (let i = 0; i < 480; i++) {
    engine.step(1 / 120, { throttle: 0.65, brake: 0, steer: 0, handbrake: false });
    const snap = engine.getTelemetrySnapshot();
    assert.ok(Number.isFinite(snap.posY), 'posY must stay finite over ramps');
    assert.ok(Number.isFinite(snap.speedKmh), 'speedKmh must stay finite over ramps');
    if (snap.wheels.FL.onRamp || snap.wheels.RL.onRamp) {
      sawRamp = true;
    }
  }

  assert.ok(sawRamp, 'Vehicle driving north from z=6 should traverse ramp at z=-12');
  const sampleRamp = getTerrainSampleAt(0, -12, {
    levels: DEFAULT_SURFACE_LEVELS,
    globalOverride: null,
  });
  assert.ok(sampleRamp.height > 0.3, 'Ramp peak height should be > 0.3m');
});

test('tire model enforces < 1 km/h deadzone on slip ratio and slip angle', () => {
  const dry2 = SURFACE_CATALOG.dry_asphalt.levels[2];
  const lowSpeedTire = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 0.22, // ~0.79 km/h (< 1 km/h)
    lateralVelMs: 0.12,
    wheelLinearSpeedMs: 0.10,
    surface: dry2,
    handbrakeFactor: 0,
  });

  assert.equal(lowSpeedTire.slipRatio, 0);
  assert.equal(lowSpeedTire.slipAngleRad, 0);
  assert.equal(lowSpeedTire.utilization, 0);
  assert.equal(lowSpeedTire.gripState, 'grip');
});

test('parked suspension and wheel vertical positions stay rock-solid without jitter', () => {
  const engine = new VehiclePhysicsEngine();
  engine.reset(0, 42, 0);
  const initialSnap = engine.getDisplayTelemetrySnapshot();

  let maxDeltaY = 0;
  for (let i = 0; i < 120; i++) {
    engine.step(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    const snap = engine.getDisplayTelemetrySnapshot();
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      const dy = Math.abs(snap.wheels[id].worldY - initialSnap.wheels[id].worldY);
      if (dy > maxDeltaY) maxDeltaY = dy;
      assert.equal(snap.wheels[id].gripState, 'grip');
    }
    assert.equal(snap.speedKmh, 0);
    assert.equal(snap.gLongitudinal, 0);
    assert.equal(snap.gLateral, 0);
  }

  assert.ok(
    maxDeltaY < 0.0005,
    `Parked wheels should not oscillate vertically, maxDeltaY=${maxDeltaY}`
  );
});

test('engine position (front vs rear) shifts static wheel load distribution physically', () => {
  const engine = new VehiclePhysicsEngine();
  const base = engine.getVehicleSetup();

  engine.setVehicleSetup({ ...base, enginePosition: 'front', massKg: 1400 });
  engine.reset(0, 42, 0);
  const frontSnap = engine.getTelemetrySnapshot();
  const frontBiasKg =
    frontSnap.wheels.FL.verticalLoadKg +
    frontSnap.wheels.FR.verticalLoadKg -
    (frontSnap.wheels.RL.verticalLoadKg + frontSnap.wheels.RR.verticalLoadKg);

  engine.setVehicleSetup({ ...base, enginePosition: 'rear', massKg: 1400 });
  engine.reset(0, 42, 0);
  const rearSnap = engine.getTelemetrySnapshot();
  const rearBiasKg =
    rearSnap.wheels.FL.verticalLoadKg +
    rearSnap.wheels.FR.verticalLoadKg -
    (rearSnap.wheels.RL.verticalLoadKg + rearSnap.wheels.RR.verticalLoadKg);

  assert.ok(frontBiasKg > 150, `Front-engine setup should load front axle heavier, delta=${frontBiasKg}`);
  assert.ok(rearBiasKg < -150, `Rear-engine setup should load rear axle heavier, delta=${rearBiasKg}`);
});

test('high aero downforce adds real vertical kg onto wheels at high speed', () => {
  const runAtSpeed = (aeroLevel: 'none' | 'high') => {
    const engine = new VehiclePhysicsEngine();
    const base = engine.getVehicleSetup();
    engine.setVehicleSetup({
      ...base,
      aeroLevel,
      massKg: 1400,
      powerHp: 500,
      drivetrain: 'AWD',
      suspensionSetup: 'sport',
    });
    engine.reset(0, 185, 0);
    let wheelKgSum = 0;
    let avgCount = 0;
    // Accelerate smoothly for 5.6 seconds on flat dry asphalt (before z=-12 ramp)
    for (let i = 0; i < 336; i++) {
      engine.step(1 / 60, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
      if (i >= 306) {
        const snap = engine.getTelemetrySnapshot();
        wheelKgSum +=
          snap.wheels.FL.verticalLoadKg +
          snap.wheels.FR.verticalLoadKg +
          snap.wheels.RL.verticalLoadKg +
          snap.wheels.RR.verticalLoadKg;
        avgCount++;
      }
    }
    const s = engine.getTelemetrySnapshot();
    const totalWheelKg = Math.round(wheelKgSum / avgCount);
    return { totalWheelKg, downforceKg: s.aeroDownforceKg, speedKmh: s.speedKmh };
  };

  const noAero = runAtSpeed('none');
  const highAero = runAtSpeed('high');
  assert.ok(
    highAero.downforceKg > noAero.downforceKg + 100,
    `High aero should generate >100 kg extra downforce at high speed: none=${noAero.downforceKg}kg (${noAero.speedKmh.toFixed(0)}km/h) high=${highAero.downforceKg}kg (${highAero.speedKmh.toFixed(0)}km/h)`
  );
  assert.ok(
    highAero.totalWheelKg > noAero.totalWheelKg + 100,
    `High aero should increase real wheel kg by >100 kg: none=${noAero.totalWheelKg}kg high=${highAero.totalWheelKg}kg`
  );
});

test('winter tires outperform slicks on snow/ice and narrow tires delay aquaplaning', () => {
  const snow = SURFACE_CATALOG.snow_ice.levels[2];
  const slickSnow = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 12,
    lateralVelMs: 1.5,
    wheelLinearSpeedMs: 12,
    surface: snow,
    handbrakeFactor: 0,
    tireCompound: 'slick',
    tireWidth: 'medium',
  });
  const winterSnow = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 12,
    lateralVelMs: 1.5,
    wheelLinearSpeedMs: 12,
    surface: snow,
    handbrakeFactor: 0,
    tireCompound: 'winter',
    tireWidth: 'medium',
  });
  assert.ok(winterSnow.effectiveMu > slickSnow.effectiveMu * 4);

  const wet3 = SURFACE_CATALOG.wet_asphalt.levels[3];
  const narrowAqua = computeAquaplaningLoss(78 / 3.6, wet3, 'street', 'narrow');
  const wideAqua = computeAquaplaningLoss(78 / 3.6, wet3, 'street', 'wide');
  assert.ok(wideAqua > narrowAqua + 0.25, `Wide tire should aquaplane worse than narrow: wide=${wideAqua}, narrow=${narrowAqua}`);
});

test('electric powertrain uses single-speed drive D and regenerative braking on coast', () => {
  const engine = new VehiclePhysicsEngine();
  const base = engine.getVehicleSetup();
  engine.setVehicleSetup({
    ...base,
    engineType: 'electric',
    powerHp: 480,
    drivetrain: 'AWD',
    tireCompound: 'street',
    massKg: 1860,
  });
  engine.reset(0, 60, 0);

  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const accelSnap = engine.getTelemetrySnapshot();
  assert.equal(accelSnap.gearLabel, 'D');
  assert.ok(accelSnap.speedKmh > 85, `480 CV Electric should launch strongly, got ${accelSnap.speedKmh}`);

  // Lift off throttle -> regenerative braking should produce negative electricPowerPct
  for (let i = 0; i < 30; i++) {
    engine.step(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  }
  const regenSnap = engine.getTelemetrySnapshot();
  assert.ok(regenSnap.electricPowerPct < -5, `Coasting electric car should regenerate, got ${regenSnap.electricPowerPct}`);
});

test('tire thermal windows classify cold/optimal/warm/overheated and affect slick & winter grip', () => {
  assert.equal(getTireThermalState('slick', 15), 'cold');
  assert.equal(getTireThermalState('slick', 82), 'optimal');
  assert.equal(getTireThermalState('slick', 105), 'warm');
  assert.equal(getTireThermalState('slick', 118), 'overheated');

  assert.equal(getTireThermalState('winter', 2), 'optimal');
  assert.equal(getTireThermalState('winter', 26), 'warm');
  assert.equal(getTireThermalState('winter', 35), 'overheated');

  const dry2 = SURFACE_CATALOG.dry_asphalt.levels[2];
  const coldSlick = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 18,
    lateralVelMs: 1.5,
    wheelLinearSpeedMs: 18,
    surface: dry2,
    handbrakeFactor: 0,
    tireCompound: 'slick',
    tireWidth: 'medium',
    tireTempC: 5,
  });
  const hotSlick = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 18,
    lateralVelMs: 1.5,
    wheelLinearSpeedMs: 18,
    surface: dry2,
    handbrakeFactor: 0,
    tireCompound: 'slick',
    tireWidth: 'medium',
    tireTempC: 80,
  });
  const overheatedSlick = solveTireForces({
    normalLoadN: 3400,
    longitudinalVelMs: 18,
    lateralVelMs: 1.5,
    wheelLinearSpeedMs: 18,
    surface: dry2,
    handbrakeFactor: 0,
    tireCompound: 'slick',
    tireWidth: 'medium',
    tireTempC: 122,
  });

  assert.ok(hotSlick.effectiveMu > coldSlick.effectiveMu * 1.25, 'Warm slicks must grip significantly better than cold slicks');
  assert.ok(hotSlick.effectiveMu > overheatedSlick.effectiveMu * 1.15, 'Overheated slicks must lose grip vs optimal window');
});

test('freezing temperature turns wet surfaces into black ice and storm wets dry asphalt & dirt', () => {
  const wet2 = SURFACE_CATALOG.wet_asphalt.levels[2];
  const blackIceRes = resolveEffectiveSurfaceSpec(
    wet2,
    { ...DEFAULT_ENVIRONMENT_CONFIG, temperatureC: -5, weather: 'light_rain' },
    0.5
  );
  assert.equal(blackIceRes.isBlackIce, true);
  assert.ok(blackIceRes.surface.peakGripMu < 0.14, `Expected black ice mu < 0.14, got ${blackIceRes.surface.peakGripMu}`);

  const dry2 = SURFACE_CATALOG.dry_asphalt.levels[2];
  const stormDry = resolveEffectiveSurfaceSpec(
    dry2,
    { ...DEFAULT_ENVIRONMENT_CONFIG, temperatureC: 15, weather: 'storm' },
    0.9
  );
  assert.equal(stormDry.isBlackIce, false);
  assert.ok(stormDry.surface.peakGripMu < 0.65, 'Heavy rain must wet dry asphalt and reduce grip');
  assert.ok(stormDry.surface.aquaplaningSeverity > 0.4, 'Heavy rain on dry asphalt must introduce aquaplaning');

  const dirt1 = SURFACE_CATALOG.dirt_mud.levels[1];
  const stormDirt = resolveEffectiveSurfaceSpec(
    dirt1,
    { ...DEFAULT_ENVIRONMENT_CONFIG, temperatureC: 15, weather: 'storm' },
    0.9
  );
  assert.ok(stormDirt.surface.rollingResistanceCoeff > dirt1.rollingResistanceCoeff * 2.2, 'Storm must turn dry dirt into high-drag mud');
});

test('air density increases at -15C and decreases at +45C affecting combustion power', () => {
  const coldRho = computeAirDensity(-15);
  const hotRho = computeAirDensity(45);
  assert.ok(coldRho > 1.32 && hotRho < 1.15);
  assert.ok(
    computeCombustionAirPowerFactor(-15, false) > computeCombustionAirPowerFactor(45, false) + 0.08
  );
  assert.equal(computeCombustionAirPowerFactor(-15, true), 1.0);
});

test('spirited driving warms tires and lateral crosswind pushes moving vehicle sideways', () => {
  const engine = new VehiclePhysicsEngine();
  const base = engine.getVehicleSetup();
  engine.setVehicleSetup({
    ...base,
    tireCompound: 'street',
    drivetrain: 'RWD',
    powerHp: 420,
    suspensionSetup: 'comfort',
  });
  engine.setEnvironmentConfig({
    temperatureC: 15,
    weather: 'sunny',
    windSpeedKmh: 75,
    windDirectionDeg: 270, // Wind from West (-X) pushing car East (+X)
    lightingMode: 'standard',
    manualTimeMinutes: 720,
  });
  engine.reset(0, 140, 0);

  for (let i = 0; i < 210; i++) {
    engine.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const snap = engine.getTelemetrySnapshot();
  assert.ok(snap.crosswindForceN > 150, `Expected strong positive +X crosswind force, got ${snap.crosswindForceN}`);
  assert.ok(snap.posX > 0.25, `Crosswind from West should drift car East (+X), got posX=${snap.posX}`);
  assert.ok(snap.wheels.RL.tireTempC > 16, `Driven rear tires should heat above 15C ambient, got ${snap.wheels.RL.tireTempC}C`);
});

test('Phase 4 preset tracks have continuous closed-loop port connections, multi-level climbs, and valid spawns', () => {
  for (const preset of BUILTIN_TRACKS) {
    const open = getOpenTrackPorts(preset.blocks);
    assert.equal(
      open.openExits.length,
      0,
      `${preset.name} should have 0 open exits, got ${open.openExits.length}`
    );
    assert.equal(
      open.openEntries.length,
      0,
      `${preset.name} should have 0 open entries, got ${open.openEntries.length}`
    );
    const sp = getTrackSpawnPoint(preset);
    assert.equal(sp.y, 0);
  }

  // Check Gran Premio Viadotto & Banking: chained +4m +4m climbs to +8m bridge
  const br1 = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_br1')!;
  assert.ok(Math.abs(br1.entryY - 8.0) < 0.05, `Bridge gp_br1 must sit at +8m, got ${br1.entryY}`);
  const brMid = localPointToWorld(br1, 0, 0, -10);
  const brSamp = getTrackTerrainSampleAt(PRESET_MIXED_CIRCUIT, brMid.wx, brMid.wz, 8.5, 0);
  assert.ok(Math.abs(brSamp.height - 8.0) < 0.05, `Bridge surface must sample at +8m, got ${brSamp.height}`);

  // Check Scalata Alpina +10m & Tornanti: +6m +4m chained climb -> +10m snow plateau
  const alTop = PRESET_EXTREME_CLIMB.blocks.find((b) => b.id === 'al_top1')!;
  assert.ok(Math.abs(alTop.entryY - 10.0) < 0.05, `Alpine summit al_top1 must sit at +10m, got ${alTop.entryY}`);
  const alMid = localPointToWorld(alTop, 0, 0, -10);
  const alSamp = getTrackTerrainSampleAt(PRESET_EXTREME_CLIMB, alMid.wx, alMid.wz, 10.5, 0);
  assert.equal(alSamp.surface.type, 'snow_ice');
  assert.ok(Math.abs(alSamp.height - 10.0) < 0.05);

  // Bump stays strictly >= 0 above ground
  const bumpBlk = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_bump')!;
  const bumpPt = localPointToWorld(bumpBlk, 0, 0, -5);
  const bumpSamp = getTrackTerrainSampleAt(PRESET_MIXED_CIRCUIT, bumpPt.wx, bumpPt.wz, 1.5, 0);
  assert.ok(bumpSamp.height >= 0);
});

test('custom track physics reads per-block surface, falls back to grass off-track, and turns wet tracks into black ice < 0C', () => {
  const engine = new VehiclePhysicsEngine();
  engine.setTrack(PRESET_MIXED_CIRCUIT);
  engine.resetToTrackStart();

  const startSnap = engine.getTelemetrySnapshot();
  assert.equal(startSnap.wheels.FL.surfaceType, 'dry_asphalt');
  assert.equal(startSnap.wheels.FL.surfaceLevel, 2);

  // Far off-road meadow at (-180, -180)
  const offRoadSample = getTrackTerrainSampleAt(PRESET_MIXED_CIRCUIT, -180, -180, 0.5, 0);
  assert.equal(offRoadSample.surface.type, 'grass');
  assert.ok(Math.abs(offRoadSample.height) < 0.05);

  // Move onto wet_asphalt block (gp_mega_wet) in sub-zero rain -> Black Ice!
  const wetBlk = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_mega_wet')!;
  const wetMidLocal = evalLocalCenterline(wetBlk, 0.5);
  const wetMidWorld = localPointToWorld(wetBlk, wetMidLocal.x, wetMidLocal.y, wetMidLocal.z);
  engine.setEnvironmentConfig({
    temperatureC: -4,
    weather: 'light_rain',
    windSpeedKmh: 0,
    windDirectionDeg: 0,
    lightingMode: 'standard',
    manualTimeMinutes: 720,
  });
  engine.reset(
    wetMidWorld.wx,
    wetMidWorld.wz,
    wetBlk.entryYawRad + wetMidLocal.yawDeltaRad,
    wetMidWorld.wy
  );
  for (let i = 0; i < 15; i++) {
    engine.step(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  }
  const wetFrozenSnap = engine.getTelemetrySnapshot();
  assert.equal(
    wetFrozenSnap.wheels.FL.isBlackIce,
    true,
    'Wet custom block below 0C must freeze into Black Ice'
  );
});

test('guardrail barrier generates inward restoring force on blocks with hasCurbs = true', () => {
  // Straight block gp_s1 has roadWidthM = 13 -> halfWidth = 6.5m, guardrail starts at +7.05m
  const s1 = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_s1')!;
  const inLane = localPointToWorld(s1, 4.0, 0, -20);
  const onRail = localPointToWorld(s1, 7.25, 0, -20);
  const noContact = evaluateTrackGuardrailContact(
    PRESET_MIXED_CIRCUIT,
    inLane.wx,
    0.4,
    inLane.wz,
    0,
    0
  );
  assert.equal(noContact, null);

  const rightBarrier = evaluateTrackGuardrailContact(
    PRESET_MIXED_CIRCUIT,
    onRail.wx,
    0.4,
    onRail.wz,
    5,
    0
  );
  assert.ok(rightBarrier !== null, 'Touching guardrail outside 6.5m road edge should generate barrier contact');
  assert.ok(rightBarrier.fx < -1000, `Right guardrail should push vehicle inward (-X), got fx=${rightBarrier.fx}`);
});

test('track JSON export/import round-trip preserves v2 track blocks and rejects malformed files', () => {
  const json = exportTrackToJson(PRESET_EXTREME_CLIMB);
  const parsed = parseTrackFromJson(json);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.track);
  assert.equal(parsed.track.name, PRESET_EXTREME_CLIMB.name);
  assert.equal(parsed.track.blocks.length, PRESET_EXTREME_CLIMB.blocks.length);

  const badJson = parseTrackFromJson('{not valid json');
  assert.equal(badJson.ok, false);

  const emptyTrack = parseTrackFromJson(JSON.stringify({ name: 'Vuota', blocks: [] }));
  assert.equal(emptyTrack.ok, false);
});

test('Phase 5: all 5 body typologies and flat-nose geometry produce coherent engineering metrics', () => {
  assert.deepEqual(VEHICLE_BODY_ORDER, ['sportiva', 'utilitaria', 'suv', 'furgone', 'camion']);

  const sportEst = computeVehicleEngineeringEstimate(createSetupFromBodyType('sportiva'));
  const vanEst = computeVehicleEngineeringEstimate(createSetupFromBodyType('furgone'));
  const truckEst = computeVehicleEngineeringEstimate(createSetupFromBodyType('camion'));

  assert.ok(
    vanEst.effectiveCoGHeightM > sportEst.effectiveCoGHeightM + 0.25,
    `Van CoG (${vanEst.effectiveCoGHeightM.toFixed(2)}m) must sit well above Sports CoG (${sportEst.effectiveCoGHeightM.toFixed(2)}m)`
  );
  assert.ok(
    truckEst.sideAreaM2 > sportEst.sideAreaM2 * 2.0,
    `Truck lateral wind sail area (${truckEst.sideAreaM2.toFixed(1)}m²) must far exceed Sports (${sportEst.sideAreaM2.toFixed(1)}m²)`
  );
  assert.ok(vanEst.dragAreaCdA > sportEst.dragAreaCdA * 1.45);

  const flatNoseBus = createSetupFromBodyType('furgone');
  flatNoseBus.bodyShape.hoodLengthM = 0;
  flatNoseBus.bodyShape.hoodHeightM = 0;
  const busEst = computeVehicleEngineeringEstimate(flatNoseBus);
  assert.ok(Number.isFinite(busEst.frontWeightRatio));
  assert.ok(busEst.frontWeightRatio >= 0.45 && busEst.frontWeightRatio <= 0.68);
});

test('Phase 5: tall narrow van rolls significantly more than wide low sports car, and track/ARB reduce roll', () => {
  const measurePeakRoll = (setup: ReturnType<typeof createSetupFromBodyType>) => {
    const engine = new VehiclePhysicsEngine();
    engine.setVehicleSetup(setup);
    engine.reset(0, 60, 0);
    // Accelerate to ~60 km/h (heavy vans need slightly longer than light sports cars)
    for (let i = 0; i < 420; i++) {
      engine.step(1 / 120, { throttle: 0.9, brake: 0, steer: 0, handbrake: false });
      if (engine.getTelemetrySnapshot().speedKmh >= 60) break;
    }
    let maxAbsRoll = 0;
    for (let i = 0; i < 160; i++) {
      engine.step(1 / 120, { throttle: 0.3, brake: 0, steer: 0.9, handbrake: false });
      maxAbsRoll = Math.max(maxAbsRoll, Math.abs(engine.getTelemetrySnapshot().rollRad));
    }
    return maxAbsRoll;
  };

  const sportSetup = createSetupFromBodyType('sportiva');
  const vanSetup = createSetupFromBodyType('furgone');
  const vanStiffWide = createSetupFromBodyType('furgone', {
    dimensions: {
      ...vanSetup.dimensions,
      trackWidthM: 2.05,
    },
    suspension: {
      ...vanSetup.suspension,
      antiRollBarMult: 2.0,
    },
  });

  const sportRoll = measurePeakRoll(sportSetup);
  const vanRoll = measurePeakRoll(vanSetup);
  const vanStiffWideRoll = measurePeakRoll(vanStiffWide);

  assert.ok(
    vanRoll > sportRoll * 1.7,
    `Tall van roll (${vanRoll.toFixed(3)} rad) should clearly exceed low sports car (${sportRoll.toFixed(3)} rad)`
  );
  assert.ok(
    vanStiffWideRoll < vanRoll * 0.72,
    `Wider track + stiffer ARB (${vanStiffWideRoll.toFixed(3)} rad) should reduce van roll (${vanRoll.toFixed(3)} rad)`
  );
});

test('Phase 5: wheel diameter physically alters effective gearing and ride height sliders move chassis Y', () => {
  const smallWheelSetup = createSetupFromBodyType('utilitaria', {
    powerHp: 180,
    shiftMode: 'sport',
    dimensions: {
      ...createSetupFromBodyType('utilitaria').dimensions,
      wheelDiameterM: 0.56,
    },
  });
  const bigWheelSetup = createSetupFromBodyType('utilitaria', {
    powerHp: 180,
    shiftMode: 'sport',
    dimensions: {
      ...createSetupFromBodyType('utilitaria').dimensions,
      wheelDiameterM: 0.92,
    },
  });

  const engSmall = new VehiclePhysicsEngine();
  engSmall.setVehicleSetup(smallWheelSetup);
  engSmall.reset(0, 60, 0);
  engSmall.vel.z = -6;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (engSmall as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega =
      6 / 0.28;
  }

  const engBig = new VehiclePhysicsEngine();
  engBig.setVehicleSetup(bigWheelSetup);
  engBig.reset(0, 60, 0);
  engBig.vel.z = -6;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (engBig as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega =
      6 / 0.46;
  }

  for (let i = 0; i < 60; i++) {
    engSmall.step(1 / 120, { throttle: 0.15, brake: 0, steer: 0, handbrake: false });
    engBig.step(1 / 120, { throttle: 0.15, brake: 0, steer: 0, handbrake: false });
  }
  const smallSnap = engSmall.getTelemetrySnapshot();
  const bigSnap = engBig.getTelemetrySnapshot();
  assert.equal(smallSnap.gear, 1);
  assert.equal(bigSnap.gear, 1);
  assert.ok(
    bigSnap.rpm < smallSnap.rpm - 700,
    `Larger wheels must give taller effective gearing (lower RPM at same speed): big=${bigSnap.rpm} small=${smallSnap.rpm}`
  );

  // 4-slider suspension ride height check
  const lowRide = createSetupFromBodyType('suv');
  lowRide.suspension.rideHeightM = 0.36;
  const highRide = createSetupFromBodyType('suv');
  highRide.suspension.rideHeightM = 0.66;

  const engLow = new VehiclePhysicsEngine();
  engLow.setVehicleSetup(lowRide);
  engLow.reset(0, 42, 0);

  const engHigh = new VehiclePhysicsEngine();
  engHigh.setVehicleSetup(highRide);
  engHigh.reset(0, 42, 0);

  assert.ok(
    engHigh.getTelemetrySnapshot().posY > engLow.getTelemetrySnapshot().posY + 0.18,
    `Higher suspension rideHeightM must lift vehicle posY: high=${engHigh.getTelemetrySnapshot().posY.toFixed(3)} low=${engLow.getTelemetrySnapshot().posY.toFixed(3)}`
  );
});

test('Phase 5: ABS prevents wheel lockup during emergency wet braking while preserving steering response', () => {
  const runEmergencyBrakeTurn = (absEnabled: boolean) => {
    const engine = new VehiclePhysicsEngine();
    engine.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, wet_asphalt: 2 },
      globalOverride: 'wet_asphalt',
    });
    const setup = createSetupFromBodyType('utilitaria', {
      aids: { abs: absEnabled, tcs: true, esp: false },
    });
    engine.setVehicleSetup(setup);
    engine.reset(0, 120, 0);
    engine.vel.z = -24; // ~86 km/h
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (engine as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 24 / r;
    }

    let sawAbsActive = false;
    let minFrontOmega = Infinity;
    let absYawChange = 0;
    const startYaw = engine.getTelemetrySnapshot().yawRad;

    for (let i = 0; i < 140; i++) {
      engine.step(1 / 120, { throttle: 0, brake: 1, steer: 0.85, handbrake: false });
      const snap = engine.getTelemetrySnapshot();
      if (snap.absActive) sawAbsActive = true;
      if (snap.speedKmh > 25) {
        minFrontOmega = Math.min(minFrontOmega, snap.wheels.FL.omegaRadS, snap.wheels.FR.omegaRadS);
      }
      absYawChange = Math.abs(snap.yawRad - startYaw);
    }
    return { sawAbsActive, minFrontOmega, absYawChange };
  };

  const withAbs = runEmergencyBrakeTurn(true);
  const noAbs = runEmergencyBrakeTurn(false);

  assert.equal(withAbs.sawAbsActive, true, 'ABS indicator must activate during hard wet braking');
  assert.equal(noAbs.sawAbsActive, false, 'Disabled ABS must never report active');
  assert.ok(
    withAbs.minFrontOmega > noAbs.minFrontOmega + 15,
    `ABS must prevent full front wheel lockup: withAbs=${withAbs.minFrontOmega.toFixed(1)} noAbs=${noAbs.minFrontOmega.toFixed(1)} rad/s`
  );
  assert.ok(
    withAbs.absYawChange > noAbs.absYawChange + 0.04,
    `ABS must retain steering authority under emergency braking: withAbs=${withAbs.absYawChange.toFixed(3)} rad vs noAbs=${noAbs.absYawChange.toFixed(3)} rad`
  );
});

test('Phase 5: TCS limits excessive driven wheelspin on ice launch and lights up tcsActive', () => {
  const runIceLaunch = (tcsEnabled: boolean) => {
    const engine = new VehiclePhysicsEngine();
    engine.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, snow_ice: 3 },
      globalOverride: 'snow_ice',
    });
    const setup = createSetupFromBodyType('sportiva', {
      powerHp: 450,
      drivetrain: 'RWD',
      tireCompound: 'street',
      aids: { abs: true, tcs: tcsEnabled, esp: false },
    });
    engine.setVehicleSetup(setup);
    engine.reset(0, 60, 0);

    let sawTcsActive = false;
    let peakRearWheelLinear = 0;
    const wheelR = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    for (let i = 0; i < 180; i++) {
      engine.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      const snap = engine.getTelemetrySnapshot();
      if (snap.tcsActive) sawTcsActive = true;
      peakRearWheelLinear = Math.max(peakRearWheelLinear, snap.wheels.RL.omegaRadS * wheelR);
    }
    return { sawTcsActive, peakRearWheelLinear };
  };

  const withTcs = runIceLaunch(true);
  const noTcs = runIceLaunch(false);

  assert.equal(withTcs.sawTcsActive, true, 'TCS must activate during full-throttle ice launch');
  assert.equal(noTcs.sawTcsActive, false, 'Disabled TCS must not report active');
  assert.ok(
    withTcs.peakRearWheelLinear < noTcs.peakRearWheelLinear * 0.65,
    `TCS must suppress runaway wheelspin on ice: withTcs=${withTcs.peakRearWheelLinear.toFixed(1)}m/s vs noTcs=${noTcs.peakRearWheelLinear.toFixed(1)}m/s`
  );
});

test('Phase 5: ESP detects severe oversteer and stabilizes yaw rate vs ESP OFF', () => {
  const runSlideRecovery = (espEnabled: boolean) => {
    const engine = new VehiclePhysicsEngine();
    engine.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, wet_asphalt: 2 },
      globalOverride: 'wet_asphalt',
    });
    const setup = createSetupFromBodyType('sportiva', {
      powerHp: 440,
      drivetrain: 'RWD',
      tireCompound: 'street',
      aids: { abs: true, tcs: false, esp: espEnabled },
    });
    engine.setVehicleSetup(setup);
    engine.reset(0, 100, 0);
    engine.vel.z = -24; // ~86 km/h
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (engine as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 24 / r;
    }

    // Provoke an oversteer kick with handbrake + steering, then release steering to straight ahead
    let sawEspActive = false;
    for (let i = 0; i < 48; i++) {
      engine.step(1 / 120, { throttle: 0.5, brake: 0, steer: 0.9, handbrake: true });
    }
    const yawAtRelease = engine.getTelemetrySnapshot().yawRad;
    let extraSpinAfterRelease = 0;
    for (let i = 0; i < 120; i++) {
      engine.step(1 / 120, { throttle: 0.8, brake: 0, steer: 0, handbrake: false });
      const snap = engine.getTelemetrySnapshot();
      if (snap.espActive) sawEspActive = true;
      extraSpinAfterRelease = Math.max(
        extraSpinAfterRelease,
        Math.abs(snap.yawRad - yawAtRelease)
      );
    }
    const endYawRate = Math.abs(engine.angVel.y);
    return { sawEspActive, extraSpinAfterRelease, endYawRate };
  };

  const withEsp = runSlideRecovery(true);
  const noEsp = runSlideRecovery(false);

  assert.equal(withEsp.sawEspActive, true, 'ESP indicator must activate during provoked wet slide');
  assert.equal(noEsp.sawEspActive, false, 'Disabled ESP must not report active');
  assert.ok(
    withEsp.extraSpinAfterRelease < noEsp.extraSpinAfterRelease - 0.08,
    `ESP must curb post-release oversteer spin: withEsp=${withEsp.extraSpinAfterRelease.toFixed(3)} rad vs noEsp=${noEsp.extraSpinAfterRelease.toFixed(3)} rad`
  );
  assert.ok(
    withEsp.endYawRate <= noEsp.endYawRate,
    `ESP must settle residual yaw rate: withEsp=${withEsp.endYawRate.toFixed(3)} vs noEsp=${noEsp.endYawRate.toFixed(3)}`
  );
});

test('Phase 6: component mass breakdown, engine position weight split, and SSF calculation are physically coherent', () => {
  const frontCar = createSetupFromBodyType('utilitaria', { enginePosition: 'front', engineType: 'petrol' });
  const midCar = createSetupFromBodyType('utilitaria', { enginePosition: 'mid', engineType: 'petrol' });
  const rearCar = createSetupFromBodyType('utilitaria', { enginePosition: 'rear', engineType: 'petrol' });
  const evCar = createSetupFromBodyType('sportiva', { enginePosition: 'front', engineType: 'electric' });

  const estFront = computeVehicleEngineeringEstimate(frontCar);
  const estMid = computeVehicleEngineeringEstimate(midCar);
  const estRear = computeVehicleEngineeringEstimate(rearCar);
  const estEv = computeVehicleEngineeringEstimate(evCar);

  assert.ok(
    estFront.frontWeightRatio > estMid.frontWeightRatio &&
      estMid.frontWeightRatio > estRear.frontWeightRatio,
    `Front (${estFront.frontWeightRatio.toFixed(2)}) > Mid (${estMid.frontWeightRatio.toFixed(2)}) > Rear (${estRear.frontWeightRatio.toFixed(2)})`
  );
  assert.ok(
    Math.abs(estEv.frontWeightRatio - 0.50) < 0.06,
    `EV low floor battery should balance weight close to 50/50, got ${(estEv.frontWeightRatio * 100).toFixed(1)}%`
  );
  assert.ok(
    estFront.massBreakdown.totalMassKg > 900 &&
      estFront.massBreakdown.chassisMassKg > 400 &&
      estFront.massBreakdown.powertrainMassKg > 150
  );

  // Adding 1000 kg payload shifts mass up and rearwards
  const loadedVan = createSetupFromBodyType('furgone', { payloadKg: 1000 });
  const emptyVan = createSetupFromBodyType('furgone', { payloadKg: 0 });
  assert.equal(loadedVan.massKg, emptyVan.massKg + 1000);
  const estLoaded = computeVehicleEngineeringEstimate(loadedVan);
  const estEmpty = computeVehicleEngineeringEstimate(emptyVan);
  assert.ok(estLoaded.frontWeightRatio < estEmpty.frontWeightRatio);
  assert.ok(estEmpty.staticStabilityFactor > 0.95 && estEmpty.staticStabilityFactor < 1.35);
});

test('Phase 6: Furgone and Camion corner briskly at 55-65 km/h with realistic lean and ZERO rollover', () => {
  for (const bodyType of ['furgone', 'camion'] as const) {
    const setup = createSetupFromBodyType(bodyType);
    const engine = new VehiclePhysicsEngine();
    engine.setVehicleSetup(setup);
    engine.reset(0, 80, 0);

    // Accelerate realistically up to ~58 km/h
    for (let i = 0; i < 540; i++) {
      engine.step(1 / 120, { throttle: 0.92, brake: 0, steer: 0, handbrake: false });
      if (engine.getTelemetrySnapshot().speedKmh >= 58) break;
    }
    const entrySpeed = engine.getTelemetrySnapshot().speedKmh;
    assert.ok(entrySpeed > 48, `${bodyType} should reach >48 km/h, got ${entrySpeed.toFixed(1)}`);

    let peakAbsRoll = 0;
    let minWheelLoadKg = Infinity;
    for (let i = 0; i < 240; i++) {
      engine.step(1 / 120, { throttle: 0.45, brake: 0, steer: 0.95, handbrake: false });
      const snap = engine.getTelemetrySnapshot();
      peakAbsRoll = Math.max(peakAbsRoll, Math.abs(snap.rollRad));
      for (const w of snap.allWheels) {
        minWheelLoadKg = Math.min(minWheelLoadKg, w.verticalLoadKg);
      }
    }

    assert.ok(
      peakAbsRoll > 0.035 && peakAbsRoll < 0.24,
      `${bodyType} must lean visibly without flipping: peakAbsRoll=${peakAbsRoll.toFixed(3)} rad (${(peakAbsRoll * 180 / Math.PI).toFixed(1)}°)`
    );
    assert.ok(
      minWheelLoadKg > 15,
      `${bodyType} must keep inner wheels planted without lifting into rollover: minWheelLoad=${minWheelLoadKg} kg`
    );
  }
});

test('Phase 6: 3-axle (6 wheels) and 4-axle (8 wheels) configurations distribute total vehicle mass cleanly', () => {
  for (const axleCount of [3, 4] as const) {
    const setup = createSetupFromBodyType('camion', { axleCount });
    const engine = new VehiclePhysicsEngine();
    engine.setVehicleSetup(setup);
    engine.reset(0, 42, 0);

    const snap = engine.getTelemetrySnapshot();
    assert.equal(snap.axleCount, axleCount);
    assert.equal(snap.allWheels.length, axleCount * 2);

    const sumLoadKg = snap.allWheels.reduce((acc, w) => acc + w.verticalLoadKg, 0);
    assert.ok(
      Math.abs(sumLoadKg - snap.totalMassKg) < 90,
      `${axleCount}-axle total wheel load (${sumLoadKg} kg) should match vehicle mass (${snap.totalMassKg} kg)`
    );
    for (const w of snap.allWheels) {
      assert.ok(w.verticalLoadKg > 150, `Axle wheel ${w.id} must carry realistic static load, got ${w.verticalLoadKg} kg`);
    }
  }
});

test('Phase 6: tire load sensitivity, larger/carbon-ceramic brakes, locked differential, and speed-progressive steering', () => {
  // 1. Sub-linear Load Sensitivity: doubling vertical load yields less than double peak lateral mu per N
  const dry2 = SURFACE_CATALOG.dry_asphalt.levels[2];
  const lightTire = solveTireForces({
    normalLoadN: 2500,
    longitudinalVelMs: 18,
    lateralVelMs: 2.2,
    wheelLinearSpeedMs: 18,
    surface: dry2,
    handbrakeFactor: 0,
  });
  const heavyTire = solveTireForces({
    normalLoadN: 9500,
    longitudinalVelMs: 18,
    lateralVelMs: 2.2,
    wheelLinearSpeedMs: 18,
    surface: dry2,
    handbrakeFactor: 0,
  });
  assert.ok(heavyTire.effectiveMu < lightTire.effectiveMu * 0.92);

  // 2. Carbon-ceramic large discs stop shorter / generate higher deceleration than small steel discs
  const runStopTest = (brakeType: 'steel' | 'carbon_ceramic', discDiameterMm: number) => {
    const setup = createSetupFromBodyType('sportiva', {
      aids: { abs: true, tcs: true, esp: true },
      brakes: {
        brakeType,
        discDiameterMm,
        brakeBiasFront: 0.65,
        autoBias: false,
        engineBrakingMult: 1.0,
      },
    });
    const eng = new VehiclePhysicsEngine();
    eng.setVehicleSetup(setup);
    eng.reset(0, 80, 0);
    eng.vel.z = -24;
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 24 / r;
    }
    for (let i = 0; i < 65; i++) {
      eng.step(1 / 120, { throttle: 0, brake: 0.55, steer: 0, handbrake: false });
    }
    return eng.getTelemetrySnapshot().speedKmh;
  };
  const steelEndSpeed = runStopTest('steel', 270);
  const ceramicEndSpeed = runStopTest('carbon_ceramic', 410);
  assert.ok(
    ceramicEndSpeed < steelEndSpeed - 3.5,
    `410mm carbon-ceramic (${ceramicEndSpeed.toFixed(1)} km/h) should outbrake 270mm steel (${steelEndSpeed.toFixed(1)} km/h)`
  );

  // 3. Locked differential launches faster on split-mu / low-grip than open differential
  const runSplitDiff = (diff: 'open' | 'locked') => {
    const setup = createSetupFromBodyType('suv', {
      drivetrain: 'RWD',
      differentialType: diff,
      aids: { abs: true, tcs: false, esp: false },
    });
    const eng = new VehiclePhysicsEngine();
    eng.setVehicleSetup(setup);
    // Straddle left side (x < -8 -> ice/snow at x=-60) vs center? Better: put vehicle at x = -18 (boundary between dry asphalt and wet? Check surfaces.ts or just induce slight left wheel spin asymmetry)
    eng.reset(-24, 42, 0);
    // Pre-spin left rear wheel slightly as if hitting a slick patch
    (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels.RL.omega = 28;
    for (let i = 0; i < 120; i++) {
      eng.step(1 / 120, { throttle: 0.85, brake: 0, steer: 0, handbrake: false });
    }
    const snap = eng.getTelemetrySnapshot();
    return Math.abs(snap.wheels.RL.omegaRadS - snap.wheels.RR.omegaRadS);
  };
  const openSlipDelta = runSplitDiff('open');
  const lockedSlipDelta = runSplitDiff('locked');
  assert.ok(
    lockedSlipDelta < openSlipDelta * 0.45,
    `Locked diff should synchronize L/R wheel speeds: lockedΔ=${lockedSlipDelta.toFixed(2)} vs openΔ=${openSlipDelta.toFixed(2)}`
  );

  // 4. Speed-progressive steering caps high-speed steer angle cleanly compared to low-speed
  const measureMaxSteerAt = (speedMs: number) => {
    const eng = new VehiclePhysicsEngine();
    eng.reset(0, 42, 0);
    eng.vel.z = -speedMs;
    for (let i = 0; i < 120; i++) {
      eng.step(1 / 120, { throttle: 0.1, brake: 0, steer: 1, handbrake: false });
      eng.vel.z = -speedMs;
      eng.vel.x = 0;
    }
    return Math.abs(eng.getTelemetrySnapshot().frontSteerAngleRad);
  };
  const lowSpeedSteer = measureMaxSteerAt(4); // ~14 km/h
  const highSpeedSteer = measureMaxSteerAt(32); // ~115 km/h
  assert.ok(
    lowSpeedSteer > highSpeedSteer * 2.5,
    `Low-speed steer (${lowSpeedSteer.toFixed(3)} rad) should far exceed 115 km/h progressive cap (${highSpeedSteer.toFixed(3)} rad)`
  );
});

test('Passo 4.6: Benzina Aspirato vs Benzina Turbo lag & boost vs Diesel Turbo early spool', () => {
  assert.ok(ENGINE_SPECS.petrol.redlineRpm >= 8000, 'Aspirato should rev >= 8000 RPM');
  assert.equal(ENGINE_SPECS.petrol.hasTurbo, false);
  assert.equal(ENGINE_SPECS.petrol_turbo.hasTurbo, true);
  assert.equal(ENGINE_SPECS.diesel.hasTurbo, true);

  // Torque at 4000 RPM off-boost vs full boost on petrol_turbo
  const offBoostNm = computeEngineTorqueNm('petrol_turbo', 300, 4000, 0);
  const fullBoostNm = computeEngineTorqueNm('petrol_turbo', 300, 4000, 1.4);
  assert.ok(
    fullBoostNm > offBoostNm * 1.75,
    `Turbo boost must surge torque: full=${fullBoostNm.toFixed(0)}Nm vs offBoost=${offBoostNm.toFixed(0)}Nm`
  );

  // Dynamic turbo lag: below 2300 RPM partial/initial throttle has low boost; holding WOT for ~0.55s builds boost > 0.9 Bar
  const turboSetup = createSetupFromBodyType('sportiva', {
    engineType: 'petrol_turbo',
    cylinders: 4,
    powerHp: 300,
    drivetrain: 'AWD',
  });
  const engTurbo = new VehiclePhysicsEngine();
  engTurbo.setVehicleSetup(turboSetup);
  engTurbo.reset(0, 80, 0);

  // Brief partial throttle stays unspooled
  for (let i = 0; i < 20; i++) {
    engTurbo.step(1 / 120, { throttle: 0.3, brake: 0, steer: 0, handbrake: false });
  }
  const lowThrottleBoost = engTurbo.getTelemetrySnapshot().boostBar;
  assert.ok(lowThrottleBoost < 0.35, `Partial throttle should stay below 0.35 Bar, got ${lowThrottleBoost}`);

  // Full throttle over ~0.65s spools turbine smoothly
  for (let i = 0; i < 90; i++) {
    engTurbo.step(1 / 120, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
  }
  const spooledSnap = engTurbo.getTelemetrySnapshot();
  assert.ok(
    spooledSnap.boostBar > 0.9,
    `Holding WOT past spool threshold must build >0.9 Bar boost, got ${spooledSnap.boostBar}`
  );

  // Diesel turbo spools earlier at low RPM (1500-1800 RPM)
  const dieselSetup = createSetupFromBodyType('camion', {
    engineType: 'diesel',
    cylinders: 6,
    powerHp: 320,
  });
  const engDiesel = new VehiclePhysicsEngine();
  engDiesel.setVehicleSetup(dieselSetup);
  engDiesel.reset(0, 80, 0);
  for (let i = 0; i < 55; i++) {
    engDiesel.step(1 / 120, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
  }
  const dieselSnap = engDiesel.getTelemetrySnapshot();
  assert.ok(
    dieselSnap.boostBar > 0.85,
    `Diesel turbo should spool early (<0.5s), got ${dieselSnap.boostBar} Bar at ${dieselSnap.rpm} RPM`
  );
});

test('Passo 4.6: Cylinder count (3 vs 8 vs 12) shifts mass, front weight ratio, and consumption', () => {
  const cyl3 = createSetupFromBodyType('sportiva', {
    engineType: 'petrol',
    cylinders: 3,
    enginePosition: 'front',
    powerHp: 300,
    tankCapacityL: 65,
  });
  const cyl8 = createSetupFromBodyType('sportiva', {
    engineType: 'petrol',
    cylinders: 8,
    enginePosition: 'front',
    powerHp: 300,
    tankCapacityL: 65,
  });
  const cyl12 = createSetupFromBodyType('sportiva', {
    engineType: 'petrol',
    cylinders: 12,
    enginePosition: 'front',
    powerHp: 300,
    tankCapacityL: 65,
  });

  const est3 = computeVehicleEngineeringEstimate(cyl3);
  const est8 = computeVehicleEngineeringEstimate(cyl8);
  const est12 = computeVehicleEngineeringEstimate(cyl12);

  assert.ok(est8.massBreakdown.powertrainMassKg > est3.massBreakdown.powertrainMassKg + 70);
  assert.ok(est12.massBreakdown.powertrainMassKg > est8.massBreakdown.powertrainMassKg + 40);
  assert.ok(est8.frontWeightRatio > est3.frontWeightRatio);

  // Measure fuel consumption at identical steady cruise (50 km/h)
  const measureCruiseL100 = (setup: ReturnType<typeof createSetupFromBodyType>) => {
    const eng = new VehiclePhysicsEngine();
    eng.setVehicleSetup(setup);
    eng.reset(0, 80, 0);
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    eng.vel.z = -15;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 15 / r;
    }
    for (let i = 0; i < 90; i++) {
      eng.step(1 / 120, { throttle: 0.4, brake: 0, steer: 0, handbrake: false });
    }
    return eng.getTelemetrySnapshot().instantConsumptionPer100Km;
  };

  const cons3 = measureCruiseL100(cyl3);
  const cons12 = measureCruiseL100(cyl12);
  assert.ok(
    cons12 > cons3 * 1.15,
    `12-cyl consumption (${cons12} L/100km) must exceed 3-cyl (${cons3} L/100km)`
  );
});

test('Passo 4.6: Live fuel weight loss, mud consumption spike, EV regen recovery, stall at 0%, and infiniteFuel', () => {
  // 1. Larger tank weighs more, and burning fuel lowers real totalMassKg
  const fullSetup = createSetupFromBodyType('camion', {
    engineType: 'diesel',
    cylinders: 6,
    tankCapacityL: 200,
  });
  const eng = new VehiclePhysicsEngine();
  eng.setVehicleSetup(fullSetup);
  eng.reset(0, 80, 0);
  const fullMassKg = eng.getTelemetrySnapshot().totalMassKg;
  assert.ok(eng.getTelemetrySnapshot().fuelMassKg >= 160);

  eng.setFuelFractionForTest(0.1);
  const lowFuelSnap = eng.getTelemetrySnapshot();
  assert.ok(
    lowFuelSnap.totalMassKg < fullMassKg - 135,
    `Burning 90% of 200L diesel must lighten truck: full=${fullMassKg}kg vs low=${lowFuelSnap.totalMassKg}kg`
  );

  // 2. Mud (level 3) spikes L/100km consumption vs smooth dry asphalt (level 1)
  const measureSurfaceCons = (surface: 'dry_asphalt' | 'dirt_mud', level: 1 | 2 | 3) => {
    const s = createSetupFromBodyType('suv', {
      engineType: 'diesel',
      cylinders: 4,
      drivetrain: 'AWD',
    });
    const e = new VehiclePhysicsEngine();
    e.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, [surface]: level },
      globalOverride: surface,
    });
    e.setVehicleSetup(s);
    e.reset(0, 80, 0);
    const r = computeVehicleEngineeringEstimate(s).wheelRadiusM;
    e.vel.z = -12;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (e as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 12 / r;
    }
    for (let i = 0; i < 120; i++) {
      e.step(1 / 120, { throttle: 0.7, brake: 0, steer: 0, handbrake: false });
    }
    return e.getTelemetrySnapshot().instantConsumptionPer100Km;
  };
  const dryCons = measureSurfaceCons('dry_asphalt', 1);
  const mudCons = measureSurfaceCons('dirt_mud', 3);
  assert.ok(
    mudCons > dryCons,
    `Deep mud consumption (${mudCons} L/100km) should exceed smooth dry asphalt (${dryCons} L/100km)`
  );

  // 3. Electric regen braking increases remaining kWh battery & cold < 0°C increases EV consumption
  const evSetup = createSetupFromBodyType('sportiva', {
    engineType: 'electric',
    powerHp: 450,
    batteryCapacityKwh: 80,
    drivetrain: 'AWD',
  });
  const engEv = new VehiclePhysicsEngine();
  engEv.setVehicleSetup(evSetup);
  engEv.reset(0, 120, 0);
  engEv.setFuelFractionForTest(0.5);
  const beforeRegenKwh = engEv.getTelemetrySnapshot().fuelRemainingUnits;
  const rEv = computeVehicleEngineeringEstimate(evSetup).wheelRadiusM;
  engEv.vel.z = -28; // 100 km/h
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (engEv as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 28 / rEv;
  }
  for (let i = 0; i < 180; i++) {
    engEv.step(1 / 120, { throttle: 0, brake: 0.55, steer: 0, handbrake: false });
  }
  const afterRegenSnap = engEv.getTelemetrySnapshot();
  assert.ok(
    afterRegenSnap.fuelRemainingUnits > beforeRegenKwh,
    `EV braking from 100 km/h must recharge battery: before=${beforeRegenKwh}kWh after=${afterRegenSnap.fuelRemainingUnits}kWh`
  );

  const measureEvDrawAtTemp = (temperatureC: number) => {
    const e = new VehiclePhysicsEngine();
    e.setEnvironmentConfig({ ...DEFAULT_ENVIRONMENT_CONFIG, temperatureC });
    e.setVehicleSetup(evSetup);
    e.reset(0, 80, 0);
    e.vel.z = -16;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (e as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 16 / rEv;
    }
    for (let i = 0; i < 60; i++) {
      e.step(1 / 120, { throttle: 0.65, brake: 0, steer: 0, handbrake: false });
    }
    return e.getTelemetrySnapshot().instantConsumptionPer100Km;
  };
  assert.ok(measureEvDrawAtTemp(-10) > measureEvDrawAtTemp(20));

  // 4. Empty tank stalls engine; refuelToFull() restores propulsion
  eng.setFuelFractionForTest(0);
  for (let i = 0; i < 120; i++) {
    eng.step(1 / 120, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
  }
  const stalledSnap = eng.getTelemetrySnapshot();
  assert.equal(stalledSnap.engineStalled, true);
  assert.ok(stalledSnap.speedKmh < 0.5, 'Stalled vehicle with 0% fuel must not accelerate');

  eng.refuelToFull();
  for (let i = 0; i < 150; i++) {
    eng.step(1 / 120, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
  }
  const refueledSnap = eng.getTelemetrySnapshot();
  assert.equal(refueledSnap.engineStalled, false);
  assert.ok(refueledSnap.fuelLevelPct > 98);
  assert.ok(refueledSnap.speedKmh > 12, `Refueled vehicle must accelerate, got ${refueledSnap.speedKmh} km/h`);

  // 5. infiniteFuel test mode disables depletion while still computing consumption
  const infSetup = createSetupFromBodyType('sportiva', {
    engineType: 'petrol_turbo',
    cylinders: 6,
    infiniteFuel: true,
  });
  const engInf = new VehiclePhysicsEngine();
  engInf.setVehicleSetup(infSetup);
  engInf.reset(0, 80, 0);
  for (let i = 0; i < 180; i++) {
    engInf.step(1 / 120, { throttle: 1.0, brake: 0, steer: 0, handbrake: false });
  }
  const infSnap = engInf.getTelemetrySnapshot();
  assert.equal(infSnap.fuelLevelPct, 100);
  assert.equal(infSnap.engineStalled, false);
  assert.ok(infSnap.instantConsumptionPer100Km > 10);
});

test('Phase 7: Diesel Aspirato (diesel_na) runs without turbo boost, lower torque than Diesel Turbo, 4400 RPM redline', () => {
  assert.equal(ENGINE_SPECS.diesel_na.hasTurbo, false);
  assert.equal(ENGINE_SPECS.diesel_na.maxBoostBar, 0);
  assert.equal(ENGINE_SPECS.diesel_na.redlineRpm, 4400);
  assert.equal(ENGINE_SPECS.diesel.hasTurbo, true);

  const dieselNaTorque2000 = computeEngineTorqueNm('diesel_na', 140, 2000, 0);
  const dieselTurboTorque2000 = computeEngineTorqueNm('diesel', 140, 2000, 1.65);
  assert.ok(
    dieselTurboTorque2000 > dieselNaTorque2000 * 1.25,
    `Diesel Turbo under full boost (${dieselTurboTorque2000.toFixed(0)} Nm) must exceed Diesel Aspirato (${dieselNaTorque2000.toFixed(0)} Nm)`
  );

  const naSetup = createSetupFromBodyType('utilitaria', {
    engineType: 'diesel_na',
    powerHp: 115,
    cylinders: 4,
    drivetrain: 'FWD',
  });
  const eng = new VehiclePhysicsEngine();
  eng.setVehicleSetup(naSetup);
  eng.reset(0, 80, 0);

  for (let i = 0; i < 240; i++) {
    eng.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  const snap = eng.getTelemetrySnapshot();
  assert.equal(snap.boostBar, 0, 'Naturally aspirated diesel must never build turbo boost');
  assert.ok(snap.speedKmh > 20, `115 CV Diesel Aspirato should accelerate cleanly, got ${snap.speedKmh} km/h`);
  assert.ok(snap.fuelRemainingUnits < naSetup.tankCapacityL, 'Diesel Aspirato should consume diesel fuel');
  assert.ok(snap.rpm <= 4500, `Diesel Aspirato RPM (${snap.rpm}) should stay governed near 4400 RPM redline`);
});

test('Phase 8: 100->0 km/h braking distances differentiate Sportiva, Camion air-brakes, and black ice', () => {
  const measureStoppingDistanceM = (
    setup: ReturnType<typeof createSetupFromBodyType>,
    surface: 'dry_asphalt' | 'snow_ice',
    level: 1 | 2 | 3
  ) => {
    const eng = new VehiclePhysicsEngine();
    eng.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, [surface]: level },
      globalOverride: surface,
    });
    eng.setVehicleSetup(setup);
    eng.reset(-50, 150, 0);
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    const v0 = 100 / 3.6;
    eng.vel.z = -v0;
    for (const id of ['FL', 'FR', 'F2L', 'F2R', 'RL', 'RR', 'R2L', 'R2R'] as const) {
      (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = v0 / r;
    }
    const startZ = eng.pos.z;
    let steps = 0;
    while (eng.getTelemetrySnapshot().speedKmh > 0.8 && steps < 3000) {
      eng.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
      steps++;
    }
    return startZ - eng.pos.z;
  };

  const sportiva = VEHICLE_PRESETS.find((p) => p.id === 'sportiva_rwd')!.setup;
  const camion = VEHICLE_PRESETS.find((p) => p.id === 'camion_autocarro')!.setup;

  const sportDryM = measureStoppingDistanceM(sportiva, 'dry_asphalt', 2);
  const camionDryM = measureStoppingDistanceM(camion, 'dry_asphalt', 2);
  const sportIceM = measureStoppingDistanceM(sportiva, 'snow_ice', 3);

  assert.ok(
    sportDryM >= 32 && sportDryM <= 47,
    `Sportiva 100->0 dry braking (${sportDryM.toFixed(1)}m) should be ~34-44m`
  );
  assert.ok(
    camionDryM >= 50 && camionDryM <= 85 && camionDryM > sportDryM + 10,
    `Camion 100->0 dry braking (${camionDryM.toFixed(1)}m) should be noticeably longer than Sportiva (${sportDryM.toFixed(1)}m)`
  );
  assert.ok(
    sportIceM > 150,
    `Black ice 100->0 braking (${sportIceM.toFixed(1)}m) must exceed 150m`
  );
});

test('Phase 8: CV vs Aero (Cx*A) & gearing top speeds match engineering estimates for Utilitaria and Camion', () => {
  const simulateFlatTopSpeed = (setup: ReturnType<typeof createSetupFromBodyType>, startKmh: number) => {
    const eng = new VehiclePhysicsEngine();
    eng.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, dry_asphalt: 2 },
      globalOverride: 'dry_asphalt',
    });
    eng.setVehicleSetup(setup);
    eng.reset(-50, 100, 0);
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    const v0 = startKmh / 3.6;
    eng.vel.z = -v0;
    eng.gear = 4;
    for (const id of ['FL', 'FR', 'F2L', 'F2R', 'RL', 'RR', 'R2L', 'R2R'] as const) {
      (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = v0 / r;
    }
    for (let i = 0; i < 38 * 60; i++) {
      eng.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      if (eng.pos.z < -100) eng.pos.z += 200;
    }
    return eng.getTelemetrySnapshot().speedKmh;
  };

  const util130 = createSetupFromBodyType('utilitaria', { powerHp: 130 });
  const utilEst = computeVehicleEngineeringEstimate(util130).estimatedTopSpeedKmh;
  const utilSim = simulateFlatTopSpeed(util130, 175);
  assert.ok(
    utilSim >= 188 && utilSim <= 215 && Math.abs(utilSim - utilEst) <= 10,
    `130 CV Utilitaria top speed (${utilSim.toFixed(1)} km/h) should match estimate (${utilEst} km/h)`
  );

  const camion320 = VEHICLE_PRESETS.find((p) => p.id === 'camion_autocarro')!.setup;
  const camionEst = computeVehicleEngineeringEstimate(camion320).estimatedTopSpeedKmh;
  const camionSim = simulateFlatTopSpeed(camion320, 95);
  assert.ok(
    camionSim >= 112 && camionSim <= 132 && Math.abs(camionSim - camionEst) <= 10,
    `320 CV Camion top speed (${camionSim.toFixed(1)} km/h) should match estimate (${camionEst} km/h)`
  );
});

test('Phase 8: Coulomb hill-hold stops creep on steep ramp when braked and rolls naturally when unbraked', () => {
  const dryRampTrack = {
    ...PRESET_EXTREME_CLIMB,
    blocks: PRESET_EXTREME_CLIMB.blocks.map((b) => ({
      ...b,
      surfaceType: 'dry_asphalt' as const,
      surfaceLevel: 2 as const,
    })),
  };
  const ramp = dryRampTrack.blocks.find((b) => b.type === 'ramp_steep')!;
  const rampMid = evalLocalCenterline(ramp, 0.5);
  const rampMidWorld = localPointToWorld(ramp, rampMid.x, rampMid.y, rampMid.z);
  const samp = getTrackTerrainSampleAt(
    dryRampTrack,
    rampMidWorld.wx,
    rampMidWorld.wz,
    rampMidWorld.wy + 1.5,
    0
  );

  const runSlope = (mode: 'handbrake' | 'foot_brake_after_stop' | 'unbraked') => {
    const eng = new VehiclePhysicsEngine();
    eng.setTrack(dryRampTrack);
    eng.reset(rampMidWorld.wx, rampMidWorld.wz, ramp.entryYawRad, samp.height);
    if (mode === 'foot_brake_after_stop') {
      eng.vel.z = -1.2;
      for (let i = 0; i < 60; i++) {
        eng.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
      }
    }
    const x0 = eng.pos.x;
    const z0 = eng.pos.z;
    for (let i = 0; i < 240; i++) {
      eng.step(1 / 120, {
        throttle: 0,
        brake: mode === 'foot_brake_after_stop' ? 1 : 0,
        steer: 0,
        handbrake: mode === 'handbrake',
      });
    }
    return Math.hypot(eng.pos.x - x0, eng.pos.z - z0);
  };

  const hbDisp = runSlope('handbrake');
  const fbDisp = runSlope('foot_brake_after_stop');
  const rollDisp = runSlope('unbraked');

  assert.ok(hbDisp < 0.03, `Handbrake on steep dry ramp must hold rock-solid, moved ${hbDisp.toFixed(4)}m`);
  assert.ok(fbDisp < 0.03, `Foot brake after stop on steep dry ramp must hold, moved ${fbDisp.toFixed(4)}m`);
  assert.ok(rollDisp > 1.5, `Unbraked vehicle on steep ramp must roll downhill, moved ${rollDisp.toFixed(2)}m`);
});

test('Phase 8: Dissipated friction power stays calm during gentle turns and spikes during skids, plus Elettrica Standard preset', () => {
  const eng = new VehiclePhysicsEngine();
  eng.setSurfaceConfig({
    levels: { ...DEFAULT_SURFACE_LEVELS, dry_asphalt: 2 },
    globalOverride: 'dry_asphalt',
  });
  eng.reset(-50, 80, 0);
  const r = computeVehicleEngineeringEstimate(eng.getVehicleSetup()).wheelRadiusM;
  eng.vel.z = -14;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 14 / r;
  }
  for (let i = 0; i < 120; i++) {
    eng.step(1 / 120, { throttle: 0.25, brake: 0, steer: 0.30, handbrake: false });
  }
  const gentleSnap = eng.getTelemetrySnapshot();
  const gentleMaxPower = Math.max(...gentleSnap.allWheels.map((w) => w.frictionPowerWatts));
  const gentleMaxSlip = Math.max(...gentleSnap.allWheels.map((w) => w.slipRatio));
  assert.ok(gentleMaxPower < 5500, `Gentle cornering friction power (${gentleMaxPower}W) must stay below smoke threshold`);
  assert.ok(gentleMaxSlip < 0.26, `Gentle cornering slip (${gentleMaxSlip.toFixed(3)}) must stay below smoke threshold`);

  eng.setVehicleSetup(createSetupFromBodyType('sportiva', { aids: { abs: false, tcs: false, esp: false } }));
  eng.reset(-50, 80, 0);
  eng.vel.z = -24;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 24 / r;
  }
  for (let i = 0; i < 60; i++) {
    eng.step(1 / 120, { throttle: 0, brake: 1, steer: 0.1, handbrake: false });
  }
  const skidSnap = eng.getTelemetrySnapshot();
  const skidMaxPower = Math.max(...skidSnap.allWheels.map((w) => w.frictionPowerWatts));
  const skidMaxSlip = Math.max(...skidSnap.allWheels.map((w) => w.slipRatio));
  assert.ok(skidMaxPower > 8000, `Locked-wheel skid friction power (${skidMaxPower}W) must exceed 8000W`);
  assert.ok(skidMaxSlip > 0.30, `Locked-wheel skid slip (${skidMaxSlip.toFixed(3)}) must exceed 0.30`);

  assert.equal(VEHICLE_PRESETS.length, 6);
  const evStd = VEHICLE_PRESETS.find((p) => p.id === 'elettrica_std');
  assert.ok(evStd, 'VEHICLE_PRESETS must include elettrica_std');
  assert.equal(VEHICLE_PRESETS.some((p) => (p.id as string) === 'elettrica_perf'), false);
  assert.equal(evStd.setup.powerHp, 280);
  assert.equal(evStd.setup.batteryCapacityKwh, 75);
  assert.equal(evStd.setup.tireCompound, 'street');
  assert.equal(evStd.setup.drivetrain, 'RWD');
  assert.ok(evStd.setup.massKg >= 1700 && evStd.setup.massKg <= 1900, `Elettrica Standard mass ${evStd.setup.massKg}kg should be ~1800kg`);
});

test('Phase 9: variable roadWidthM (8m/13m/18m), trapezoidal transitions, and legacy v1 JSON upgrade', () => {
  const makeStraightTrack = (
    roadWidthM: 8 | 13 | 18,
    entryWidthM: 8 | 13 | 18 = roadWidthM
  ): CustomTrack => ({
    id: 'test_rw',
    name: 'Road Width Test',
    updatedAt: 1,
    roadWidthM,
    blocks: [
      {
        id: 'b0',
        type: 'straight',
        entryX: 0,
        entryY: 0,
        entryZ: 10,
        entryYawRad: 0,
        mirror: false,
        roadWidthM,
        entryWidthM,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
    ],
  });

  // Stretta 8m: x=3.8m is on dry_asphalt road, x=4.5m is off-road grass, guardrail starts outside 4.55m
  const narrow = makeStraightTrack(8);
  assert.equal(getTrackTerrainSampleAt(narrow, 3.8, 0, 0.5, 0).surface.type, 'dry_asphalt');
  assert.equal(getTrackTerrainSampleAt(narrow, 4.5, 0, 0.5, 0).surface.type, 'grass');
  assert.equal(evaluateTrackGuardrailContact(narrow, 4.3, 0.4, 0, 0, 0), null);
  assert.ok(evaluateTrackGuardrailContact(narrow, 4.8, 0.4, 0, 2, 0) !== null);

  // Larga 18m: x=8.6m is on dry_asphalt road, guardrail sits outside 9.55m
  const wide = makeStraightTrack(18);
  assert.equal(getTrackTerrainSampleAt(wide, 8.6, 0, 0.5, 0).surface.type, 'dry_asphalt');
  assert.equal(evaluateTrackGuardrailContact(wide, 8.8, 0.4, 0, 0, 0), null);
  assert.ok(evaluateTrackGuardrailContact(wide, 9.8, 0.4, 0, 2, 0) !== null);

  // Trapezoidal flare (18m -> 8m): smooth C1 taper across first 9m
  const taperAtStart = getBlockHalfWidthAtU(0, 20, 18, 8);
  const taperAtEnd = getBlockHalfWidthAtU(1, 20, 18, 8);
  assert.equal(taperAtStart.halfW, 9);
  assert.equal(taperAtEnd.halfW, 4);
  const flared = makeStraightTrack(8, 18);
  assert.equal(getTrackTerrainSampleAt(flared, 8.2, 9.8, 0.5, 0).surface.type, 'dry_asphalt');
  assert.equal(getTrackTerrainSampleAt(flared, 8.2, -8, 0.5, 0).surface.type, 'grass');

  // Legacy vdl-track-v1 grid JSON auto-upgrades cleanly to v2 port blocks
  const legacyV1Payload = JSON.stringify({
    name: 'Legacy v1 Track',
    roadWidthM: 8,
    blocks: [
      { id: 's0', type: 'start', gx: 0, gz: 0, elevation: 0, rotation: 0, surfaceType: 'dry_asphalt', surfaceLevel: 2, hasCurbs: false },
      { id: 'c0', type: 'curve_tight', gx: 0, gz: -1, elevation: 0, rotation: 0, surfaceType: 'wet_asphalt', surfaceLevel: 1, hasCurbs: true },
    ],
  });
  const parsedV1 = parseTrackFromJson(legacyV1Payload);
  assert.equal(parsedV1.ok, true);
  assert.equal(parsedV1.track?.blocks.length, 2);
  assert.equal(parsedV1.track?.blocks[0].roadWidthM, 8);
  assert.equal(getTrackRoadWidth(parsedV1.track), 8);
});

test('Phase 10: Port-to-Port snapping chains unlimited climbs (+12m), mirrors curves, supports 12-deg banking & smooth auto-close', () => {
  // 1. Chain start -> 3 x ramp_steep (+4m each) => seamless +12m elevation
  const b0: TrackBlock = {
    id: 'p0',
    type: 'start',
    entryX: 0,
    entryY: 0,
    entryZ: 20,
    entryYawRad: 0,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: 13,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };
  const blocks: TrackBlock[] = [b0];
  for (let i = 1; i <= 3; i++) {
    const prevExit = getBlockPorts(blocks[blocks.length - 1]).exit;
    const snap = computeSnappedPlacement(prevExit, {
      type: 'ramp_steep',
      mirror: false,
      roadWidthM: 13,
    });
    blocks.push({
      id: `p${i}`,
      type: 'ramp_steep',
      entryX: snap.entryX,
      entryY: snap.entryY,
      entryZ: snap.entryZ,
      entryYawRad: snap.entryYawRad,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: snap.entryWidthM,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    });
  }

  const topExit = getBlockPorts(blocks[3]).exit;
  assert.ok(Math.abs(topExit.y - 12.0) < 1e-4, `3x +4m ramps must chain cleanly to +12m, got ${topExit.y}`);
  assert.equal(getOpenTrackPorts(blocks).openExits.length, 1);

  // Reverse snap onto Start's Entry port
  const startEntry = getBlockPorts(b0).entry;
  const revSnap = computeSnappedPlacement(startEntry, {
    type: 'curve_45',
    mirror: true,
    roadWidthM: 13,
  });
  const revBlk: TrackBlock = {
    id: 'prev_c45',
    type: 'curve_45',
    entryX: revSnap.entryX,
    entryY: revSnap.entryY,
    entryZ: revSnap.entryZ,
    entryYawRad: revSnap.entryYawRad,
    mirror: true,
    roadWidthM: 13,
    entryWidthM: 13,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };
  const revExit = getBlockPorts(revBlk).exit;
  assert.ok(Math.hypot(revExit.x - startEntry.x, revExit.z - startEntry.z) < 1e-4);

  // 2. Smooth ramp vertical transition (dh/du = 0 at u=0 and u=1) prevents low sports car scraping
  const rampProf0 = evalSmoothRampProfile(0, 4);
  const rampProf1 = evalSmoothRampProfile(1, 4);
  assert.equal(rampProf0.dydu, 0);
  assert.equal(rampProf1.dydu, 0);
  assert.equal(rampProf1.y, 4);

  // 3. Curve mirroring flips lateral turn direction cleanly
  const rightCurve: TrackBlock = {
    ...b0,
    id: 'cr',
    type: 'curve_45',
    entryX: 0,
    entryY: 0,
    entryZ: 0,
    mirror: false,
  };
  const leftCurve: TrackBlock = {
    ...rightCurve,
    id: 'cl',
    mirror: true,
  };
  const rightExit = getBlockPorts(rightCurve).exit;
  const leftExit = getBlockPorts(leftCurve).exit;
  assert.ok(rightExit.x > 0 && leftExit.x < 0, 'Mirrored curve must turn symmetrically left vs right');
  assert.ok(Math.abs(rightExit.x + leftExit.x) < 1e-5);

  // 4. 12-deg Banked curve tilts surface normal inward and keeps inner edge >= 0m
  const banked: TrackBlock = {
    ...b0,
    id: 'bk',
    type: 'curve_banked',
    entryX: 0,
    entryY: 0,
    entryZ: 0,
    roadWidthM: 18,
    entryWidthM: 18,
  };
  const bankedTrack: CustomTrack = {
    id: 'bt',
    name: 'Banked',
    updatedAt: 1,
    blocks: [banked],
  };
  const midC = evalLocalCenterline(banked, 0.5);
  const innerPt = localPointToWorld(
    banked,
    midC.x + midC.rx * 8.5,
    0,
    midC.z + midC.rz * 8.5
  );
  const outerPt = localPointToWorld(
    banked,
    midC.x - midC.rx * 8.5,
    0,
    midC.z - midC.rz * 8.5
  );
  const sIn = getTrackTerrainSampleAt(bankedTrack, innerPt.wx, innerPt.wz, 2, 0);
  const sOut = getTrackTerrainSampleAt(bankedTrack, outerPt.wx, outerPt.wz, 5, 0);
  assert.ok(sIn.height >= -0.02, `Banked inner edge must never sink underground, got ${sIn.height}`);
  assert.ok(sOut.height > sIn.height + 2.5, `Banked outer edge (${sOut.height.toFixed(2)}m) must sit well above inner edge (${sIn.height.toFixed(2)}m)`);
  assert.ok(sOut.normalY < 0.99, 'Banked surface normal must tilt laterally');

  // 5. High-Speed Oval preset + Auto-Close Loop on open circuit
  assert.equal(getOpenTrackPorts(PRESET_HIGH_SPEED_OVAL.blocks).openExits.length, 0);
  const openLoop: TrackBlock[] = [
    { ...b0, id: 'o0', type: 'start', entryX: 0, entryY: 0, entryZ: 20 },
  ];
  for (const spec of [
    { id: 'o1', type: 'straight_long' as const, mirror: false },
    { id: 'o2', type: 'curve_wide' as const, mirror: false },
    { id: 'o3', type: 'straight_long' as const, mirror: false },
  ]) {
    const pe = getBlockPorts(openLoop[openLoop.length - 1]).exit;
    const sn = computeSnappedPlacement(pe, { ...spec, roadWidthM: 13 });
    openLoop.push({
      id: spec.id,
      type: spec.type,
      entryX: sn.entryX,
      entryY: sn.entryY,
      entryZ: sn.entryZ,
      entryYawRad: sn.entryYawRad,
      mirror: spec.mirror,
      roadWidthM: 13,
      entryWidthM: sn.entryWidthM,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    });
  }
  const closed = autoCloseTrackLoop(openLoop);
  assert.equal(closed.ok, true, `autoCloseTrackLoop failed: ${closed.message}`);
  const finalLoop = reconcileTrackPortConnections([...openLoop, ...closed.newBlocks]);
  assert.equal(getOpenTrackPorts(finalLoop).openExits.length, 0);
  assert.equal(getOpenTrackPorts(finalLoop).openEntries.length, 0);

  // 6. Parallel same-heading open arms (e.g. +8m viaduct -> ramp down -> banked turn parallel Northbound to Start)
  const parallelArm: TrackBlock[] = [
    { ...b0, id: 'pa0', type: 'start', entryX: 0, entryY: 0, entryZ: 20, entryYawRad: 0, roadWidthM: 13 },
  ];
  for (const spec of [
    { id: 'pa1', type: 'straight_long' as const, mirror: false, width: 13 as const },
    { id: 'pa2', type: 'ramp_steep' as const, mirror: false, width: 13 as const },
    { id: 'pa3', type: 'ramp_steep' as const, mirror: false, width: 13 as const },
    { id: 'pa4', type: 'curve_wide' as const, mirror: true, width: 13 as const },
    { id: 'pa5', type: 'ramp_down_long' as const, mirror: false, width: 13 as const },
    { id: 'pa6', type: 'ramp_down_gentle' as const, mirror: false, width: 13 as const },
    { id: 'pa7', type: 'curve_banked' as const, mirror: false, width: 8 as const },
  ]) {
    const pe = getBlockPorts(parallelArm[parallelArm.length - 1]).exit;
    const sn = computeSnappedPlacement(pe, { type: spec.type, mirror: spec.mirror, roadWidthM: spec.width });
    parallelArm.push({
      id: spec.id,
      type: spec.type,
      entryX: sn.entryX,
      entryY: sn.entryY,
      entryZ: sn.entryZ,
      entryYawRad: sn.entryYawRad,
      mirror: spec.mirror,
      roadWidthM: spec.width,
      entryWidthM: sn.entryWidthM,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    });
  }
  const parallelClosed = autoCloseTrackLoop(parallelArm);
  assert.equal(parallelClosed.ok, true, `Parallel same-heading autoCloseTrackLoop failed: ${parallelClosed.message}`);
  const finalParallel = reconcileTrackPortConnections([...parallelArm, ...parallelClosed.newBlocks]);
  assert.equal(getOpenTrackPorts(finalParallel).openExits.length, 0);
  assert.equal(getOpenTrackPorts(finalParallel).openEntries.length, 0);

  assert.equal(getOpenTrackPorts(PRESET_MIXED_CIRCUIT.blocks).openExits.length, 0);
  assert.equal(getOpenTrackPorts(PRESET_EXTREME_CLIMB.blocks).openExits.length, 0);
  assert.ok(BLOCK_CATALOG.curve_banked.bankDeg === 12);
});

test('chained consecutive ramps maintain constant slope across joints without flat plateaus', () => {
  const startBlk: TrackBlock = {
    id: 'cr_s',
    type: 'start',
    entryX: 0,
    entryY: 0,
    entryZ: 40,
    entryYawRad: 0,
    mirror: false,
    roadWidthM: 13,
    entryWidthM: 13,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: true,
  };
  const blocks: TrackBlock[] = [startBlk];
  for (const spec of [
    { id: 'cr_r1', type: 'ramp_steep' as const },
    { id: 'cr_r2', type: 'ramp_steep' as const },
    { id: 'cr_r3', type: 'ramp_steep' as const },
    { id: 'cr_st', type: 'straight' as const },
  ]) {
    const prevExit = getBlockPorts(blocks[blocks.length - 1]).exit;
    const snap = computeSnappedPlacement(prevExit, {
      type: spec.type,
      mirror: false,
      roadWidthM: 13,
    });
    blocks.push({
      id: spec.id,
      type: spec.type,
      entryX: snap.entryX,
      entryY: snap.entryY,
      entryZ: snap.entryZ,
      entryYawRad: snap.entryYawRad,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: snap.entryWidthM,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    });
  }

  const reconciled = reconcileTrackPortConnections(blocks);
  const r1 = reconciled[1];
  const r2 = reconciled[2];
  const r3 = reconciled[3];

  assert.ok(Math.abs((r1.entrySlopeRatio ?? -1) - 0) < 1e-6);
  assert.ok(Math.abs((r1.exitSlopeRatio ?? -1) - 0.2) < 1e-5);
  assert.ok(Math.abs((r2.entrySlopeRatio ?? -1) - 0.2) < 1e-5);
  assert.ok(Math.abs((r2.exitSlopeRatio ?? -1) - 0.2) < 1e-5);
  assert.ok(Math.abs((r3.entrySlopeRatio ?? -1) - 0.2) < 1e-5);
  assert.ok(Math.abs((r3.exitSlopeRatio ?? -1) - 0) < 1e-6);

  // Middle ramp (r2) must be purely linear with slope 0.20 (4m over 20m)
  for (const u of [0, 0.25, 0.5, 0.75, 1.0]) {
    const prof = evalJoinedRampProfile(u, 20, 4, r2.entrySlopeRatio!, r2.exitSlopeRatio!);
    assert.ok(Math.abs(prof.dydu - 4.0) < 1e-4, `Expected constant dy/du=4 on r2 at u=${u}, got ${prof.dydu}`);
    assert.ok(Math.abs(prof.y - u * 4.0) < 1e-4, `Expected linear y=${u * 4} on r2, got ${prof.y}`);
  }

  // Joint between r1 exit and r2 entry must have zero flat plateau
  const r1TailSlope =
    (evalLocalCenterline(r1, 1.0).y - evalLocalCenterline(r1, 0.9).y) / 2.0;
  const r2HeadSlope =
    (evalLocalCenterline(r2, 0.1).y - evalLocalCenterline(r2, 0.0).y) / 2.0;
  assert.ok(r1TailSlope >= 0.195, `r1 exit slope dropped at joint: ${r1TailSlope}`);
  assert.ok(r2HeadSlope >= 0.195, `r2 entry slope dropped at joint: ${r2HeadSlope}`);

  // Presets with consecutive climbs must also preserve joint slope continuity
  const gpUp1 = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_up1')!;
  const gpUp2 = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_up2')!;
  assert.ok((gpUp1.exitSlopeRatio ?? 0) > 0.14);
  assert.ok((gpUp2.entrySlopeRatio ?? 0) > 0.14);

  const alUp1 = PRESET_EXTREME_CLIMB.blocks.find((b) => b.id === 'al_up1')!;
  const alUp2 = PRESET_EXTREME_CLIMB.blocks.find((b) => b.id === 'al_up2')!;
  // al_up1 (ramp_long 15% -> 6m/40m) meets al_up2 (ramp_steep 20% -> 4m/20m) -> blended joint slope = (0.15 + 0.20)/2 = 0.175
  assert.ok((alUp1.exitSlopeRatio ?? 0) > 0.145);
  assert.ok((alUp2.entrySlopeRatio ?? 0) > 0.145);
});

test('overturned vehicle settles stably on roof without bouncing like a ball and resets cleanly', () => {
  const engine = new VehiclePhysicsEngine();
  engine.reset(0, 42, 0, 0);

  const mutable = engine as unknown as {
    pos: { x: number; y: number; z: number };
    vel: { x: number; y: number; z: number };
    quat: { x: number; y: number; z: number; w: number };
    angVel: { x: number; y: number; z: number };
  };
  mutable.pos = { x: 0, y: 1.35, z: 42 };
  mutable.vel = { x: 0, y: -1.4, z: 4.0 };
  mutable.quat = { x: 0, y: 0, z: 1, w: 0 };
  mutable.angVel = { x: 0.4, y: 0.2, z: 0.3 };

  let lateMinY = Infinity;
  let lateMaxY = -Infinity;
  const dt = 1 / 60;
  const totalSteps = Math.round(3.5 / dt);
  const lateStart = Math.round(1.8 / dt);

  for (let i = 0; i < totalSteps; i++) {
    engine.step(dt, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    if (i >= lateStart) {
      const snap = engine.getTelemetrySnapshot();
      lateMinY = Math.min(lateMinY, snap.posY);
      lateMaxY = Math.max(lateMaxY, snap.posY);
    }
  }

  const finalSnap = engine.getTelemetrySnapshot();
  assert.ok(lateMinY > 0.15, `Overturned chassis sank underground: minY=${lateMinY}`);
  assert.ok(lateMaxY < 1.55, `Overturned chassis bounced excessively: maxY=${lateMaxY}`);
  assert.ok(
    lateMaxY - lateMinY < 0.18,
    `Overturned chassis did not settle calmly: span=${(lateMaxY - lateMinY).toFixed(3)}m`
  );
  assert.ok(finalSnap.speedMs < 0.9, `Expected overturned vehicle to slide to a halt, got ${finalSnap.speedMs} m/s`);
  assert.equal(finalSnap.isOverturned, true, 'Expected isOverturned telemetry flag after settling upside-down');

  engine.reset(0, 42, 0, 0);
  const restoredSnap = engine.getTelemetrySnapshot();
  assert.equal(restoredSnap.isOverturned, false);
  assert.ok(restoredSnap.posY > 0.4);
});

test('mechanical damage mode ON vs OFF affects impacts, steering pull, engine power, and repairs cleanly', () => {
  const engine = new VehiclePhysicsEngine();
  engine.setTrack(PRESET_MIXED_CIRCUIT);
  engine.resetToTrackStart();

  const mutable = engine as unknown as {
    pos: { x: number; y: number; z: number };
    vel: { x: number; y: number; z: number };
  };

  // 1. With damage OFF, violent guardrail crash produces zero damage (gp_s1 centerline x=-40, right guardrail x=-33.5)
  engine.setDamageEnabled(false);
  mutable.pos = { x: -34.5, y: 0.65, z: 15 };
  mutable.vel = { x: 16, y: 0, z: -12 };
  for (let i = 0; i < 30; i++) {
    engine.step(1 / 60, { throttle: 0.5, brake: 0, steer: 0, handbrake: false });
  }
  const offSnap = engine.getTelemetrySnapshot();
  assert.equal(offSnap.damage.enabled, false);
  assert.equal(offSnap.damage.overallHealthPct, 100);
  assert.equal(offSnap.damage.puncturedWheels.length, 0);
  assert.equal(offSnap.damage.frontAlignmentPullDeg, 0);

  // 2. With damage ON, violent guardrail hit damages engine, suspension alignment, and punctures corner wheel
  engine.resetToTrackStart();
  engine.setDamageEnabled(true);
  mutable.pos = { x: -34.5, y: 0.65, z: 15 };
  mutable.vel = { x: 16, y: 0, z: -12 };
  for (let i = 0; i < 30; i++) {
    engine.step(1 / 60, { throttle: 0.5, brake: 0, steer: 0, handbrake: false });
  }
  const dmgSnap = engine.getTelemetrySnapshot();
  assert.equal(dmgSnap.damage.enabled, true);
  assert.ok(dmgSnap.damage.overallHealthPct < 100, 'Expected overallHealthPct < 100 after crash');
  assert.ok(dmgSnap.damage.enginePowerPct < 100, `Expected enginePowerPct < 100, got ${dmgSnap.damage.enginePowerPct}`);
  assert.ok(dmgSnap.damage.suspensionHealthPct < 100, `Expected suspensionHealthPct < 100, got ${dmgSnap.damage.suspensionHealthPct}`);
  assert.ok(
    Math.abs(dmgSnap.damage.frontAlignmentPullDeg) >= 0.4,
    `Expected bent steering alignment pull, got ${dmgSnap.damage.frontAlignmentPullDeg}`
  );
  assert.ok(dmgSnap.damage.puncturedWheels.length >= 1, 'Expected at least 1 punctured wheel on high-speed corner impact');

  // 3. Driving straight with steer=0 pulls laterally due to alignment damage + tire drag
  engine.setTrack(null);
  mutable.pos = { x: 0, y: 0.65, z: 42 };
  mutable.vel = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60, { throttle: 0.7, brake: 0, steer: 0, handbrake: false });
  }
  const pullSnap = engine.getTelemetrySnapshot();
  assert.ok(
    Math.abs(pullSnap.posX) > 0.25,
    `Expected damaged alignment to pull car laterally even with steer=0, got posX=${pullSnap.posX}`
  );

  // 4. repairVehicle() restores 100% mechanical condition
  engine.repairVehicle();
  const repairedSnap = engine.getTelemetrySnapshot();
  assert.equal(repairedSnap.damage.overallHealthPct, 100);
  assert.equal(repairedSnap.damage.enginePowerPct, 100);
  assert.equal(repairedSnap.damage.suspensionHealthPct, 100);
  assert.equal(repairedSnap.damage.frontAlignmentPullDeg, 0);
  assert.equal(repairedSnap.damage.puncturedWheels.length, 0);
});

test('bridge piers and placed scenery objects (trees, rocks, cottages) act as solid rigid obstacles', () => {
  // Elevated bridge at +8m (`gp_br1` in PRESET_MIXED_CIRCUIT) has twin piers down to ground y=0
  const gpBr1 = PRESET_MIXED_CIRCUIT.blocks.find((b) => b.id === 'gp_br1')!;
  const midC = evalLocalCenterline(gpBr1, 0.25);
  const pierSideOffset = Math.min(midC.halfW - 1.5, 4.2);
  const pierWorld = localPointToWorld(gpBr1, midC.x + midC.rx * pierSideOffset, 0, midC.z + midC.rz * pierSideOffset);

  // Vehicle at ground level driving into pier collides solidly
  const groundHit = evaluateTrackObstacleCollisions(
    PRESET_MIXED_CIRCUIT,
    pierWorld.wx,
    0.55,
    pierWorld.wz,
    0.95,
    2.1,
    0,
    -1
  );
  assert.ok(groundHit !== null && groundHit.tag === 'pier', 'Expected solid collision against viaduct pier at ground level');

  // Vehicle driving atop the +8m bridge deck passes freely above pier top
  const deckHit = evaluateTrackObstacleCollisions(
    PRESET_MIXED_CIRCUIT,
    pierWorld.wx,
    8.55,
    pierWorld.wz,
    0.95,
    2.1,
    0,
    -1
  );
  assert.equal(deckHit, null, 'Vehicle atop +8m bridge must not collide with piers underneath');

  // Placed tree, rock, and cottage stop/rebound vehicle and trigger mechanical damage when enabled
  const obstacleTrack: CustomTrack = {
    id: 'test_obs',
    name: 'Test Obstacles',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'green_plains',
    blocks: [
      {
        id: 's0',
        type: 'start',
        entryX: 0,
        entryY: 0,
        entryZ: 20,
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
      { id: 't1', type: 'tree_single', x: 0, z: -12, yawRad: 0, scale: 1.0 },
      { id: 'c1', type: 'cottage', x: 25, z: -12, yawRad: 0, scale: 1.0 },
    ],
  };

  const engine = new VehiclePhysicsEngine();
  engine.setTrack(obstacleTrack);
  engine.setDamageEnabled(true);
  engine.reset(0, 0, 0, 0);
  const mutable = engine as unknown as {
    pos: { x: number; y: number; z: number };
    vel: { x: number; y: number; z: number };
  };
  mutable.pos = { x: 0, y: 0.55, z: -6 };
  mutable.vel = { x: 0, y: 0, z: -16 };

  for (let i = 0; i < 45; i++) {
    engine.step(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  }

  const afterTreeSnap = engine.getTelemetrySnapshot();
  assert.ok(
    afterTreeSnap.posZ > -11.5,
    `Vehicle must not pass through solid tree trunk at z=-12 (posZ=${afterTreeSnap.posZ.toFixed(2)})`
  );
  assert.ok(afterTreeSnap.damage.overallHealthPct < 100, 'Hitting solid tree with damage ON must inflict mechanical damage');

  // Cottage box collision check
  const boxHit = evaluateTrackObstacleCollisions(obstacleTrack, 25, 0.55, -10.5, 0.95, 2.2, 0, -1);
  assert.ok(boxHit !== null && boxHit.tag === 'building', 'Expected solid oriented box collision against cottage');
});

test('climbable hills, lake/river/coastal water depth & hydrodynamic drag, and dry bridge overpass work accurately', () => {
  const worldTrack: CustomTrack = {
    id: 'test_terrain_water',
    name: 'Test Terrain Water',
    updatedAt: 1,
    roadWidthM: 13,
    biome: 'lake_river',
    blocks: [
      {
        id: 'bridge_over_river',
        type: 'straight',
        entryX: BIOME_RIVER_CENTER_X,
        entryY: 4,
        entryZ: 10,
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
      { id: 'hill1', type: 'hill_gentle', x: 60, z: 0, yawRad: 0, scale: 1.0 },
      { id: 'pond1', type: 'lake_pond', x: 0, z: -40, yawRad: 0, scale: 1.0 },
    ],
  };

  // 1. Climbable hill height & normal match evalPlacedReliefAt
  const hillApex = getTrackTerrainSampleAt(worldTrack, 60, 0, 5.2, 5);
  const directApex = evalPlacedReliefAt(worldTrack.scenery![0], 60, 0);
  assert.ok(Math.abs(hillApex.height - directApex.height) < 1e-4 && hillApex.height > 4.5);

  // 2. River water depth at z=0: submerged at ground level, 0m atop the +4m bridge deck!
  const riverX = getBiomeRiverCenterXAtZ(0);
  assert.ok(getTrackWaterDepthAt(worldTrack, riverX, 0, 0.4) > 0.35);
  assert.equal(getTrackWaterDepthAt(worldTrack, BIOME_RIVER_CENTER_X, 0, 4.4), 0);

  // 3. Coastal island ocean depth outside shore vs dry island interior
  const islandTrack: CustomTrack = { ...worldTrack, biome: 'coastal_island', scenery: [] };
  assert.equal(getTrackWaterDepthAt(islandTrack, 0, 0, 0.5), 0);
  assert.ok(getTrackWaterDepthAt(islandTrack, COASTAL_ISLAND_SHORE_M + 10, 0, 0.4) > 0.5);

  // 4. Driving into lake_pond slows car strongly via hydrodynamic drag & populates splash telemetry
  const engine = new VehiclePhysicsEngine();
  engine.setTrack(worldTrack);
  engine.reset(0, 0, 0, 0);
  const mutable = engine as unknown as {
    pos: { x: number; y: number; z: number };
    vel: { x: number; y: number; z: number };
  };
  mutable.pos = { x: 0, y: 0.45, z: -40 };
  mutable.vel = { x: 0, y: 0, z: -22 };

  let peakSplash = 0;
  for (let i = 0; i < 60; i++) {
    engine.step(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
    const s = engine.getTelemetrySnapshot();
    peakSplash = Math.max(peakSplash, s.waterSplashIntensity);
  }
  const wetEndSnap = engine.getTelemetrySnapshot();
  assert.ok(peakSplash > 0.35, `Expected water splash intensity > 0.35 in lake_pond, got ${peakSplash}`);
  assert.ok(wetEndSnap.waterDepthM > 0.3, `Expected waterDepthM > 0.3, got ${wetEndSnap.waterDepthM}`);
  assert.ok(
    wetEndSnap.speedMs < 11.0,
    `Expected hydrodynamic drag to decelerate car strongly from 22 m/s, got ${wetEndSnap.speedMs.toFixed(1)} m/s`
  );
});

test('track JSON export & import preserves biome and scenery objects cleanly', () => {
  const src: CustomTrack = {
    id: 'test_scenery_json',
    name: 'Isola & Bosco',
    updatedAt: 1735000000000,
    roadWidthM: 13,
    biome: 'coastal_island',
    blocks: [PRESET_MIXED_CIRCUIT.blocks[0], PRESET_MIXED_CIRCUIT.blocks[1]],
    scenery: [
      { id: 'sc_a', type: 'pine_grove', x: 92, z: -45, yawRad: 1.25, scale: 1.3 },
      { id: 'sc_b', type: 'streetlamp', x: -55, z: 22, yawRad: Math.PI * 0.5, scale: 1.0 },
      { id: 'sc_c', type: 'lake_pond', x: 110, z: 80, yawRad: 0.4, scale: 1.1 },
    ],
  };

  const json = exportTrackToJson(src);
  const parsed = parseTrackFromJson(json);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.track);
  assert.equal(parsed.track!.biome, 'coastal_island');
  assert.equal(parsed.track!.scenery?.length, 3);
  assert.equal(parsed.track!.scenery?.[0].type, 'pine_grove');
  assert.ok(Math.abs((parsed.track!.scenery?.[0].scale ?? 0) - 1.3) < 1e-6);
  assert.equal(parsed.track!.scenery?.[1].type, 'streetlamp');
  assert.equal(parsed.track!.scenery?.[2].type, 'lake_pond');
});

test('suspension raycast never climbs vertical barriers and detects only low 6.5cm curbs and bridge shoulders', () => {
  const circuitStraight: CustomTrack = {
    id: 'test_curb_ray',
    name: 'Curb Raycast Separation',
    updatedAt: 1,
    roadWidthM: 13,
    barrierMode: 'circuit',
    blocks: [
      {
        id: 's0',
        type: 'straight',
        entryX: 0,
        entryY: 0,
        entryZ: 15,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
      {
        id: 'br0',
        type: 'straight',
        entryX: 40,
        entryY: 4,
        entryZ: 15,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
    ],
  };

  // On ground: at curb peak (6.5 + 0.19 = 6.69m), height is low beveled ~0.065m
  const curbPeak = getTrackTerrainSampleAt(circuitStraight, 6.69, 0, 0.5, 10);
  assert.ok(
    curbPeak.height > 0.04 && curbPeak.height <= 0.075,
    `Expected low beveled curb height (~0.065m), got ${curbPeak.height.toFixed(3)}m`
  );

  // At barrier face/outside (6.5 + 0.80 = 7.30m), wheel suspension raycast drops to ground (0m) — NEVER climbs 1.05m wall!
  const atWall = getTrackTerrainSampleAt(circuitStraight, 7.3, 0, 0.5, 10);
  assert.ok(
    atWall.height < 0.1,
    `Wheel suspension raycast must NEVER hit 1.05m vertical wall, got ${atWall.height.toFixed(3)}m`
  );

  // On +4m bridge: concrete shoulder supports wheel at 6.5 + 0.65 = 7.15m inside parapet
  const bridgeShoulder = getTrackTerrainSampleAt(circuitStraight, 40 + 7.15, 0, 4.5, 10);
  assert.ok(
    bridgeShoulder.height >= 3.95 && bridgeShoulder.height <= 4.15,
    `Expected +4m bridge shoulder support inside parapet, got ${bridgeShoulder.height.toFixed(3)}m`
  );
});

test('high-speed 120+ km/h oblique barrier scraping glides horizontally without flipping (Sportiva & Camion)', () => {
  const wallTrack: CustomTrack = {
    id: 'test_scrape',
    name: 'High Speed Barrier Scrape',
    updatedAt: 1,
    roadWidthM: 13,
    barrierMode: 'circuit',
    blocks: [
      {
        id: 's0',
        type: 'straight_long',
        entryX: 0,
        entryY: 0,
        entryZ: 10,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
      {
        id: 's1',
        type: 'straight_long',
        entryX: 0,
        entryY: 0,
        entryZ: -30,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
    ],
  };

  for (const bodyType of ['sportiva', 'camion'] as const) {
    const setup = createSetupFromBodyType(bodyType);
    const engine = new VehiclePhysicsEngine();
    engine.setVehicleSetup(setup);
    engine.setTrack(wallTrack);
    engine.setDamageEnabled(true);
    engine.reset(0, 0, 0, 0);

    // Verify hull collision helper detects penetration past barrier face (6.5 + 0.72 = 7.22m)
    const hullCheck = evaluateTrackBarrierHullCollision(wallTrack, 6.6, 0.5, 0, 1.0, 2.0, 2.0, 0, -1);
    assert.ok(hullCheck !== null && hullCheck.normalX < -0.9, 'Hull check should detect right barrier inward normal');

    // Launch at 130 km/h (36.1 m/s) obliquely (~14 degrees) into the right barrier
    const mutable = engine as unknown as {
      pos: { x: number; y: number; z: number };
      vel: { x: number; y: number; z: number };
    };
    mutable.pos.x = 4.5;
    mutable.pos.z = 0;
    mutable.vel = { x: 8.8, y: 0, z: -35.0 };

    let minUpY = 1;
    let maxPosY = 0;
    let maxPosX = 0;
    for (let i = 0; i < 120; i++) {
      engine.step(1 / 120, { throttle: 0.35, brake: 0, steer: 0, handbrake: false });
      const snap = engine.getTelemetrySnapshot();
      const upY = Math.cos(snap.rollRad) * Math.cos(snap.pitchRad);
      minUpY = Math.min(minUpY, upY);
      maxPosY = Math.max(maxPosY, snap.posY);
      maxPosX = Math.max(maxPosX, snap.posX);
    }

    const endSnap = engine.getTelemetrySnapshot();
    assert.ok(
      minUpY > 0.8,
      `${bodyType}: Must stay upright during 130 km/h barrier scrape (minUpY=${minUpY.toFixed(3)})`
    );
    assert.ok(
      maxPosY < 1.35,
      `${bodyType}: Must not launch vertically off barrier (maxPosY=${maxPosY.toFixed(2)}m)`
    );
    assert.ok(
      maxPosX < 7.45,
      `${bodyType}: Must stay contained inside right barrier (maxPosX=${maxPosX.toFixed(2)}m)`
    );
    assert.ok(
      endSnap.speedMs > 18.0,
      `${bodyType}: Low barrier sliding friction (~0.08) should glide without dead-stopping (speedMs=${endSnap.speedMs.toFixed(1)})`
    );
    assert.ok(
      endSnap.damage.overallHealthPct < 100,
      `${bodyType}: High-speed barrier impact with damage ON must register mechanical damage`
    );
  }
});

test('Pista vs Strada Normale barrier rules, per-block overrides, and JSON round-trip work accurately', () => {
  const sampleBlocks: TrackBlock[] = [
    {
      id: 'st_ground',
      type: 'straight',
      entryX: 0,
      entryY: 0,
      entryZ: 20,
      entryYawRad: 0,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: 13,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
    },
    {
      id: 'curve_r',
      type: 'curve_wide',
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
    },
    {
      id: 'chic',
      type: 'chicane_s',
      entryX: 40,
      entryY: 0,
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
      id: 'bridge_s',
      type: 'straight',
      entryX: 80,
      entryY: 4,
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
      id: 'forced_on',
      type: 'straight',
      entryX: 120,
      entryY: 0,
      entryZ: 0,
      entryYawRad: 0,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: 13,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
      barrierOverride: 'on',
    },
    {
      id: 'forced_off',
      type: 'curve_tight',
      entryX: 160,
      entryY: 0,
      entryZ: 0,
      entryYawRad: 0,
      mirror: false,
      roadWidthM: 13,
      entryWidthM: 13,
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      hasCurbs: true,
      barrierOverride: 'off',
    },
  ];

  // 1. Pista (Circuito) mode: curbs + 1.05m circuit walls everywhere unless forced OFF
  const circuitSpecSt = getBlockBarrierSpec({ barrierMode: 'circuit' }, sampleBlocks[0]);
  assert.equal(circuitSpecSt.hasCurbs, true);
  assert.equal(circuitSpecSt.leftBarrier, true);
  assert.equal(circuitSpecSt.rightBarrier, true);
  assert.equal(circuitSpecSt.barrierHeightM, 1.05);
  assert.equal(circuitSpecSt.barrierStyle, 'circuit_wall');

  // 2. Strada Normale ('road') mode:
  // - Ground straight: NO curbs, NO barriers
  const roadSt = getBlockBarrierSpec({ barrierMode: 'road' }, sampleBlocks[0]);
  assert.equal(roadSt.hasCurbs, false);
  assert.equal(roadSt.leftBarrier, false);
  assert.equal(roadSt.rightBarrier, false);

  // - Right-turning curve (mirror=false): outer exposed edge is LEFT (-1) only, 0.80m steel rail
  const roadCurve = getBlockBarrierSpec({ barrierMode: 'road' }, sampleBlocks[1]);
  assert.equal(roadCurve.hasCurbs, false);
  assert.equal(roadCurve.leftBarrier, true);
  assert.equal(roadCurve.rightBarrier, false);
  assert.equal(roadCurve.barrierHeightM, 0.8);
  assert.equal(roadCurve.barrierStyle, 'road_guardrail');

  // - Chicane S: rails on both sides
  const roadChic = getBlockBarrierSpec({ barrierMode: 'road' }, sampleBlocks[2]);
  assert.equal(roadChic.leftBarrier, true);
  assert.equal(roadChic.rightBarrier, true);

  // - Elevated bridge: 1.00m bridge parapets on both sides
  const roadBridge = getBlockBarrierSpec({ barrierMode: 'road' }, sampleBlocks[3]);
  assert.equal(roadBridge.hasCurbs, false);
  assert.equal(roadBridge.leftBarrier, true);
  assert.equal(roadBridge.rightBarrier, true);
  assert.equal(roadBridge.barrierHeightM, 1.0);
  assert.equal(roadBridge.barrierStyle, 'road_bridge');

  // - Per-block overrides ('on' / 'off')
  const roadForcedOn = getBlockBarrierSpec({ barrierMode: 'road' }, sampleBlocks[4]);
  assert.equal(roadForcedOn.leftBarrier, true);
  assert.equal(roadForcedOn.rightBarrier, true);
  const roadForcedOff = getBlockBarrierSpec({ barrierMode: 'road' }, sampleBlocks[5]);
  assert.equal(roadForcedOff.leftBarrier, false);
  assert.equal(roadForcedOff.rightBarrier, false);

  // 3. JSON round-trip preserves barrierMode and per-block barrierOverride
  const roadTrack: CustomTrack = {
    id: 'test_road_json',
    name: 'Strada Montana',
    updatedAt: 1736000000000,
    roadWidthM: 13,
    biome: 'alpine_valley',
    barrierMode: 'road',
    blocks: sampleBlocks,
    scenery: [],
  };
  const parsed = parseTrackFromJson(exportTrackToJson(roadTrack));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.track?.barrierMode, 'road');
  assert.equal(parsed.track?.blocks[4].barrierOverride, 'on');
  assert.equal(parsed.track?.blocks[5].barrierOverride, 'off');
});

test('Surgical calibration: 60-130 km/h dry-asphalt full steering with ESP ON corners cleanly, sustains gLateral, and avoids spinout', () => {
  for (const bodyType of ['utilitaria', 'sportiva'] as const) {
    for (const speedKmh of [60, 90, 130] as const) {
      const speedMs = speedKmh / 3.6;
      const setup = createSetupFromBodyType(bodyType, {
        aids: { abs: true, tcs: true, esp: true },
      });
      const eng = new VehiclePhysicsEngine();
      eng.setSurfaceConfig({ levels: { ...DEFAULT_SURFACE_LEVELS }, globalOverride: 'dry_asphalt' });
      eng.setVehicleSetup(setup);
      eng.reset(0, 80, 0);
      eng.vel.z = -speedMs;
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
        (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = speedMs / r;
      }

      let maxCentripetalG = 0;
      let minSteadyGLat = 99;
      let maxAbsSlipAngleDeg = 0;
      let minRearWheelRatio = 1;
      let sawFalseEsp = false;
      for (let i = 0; i < 360; i++) {
        eng.step(1 / 120, { throttle: 0.40, brake: 0, steer: 1.0, handbrake: false });
        const snap = eng.getTelemetrySnapshot();
        const centripetalG = (Math.abs(eng.angVel.y) * snap.speedMs) / 9.81;
        maxCentripetalG = Math.max(maxCentripetalG, centripetalG);
        if (i >= 120) {
          minSteadyGLat = Math.min(minSteadyGLat, Math.abs(snap.gLateral));
        }
        if (speedKmh <= 90 && snap.espActive) sawFalseEsp = true;
        maxAbsSlipAngleDeg = Math.max(
          maxAbsSlipAngleDeg,
          snap.wheels.RL.slipAngleDeg,
          snap.wheels.RR.slipAngleDeg
        );
        const expectedOmega = Math.max(1, snap.speedMs / r);
        minRearWheelRatio = Math.min(
          minRearWheelRatio,
          snap.wheels.RL.omegaRadS / expectedOmega,
          snap.wheels.RR.omegaRadS / expectedOmega
        );
      }

      assert.ok(
        maxCentripetalG >= 0.75,
        `${bodyType} @ ${speedKmh} km/h must corner briskly (>=0.75g), got ${maxCentripetalG.toFixed(2)}g`
      );
      assert.ok(
        minSteadyGLat >= 0.75,
        `${bodyType} @ ${speedKmh} km/h telemetry gLateral must stay >=0.75g in steady turn (no drop to 0), got ${minSteadyGLat.toFixed(2)}g`
      );
      assert.equal(
        sawFalseEsp,
        false,
        `${bodyType} @ ${speedKmh} km/h dry cornering must NOT falsely trigger ESP`
      );
      assert.ok(
        maxAbsSlipAngleDeg < 13.5,
        `${bodyType} @ ${speedKmh} km/h with ESP ON must NOT spin into drift, got rear slip ${maxAbsSlipAngleDeg.toFixed(1)}°`
      );
      assert.ok(
        minRearWheelRatio > 0.65,
        `${bodyType} @ ${speedKmh} km/h ESP must NOT lock inner rear wheel, got min ratio ${minRearWheelRatio.toFixed(2)}`
      );
    }
  }
});

test('Surgical calibration: kinematic safeSteer (+0.135 rad) caps 60/90 km/h angle while preserving <=25 km/h lock & dry_asphalt mu', () => {
  assert.equal(SURFACE_CATALOG.dry_asphalt.levels[1].peakGripMu, 0.98);
  assert.equal(SURFACE_CATALOG.dry_asphalt.levels[2].peakGripMu, 1.08);
  assert.equal(SURFACE_CATALOG.dry_asphalt.levels[3].peakGripMu, 1.18);
  assert.equal(SURFACE_CATALOG.dry_asphalt.levels[1].lateralGripRatio, 1.0);
  assert.equal(SURFACE_CATALOG.dry_asphalt.levels[2].lateralGripRatio, 1.0);
  assert.equal(SURFACE_CATALOG.dry_asphalt.levels[3].lateralGripRatio, 1.0);

  const measureSteerDeg = (speedKmh: number) => {
    const eng = new VehiclePhysicsEngine();
    eng.reset(0, 42, 0);
    const speedMs = speedKmh / 3.6;
    eng.vel.z = -speedMs;
    for (let i = 0; i < 240; i++) {
      eng.step(1 / 120, { throttle: 0.1, brake: 0, steer: 1, handbrake: false });
      eng.vel.z = -speedMs;
      eng.vel.x = 0;
    }
    return (Math.abs(eng.getTelemetrySnapshot().frontSteerAngleRad) * 180) / Math.PI;
  };

  const lowDeg = measureSteerDeg(18);
  const midDeg = measureSteerDeg(60);
  const highDeg = measureSteerDeg(90);

  assert.ok(lowDeg >= 30 && lowDeg <= 36, `<=25 km/h maneuver steer should stay ~33°, got ${lowDeg.toFixed(1)}°`);
  assert.ok(midDeg >= 11.0 && midDeg <= 16.0, `60 km/h safe steer should stay ~12.5-15°, got ${midDeg.toFixed(1)}°`);
  assert.ok(highDeg >= 8.0 && highDeg <= 12.5, `90 km/h safe steer should stay ~9-11.5°, got ${highDeg.toFixed(1)}°`);
});

test('Surgical calibration: gentle launchClutchAdd on light throttle & strong TCS antispin on Utilitaria', () => {
  const utilSetup = createSetupFromBodyType('utilitaria', {
    aids: { abs: true, tcs: true, esp: true },
  });
  const engLight = new VehiclePhysicsEngine();
  engLight.setVehicleSetup(utilSetup);
  engLight.reset(0, 42, 0);
  for (let i = 0; i < 60; i++) {
    engLight.step(1 / 120, { throttle: 0.25, brake: 0, steer: 0, handbrake: false });
  }
  const lightSnap = engLight.getTelemetrySnapshot();
  assert.ok(
    lightSnap.rpm < 1550,
    `Light 25% throttle launch should stay smooth below 1550 RPM, got ${lightSnap.rpm} RPM`
  );

  const runWetLaunch = (tcs: boolean) => {
    const s = createSetupFromBodyType('utilitaria', {
      powerHp: 130,
      drivetrain: 'FWD',
      aids: { abs: true, tcs, esp: true },
    });
    const eng = new VehiclePhysicsEngine();
    eng.setSurfaceConfig({
      levels: { ...DEFAULT_SURFACE_LEVELS, wet_asphalt: 2 },
      globalOverride: 'wet_asphalt',
    });
    eng.setVehicleSetup(s);
    eng.reset(0, 42, 0);
    let peakFrontSlip = 0;
    let sawTcs = false;
    for (let i = 0; i < 180; i++) {
      eng.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      const snap = eng.getTelemetrySnapshot();
      peakFrontSlip = Math.max(peakFrontSlip, Math.abs(snap.wheels.FL.slipRatio));
      if (snap.tcsActive) sawTcs = true;
    }
    return { peakFrontSlip, sawTcs };
  };

  const withTcs = runWetLaunch(true);
  const noTcs = runWetLaunch(false);
  assert.equal(withTcs.sawTcs, true, 'TCS must activate on wet Utilitaria WOT launch');
  assert.ok(
    withTcs.peakFrontSlip < noTcs.peakFrontSlip * 0.65,
    `TCS ON must curb Utilitaria wheelspin cleanly: withTcs=${withTcs.peakFrontSlip.toFixed(2)} vs noTcs=${noTcs.peakFrontSlip.toFixed(2)}`
  );
});

test('Surgical calibration: street tire builds crisp lateral grip by 2-4 deg, peaks ~6.5-8 deg, and keeps softened fy floor under spin', () => {
  const dry2 = SURFACE_CATALOG.dry_asphalt.levels[2];
  const lateralAtDeg = (deg: number, wheelLinearSpeedMs = 20) =>
    Math.abs(
      solveTireForces({
        normalLoadN: 3500,
        longitudinalVelMs: 20,
        lateralVelMs: -20 * Math.tan((deg * Math.PI) / 180),
        wheelLinearSpeedMs,
        surface: dry2,
        handbrakeFactor: 0,
        tireCompound: 'street',
      }).forceLateralN
    );

  const fy3_5 = lateralAtDeg(3.5);
  const fy7 = lateralAtDeg(7.0);
  const fy14 = lateralAtDeg(14.0);
  assert.ok(fy3_5 > fy7 * 0.85, `3.5° slip should already generate crisp turn-in bite (${fy3_5.toFixed(0)}N vs peak ${fy7.toFixed(0)}N)`);
  assert.ok(fy7 >= fy14, `Lateral peak should sit around ~6.5-8° (${fy7.toFixed(0)}N >= 14° ${fy14.toFixed(0)}N)`);

  const fySpin = lateralAtDeg(6.0, 36);
  const fyCalm = lateralAtDeg(6.0, 20);
  assert.ok(
    fySpin > fyCalm * 0.28 && fySpin < fyCalm * 0.85,
    `Lateral force under moderate longitudinal spin should soften gracefully (${fySpin.toFixed(0)}N vs calm ${fyCalm.toFixed(0)}N)`
  );
});

test('Phase 6A: Garage 5 categories (17 vehicles), Create-from-Scratch baseline, setupSignature & Formula/Microcar physics', () => {
  assert.equal(GARAGE_CATEGORIES.length, 5);
  assert.ok(GARAGE_CATALOG.length >= 16);
  for (const cat of GARAGE_CATEGORIES) {
    assert.ok(
      GARAGE_CATALOG.some((g) => g.category === cat.id),
      `Category ${cat.id} must have at least one vehicle`
    );
  }

  // Every Garage catalog vehicle builds valid engineering specs & initializes cleanly in physics engine
  const engCheck = new VehiclePhysicsEngine();
  for (const item of GARAGE_CATALOG) {
    const est = computeVehicleEngineeringEstimate(item.setup);
    assert.ok(est.massBreakdown.totalMassKg >= 420 && est.massBreakdown.totalMassKg <= 8500);
    assert.ok(est.estimatedTopSpeedKmh >= 40);
    engCheck.setVehicleSetup(item.setup);
    engCheck.reset(0, 60, 0);
    engCheck.step(1 / 120, { throttle: 0.4, brake: 0, steer: 0, handbrake: false });
    const snap = engCheck.getTelemetrySnapshot();
    assert.ok(Number.isFinite(snap.posY) && snap.allWheels.length === item.setup.axleCount * 2);
  }

  // Microcar EV 8 CV: light mass (~460-540 kg), gentle speed, stable acceleration
  const microcar = GARAGE_CATALOG.find((g) => g.id === 'microcar_ev_ami')!;
  assert.equal(microcar.setup.powerHp, 8);
  assert.ok(
    microcar.setup.massKg >= 440 && microcar.setup.massKg <= 560,
    `Microcar EV mass ${microcar.setup.massKg} kg should sit around ~470-530 kg`
  );

  // Formula 1 GP 1050 CV: accelerates past 280 km/h, huge ground-effect downforce (>1500 kg), corners >2.6g cleanly without bottoming or spinout
  const f1 = GARAGE_CATALOG.find((g) => g.id === 'formula_uno_gp')!;
  assert.equal(f1.setup.aeroLevel, 'formula');
  assert.equal(f1.setup.bodyShape.bodyVariant, 'formula');
  assert.ok(AERO_PROFILES.formula.downforceFrontClA + AERO_PROFILES.formula.downforceRearClA > 3.5);

  const f1Est = computeVehicleEngineeringEstimate(f1.setup);
  assert.ok(f1Est.estimatedTopSpeedKmh >= 310, `F1 estimated top speed (${f1Est.estimatedTopSpeedKmh} km/h) must exceed 310 km/h`);

  const engF1 = new VehiclePhysicsEngine();
  engF1.setSurfaceConfig({
    levels: { ...DEFAULT_SURFACE_LEVELS, dry_asphalt: 2 },
    globalOverride: 'dry_asphalt',
  });
  engF1.setVehicleSetup(f1.setup);
  engF1.reset(0, 120, 0);
  const f1Radius = f1Est.wheelRadiusM;
  const v290 = 290 / 3.6;
  engF1.vel.z = -v290;
  engF1.gear = 6;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (engF1 as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = v290 / f1Radius;
  }

  let peakLatG = 0;
  let peakDownforceKg = 0;
  let maxSuspComp = 0;
  for (let i = 0; i < 180; i++) {
    engF1.step(1 / 120, { throttle: 0.9, brake: 0, steer: 0.72, handbrake: false });
    const snap = engF1.getTelemetrySnapshot();
    peakLatG = Math.max(peakLatG, Math.abs(snap.gLateral));
    peakDownforceKg = Math.max(peakDownforceKg, snap.aeroDownforceKg);
    for (const w of snap.allWheels) {
      maxSuspComp = Math.max(maxSuspComp, w.suspensionCompression);
    }
  }
  const f1EndSnap = engF1.getTelemetrySnapshot();
  assert.ok(peakDownforceKg > 1500, `F1 at ~290 km/h must generate >1500 kg aero downforce, got ${peakDownforceKg} kg`);
  assert.ok(peakLatG >= 2.5, `F1 high-speed cornering must exceed 2.5g lateral, got ${peakLatG.toFixed(2)}g`);
  assert.ok(maxSuspComp < 0.96, `F1 progressive heave packers must prevent bottoming out, maxComp=${maxSuspComp.toFixed(3)}`);
  assert.ok(f1EndSnap.speedKmh > 220, `F1 must sustain high cornering speed without ESP brake-spinout, got ${f1EndSnap.speedKmh.toFixed(1)} km/h`);

  // Preset baseline helper & setupSignature differentiates bodyVariant
  const f1Base = getPresetBaselineForSetup({ ...f1.setup, powerHp: 800 });
  assert.equal(f1Base.powerHp, 1020);
  const scratchBase = getPresetBaselineForSetup({ ...CREATE_FROM_SCRATCH_BASE, powerHp: 500 });
  assert.equal(scratchBase.powerHp, CREATE_FROM_SCRATCH_BASE.powerHp);

  const sigStandard = computeSetupSignature(f1.setup);
  const sigProto = computeSetupSignature({
    ...f1.setup,
    bodyShape: { ...f1.setup.bodyShape, bodyVariant: 'prototype' },
  });
  assert.notEqual(sigStandard, sigProto, 'setupSignature must include bodyVariant');
});

test('Phase 6B: Exact 36 Garage vehicles (14+7+7+4+4), real PARAMETER_HELP docs, and vehicle bench calibration', () => {
  assert.equal(GARAGE_CATALOG.length, 36);
  const countsByCategory = Object.fromEntries(
    GARAGE_CATEGORIES.map((c) => [
      c.id,
      GARAGE_CATALOG.filter((g) => g.category === c.id).length,
    ])
  );
  assert.deepEqual(countsByCategory, {
    reali: 14,
    elettriche: 7,
    epoca: 7,
    prototipi: 4,
    esperimenti: 4,
  });

  // PARAMETER_HELP must have real non-placeholder Italian documentation for every single key
  const docEntries = Object.entries(PARAMETER_HELP);
  assert.ok(docEntries.length >= 36);
  for (const [key, doc] of docEntries) {
    assert.ok(doc.title.trim().length > 3, `Missing title for ${key}`);
    assert.ok(doc.what.trim().length > 15, `Missing real 'what' description for ${key}`);
    assert.ok(doc.effect.trim().length > 15, `Missing real 'effect' description for ${key}`);
    assert.ok(doc.example.trim().length > 10, `Missing real 'example' description for ${key}`);
  }

  // Bench-test key diverse vehicles across the 34-vehicle catalog
  const ami = GARAGE_CATALOG.find((g) => g.id === 'microcar_ev_ami')!;
  const amiReport = runVehicleTrackBenchTest(ami.setup);
  assert.ok(amiReport.passed, `Ami bench test failed: ${amiReport.anomalies.join(' | ')}`);
  assert.ok(
    amiReport.topSpeedKmh >= 42 && amiReport.topSpeedKmh <= 56,
    `Ami top speed ${amiReport.topSpeedKmh.toFixed(1)} km/h must stay capped ~45-50 km/h`
  );

  const f12000 = GARAGE_CATALOG.find((g) => g.id === 'f1_2000_v10')!;
  const f12000Report = runVehicleTrackBenchTest(f12000.setup);
  assert.ok(f12000Report.passed, `F1 2000 V10 bench test failed: ${f12000Report.anomalies.join(' | ')}`);
  assert.ok(
    f12000Report.peakRpmReached >= 18500,
    `F1 2000 V10 peak RPM (${f12000Report.peakRpmReached}) must rev toward 20,000 RPM`
  );
  assert.ok(
    f12000Report.topSpeedKmh >= 310,
    `F1 2000 V10 top speed (${f12000Report.topSpeedKmh.toFixed(1)} km/h) must exceed 310 km/h`
  );

  const feGen3 = GARAGE_CATALOG.find((g) => g.id === 'formula_e_gen3_evo')!;
  const feGen3Report = runVehicleTrackBenchTest(feGen3.setup);
  assert.ok(feGen3Report.passed, `FE Gen3 Evo bench test failed: ${feGen3Report.anomalies.join(' | ')}`);
  assert.ok(
    feGen3Report.topSpeedKmh >= 290,
    `FE Gen3 Evo top speed (${feGen3Report.topSpeedKmh.toFixed(1)} km/h) must exceed 290 km/h`
  );

  const lmh = GARAGE_CATALOG.find((g) => g.id === 'lemans_hypercar_lmh')!;
  const lmhReport = runVehicleTrackBenchTest(lmh.setup);
  assert.ok(lmhReport.passed, `LMH Hypercar bench test failed: ${lmhReport.anomalies.join(' | ')}`);
  assert.ok(
    lmhReport.topSpeedKmh >= 315,
    `LMH Hypercar top speed (${lmhReport.topSpeedKmh.toFixed(1)} km/h) must exceed 315 km/h`
  );

  const f150 = GARAGE_CATALOG.find((g) => g.id === 'f1_1950')!;
  const f150Report = runVehicleTrackBenchTest(f150.setup);
  assert.ok(f150Report.passed, `F1 1950 bench test failed: ${f150Report.anomalies.join(' | ')}`);

  const dakar = GARAGE_CATALOG.find((g) => g.id === 'exp_camion_dakar')!;
  const dakarReport = runVehicleTrackBenchTest(dakar.setup);
  assert.ok(dakarReport.passed, `Dakar 6x6 bench test failed: ${dakarReport.anomalies.join(' | ')}`);
});

test('Phase 7: Road petrol redlines (6400 RPM), 3-mode transmission (Eco/Standard/Sport), rightInPlace, and minimapModel', () => {
  // 1. Differentiate naturally-aspirated road petrol redline (~6400 RPM) from pure sports/racing cars (8200+ RPM)
  const fiat500 = GARAGE_CATALOG.find((g) => g.id === 'seg_a_city_car')!;
  const utilitariaNa = createSetupFromBodyType('utilitaria');
  const suvNa = createSetupFromBodyType('suv', { engineType: 'petrol' });
  const furgoneNa = createSetupFromBodyType('furgone', { engineType: 'petrol' });
  const multiplaPetrol = {
    ...GARAGE_CATALOG.find((g) => g.id === 'monovolume_multipla')!.setup,
    engineType: 'petrol' as const,
  };
  const sportiva = GARAGE_CATALOG.find((g) => g.id === 'sportiva_rwd')!;
  const f170 = GARAGE_CATALOG.find((g) => g.id === 'f1_1970')!;

  assert.equal(resolveEffectivePowertrain(fiat500.setup).redlineRpm, 6400);
  assert.equal(resolveEffectivePowertrain(utilitariaNa).redlineRpm, 6400);
  assert.equal(resolveEffectivePowertrain(suvNa).redlineRpm, 6400);
  assert.equal(resolveEffectivePowertrain(furgoneNa).redlineRpm, 6400);
  assert.equal(resolveEffectivePowertrain(multiplaPetrol).redlineRpm, 6400);
  assert.ok(resolveEffectivePowertrain(sportiva.setup).redlineRpm >= 8200);
  assert.ok(resolveEffectivePowertrain(f170.setup).redlineRpm >= 8200);

  // 2. Live Fiat 500 acceleration run: Standard 2nd -> 3rd happens between 55 and 68 km/h
  const measure2to3SpeedKmh = (mode: 'eco' | 'standard' | 'sport', throttle = 0.85) => {
    const engine = new VehiclePhysicsEngine();
    engine.setVehicleSetup({ ...fiat500.setup, shiftMode: mode });
    engine.reset(0, 150, 0, 0);
    let prevGear = 1;
    let peakRpm = 0;
    for (let i = 0; i < 60 * 18; i += 1) {
      engine.step(1 / 60, { throttle, brake: 0, steer: 0, handbrake: false });
      const snap = engine.getTelemetrySnapshot();
      peakRpm = Math.max(peakRpm, snap.rpm);
      if (prevGear === 2 && snap.gear === 3) {
        return { shift2to3Kmh: snap.speedKmh, peakRpm };
      }
      prevGear = snap.gear;
    }
    return { shift2to3Kmh: -1, peakRpm };
  };

  const ecoRun = measure2to3SpeedKmh('eco', 0.85);
  const stdRun = measure2to3SpeedKmh('standard', 0.85);
  const sptRun = measure2to3SpeedKmh('sport', 1.0);

  assert.ok(
    stdRun.shift2to3Kmh >= 55 && stdRun.shift2to3Kmh <= 68,
    `Fiat 500 Standard 2->3 shift speed (${stdRun.shift2to3Kmh.toFixed(1)} km/h) must stay in 55-68 km/h`
  );
  assert.ok(
    ecoRun.shift2to3Kmh > 0 && ecoRun.shift2to3Kmh < stdRun.shift2to3Kmh,
    `Eco mode must shift 2->3 earlier (${ecoRun.shift2to3Kmh.toFixed(1)}) than Standard (${stdRun.shift2to3Kmh.toFixed(1)})`
  );
  assert.ok(
    sptRun.shift2to3Kmh > stdRun.shift2to3Kmh && sptRun.peakRpm >= 6400 * 0.90,
    `Sport mode must stretch near 92% redline (peak=${sptRun.peakRpm}, 2->3=${sptRun.shift2to3Kmh.toFixed(1)})`
  );

  // 3. Direct computeAutomaticShiftDecision invariants (diesel Eco, petrol Eco, 2->1 lock > 18 km/h)
  const ecoPetrolShift = computeAutomaticShiftDecision({
    setup: { ...fiat500.setup, shiftMode: 'eco' },
    currentGear: 2,
    wheelCheckRpm: 2750,
    speedKmh: 40,
    throttle: 0.4,
    brake: 0,
    cooldownRemainingSec: 0,
  });
  assert.equal(ecoPetrolShift.nextGear, 3, 'Eco petrol must upshift early around 2400-2800 RPM');

  const dieselSetup = createSetupFromBodyType('utilitaria', {
    engineType: 'diesel',
    shiftMode: 'eco',
  });
  const ecoDieselShift = computeAutomaticShiftDecision({
    setup: dieselSetup,
    currentGear: 2,
    wheelCheckRpm: 2050,
    speedKmh: 36,
    throttle: 0.35,
    brake: 0,
    cooldownRemainingSec: 0,
  });
  assert.equal(ecoDieselShift.nextGear, 3, 'Eco diesel must upshift early around 1800-2100 RPM');

  const blockedDownshift = computeAutomaticShiftDecision({
    setup: { ...fiat500.setup, shiftMode: 'standard' },
    currentGear: 2,
    wheelCheckRpm: 1550,
    speedKmh: 24,
    throttle: 0.2,
    brake: 0,
    cooldownRemainingSec: 0,
  });
  assert.equal(blockedDownshift.nextGear, 2, 'Standard mode must never downshift 2->1 above 18 km/h');

  // 4. rightInPlace recovers overturned vehicle cleanly at exact XZ while keeping yaw & fuel/damage
  const rightEngine = new VehiclePhysicsEngine();
  rightEngine.setDamageEnabled(true);
  rightEngine.reset(28, -45, 0.9, 0);
  const mutable = rightEngine as unknown as {
    pos: { x: number; y: number; z: number };
    quat: { x: number; y: number; z: number; w: number };
    fuelRemainingUnits: number;
  };
  mutable.fuelRemainingUnits = 21.5;
  // Flip upside-down around local roll=PI while preserving heading yaw=0.9: qYaw * qRollPi
  mutable.pos = { x: 28, y: 0.75, z: -45 };
  mutable.quat = { x: Math.sin(0.45), y: 0, z: Math.cos(0.45), w: 0 };
  for (let i = 0; i < 60; i++) {
    rightEngine.step(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  }
  const beforeRight = rightEngine.getTelemetrySnapshot();
  assert.equal(beforeRight.isOverturned, true);

  rightEngine.rightInPlace();
  const afterRight = rightEngine.getTelemetrySnapshot();
  assert.equal(afterRight.isOverturned, false, 'rightInPlace must restore vehicle upright');
  assert.ok(
    Math.hypot(afterRight.posX - beforeRight.posX, afterRight.posZ - beforeRight.posZ) < 0.2,
    `rightInPlace must keep exact XZ location (${beforeRight.posX.toFixed(1)}, ${beforeRight.posZ.toFixed(1)} -> ${afterRight.posX.toFixed(1)}, ${afterRight.posZ.toFixed(1)})`
  );
  assert.ok(
    Math.abs(afterRight.yawRad - 0.9) < 0.15,
    `rightInPlace must preserve heading yaw (~0.9 rad, got ${afterRight.yawRad.toFixed(2)})`
  );
  assert.ok(
    Math.abs(afterRight.fuelRemainingUnits - 21.5) < 0.1,
    `rightInPlace must not refill fuel (got ${afterRight.fuelRemainingUnits})`
  );

  // 5. minimapModel geometry and projection accuracy
  const pgData = getProvingGroundMinimapData();
  assert.equal(pgData.zones.length, 6);
  assert.equal(pgData.ramps.length, 2);

  const trackGeom = buildTrackMinimapGeometry(PRESET_MIXED_CIRCUIT);
  assert.ok(trackGeom.points.length > 30);
  assert.ok(trackGeom.startFinish !== null);
  const proj = computeMinimapProjection(trackGeom.bounds, 148, 148, 12);
  const pNorth = projectWorldPointToMinimap(proj, 0, trackGeom.bounds.minZ);
  const pSouth = projectWorldPointToMinimap(proj, 0, trackGeom.bounds.maxZ);
  assert.ok(pNorth.y < pSouth.y, 'North (-Z) must project above South (+Z) on minimap canvas');
});

test('Mechanical realism audit: HP curve accuracy, factory gearing, zero shift hunting, lift-off gear hold, engine braking & fuel cutoff', () => {
  // 1. All 5 engine torque curves peak within ±6% of rated HP at full boost
  for (const eng of ['petrol', 'petrol_turbo', 'diesel', 'diesel_na', 'electric'] as const) {
    const spec = ENGINE_SPECS[eng];
    let peakHp = 0;
    for (let rpm = 500; rpm <= spec.redlineRpm; rpm += 50) {
      const nm = computeEngineTorqueNm(eng, 200, rpm, spec.maxBoostBar);
      peakHp = Math.max(peakHp, (nm * rpm) / 7023.5);
    }
    assert.ok(
      peakHp >= 190 && peakHp <= 212,
      `Engine ${eng} peak HP (${peakHp.toFixed(1)}) must stay within ±6% of rated 200 CV`
    );
  }

  // 2. Road petrol turbo gets realistic 6500 RPM redline & city cars have realistic 2nd gear <= 95 km/h
  const hyundaiI20 = GARAGE_CATALOG.find((g) => g.id === 'utilitaria_fwd')!;
  const fiat500 = GARAGE_CATALOG.find((g) => g.id === 'seg_a_city_car')!;
  const golfTdi = GARAGE_CATALOG.find((g) => g.id === 'seg_c_compatta_diesel')!;
  assert.equal(resolveEffectivePowertrain(hyundaiI20.setup).redlineRpm, 6500);

  for (const car of [hyundaiI20, fiat500, golfTdi]) {
    const pt = resolveEffectivePowertrain(car.setup);
    const est = computeVehicleEngineeringEstimate(car.setup);
    const g2Kmh =
      (pt.redlineRpm / (getGearRatiosForSetup(car.setup)[2] * pt.effectiveFinalDrive)) *
      ((2 * Math.PI) / 60) *
      est.wheelRadiusM *
      3.6;
    assert.ok(
      g2Kmh <= 95,
      `${car.id} 2nd gear redline speed (${g2Kmh.toFixed(1)} km/h) must be realistic (<= 95 km/h)`
    );
  }

  // 3. Zero gear-hunting loops during 14s WOT acceleration in Standard mode
  for (const id of ['utilitaria_fwd', 'sportiva_rwd', 'fuoristrada_4x4'] as const) {
    const preset = VEHICLE_PRESETS.find((p) => p.id === id)!;
    const sim = new VehiclePhysicsEngine();
    sim.setVehicleSetup({ ...preset.setup, shiftMode: 'standard' });
    sim.reset(0, 320, 0);
    let prevGear = 1;
    let upshifts = 0;
    let downshifts = 0;
    for (let i = 0; i < 60 * 14; i++) {
      sim.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      const snap = sim.getTelemetrySnapshot();
      if (snap.speedKmh > 15 && snap.gear !== prevGear) {
        if (snap.gear > prevGear) upshifts++;
        else downshifts++;
        prevGear = snap.gear;
      }
    }
    assert.ok(upshifts >= 2, `${id} should upshift multiple gears during 14s WOT`);
    assert.equal(downshifts, 0, `${id} Standard WOT must NOT hunt downward while accelerating`);
  }

  // 4. Lift-off holds gear immediately, produces real engine braking & ECU 0.0 L/h overrun fuel cut-off
  const coastExpectations: Array<{ id: string; targetKmh: number; minDecelMs2: number; isEv?: boolean }> = [
    { id: 'utilitaria_fwd', targetKmh: 85, minDecelMs2: 0.55 },
    { id: 'sportiva_rwd', targetKmh: 85, minDecelMs2: 0.90 },
    { id: 'fuoristrada_4x4', targetKmh: 85, minDecelMs2: 0.78 },
    { id: 'elettrica_std', targetKmh: 85, minDecelMs2: 0.95, isEv: true },
    { id: 'furgone_camper', targetKmh: 85, minDecelMs2: 0.65 },
    { id: 'camion_autocarro', targetKmh: 60, minDecelMs2: 0.78 },
  ];
  for (const exp of coastExpectations) {
    const preset = VEHICLE_PRESETS.find((p) => p.id === exp.id)!;
    const sim = new VehiclePhysicsEngine();
    sim.setVehicleSetup({ ...preset.setup, shiftMode: 'standard' });
    sim.reset(0, 260, 0);
    for (let i = 0; i < 60 * 18; i++) {
      sim.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
      if (sim.getTelemetrySnapshot().speedKmh >= exp.targetKmh) break;
    }
    const s0 = sim.getTelemetrySnapshot();
    let coastFuel = -999;
    for (let i = 0; i < 60 * 4; i++) {
      sim.step(1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      if (i === 30) coastFuel = sim.getTelemetrySnapshot().instantFuelRatePerHour;
    }
    const s1 = sim.getTelemetrySnapshot();
    const decelMs2 = (s0.speedKmh - s1.speedKmh) / 3.6 / 4;
    assert.equal(s1.gear, s0.gear, `${exp.id} must HOLD gear on throttle lift-off (${s0.gear} -> ${s1.gear})`);
    assert.ok(
      decelMs2 >= exp.minDecelMs2,
      `${exp.id} engine braking decel (${decelMs2.toFixed(2)} m/s²) must exceed ${exp.minDecelMs2} m/s²`
    );
    if (exp.isEv) {
      assert.ok(coastFuel < -10, `EV coasting must regenerate power, got ${coastFuel.toFixed(1)} kW`);
    } else {
      assert.equal(coastFuel, 0, `${exp.id} ICE must cut fuel to 0.0 L/h on overrun, got ${coastFuel}`);
    }
  }

  // 5. Launch clutch slip is disabled in 3rd gear at low speed (zero phantom RPM flare)
  const utilSim = new VehiclePhysicsEngine();
  utilSim.setVehicleSetup(hyundaiI20.setup);
  utilSim.reset(0, 80, 0);
  const vLow = 5.0; // 18 km/h
  const rUtil = computeVehicleEngineeringEstimate(hyundaiI20.setup).wheelRadiusM;
  utilSim.vel.z = -vLow;
  utilSim.gear = 3;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (utilSim as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = vLow / rUtil;
  }
  for (let i = 0; i < 15; i++) {
    utilSim.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  }
  assert.ok(
    utilSim.getTelemetrySnapshot().rpm < 2200,
    `3rd gear at 18 km/h must NOT flare RPM via launch clutch slip, got ${utilSim.getTelemetrySnapshot().rpm.toFixed(0)} RPM`
  );

  // 6. Electronic top speed caps are set on key catalog vehicles
  assert.equal(resolveEffectivePowertrain(GARAGE_CATALOG.find((g) => g.id === 'seg_d_berlina_sportiva')!.setup).topSpeedCapKmh, 250);
  assert.equal(resolveEffectivePowertrain(GARAGE_CATALOG.find((g) => g.id === 'city_car_ev_500e')!.setup).topSpeedCapKmh, 150);
  assert.equal(resolveEffectivePowertrain(GARAGE_CATALOG.find((g) => g.id === 'formula_e_gen2')!.setup).topSpeedCapKmh, 280);
});

test('v2.10.0: Variable 4-8 gearboxes, 2-cylinder support, 1.12m min track width, and Grande Punto 2009 / Fiat 500 70s', () => {
  // 1. Variable gear counts 4/5/6/7/8 in automatic & manual shifting never exceed gearCount
  for (const gc of [4, 5, 6, 7, 8] as const) {
    const setup = createSetupFromBodyType('sportiva', {
      engineType: 'petrol_turbo',
      powerHp: 380,
      gearCount: gc,
      shiftMode: 'sport',
    });
    assert.equal(resolveGearCount(setup), gc);

    const autoDecisionAtTop = computeAutomaticShiftDecision({
      setup,
      currentGear: gc,
      wheelCheckRpm: 7500,
      speedKmh: 280,
      throttle: 1,
      brake: 0,
      cooldownRemainingSec: 0,
    });
    assert.equal(autoDecisionAtTop.nextGear, gc, `Automatic must never exceed ${gc} gears`);

    const autoDecisionBelowTop = computeAutomaticShiftDecision({
      setup,
      currentGear: gc - 1,
      wheelCheckRpm: 6800,
      speedKmh: 220,
      throttle: 1,
      brake: 0,
      cooldownRemainingSec: 0,
    });
    assert.equal(autoDecisionBelowTop.nextGear, gc, `Automatic must upshift into top gear ${gc}`);

    // Manual upshift clamp check in live engine
    const sim = new VehiclePhysicsEngine();
    sim.setVehicleSetup({ ...setup, shiftMode: 'manual' });
    sim.reset(0, 0, 0);
    for (let g = 1; g < gc + 3; g++) {
      sim.step(1 / 60, { throttle: 0.4, brake: 0, steer: 0, handbrake: false, shiftUp: true });
      for (let w = 0; w < 14; w++) {
        sim.step(1 / 60, { throttle: 0.4, brake: 0, steer: 0, handbrake: false });
      }
    }
    const snap = sim.getTelemetrySnapshot();
    assert.equal(snap.gear, gc, `Manual upshifts must stop cleanly at gear ${gc}`);
    assert.equal(snap.gearCount, gc);
  }

  // 2. Electric stays single-speed (1) even if sanitized with another gearCount
  const evSanitized = sanitizeSetup({
    ...createSetupFromBodyType('utilitaria', { engineType: 'electric' }),
    gearCount: 6,
  })!;
  assert.equal(resolveGearCount(evSanitized), 1);

  // 3. setupSignature must change when gearCount changes
  const base5 = createSetupFromBodyType('utilitaria', { engineType: 'diesel', gearCount: 5 });
  const base6 = { ...base5, gearCount: 6 as const };
  assert.notEqual(
    computeSetupSignature(base5),
    computeSetupSignature(base6),
    'setupSignature must distinguish 5-speed vs 6-speed gearbox'
  );

  // 4. 2-cylinder & 1.13m track width preserved through sanitization and physics
  const f500 = GARAGE_CATALOG.find((g) => g.id === 'fiat_500_epoca_70')!;
  const f500Sanitized = sanitizeSetup(f500.setup)!;
  assert.equal(f500Sanitized.cylinders, 2);
  assert.equal(resolveGearCount(f500Sanitized), 4);
  assert.ok(Math.abs(f500Sanitized.dimensions.trackWidthM - 1.13) < 0.005);

  const f500Sim = new VehiclePhysicsEngine();
  f500Sim.setVehicleSetup(f500.setup);
  const f500Snap = f500Sim.getTelemetrySnapshot();
  assert.equal(f500Snap.cylinders, 2);
  assert.equal(f500Snap.gearCount, 4);
  assert.ok(Math.abs(f500Snap.trackWidthM - 1.13) < 0.005);
  assert.equal(f500.setup.drivetrain, 'RWD');
  assert.equal(f500.setup.enginePosition, 'rear');
  assert.equal(f500.setup.aids.abs, false);
  const f500Est = computeVehicleEngineeringEstimate(f500.setup);
  assert.ok(
    f500Est.estimatedTopSpeedKmh >= 90 && f500Est.estimatedTopSpeedKmh <= 102,
    `Fiat 500 Vmax (${f500Est.estimatedTopSpeedKmh} km/h) must be realistic (~95 km/h)`
  );

  // 5. Fiat Grande Punto 1.3 MJT 75 CV (2009) exact specs & bench test
  const punto = GARAGE_CATALOG.find((g) => g.id === 'fiat_grande_punto_2009')!;
  assert.equal(punto.category, 'reali');
  assert.equal(punto.setup.engineType, 'diesel');
  assert.equal(punto.setup.cylinders, 4);
  assert.equal(punto.setup.powerHp, 75);
  assert.equal(resolveGearCount(punto.setup), 5);
  assert.equal(punto.setup.drivetrain, 'FWD');
  assert.equal(punto.setup.aids.abs, true);
  assert.equal(punto.setup.aids.tcs, false);
  assert.equal(punto.setup.aids.esp, false);
  const puntoEst = computeVehicleEngineeringEstimate(punto.setup);
  assert.ok(
    puntoEst.estimatedTopSpeedKmh >= 160 && puntoEst.estimatedTopSpeedKmh <= 172,
    `Grande Punto Vmax (${puntoEst.estimatedTopSpeedKmh} km/h) must be realistic (~165 km/h)`
  );
  const puntoBench = runVehicleTrackBenchTest(punto.setup);
  assert.ok(puntoBench.passed, `Grande Punto bench failed: ${puntoBench.anomalies.join(' | ')}`);
  const f500Bench = runVehicleTrackBenchTest(f500.setup);
  assert.ok(f500Bench.passed, `Fiat 500 bench failed: ${f500Bench.anomalies.join(' | ')}`);
});

test('v2.11.0: Sidewall compliance, dimensional Fz0 load rating, front/rear ARB TLLTD, carcass vs surface temp, and locked diff', () => {
  // 1. Dimensional Fz0 reference load scales with tire footprint (width x diameter) & commercial ply rating
  const fz500 = computeTireReferenceLoadN(125, 0.51, 1.0);
  const fzStd = computeTireReferenceLoadN(225, 0.66, 1.0);
  const fzTruck = computeTireReferenceLoadN(315, 1.05, 0.79);
  assert.ok(fz500 >= 1700 && fz500 <= 2050, `Fiat 500 Fz0 (${fz500.toFixed(0)}N) must match light compact tire`);
  assert.ok(Math.abs(fzStd - 3600) < 20, `Passenger 225x0.66 Fz0 must be ~3600N, got ${fzStd}`);
  assert.ok(fzTruck >= 6400 && fzTruck <= 7200, `Commercial truck Fz0 (${fzTruck.toFixed(0)}N) must scale cleanly without artificial ply grip boost`);

  // 2. Sidewall profile (%) affects cornering stiffness at moderate slip angle
  const dry = SURFACE_CATALOG.dry_asphalt.levels[2];
  const latVel35Deg = 20 * Math.tan((3.5 * Math.PI) / 180);
  const lowProfileTire = solveTireForces({
    normalLoadN: 3600,
    longitudinalVelMs: 20,
    lateralVelMs: latVel35Deg,
    wheelLinearSpeedMs: 20,
    surface: dry,
    handbrakeFactor: 0,
    tireCompound: 'street',
    tireSectionWidthMm: 225,
    tireProfilePct: 30,
    wheelDiameterM: 0.66,
    tireTempC: 55,
  });
  const tallProfileTire = solveTireForces({
    normalLoadN: 3600,
    longitudinalVelMs: 20,
    lateralVelMs: latVel35Deg,
    wheelLinearSpeedMs: 20,
    surface: dry,
    handbrakeFactor: 0,
    tireCompound: 'street',
    tireSectionWidthMm: 225,
    tireProfilePct: 75,
    wheelDiameterM: 0.66,
    tireTempC: 55,
  });
  assert.ok(
    Math.abs(lowProfileTire.forceLateralN) > Math.abs(tallProfileTire.forceLateralN) * 1.05,
    `Low-profile 30% tire (${lowProfileTire.forceLateralN.toFixed(0)}N) must build sharper lateral force at 3.5 deg than tall 75% (${tallProfileTire.forceLateralN.toFixed(0)}N)`
  );

  // 3. Independent Front vs Rear ARB balance shifts understeer vs oversteer (TLLTD) and changes setupSignature
  const baseSport = createSetupFromBodyType('sportiva', {
    aids: { abs: false, tcs: false, esp: false },
  });
  const frontStiff = {
    ...baseSport,
    suspension: { ...baseSport.suspension, antiRollBarFrontMult: 2.5, antiRollBarRearMult: 0.4 },
  };
  const rearStiff = {
    ...baseSport,
    suspension: { ...baseSport.suspension, antiRollBarFrontMult: 0.4, antiRollBarRearMult: 2.5 },
  };
  assert.notEqual(computeSetupSignature(frontStiff), computeSetupSignature(rearStiff));

  const runCornerYaw = (setup: typeof baseSport) => {
    const sim = new VehiclePhysicsEngine();
    sim.setSurfaceConfig({ levels: { ...DEFAULT_SURFACE_LEVELS, dry_asphalt: 2 }, globalOverride: 'dry_asphalt' });
    sim.setVehicleSetup(setup);
    sim.reset(0, 0, 0);
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    sim.vel.z = -24;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (sim as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 24 / r;
    }
    let peakYaw = 0;
    for (let i = 0; i < 160; i++) {
      sim.step(1 / 120, { throttle: 0.55, brake: 0, steer: 0.55, handbrake: false });
      peakYaw = Math.max(peakYaw, Math.abs(sim.angVel.y));
    }
    return peakYaw;
  };
  const yawFrontStiff = runCornerYaw(frontStiff);
  const yawRearStiff = runCornerYaw(rearStiff);
  assert.ok(
    yawRearStiff > yawFrontStiff,
    `Stiff rear ARB (${yawRearStiff.toFixed(3)} rad/s) must rotate harder than stiff front ARB (${yawFrontStiff.toFixed(3)} rad/s)`
  );

  // 4. Tread surface flash temperature heats rapidly on dry asphalt scrub while core carcass stays cool
  let surfDry = 50;
  let surfWet = 50;
  for (let i = 0; i < 60; i++) {
    surfDry = stepTireSurfaceTempC(surfDry, 50, 22000, true, false, 18, 1 / 60);
    surfWet = stepTireSurfaceTempC(surfWet, 50, 22000, false, true, 18, 1 / 60);
  }
  assert.ok(surfDry > 95, `Dry tread flash temp (${surfDry.toFixed(1)}C) must rapidly cross smoke threshold even with 50C carcass`);
  assert.ok(surfWet < 55, `Wet tread surface (${surfWet.toFixed(1)}C) must stay quenched near carcass`);

  // Live lockup test: surface temp spikes well above carcass temp
  const lockSim = new VehiclePhysicsEngine();
  lockSim.setSurfaceConfig({ levels: { ...DEFAULT_SURFACE_LEVELS, dry_asphalt: 2 }, globalOverride: 'dry_asphalt' });
  lockSim.setVehicleSetup(createSetupFromBodyType('sportiva', { aids: { abs: false, tcs: false, esp: false } }));
  lockSim.setWheelTemperaturesForTest(50);
  lockSim.reset(0, 0, 0);
  const rLock = computeVehicleEngineeringEstimate(lockSim.getVehicleSetup()).wheelRadiusM;
  lockSim.vel.z = -24;
  for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
    (lockSim as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 24 / rLock;
  }
  for (let i = 0; i < 80; i++) {
    lockSim.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
  }
  const lockSnap = lockSim.getTelemetrySnapshot();
  const maxSurf = Math.max(...lockSnap.allWheels.map((w) => w.tireSurfaceTempC));
  const maxCore = Math.max(...lockSnap.allWheels.map((w) => w.tireTempC));
  assert.ok(maxSurf > maxCore + 20, `Surface flash temp (${maxSurf}C) must surge well above core carcass (${maxCore}C) during lockup`);

  // 5. Locked 100% differential resists tight dry-asphalt hairpin rotation vs Open differential
  const runHairpin = (diff: 'open' | 'locked') => {
    const sim = new VehiclePhysicsEngine();
    sim.setSurfaceConfig({ levels: { ...DEFAULT_SURFACE_LEVELS, dry_asphalt: 2 }, globalOverride: 'dry_asphalt' });
    const setup = createSetupFromBodyType('sportiva', {
      differentialType: diff,
      aids: { abs: false, tcs: false, esp: false },
    });
    sim.setVehicleSetup(setup);
    sim.reset(0, 0, 0);
    const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
    sim.vel.z = -12;
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      (sim as unknown as { wheels: Record<string, { omega: number }> }).wheels[id].omega = 12 / r;
    }
    let avgYaw = 0;
    for (let i = 0; i < 160; i++) {
      sim.step(1 / 120, { throttle: 0.3, brake: 0, steer: 0.9, handbrake: false });
      avgYaw += Math.abs(sim.angVel.y);
    }
    return avgYaw / 160;
  };
  const openYaw = runHairpin('open');
  const lockedYaw = runHairpin('locked');
  assert.ok(lockedYaw < openYaw, `Locked diff (${lockedYaw.toFixed(3)}) must resist tight dry hairpin yaw vs Open (${openYaw.toFixed(3)})`);
});











