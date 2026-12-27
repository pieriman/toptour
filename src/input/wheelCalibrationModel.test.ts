import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WHEEL_CONFIG,
  detectCombinedPedals,
  findNewlyPressedButton,
  findStrongestAxisMove,
  normalizeWheelPedal,
  normalizeWheelSteer,
  readWheelFrame,
  sanitizeWheelConfig,
  type WheelAxisBinding,
  type WheelCalibrationConfig,
} from './wheelCalibrationModel';

test('normalizeWheelSteer maps 270deg wheel linearly 1:1 with custom center and deadzone', () => {
  const steerBinding: WheelAxisBinding = {
    gamepadIndex: 0,
    gamepadId: 'Thrustmaster RGT Force Feedback Pro',
    kind: 'axis',
    index: 0,
    restValue: 0.04,
    minValue: -0.96,
    maxValue: 1.0,
  };
  assert.equal(normalizeWheelSteer(0.04, steerBinding, 2, 1.0), 0);
  assert.equal(normalizeWheelSteer(0.055, steerBinding, 2, 1.0), 0);
  const fullLeft = normalizeWheelSteer(-0.96, steerBinding, 2, 1.0);
  const fullRight = normalizeWheelSteer(1.0, steerBinding, 2, 1.0);
  assert.ok(Math.abs(fullLeft - -1) < 1e-6);
  assert.ok(Math.abs(fullRight - 1) < 1e-6);

  // Mid-turn right is linear with linearity = 1.0
  const halfRight = normalizeWheelSteer(0.52, steerBinding, 0, 1.0);
  assert.ok(Math.abs(halfRight - 0.5) < 1e-3);
});

test('normalizeWheelPedal supports inverted (+1 -> -1) and combined split-axis pedals', () => {
  const invertedGas: WheelAxisBinding = {
    gamepadIndex: 0,
    gamepadId: 'Thrustmaster RGT',
    kind: 'axis',
    index: 1,
    restValue: 1.0,
    minValue: -1.0,
    maxValue: 1.0,
  };
  assert.equal(normalizeWheelPedal({ id: 'w', connected: true, axes: [0, 1], buttons: [] }, invertedGas, 0, 1), 0);
  assert.ok(
    Math.abs(
      normalizeWheelPedal({ id: 'w', connected: true, axes: [0, 0], buttons: [] }, invertedGas, 0, 1) - 0.5
    ) < 1e-6
  );
  assert.equal(normalizeWheelPedal({ id: 'w', connected: true, axes: [0, -1], buttons: [] }, invertedGas, 0, 1), 1);

  // Classic combined pedals on axis 2: rest = 0, gas = -1, brake = +1
  const combinedGas: WheelAxisBinding = {
    gamepadIndex: 0,
    gamepadId: 'Thrustmaster RGT',
    kind: 'axis',
    index: 2,
    restValue: 0,
    minValue: -1,
    maxValue: 0,
  };
  const combinedBrake: WheelAxisBinding = {
    gamepadIndex: 0,
    gamepadId: 'Thrustmaster RGT',
    kind: 'axis',
    index: 2,
    restValue: 0,
    minValue: 1,
    maxValue: 0,
  };
  assert.equal(detectCombinedPedals(combinedGas, combinedBrake), true);
  // Pressing gas (-0.75) yields throttle 0.75 and brake 0
  const gasPad = { id: 'Thrustmaster RGT', connected: true, axes: [0, 0, -0.75], buttons: [] };
  assert.ok(Math.abs(normalizeWheelPedal(gasPad, combinedGas, 0, 1) - 0.75) < 1e-6);
  assert.equal(normalizeWheelPedal(gasPad, combinedBrake, 0, 1), 0);
  // Pressing brake (+0.6) yields brake 0.6 and throttle 0
  const brkPad = { id: 'Thrustmaster RGT', connected: true, axes: [0, 0, 0.6], buttons: [] };
  assert.equal(normalizeWheelPedal(brkPad, combinedGas, 0, 1), 0);
  assert.ok(Math.abs(normalizeWheelPedal(brkPad, combinedBrake, 0, 1) - 0.6) < 1e-6);
});

test('readWheelFrame fires rising-edge paddle shifts and maps calibrated handbrake axis', () => {
  const cfg: WheelCalibrationConfig = {
    ...DEFAULT_WHEEL_CONFIG,
    enabled: true,
    rotationDeg: 270,
    deadzonePct: 0,
    linearity: 1,
    data: {
      calibrated: true,
      gamepadIndex: 0,
      gamepadId: 'Thrustmaster RGT',
      steer: { gamepadIndex: 0, gamepadId: 'Thrustmaster RGT', kind: 'axis', index: 0, restValue: 0, minValue: -1, maxValue: 1 },
      throttle: { gamepadIndex: 0, gamepadId: 'Thrustmaster RGT', kind: 'axis', index: 1, restValue: 1, minValue: -1, maxValue: 1 },
      brake: { gamepadIndex: 0, gamepadId: 'Thrustmaster RGT', kind: 'axis', index: 2, restValue: 1, minValue: -1, maxValue: 1 },
      combinedPedals: false,
      actions: {
        shiftUp: { gamepadIndex: 0, gamepadId: 'Thrustmaster RGT', kind: 'button', index: 5 },
        shiftDown: { gamepadIndex: 0, gamepadId: 'Thrustmaster RGT', kind: 'button', index: 4 },
        handbrake: { gamepadIndex: 0, gamepadId: 'Thrustmaster RGT', kind: 'axis', index: 3, restValue: 1, minValue: -1, maxValue: 1 },
        toggleCamera: null,
        rightVehicle: null,
        togglePause: null,
      },
    },
  };
  const pad = {
    id: 'Thrustmaster RGT',
    connected: true,
    axes: [0.5, -1, 0.5, -0.5],
    buttons: Array.from({ length: 8 }, (_, idx) => ({ pressed: idx === 5, value: idx === 5 ? 1 : 0 })),
  };
  const frame1 = readWheelFrame([pad], cfg, []);
  assert.equal(frame1.active, true);
  assert.equal(frame1.steer, 0.5);
  assert.equal(frame1.throttle, 1);
  assert.ok(Math.abs(frame1.brake - 0.25) < 1e-6);
  assert.equal(frame1.handbrake, true);
  assert.equal(frame1.actions.shiftUp, true);

  // Holding paddle down does not re-trigger shiftUp
  const frame2 = readWheelFrame([pad], cfg, frame1.buttonsPressed);
  assert.equal(frame2.actions.shiftUp, false);
});

