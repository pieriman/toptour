import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  GYRO_LOW_PASS_ALPHA,
  applyGyroDeadzoneAndCurve,
  computeDeviceOrientationUpVector,
  computeOrientationRollDeg,
  computeRollDegFromGravity,
  getScreenOrientationAngle,
  isLikelyIosWebKit,
  lowPassFilter,
  lowPassFilterAngleDeg,
  type GyroStatus,
  type MobileSteerInputMode,
  type SharedVirtualInputRefState,
} from './mobileControlsModel';

interface MotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function hasIosRequestPermission(): boolean {
  if (typeof window === 'undefined') return false;
  const dm =
    typeof DeviceMotionEvent !== 'undefined'
      ? (DeviceMotionEvent as unknown as MotionEventWithPermission)
      : null;
  const doEvt =
    typeof DeviceOrientationEvent !== 'undefined'
      ? (DeviceOrientationEvent as unknown as MotionEventWithPermission)
      : null;
  return (
    typeof dm?.requestPermission === 'function' ||
    typeof doEvt?.requestPermission === 'function'
  );
}

export interface UseGyroscopeSteeringOptions {
  enabled: boolean;
  steerMode: MobileSteerInputMode;
  sensitivity: number;
  virtualInputRef: MutableRefObject<SharedVirtualInputRefState>;
}

export interface UseGyroscopeSteeringResult {
  gyroStatus: GyroStatus;
  calibrated: boolean;
  requestGyroPermission: () => Promise<boolean>;
  recenterGyro: () => void;
  /** Latest smoothed steer value exposed via ref for lightweight visual indicator */
  gyroSteerReadoutRef: MutableRefObject<number>;
}

const NO_SIGNAL_TIMEOUT_MS = 1800;
const MIN_UP_VECTOR_PROJECTION_G = 0.22; // unit-normalized gravity projection

/**
 * Steering sensor controller using DeviceMotionEvent.accelerationIncludingGravity
 * (raw 3D gravity vector — completely free of Euler beta/gamma gimbal lock in landscape!)
 * with automatic Android/iOS gravity-sign verification, 3D vector low-pass filtering,
 * ±2.5° deadzone, non-linear curve (norm^1.35), and DeviceOrientationEvent fallback
 * only when DeviceMotionEvent is unavailable.
 */
