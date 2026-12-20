import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACADEMY_LESSONS,
  ACADEMY_LEVEL_META,
  createAcademySessionRuntime,
  evaluateAcademyDebrief,
  getAcademyArenaCones,
  getAcademyGates,
  getAcademySignBoards,
  getLessonById,
  getNextAcademyLesson,
  sampleAcademyTerrainAt,
  stepAcademyRuntime,
} from './academyModel';
import { DEFAULT_ENVIRONMENT_CONFIG } from '../physics/environment';
import { DEFAULT_VEHICLE_SETUP } from '../physics/vehicleConfig';
import { VehiclePhysicsEngine, type ControlInput } from '../physics/vehiclePhysics';

test('Academy curriculum contains 12 lessons organized across 3 progressive levels', () => {
  assert.equal(ACADEMY_LESSONS.length, 12);
  const ids = new Set(ACADEMY_LESSONS.map((l) => l.id));
  assert.equal(ids.size, 12);

  const l1 = ACADEMY_LESSONS.filter((l) => l.level === 1);
  const l2 = ACADEMY_LESSONS.filter((l) => l.level === 2);
  const l3 = ACADEMY_LESSONS.filter((l) => l.level === 3);
  assert.equal(l1.length, 5);
  assert.equal(l2.length, 4);
  assert.equal(l3.length, 3);
  assert.ok(ACADEMY_LEVEL_META[1] && ACADEMY_LEVEL_META[2] && ACADEMY_LEVEL_META[3]);

  for (const lesson of ACADEMY_LESSONS) {
    assert.ok(lesson.techniqueSummary.length > 30);
    assert.ok(lesson.practicalTip.length > 20);
    const cones = getAcademyArenaCones(lesson.id);
    const gates = getAcademyGates(lesson.id);
    const signs = getAcademySignBoards(lesson.id);
    assert.ok(Array.isArray(cones));
    assert.ok(Array.isArray(gates));
    assert.ok(Array.isArray(signs));
    if (lesson.id !== 'circular_skidpad') {
      assert.ok(gates.length >= 1, `${lesson.id} should define at least one gate`);
    }
  }

  assert.equal(getNextAcademyLesson('braking_abs')?.id, 'corner_apex');
  assert.equal(getNextAcademyLesson('circular_skidpad'), null);
});

test('Academy terrain sampler provides 16.5% hill slope, mu-split asymmetry, aquaplaning Lv.3 and corner apex curb', () => {
  // 16.5% slope along z = 20 .. -65
  const base = sampleAcademyTerrainAt('slippery_hill_start', 'wet', 0, 20, 0);
  const mid = sampleAcademyTerrainAt('slippery_hill_start', 'wet', 0, 0, 0);
  const top = sampleAcademyTerrainAt('slippery_hill_start', 'wet', 0, -40, 0);
  assert.ok(Math.abs(base.height) < 0.01);
  assert.ok(Math.abs(mid.height - 20 * 0.165) < 0.01);
  assert.ok(Math.abs(top.height - 60 * 0.165) < 0.01);
  assert.ok(mid.normalZ > 0.15 && mid.onRamp);
  assert.equal(mid.surface.type, 'wet_asphalt');
  assert.equal(mid.surface.level, 1);

  // mu-Split left dry asphalt vs right mud/ice
  const left = sampleAcademyTerrainAt('mu_split', 'mud', -1.2, 0, 10);
  const rightMud = sampleAcademyTerrainAt('mu_split', 'mud', 1.2, 0, 10);
  const rightIce = sampleAcademyTerrainAt('mu_split', 'ice', 1.2, 0, 10);
  assert.equal(left.surface.type, 'dry_asphalt');
  assert.equal(rightMud.surface.type, 'dirt_mud');
  assert.equal(rightIce.surface.type, 'snow_ice');

  // Corner apex inner curb (R = 25.3m from (32, -25))
  const apexCurb = sampleAcademyTerrainAt('corner_apex', 'dry', 32 - 25.3 / Math.SQRT2, -25 - 25.3 / Math.SQRT2, 0);
  assert.ok(apexCurb.height >= 0.06 && apexCurb.onRamp);

  // Aquaplaning pool Lv.3 wet_asphalt
  const pool = sampleAcademyTerrainAt('aquaplaning', 'storm', 0, -30, 28);
  assert.equal(pool.surface.type, 'wet_asphalt');
  assert.equal(pool.surface.level, 3);
});

