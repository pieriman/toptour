import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Flag,
  Ghost,
  Play,
  RotateCcw,
  Save,
  Trophy,
} from 'lucide-react';
import {
  formatGhostDeltaSec,
  formatLapTimeSec,
  type GhostRecording,
  type GhostSelectionMode,
  type RaceLiveState,
} from '../race/timeAttackModel';
import type { AppMode } from '../scene/SimulationCanvas';
import type { HudLayoutMode } from './hudLayoutModel';

export interface LapBannerDisplay {
  id: number;
  lapNumber: number;
  trackName: string;
  lapSec: number;
  bestLapSec: number;
  isNewRecord: boolean;
  isNewSetupRecord?: boolean;
  isClosedCircuit: boolean;
  finalGhostDeltaSec: number | null;
  invalidated?: boolean;
  missedCheckpoints?: number;
}

interface TimeAttackHUDProps {
  appMode: AppMode;
  trackName: string;
  raceLiveState: RaceLiveState;
  activeGhost: GhostRecording | null;
  ghostMode: GhostSelectionMode;
  hasAbsoluteGhost: boolean;
  hasSetupGhost: boolean;
  hasAbGhost: boolean;
  bestAbsoluteLapSec: number | null;
  bestSetupLapSec: number | null;
  abGhostLabel: string | null;
  garageOpen: boolean;
  envOpen: boolean;
  hudMode: HudLayoutMode;
  lapBanner: LapBannerDisplay | null;
  onChangeGhostMode: (mode: GhostSelectionMode) => void;
  onSaveGhostNow: () => void;
  onStartCountdown: () => void;
  onRetrySession: () => void;
  onOpenLeaderboard?: () => void;
  hasExtraTopRow?: boolean;
  /** True when the player drives from the Piazzale into the connected Pista Test Completa */
  connectedTestTrackActive?: boolean;
  /** Active corner / sector name (e.g. Top Gear corners or Pista Test sectors) */
  streetName?: string | null;
}

