import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KEYBOARD_BRAKE_CONFIG,
  KEYBOARD_THROTTLE_CONFIG,
  GAMEPAD_BTN,
  classifyGamepadKind,
  isXboxEdgeBrowser,
  mapGamepadStickAxis,
  mapGamepadTrigger,
  readStandardGamepadFrame,
  stepKeyboardPedal,
  type GamepadButtonLike,
  type GamepadLike,
} from './gamepadAndInputModel';
import { VehiclePhysicsEngine } from '../physics/vehiclePhysics';
import { createSetupFromBodyType } from '../physics/vehicleConfig';

function makeButtons(
  overrides: Partial<Record<number, { pressed?: boolean; value?: number }>> = {}
): GamepadButtonLike[] {
  const buttons: GamepadButtonLike[] = Array.from({ length: 16 }, () => ({
    pressed: false,
    value: 0,
  }));
  for (const [k, v] of Object.entries(overrides)) {
    const idx = Number(k);
    if (v) {
      buttons[idx] = {
        pressed: v.pressed ?? (v.value ?? 0) > 0.5,
        value: v.value ?? (v.pressed ? 1 : 0),
      };
    }
  }
  return buttons;
}

function makePad(
  id: string,
  axes: number[],
  buttons: GamepadButtonLike[],
  mapping = 'standard'
): GamepadLike {
  return { id, connected: true, mapping, axes, buttons };
}

test('stepKeyboardPedal applies gentle tip-in curve, brisk full travel, fast release, and Shift 50% cap', () => {
  // First 100ms stays gentle (no brutal 0->100% jump)
  let t = 0;
  for (let i = 0; i < 6; i++) {
    t = stepKeyboardPedal(t, true, 1 / 60, KEYBOARD_THROTTLE_CONFIG, false);
  }
  assert.ok(t > 0.14 && t < 0.25, `Throttle after 100ms should be gentle tip-in (~0.19), got ${t.toFixed(3)}`);

  // By ~420ms reaches full 1.00
  for (let i = 0; i < 22; i++) {
    t = stepKeyboardPedal(t, true, 1 / 60, KEYBOARD_THROTTLE_CONFIG, false);
  }
  assert.equal(t, 1, 'Throttle should reach full 1.0 cleanly within ~0.47s');

  // Releasing lifts quickly
  for (let i = 0; i < 10; i++) {
    t = stepKeyboardPedal(t, false, 1 / 60, KEYBOARD_THROTTLE_CONFIG, false);
  }
  assert.equal(t, 0, 'Throttle should release cleanly to 0 within ~0.16s');

  // Shift modifier caps both throttle and brake smoothly at 50%
  let tMod = 0;
  let bMod = 0;
  for (let i = 0; i < 60; i++) {
    tMod = stepKeyboardPedal(tMod, true, 1 / 60, KEYBOARD_THROTTLE_CONFIG, true);
    bMod = stepKeyboardPedal(bMod, true, 1 / 60, KEYBOARD_BRAKE_CONFIG, true);
  }
  assert.equal(tMod, 0.5, 'Shift + gas must cap throttle at 50%');
  assert.equal(bMod, 0.5, 'Shift + brake must cap brake at 50%');

  // Pressing Shift while at 100% smoothly eases back down to 50%
  let eased = 1.0;
  for (let i = 0; i < 10; i++) {
    eased = stepKeyboardPedal(eased, true, 1 / 60, KEYBOARD_THROTTLE_CONFIG, true);
  }
  assert.equal(eased, 0.5, 'Engaging Shift while holding gas should ramp back down to 50%');
});

test('mapGamepadStickAxis enforces 10% anti-drift deadzone and smooth progressive thumb curve', () => {
  assert.equal(mapGamepadStickAxis(0), 0);
  assert.equal(mapGamepadStickAxis(0.08), 0);
  assert.equal(mapGamepadStickAxis(-0.10), 0);

  const slight = mapGamepadStickAxis(0.14);
  assert.ok(slight > 0 && slight < 0.05, `Edge past deadzone must start gently, got ${slight}`);

  const half = mapGamepadStickAxis(0.55);
  assert.ok(half > 0.28 && half < 0.48, `Mid-stick should curve smoothly (< linear), got ${half}`);

  assert.equal(mapGamepadStickAxis(1), 1);
  assert.equal(mapGamepadStickAxis(-1), -1);
});

test('mapGamepadTrigger reads analog RT/LT values 0..1 cleanly with small deadzone', () => {
  assert.equal(mapGamepadTrigger(undefined), 0);
  assert.equal(mapGamepadTrigger({ pressed: false, value: 0.01 }), 0);
  const half = mapGamepadTrigger({ pressed: false, value: 0.51 });
  assert.ok(half > 0.49 && half < 0.52, `Half trigger pull should read ~0.50, got ${half}`);
  assert.equal(mapGamepadTrigger({ pressed: true, value: 1 }), 1);
  assert.equal(mapGamepadTrigger({ pressed: true }), 1);
});