test('wizard detection helpers pick strongest axis delta and newly pressed button', () => {
  const baseline = new Map<number, number[]>([[0, [0, 1, 1]]]);
  const move = findStrongestAxisMove(
    [{ id: 'W', connected: true, axes: [0.02, -0.8, 1], buttons: [] }],
    baseline,
    0.25
  );
  assert.equal(move?.axisIndex, 1);
  assert.equal(move?.value, -0.8);

  const prevBtns = new Map<number, boolean[]>([[0, [false, true, false]]]);
  const newBtn = findNewlyPressedButton(
    [{ id: 'W', connected: true, axes: [], buttons: [{ pressed: false }, { pressed: true }, { pressed: true }] }],
    prevBtns
  );
  assert.equal(newBtn?.buttonIndex, 2);
});

test('sanitizeWheelConfig validates bounds and recomputes combinedPedals safely', () => {
  const cleaned = sanitizeWheelConfig({
    enabled: true,
    rotationDeg: 270,
    deadzonePct: 99,
    linearity: 0.1,
    data: {
      calibrated: true,
      gamepadIndex: 0,
      gamepadId: 'RGT',
      steer: { gamepadIndex: 0, gamepadId: 'RGT', kind: 'axis', index: 0, restValue: 0, minValue: -1, maxValue: 1 },
      throttle: { gamepadIndex: 0, gamepadId: 'RGT', kind: 'axis', index: 2, restValue: 0, minValue: -1, maxValue: 0 },
      brake: { gamepadIndex: 0, gamepadId: 'RGT', kind: 'axis', index: 2, restValue: 0, minValue: 1, maxValue: 0 },
      actions: {},
    },
  });
  assert.equal(cleaned.deadzonePct, 10);
  assert.equal(cleaned.linearity, 0.5);
  assert.equal(cleaned.data.combinedPedals, true);
  assert.equal(cleaned.data.calibrated, true);
});

test('manual shift holds gear against rev limiter and wheelDirectSteer matches physical lock 1:1', async () => {
  const { VehiclePhysicsEngine } = await import('../physics/vehiclePhysics');
  const { DEFAULT_VEHICLE_SETUP } = await import('../physics/vehicleConfig');
  const engine = new VehiclePhysicsEngine();
  engine.setVehicleSetup({
    ...DEFAULT_VEHICLE_SETUP,
    shiftMode: 'manual',
  });
  engine.reset(0, 0, 0, 0);

  const { resolveEffectivePowertrain } = await import('../physics/vehicleConfig');
  const pt = resolveEffectivePowertrain({ ...DEFAULT_VEHICLE_SETUP, shiftMode: 'manual' });
  // Accelerate hard in 1st gear for 6 seconds without pressing shiftUp -> MUST stay in gear 1
  for (let i = 0; i < 720; i++) {
    engine.step(1 / 120, {
      throttle: 1,
      brake: 0,
      steer: 0,
      handbrake: false,
      wheelDirectSteer: true,
      wheelRotationDeg: 270,
    });
  }
  const t1 = engine.getTelemetrySnapshot();
  assert.equal(t1.gear, 1, 'Manual mode must never auto-upshift');
  assert.ok(
    t1.rpm <= pt.redlineRpm * 1.03 && t1.rpm >= pt.redlineRpm * 0.9,
    `Expected rev limiter near redline (${pt.redlineRpm}), got ${t1.rpm}`
  );

  // Press shiftUp once -> shifts to 2nd gear
  engine.step(1 / 120, {
    throttle: 1,
    brake: 0,
    steer: 0,
    handbrake: false,
    shiftUp: true,
    wheelDirectSteer: true,
    wheelRotationDeg: 270,
  });
  assert.equal(engine.getTelemetrySnapshot().gear, 2, 'shiftUp must engage 2nd gear');

  // Verify 1:1 steering wheel rotation for 270deg (half = ±135deg) and 900deg (half = ±450deg)
  engine.step(1 / 120, {
    throttle: 0,
    brake: 0,
    steer: 0.5,
    handbrake: false,
    wheelDirectSteer: true,
    wheelRotationDeg: 270,
  });
  const deg270 = (engine.getTelemetrySnapshot().steerWheelAngleRad * 180) / Math.PI;
  assert.ok(Math.abs(deg270 - 67.5) < 0.2, `Expected 67.5° wheel angle at 0.5 of 270°, got ${deg270}`);

  engine.step(1 / 120, {
    throttle: 0,
    brake: 0,
    steer: -1,
    handbrake: false,
    wheelDirectSteer: true,
    wheelRotationDeg: 900,
  });
  const deg900 = (engine.getTelemetrySnapshot().steerWheelAngleRad * 180) / Math.PI;
  assert.ok(Math.abs(deg900 - -450) < 0.5, `Expected -450° wheel angle at -1 of 900°, got ${deg900}`);
});