test('Real physics: Cold Tires (-4°C) Slick vs Winter stopping distance comparison', () => {
  function runColdBrakeTest(compound: 'slick' | 'winter') {
    const lesson = getLessonById('cold_tires_ice');
    const engine = new VehiclePhysicsEngine();
    const setup = structuredClone(DEFAULT_VEHICLE_SETUP);
    setup.tireCompound = compound;
    engine.setVehicleSetup(setup);
    engine.setEnvironmentConfig({
      ...DEFAULT_ENVIRONMENT_CONFIG,
      weather: 'sunny',
      temperatureC: -4,
    });
    engine.setCustomGroundSampler((x, z, _y, speedMs) =>
      sampleAcademyTerrainAt('cold_tires_ice', 'ice', x, z, speedMs)
    );
    engine.reset(lesson.spawn.x, lesson.spawn.z, lesson.spawn.yawRad, lesson.spawn.y);

    const rt = createAcademySessionRuntime('cold_tires_ice', 'ice', 'ready');
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 22 && rt.phase !== 'completed'; i++) {
      const tel = engine.getTelemetrySnapshot();
      const input: ControlInput = !rt.brakeGateCrossed
        ? { throttle: 0.72, brake: 0, steer: 0, handbrake: false }
        : { throttle: 0, brake: 1, steer: 0, handbrake: false };
      engine.step(dt, input);
      stepAcademyRuntime(rt, engine.getTelemetrySnapshot(), input, dt);
      if (tel.posZ < -160) break;
    }
    return {
      dist: rt.brakingDistanceM ?? 99,
      debrief: rt.debrief ?? evaluateAcademyDebrief(rt, engine.getTelemetrySnapshot()),
      tel: engine.getTelemetrySnapshot(),
    };
  }

  const slick = runColdBrakeTest('slick');
  const winter = runColdBrakeTest('winter');
  assert.equal(slick.tel.wheels.FL.thermalState, 'cold');
  assert.equal(winter.tel.wheels.FL.thermalState, 'optimal');
  assert.ok(
    winter.dist < slick.dist,
    `Expected winter tires (${winter.dist}m) to stop shorter than cold slicks (${slick.dist}m) at -4°C`
  );
  assert.ok(winter.debrief.passed);
});

test('Real physics: 16.5% Slippery Hill Start shows lower slip and faster climb in AWD vs FWD', () => {
  function runHillTest(drivetrain: 'FWD' | 'AWD') {
    const lesson = getLessonById('slippery_hill_start');
    const engine = new VehiclePhysicsEngine();
    const setup = structuredClone(DEFAULT_VEHICLE_SETUP);
    setup.drivetrain = drivetrain;
    setup.aids.tcs = false;
    engine.setVehicleSetup(setup);
    engine.setEnvironmentConfig({
      ...DEFAULT_ENVIRONMENT_CONFIG,
      weather: 'light_rain',
      temperatureC: 16,
    });
    engine.setSurfaceWetnessForTest(0.35);
    engine.setCustomGroundSampler((x, z, _y, speedMs) =>
      sampleAcademyTerrainAt('slippery_hill_start', 'wet', x, z, speedMs)
    );
    engine.reset(lesson.spawn.x, lesson.spawn.z, lesson.spawn.yawRad, lesson.spawn.y);

    const rt = createAcademySessionRuntime('slippery_hill_start', 'wet', 'ready');
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 16 && rt.phase !== 'completed'; i++) {
      const input: ControlInput = { throttle: 0.72, brake: 0, steer: 0, handbrake: false };
      engine.step(dt, input);
      stepAcademyRuntime(rt, engine.getTelemetrySnapshot(), input, dt);
    }
    return { rt, tel: engine.getTelemetrySnapshot() };
  }

  const fwd = runHillTest('FWD');
  const awd = runHillTest('AWD');
  assert.ok(awd.tel.posZ < -36 || awd.rt.phase === 'completed', 'AWD climbs the 16.5% wet hill');
  assert.ok(
    awd.rt.peakSlipRatio <= fwd.rt.peakSlipRatio + 0.05 && awd.tel.posZ <= fwd.tel.posZ,
    'AWD achieves stronger hill climb traction than FWD'
  );
});

test('Real physics: Oversteer Kickplate triggers yaw and verifies countersteer sign convention', () => {
  const lesson = getLessonById('oversteer_kickplate');
  const engine = new VehiclePhysicsEngine();
  const setup = structuredClone(DEFAULT_VEHICLE_SETUP);
  setup.drivetrain = 'RWD';
  setup.aids = { abs: true, tcs: false, esp: false };
  engine.setVehicleSetup(setup);
  engine.setCustomGroundSampler((x, z, _y, speedMs) =>
    sampleAcademyTerrainAt('oversteer_kickplate', 'wet', x, z, speedMs)
  );
  engine.reset(lesson.spawn.x, lesson.spawn.z, lesson.spawn.yawRad, lesson.spawn.y);

  const rt = createAcademySessionRuntime('oversteer_kickplate', 'wet', 'ready');
  const dt = 1 / 60;
  let kicked = false;
  for (let i = 0; i < 60 * 14 && rt.phase !== 'completed'; i++) {
    const tel = engine.getTelemetrySnapshot();
    const steerCmd = !kicked
      ? 0
      : Math.max(-0.85, Math.min(0.85, tel.yawRad * 2.5 + engine.angVel.y * 0.65));
    const input: ControlInput = {
      throttle: kicked ? 0.14 : 0.42,
      brake: 0,
      steer: steerCmd,
      handbrake: false,
    };
    engine.step(dt, input);
    const res = stepAcademyRuntime(rt, engine.getTelemetrySnapshot(), input, dt);
    if (res.triggerKickplate) {
      kicked = true;
      engine.triggerKickplateImpulse(-1.25, 0.50);
    }
  }

  assert.equal(rt.kickplateTriggered, true);
  assert.equal(rt.countersteerDetected, true);
  const debrief = rt.debrief ?? evaluateAcademyDebrief(rt, engine.getTelemetrySnapshot());
  assert.equal(debrief.passed, true);
});