export function useGyroscopeSteering({
  enabled,
  steerMode,
  sensitivity,
  virtualInputRef,
}: UseGyroscopeSteeringOptions): UseGyroscopeSteeringResult {
  const [gyroStatus, setGyroStatus] = useState<GyroStatus>('idle');
  const [calibrated, setCalibrated] = useState(false);

  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  // Filtered 3D raw gravity vector (before sign normalization) for smooth wrap-free filtering
  const smoothedGravityRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const lastRawRollRef = useRef<number | null>(null);
  const gravitySignRef = useRef<1 | -1>(isLikelyIosWebKit() ? -1 : 1);
  const gravitySignConfirmedRef = useRef<boolean>(false);
  const motionActiveRef = useRef<boolean>(false);

  // Fallback orientation-only state (only used when DeviceMotionEvent doesn't fire)
  const filteredOrientRollRef = useRef<number>(0);
  const hasFilteredOrientRef = useRef<boolean>(false);

  const centerOffsetRef = useRef<number>(0);
  const hasReceivedSampleRef = useRef<boolean>(false);
  const gyroSteerReadoutRef = useRef<number>(0);
  const listeningRef = useRef<boolean>(false);
  const statusRef = useRef<GyroStatus>('idle');
  statusRef.current = gyroStatus;
  const noSignalTimerRef = useRef<number | null>(null);
  const motionHandlerRef = useRef<((e: DeviceMotionEvent) => void) | null>(null);
  const orientationHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null);

  const clearNoSignalTimer = useCallback(() => {
    if (noSignalTimerRef.current !== null) {
      window.clearTimeout(noSignalTimerRef.current);
      noSignalTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearNoSignalTimer();
    if (listeningRef.current) {
      if (motionHandlerRef.current) {
        window.removeEventListener('devicemotion', motionHandlerRef.current);
        motionHandlerRef.current = null;
      }
      if (orientationHandlerRef.current) {
        window.removeEventListener('deviceorientation', orientationHandlerRef.current);
        orientationHandlerRef.current = null;
      }
      listeningRef.current = false;
    }
    motionActiveRef.current = false;
    smoothedGravityRef.current = null;
    lastRawRollRef.current = null;
    hasFilteredOrientRef.current = false;
    virtualInputRef.current.gyroSteer = null;
    gyroSteerReadoutRef.current = 0;
  }, [clearNoSignalTimer, virtualInputRef]);

  const startListening = useCallback(() => {
    if (
      typeof window === 'undefined' ||
      (typeof DeviceMotionEvent === 'undefined' && typeof DeviceOrientationEvent === 'undefined')
    ) {
      setGyroStatus('unavailable');
      return;
    }
    if (listeningRef.current) return;

    hasReceivedSampleRef.current = false;
    motionActiveRef.current = false;
    smoothedGravityRef.current = null;
    lastRawRollRef.current = null;
    hasFilteredOrientRef.current = false;
    gravitySignConfirmedRef.current = false;
    clearNoSignalTimer();

    noSignalTimerRef.current = window.setTimeout(() => {
      if (!hasReceivedSampleRef.current && listeningRef.current) {
        setGyroStatus('no_signal');
        virtualInputRef.current.gyroSteer = null;
      }
    }, NO_SIGNAL_TIMEOUT_MS);

    const publishRoll = (rollDeg: number, reliable: boolean) => {
      if (!reliable) return;
      lastRawRollRef.current = rollDeg;
      if (!hasReceivedSampleRef.current) {
        hasReceivedSampleRef.current = true;
        clearNoSignalTimer();
        setCalibrated(true);
        setGyroStatus('active');
      } else if (statusRef.current !== 'active') {
        clearNoSignalTimer();
        setGyroStatus('active');
      }
      const steer = applyGyroDeadzoneAndCurve(
        rollDeg,
        centerOffsetRef.current,
        sensitivityRef.current
      );
      gyroSteerReadoutRef.current = steer;
      virtualInputRef.current.gyroSteer = steer;
    };

    const onMotion = (e: DeviceMotionEvent) => {
      const ag = e.accelerationIncludingGravity;
      if (!ag || ag.x === null || ag.y === null || ag.z === null) return;
      if (!Number.isFinite(ag.x) || !Number.isFinite(ag.y) || !Number.isFinite(ag.z)) return;

      // Subtract linear acceleration when the sensor provides a clean separation
      let gx = ag.x;
      let gy = ag.y;
      let gz = ag.z;
      const lin = e.acceleration;
      if (
        lin &&
        lin.x !== null &&
        lin.y !== null &&
        lin.z !== null &&
        Number.isFinite(lin.x) &&
        Number.isFinite(lin.y) &&
        Number.isFinite(lin.z)
      ) {
        const candX = ag.x - lin.x;
        const candY = ag.y - lin.y;
        const candZ = ag.z - lin.z;
        const candMag = Math.hypot(candX, candY, candZ);
        if (candMag >= 5.0 && candMag <= 15.0) {
          gx = candX;
          gy = candY;
          gz = candZ;
        }
      }

      const mag = Math.hypot(gx, gy, gz);
      if (mag < 2.0) return;

      if (!motionActiveRef.current) {
        motionActiveRef.current = true;
        clearNoSignalTimer();
      }

      // Smooth directly on the 3D vector to avoid any ±180° wraparound artifacts
      const prev = smoothedGravityRef.current;
      if (!prev) {
        smoothedGravityRef.current = { x: gx, y: gy, z: gz };
      } else {
        smoothedGravityRef.current = {
          x: lowPassFilter(prev.x, gx, GYRO_LOW_PASS_ALPHA),
          y: lowPassFilter(prev.y, gy, GYRO_LOW_PASS_ALPHA),
          z: lowPassFilter(prev.z, gz, GYRO_LOW_PASS_ALPHA),
        };
      }

      const sg = smoothedGravityRef.current;
      const sMag = Math.hypot(sg.x, sg.y, sg.z);
      if (sMag < 1.0) return;

      const sign = gravitySignRef.current;
      const ux = (sg.x / sMag) * sign;
      const uy = (sg.y / sMag) * sign;
      const screenAngle = getScreenOrientationAngle();
      const sample = computeRollDegFromGravity(ux, uy, screenAngle);

      // Ignore flat-on-table readings without losing last good steer briefly
      publishRoll(sample.rollDeg, sample.reliability >= MIN_UP_VECTOR_PROJECTION_G);
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;

      // Cross-check the global hardware accelerometer sign (±1) ONLY when far from gimbal lock!
      const sg = smoothedGravityRef.current;
      if (motionActiveRef.current && sg && !gravitySignConfirmedRef.current) {
        const cosGamma = Math.cos((e.gamma * Math.PI) / 180);
        if (Math.abs(cosGamma) > 0.35) {
          const uOrient = computeDeviceOrientationUpVector(e.beta, e.gamma);
          const sMag = Math.hypot(sg.x, sg.y, sg.z);
          if (sMag > 4.0) {
            const dot =
              (sg.x * uOrient.ux + sg.y * uOrient.uy + sg.z * uOrient.uz) / sMag;
            if (Math.abs(dot) > 0.55) {
              const detectedSign: 1 | -1 = dot >= 0 ? 1 : -1;
              if (detectedSign !== gravitySignRef.current) {
                gravitySignRef.current = detectedSign;
                centerOffsetRef.current = 0;
              }
              gravitySignConfirmedRef.current = true;
            }
          }
        }
        return;
      }

      // If DeviceMotionEvent is already active, NEVER let Euler orientation angles steer the car
      if (motionActiveRef.current) return;

      const screenAngle = getScreenOrientationAngle();
      const sample = computeOrientationRollDeg(e.beta, e.gamma, screenAngle);
      if (sample.reliability < 0.22) return;

      if (!hasFilteredOrientRef.current) {
        filteredOrientRollRef.current = sample.rollDeg;
        hasFilteredOrientRef.current = true;
      } else {
        filteredOrientRollRef.current = lowPassFilterAngleDeg(
          filteredOrientRollRef.current,
          sample.rollDeg
        );
      }
      publishRoll(filteredOrientRollRef.current, true);
    };

    motionHandlerRef.current = onMotion;
    orientationHandlerRef.current = onOrientation;
    if (typeof DeviceMotionEvent !== 'undefined') {
      window.addEventListener('devicemotion', onMotion, { passive: true });
    }
    if (typeof DeviceOrientationEvent !== 'undefined') {
      window.addEventListener('deviceorientation', onOrientation, { passive: true });
    }
    listeningRef.current = true;
  }, [clearNoSignalTimer, virtualInputRef]);

  const requestGyroPermission = useCallback(async (): Promise<boolean> => {
    if (
      typeof window === 'undefined' ||
      (typeof DeviceMotionEvent === 'undefined' && typeof DeviceOrientationEvent === 'undefined')
    ) {
      setGyroStatus('unavailable');
      return false;
    }

    let granted = false;
    let askedAny = false;

    const dm =
      typeof DeviceMotionEvent !== 'undefined'
        ? (DeviceMotionEvent as unknown as MotionEventWithPermission)
        : null;
    if (typeof dm?.requestPermission === 'function') {
      askedAny = true;
      try {
        const res = await dm.requestPermission();
        if (res === 'granted') granted = true;
      } catch {
        // Continue to try DeviceOrientationEvent permission too
      }
    }

    const doEvt =
      typeof DeviceOrientationEvent !== 'undefined'
        ? (DeviceOrientationEvent as unknown as MotionEventWithPermission)
        : null;
    if (typeof doEvt?.requestPermission === 'function') {
      askedAny = true;
      try {
        const res = await doEvt.requestPermission();
        if (res === 'granted') granted = true;
      } catch {
        // Ignore if denied
      }
    }

    if (askedAny) {
      if (granted) {
        centerOffsetRef.current = 0;
        smoothedGravityRef.current = null;
        lastRawRollRef.current = null;
        hasFilteredOrientRef.current = false;
        setCalibrated(false);
        startListening();
        return true;
      }
      setGyroStatus('denied');
      virtualInputRef.current.gyroSteer = null;
      return false;
    }

    startListening();
    return true;
  }, [startListening, virtualInputRef]);

  const recenterGyro = useCallback(() => {
    if (lastRawRollRef.current !== null) {
      centerOffsetRef.current = lastRawRollRef.current;
      setCalibrated(true);
      gyroSteerReadoutRef.current = 0;
      virtualInputRef.current.gyroSteer = 0;
    } else if (enabled && steerMode !== 'arrows') {
      void requestGyroPermission();
    }
  }, [enabled, requestGyroPermission, steerMode, virtualInputRef]);

  useEffect(() => {
    if (!enabled || steerMode === 'arrows') {
      stopListening();
      setGyroStatus('idle');
      return;
    }

    if (
      typeof window === 'undefined' ||
      (typeof DeviceMotionEvent === 'undefined' && typeof DeviceOrientationEvent === 'undefined')
    ) {
      stopListening();
      setGyroStatus('unavailable');
      return;
    }

    if (hasIosRequestPermission()) {
      if (!listeningRef.current && statusRef.current !== 'denied') {
        setGyroStatus('needs_permission');
      }
      return;
    }

    startListening();

    return () => {
      stopListening();
    };
  }, [enabled, steerMode, startListening, stopListening]);

  // Reset smoothing & center offset cleanly whenever screen orientation flips (Android & iOS)
  useEffect(() => {
    if (!enabled || steerMode === 'arrows') return;
    const handleOrientationChange = () => {
      smoothedGravityRef.current = null;
      lastRawRollRef.current = null;
      hasFilteredOrientRef.current = false;
      centerOffsetRef.current = 0;
      gyroSteerReadoutRef.current = 0;
      if (virtualInputRef.current.gyroSteer !== null) {
        virtualInputRef.current.gyroSteer = 0;
      }
    };
    window.addEventListener('orientationchange', handleOrientationChange);
    window.screen?.orientation?.addEventListener?.('change', handleOrientationChange);
    return () => {
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.screen?.orientation?.removeEventListener?.('change', handleOrientationChange);
    };
  }, [enabled, steerMode, virtualInputRef]);

  // Also allow first touch/pointer gesture to trigger iOS permission prompt automatically
  useEffect(() => {
    if (!enabled || steerMode === 'arrows' || gyroStatus !== 'needs_permission') return;

    const handleFirstTap = () => {
      void requestGyroPermission();
    };
    window.addEventListener('touchend', handleFirstTap, { once: true, passive: true });
    return () => {
      window.removeEventListener('touchend', handleFirstTap);
    };
  }, [enabled, steerMode, gyroStatus, requestGyroPermission]);

  return {
    gyroStatus,
    calibrated,
    requestGyroPermission,
    recenterGyro,
    gyroSteerReadoutRef,
  };
}
