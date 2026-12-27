import type { GamepadLike } from './gamepadAndInputModel';

export type WheelRotationDeg = 270 | 360 | 540 | 900 | 1080;

export const WHEEL_ROTATION_OPTIONS: ReadonlyArray<{
  deg: WheelRotationDeg;
  label: string;
  hint: string;
}> = [
  { deg: 270, label: '270°', hint: 'Thrustmaster RGT / classici' },
  { deg: 360, label: '360°', hint: 'Formula / rally compatti' },
  { deg: 540, label: '540°', hint: 'Rally / drift rapido' },
  { deg: 900, label: '900°', hint: 'Logitech G29/G923 / T300' },
  { deg: 1080, label: '1080°', hint: 'Thrustmaster T300 / moderni' },
];

export const WHEEL_STORAGE_KEY = 'vehicle_lab_wheel_calibration_v1';

export interface WheelAxisBinding {
  gamepadIndex: number;
  gamepadId: string;
  kind: 'axis';
  index: number;
  /** Value read at rest/center */
  restValue: number;
  /** Value read at full press (for pedals) or full left (for steering) */
  minValue: number;
  /** Value read at full right (for steering); unused for single pedals */
  maxValue: number;
}

export interface WheelButtonBinding {
  gamepadIndex: number;
  gamepadId: string;
  kind: 'button';
  index: number;
  /** If true, reads analog button.value in 0..1 */
  analog?: boolean;
}

export type WheelInputBinding = WheelAxisBinding | WheelButtonBinding;

export interface WheelActionBindings {
  shiftUp: WheelButtonBinding | null;
  shiftDown: WheelButtonBinding | null;
  handbrake: WheelInputBinding | null;
  toggleCamera: WheelButtonBinding | null;
  rightVehicle: WheelButtonBinding | null;
  togglePause: WheelButtonBinding | null;
}

export interface WheelCalibrationData {
  calibrated: boolean;
  gamepadIndex: number | null;
  gamepadId: string;
  steer: WheelAxisBinding | null;
  throttle: WheelInputBinding | null;
  brake: WheelInputBinding | null;
  /** Automatically set when throttle & brake share the same axis moving in opposite directions */
  combinedPedals: boolean;
  actions: WheelActionBindings;
}

export interface WheelCalibrationConfig {
  /** When true and a calibrated wheel is connected, switches steering to direct 1:1 mode */
  enabled: boolean;
  /** Physical lock-to-lock wheel rotation angle */
  rotationDeg: WheelRotationDeg;
  /** Center/pedal deadzone percentage (0..10) */
  deadzonePct: number;
  /** Response exponent / linearity (1.0 = pure linear 1:1) */
  linearity: number;
  data: WheelCalibrationData;
}

export const EMPTY_WHEEL_ACTIONS: WheelActionBindings = {
  shiftUp: null,
  shiftDown: null,
  handbrake: null,
  toggleCamera: null,
  rightVehicle: null,
  togglePause: null,
};

export const DEFAULT_WHEEL_CALIBRATION: WheelCalibrationData = {
  calibrated: false,
  gamepadIndex: null,
  gamepadId: '',
  steer: null,
  throttle: null,
  brake: null,
  combinedPedals: false,
  actions: { ...EMPTY_WHEEL_ACTIONS },
};

export const DEFAULT_WHEEL_CONFIG: WheelCalibrationConfig = {
  enabled: false,
  rotationDeg: 270,
  deadzonePct: 2,
  linearity: 1.0,
  data: DEFAULT_WHEEL_CALIBRATION,
};

export interface WheelFrameActions {
  shiftUp: boolean;
  shiftDown: boolean;
  toggleCamera: boolean;
  rightVehicle: boolean;
  togglePause: boolean;
}

