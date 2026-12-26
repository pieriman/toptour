export type GamepadKind = 'xbox' | 'playstation' | 'generic';

export interface GamepadStatus {
  connected: boolean;
  kind: GamepadKind;
  label: string;
  /** True once at least one real Gamepad API axis/button signal has been read for this connected pad */
  receivingInput?: boolean;
}

export const DISCONNECTED_GAMEPAD_STATUS: GamepadStatus = {
  connected: false,
  kind: 'generic',
  label: '',
  receivingInput: false,
};

/** Detects Microsoft Edge running on Xbox One / Xbox Series consoles */
export function isXboxEdgeBrowser(userAgent?: string): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent
        : '';
  return /\bXbox\b/i.test(ua);
}

/** Minimal structural shape matching standard browser Gamepad objects for pure testing */
export interface GamepadButtonLike {
  pressed: boolean;
  value?: number;
}

export interface GamepadLike {
  id: string;
  connected: boolean;
  mapping?: string;
  axes: ReadonlyArray<number>;
  buttons: ReadonlyArray<GamepadButtonLike>;
}

export interface KeyboardPedalConfig {
  /** Initial tip-in speed from 0% toward ~30% so taps feel soft like a real foot */
  initialAttackPerSec: number;
  /** Main ramp speed from ~30% to 100% once pedal travel commits */
  mainAttackPerSec: number;
  /** Smooth lift-off release rate */
  releasePerSec: number;
  /** Threshold splitting gentle tip-in from main ramp */
  kneeValue: number;
  /** Partial cap when Shift modifier is held (50% gas or gentle braking) */
  precisionCap: number;
}

export const KEYBOARD_THROTTLE_CONFIG: KeyboardPedalConfig = {
  initialAttackPerSec: 1.9,
  mainAttackPerSec: 3.1,
  releasePerSec: 7.5,
  kneeValue: 0.30,
  precisionCap: 0.50,
};

export const KEYBOARD_BRAKE_CONFIG: KeyboardPedalConfig = {
  initialAttackPerSec: 2.1,
  mainAttackPerSec: 3.6,
  releasePerSec: 8.5,
  kneeValue: 0.32,
  precisionCap: 0.50,
};

export const GAMEPAD_STICK_DEADZONE = 0.10;
export const GAMEPAD_STICK_EXPONENT = 1.45;
export const GAMEPAD_TRIGGER_DEADZONE = 0.02;

/** Standard W3C Gamepad API button indices (Xbox / PlayStation DualShock / DualSense) */
export const GAMEPAD_BTN = {
  A_CROSS: 0,
  B_CIRCLE: 1,
  X_SQUARE: 2,
  Y_TRIANGLE: 3,
  LB_L1: 4,
  RB_R1: 5,
  LT_L2: 6,
  RT_R2: 7,
  SELECT_SHARE: 8,
  START_MENU: 9,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
} as const;

export interface GamepadActions {
  toggleCamera: boolean;
  rightVehicle: boolean;
  resetVehicle: boolean;
  toggleHeadlights: boolean;
  cycleWipers: boolean;
  toggleHud: boolean;
  cycleShiftModeNext: boolean;
  cycleShiftModePrev: boolean;
  togglePause: boolean;
}

