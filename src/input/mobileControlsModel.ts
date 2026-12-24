export type ControlInputMode = 'auto' | 'keyboard' | 'mobile';
export type MobileSteerInputMode = 'auto' | 'gyro' | 'arrows';

export type GyroStatus =
  | 'idle'
  | 'needs_permission'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'no_signal';

export type TouchControlAction = 'gas' | 'brake' | 'handbrake' | 'left' | 'right';

export interface MobileControlsSettings {
  controlMode: ControlInputMode;
  gyroSensitivity: number; // 0.5 .. 2.0 (default 1.0)
  steerMode: MobileSteerInputMode;
}

export const DEFAULT_MOBILE_CONTROLS_SETTINGS: MobileControlsSettings = {
  controlMode: 'auto',
  gyroSensitivity: 1.0,
  steerMode: 'auto',
};

export const MOBILE_CONTROLS_STORAGE_KEY = 'vdl_mobile_controls_v1';
export const AUTO_MOBILE_MAX_WIDTH_PX = 900;
export const GYRO_DEADZONE_DEG = 2.5;
export const GYRO_CURVE_EXPONENT = 1.35;
export const GYRO_BASE_MAX_ANGLE_DEG = 28;
export const GYRO_LOW_PASS_ALPHA = 0.24;
export const PEDAL_ATTACK_PER_SEC = 5.4;
export const PEDAL_RELEASE_PER_SEC = 7.6;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function resolveMobileControlsActive(
  mode: ControlInputMode,
  isTouchDevice: boolean,
  viewportWidth: number
): boolean {
  if (mode === 'keyboard') return false;
  if (mode === 'mobile') return true;
  return isTouchDevice || viewportWidth < AUTO_MOBILE_MAX_WIDTH_PX;
}

export function detectTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const maxTouchPoints =
    typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0;
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return maxTouchPoints > 0 || coarsePointer || 'ontouchstart' in window;
}

export function isPortraitViewport(width: number, height: number): boolean {
  return height > width;
}

export function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const screenAngle = window.screen?.orientation?.angle;
  if (typeof screenAngle === 'number' && Number.isFinite(screenAngle)) {
    return normalizeScreenOrientationAngle(screenAngle);
  }
  const legacyAngle = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacyAngle === 'number' && Number.isFinite(legacyAngle)) {
    return normalizeScreenOrientationAngle(legacyAngle);
  }
  return 0;
}