export interface WheelFrameOutput {
  connected: boolean;
  active: boolean;
  gamepadLabel: string;
  steer: number; // -1 (left) .. +1 (right)
  throttle: number; // 0..1
  brake: number; // 0..1
  handbrake: boolean;
  handbrakeValue: number; // 0..1 (for live wizard bar when clutch/3rd pedal is mapped)
  anyInputActive: boolean;
  buttonsPressed: boolean[];
  actions: WheelFrameActions;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v <= min ? min : v >= max ? max : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

/**
 * Resolves the active Gamepad object for a binding or global wheel config.
 * Matches by exact index & id first, then by id substring, finally by index fallback.
 */
export function resolveWheelGamepad(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>,
  preferredIndex: number | null,
  preferredId: string
): { pad: GamepadLike; index: number } | null {
  if (preferredIndex !== null) {
    const exact = gamepads[preferredIndex];
    if (exact && exact.connected && (!preferredId || exact.id === preferredId)) {
      return { pad: exact, index: preferredIndex };
    }
  }
  if (preferredId) {
    for (let i = 0; i < gamepads.length; i++) {
      const p = gamepads[i];
      if (p && p.connected && p.id === preferredId) {
        return { pad: p, index: i };
      }
    }
  }
  if (preferredIndex !== null) {
    const byIdx = gamepads[preferredIndex];
    if (byIdx && byIdx.connected) {
      return { pad: byIdx, index: preferredIndex };
    }
  }
  return null;
}

/**
 * Maps a raw steering axis reading to -1 (left) .. +1 (right) using exact calibrated
 * left extreme (minValue), center (restValue), and right extreme (maxValue).
 * Pure linear 1:1 when linearity === 1.0.
 */
export function normalizeWheelSteer(
  rawValue: number,
  binding: WheelAxisBinding,
  deadzonePct: number,
  linearity = 1.0
): number {
  if (!Number.isFinite(rawValue)) return 0;
  const center = binding.restValue;
  const leftVal = binding.minValue;
  const rightVal = binding.maxValue;

  const leftSpan = leftVal - center;
  const rightSpan = rightVal - center;
  if (Math.abs(leftSpan) < 0.05 || Math.abs(rightSpan) < 0.05) {
    return 0;
  }

  let normalized = 0;
  const delta = rawValue - center;
  if (Math.sign(delta) === Math.sign(rightSpan)) {
    normalized = delta / rightSpan;
  } else if (Math.sign(delta) === Math.sign(leftSpan)) {
    normalized = -(delta / leftSpan);
  }
  normalized = clamp(normalized, -1, 1);

  const dz = clamp(deadzonePct, 0, 15) / 100;
  const abs = Math.abs(normalized);
  if (abs <= dz) return 0;

  const rescaled = clamp01((abs - dz) / Math.max(0.05, 1 - dz));
  const exp = clamp(linearity, 0.5, 2.5);
  const curved = exp === 1 ? rescaled : Math.pow(rescaled, exp);
  return normalized >= 0 ? curved : -curved;
}

/**
 * Maps a calibrated pedal input (axis OR analog button) to 0..1.
 * Automatically handles normal (0 -> +1), full-range (-1 -> +1), inverted (+1 -> -1),
 * and half-axis combined pedals (rest = 0, gas = -1, brake = +1 or vice-versa).
 */
export function normalizeWheelPedal(
  pad: GamepadLike | null,
  binding: WheelInputBinding | null,
  deadzonePct: number,
  linearity = 1.0
): number {
  if (!pad || !binding) return 0;
  let normalized = 0;

  if (binding.kind === 'button') {
    const btn = pad.buttons[binding.index];
    if (!btn) return 0;
    normalized =
      typeof btn.value === 'number' && Number.isFinite(btn.value)
        ? clamp01(btn.value)
        : btn.pressed
          ? 1
          : 0;
  } else {
    const raw = pad.axes[binding.index];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
    const span = binding.minValue - binding.restValue;
    if (Math.abs(span) < 0.05) return 0;
    // Project strictly along restValue -> minValue so opposite movement (e.g. combined pedals) clamps cleanly to 0
    normalized = clamp01((raw - binding.restValue) / span);
  }

  const dz = clamp(deadzonePct, 0, 15) / 100;
  if (normalized <= dz) return 0;
  const rescaled = clamp01((normalized - dz) / Math.max(0.05, 1 - dz));
  const exp = clamp(linearity, 0.5, 2.5);
  return exp === 1 ? rescaled : Math.pow(rescaled, exp);
}

/**
 * Returns true when gas and brake share the exact same axis moving in opposite directions
 * from rest (classic "Combined Pedals" mode found on Thrustmaster RGT, Momo, early Logitech wheels).
 */
export function detectCombinedPedals(
  throttle: WheelInputBinding | null,
  brake: WheelInputBinding | null
): boolean {
  if (!throttle || !brake) return false;
  if (throttle.kind !== 'axis' || brake.kind !== 'axis') return false;
  if (throttle.index !== brake.index) return false;
  if (throttle.gamepadId !== brake.gamepadId) return false;
  const tDir = Math.sign(throttle.minValue - throttle.restValue);
  const bDir = Math.sign(brake.minValue - brake.restValue);
  return tDir !== 0 && bDir !== 0 && tDir === -bDir;
}

/**
 * Finds the axis with the largest deviation from a baseline snapshot across all connected gamepads.
 */
export function findStrongestAxisMove(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>,
  baselineByPad: ReadonlyMap<number, ReadonlyArray<number>>,
  threshold = 0.25,
  allowedGamepadIndex: number | null = null
): { gamepadIndex: number; gamepadId: string; axisIndex: number; value: number; baseline: number; delta: number } | null {
  let best: {
    gamepadIndex: number;
    gamepadId: string;
    axisIndex: number;
    value: number;
    baseline: number;
    delta: number;
  } | null = null;

  for (let gi = 0; gi < gamepads.length; gi++) {
    const pad = gamepads[gi];
    if (!pad || !pad.connected) continue;
    if (allowedGamepadIndex !== null && gi !== allowedGamepadIndex) continue;
    const base = baselineByPad.get(gi);
    for (let ai = 0; ai < pad.axes.length; ai++) {
      const val = pad.axes[ai];
      if (!Number.isFinite(val)) continue;
      const bVal = base && Number.isFinite(base[ai]) ? base[ai] : 0;
      const delta = Math.abs(val - bVal);
      if (delta >= threshold && (!best || delta > best.delta)) {
        best = {
          gamepadIndex: gi,
          gamepadId: pad.id,
          axisIndex: ai,
          value: val,
          baseline: bVal,
          delta,
        };
      }
    }
  }
  return best;
}

/**
 * Finds the first newly pressed button across connected gamepads (for wizard binding).
 */
export function findNewlyPressedButton(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>,
  prevByPad: ReadonlyMap<number, ReadonlyArray<boolean>>,
  allowedGamepadIndex: number | null = null
): { gamepadIndex: number; gamepadId: string; buttonIndex: number; analog: boolean } | null {
  for (let gi = 0; gi < gamepads.length; gi++) {
    const pad = gamepads[gi];
    if (!pad || !pad.connected) continue;
    if (allowedGamepadIndex !== null && gi !== allowedGamepadIndex) continue;
    const prev = prevByPad.get(gi);
    for (let bi = 0; bi < pad.buttons.length; bi++) {
      const btn = pad.buttons[bi];
      const pressed = Boolean(btn?.pressed || (btn?.value ?? 0) > 0.6);
      const wasPressed = Boolean(prev?.[bi]);
      if (pressed && !wasPressed) {
        const val = typeof btn?.value === 'number' ? btn.value : 1;
        return {
          gamepadIndex: gi,
          gamepadId: pad.id,
          buttonIndex: bi,
          analog: val > 0.05 && val < 0.98,
        };
      }
    }
  }
  return null;
}

export function isWheelBindingConnected(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>,
  config: WheelCalibrationConfig
): boolean {
  if (!config.data.calibrated) return false;
  return (
    resolveWheelGamepad(gamepads, config.data.gamepadIndex, config.data.gamepadId) !== null
  );
}

export function formatWheelLabel(id: string): string {
  const clean = (id || '').trim();
  if (!clean) return 'Volante USB';
  // Trim trailing USB vendor/product IDs in parentheses for crisp UI badges
  const short = clean.replace(/\s*\([^)]*Vendor[^)]*\)\s*/gi, '').trim();
  return short.length > 34 ? `${short.slice(0, 32)}…` : short || 'Volante USB';
}

