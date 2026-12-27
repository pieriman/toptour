import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  RotateCcw,
  SkipForward,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import type { GamepadLike } from '../input/gamepadAndInputModel';
import {
  DEFAULT_WHEEL_CALIBRATION,
  EMPTY_WHEEL_ACTIONS,
  WHEEL_ROTATION_OPTIONS,
  detectCombinedPedals,
  findNewlyPressedButton,
  findStrongestAxisMove,
  formatWheelLabel,
  normalizeWheelPedal,
  normalizeWheelSteer,
  resolveWheelGamepad,
  type WheelActionBindings,
  type WheelAxisBinding,
  type WheelCalibrationConfig,
  type WheelCalibrationData,
  type WheelInputBinding,
  type WheelRotationDeg,
} from '../input/wheelCalibrationModel';

export interface WheelCalibrationWizardProps {
  open: boolean;
  config: WheelCalibrationConfig;
  onSave: (next: WheelCalibrationConfig) => void;
  onClear: () => void;
  onClose: () => void;
}

type WizardStep = 1 | 2 | 3 | 4;
type SteerStage = 'left' | 'right' | 'center' | 'done';
type ActionKey = keyof WheelActionBindings;

interface LiveTelemetryState {
  connectedCount: number;
  deviceLabels: string[];
  steerPct: number; // -100..100
  throttlePct: number; // 0..100
  brakePct: number; // 0..100
  handbrakePct: number; // 0..100
  activeAxisHint: string | null;
}

const ACTION_ROWS: ReadonlyArray<{
  key: ActionKey;
  label: string;
  hint: string;
  allowAxis: boolean;
}> = [
  { key: 'shiftUp', label: 'Marcia Su', hint: 'Palette destra o leva avanti', allowAxis: false },
  { key: 'shiftDown', label: 'Marcia Giù', hint: 'Palette sinistra o leva indietro', allowAxis: false },
  {
    key: 'handbrake',
    label: 'Freno a Mano / 3° Pedale',
    hint: 'Accetta pulsante O asse analogico (frizione / leva)',
    allowAxis: true,
  },
  { key: 'toggleCamera', label: 'Cambia Visuale', hint: 'Pulsante camera / visuale', allowAxis: false },
  { key: 'rightVehicle', label: 'Raddrizza Veicolo', hint: 'Raddrizza l’auto se ribaltata', allowAxis: false },
  { key: 'togglePause', label: 'Pausa / Menu', hint: 'Apre il menu pausa', allowAxis: false },
];