export function normalizeScreenOrientationAngle(rawAngle: number): 0 | 90 | 180 | 270 {
  if (!Number.isFinite(rawAngle)) return 0;
  const mod = ((Math.round(rawAngle / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

/** Shortest signed angle difference (a - b) in [-180, 180]. */
export function wrapAngleDiffDeg(angleDeg: number, referenceDeg: number): number {
  let diff = (angleDeg - referenceDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

export interface OrientationRollSample {
  /** Clockwise steering-wheel roll in degrees (+ = tilt right, - = tilt left). */
  rollDeg: number;
  /** Projection length of world-up onto the screen plane (0 = flat on table, 1 = upright). */
  reliability: number;
}

/**
 * Returns the device-frame unit world-up vector from W3C DeviceOrientationEvent (beta, gamma)
 * under intrinsic Z-X'-Y'' rotation order: u = Ry(-gamma) * Rx(-beta) * (0, 0, 1).
 */
export function computeDeviceOrientationUpVector(
  betaDeg: number,
  gammaDeg: number
): { ux: number; uy: number; uz: number } {
  const beta = (betaDeg * Math.PI) / 180;
  const gamma = (gammaDeg * Math.PI) / 180;
  const cosB = Math.cos(beta);
  return {
    ux: -Math.sin(gamma) * cosB,
    uy: Math.sin(beta),
    uz: Math.cos(gamma) * cosB,
  };
}

/**
 * Computes gimbal-lock-free steering wheel roll directly from a 3D world-up/gravity vector
 * (gx, gy) in the W3C device frame (where +X = physical right, +Y = physical top).
 * Immune to Euler beta/gamma gimbal lock at ±90° in landscape mode.
 */
export function computeRollDegFromGravity(
  gx: number,
  gy: number,
  rawScreenAngleDeg: number
): OrientationRollSample {
  const angle = normalizeScreenOrientationAngle(rawScreenAngleDeg);
  let screenRight = gx;
  let screenUp = gy;

  if (angle === 90) {
    // Landscape-primary (device rotated 90° CCW; top/+Y is screen-left, +X is screen-up)
    screenRight = -gy;
    screenUp = gx;
  } else if (angle === 270) {
    // Landscape-secondary (device rotated 90° CW; top/+Y is screen-right, -X is screen-up)
    screenRight = gy;
    screenUp = -gx;
  } else if (angle === 180) {
    // Portrait upside-down
    screenRight = -gx;
    screenUp = -gy;
  }

  const reliability = Math.hypot(screenRight, screenUp);
  if (reliability < 1e-4) {
    return { rollDeg: 0, reliability: 0 };
  }

  // Clockwise wheel turn (right tilt) tilts world-up towards screen-left (-screenRight).
  const rollRad = Math.atan2(-screenRight, screenUp);
  return {
    rollDeg: (rollRad * 180) / Math.PI,
    reliability,
  };
}

/**
 * Fallback roll calculation from W3C DeviceOrientationEvent (beta, gamma).
 * Used only when DeviceMotionEvent.accelerationIncludingGravity is unavailable.
 */
export function computeOrientationRollDeg(
  betaDeg: number,
  gammaDeg: number,
  rawScreenAngleDeg: number
): OrientationRollSample {
  const { ux, uy } = computeDeviceOrientationUpVector(betaDeg, gammaDeg);
  return computeRollDegFromGravity(ux, uy, rawScreenAngleDeg);
}

/** Heuristic default for WebKit iOS accelerationIncludingGravity sign inversion. */
export function isLikelyIosWebKit(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const touchPoints = navigator.maxTouchPoints ?? 0;
  return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

export async function toggleLandscapeOrientationLock(): Promise<
  'locked' | 'unlocked' | 'unsupported'
> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return 'unsupported';
  }
  const orientation = window.screen?.orientation as
    | (ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
        unlock?: () => void;
      })
    | undefined;

  const isFullscreen = Boolean(document.fullscreenElement);
  const currentAngle = getScreenOrientationAngle();
  const isAlreadyLandscape = currentAngle === 90 || currentAngle === 270;

  if (isFullscreen && isAlreadyLandscape) {
    try {
      orientation?.unlock?.();
    } catch {
      // Ignore unlock errors
    }
    try {
      await document.exitFullscreen?.();
    } catch {
      // Ignore exit errors
    }
    return 'unlocked';
  }

  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // Some browsers allow orientation lock without fullscreen, others require it
  }

  if (typeof orientation?.lock === 'function') {
    try {
      await orientation.lock('landscape');
      return 'locked';
    } catch {
      return 'unsupported';
    }
  }
  return 'unsupported';
}

export function lowPassFilter(prev: number, next: number, alpha = GYRO_LOW_PASS_ALPHA): number {
  const k = clamp(alpha, 0.01, 1);
  return prev + (next - prev) * k;
}

/** Shortest-path low-pass filter for angles in [-180, 180] degrees (avoids ±180° jump). */
export function lowPassFilterAngleDeg(
  prevDeg: number,
  nextDeg: number,
  alpha = GYRO_LOW_PASS_ALPHA
): number {
  const k = clamp(alpha, 0.01, 1);
  const diff = wrapAngleDiffDeg(nextDeg, prevDeg);
  return ((((prevDeg + diff * k + 180) % 360) + 360) % 360) - 180;
}

export function computeGyroMaxAngleDeg(sensitivity: number): number {
  const sens = clamp(sensitivity, 0.5, 2.0);
  return clamp(GYRO_BASE_MAX_ANGLE_DEG / sens, 14, 56);
}

/**
 * Applies calibration offset, ±2.5° central deadzone, and non-linear curve (norm^1.35)
 * returning a steering command in [-1, +1] (+1 = right, -1 = left).
 */
export function applyGyroDeadzoneAndCurve(
  rollDeg: number,
  centerOffsetDeg: number,
  sensitivity = 1.0
): number {
  const deltaDeg = wrapAngleDiffDeg(rollDeg, centerOffsetDeg);
  const absDelta = Math.abs(deltaDeg);
  if (absDelta <= GYRO_DEADZONE_DEG) {
    return 0;
  }
  const maxAngleDeg = computeGyroMaxAngleDeg(sensitivity);
  const span = Math.max(4, maxAngleDeg - GYRO_DEADZONE_DEG);
  const norm = clamp((absDelta - GYRO_DEADZONE_DEG) / span, 0, 1);
  const curved = Math.pow(norm, GYRO_CURVE_EXPONENT);
  return deltaDeg >= 0 ? curved : -curved;
}

export function stepPedalRamp(
  current: number,
  pressed: boolean,
  dtSec: number,
  attackPerSec = PEDAL_ATTACK_PER_SEC,
  releasePerSec = PEDAL_RELEASE_PER_SEC
): number {
  if (dtSec <= 0) return clamp(current, 0, 1);
  const rate = pressed ? attackPerSec : releasePerSec;
  const delta = rate * Math.min(dtSec, 0.1);
  return pressed ? Math.min(1, current + delta) : Math.max(0, current - delta);
}

export function shouldShowArrowFallback(
  steerMode: MobileSteerInputMode,
  gyroStatus: GyroStatus
): boolean {
  if (steerMode === 'arrows') return true;
  if (steerMode === 'gyro') return false;
  return (
    gyroStatus === 'unavailable' ||
    gyroStatus === 'denied' ||
    gyroStatus === 'no_signal' ||
    gyroStatus === 'needs_permission'
  );
}

export interface MultiTouchControlState {
  gas: boolean;
  brake: boolean;
  handbrake: boolean;
  left: boolean;
  right: boolean;
  activeCount: number;
}

/**
 * Independent pointerId multi-touch state machine so holding GAS + BRAKE + HANDBRAKE
 * (or steering arrows) simultaneously never drops or conflicts between fingers.
 */
export class MultiTouchControlTracker {
  private activePointers = new Map<number, TouchControlAction>();

  public press(pointerId: number, action: TouchControlAction): MultiTouchControlState {
    this.activePointers.set(pointerId, action);
    return this.getState();
  }

  public release(pointerId: number): MultiTouchControlState {
    this.activePointers.delete(pointerId);
    return this.getState();
  }

  public clear(): MultiTouchControlState {
    this.activePointers.clear();
    return this.getState();
  }

  public getState(): MultiTouchControlState {
    let gas = false;
    let brake = false;
    let handbrake = false;
    let left = false;
    let right = false;

    for (const action of this.activePointers.values()) {
      if (action === 'gas') gas = true;
      else if (action === 'brake') brake = true;
      else if (action === 'handbrake') handbrake = true;
      else if (action === 'left') left = true;
      else if (action === 'right') right = true;
    }

    return {
      gas,
      brake,
      handbrake,
      left,
      right,
      activeCount: this.activePointers.size,
    };
  }
}

export interface SharedVirtualInputRefState {
  mobileActive: boolean;
  gasPressed: boolean;
  brakePressed: boolean;
  handbrakePressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  throttleValue: number;
  brakeValue: number;
  gyroSteer: number | null;
  useArrows: boolean;
}

export function createInitialSharedVirtualInputState(): SharedVirtualInputRefState {
  return {
    mobileActive: false,
    gasPressed: false,
    brakePressed: false,
    handbrakePressed: false,
    leftPressed: false,
    rightPressed: false,
    throttleValue: 0,
    brakeValue: 0,
    gyroSteer: null,
    useArrows: false,
  };
}

export function sanitizeMobileControlsSettings(
  raw: unknown
): MobileControlsSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MOBILE_CONTROLS_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const controlMode: ControlInputMode =
    obj.controlMode === 'keyboard' || obj.controlMode === 'mobile' || obj.controlMode === 'auto'
      ? obj.controlMode
      : 'auto';
  const steerMode: MobileSteerInputMode =
    obj.steerMode === 'gyro' || obj.steerMode === 'arrows' || obj.steerMode === 'auto'
      ? obj.steerMode
      : 'auto';
  const rawSens = Number(obj.gyroSensitivity);
  const gyroSensitivity = Number.isFinite(rawSens) ? clamp(rawSens, 0.5, 2.0) : 1.0;

  return {
    controlMode,
    gyroSensitivity,
    steerMode,
  };
}

export function loadMobileControlsSettings(): MobileControlsSettings {
  try {
    const raw = window.localStorage.getItem(MOBILE_CONTROLS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MOBILE_CONTROLS_SETTINGS };
    return sanitizeMobileControlsSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_MOBILE_CONTROLS_SETTINGS };
  }
}

export function saveMobileControlsSettings(settings: MobileControlsSettings): void {
  try {
    window.localStorage.setItem(
      MOBILE_CONTROLS_STORAGE_KEY,
      JSON.stringify(sanitizeMobileControlsSettings(settings))
    );
  } catch {
    // Ignore storage quota errors
  }
}
