import test from 'node:test';
import assert from 'node:assert/strict';
import type { VehicleTelemetry, WheelId } from '../physics/vehiclePhysics';
import {
  DEFAULT_AUDIO_MIXER_SETTINGS,
  computeAeroWindMix,
  computeRainAndWiperMix,
  computeShiftCutGain,
  computeSurfaceRumbleMix,
  computeSuspensionImpact,
  computeTireAcousticMix,
  normalizeAudioMixerSettings,
} from './audioMixer';

function makeTelemetryStub(overrides: Partial<VehicleTelemetry> = {}): VehicleTelemetry {
  const mkWheel = (id: WheelId, isFront: boolean, isLeft: boolean) => ({
    id,
    axleIndex: isFront ? 0 : 1,
    isFront,
    isLeft,
    label: id,
    surfaceType: 'dry_asphalt' as const,
    surfaceLabel: 'Asfalto',
    surfaceLevel: 2 as const,
    levelLabel: 'Medio',
    verticalLoadKg: 340,
    gripState: 'grip' as const,
    utilization: 0.25,
    aquaplaningLoss: 0,
    effectiveMu: 1.0,
    suspensionCompression: 0.35,
    suspensionTravelM: 0.06,
    steerAngleRad: 0,
    spinAngleRad: 0,
    omegaRadS: 40,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    onRamp: false,
    tireTempC: 65,
    tireSurfaceTempC: 65,
    thermalState: 'optimal' as const,
    isBlackIce: false,
    slipRatio: 0,
    slipAngleDeg: 0,
    frictionPowerWatts: 0,
  });

  const wheels = {
    FL: mkWheel('FL', true, true),
    FR: mkWheel('FR', true, false),
    RL: mkWheel('RL', false, true),
    RR: mkWheel('RR', false, false),
  };

  return {
    speedKmh: 90,
    speedMs: 25,
    rpm: 4200,
    tachMaxRpm: 8000,
    redlineRpm: 7200,
    engineType: 'petrol',
    cylinders: 4,
    hasTurbo: false,
    boostBar: 0,
    maxBoostBar: 1.2,
    fuelLevelPct: 80,
    fuelRemainingUnits: 40,
    fuelCapacityUnits: 50,
    fuelMassKg: 30,
    instantFuelRatePerHour: 10,
    instantConsumptionPer100Km: 11,
    consumptionUnit: 'L/100km',
    engineStalled: false,
    infiniteFuel: true,
    electricPowerPct: 0,
    gear: 3,
    gearCount: 6,
    gearLabel: '3',
    shiftMode: 'standard',
    steerWheelAngleRad: 0,
    frontSteerAngleRad: 0,
    gLongitudinal: 0,
    gLateral: 0,
    gVertical: 1,
    pitchRad: 0,
    rollRad: 0,
    yawRad: 0,
    posX: 0,
    posY: 0,
    posZ: 0,
    chassisCenterOffsetZ: 0,
    aeroDownforceKg: 0,
    ambientTempC: 20,
    airDensityKgM3: 1.22,
    surfaceWetness: 0,
    weather: 'sunny',
    windSpeedKmh: 0,
    windDirectionDeg: 0,
    crosswindForceN: 0,
    wheels,
    allWheels: [wheels.FL, wheels.FR, wheels.RL, wheels.RR],
    axleCount: 2,
    totalMassKg: 1350,
    differentialType: 'open',
    brakeType: 'vented_sport',
    brakeDiscDiameterMm: 320,
    brakeBiasFront: 0.65,
    throttleApplied: 0.5,
    brakeApplied: 0,
    handbrakeApplied: false,
    wheelRadiusM: 0.33,
    wheelWidthM: 0.225,
    tireProfilePct: 45,
    wheelbaseM: 2.6,
    trackWidthM: 1.55,
    absEnabled: true,
    tcsEnabled: true,
    espEnabled: true,
    absLevel: 'full',
    tcsLevel: 'full',
    espLevel: 'full',
    absActive: false,
    tcsActive: false,
    espActive: false,
    isOverturned: false,
    waterDepthM: 0,
    waterSplashIntensity: 0,
    damage: {
      enabled: false,
      enginePowerPct: 100,
      suspensionHealthPct: 100,
      frontAlignmentPullDeg: 0,
      puncturedWheels: [],
      overallHealthPct: 100,
      impactCooldownSec: 0,
    },
    ...overrides,
  };
}

test('normalizeAudioMixerSettings clamps invalid and out-of-range values safely', () => {
  const out = normalizeAudioMixerSettings({
    master: 1.8,
    engine: -0.4,
    tires: NaN,
    ambient: 0.42,
  });
  assert.equal(out.master, 1);
  assert.equal(out.engine, 0);
  assert.equal(out.tires, DEFAULT_AUDIO_MIXER_SETTINGS.tires);
  assert.equal(out.ambient, 0.42);
});

