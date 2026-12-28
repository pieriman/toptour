import {
  Compass,
  Crosshair,
  Flag,
  Gamepad2,
  GraduationCap,
  Hammer,
  Keyboard,
  LayoutGrid,
  Play,
  RotateCcw,
  RotateCw,
  Sliders,
  Smartphone,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import {
  toggleLandscapeOrientationLock,
  type ControlInputMode,
  type GyroStatus,
  type MobileControlsSettings,
  type MobileSteerInputMode,
} from '../input/mobileControlsModel';
import {
  isXboxEdgeBrowser,
  type GamepadStatus,
} from '../input/gamepadAndInputModel';
import {
  WHEEL_ROTATION_OPTIONS,
  type WheelCalibrationConfig,
} from '../input/wheelCalibrationModel';
import type { AudioMixerSettings } from '../audio/audioMixer';
import { AudioMixerSliders } from './AudioMixerPopover';
import type { AppMode } from '../scene/SimulationCanvas';

interface PauseMenuModalProps {
  appMode: AppMode;
  trackName: string;
  academyLessonTitle?: string;
  vehicleLabel: string;
  mobileSettings: MobileControlsSettings;
  mobileControlsActive: boolean;
  gyroStatus: GyroStatus;
  gamepadStatus?: GamepadStatus;
  wheelConfig?: WheelCalibrationConfig;
  wheelStatus?: { connected: boolean; active: boolean; label: string };
  onChangeWheelConfig?: (patch: Partial<WheelCalibrationConfig>) => void;
  onOpenWheelWizard?: () => void;
  onChangeMobileSettings: (patch: Partial<MobileControlsSettings>) => void;
  onRecenterGyro: () => void;
  onRequestGyroPermission: () => void;
  audioMixer?: AudioMixerSettings;
  onChangeAudioMixer?: (patch: Partial<AudioMixerSettings>) => void;
  onResetAudioMixer?: () => void;
  onResume: () => void;
  onOpenWorkshop: () => void;
  onRetrySession: () => void;
  onChangeTrack: () => void;
  onChangeAcademyLesson: () => void;
  onOpenEditor: () => void;
  onOpenLeaderboard?: () => void;
  onBackToRealMap?: () => void;
  onRepositionNearestRoad?: () => void;
  onOpenFreeRoamPicker?: () => void;
  onOpenShortcuts?: () => void;
  onReturnToMainMenu: () => void;
}

export function PauseMenuModal({
  appMode,
  trackName,
  academyLessonTitle,
  vehicleLabel,
  mobileSettings,
  mobileControlsActive,
  gyroStatus,
  gamepadStatus,
  wheelConfig,
  wheelStatus,
  onChangeWheelConfig,
  onOpenWheelWizard,
  onChangeMobileSettings,
  onRecenterGyro,
  onRequestGyroPermission,
  audioMixer,
  onChangeAudioMixer,
  onResetAudioMixer,
  onResume,
  onOpenWorkshop,
  onRetrySession,
  onChangeTrack,
  onChangeAcademyLesson,
  onOpenEditor,
  onOpenLeaderboard,
  onBackToRealMap,
  onRepositionNearestRoad,
  onOpenFreeRoamPicker,
  onOpenShortcuts,
  onReturnToMainMenu,
}: PauseMenuModalProps) {
  const isTimeAttack = appMode === 'time_attack';
  const isTrackDrive = appMode === 'track_drive';
  const isRealWorld = appMode === 'real_world_drive';
  const isFreeRoam = appMode === 'free_roam';
  const isAcademy = appMode === 'academy';
  const isTrackMode = isTimeAttack || isTrackDrive;

  const modeTitle =
    appMode === 'free_roam'
      ? 'Guida Libera Mondo Reale'
      : appMode === 'academy'
        ? 'Accademia · Scuola Guida'
        : appMode === 'real_world_drive'
          ? 'Circuito da Mappa Reale'
          : appMode === 'time_attack'
            ? 'Corsa contro il Tempo'
            : appMode === 'track_drive'
              ? 'Laboratorio Libero · Pista'
              : appMode === 'track_editor'
                ? 'Editor Piste 3D'
                : 'Laboratorio Libero · Piazzale';

  return (
    <div
      data-testid="pause-menu-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0b0f17]/76 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onResume();
        }
      }}
    >
      <div className="w-full max-w-sm max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl bg-[#0b0f17]/96 border border-sky-400/40 p-4 sm:p-5 shadow-2xl space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              {modeTitle}
            </p>
            <h2 className="font-display text-xl font-bold text-white">
              Menu Pausa &amp; Opzioni
            </h2>
            {(isTrackMode || isRealWorld || isFreeRoam) && (
              <p className="text-xs text-slate-300 mt-0.5 truncate max-w-[260px]">
                {isFreeRoam ? 'Località: ' : 'Pista: '}
                <span className="font-semibold text-white">{trackName}</span>
              </p>
            )}
            {isAcademy && academyLessonTitle && (
              <p className="text-xs text-emerald-300 mt-0.5 truncate max-w-[260px]">
                Lezione: <span className="font-semibold text-white">{academyLessonTitle}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            tabIndex={-1}
            data-testid="pause-btn-close"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            aria-label="Chiudi menu pausa"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-900/85 border border-slate-700/60 px-3 py-2 text-[11px] text-slate-300">
          Veicolo attivo: <span className="font-semibold text-white">{vehicleLabel}</span>
        </div>

        {/* Control mode & gyroscope settings */}
        <div
          data-testid="pause-controls-settings"
          className="rounded-xl bg-slate-900/85 border border-slate-700/60 p-3 space-y-2.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                <Smartphone className="w-3.5 h-3.5 text-sky-400" />
                <span>Comandi</span>
              </span>
              <span className="text-[10px] font-semibold text-sky-300">
                {mobileControlsActive ? 'Touch+Giro attivo' : 'Tastiera PC attiva'}
              </span>
            </div>
            <div
              role="group"
              aria-label="Modalità comandi"
              className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950/90 border border-slate-700/70 p-0.5"
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'keyboard', label: 'Tastiera PC' },
                  { id: 'mobile', label: 'Mobile Touch' },
                ] as Array<{ id: ControlInputMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  tabIndex={-1}
                  data-testid={`pause-control-mode-${opt.id}`}
                  aria-pressed={mobileSettings.controlMode === opt.id}
                  onClick={() => onChangeMobileSettings({ controlMode: opt.id })}
                  className={`px-1.5 py-1 rounded-md text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    mobileSettings.controlMode === opt.id
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {mobileControlsActive && (
            <div className="space-y-2 pt-1 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-300">Sterzo mobile</span>
                <div className="inline-flex rounded-lg bg-slate-950/90 border border-slate-700/70 p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'gyro', label: 'Giroscopio' },
                      { id: 'arrows', label: 'Frecce' },
                    ] as Array<{ id: MobileSteerInputMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={`pause-steer-mode-${opt.id}`}
                      aria-pressed={mobileSettings.steerMode === opt.id}
                      onClick={() => onChangeMobileSettings({ steerMode: opt.id })}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        mobileSettings.steerMode === opt.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-slate-300">
                  <span>Sensibilità Giroscopio</span>
                  <span className="font-mono-num font-bold text-sky-300">
                    {mobileSettings.gyroSensitivity.toFixed(2)}×
                  </span>
                </div>
                <input
                  data-testid="pause-gyro-sensitivity-slider"
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={mobileSettings.gyroSensitivity}
                  onChange={(e) =>
                    onChangeMobileSettings({ gyroSensitivity: Number(e.target.value) })
                  }
                  className="w-full h-1.5 accent-sky-400 cursor-pointer"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400">
                  {gyroStatus === 'active'
                    ? 'Giroscopio attivo'
                    : gyroStatus === 'needs_permission'
                      ? 'Tocca per autorizzare iOS'
                      : gyroStatus === 'denied'
                        ? 'Permesso negato (frecce attive)'
                        : gyroStatus === 'no_signal' || gyroStatus === 'unavailable'
                          ? 'Sensore assente (frecce attive)'
                          : 'Sterzo a frecce / pronto'}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="pause-btn-rotate-landscape"
                    onClick={() => {
                      void toggleLandscapeOrientationLock();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600/70 text-slate-200 text-[10px] font-bold cursor-pointer shrink-0"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>Orizzontale</span>
                  </button>
                  {gyroStatus === 'needs_permission' ? (
                    <button
                      type="button"
                      onClick={onRequestGyroPermission}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500 text-slate-950 text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      <Crosshair className="w-3 h-3" />
                      <span>Attiva Giro</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="pause-btn-recenter-gyro"
                      onClick={onRecenterGyro}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-200 text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      <Crosshair className="w-3 h-3" />
                      <span>Centra Giro</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="pt-1.5 border-t border-slate-800 space-y-1 text-[10px] leading-snug text-slate-400">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-slate-300 font-semibold">
                <Gamepad2
                  className={`w-3.5 h-3.5 ${
                    gamepadStatus?.connected
                      ? isXboxEdgeBrowser() && !gamepadStatus.receivingInput
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                      : 'text-slate-500'
                  }`}
                />
                <span>
                  {gamepadStatus?.connected
                    ? isXboxEdgeBrowser() && !gamepadStatus.receivingInput
                      ? `${gamepadStatus.label} (modalità cursore)`
                      : `${gamepadStatus.label} connesso`
                    : 'Controller Xbox / PS pronto'}
                </span>
              </span>
              <span className="text-[9.5px] text-slate-400">Shift: 50% gas/freno</span>
            </div>
            <p className="text-[9.5px] text-slate-400">
              RT/LT o R2/L2: gas/freno · Stick sx: sterzo · A/✕: freno a mano · Y/△: visuale · B/○: raddrizza · X/□: reset · RB/LB: fari/tergi · D-Pad: HUD/cambio · E/Q: cambio manuale · Menu: pausa. Su Xbox Edge attiva <span className="text-slate-200 font-semibold">Menu ☰ → Usa controlli di gioco</span>.
            </p>
          </div>

          {/* USB Steering Wheel & Pedals Section */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                <Sliders
                  className={`w-3.5 h-3.5 ${
                    wheelStatus?.active
                      ? 'text-emerald-400'
                      : wheelConfig?.data.calibrated
                        ? 'text-sky-400'
                        : 'text-slate-400'
                  }`}
                />
                <span>Volante &amp; Pedaliera USB</span>
              </span>
              {wheelConfig && wheelConfig.data.calibrated && onChangeWheelConfig && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="pause-toggle-wheel-enabled"
                  onClick={() => onChangeWheelConfig({ enabled: !wheelConfig.enabled })}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    wheelConfig.enabled
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-slate-800 text-slate-300 border-slate-600 hover:text-white'
                  }`}
                >
                  {wheelConfig.enabled ? '1:1 Attivo' : 'Disattivato'}
                </button>
              )}
            </div>

            <div className="text-[10px] text-slate-400">
              {wheelStatus?.active
                ? `Attivo: ${wheelStatus.label || 'Volante USB'} · ${wheelConfig?.rotationDeg ?? 270}° diretto 1:1`
                : wheelConfig?.data.calibrated
                  ? wheelStatus?.connected
                    ? `Rilevato (${wheelStatus.label || 'Volante USB'}) — premi 1:1 per attivarlo`
                    : 'Calibrazione salvata (volante non connesso)'
                  : 'Non configurato · supporto universale 270°–1080°'}
            </div>

            {wheelConfig && (wheelConfig.data.calibrated || wheelConfig.enabled) && onChangeWheelConfig && (
              <div className="space-y-2 pt-0.5">
                <div className="grid grid-cols-5 gap-1">
                  {WHEEL_ROTATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.deg}
                      type="button"
                      tabIndex={-1}
                      data-testid={`pause-wheel-rot-${opt.deg}`}
                      onClick={() => onChangeWheelConfig({ rotationDeg: opt.deg })}
                      className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                        wheelConfig.rotationDeg === opt.deg
                          ? 'bg-sky-400 text-slate-950 border-sky-300'
                          : 'bg-slate-950 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-300">
                      <span>Zona Morta</span>
                      <span className="font-mono-num text-sky-300">{wheelConfig.deadzonePct.toFixed(1)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={wheelConfig.deadzonePct}
                      onChange={(e) => onChangeWheelConfig({ deadzonePct: Number(e.target.value) })}
                      className="w-full h-1 accent-sky-400 cursor-pointer"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-300">
                      <span>Linearità</span>
                      <span className="font-mono-num text-sky-300">{wheelConfig.linearity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={wheelConfig.linearity}
                      onChange={(e) => onChangeWheelConfig({ linearity: Number(e.target.value) })}
                      className="w-full h-1 accent-sky-400 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}

            {onOpenWheelWizard && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="pause-btn-wheel-wizard"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenWheelWizard();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/50 text-sky-200 text-[11px] font-bold cursor-pointer transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Configura Volante &amp; Pedali</span>
              </button>
            )}
          </div>
        </div>

        {audioMixer && onChangeAudioMixer && (
          <div
            data-testid="pause-audio-mixer"
            className="rounded-xl bg-slate-900/90 border border-slate-700/70 p-3"
          >
            <AudioMixerSliders
              settings={audioMixer}
              onChange={onChangeAudioMixer}
              onReset={onResetAudioMixer}
              compact
              testIdPrefix="pause-audio-mixer"
            />
          </div>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            tabIndex={-1}
            data-testid="pause-btn-resume"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Riprendi Guida [Esc]</span>
          </button>

          {appMode !== 'track_editor' && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-workshop"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenWorkshop();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-100 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-sky-400" />
              <span>Officina Tecnica [G]</span>
            </button>
          )}

          {(isTrackMode || isAcademy || isRealWorld) && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-retry"
              onClick={(e) => {
                e.currentTarget.blur();
                onRetrySession();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-100 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span>{isAcademy ? 'Ricomincia Lezione [R]' : 'Riparti da Griglia [R]'}</span>
            </button>
          )}

          {isFreeRoam && onRepositionNearestRoad && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-reposition-road"
              onClick={(e) => {
                e.currentTarget.blur();
                onRepositionNearestRoad();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-100 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Compass className="w-4 h-4 text-sky-300" />
              <span>Riposiziona sulla strada più vicina [R]</span>
            </button>
          )}

          {isTrackMode && onOpenLeaderboard && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-leaderboard"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenLeaderboard();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/55 text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-300" />
              <span>Classifica &amp; Specifiche</span>
            </button>
          )}

          {isAcademy ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-change-academy"
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeAcademyLesson();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/55 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-emerald-300" />
              <span>Cambia Lezione Accademia</span>
            </button>
          ) : isTimeAttack ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-change-track"
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTrack();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/55 text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Flag className="w-4 h-4 text-amber-300" />
              <span>Cambia Pista</span>
            </button>
          ) : isFreeRoam && onOpenFreeRoamPicker ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-change-free-roam"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenFreeRoamPicker();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Compass className="w-4 h-4 text-emerald-300" />
              <span>Cambia Località Mondo Reale</span>
            </button>
          ) : isRealWorld && onBackToRealMap ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-real-map"
              onClick={(e) => {
                e.currentTarget.blur();
                onBackToRealMap();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Compass className="w-4 h-4 text-emerald-300" />
              <span>Torna alla Mappa 2D</span>
            </button>
          ) : (
            appMode !== 'track_editor' && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="pause-btn-editor"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenEditor();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <Hammer className="w-4 h-4 text-emerald-300" />
                <span>Apri Editor Piste</span>
              </button>
            )
          )}

          {onOpenShortcuts && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-shortcuts"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenShortcuts();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-200 hover:text-white font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Keyboard className="w-4 h-4 text-sky-400" />
              <span>Comandi / Shortcut</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            data-testid="pause-btn-main-menu"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnToMainMenu();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-600/50 text-slate-300 hover:text-white font-semibold text-xs sm:text-sm cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4 text-sky-400" />
            <span>Torna al Menu Principale</span>
          </button>
        </div>
      </div>
    </div>
  );
}
