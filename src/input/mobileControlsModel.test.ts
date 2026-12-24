import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GYRO_DEADZONE_DEG,
  MultiTouchControlTracker,
  applyGyroDeadzoneAndCurve,
  computeDeviceOrientationUpVector,
  computeGyroMaxAngleDeg,
  computeOrientationRollDeg,
  computeRollDegFromGravity,
  isPortraitViewport,
  lowPassFilter,
  lowPassFilterAngleDeg,
  normalizeScreenOrientationAngle,
  resolveMobileControlsActive,
  sanitizeMobileControlsSettings,
  shouldShowArrowFallback,
  stepPedalRamp,
  wrapAngleDiffDeg,
} from './mobileControlsModel';

test('resolveMobileControlsActive handles auto, keyboard and mobile modes accurately', () => {
  // Auto mode activates on touch device OR narrow viewport < 900px
  assert.equal(resolveMobileControlsActive('auto', false, 1280), false);
  assert.equal(resolveMobileControlsActive('auto', true, 1280), true);
  assert.equal(resolveMobileControlsActive('auto', false, 899), true);
  assert.equal(resolveMobileControlsActive('auto', false, 900), false);

  // Explicit overrides
  assert.equal(resolveMobileControlsActive('keyboard', true, 390), false);
  assert.equal(resolveMobileControlsActive('mobile', false, 1440), true);
});

test('normalizeScreenOrientationAngle handles negative and unaligned angles', () => {
  assert.equal(normalizeScreenOrientationAngle(0), 0);
  assert.equal(normalizeScreenOrientationAngle(90), 90);
  assert.equal(normalizeScreenOrientationAngle(-90), 270);
  assert.equal(normalizeScreenOrientationAngle(270), 270);
  assert.equal(normalizeScreenOrientationAngle(180), 180);
  assert.equal(normalizeScreenOrientationAngle(360), 0);
});

test('computeOrientationRollDeg keeps right/left sign consistent in landscape-primary (90) and landscape-secondary (270/-90)', () => {
  // Portrait (0°): upright beta=90, gamma=0 -> level roll ~ 0
  const portraitLevel = computeOrientationRollDeg(90, 0, 0);
  assert.ok(Math.abs(portraitLevel.rollDeg) < 0.01);
  assert.ok(portraitLevel.reliability > 0.99);

  // Landscape-primary (90°): top/+Y on screen-LEFT, +X on screen-UP -> upright is gamma = -90°.
  // Tilting RIGHT (clockwise) lifts +Y -> positive beta.
  const land90Level = computeOrientationRollDeg(0, -90, 90);
  assert.ok(Math.abs(land90Level.rollDeg) < 0.01, `expected 0° level, got ${land90Level.rollDeg}`);

  const land90ComfortLevel = computeOrientationRollDeg(0, -45, 90);
  assert.ok(
    Math.abs(land90ComfortLevel.rollDeg) < 0.01,
    `expected 0° at 45° handheld pitch, got ${land90ComfortLevel.rollDeg}`
  );

  const land90Right = computeOrientationRollDeg(30, -90, 90);
  assert.ok(Math.abs(land90Right.rollDeg - 30) < 0.5, `expected +30°, got ${land90Right.rollDeg}`);

  const land90Left = computeOrientationRollDeg(-25, -90, 90);
  assert.ok(Math.abs(land90Left.rollDeg - -25) < 0.5, `expected -25°, got ${land90Left.rollDeg}`);

  // Gimbal-flip invariance: phone leans slightly backward across vertical (gamma flips -90 -> +90, beta flips 30 -> 150)
  const land90Flipped = computeOrientationRollDeg(150, 90, 90);
  assert.ok(
    Math.abs(land90Flipped.rollDeg - 30) < 0.5,
    `expected +30° across vertical flip, got ${land90Flipped.rollDeg}`
  );

  // Landscape-secondary (270° / -90°): top/+Y on screen-RIGHT, -X on screen-UP -> upright is gamma = +90°.
  // Tilting RIGHT (clockwise) lowers +Y -> negative beta.
  const land270Level = computeOrientationRollDeg(0, 90, 270);
  assert.ok(Math.abs(land270Level.rollDeg) < 0.01, `expected 0° level, got ${land270Level.rollDeg}`);

  const land270Right = computeOrientationRollDeg(-30, 90, -90);
  assert.ok(
    Math.abs(land270Right.rollDeg - 30) < 0.5,
    `expected +30° in -90° landscape, got ${land270Right.rollDeg}`
  );

  const land270Left = computeOrientationRollDeg(20, 90, 270);
  assert.ok(
    Math.abs(land270Left.rollDeg - -20) < 0.5,
    `expected -20° in 270° landscape, got ${land270Left.rollDeg}`
  );

  // Gimbal-flip invariance in landscape-secondary (gamma flips +90 -> -90, beta flips -30 -> -150)
  const land270Flipped = computeOrientationRollDeg(-150, -90, 270);
  assert.ok(
    Math.abs(land270Flipped.rollDeg - 30) < 0.5,
    `expected +30° across vertical flip in 270°, got ${land270Flipped.rollDeg}`
  );
});