test('computeTireAcousticMix separates front darker scrub vs rear brighter howl and stereo pans L/R', () => {
  const base = makeTelemetryStub({ speedKmh: 95 });
  // Below 60% grip utilization: silent warning
  const quiet = computeTireAcousticMix(base);
  assert.equal(quiet.front.gain, 0);
  assert.equal(quiet.rear.gain, 0);

  // Understeer: front wheels heavily loaded, right wheel slipping harder
  const under = makeTelemetryStub({ speedKmh: 95 });
  under.wheels.FL.utilization = 0.72;
  under.wheels.FR.utilization = 0.98;
  const underMix = computeTireAcousticMix(under);
  assert.ok(underMix.front.gain > 0);
  assert.ok(underMix.front.pan > 0.1, `Expected right pan, got ${underMix.front.pan}`);

  // Oversteer: rear left slipping hard
  const over = makeTelemetryStub({ speedKmh: 95 });
  over.wheels.RL.utilization = 0.98;
  over.wheels.RR.utilization = 0.65;
  const overMix = computeTireAcousticMix(over);
  assert.ok(overMix.rear.gain > 0);
  assert.ok(overMix.rear.pan < -0.1, `Expected left pan, got ${overMix.rear.pan}`);

  // Rear frequency must be brighter/higher than front under comparable slip
  assert.ok(overMix.rear.freqA > underMix.front.freqA);
  assert.ok(overMix.rear.freqB > underMix.front.freqB);
});

test('computeTireAcousticMix differentiates all 6 surfaces including gravel crunch and mud suction level 3', () => {
  const wet = makeTelemetryStub({ speedKmh: 100 });
  for (const w of wet.allWheels) w.surfaceType = 'wet_asphalt';
  wet.wheels.FL.aquaplaningLoss = 0.45;
  const wetMix = computeTireAcousticMix(wet);
  assert.ok(wetMix.wetSprayGain > 0.1);
  assert.equal(wetMix.gravelGain, 0);

  const gravel = makeTelemetryStub({ speedKmh: 65 });
  for (const w of gravel.allWheels) {
    w.surfaceType = 'gravel';
    w.surfaceLevel = 3;
    w.utilization = 0.85;
  }
  const gravelMix = computeTireAcousticMix(gravel);
  assert.ok(gravelMix.gravelGain > 0.12);
  assert.equal(gravelMix.mudSquelchGain, 0);

  const mud = makeTelemetryStub({ speedKmh: 65 });
  for (const w of mud.allWheels) {
    w.surfaceType = 'dirt_mud';
    w.surfaceLevel = 3;
    w.utilization = 0.85;
  }
  const mudMix = computeTireAcousticMix(mud);
  assert.ok(mudMix.gravelGain > 0);
  assert.ok(gravelMix.gravelGain > mudMix.gravelGain);
  assert.ok(gravelMix.gravelFreq > mudMix.gravelFreq + 200);
  assert.ok(mudMix.mudSquelchGain > 0.1);

  const snow = makeTelemetryStub({ speedKmh: 60 });
  for (const w of snow.allWheels) {
    w.surfaceType = 'snow_ice';
    w.utilization = 0.8;
  }
  assert.ok(computeTireAcousticMix(snow).snowScrapeGain > 0.05);

  const grass = makeTelemetryStub({ speedKmh: 55 });
  for (const w of grass.allWheels) {
    w.surfaceType = 'grass';
    w.utilization = 0.78;
  }
  assert.ok(computeTireAcousticMix(grass).grassGain > 0.04);
});

test('computeAeroWindMix activates above ~62 km/h, scales with dragAreaCdA, and responds to crosswind', () => {
  const slow = computeAeroWindMix(40, 0.7, 0, 0, 1.0);
  assert.equal(slow.bodyGain, 0);

  const sportsCar = computeAeroWindMix(150, 0.58, 0, 0, 1.0);
  const tallVan = computeAeroWindMix(150, 2.5, 0, 0, 1.0);
  assert.ok(tallVan.bodyGain > sportsCar.bodyGain * 1.6);
  assert.ok(tallVan.whistleGain > sportsCar.whistleGain * 1.5);

  const calm = computeAeroWindMix(120, 1.2, 0, 0, 0.8);
  const gusty = computeAeroWindMix(120, 1.2, 48, 1200, 0.8);
  assert.ok(gusty.bodyGain > calm.bodyGain);
  assert.ok(gusty.gustFactor > 0.4);
});