function readButtonPressed(
  pad: GamepadLike | null,
  binding: WheelButtonBinding | null
): boolean {
  if (!pad || !binding) return false;
  const btn = pad.buttons[binding.index];
  if (!btn) return false;
  return Boolean(btn.pressed || (btn.value ?? 0) > 0.55);
}

/**
 * Reads calibrated steering wheel, pedals, and edge-triggered actions for a single frame.
 */
export function readWheelFrame(
  gamepads: ReadonlyArray<GamepadLike | null | undefined>,
  config: WheelCalibrationConfig,
  prevButtonsPressed: ReadonlyArray<boolean>
): WheelFrameOutput {
  const emptyActions: WheelFrameActions = {
    shiftUp: false,
    shiftDown: false,
    toggleCamera: false,
    rightVehicle: false,
    togglePause: false,
  };

  if (!config.data.calibrated) {
    return {
      connected: false,
      active: false,
      gamepadLabel: '',
      steer: 0,
      throttle: 0,
      brake: 0,
      handbrake: false,
      handbrakeValue: 0,
      anyInputActive: false,
      buttonsPressed: [],
      actions: emptyActions,
    };
  }

  const resolved = resolveWheelGamepad(
    gamepads,
    config.data.gamepadIndex,
    config.data.gamepadId
  );
  if (!resolved) {
    return {
      connected: false,
      active: false,
      gamepadLabel: '',
      steer: 0,
      throttle: 0,
      brake: 0,
      handbrake: false,
      handbrakeValue: 0,
      anyInputActive: false,
      buttonsPressed: [],
      actions: emptyActions,
    };
  }

  const pad = resolved.pad;
  const buttonsPressed = pad.buttons.map((b) => Boolean(b?.pressed || (b?.value ?? 0) > 0.55));
  const justPressed = (binding: WheelButtonBinding | null): boolean => {
    if (!binding) return false;
    const isNow = readButtonPressed(pad, binding);
    const wasPrev = Boolean(prevButtonsPressed[binding.index]);
    return isNow && !wasPrev;
  };

  const steerRaw = config.data.steer ? (pad.axes[config.data.steer.index] ?? config.data.steer.restValue) : 0;
  const steer = config.data.steer
    ? normalizeWheelSteer(steerRaw, config.data.steer, config.deadzonePct, config.linearity)
    : 0;

  const throttle = normalizeWheelPedal(pad, config.data.throttle, config.deadzonePct, 1.0);
  const brake = normalizeWheelPedal(pad, config.data.brake, config.deadzonePct, 1.0);

  let handbrakeValue = 0;
  let handbrake = false;
  if (config.data.actions.handbrake) {
    if (config.data.actions.handbrake.kind === 'axis') {
      handbrakeValue = normalizeWheelPedal(pad, config.data.actions.handbrake, Math.max(2, config.deadzonePct), 1.0);
      handbrake = handbrakeValue > 0.35;
    } else {
      handbrake = readButtonPressed(pad, config.data.actions.handbrake);
      handbrakeValue = handbrake ? 1 : 0;
    }
  }

  const actions: WheelFrameActions = {
    shiftUp: justPressed(config.data.actions.shiftUp),
    shiftDown: justPressed(config.data.actions.shiftDown),
    toggleCamera: justPressed(config.data.actions.toggleCamera),
    rightVehicle: justPressed(config.data.actions.rightVehicle),
    togglePause: justPressed(config.data.actions.togglePause),
  };

  const anyInputActive =
    Math.abs(steer) > 0.01 ||
    throttle > 0.01 ||
    brake > 0.01 ||
    handbrake ||
    buttonsPressed.some(Boolean);

  return {
    connected: true,
    active: config.enabled && config.data.calibrated,
    gamepadLabel: formatWheelLabel(pad.id),
    steer,
    throttle,
    brake,
    handbrake,
    handbrakeValue,
    anyInputActive,
    buttonsPressed,
    actions,
  };
}