function snapshotGamepads(): Array<GamepadLike | null> {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  try {
    const raw = navigator.getGamepads();
    if (!raw) return [];
    const out: Array<GamepadLike | null> = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      if (!p) {
        out.push(null);
      } else {
        out.push({
          id: p.id,
          connected: p.connected,
          mapping: p.mapping,
          axes: Array.from(p.axes),
          buttons: Array.from(p.buttons).map((b) => ({
            pressed: b.pressed,
            value: b.value,
          })),
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function captureAxisBaselines(pads: ReadonlyArray<GamepadLike | null>): Map<number, number[]> {
  const map = new Map<number, number[]>();
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p && p.connected) {
      map.set(i, [...p.axes]);
    }
  }
  return map;
}

function captureButtonBaselines(pads: ReadonlyArray<GamepadLike | null>): Map<number, boolean[]> {
  const map = new Map<number, boolean[]>();
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p && p.connected) {
      map.set(
        i,
        p.buttons.map((b) => Boolean(b?.pressed || (b?.value ?? 0) > 0.6))
      );
    }
  }
  return map;
}

function describeBinding(binding: WheelInputBinding | null): string {
  if (!binding) return 'Non assegnato';
  if (binding.kind === 'axis') {
    return `Asse ${binding.index} (${binding.restValue.toFixed(2)} → ${binding.minValue.toFixed(2)})`;
  }
  return `Pulsante ${binding.index}${binding.analog ? ' (analogico)' : ''}`;
}

export function WheelCalibrationWizard({
  open,
  config,
  onSave,
  onClear,
  onClose,
}: WheelCalibrationWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [rotationDeg, setRotationDeg] = useState<WheelRotationDeg>(config.rotationDeg);
  const [deadzonePct, setDeadzonePct] = useState<number>(config.deadzonePct);
  const [linearity, setLinearity] = useState<number>(config.linearity);
  const [draftData, setDraftData] = useState<WheelCalibrationData>(() => ({
    ...config.data,
    actions: { ...config.data.actions },
  }));

  const [steerStage, setSteerStage] = useState<SteerStage>(
    config.data.steer ? 'done' : 'left'
  );
  const [steerCandidate, setSteerCandidate] = useState<{
    gamepadIndex: number;
    gamepadId: string;
    axisIndex: number;
    leftVal: number | null;
    rightVal: number | null;
    centerVal: number | null;
  } | null>(
    config.data.steer
      ? {
          gamepadIndex: config.data.steer.gamepadIndex,
          gamepadId: config.data.steer.gamepadId,
          axisIndex: config.data.steer.index,
          leftVal: config.data.steer.minValue,
          rightVal: config.data.steer.maxValue,
          centerVal: config.data.steer.restValue,
        }
      : null
  );

  const [listeningAction, setListeningAction] = useState<ActionKey | null>(null);
  const [stepNotice, setStepNotice] = useState<string | null>(null);
  const [live, setLive] = useState<LiveTelemetryState>({
    connectedCount: 0,
    deviceLabels: [],
    steerPct: 0,
    throttlePct: 0,
    brakePct: 0,
    handbrakePct: 0,
    activeAxisHint: null,
  });

  // Mutable refs for 60Hz RAF polling without re-subscribing
  const baselineAxesRef = useRef<Map<number, number[]>>(new Map());
  const prevButtonsRef = useRef<Map<number, boolean[]>>(new Map());
  const peakMoveRef = useRef<{
    gamepadIndex: number;
    gamepadId: string;
    axisIndex: number;
    value: number;
    baseline: number;
    delta: number;
  } | null>(null);
  const draftDataRef = useRef(draftData);
  const deadzoneRef = useRef(deadzonePct);
  const linearityRef = useRef(linearity);
  const listeningActionRef = useRef(listeningAction);
  const stepRef = useRef(step);
  const steerCandidateRef = useRef(steerCandidate);

  draftDataRef.current = draftData;
  deadzoneRef.current = deadzonePct;
  linearityRef.current = linearity;
  listeningActionRef.current = listeningAction;
  stepRef.current = step;
  steerCandidateRef.current = steerCandidate;

  const refreshBaselines = useCallback(() => {
    const pads = snapshotGamepads();
    baselineAxesRef.current = captureAxisBaselines(pads);
    prevButtonsRef.current = captureButtonBaselines(pads);
    peakMoveRef.current = null;
  }, []);

  // Reset wizard state whenever modal opens
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setRotationDeg(config.rotationDeg);
    setDeadzonePct(config.deadzonePct);
    setLinearity(config.linearity);
    setDraftData({
      ...config.data,
      actions: { ...config.data.actions },
    });
    setSteerStage(config.data.steer ? 'done' : 'left');
    setSteerCandidate(
      config.data.steer
        ? {
            gamepadIndex: config.data.steer.gamepadIndex,
            gamepadId: config.data.steer.gamepadId,
            axisIndex: config.data.steer.index,
            leftVal: config.data.steer.minValue,
            rightVal: config.data.steer.maxValue,
            centerVal: config.data.steer.restValue,
          }
        : null
    );
    setListeningAction(null);
    setStepNotice(null);
    refreshBaselines();
  }, [open, config, refreshBaselines]);

  // Continuous Gamepad polling loop while modal is open
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    let lastEmitTs = 0;

    const tick = (ts: number) => {
      const pads = snapshotGamepads();
      const connectedPads = pads.filter((p): p is GamepadLike => Boolean(p && p.connected));

      // Keep peak axis movement updated relative to rest baseline
      const move = findStrongestAxisMove(pads, baselineAxesRef.current, 0.18, null);
      if (move && (!peakMoveRef.current || move.delta >= peakMoveRef.current.delta * 0.85)) {
        peakMoveRef.current = move;
      }

      // Action button / axis listener during Step 4
      const listenKey = listeningActionRef.current;
      if (listenKey && stepRef.current === 4) {
        const preferredIdx = draftDataRef.current.gamepadIndex;
        const pressedBtn = findNewlyPressedButton(
          pads,
          prevButtonsRef.current,
          preferredIdx
        ) ?? findNewlyPressedButton(pads, prevButtonsRef.current, null);

        if (pressedBtn) {
          const binding: WheelInputBinding = {
            gamepadIndex: pressedBtn.gamepadIndex,
            gamepadId: pressedBtn.gamepadId,
            kind: 'button',
            index: pressedBtn.buttonIndex,
            analog: pressedBtn.analog,
          };
          setDraftData((prev) => ({
            ...prev,
            actions: { ...prev.actions, [listenKey]: binding },
          }));
          setListeningAction(null);
          setStepNotice(`Assegnato Pulsante ${pressedBtn.buttonIndex} a "${ACTION_ROWS.find((r) => r.key === listenKey)?.label ?? listenKey}".`);
        } else if (listenKey === 'handbrake') {
          const hbMove =
            findStrongestAxisMove(pads, baselineAxesRef.current, 0.42, preferredIdx) ??
            findStrongestAxisMove(pads, baselineAxesRef.current, 0.42, null);
          if (hbMove) {
            const steerAxisIdx = draftDataRef.current.steer?.index;
            if (
              hbMove.gamepadId !== draftDataRef.current.steer?.gamepadId ||
              hbMove.axisIndex !== steerAxisIdx
            ) {
              const axisBinding: WheelAxisBinding = {
                gamepadIndex: hbMove.gamepadIndex,
                gamepadId: hbMove.gamepadId,
                kind: 'axis',
                index: hbMove.axisIndex,
                restValue: hbMove.baseline,
                minValue: hbMove.value,
                maxValue: hbMove.baseline,
              };
              setDraftData((prev) => ({
                ...prev,
                actions: { ...prev.actions, handbrake: axisBinding },
              }));
              setListeningAction(null);
              setStepNotice(`Assegnato Asse ${hbMove.axisIndex} (3° pedale / leva) a Freno a Mano.`);
            }
          }
        }
      }

      prevButtonsRef.current = captureButtonBaselines(pads);

      // Throttle UI telemetry bar updates to ~25Hz for snappy, lightweight rendering
      if (ts - lastEmitTs >= 38) {
        lastEmitTs = ts;
        const d = draftDataRef.current;
        const resolved = resolveWheelGamepad(pads, d.gamepadIndex, d.gamepadId);
        const pad = resolved?.pad ?? connectedPads[0] ?? null;

        let steerPct = 0;
        const cand = steerCandidateRef.current;
        if (d.steer && resolved) {
          const raw = resolved.pad.axes[d.steer.index] ?? d.steer.restValue;
          steerPct = Math.round(
            normalizeWheelSteer(raw, d.steer, deadzoneRef.current, linearityRef.current) * 100
          );
        } else if (cand && cand.leftVal !== null && cand.rightVal !== null && cand.centerVal !== null) {
          const p = pads[cand.gamepadIndex];
          if (p) {
            const tempBinding: WheelAxisBinding = {
              gamepadIndex: cand.gamepadIndex,
              gamepadId: cand.gamepadId,
              kind: 'axis',
              index: cand.axisIndex,
              restValue: cand.centerVal,
              minValue: cand.leftVal,
              maxValue: cand.rightVal,
            };
            const raw = p.axes[cand.axisIndex] ?? cand.centerVal;
            steerPct = Math.round(
              normalizeWheelSteer(raw, tempBinding, deadzoneRef.current, linearityRef.current) * 100
            );
          }
        }

        const throttlePct = Math.round(
          normalizeWheelPedal(pad, d.throttle, deadzoneRef.current, 1.0) * 100
        );
        const brakePct = Math.round(
          normalizeWheelPedal(pad, d.brake, deadzoneRef.current, 1.0) * 100
        );

        let handbrakePct = 0;
        if (d.actions.handbrake && pad) {
          if (d.actions.handbrake.kind === 'axis') {
            handbrakePct = Math.round(
              normalizeWheelPedal(pad, d.actions.handbrake, Math.max(2, deadzoneRef.current), 1.0) * 100
            );
          } else {
            const btn = pad.buttons[d.actions.handbrake.index];
            handbrakePct = btn && (btn.pressed || (btn.value ?? 0) > 0.55) ? 100 : 0;
          }
        }

        const hintMove = peakMoveRef.current;
        const activeAxisHint = hintMove
          ? `Asse ${hintMove.axisIndex}: ${hintMove.value.toFixed(2)} (riposo ${hintMove.baseline.toFixed(2)})`
          : null;

        setLive({
          connectedCount: connectedPads.length,
          deviceLabels: connectedPads.map((p) => formatWheelLabel(p.id)),
          steerPct,
          throttlePct,
          brakePct,
          handbrakePct,
          activeAxisHint,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open]);

  if (!open) return null;

  const handleCaptureSteerLeft = () => {
    const pads = snapshotGamepads();
    const moved =
      findStrongestAxisMove(pads, baselineAxesRef.current, 0.25, null) ?? peakMoveRef.current;
    if (!moved) {
      setStepNotice('Ruota il volante tutto a SINISTRA prima di premere il pulsante.');
      return;
    }
    const leftVal = pads[moved.gamepadIndex]?.axes[moved.axisIndex] ?? moved.value;
    setSteerCandidate({
      gamepadIndex: moved.gamepadIndex,
      gamepadId: moved.gamepadId,
      axisIndex: moved.axisIndex,
      leftVal,
      rightVal: null,
      centerVal: null,
    });
    setSteerStage('right');
    setStepNotice(`Sinistra registrata su Asse ${moved.axisIndex} (${leftVal.toFixed(2)}). Ora gira tutto a DESTRA.`);
  };

  const handleCaptureSteerRight = () => {
    if (!steerCandidate) return;
    const pads = snapshotGamepads();
    const pad = pads[steerCandidate.gamepadIndex];
    const rightVal = pad?.axes[steerCandidate.axisIndex] ?? peakMoveRef.current?.value;
    if (typeof rightVal !== 'number' || Math.abs(rightVal - (steerCandidate.leftVal ?? 0)) < 0.25) {
      setStepNotice('Gira il volante tutto a DESTRA (lato opposto alla sinistra) e riprova.');
      return;
    }
    setSteerCandidate((prev) => (prev ? { ...prev, rightVal } : null));
    setSteerStage('center');
    setStepNotice(`Destra registrata (${rightVal.toFixed(2)}). Ora lascia il volante DRITTO al centro.`);
  };

  const handleCaptureSteerCenter = () => {
    if (!steerCandidate || steerCandidate.leftVal === null || steerCandidate.rightVal === null) return;
    const pads = snapshotGamepads();
    const pad = pads[steerCandidate.gamepadIndex];
    const centerVal = pad?.axes[steerCandidate.axisIndex] ?? 0;
    const steerBinding: WheelAxisBinding = {
      gamepadIndex: steerCandidate.gamepadIndex,
      gamepadId: steerCandidate.gamepadId,
      kind: 'axis',
      index: steerCandidate.axisIndex,
      minValue: steerCandidate.leftVal,
      maxValue: steerCandidate.rightVal,
      restValue: centerVal,
    };
    setSteerCandidate((prev) => (prev ? { ...prev, centerVal } : null));
    setDraftData((prev) => ({
      ...prev,
      gamepadIndex: steerBinding.gamepadIndex,
      gamepadId: steerBinding.gamepadId,
      steer: steerBinding,
    }));
    setSteerStage('done');
    setStepNotice(`Sterzo calibrato su Asse ${steerBinding.index} (centro ${centerVal.toFixed(2)}).`);
    // Refresh baselines from resting hands so Step 2 detects pedals cleanly
    refreshBaselines();
  };

  const handleRestartSteer = () => {
    setSteerCandidate(null);
    setSteerStage('left');
    setDraftData((prev) => ({ ...prev, steer: null }));
    setStepNotice('Riposiziona il volante al centro, poi giralo tutto a SINISTRA.');
    refreshBaselines();
  };

  const capturePedal = (target: 'throttle' | 'brake') => {
    const pads = snapshotGamepads();
    const preferredIdx = draftData.gamepadIndex;

    // 1) Try axis movement relative to rest baseline
    const moved =
      findStrongestAxisMove(pads, baselineAxesRef.current, 0.25, preferredIdx) ??
      findStrongestAxisMove(pads, baselineAxesRef.current, 0.25, null);

    let binding: WheelInputBinding | null = null;
    if (moved) {
      const liveVal = pads[moved.gamepadIndex]?.axes[moved.axisIndex] ?? moved.value;
      binding = {
        gamepadIndex: moved.gamepadIndex,
        gamepadId: moved.gamepadId,
        kind: 'axis',
        index: moved.axisIndex,
        restValue: moved.baseline,
        minValue: liveVal,
        maxValue: moved.baseline,
      };
    } else {
      // 2) Fallback: check analog button held down (>0.45)
      for (let gi = 0; gi < pads.length; gi++) {
        const p = pads[gi];
        if (!p || !p.connected) continue;
        if (preferredIdx !== null && gi !== preferredIdx) continue;
        for (let bi = 0; bi < p.buttons.length; bi++) {
          const b = p.buttons[bi];
          if (b && (b.pressed || (b.value ?? 0) > 0.45)) {
            binding = {
              gamepadIndex: gi,
              gamepadId: p.id,
              kind: 'button',
              index: bi,
              analog: true,
            };
            break;
          }
        }
        if (binding) break;
      }
    }

    if (!binding) {
      setStepNotice(
        target === 'throttle'
          ? 'Tieni premuto a fondo l’Acceleratore mentre clicchi Registra (o controlla che il dispositivo sia attivo).'
          : 'Tieni premuto a fondo il Freno mentre clicchi Registra.'
      );
      return;
    }

    setDraftData((prev) => {
      const nextThrottle = target === 'throttle' ? binding : prev.throttle;
      const nextBrake = target === 'brake' ? binding : prev.brake;
      const combined = detectCombinedPedals(nextThrottle, nextBrake);
      return {
        ...prev,
        gamepadIndex: prev.gamepadIndex ?? binding!.gamepadIndex,
        gamepadId: prev.gamepadId || binding!.gamepadId,
        throttle: nextThrottle,
        brake: nextBrake,
        combinedPedals: combined,
      };
    });

    if (target === 'throttle') {
      setStepNotice(`Acceleratore registrato: ${describeBinding(binding)}. Rilascia i pedali e passa al Freno.`);
    } else {
      const isCombined = detectCombinedPedals(draftData.throttle, binding);
      setStepNotice(
        isCombined
          ? 'Freno registrato! Modalità Pedali Combinati rilevata e gestita automaticamente.'
          : `Freno registrato: ${describeBinding(binding)}.`
      );
    }
  };

  const canSave = Boolean(draftData.steer && draftData.throttle && draftData.brake);

  const handleSaveAndEnable = () => {
    const combined = detectCombinedPedals(draftData.throttle, draftData.brake);
    const nextConfig: WheelCalibrationConfig = {
      enabled: canSave,
      rotationDeg,
      deadzonePct,
      linearity,
      data: {
        ...draftData,
        calibrated: canSave,
        combinedPedals: combined,
      },
    };
    onSave(nextConfig);
    onClose();
  };

  const handleResetAll = () => {
    setDraftData({
      ...DEFAULT_WHEEL_CALIBRATION,
      actions: { ...EMPTY_WHEEL_ACTIONS },
    });
    setSteerCandidate(null);
    setSteerStage('left');
    setListeningAction(null);
    setStep(1);
    setStepNotice('Calibrazione azzerata.');
    onClear();
    refreshBaselines();
  };

  const goToStep = (next: WizardStep) => {
    setListeningAction(null);
    setStepNotice(null);
    setStep(next);
    refreshBaselines();
  };

  return (
    <div
      data-testid="wheel-calibration-wizard"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#05080f]/82 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl bg-[#0b0f17]/96 border border-sky-400/45 shadow-2xl p-4 sm:p-5 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              Wizard Universale USB · Sterzo Diretto 1:1
            </p>
            <h2 className="font-display text-xl font-bold text-white">
              Configura Volante &amp; Pedali
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {live.connectedCount > 0
                ? `Rilevati ${live.connectedCount} dispositivi: ${live.deviceLabels.join(' · ')}`
                : 'Collega il volante USB, muovi lo sterzo o premi un pedale/tasto per attivare la lettura.'}
            </p>
          </div>
          <button
            type="button"
            data-testid="wheel-wizard-close"
            onClick={onClose}
            aria-label="Chiudi wizard volante"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Quick Settings */}
        <div className="rounded-xl bg-slate-900/90 border border-slate-700/70 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-200">
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              Angolo di Rotazione Fisico
            </span>
            <span className="text-[10.5px] text-sky-300">
              {WHEEL_ROTATION_OPTIONS.find((o) => o.deg === rotationDeg)?.hint}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {WHEEL_ROTATION_OPTIONS.map((opt) => (
              <button
                key={opt.deg}
                type="button"
                data-testid={`wheel-wizard-rot-${opt.deg}`}
                onClick={() => setRotationDeg(opt.deg)}
                title={opt.hint}
                className={`py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  rotationDeg === opt.deg
                    ? 'bg-sky-400 text-slate-950 border-sky-300'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Zona Morta</span>
                <span className="font-mono-num font-bold text-sky-300">{deadzonePct.toFixed(1)}%</span>
              </div>
              <input
                data-testid="wheel-wizard-deadzone"
                type="range"
                min={0}
                max={10}
                step={0.5}
                value={deadzonePct}
                onChange={(e) => setDeadzonePct(Number(e.target.value))}
                className="w-full h-1.5 accent-sky-400 cursor-pointer"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Sensibilità / Linearità</span>
                <span className="font-mono-num font-bold text-sky-300">
                  {linearity.toFixed(2)}{Math.abs(linearity - 1) < 0.01 ? ' (1:1)' : ''}
                </span>
              </div>
              <input
                data-testid="wheel-wizard-linearity"
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={linearity}
                onChange={(e) => setLinearity(Number(e.target.value))}
                className="w-full h-1.5 accent-sky-400 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 1 as WizardStep, label: '1. Sterzo', done: Boolean(draftData.steer) },
              { id: 2 as WizardStep, label: '2. Gas', done: Boolean(draftData.throttle) },
              { id: 3 as WizardStep, label: '3. Freno', done: Boolean(draftData.brake) },
              { id: 4 as WizardStep, label: '4. Pulsanti', done: false },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              data-testid={`wheel-wizard-step-${s.id}`}
              onClick={() => goToStep(s.id)}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                step === s.id
                  ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                  : s.done
                    ? 'bg-emerald-500/12 border-emerald-400/45 text-emerald-200'
                    : 'bg-slate-900 border-slate-700/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {s.done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              <span className="truncate">{s.label}</span>
            </button>
          ))}
        </div>

        {/* Active Step Content */}
        <div className="rounded-xl bg-slate-900/92 border border-slate-700/80 p-4 space-y-3 min-h-[168px]">
          {step === 1 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-white">
                  Passo 1 — Calibrazione Sterzo
                </h3>
                {draftData.steer && (
                  <button
                    type="button"
                    onClick={handleRestartSteer}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Ricalibra
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {steerStage === 'left' &&
                  'Con il volante inizialmente al centro, giralo TUTTO A SINISTRA e premi “Registra Sinistra”.'}
                {steerStage === 'right' &&
                  'Ottimo! Ora gira il volante TUTTO A DESTRA e premi “Registra Destra”.'}
                {steerStage === 'center' &&
                  'Perfetto! Lascia il volante DRITTO AL CENTRO e premi “Registra Centro”.'}
                {steerStage === 'done' &&
                  `Sterzo calibrato su Asse ${draftData.steer?.index} (SX ${draftData.steer?.minValue.toFixed(2)} · C ${draftData.steer?.restValue.toFixed(2)} · DX ${draftData.steer?.maxValue.toFixed(2)}). Puoi procedere al Passo 2.`}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {steerStage === 'left' && (
                  <button
                    type="button"
                    data-testid="wheel-steer-capture-left"
                    onClick={handleCaptureSteerLeft}
                    className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Registra Sinistra
                  </button>
                )}
                {steerStage === 'right' && (
                  <button
                    type="button"
                    data-testid="wheel-steer-capture-right"
                    onClick={handleCaptureSteerRight}
                    className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Registra Destra
                  </button>
                )}
                {steerStage === 'center' && (
                  <button
                    type="button"
                    data-testid="wheel-steer-capture-center"
                    onClick={handleCaptureSteerCenter}
                    className="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Registra Centro
                  </button>
                )}
                <button
                  type="button"
                  onClick={refreshBaselines}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Rileggi Riposo
                </button>
                {live.activeAxisHint && (
                  <span className="text-[11px] font-mono-num text-sky-300">
                    {live.activeAxisHint}
                  </span>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Passo 2 — Calibrazione Acceleratore
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Lascia i pedali a riposo (poi se necessario premi <strong className="text-white">Rileggi Riposo</strong>), quindi tieni premuto <strong className="text-emerald-300">a fondo l&apos;Acceleratore</strong> e premi <strong className="text-white">Registra Gas</strong>. Gestisce automaticamente assi invertiti (+1 → -1), normali (0 → +1) o pulsanti analogici.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="wheel-throttle-capture"
                  onClick={() => capturePedal('throttle')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Registra Gas
                </button>
                <button
                  type="button"
                  onClick={refreshBaselines}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Rileggi Riposo
                </button>
                <span className="text-[11px] text-slate-300 font-mono-num">
                  Attuale: <strong className="text-emerald-300">{describeBinding(draftData.throttle)}</strong>
                </span>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Passo 3 — Calibrazione Freno
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Tieni i pedali a riposo per lo zero iniziale, poi premi <strong className="text-rose-300">a fondo il Freno</strong> e clicca <strong className="text-white">Registra Freno</strong>. Se Gas e Freno condividono lo stesso asse (volanti classici come Thrustmaster RGT / Momo), l&apos;app attiva in automatico la modalità <strong className="text-sky-200">Pedali Combinati</strong>.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="wheel-brake-capture"
                  onClick={() => capturePedal('brake')}
                  className="px-3.5 py-2 rounded-xl bg-rose-400 hover:bg-rose-300 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Registra Freno
                </button>
                <button
                  type="button"
                  onClick={refreshBaselines}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Rileggi Riposo
                </button>
                <span className="text-[11px] text-slate-300 font-mono-num">
                  Attuale: <strong className="text-rose-300">{describeBinding(draftData.brake)}</strong>
                </span>
              </div>
              {draftData.combinedPedals && (
                <div
                  data-testid="wheel-combined-pedals-badge"
                  className="rounded-lg bg-sky-500/15 border border-sky-400/50 px-3 py-1.5 text-[11px] font-semibold text-sky-200"
                >
                  Modalità Pedali Combinati rilevata automaticamente (asse diviso a metà intorno al riposo)
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-white">
                  Passo 4 (Opzionale) — Cambio, Freno a Mano &amp; Pulsanti
                </h3>
                <span className="text-[10.5px] text-slate-400">Clicca una riga e premi il tasto</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {ACTION_ROWS.map((row) => {
                  const bound = draftData.actions[row.key];
                  const isListening = listeningAction === row.key;
                  return (
                    <div
                      key={row.key}
                      className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
                        isListening
                          ? 'bg-amber-500/18 border-amber-400 text-amber-100'
                          : 'bg-slate-950/80 border-slate-700/70 text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`wheel-bind-${row.key}`}
                        onClick={() => {
                          refreshBaselines();
                          setListeningAction(isListening ? null : row.key);
                          setStepNotice(
                            isListening
                              ? null
                              : `In ascolto per "${row.label}": premi il pulsante${row.allowAxis ? ' o muovi il 3° pedale/leva' : ''}…`
                          );
                        }}
                        className="flex-1 text-left cursor-pointer min-w-0"
                        title={row.hint}
                      >
                        <div className="text-[11px] font-bold flex items-center gap-1.5">
                          {isListening && <CircleDot className="w-3 h-3 text-amber-300 shrink-0" />}
                          <span className="truncate">{row.label}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate font-mono-num">
                          {isListening ? 'Premi ora…' : describeBinding(bound)}
                        </div>
                      </button>
                      {bound && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftData((prev) => ({
                              ...prev,
                              actions: { ...prev.actions, [row.key]: null },
                            }))
                          }
                          aria-label={`Rimuovi ${row.label}`}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-500/30 text-slate-400 hover:text-rose-200 cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {stepNotice && (
            <p className="text-[11px] font-semibold text-sky-200 bg-sky-500/12 border border-sky-400/30 rounded-lg px-2.5 py-1.5">
              {stepNotice}
            </p>
          )}
        </div>

        {/* Live Telemetry Bars */}
        <div
          data-testid="wheel-wizard-live-bars"
          className="rounded-xl bg-slate-950/90 border border-slate-700/75 p-3 space-y-2"
        >
          <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
            <span>Risposta dal Vivo</span>
            <span className="font-mono-num text-slate-300">
              {live.connectedCount > 0 ? 'Segnale attivo' : 'In attesa di dispositivo'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Sterzo bipolar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 font-semibold">Sterzo</span>
                <span className="font-mono-num font-bold text-sky-300">{live.steerPct}%</span>
              </div>
              <div className="relative h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-500/80" />
                <div
                  className="absolute top-0 bottom-0 bg-sky-400 transition-[left,width] duration-75"
                  style={{
                    left: live.steerPct >= 0 ? '50%' : `${50 + live.steerPct / 2}%`,
                    width: `${Math.abs(live.steerPct) / 2}%`,
                  }}
                />
              </div>
            </div>

            {/* Gas */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 font-semibold">Gas</span>
                <span className="font-mono-num font-bold text-emerald-300">{live.throttlePct}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-[width] duration-75"
                  style={{ width: `${live.throttlePct}%` }}
                />
              </div>
            </div>

            {/* Freno */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 font-semibold">Freno</span>
                <span className="font-mono-num font-bold text-rose-300">{live.brakePct}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-rose-400 transition-[width] duration-75"
                  style={{ width: `${live.brakePct}%` }}
                />
              </div>
            </div>
          </div>

          {draftData.actions.handbrake && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 font-semibold">Freno a Mano / 3° Pedale</span>
                <span className="font-mono-num font-bold text-amber-300">{live.handbrakePct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-[width] duration-75"
                  style={{ width: `${live.handbrakePct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Navigation & Save Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="wheel-wizard-reset"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-400/50 text-slate-300 hover:text-rose-200 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Azzera</span>
            </button>

            {step > 1 && (
              <button
                type="button"
                onClick={() => goToStep((step - 1) as WizardStep)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 4 ? (
              <button
                type="button"
                data-testid="wheel-wizard-next"
                onClick={() => goToStep((step + 1) as WizardStep)}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-400/50 text-sky-200 text-xs font-bold cursor-pointer"
              >
                {step === 3 ? (
                  <>
                    <span>Passo 4 (Opzionale)</span>
                    <SkipForward className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <span>Avanti</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            ) : null}

            <button
              type="button"
              data-testid="wheel-wizard-save"
              disabled={!canSave}
              onClick={handleSaveAndEnable}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold text-xs sm:text-sm transition-colors ${
                canSave
                  ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer shadow-lg'
                  : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Salva e Attiva Volante 1:1</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