export function TimeAttackHUD({
  appMode,
  trackName,
  raceLiveState,
  activeGhost,
  ghostMode,
  hasAbsoluteGhost,
  hasSetupGhost,
  hasAbGhost,
  bestAbsoluteLapSec,
  bestSetupLapSec,
  abGhostLabel,
  garageOpen,
  envOpen,
  hudMode,
  lapBanner,
  onChangeGhostMode,
  onSaveGhostNow,
  onStartCountdown,
  onRetrySession,
  onOpenLeaderboard,
  hasExtraTopRow = false,
  connectedTestTrackActive = false,
  streetName = null,
}: TimeAttackHUDProps) {
  const [saveFlash, setSaveFlash] = useState(false);

  useEffect(() => {
    if (!saveFlash) return;
    const t = window.setTimeout(() => setSaveFlash(false), 1800);
    return () => window.clearTimeout(t);
  }, [saveFlash]);

  const isTimeAttack = appMode === 'time_attack';
  const isTrackDrive =
    appMode === 'track_drive' ||
    appMode === 'real_world_drive' ||
    (appMode === 'proving_ground' && connectedTestTrackActive);
  if (!isTimeAttack && !isTrackDrive) return null;

  const deltaInfo = formatGhostDeltaSec(raceLiveState.ghostDeltaSec);
  const absDeltaInfo = formatGhostDeltaSec(raceLiveState.absoluteGhostDeltaSec);
  const setupDeltaInfo = formatGhostDeltaSec(raceLiveState.setupGhostDeltaSec);

  const badgeClassForStatus = (status: 'ahead' | 'behind' | 'even' | 'none') =>
    status === 'ahead'
      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
      : status === 'behind'
        ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
        : status === 'even'
          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
          : 'bg-slate-800/90 border-slate-600/50 text-slate-300';

  const deltaBadgeClass = badgeClassForStatus(deltaInfo.status);

  const showTrafficLightOverlay =
    isTimeAttack &&
    !garageOpen &&
    !envOpen &&
    (raceLiveState.phase === 'countdown' || raceLiveState.goBannerRemainingSec > 0);

  const showStagingLaunch = isTimeAttack && raceLiveState.phase === 'staging';

  const triggerSaveGhost = () => {
    onSaveGhostNow();
    setSaveFlash(true);
  };

  const bannerDelta = lapBanner ? formatGhostDeltaSec(lapBanner.finalGhostDeltaSec) : null;

  const effectiveBestAbs = bestAbsoluteLapSec ?? raceLiveState.bestLapSec;

  const ghostOptions: Array<{
    mode: GhostSelectionMode;
    label: string;
    available: boolean;
    title: string;
  }> = [
    {
      mode: 'off',
      label: 'Off',
      available: true,
      title: 'Nascondi Ghost 3D',
    },
    {
      mode: 'absolute',
      label: 'Assoluto',
      available: hasAbsoluteGhost,
      title: hasAbsoluteGhost
        ? 'Mostra Ghost del Record Assoluto della pista'
        : 'Nessun Ghost Assoluto registrato su questo layout',
    },
    {
      mode: 'setup',
      label: 'Stessa Auto',
      available: hasSetupGhost,
      title: hasSetupGhost
        ? 'Mostra Ghost del miglior giro con questa configurazione (setupSignature)'
        : 'Completa un giro con questa configurazione per registrare il Ghost Stessa Auto',
    },
    {
      mode: 'ab',
      label: 'A/B',
      available: hasAbGhost,
      title: hasAbGhost
        ? `Mostra Ghost Confronto A/B (${abGhostLabel ?? 'Fissato'})`
        : 'Salva un Ghost A/B o scegline uno dalla Classifica con "Sfida questo Ghost"',
    },
  ];

  const renderGhostModeSelector = (compact: boolean) => (
    <div
      data-testid="ghost-mode-selector"
      className="inline-flex items-center rounded bg-slate-900/95 border border-slate-600/50 p-0.5 shrink-0"
    >
      {ghostOptions.map((opt) => {
        const active = ghostMode === opt.mode;
        return (
          <button
            key={opt.mode}
            type="button"
            tabIndex={-1}
            data-testid={`ghost-mode-${opt.mode}`}
            disabled={!opt.available}
            title={opt.title}
            onClick={(e) => {
              e.currentTarget.blur();
              onChangeGhostMode(opt.mode);
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors whitespace-nowrap ${
              !opt.available
                ? 'text-slate-600 cursor-not-allowed'
                : active
                  ? opt.mode === 'off'
                    ? 'bg-slate-600 text-white cursor-pointer'
                    : opt.mode === 'absolute'
                      ? 'bg-amber-400 text-slate-950 cursor-pointer'
                      : opt.mode === 'setup'
                        ? 'bg-sky-400 text-slate-950 cursor-pointer'
                        : 'bg-cyan-400 text-slate-950 cursor-pointer'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer'
            } ${compact ? '' : 'px-2'}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  const renderLapToast = () => {
    if (!lapBanner || garageOpen || envOpen) return null;
    if (lapBanner.invalidated) {
      return (
        <div
          data-testid="lap-completion-toast"
          className="pointer-events-none select-none flex flex-col items-center gap-0.5 rounded-xl bg-[#2a0c12]/92 border border-rose-400/70 px-4 py-1.5 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-bold text-rose-100 tabular-nums">
            <Flag className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>
              Giro {lapBanner.lapNumber} Annullato — Checkpoint saltato
            </span>
          </div>
          <span className="text-[11px] font-medium text-rose-200">
            {lapBanner.isClosedCircuit
              ? 'Cronometro ripartito automaticamente'
              : 'Premi R per ripartire'}
          </span>
        </div>
      );
    }
    return (
      <div
        data-testid="lap-completion-toast"
        className="pointer-events-none select-none flex flex-col items-center gap-1 rounded-xl bg-[#0b0f17]/92 border border-amber-400/55 px-4 py-1.5 shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-bold text-white tabular-nums">
          <Flag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            {lapBanner.isClosedCircuit
              ? `Giro ${lapBanner.lapNumber}: ${formatLapTimeSec(lapBanner.lapSec)}`
              : `Traguardo: ${formatLapTimeSec(lapBanner.lapSec)}`}
          </span>
          {lapBanner.isNewRecord ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-300 text-[11px] font-bold">
              <Trophy className="w-3 h-3" />
              Record Assoluto!
            </span>
          ) : lapBanner.isNewSetupRecord ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-400/20 border border-sky-400/60 text-sky-300 text-[11px] font-bold">
              <Trophy className="w-3 h-3" />
              Record Configurazione!
            </span>
          ) : null}
          {bannerDelta && bannerDelta.status !== 'none' && (
            <span
              className={`font-mono text-xs px-1.5 py-0.5 rounded border ${badgeClassForStatus(
                bannerDelta.status
              )}`}
            >
              {bannerDelta.text} ({bannerDelta.label})
            </span>
          )}
        </div>
        {!lapBanner.isClosedCircuit && (
          <span className="text-[11px] font-semibold text-amber-200">Premi R per ripartire</span>
        )}
      </div>
    );
  };

  return (
    <>
      {/* MODE 1 (essential): Micro-badge top-right with Lap / Live Timer / CP / Ghost Delta */}
      {hudMode === 'essential' && (
        <>
          <div
            data-testid="time-attack-micro-badge"
            className="fixed top-2.5 right-3 z-20 pointer-events-auto flex items-center gap-2 rounded-lg bg-[#0b0f17]/84 border border-slate-500/35 px-2.5 py-1 shadow-lg text-[11px] tabular-nums whitespace-nowrap"
          >
            {isTimeAttack && (
              <span data-testid="race-lap-number" className="text-slate-300 font-semibold">
                G<strong className="text-white">{raceLiveState.lapNumber}</strong>
              </span>
            )}
            <span
              data-testid="race-live-timer"
              className="font-mono font-bold text-xs text-white"
            >
              {formatLapTimeSec(raceLiveState.currentLapSec)}
            </span>
            {raceLiveState.awaitingFlyingStart ? (
              <span
                data-testid="race-flying-launch-badge"
                className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/55 text-emerald-200 font-semibold text-[10px]"
              >
                Lancio
              </span>
            ) : (
              <span
                data-testid="race-checkpoint-counter"
                className={raceLiveState.lapInvalidated ? 'text-rose-300 font-semibold' : 'text-slate-300'}
              >
                CP{' '}
                <strong className={raceLiveState.lapInvalidated ? 'text-rose-200' : 'text-white'}>
                  {Math.min(raceLiveState.nextCheckpointIdx, raceLiveState.totalCheckpoints)}/
                  {raceLiveState.totalCheckpoints}
                </strong>
                {raceLiveState.lapInvalidated ? ' !' : ''}
              </span>
            )}
            {activeGhost && ghostMode !== 'off' && (
              <span
                data-testid="ghost-delta-pill"
                className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${deltaBadgeClass}`}
              >
                {deltaInfo.text}
              </span>
            )}
          </div>

          <div
            className={`fixed left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-2 ${
              hasExtraTopRow ? 'top-[78px]' : 'top-12'
            }`}
          >
            {showStagingLaunch && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-launch-countdown"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStartCountdown();
                }}
                className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs sm:text-sm tracking-wide shadow-2xl cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Pronto in Griglia · Avvia Semaforo 3-2-1</span>
              </button>
            )}
            {renderLapToast()}
          </div>
        </>
      )}

      {/* MODE 2 (slim): Ultra-compact 1-line strip along the top edge leaving windshield completely clear */}
      {hudMode === 'slim' && (
        <div
          data-testid="time-attack-hud-bar"
          data-hud-mode="slim"
          className={`fixed left-3 right-3 z-20 pointer-events-none flex flex-col items-center gap-1.5 ${
            hasExtraTopRow ? 'top-[78px]' : 'top-11'
          }`}
        >
          <div className="pointer-events-auto w-fit max-w-full overflow-x-auto rounded-lg bg-[#0b0f17]/90 border border-slate-500/35 px-2.5 py-1 shadow-lg flex flex-nowrap items-center gap-x-2 text-[10.5px] whitespace-nowrap">
            <div className="flex items-center gap-1 shrink-0">
              <Flag className={`w-3 h-3 ${isTimeAttack ? 'text-amber-400' : 'text-cyan-300'}`} />
              <span className="font-bold text-white max-w-[110px] truncate">{trackName}</span>
              {streetName && (
                <span
                  data-testid="hud-active-sector"
                  className="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/18 border border-emerald-400/45 text-emerald-200 text-[9.5px] font-semibold max-w-[125px] truncate"
                >
                  {streetName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 border-l border-slate-700/80 pl-2 shrink-0">
              <Clock className="w-3 h-3 text-sky-400" />
              <span data-testid="race-live-timer" className="font-mono font-bold text-xs text-white tabular-nums">
                {formatLapTimeSec(raceLiveState.currentLapSec)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 border-l border-slate-700/80 pl-2 text-slate-300 tabular-nums shrink-0">
              {raceLiveState.awaitingFlyingStart ? (
                <span
                  data-testid="race-flying-launch-badge"
                  className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/55 text-emerald-200 font-semibold"
                >
                  Lancio: taglia il traguardo
                </span>
              ) : (
                <span
                  data-testid="race-checkpoint-counter"
                  className={raceLiveState.lapInvalidated ? 'text-rose-300 font-semibold' : undefined}
                >
                  CP{' '}
                  <strong className={raceLiveState.lapInvalidated ? 'text-rose-200' : 'text-white'}>
                    {Math.min(raceLiveState.nextCheckpointIdx, raceLiveState.totalCheckpoints)}/
                    {raceLiveState.totalCheckpoints}
                  </strong>
                  {raceLiveState.lapInvalidated ? ' (Taglio)' : ''}
                </span>
              )}
              {isTimeAttack && (
                <span data-testid="race-lap-number">
                  G<strong className="text-white">{raceLiveState.lapNumber}</strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1" title="Record Assoluto Pista">
                <Trophy className="w-3 h-3 text-amber-400" />
                <span className="text-slate-400">Ass:</span>
                <strong data-testid="race-best-lap" className="font-mono text-amber-300">
                  {formatLapTimeSec(effectiveBestAbs)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1" title="Record Configurazione Veicolo Attuale">
                <span className="text-slate-400">Auto:</span>
                <strong data-testid="race-setup-best-lap" className="font-mono text-sky-300">
                  {formatLapTimeSec(bestSetupLapSec)}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5 border-l border-slate-700/80 pl-2 shrink-0 tabular-nums">
              <Ghost className="w-3 h-3 text-cyan-300" />
              {hasAbsoluteGhost && (
                <span
                  data-testid="ghost-delta-absolute"
                  title="Distacco dal Record Assoluto"
                  className={`px-1 py-0.5 rounded border font-mono text-[10px] font-bold ${badgeClassForStatus(
                    absDeltaInfo.status
                  )}`}
                >
                  Ass {absDeltaInfo.text}
                </span>
              )}
              {hasSetupGhost && (
                <span
                  data-testid="ghost-delta-setup"
                  title="Distacco dal Record Configurazione Attuale"
                  className={`px-1 py-0.5 rounded border font-mono text-[10px] font-bold ${badgeClassForStatus(
                    setupDeltaInfo.status
                  )}`}
                >
                  Auto {setupDeltaInfo.text}
                </span>
              )}
              {!hasAbsoluteGhost && !hasSetupGhost && (
                <span data-testid="ghost-delta-pill" className="text-slate-400">
                  No Ghost
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 border-l border-slate-700/80 pl-2 shrink-0">
              {renderGhostModeSelector(true)}

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-save-ghost"
                disabled={!raceLiveState.canSaveGhost}
                onClick={(e) => {
                  e.currentTarget.blur();
                  triggerSaveGhost();
                }}
                title="Salva traiettoria attuale come Ghost Confronto A/B"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                  raceLiveState.canSaveGhost
                    ? 'bg-sky-500/20 hover:bg-sky-500/32 border-sky-400/55 text-sky-200 cursor-pointer'
                    : 'bg-slate-800/60 border-slate-700 text-slate-500 cursor-not-allowed'
                }`}
              >
                {saveFlash ? <Check className="w-2.5 h-2.5 text-emerald-300" /> : <Save className="w-2.5 h-2.5" />}
                <span>{saveFlash ? 'Salvato!' : 'Salva A/B'}</span>
              </button>

              {onOpenLeaderboard && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-open-leaderboard"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenLeaderboard();
                  }}
                  title="Apri Classifica & Specifiche Pista"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border bg-amber-400/18 hover:bg-amber-400/28 border-amber-400/50 text-amber-200 text-[10px] font-semibold cursor-pointer"
                >
                  <Trophy className="w-2.5 h-2.5" />
                  <span>Classifica</span>
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-retry-race"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRetrySession();
                }}
                title="Riparti dalla griglia"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border bg-slate-800 hover:bg-slate-700 border-slate-600/50 text-slate-200 text-[10px] font-semibold cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>[R]</span>
              </button>
            </div>
          </div>

          {showStagingLaunch && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-launch-countdown"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartCountdown();
              }}
              className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs sm:text-sm tracking-wide shadow-2xl cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Pronto in Griglia · Avvia Semaforo 3-2-1</span>
            </button>
          )}
          {renderLapToast()}
        </div>
      )}

      {/* MODE 3 (extended): Full top-center Time Attack bar cleanly tucked between left & right lab panels */}
      {hudMode === 'extended' && (
        <div
          data-testid="time-attack-hud-bar"
          data-hud-mode="extended"
          className={`fixed left-[298px] right-[462px] z-20 pointer-events-none flex flex-col items-center gap-2 ${
            hasExtraTopRow ? 'top-[78px]' : 'top-12'
          }`}
        >
          <div className="pointer-events-auto w-fit max-w-full rounded-xl bg-[#0b0f17]/92 border border-slate-500/35 px-3 py-1.5 shadow-xl flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px]">
            <div className="flex items-center gap-1.5">
              <Flag className={`w-3.5 h-3.5 shrink-0 ${isTimeAttack ? 'text-amber-400' : 'text-cyan-300'}`} />
              <span className="font-bold text-white max-w-[130px] truncate">{trackName}</span>
              {streetName && (
                <span
                  data-testid="hud-active-sector"
                  className="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/18 border border-emerald-400/45 text-emerald-200 text-[10px] font-semibold max-w-[140px] truncate"
                >
                  {streetName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 border-l border-slate-700/80 pl-2">
              <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span data-testid="race-live-timer" className="font-mono font-bold text-sm text-white tabular-nums">
                {formatLapTimeSec(raceLiveState.currentLapSec)}
              </span>
            </div>

            <div className="flex items-center gap-2 border-l border-slate-700/80 pl-2 text-slate-300 tabular-nums">
              {raceLiveState.awaitingFlyingStart ? (
                <span
                  data-testid="race-flying-launch-badge"
                  className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/55 text-emerald-200 font-semibold"
                >
                  Lancio: taglia il traguardo
                </span>
              ) : (
                <span
                  data-testid="race-checkpoint-counter"
                  className={raceLiveState.lapInvalidated ? 'text-rose-300 font-semibold' : undefined}
                >
                  CP{' '}
                  <strong className={raceLiveState.lapInvalidated ? 'text-rose-200' : 'text-white'}>
                    {Math.min(raceLiveState.nextCheckpointIdx, raceLiveState.totalCheckpoints)}/
                    {raceLiveState.totalCheckpoints}
                  </strong>
                  {raceLiveState.lapInvalidated ? ' (Taglio)' : ''}
                </span>
              )}
              {isTimeAttack && (
                <span data-testid="race-lap-number">
                  Giro <strong className="text-white">{raceLiveState.lapNumber}</strong>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 border-l border-slate-700/80 pl-2 tabular-nums">
              {raceLiveState.lastLapSec !== null && (
                <span data-testid="race-last-lap" className="text-slate-300">
                  Ult:{' '}
                  <strong className="font-mono text-white">
                    {formatLapTimeSec(raceLiveState.lastLapSec)}
                  </strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Trophy className="w-3 h-3 text-amber-400 shrink-0" />
                <span className="text-slate-400">Assoluto:</span>
                <strong data-testid="race-best-lap" className="font-mono text-amber-300">
                  {formatLapTimeSec(effectiveBestAbs)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="text-slate-400">Config:</span>
                <strong data-testid="race-setup-best-lap" className="font-mono text-sky-300">
                  {formatLapTimeSec(bestSetupLapSec)}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5 border-l border-slate-700/80 pl-2 tabular-nums">
              <Ghost className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              {hasAbsoluteGhost && (
                <span
                  data-testid="ghost-delta-absolute"
                  className={`px-1.5 py-0.5 rounded border font-mono text-[10.5px] font-bold ${badgeClassForStatus(
                    absDeltaInfo.status
                  )}`}
                >
                  Δ Ass: {absDeltaInfo.text}
                </span>
              )}
              {hasSetupGhost && (
                <span
                  data-testid="ghost-delta-setup"
                  className={`px-1.5 py-0.5 rounded border font-mono text-[10.5px] font-bold ${badgeClassForStatus(
                    setupDeltaInfo.status
                  )}`}
                >
                  Δ Auto: {setupDeltaInfo.text}
                </span>
              )}
              {activeGhost && ghostMode === 'ab' && (
                <span
                  data-testid="ghost-delta-pill"
                  className={`px-1.5 py-0.5 rounded border font-mono text-[10.5px] font-bold ${deltaBadgeClass}`}
                >
                  Δ A/B: {deltaInfo.text}
                </span>
              )}
              {!hasAbsoluteGhost && !hasSetupGhost && !activeGhost && (
                <span className="text-[10.5px] text-slate-400">Nessun Ghost</span>
              )}
            </div>

            <div className="flex items-center gap-1 border-l border-slate-700/80 pl-2">
              {renderGhostModeSelector(false)}

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-save-ghost"
                disabled={!raceLiveState.canSaveGhost}
                onClick={(e) => {
                  e.currentTarget.blur();
                  triggerSaveGhost();
                }}
                title="Salva e seleziona la traiettoria attuale come Ghost Confronto A/B"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-semibold transition-colors ${
                  raceLiveState.canSaveGhost
                    ? 'bg-sky-500/20 hover:bg-sky-500/32 border-sky-400/55 text-sky-200 cursor-pointer'
                    : 'bg-slate-800/60 border-slate-700 text-slate-500 cursor-not-allowed'
                }`}
              >
                {saveFlash ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-300" />
                    <span className="text-emerald-300">Salvato!</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3 h-3" />
                    <span>Salva Ghost A/B</span>
                  </>
                )}
              </button>

              {onOpenLeaderboard && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-open-leaderboard"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenLeaderboard();
                  }}
                  title="Apri Classifica & Specifiche Pista"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-amber-400/18 hover:bg-amber-400/28 border-amber-400/50 text-amber-200 text-[10.5px] font-semibold cursor-pointer"
                >
                  <Trophy className="w-3 h-3" />
                  <span>Classifica</span>
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-retry-race"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRetrySession();
                }}
                title="Riparti dalla griglia"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-slate-800 hover:bg-slate-700 border-slate-600/50 text-slate-200 text-[10.5px] font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Riparti [R]</span>
              </button>
            </div>
          </div>

          {showStagingLaunch && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-launch-countdown"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartCountdown();
              }}
              className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs sm:text-sm tracking-wide shadow-2xl cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Pronto in Griglia · Avvia Semaforo 3-2-1</span>
            </button>
          )}
          {renderLapToast()}
        </div>
      )}

      {/* 3-2-1-VIA! Starting Lights Gantry */}
      {showTrafficLightOverlay && (
        <div
          data-testid="starting-lights-overlay"
          className="fixed top-36 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-2 rounded-2xl bg-[#0b0f17]/94 border border-slate-500/45 px-7 py-3.5 shadow-2xl"
        >
          {raceLiveState.goBannerRemainingSec > 0 ? (
            <>
              <div className="flex items-center gap-3">
                {[0, 1, 2].map((idx) => (
                  <span
                    key={idx}
                    className="w-6 h-6 rounded-full bg-emerald-400 border-2 border-emerald-200 shadow-[0_0_16px_rgba(52,211,153,0.9)]"
                  />
                ))}
              </div>
              <div className="font-display text-4xl font-extrabold tracking-wider text-emerald-400">
                VIA!
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                {[3, 2, 1].map((threshold, idx) => {
                  const lit = raceLiveState.countdownNumber <= threshold;
                  return (
                    <span
                      key={idx}
                      className={`w-6 h-6 rounded-full border-2 transition-colors ${
                        lit
                          ? 'bg-rose-500 border-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.9)]'
                          : 'bg-slate-800 border-slate-600'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="font-display text-4xl font-extrabold tabular-nums text-white">
                {raceLiveState.countdownNumber}
              </div>
              <p className="text-[11px] font-medium text-slate-300">
                Partenza controllata — attendi il semaforo verde
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
}