function isValidRotation(v: unknown): v is WheelRotationDeg {
  return v === 270 || v === 360 || v === 540 || v === 900 || v === 1080;
}

export function sanitizeWheelConfig(raw: unknown): WheelCalibrationConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_WHEEL_CONFIG;
  const obj = raw as Record<string, unknown>;
  const dataRaw = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  const actionsRaw =
    dataRaw && dataRaw.actions && typeof dataRaw.actions === 'object'
      ? (dataRaw.actions as Record<string, unknown>)
      : {};

  const parseAxis = (v: unknown): WheelAxisBinding | null => {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    if (o.kind !== 'axis' || typeof o.index !== 'number') return null;
    return {
      gamepadIndex: typeof o.gamepadIndex === 'number' ? o.gamepadIndex : 0,
      gamepadId: typeof o.gamepadId === 'string' ? o.gamepadId : '',
      kind: 'axis',
      index: o.index,
      restValue: typeof o.restValue === 'number' && Number.isFinite(o.restValue) ? o.restValue : 0,
      minValue: typeof o.minValue === 'number' && Number.isFinite(o.minValue) ? o.minValue : -1,
      maxValue: typeof o.maxValue === 'number' && Number.isFinite(o.maxValue) ? o.maxValue : 1,
    };
  };

  const parseBtn = (v: unknown): WheelButtonBinding | null => {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    if (o.kind !== 'button' || typeof o.index !== 'number') return null;
    return {
      gamepadIndex: typeof o.gamepadIndex === 'number' ? o.gamepadIndex : 0,
      gamepadId: typeof o.gamepadId === 'string' ? o.gamepadId : '',
      kind: 'button',
      index: o.index,
      analog: Boolean(o.analog),
    };
  };

  const parseAny = (v: unknown): WheelInputBinding | null => parseAxis(v) ?? parseBtn(v);

  const steer = dataRaw ? parseAxis(dataRaw.steer) : null;
  const throttle = dataRaw ? parseAny(dataRaw.throttle) : null;
  const brake = dataRaw ? parseAny(dataRaw.brake) : null;
  const calibrated = Boolean(dataRaw?.calibrated && steer && throttle && brake);

  return {
    enabled: Boolean(obj.enabled),
    rotationDeg: isValidRotation(obj.rotationDeg) ? obj.rotationDeg : 270,
    deadzonePct:
      typeof obj.deadzonePct === 'number' && Number.isFinite(obj.deadzonePct)
        ? clamp(obj.deadzonePct, 0, 10)
        : 2,
    linearity:
      typeof obj.linearity === 'number' && Number.isFinite(obj.linearity)
        ? clamp(obj.linearity, 0.5, 2.0)
        : 1.0,
    data: {
      calibrated,
      gamepadIndex:
        typeof dataRaw?.gamepadIndex === 'number' ? dataRaw.gamepadIndex : null,
      gamepadId: typeof dataRaw?.gamepadId === 'string' ? dataRaw.gamepadId : '',
      steer,
      throttle,
      brake,
      combinedPedals: detectCombinedPedals(throttle, brake),
      actions: {
        shiftUp: parseBtn(actionsRaw.shiftUp),
        shiftDown: parseBtn(actionsRaw.shiftDown),
        handbrake: parseAny(actionsRaw.handbrake),
        toggleCamera: parseBtn(actionsRaw.toggleCamera),
        rightVehicle: parseBtn(actionsRaw.rightVehicle),
        togglePause: parseBtn(actionsRaw.togglePause),
      },
    },
  };
}

export function loadWheelConfigFromStorage(): WheelCalibrationConfig {
  if (typeof window === 'undefined') return DEFAULT_WHEEL_CONFIG;
  try {
    const raw = window.localStorage.getItem(WHEEL_STORAGE_KEY);
    if (!raw) return DEFAULT_WHEEL_CONFIG;
    return sanitizeWheelConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_WHEEL_CONFIG;
  }
}

export function saveWheelConfigToStorage(config: WheelCalibrationConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WHEEL_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearWheelConfigFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WHEEL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