test('readStandardGamepadFrame detects Xbox & PlayStation pads, analog axes, and edge-triggered actions', () => {
  assert.equal(classifyGamepadKind('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox');
  assert.equal(classifyGamepadKind('xinput'), 'xbox');
  assert.equal(classifyGamepadKind('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'playstation');
  assert.equal(classifyGamepadKind('Sony Interactive Entertainment Wireless Controller'), 'playstation');
  assert.equal(classifyGamepadKind('Generic USB Pad'), 'generic');

  // Frame 1: Xbox pad pressed RT=0.65, LT=0.25, stick=+0.6, A held, Y/B/X/RB/LB/Start/D-Pad pressed
  const xboxPad = makePad(
    'Xbox Wireless Controller (STANDARD GAMEPAD)',
    [0.6, 0, 0, 0],
    makeButtons({
      [GAMEPAD_BTN.RT_R2]: { value: 0.65 },
      [GAMEPAD_BTN.LT_L2]: { value: 0.25 },
      [GAMEPAD_BTN.A_CROSS]: { pressed: true },
      [GAMEPAD_BTN.Y_TRIANGLE]: { pressed: true },
      [GAMEPAD_BTN.B_CIRCLE]: { pressed: true },
      [GAMEPAD_BTN.X_SQUARE]: { pressed: true },
      [GAMEPAD_BTN.RB_R1]: { pressed: true },
      [GAMEPAD_BTN.LB_L1]: { pressed: true },
      [GAMEPAD_BTN.DPAD_UP]: { pressed: true },
      [GAMEPAD_BTN.DPAD_DOWN]: { pressed: true },
      [GAMEPAD_BTN.START_MENU]: { pressed: true },
    })
  );

  const f1 = readStandardGamepadFrame([xboxPad], []);
  assert.equal(f1.status.connected, true);
  assert.equal(f1.status.kind, 'xbox');
  assert.ok(f1.throttle > 0.62 && f1.throttle < 0.67);
  assert.ok(f1.brake > 0.22 && f1.brake < 0.26);
  assert.ok(f1.steer > 0.35 && f1.steer < 0.55);
  assert.equal(f1.analogSteerActive, true);
  assert.equal(f1.analogPedalsActive, true);
  assert.equal(f1.handbrake, true);
  assert.equal(f1.actions.toggleCamera, true);
  assert.equal(f1.actions.rightVehicle, true);
  assert.equal(f1.actions.resetVehicle, true);
  assert.equal(f1.actions.toggleHeadlights, true);
  assert.equal(f1.actions.cycleWipers, true);
  assert.equal(f1.actions.toggleHud, true);
  assert.equal(f1.actions.cycleShiftModeNext, true);
  assert.equal(f1.actions.togglePause, true);

  // Frame 2: same buttons still held -> continuous handbrake stays true, discrete actions do NOT re-fire
  const f2 = readStandardGamepadFrame([xboxPad], f1.buttonsPressed);
  assert.equal(f2.handbrake, true);
  assert.equal(f2.actions.toggleCamera, false);
  assert.equal(f2.actions.resetVehicle, false);
  assert.equal(f2.actions.togglePause, false);
  assert.equal(f2.actions.toggleHud, false);

  // D-Pad left triggers previous shift mode
  const psPad = makePad(
    'DualSense Wireless Controller',
    [0, 0, 0, 0],
    makeButtons({ [GAMEPAD_BTN.DPAD_LEFT]: { pressed: true } })
  );
  const f3 = readStandardGamepadFrame([psPad], []);
  assert.equal(f3.status.kind, 'playstation');
  assert.equal(f3.actions.cycleShiftModePrev, true);
  assert.equal(f3.anyInputActive, true);

  // Idle connected pad (e.g. Xbox Edge still in Browser Cursor Mode) reports anyInputActive = false
  const idleXboxPad = makePad(
    'Xbox Wireless Controller (STANDARD GAMEPAD)',
    [0, 0, 0, 0],
    makeButtons()
  );
  const fIdle = readStandardGamepadFrame([idleXboxPad], []);
  assert.equal(fIdle.status.connected, true);
  assert.equal(fIdle.anyInputActive, false);

  // Xbox Edge User-Agent detection
  assert.equal(
    isXboxEdgeBrowser(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0'
    ),
    true
  );
  assert.equal(
    isXboxEdgeBrowser(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0'
    ),
    false
  );
  assert.equal(
    isXboxEdgeBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    ),
    false
  );
});

test('analogSteer gives direct full lock at speed while pneumatic truck brakes still lag realistically', () => {
  const measureSteerDeg = (analogSteer: boolean) => {
    const eng = new VehiclePhysicsEngine();
    eng.reset(0, 60, 0);
    const speedMs = 90 / 3.6;
    eng.vel.z = -speedMs;
    for (let i = 0; i < 60; i++) {
      eng.step(1 / 120, { throttle: 0.2, brake: 0, steer: 1.0, handbrake: false, analogSteer });
      eng.vel.z = -speedMs;
      eng.vel.x = 0;
    }
    return (Math.abs(eng.getTelemetrySnapshot().frontSteerAngleRad) * 180) / Math.PI;
  };

  const kbDeg = measureSteerDeg(false);
  const padDeg = measureSteerDeg(true);
  assert.ok(padDeg > kbDeg + 12, `Analog stick must deliver direct full lock at 90 km/h (pad=${padDeg.toFixed(1)}° vs kb=${kbDeg.toFixed(1)}°)`);
  assert.ok(padDeg > 30, `Analog stick full deflection at 90 km/h should reach >30° (got ${padDeg.toFixed(1)}°)`);

  // Pneumatic truck air brakes still ramp gradually even with analog trigger
  const camion = new VehiclePhysicsEngine();
  camion.setVehicleSetup(createSetupFromBodyType('camion'));
  camion.reset(0, 60, 0);
  camion.vel.z = -18;
  for (let i = 0; i < 12; i++) {
    camion.step(1 / 120, { throttle: 0, brake: 1.0, steer: 0, handbrake: false, analogPedals: true });
  }
  const truckBrakeAfter100ms = camion.getTelemetrySnapshot().brakeApplied;
  assert.ok(
    truckBrakeAfter100ms < 0.45,
    `Heavy truck air brakes must preserve pneumatic build-up lag even with analog trigger (got ${truckBrakeAfter100ms.toFixed(2)})`
  );
});