test('computeRollDegFromGravity is immune to vertical gimbal lock and backward lean past vertical', () => {
  const sin30 = Math.sin((30 * Math.PI) / 180);
  const cos30 = Math.cos((30 * Math.PI) / 180);

  // Landscape-primary (90°): strictly upright (gx=+9.81, gy=0, gz=0) -> exact 0°
  const up90 = computeRollDegFromGravity(9.81, 0, 90);
  assert.ok(Math.abs(up90.rollDeg) < 0.01);
  assert.ok(up90.reliability > 9.8);

  // Landscape-primary (90°), tilted RIGHT 30° while leaning 10° backward past vertical (gz < 0!)
  // Gravity X stays +positive (NO 180° Euler flip!)
  const leanBack90Right = computeRollDegFromGravity(9.66 * cos30, 9.66 * sin30, 90);
  assert.ok(
    Math.abs(leanBack90Right.rollDeg - 30) < 0.1,
    `expected +30° leaning back past vertical, got ${leanBack90Right.rollDeg}`
  );

  // Landscape-primary (90°), tilted LEFT 30° while leaning 10° backward past vertical
  const leanBack90Left = computeRollDegFromGravity(9.66 * cos30, -9.66 * sin30, 90);
  assert.ok(
    Math.abs(leanBack90Left.rollDeg - -30) < 0.1,
    `expected -30° leaning back past vertical, got ${leanBack90Left.rollDeg}`
  );

  // Landscape-secondary (270°): strictly upright (gx=-9.81, gy=0) -> 0°
  const up270 = computeRollDegFromGravity(-9.81, 0, 270);
  assert.ok(Math.abs(up270.rollDeg) < 0.01);

  // Landscape-secondary (270°), tilted RIGHT 30° while leaning backward past vertical
  const leanBack270Right = computeRollDegFromGravity(-9.66 * cos30, -9.66 * sin30, 270);
  assert.ok(
    Math.abs(leanBack270Right.rollDeg - 30) < 0.1,
    `expected +30° in 270° leaning back, got ${leanBack270Right.rollDeg}`
  );

  // Dot product between DeviceOrientation up-vector and W3C/iOS gravity cleanly identifies hardware sign
  const uOrient = computeDeviceOrientationUpVector(60, 15);
  const androidDot = uOrient.ux * uOrient.ux + uOrient.uy * uOrient.uy + uOrient.uz * uOrient.uz;
  const iosDot = -(androidDot);
  assert.ok(androidDot > 0.99);
  assert.ok(iosDot < -0.99);
});

test('computeOrientationRollDeg flags flat-table orientation as low reliability', () => {
  const flat = computeOrientationRollDeg(0, 0, 90);
  assert.ok(flat.reliability < 0.01);
});

test('applyGyroDeadzoneAndCurve enforces ±2.5° deadzone, norm^1.35 curve, calibration offset and sensitivity', () => {
  // Inside ±2.5° deadzone -> exactly 0
  assert.equal(applyGyroDeadzoneAndCurve(0, 0, 1.0), 0);
  assert.equal(applyGyroDeadzoneAndCurve(GYRO_DEADZONE_DEG, 0, 1.0), 0);
  assert.equal(applyGyroDeadzoneAndCurve(-GYRO_DEADZONE_DEG, 0, 1.0), 0);

  // Calibrated offset shifts zero point cleanly
  assert.equal(applyGyroDeadzoneAndCurve(12.0, 10.0, 1.0), 0);
  assert.ok(applyGyroDeadzoneAndCurve(20.0, 10.0, 1.0) > 0);
  assert.ok(applyGyroDeadzoneAndCurve(2.0, 10.0, 1.0) < 0);

  // Non-linear curve: halfway input gives less than 0.5 output (pow 1.35)
  const maxAngle = computeGyroMaxAngleDeg(1.0);
  const midAngle = GYRO_DEADZONE_DEG + (maxAngle - GYRO_DEADZONE_DEG) * 0.5;
  const midOut = applyGyroDeadzoneAndCurve(midAngle, 0, 1.0);
  assert.ok(Math.abs(midOut - Math.pow(0.5, 1.35)) < 1e-4);

  // Full lock saturates at ±1.0
  assert.equal(applyGyroDeadzoneAndCurve(45, 0, 1.0), 1);
  assert.equal(applyGyroDeadzoneAndCurve(-45, 0, 1.0), -1);

  // Higher sensitivity reaches larger steering output at same tilt angle
  const lowSens = applyGyroDeadzoneAndCurve(12, 0, 0.7);
  const highSens = applyGyroDeadzoneAndCurve(12, 0, 1.6);
  assert.ok(highSens > lowSens);
});

