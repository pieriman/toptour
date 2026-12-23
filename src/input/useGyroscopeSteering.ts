import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  applyGyroDeadzoneAndCurve,
  computeOrientationRollDeg,
  getScreenOrientationAngle,
  lowPassFilter,
  type GyroStatus,
  type MobileSteerInputMode,
  type SharedVirtualInputRefState,
} from './mobileControlsModel';

interface DeviceOrientationEventWithPermission extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function hasIosRequestPermission(): boolean {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
    return false;
  }
  const ctor = DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
  return typeof ctor.requestPermission === 'function';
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

/**
 * Listens to DeviceOrientationEvent with orientation-aware gravity-vector roll math,
 * low-pass jitter filtering, ±2.5° deadzone, non-linear curve (norm^1.35),
 * iOS Safari permission request handling, and automatic fallback detection.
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

  const filteredRollRef = useRef<number>(0);
  const centerOffsetRef = useRef<number>(0);
  const hasReceivedSampleRef = useRef<boolean>(false);
  const hasCalibratedOnceRef = useRef<boolean>(false);
  const gyroSteerReadoutRef = useRef<number>(0);
  const listeningRef = useRef<boolean>(false);
  const statusRef = useRef<GyroStatus>('idle');
  statusRef.current = gyroStatus;
  const noSignalTimerRef = useRef<number | null>(null);
  const orientationHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null);

  const clearNoSignalTimer = useCallback(() => {
    if (noSignalTimerRef.current !== null) {
      window.clearTimeout(noSignalTimerRef.current);
      noSignalTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearNoSignalTimer();
    if (listeningRef.current && orientationHandlerRef.current) {
      window.removeEventListener('deviceorientation', orientationHandlerRef.current);
      listeningRef.current = false;
    }
    virtualInputRef.current.gyroSteer = null;
    gyroSteerReadoutRef.current = 0;
  }, [clearNoSignalTimer, virtualInputRef]);

  const startListening = useCallback(() => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      setGyroStatus('unavailable');
      return;
    }
    if (listeningRef.current) return;

    hasReceivedSampleRef.current = false;
    clearNoSignalTimer();
    noSignalTimerRef.current = window.setTimeout(() => {
      if (!hasReceivedSampleRef.current && listeningRef.current) {
        setGyroStatus('no_signal');
        virtualInputRef.current.gyroSteer = null;
      }
    }, NO_SIGNAL_TIMEOUT_MS);

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;

      const screenAngle = getScreenOrientationAngle();
      const sample = computeOrientationRollDeg(e.beta, e.gamma, screenAngle);

      if (!hasReceivedSampleRef.current) {
        hasReceivedSampleRef.current = true;
        clearNoSignalTimer();
        if (sample.reliability >= 0.12) {
          filteredRollRef.current = sample.rollDeg;
          if (!hasCalibratedOnceRef.current) {
            centerOffsetRef.current = sample.rollDeg;
            hasCalibratedOnceRef.current = true;
            setCalibrated(true);
          }
        }
        setGyroStatus('active');
      } else if (sample.reliability >= 0.18) {
        filteredRollRef.current = lowPassFilter(filteredRollRef.current, sample.rollDeg);
      }

      const steer = applyGyroDeadzoneAndCurve(
        filteredRollRef.current,
        centerOffsetRef.current,
        sensitivityRef.current
      );
      gyroSteerReadoutRef.current = steer;
      virtualInputRef.current.gyroSteer = steer;
    };

    orientationHandlerRef.current = onOrientation;
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    listeningRef.current = true;
  }, [clearNoSignalTimer, virtualInputRef]);

  const requestGyroPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      setGyroStatus('unavailable');
      return false;
    }

    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const result = await ctor.requestPermission();
        if (result === 'granted') {
          hasCalibratedOnceRef.current = false;
          startListening();
          return true;
        }
        setGyroStatus('denied');
        virtualInputRef.current.gyroSteer = null;
        return false;
      } catch {
        setGyroStatus('denied');
        virtualInputRef.current.gyroSteer = null;
        return false;
      }
    }

    startListening();
    return true;
  }, [startListening, virtualInputRef]);

  const recenterGyro = useCallback(() => {
    if (hasReceivedSampleRef.current) {
      centerOffsetRef.current = filteredRollRef.current;
      hasCalibratedOnceRef.current = true;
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

    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      stopListening();
      setGyroStatus('unavailable');
      return;
    }

    if (hasIosRequestPermission()) {
      // Wait for explicit user gesture (first tap button) on iOS/Safari
      if (!listeningRef.current && statusRef.current !== 'denied') {
        setGyroStatus('needs_permission');
      }
      return;
    }

    startListening();

    const handleOrientationChange = () => {
      // Recenter gently when user flips phone between landscape-left and landscape-right
      if (hasReceivedSampleRef.current) {
        hasCalibratedOnceRef.current = false;
      }
    };
    window.addEventListener('orientationchange', handleOrientationChange);
    window.screen?.orientation?.addEventListener?.('change', handleOrientationChange);

    return () => {
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.screen?.orientation?.removeEventListener?.('change', handleOrientationChange);
      stopListening();
    };
  }, [enabled, steerMode, startListening, stopListening]);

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