export interface GamepadFrameState {
  status: GamepadStatus;
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  /** True when stick is actively steered or any driving axis is non-zero */
  analogSteerActive: boolean;
  /** True when RT/LT analog triggers are being pressed */
  analogPedalsActive: boolean;
  /** True when any analog stick, trigger, or button reports live Gamepad API input */
  anyInputActive: boolean;
  /** Current raw digital button states for rising-edge comparison */
  buttonsPressed: boolean[];
  actions: GamepadActions;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Progressive S-like foot curve for binary keyboard gas/brake keys.
 * Tip-in (0 -> kneeValue) rises softly to prevent harsh wheelspin or instant lockup in the first 100ms,
 * then builds cleanly to 1.0 (or 0.50 when Shift is held).
 */
export function stepKeyboardPedal(
  current: number,
  pressed: boolean,
  dtSec: number,
  cfg: KeyboardPedalConfig,
  precisionModifier = false
): number {
  const safeCur = clamp01(current);
  const dt = Math.min(Math.max(dtSec, 0), 0.1);
  if (dt <= 0) return safeCur;

  const target = pressed ? (precisionModifier ? cfg.precisionCap : 1.0) : 0;

  if (safeCur < target) {
    // Two-stage foot-travel curve: gentle initial tip-in, firmer push past the knee
    const rate = safeCur < cfg.kneeValue ? cfg.initialAttackPerSec : cfg.mainAttackPerSec;
    return Math.min(target, safeCur + rate * dt);
  }
  if (safeCur > target) {
    return Math.max(target, safeCur - cfg.releasePerSec * dt);
  }
  return safeCur;
}

/**
 * Maps raw left-stick X axis (-1..+1) through an anti-drift center deadzone and smooth thumb curve.
 */
export function mapGamepadStickAxis(
  rawAxis: number,
  deadzone = GAMEPAD_STICK_DEADZONE,
  exponent = GAMEPAD_STICK_EXPONENT
): number {
  if (!Number.isFinite(rawAxis)) return 0;
  const clamped = Math.max(-1, Math.min(1, rawAxis));
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;
  const rescaled = (abs - deadzone) / Math.max(0.05, 1 - deadzone);
  const curved = Math.pow(rescaled, exponent);
  return clamped >= 0 ? curved : -curved;
}

/**
 * Reads an analog trigger (RT/R2 or LT/L2) from a standard GamepadButton entry.
 */
export function mapGamepadTrigger(
  button: GamepadButtonLike | undefined,
  deadzone = GAMEPAD_TRIGGER_DEADZONE
): number {
  if (!button) return 0;
  const raw =
    typeof button.value === 'number' && Number.isFinite(button.value)
      ? button.value
      : button.pressed
        ? 1
        : 0;
  const clamped = clamp01(raw);
  if (clamped <= deadzone) return 0;
  return clamp01((clamped - deadzone) / Math.max(0.05, 1 - deadzone));
}

export function classifyGamepadKind(id: string): GamepadKind {
  const lower = (id || '').toLowerCase();
  if (
    lower.includes('xbox') ||
    lower.includes('xinput') ||
    lower.includes('045e') ||
    lower.includes('microsoft')
  ) {
    return 'xbox';
  }
  if (
    lower.includes('playstation') ||
    lower.includes('dualshock') ||
    lower.includes('dualsense') ||
    lower.includes('wireless controller') ||
    lower.includes('sony') ||
    lower.includes('054c')
  ) {
    return 'playstation';
  }
  return 'generic';
}

export function formatGamepadLabel(kind: GamepadKind): string {
  if (kind === 'xbox') return 'Controller Xbox';
  if (kind === 'playstation') return 'Controller PlayStation';
  return 'Controller';
}

export function selectActiveGamepad(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>
): GamepadLike | null {
  let fallback: GamepadLike | null = null;
  for (let i = 0; i < gamepads.length; i++) {
    const pad = gamepads[i];
    if (!pad || !pad.connected) continue;
    if (pad.mapping === 'standard') return pad;
    if (!fallback && pad.axes.length >= 2 && pad.buttons.length >= 8) {
      fallback = pad;
    }
  }
  return fallback;
}

export function emptyGamepadActions(): GamepadActions {
  return {
    toggleCamera: false,
    rightVehicle: false,
    resetVehicle: false,
    toggleHeadlights: false,
    cycleWipers: false,
    toggleHud: false,
    cycleShiftModeNext: false,
    cycleShiftModePrev: false,
    togglePause: false,
  };
}

/**
 * Pure per-frame standard Gamepad reader supporting Xbox (including Xbox Edge) and PlayStation controllers.
 */
export function readStandardGamepadFrame(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>,
  prevButtonsPressed: ReadonlyArray<boolean>
): GamepadFrameState {
  const pad = selectActiveGamepad(gamepads);
  if (!pad) {
    return {
      status: DISCONNECTED_GAMEPAD_STATUS,
      throttle: 0,
      brake: 0,
      steer: 0,
      handbrake: false,
      analogSteerActive: false,
      analogPedalsActive: false,
      anyInputActive: false,
      buttonsPressed: [],
      actions: emptyGamepadActions(),
    };
  }

  const kind = classifyGamepadKind(pad.id);
  const status: GamepadStatus = {
    connected: true,
    kind,
    label: formatGamepadLabel(kind),
  };

  const buttonsPressed = pad.buttons.map((b) => Boolean(b?.pressed || (b?.value ?? 0) > 0.55));
  const justPressed = (index: number): boolean =>
    Boolean(buttonsPressed[index]) && !Boolean(prevButtonsPressed[index]);

  const rawStickX = pad.axes[0] ?? 0;
  const steer = mapGamepadStickAxis(rawStickX);
  const throttle = mapGamepadTrigger(pad.buttons[GAMEPAD_BTN.RT_R2]);
  const brake = mapGamepadTrigger(pad.buttons[GAMEPAD_BTN.LT_L2]);
  const handbrake = Boolean(pad.buttons[GAMEPAD_BTN.A_CROSS]?.pressed);

  const analogSteerActive = Math.abs(steer) > 0;
  const analogPedalsActive = throttle > 0 || brake > 0;
  const anyInputActive =
    analogPedalsActive || analogSteerActive || handbrake || buttonsPressed.some(Boolean);

  return {
    status,
    throttle,
    brake,
    steer,
    handbrake,
    analogSteerActive,
    analogPedalsActive,
    anyInputActive,
    buttonsPressed,
    actions: {
      toggleCamera: justPressed(GAMEPAD_BTN.Y_TRIANGLE),
      rightVehicle: justPressed(GAMEPAD_BTN.B_CIRCLE),
      resetVehicle: justPressed(GAMEPAD_BTN.X_SQUARE),
      toggleHeadlights: justPressed(GAMEPAD_BTN.RB_R1),
      cycleWipers: justPressed(GAMEPAD_BTN.LB_L1),
      toggleHud: justPressed(GAMEPAD_BTN.DPAD_UP),
      cycleShiftModeNext:
        justPressed(GAMEPAD_BTN.DPAD_DOWN) || justPressed(GAMEPAD_BTN.DPAD_RIGHT),
      cycleShiftModePrev: justPressed(GAMEPAD_BTN.DPAD_LEFT),
      togglePause: justPressed(GAMEPAD_BTN.START_MENU),
    },
  };
}