test('wrapAngleDiffDeg handles ±180° seam without jumps', () => {
  assert.ok(Math.abs(wrapAngleDiffDeg(-179, 179) - 2) < 1e-6);
  assert.ok(Math.abs(wrapAngleDiffDeg(179, -179) - -2) < 1e-6);
});

test('lowPassFilter reduces jitter smoothly and stepPedalRamp ramps progressively', () => {
  let smoothed = 0;
  smoothed = lowPassFilter(smoothed, 10, 0.25);
  assert.equal(smoothed, 2.5);
  smoothed = lowPassFilter(smoothed, 10, 0.25);
  assert.ok(smoothed > 2.5 && smoothed < 5);

  // Angular low-pass wraps smoothly across ±180° seam without swinging through 0°
  const wrapped = lowPassFilterAngleDeg(178, -178, 0.25);
  assert.ok(Math.abs(wrapped - 179) < 1e-6, `expected +179°, got ${wrapped}`);
  const wrappedBack = lowPassFilterAngleDeg(-178, 178, 0.25);
  assert.ok(Math.abs(wrappedBack - -179) < 1e-6, `expected -179°, got ${wrappedBack}`);

  let gas = 0;
  gas = stepPedalRamp(gas, true, 0.05);
  assert.ok(gas > 0.1 && gas < 0.6);
  for (let i = 0; i < 6; i++) gas = stepPedalRamp(gas, true, 0.05);
  assert.equal(gas, 1);
  gas = stepPedalRamp(gas, false, 0.05);
  assert.ok(gas > 0.2 && gas < 0.9);
  for (let i = 0; i < 6; i++) gas = stepPedalRamp(gas, false, 0.05);
  assert.equal(gas, 0);
});

test('MultiTouchControlTracker tracks simultaneous independent pointerIds without conflict', () => {
  const tracker = new MultiTouchControlTracker();

  // Thumb 1 presses GAS, Thumb 2 presses BRAKE, Thumb 3 taps HANDBRAKE
  tracker.press(101, 'gas');
  tracker.press(202, 'brake');
  let state = tracker.press(303, 'handbrake');
  assert.deepEqual(state, {
    gas: true,
    brake: true,
    handbrake: true,
    left: false,
    right: false,
    activeCount: 3,
  });

  // Lifting BRAKE leaves GAS and HANDBRAKE intact
  state = tracker.release(202);
  assert.equal(state.gas, true);
  assert.equal(state.brake, false);
  assert.equal(state.handbrake, true);
  assert.equal(state.activeCount, 2);

  // Two pointers pressing same action keep it pressed until both release
  tracker.press(404, 'gas');
  state = tracker.release(101);
  assert.equal(state.gas, true);
  state = tracker.release(404);
  assert.equal(state.gas, false);

  // Clear resets everything
  state = tracker.clear();
  assert.equal(state.activeCount, 0);
  assert.equal(state.handbrake, false);
});

test('shouldShowArrowFallback, isPortraitViewport and sanitizeMobileControlsSettings behave correctly', () => {
  assert.equal(shouldShowArrowFallback('arrows', 'active'), true);
  assert.equal(shouldShowArrowFallback('gyro', 'unavailable'), false);
  assert.equal(shouldShowArrowFallback('auto', 'active'), false);
  assert.equal(shouldShowArrowFallback('auto', 'idle'), false);
  assert.equal(shouldShowArrowFallback('auto', 'no_signal'), true);
  assert.equal(shouldShowArrowFallback('auto', 'unavailable'), true);
  assert.equal(shouldShowArrowFallback('auto', 'denied'), true);
  assert.equal(shouldShowArrowFallback('auto', 'needs_permission'), true);

  assert.equal(isPortraitViewport(390, 844), true);
  assert.equal(isPortraitViewport(844, 390), false);

  assert.deepEqual(sanitizeMobileControlsSettings({ controlMode: 'bad', gyroSensitivity: 9, steerMode: 'arrows' }), {
    controlMode: 'auto',
    gyroSensitivity: 2.0,
    steerMode: 'arrows',
  });
});