test('computeSuspensionImpact fires damped 65-110Hz thump on crisp compression and recessed drops', () => {
  const gentle = computeSuspensionImpact(0.35, 0.365, 1 / 60, 80);
  assert.equal(gentle.triggered, false);

  const pothole = computeSuspensionImpact(0.32, 0.44, 1 / 60, 80);
  assert.equal(pothole.triggered, true);
  assert.ok(pothole.strength > 0.4);
  assert.ok(pothole.freqHz >= 65 && pothole.freqHz <= 110);

  const recessedDrop = computeSuspensionImpact(0.38, 0.30, 1 / 60, 75);
  assert.equal(recessedDrop.triggered, true);
  assert.ok(recessedDrop.strength > 0.35);
  assert.ok(recessedDrop.freqHz >= 65 && recessedDrop.freqHz <= 110);
});

test('computeSurfaceRumbleMix responds to curb contact, rough asphalt, manholes, and patches', () => {
  const smooth = makeTelemetryStub({ speedKmh: 90 });
  assert.equal(computeSurfaceRumbleMix(smooth, 0, 0).gain, 0);

  const curb = computeSurfaceRumbleMix(smooth, 0, 0.9);
  assert.ok(curb.gain > 0.12);

  const dissesto30 = computeSurfaceRumbleMix(smooth, 30, 0);
  const dissesto85 = computeSurfaceRumbleMix(smooth, 85, 0);
  assert.ok(dissesto30.gain > 0.08, `Expected audible 30% dissesto rumble, got ${dissesto30.gain}`);
  assert.ok(dissesto85.gain > dissesto30.gain * 1.5, 'Higher % dissesto must produce stronger rumble');

  const rough = makeTelemetryStub({ speedKmh: 90 });
  for (const w of rough.allWheels) w.surfaceLevel = 3;
  assert.ok(computeSurfaceRumbleMix(rough, 50, 0).gain > 0.12);

  const manhole = makeTelemetryStub({ speedKmh: 70 });
  manhole.wheels.FL.surfaceLabel = 'Tombino Ghisa';
  const manholeRumble = computeSurfaceRumbleMix(manhole, 30, 0);
  assert.ok(manholeRumble.gain > 0.15);
  assert.ok(manholeRumble.freqHz >= 112);

  const patch = makeTelemetryStub({ speedKmh: 70 });
  patch.wheels.FL.surfaceLabel = 'Toppa Asfalto';
  patch.wheels.RL.surfaceLabel = 'Toppa Asfalto';
  assert.ok(computeSurfaceRumbleMix(patch, 30, 0).gain > 0.12);
});

test('computeShiftCutGain dips thermal engines ~80ms and leaves electric seamless', () => {
  assert.equal(computeShiftCutGain(0.025, 'electric'), 1);
  const dip = computeShiftCutGain(0.025, 'petrol_turbo');
  assert.ok(dip < 0.35 && dip > 0.18);
  assert.equal(computeShiftCutGain(0.12, 'petrol_turbo'), 1);
});

test('computeRainAndWiperMix gates roof rain and wiper swoosh strictly to cockpit view', () => {
  const ext = computeRainAndWiperMix('storm', false, 'high', 0.2);
  assert.equal(ext.rainRoofGain, 0);
  assert.equal(ext.wiperGain, 0);

  const cabinStorm = computeRainAndWiperMix('storm', true, 'high', 0.18);
  assert.ok(cabinStorm.rainRoofGain > 0.1);
  assert.ok(cabinStorm.wiperGain > 0.02);

  const cabinDry = computeRainAndWiperMix('sunny', true, 'off', 0.18);
  assert.equal(cabinDry.rainRoofGain, 0);
  assert.equal(cabinDry.wiperGain, 0);
});

test('v2.11.0: dry tire squeal starts progressively above 65% utilization and varies with sidewall profile (%)', () => {
  const mkUtilTelemetry = (util: number, tireProfilePct: number) => {
    const base = makeTelemetryStub({ tireProfilePct });
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      base.wheels[id].utilization = util;
    }
    return base;
  };

  const belowOnset = computeTireAcousticMix(mkUtilTelemetry(0.58, 45));
  assert.equal(belowOnset.front.gain, 0, 'Dry tires below 65% utilization must stay quiet');
  assert.equal(belowOnset.rear.gain, 0, 'Dry tires below 65% utilization must stay quiet');

  const lowProf = computeTireAcousticMix(mkUtilTelemetry(0.84, 30));
  const tallProf = computeTireAcousticMix(mkUtilTelemetry(0.84, 75));
  assert.ok(lowProf.front.gain > 0.02, 'Active slip at 84% must squeal audibly');
  assert.ok(
    lowProf.rear.freqA > tallProf.rear.freqA && lowProf.rear.qA > tallProf.rear.qA,
    `Low-profile 30% squeal (${lowProf.rear.freqA.toFixed(0)}Hz, Q=${lowProf.rear.qA.toFixed(2)}) must sound tighter/brighter than tall 75% (${tallProf.rear.freqA.toFixed(0)}Hz, Q=${tallProf.rear.qA.toFixed(2)})`
  );
});
