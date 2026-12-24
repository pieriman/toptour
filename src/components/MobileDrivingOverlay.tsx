import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Hand,
  RotateCw,
  Smartphone,
} from 'lucide-react';
import {
  MultiTouchControlTracker,
  toggleLandscapeOrientationLock,
  type GyroStatus,
  type SharedVirtualInputRefState,
  type TouchControlAction,
} from '../input/mobileControlsModel';

interface MobileDrivingOverlayProps {
  visible: boolean;
  isPortrait: boolean;
  gyroStatus: GyroStatus;
  showArrows: boolean;
  virtualInputRef: MutableRefObject<SharedVirtualInputRefState>;
  gyroSteerReadoutRef: MutableRefObject<number>;
  onRequestGyroPermission: () => void;
  onRecenterGyro: () => void;
}

export function MobileDrivingOverlay({
  visible,
  isPortrait,
  gyroStatus,
  showArrows,
  virtualInputRef,
  gyroSteerReadoutRef,
  onRequestGyroPermission,
  onRecenterGyro,
}: MobileDrivingOverlayProps) {
  const trackerRef = useRef(new MultiTouchControlTracker());
  const [activeFlags, setActiveFlags] = useState({
    gas: false,
    brake: false,
    handbrake: false,
    left: false,
    right: false,
  });

  const gasFillRef = useRef<HTMLDivElement | null>(null);
  const brakeFillRef = useRef<HTMLDivElement | null>(null);
  const gyroDotRef = useRef<HTMLDivElement | null>(null);

  const syncTrackerToRefs = useCallback(() => {
    const s = trackerRef.current.getState();
    const v = virtualInputRef.current;
    v.gasPressed = s.gas;
    v.brakePressed = s.brake;
    v.handbrakePressed = s.handbrake;
    v.leftPressed = s.left;
    v.rightPressed = s.right;
    setActiveFlags((prev) =>
      prev.gas === s.gas &&
      prev.brake === s.brake &&
      prev.handbrake === s.handbrake &&
      prev.left === s.left &&
      prev.right === s.right
        ? prev
        : {
            gas: s.gas,
            brake: s.brake,
            handbrake: s.handbrake,
            left: s.left,
            right: s.right,
          }
    );
  }, [virtualInputRef]);

  const clearAllPointers = useCallback(() => {
    trackerRef.current.clear();
    const v = virtualInputRef.current;
    v.gasPressed = false;
    v.brakePressed = false;
    v.handbrakePressed = false;
    v.leftPressed = false;
    v.rightPressed = false;
    v.throttleValue = 0;
    v.brakeValue = 0;
    setActiveFlags({
      gas: false,
      brake: false,
      handbrake: false,
      left: false,
      right: false,
    });
  }, [virtualInputRef]);

  useEffect(() => {
    if (!visible) {
      clearAllPointers();
    }
    const handleBlur = () => clearAllPointers();
    const handleVis = () => {
      if (document.hidden) clearAllPointers();
    };
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVis);
      clearAllPointers();
    };
  }, [visible, clearAllPointers]);

  // Smooth zero-re-render pedal pressure bars & live gyro tilt indicator
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    const updateVisuals = () => {
      const v = virtualInputRef.current;
      if (gasFillRef.current) {
        gasFillRef.current.style.transform = `scaleY(${Math.max(0.03, v.throttleValue)})`;
      }
      if (brakeFillRef.current) {
        brakeFillRef.current.style.transform = `scaleY(${Math.max(0.03, v.brakeValue)})`;
      }
      if (gyroDotRef.current) {
        const steer = gyroSteerReadoutRef.current;
        const px = Math.max(-1, Math.min(1, steer)) * 38;
        gyroDotRef.current.style.transform = `translate(-50%, -50%) translateX(${px}px)`;
      }
      raf = requestAnimationFrame(updateVisuals);
    };
    raf = requestAnimationFrame(updateVisuals);
    return () => cancelAnimationFrame(raf);
  }, [visible, virtualInputRef, gyroSteerReadoutRef]);

  const makePointerHandlers = (action: TouchControlAction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
      trackerRef.current.press(e.pointerId, action);
      syncTrackerToRefs();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      trackerRef.current.release(e.pointerId);
      syncTrackerToRefs();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      trackerRef.current.release(e.pointerId);
      syncTrackerToRefs();
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      trackerRef.current.release(e.pointerId);
      syncTrackerToRefs();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  if (!visible) return null;

  return (
    <div
      data-testid="mobile-driving-overlay"
      className="fixed inset-0 pointer-events-none z-20 select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Non-blocking portrait warning banner with one-tap landscape lock */}
      {isPortrait && (
        <div
          data-testid="mobile-portrait-warning"
          role="status"
          aria-live="polite"
          className="fixed top-14 left-3 z-30 pointer-events-auto flex items-center gap-2 rounded-xl bg-[#0b0f17]/92 border border-amber-400/70 px-2.5 py-1.5 text-amber-100 shadow-2xl max-w-[calc(100vw-132px)] whitespace-nowrap"
        >
          <RotateCw className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-[11px] font-bold leading-tight truncate">
            Ruota in orizzontale
          </span>
          <button
            type="button"
            data-testid="btn-rotate-landscape"
            onClick={() => {
              void toggleLandscapeOrientationLock();
            }}
            className="shrink-0 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[10.5px] px-2.5 py-1 cursor-pointer whitespace-nowrap"
          >
            Ruota
          </button>
        </div>
      )}

      {/* iOS Safari explicit gyro permission CTA (discreet, clear of dashboard & road center) */}
      {gyroStatus === 'needs_permission' && (
        <button
          type="button"
          data-testid="btn-enable-gyro"
          onClick={onRequestGyroPermission}
          className={`fixed z-30 pointer-events-auto flex items-center gap-1 rounded-lg bg-[#0b0f17]/90 hover:bg-slate-800 border border-sky-400/65 text-sky-200 font-bold text-[10.5px] px-2.5 py-1 shadow-lg cursor-pointer whitespace-nowrap ${
            isPortrait ? 'top-[104px] left-3' : 'top-12 left-2'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-sky-400" />
          <span>Attiva Giroscopio</span>
        </button>
      )}

      {/* Compact live gyroscope tilt indicator bar when steering via gyro */}
      {!showArrows && gyroStatus === 'active' && (
        <div
          data-testid="mobile-gyro-indicator"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 pointer-events-none flex flex-col items-center gap-1"
        >
          <div className="relative w-24 h-2.5 rounded-full bg-[#0b0f17]/78 border border-slate-400/35 overflow-hidden">
            <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-400/60" />
            <div
              ref={gyroDotRef}
              className="absolute top-1/2 left-1/2 w-3.5 h-3.5 rounded-full bg-sky-400 border border-white/80 shadow"
              style={{ transform: 'translate(-50%, -50%)' }}
            />
          </div>
          <button
            type="button"
            data-testid="btn-gyro-inline-recenter"
            onClick={onRecenterGyro}
            aria-label="Centra giroscopio"
            className="pointer-events-auto inline-flex items-center gap-1 rounded-md bg-[#0b0f17]/72 border border-slate-500/30 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-200 cursor-pointer"
          >
            <Crosshair className="w-2.5 h-2.5" />
            <span>Centra</span>
          </button>
        </div>
      )}

      {showArrows ? (
        <>
          {/* ARROWS MODE — LEFT THUMB CLUSTER: Handbrake above Left / Right steering buttons */}
          <div
            className="fixed left-3 bottom-3 flex flex-col items-start gap-2 pointer-events-none"
            style={{
              paddingLeft: 'env(safe-area-inset-left, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            <button
              type="button"
              data-testid="mobile-btn-handbrake"
              aria-label="Freno a mano"
              aria-pressed={activeFlags.handbrake}
              className={`pointer-events-auto flex items-center justify-center gap-1.5 rounded-xl border px-3 h-10 min-w-[92px] sm:min-w-[104px] font-display font-bold text-[11px] tracking-wide transition-colors cursor-pointer touch-none ${
                activeFlags.handbrake
                  ? 'bg-amber-400/90 border-amber-200 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.5)]'
                  : 'bg-[#0b0f17]/65 border-amber-400/45 text-amber-200 active:bg-amber-400/80'
              }`}
              {...makePointerHandlers('handbrake')}
            >
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span>MANO</span>
            </button>

            <div
              data-testid="mobile-steer-arrows"
              className="flex items-center gap-2 sm:gap-2.5 pointer-events-none"
            >
              <button
                type="button"
                data-testid="mobile-btn-steer-left"
                aria-label="Sterza a sinistra"
                aria-pressed={activeFlags.left}
                className={`pointer-events-auto flex items-center justify-center rounded-2xl border-2 w-[62px] h-[64px] sm:w-[74px] sm:h-[74px] transition-colors cursor-pointer touch-none ${
                  activeFlags.left
                    ? 'bg-sky-500/90 border-sky-200 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                    : 'bg-[#0b0f17]/74 border-sky-400/50 text-sky-100'
                }`}
                {...makePointerHandlers('left')}
              >
                <ChevronLeft className="w-8 h-8 stroke-[2.5]" />
              </button>

              <button
                type="button"
                data-testid="mobile-btn-steer-right"
                aria-label="Sterza a destra"
                aria-pressed={activeFlags.right}
                className={`pointer-events-auto flex items-center justify-center rounded-2xl border-2 w-[62px] h-[64px] sm:w-[74px] sm:h-[74px] transition-colors cursor-pointer touch-none ${
                  activeFlags.right
                    ? 'bg-sky-500/90 border-sky-200 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                    : 'bg-[#0b0f17]/74 border-sky-400/50 text-sky-100'
                }`}
                {...makePointerHandlers('right')}
              >
                <ChevronRight className="w-8 h-8 stroke-[2.5]" />
              </button>
            </div>
          </div>

          {/* ARROWS MODE — RIGHT THUMB CLUSTER: Brake (left) + Gas (right) side-by-side */}
          <div
            className="fixed right-3 bottom-3 flex flex-row items-end gap-2 sm:gap-2.5 pointer-events-none"
            style={{
              paddingRight: 'env(safe-area-inset-right, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            <button
              type="button"
              data-testid="mobile-btn-brake"
              aria-label="Freno e retromarcia"
              aria-pressed={activeFlags.brake}
              className={`relative overflow-hidden pointer-events-auto flex flex-col items-center justify-end pb-3 rounded-2xl border-2 w-[78px] h-[100px] sm:w-[94px] sm:h-[114px] font-display font-bold transition-colors cursor-pointer touch-none ${
                activeFlags.brake
                  ? 'bg-rose-950/65 border-rose-400 text-rose-100 shadow-[0_0_18px_rgba(244,63,94,0.45)]'
                  : 'bg-[#0b0f17]/52 border-rose-400/45 text-rose-200/95'
              }`}
              {...makePointerHandlers('brake')}
            >
              <div
                ref={brakeFillRef}
                className="absolute inset-x-0 bottom-0 h-full bg-rose-500/45 origin-bottom pointer-events-none"
                style={{ transform: 'scaleY(0.03)' }}
              />
              <span className="relative z-10 text-[13px] sm:text-sm tracking-wider">FRENO</span>
              <span className="relative z-10 text-[9px] font-sans font-semibold uppercase tracking-widest opacity-85">
                Retro
              </span>
            </button>

            <button
              type="button"
              data-testid="mobile-btn-gas"
              aria-label="Acceleratore gas"
              aria-pressed={activeFlags.gas}
              className={`relative overflow-hidden pointer-events-auto flex flex-col items-center justify-end pb-3 rounded-2xl border-2 w-[84px] h-[120px] sm:w-[104px] sm:h-[138px] font-display font-bold transition-colors cursor-pointer touch-none ${
                activeFlags.gas
                  ? 'bg-emerald-950/65 border-emerald-300 text-emerald-50 shadow-[0_0_18px_rgba(52,211,153,0.48)]'
                  : 'bg-[#0b0f17]/52 border-emerald-400/45 text-emerald-200/95'
              }`}
              {...makePointerHandlers('gas')}
            >
              <div
                ref={gasFillRef}
                className="absolute inset-x-0 bottom-0 h-full bg-emerald-400/45 origin-bottom pointer-events-none"
                style={{ transform: 'scaleY(0.03)' }}
              />
              <span className="relative z-10 text-base tracking-wider">GAS</span>
              <span className="relative z-10 text-[9px] font-sans font-semibold uppercase tracking-widest opacity-85">
                Accelera
              </span>
            </button>
          </div>
        </>
      ) : (
        <>
          {/* GYRO MODE — LEFT THUMB CLUSTER: Handbrake right above Brake/Reverse pedal */}
          <div
            className="fixed left-3 bottom-3 flex flex-col items-start gap-2 pointer-events-none"
            style={{
              paddingLeft: 'env(safe-area-inset-left, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            <button
              type="button"
              data-testid="mobile-btn-handbrake"
              aria-label="Freno a mano"
              aria-pressed={activeFlags.handbrake}
              className={`pointer-events-auto flex items-center justify-center gap-1.5 rounded-xl border px-3 h-11 min-w-[92px] sm:min-w-[104px] font-display font-bold text-[11px] tracking-wide transition-colors cursor-pointer touch-none ${
                activeFlags.handbrake
                  ? 'bg-amber-400/90 border-amber-200 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.5)]'
                  : 'bg-[#0b0f17]/65 border-amber-400/45 text-amber-200 active:bg-amber-400/80'
              }`}
              {...makePointerHandlers('handbrake')}
            >
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span>MANO</span>
            </button>

            <button
              type="button"
              data-testid="mobile-btn-brake"
              aria-label="Freno e retromarcia"
              aria-pressed={activeFlags.brake}
              className={`relative overflow-hidden pointer-events-auto flex flex-col items-center justify-end pb-3 rounded-2xl border-2 w-[96px] h-[112px] sm:w-[112px] sm:h-[124px] font-display font-bold transition-colors cursor-pointer touch-none ${
                activeFlags.brake
                  ? 'bg-rose-950/65 border-rose-400 text-rose-100 shadow-[0_0_18px_rgba(244,63,94,0.45)]'
                  : 'bg-[#0b0f17]/52 border-rose-400/45 text-rose-200/95'
              }`}
              {...makePointerHandlers('brake')}
            >
              <div
                ref={brakeFillRef}
                className="absolute inset-x-0 bottom-0 h-full bg-rose-500/45 origin-bottom pointer-events-none"
                style={{ transform: 'scaleY(0.03)' }}
              />
              <span className="relative z-10 text-sm tracking-wider">FRENO</span>
              <span className="relative z-10 text-[9.5px] font-sans font-semibold uppercase tracking-widest opacity-85">
                Retro
              </span>
            </button>
          </div>

          {/* GYRO MODE — RIGHT THUMB CLUSTER: Generous Gas (Throttle) pedal */}
          <div
            className="fixed right-3 bottom-3 flex flex-col items-end pointer-events-none"
            style={{
              paddingRight: 'env(safe-area-inset-right, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            <button
              type="button"
              data-testid="mobile-btn-gas"
              aria-label="Acceleratore gas"
              aria-pressed={activeFlags.gas}
              className={`relative overflow-hidden pointer-events-auto flex flex-col items-center justify-end pb-3 rounded-2xl border-2 w-[108px] h-[132px] sm:w-[126px] sm:h-[146px] font-display font-bold transition-colors cursor-pointer touch-none ${
                activeFlags.gas
                  ? 'bg-emerald-950/65 border-emerald-300 text-emerald-50 shadow-[0_0_18px_rgba(52,211,153,0.48)]'
                  : 'bg-[#0b0f17]/52 border-emerald-400/45 text-emerald-200/95'
              }`}
              {...makePointerHandlers('gas')}
            >
              <div
                ref={gasFillRef}
                className="absolute inset-x-0 bottom-0 h-full bg-emerald-400/45 origin-bottom pointer-events-none"
                style={{ transform: 'scaleY(0.03)' }}
              />
              <span className="relative z-10 text-base tracking-wider">GAS</span>
              <span className="relative z-10 text-[9.5px] font-sans font-semibold uppercase tracking-widest opacity-85">
                Accelera
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
