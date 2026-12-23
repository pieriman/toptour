import { useState } from 'react';
import {
  Camera,
  CloudRain,
  CloudSun,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  Hammer,
  Lightbulb,
  Menu,
  Pause,
  RotateCcw,
  RotateCw,
  Save,
  ShieldAlert,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type { WiperMode } from '../physics/environment';
import type {
  ControlInputMode,
  GyroStatus,
  MobileControlsSettings,
  MobileSteerInputMode,
} from '../input/mobileControlsModel';
import type { RealMapScenario, RoadImperfectionSettings } from '../realMaps/types';
import type { AppMode, CameraViewMode } from '../scene/SimulationCanvas';
import type { HudLayoutMode } from './hudLayoutModel';
import { getHudShortName } from './hudLayoutModel';

interface MobileTopBarProps {
  appMode: AppMode;
  cameraMode: CameraViewMode;
  hudMode: HudLayoutMode;
  audioMuted: boolean;
  wiperMode: WiperMode;
  headlightsOn: boolean;
  damageEnabled: boolean;
  envOpen: boolean;
  gyroStatus: GyroStatus;
  gyroCalibrated: boolean;
  mobileSettings: MobileControlsSettings;
  isRealWorldDriveMode: boolean;
  isUsingRealWorldTrack: boolean;
  isTimeAttackMode: boolean;
  isAcademyMode: boolean;
  isCustomDriveMode: boolean;
  realScenario?: RealMapScenario;
  hasRealWeather: boolean;
  realWeatherSyncEnabled: boolean;
  realWeatherTempC?: number;
  realTrackSaveFlash: string | null;
  roadImperfections: RoadImperfectionSettings;
  showPoiSigns: boolean;
  onOpenPause: () => void;
  onToggleCamera: () => void;
  onRightVehicle: () => void;
  onRecenterGyro: () => void;
  onOpenWorkshop: () => void;
  onToggleEnvironment: () => void;
  onToggleHeadlights: () => void;
  onCycleWipers: () => void;
  onResetVehicle: () => void;
  onToggleHud: () => void;
  onToggleMute: () => void;
  onToggleDamage: () => void;
  onChangeMobileSettings: (patch: Partial<MobileControlsSettings>) => void;
  onChangeRealScenario?: (scenario: RealMapScenario) => void;
  onToggleRealWeatherSync?: () => void;
  onSaveRealTrack?: () => void;
  onBackToRealMap?: () => void;
  onTogglePoiSigns?: () => void;
  onChangeRoadImperfections?: (patch: Partial<RoadImperfectionSettings>) => void;
  onOpenAcademyCurriculum?: () => void;
  onChangeTimeAttackTrack?: () => void;
  onOpenEditor?: () => void;
  onReturnToProvingGround?: () => void;
}

export function MobileTopBar({
  appMode,
  cameraMode,
  hudMode,
  audioMuted,
  wiperMode,
  headlightsOn,
  damageEnabled,
  envOpen,
  gyroStatus,
  gyroCalibrated,
  mobileSettings,
  isRealWorldDriveMode,
  isUsingRealWorldTrack,
  isTimeAttackMode,
  isAcademyMode,
  isCustomDriveMode,
  realScenario,
  hasRealWeather,
  realWeatherSyncEnabled,
  realWeatherTempC,
  realTrackSaveFlash,
  roadImperfections,
  showPoiSigns,
  onOpenPause,
  onToggleCamera,
  onRightVehicle,
  onRecenterGyro,
  onOpenWorkshop,
  onToggleEnvironment,
  onToggleHeadlights,
  onCycleWipers,
  onResetVehicle,
  onToggleHud,
  onToggleMute,
  onToggleDamage,
  onChangeMobileSettings,
  onChangeRealScenario,
  onToggleRealWeatherSync,
  onSaveRealTrack,
  onBackToRealMap,
  onTogglePoiSigns,
  onChangeRoadImperfections,
  onOpenAcademyCurriculum,
  onChangeTimeAttackTrack,
  onOpenEditor,
  onReturnToProvingGround,
}: MobileTopBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const btnBase =
    'flex items-center justify-center gap-1 rounded-lg px-2 h-9 text-[11px] font-bold border shadow-md whitespace-nowrap shrink-0 cursor-pointer touch-manipulation transition-colors';

  const gyroBadgeActive = gyroStatus === 'active' && gyroCalibrated;
  const gyroNeedsTap = gyroStatus === 'needs_permission';

  return (
    <>
      <nav
        data-testid="mobile-top-bar"
        aria-label="Comandi rapidi guida mobile"
        className="fixed top-2 left-2 z-30 flex flex-nowrap items-center gap-1.5 pointer-events-auto max-w-[calc(100vw-16px)] overflow-hidden"
        style={{
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        <button
          type="button"
          data-testid="mobile-top-pause"
          onClick={onOpenPause}
          aria-label="Pausa e menu"
          className={`${btnBase} bg-[#0b0f17]/88 border-amber-400/50 text-amber-200 active:bg-slate-800`}
        >
          <Pause className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Pausa</span>
        </button>

        <button
          type="button"
          data-testid="mobile-top-camera"
          onClick={onToggleCamera}
          aria-label={cameraMode === 'cockpit' ? 'Passa a visuale esterna' : 'Passa ad abitacolo'}
          className={`${btnBase} bg-[#0b0f17]/88 border-slate-400/35 text-slate-100 active:bg-slate-800`}
        >
          <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{cameraMode === 'cockpit' ? 'Est.' : 'Abit.'}</span>
        </button>

        <button
          type="button"
          data-testid="mobile-top-right"
          onClick={onRightVehicle}
          aria-label="Raddrizza auto"
          className={`${btnBase} bg-[#0b0f17]/88 border-emerald-400/40 text-emerald-200 active:bg-slate-800`}
        >
          <RotateCw className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Raddrizza</span>
        </button>

        <button
          type="button"
          data-testid="mobile-top-recenter-gyro"
          onClick={onRecenterGyro}
          aria-label="Centra giroscopio"
          title="Calibra lo zero attuale del giroscopio"
          className={`${btnBase} ${
            gyroNeedsTap
              ? 'bg-[#0b0f17]/92 border-sky-400 text-sky-300'
              : gyroBadgeActive
                ? 'bg-[#0b0f17]/88 border-sky-400/60 text-sky-200'
                : 'bg-[#0b0f17]/88 border-slate-400/35 text-slate-200'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Centra</span>
        </button>

        <button
          type="button"
          data-testid="mobile-top-more"
          aria-expanded={drawerOpen}
          aria-label="Apri menu comandi rapidi"
          onClick={() => setDrawerOpen((prev) => !prev)}
          className={`${btnBase} ${
            drawerOpen
              ? 'bg-sky-500 border-sky-200 text-slate-950'
              : 'bg-slate-800/95 border-sky-400/45 text-sky-100'
          }`}
        >
          {drawerOpen ? <X className="w-3.5 h-3.5" /> : <Menu className="w-3.5 h-3.5" />}
          <span>Altro</span>
        </button>
      </nav>

      {/* Compact slide-down drawer containing secondary tools without crowding the driving view */}
      {drawerOpen && (
        <div
          data-testid="mobile-more-drawer"
          className="fixed inset-0 z-40 pointer-events-auto bg-[#0b0f17]/40"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="fixed top-12 left-2 right-2 sm:right-auto sm:w-[368px] max-h-[calc(100vh-56px)] overflow-y-auto rounded-2xl bg-[#0b0f17]/97 border border-sky-400/40 p-2.5 shadow-2xl space-y-2">
            <div className="flex items-center justify-between border-b border-slate-700/60 pb-1.5">
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Comandi &amp; Strumenti
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Chiudi menu altro"
                className="p-1 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Primary requested quick actions */}
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="mobile-more-workshop"
                onClick={() => {
                  setDrawerOpen(false);
                  onOpenWorkshop();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/95 border border-slate-600/50 text-slate-100 text-[11px] font-semibold cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-sky-400" />
                <span>Officina</span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-env"
                onClick={() => {
                  setDrawerOpen(false);
                  onToggleEnvironment();
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  envOpen
                    ? 'bg-sky-500 border-sky-300 text-slate-950'
                    : 'bg-slate-800/95 border-slate-600/50 text-slate-100'
                }`}
              >
                <CloudSun className="w-3.5 h-3.5" />
                <span>Ambiente</span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-lights"
                onClick={onToggleHeadlights}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  headlightsOn
                    ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                    : 'bg-slate-800/95 border-slate-600/50 text-slate-100'
                }`}
              >
                <Lightbulb className={`w-3.5 h-3.5 ${headlightsOn ? 'text-amber-300' : 'text-slate-400'}`} />
                <span>Fari: {headlightsOn ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-wipers"
                onClick={onCycleWipers}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  wiperMode !== 'off'
                    ? 'bg-sky-500/25 border-sky-300 text-sky-100'
                    : 'bg-slate-800/95 border-slate-600/50 text-slate-100'
                }`}
              >
                <CloudRain className="w-3.5 h-3.5 text-sky-300" />
                <span>
                  Tergi: {wiperMode === 'off' ? 'OFF' : wiperMode === 'low' ? '1' : '2'}
                </span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-reset"
                onClick={() => {
                  setDrawerOpen(false);
                  onResetVehicle();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-400/18 border border-amber-400/50 text-amber-100 text-[11px] font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                <span>Reset Auto</span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-hud"
                onClick={onToggleHud}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/95 border border-slate-600/50 text-slate-100 text-[11px] font-semibold cursor-pointer"
              >
                {hudMode === 'essential' ? (
                  <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                )}
                <span>HUD: {getHudShortName(hudMode)}</span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-audio"
                onClick={onToggleMute}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/95 border border-slate-600/50 text-slate-100 text-[11px] font-semibold cursor-pointer"
              >
                {audioMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>{audioMuted ? 'Muto' : 'Audio ON'}</span>
              </button>

              <button
                type="button"
                data-testid="mobile-more-damage"
                onClick={onToggleDamage}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  damageEnabled
                    ? 'bg-rose-500/22 border-rose-400/65 text-rose-100'
                    : 'bg-slate-800/95 border-slate-600/50 text-slate-100'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Danni: {damageEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Control mode & gyro quick tuning */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-700/60 p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Comandi</span>
                <div className="inline-flex rounded-lg bg-slate-950/90 border border-slate-700 p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'keyboard', label: 'PC' },
                      { id: 'mobile', label: 'Touch' },
                    ] as Array<{ id: ControlInputMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeMobileSettings({ controlMode: opt.id })}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        mobileSettings.controlMode === opt.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">Sterzo</span>
                <div className="inline-flex rounded-lg bg-slate-950/90 border border-slate-700 p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'gyro', label: 'Giro' },
                      { id: 'arrows', label: 'Frecce' },
                    ] as Array<{ id: MobileSteerInputMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeMobileSettings({ steerMode: opt.id })}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        mobileSettings.steerMode === opt.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-300'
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
            </div>

            {/* Contextual mode actions (Real world / Time Attack / Academy / Custom) */}
            {(isRealWorldDriveMode || (isTimeAttackMode && isUsingRealWorldTrack && hasRealWeather)) && (
              <div className="rounded-xl bg-slate-900/90 border border-slate-700/60 p-2.5 space-y-2">
                {isRealWorldDriveMode && onChangeRealScenario && (
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-slate-300">Scenario</span>
                    <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-700 gap-0.5">
                      {(['circuit', 'track', 'rally'] as RealMapScenario[]).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => onChangeRealScenario(sc)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                            realScenario === sc ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                          }`}
                        >
                          {sc === 'circuit' ? 'Circuito' : sc === 'track' ? 'Pista' : 'Rally'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {hasRealWeather && onToggleRealWeatherSync && (
                    <button
                      type="button"
                      onClick={onToggleRealWeatherSync}
                      className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                        realWeatherSyncEnabled
                          ? 'bg-sky-500 text-slate-950 border-sky-300'
                          : 'bg-slate-800 text-slate-200 border-slate-600'
                      }`}
                    >
                      Meteo Reale: {realWeatherSyncEnabled ? `${realWeatherTempC ?? ''}°C` : 'OFF'}
                    </button>
                  )}
                  {isRealWorldDriveMode && onTogglePoiSigns && (
                    <button
                      type="button"
                      onClick={onTogglePoiSigns}
                      disabled={realScenario === 'track'}
                      className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border cursor-pointer disabled:opacity-50 ${
                        showPoiSigns && realScenario !== 'track'
                          ? 'bg-cyan-400 text-slate-950 border-cyan-200'
                          : 'bg-slate-800 text-slate-200 border-slate-600'
                      }`}
                    >
                      Insegne: {showPoiSigns && realScenario !== 'track' ? 'ON' : 'OFF'}
                    </button>
                  )}
                  {isRealWorldDriveMode && onSaveRealTrack && (
                    <button
                      type="button"
                      onClick={onSaveRealTrack}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-sky-600 text-white cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{realTrackSaveFlash ?? 'Salva'}</span>
                    </button>
                  )}
                  {isRealWorldDriveMode && onBackToRealMap && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onBackToRealMap();
                      }}
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10.5px] font-bold bg-emerald-500 text-slate-950 cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Mappa 2D</span>
                    </button>
                  )}
                </div>

                {isRealWorldDriveMode && onChangeRoadImperfections && (
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] text-slate-300">
                      <span>Dissesto Asfalto</span>
                      <span className="font-mono-num font-bold text-amber-300">
                        {realScenario === 'track' || !roadImperfections.enabled
                          ? '0%'
                          : `${roadImperfections.roughnessPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={realScenario === 'track'}
                      value={roadImperfections.enabled ? roadImperfections.roughnessPct : 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onChangeRoadImperfections({ enabled: val > 0, roughnessPct: val });
                      }}
                      className="w-full h-1.5 accent-amber-400 cursor-pointer"
                    />
                  </label>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {isAcademyMode && onOpenAcademyCurriculum && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenAcademyCurriculum();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Lezioni</span>
                </button>
              )}
              {isTimeAttackMode && onChangeTimeAttackTrack && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onChangeTimeAttackTrack();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                  <span>Cambia Pista</span>
                </button>
              )}
              {(isCustomDriveMode || appMode === 'proving_ground') && onOpenEditor && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenEditor();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  <Hammer className="w-4 h-4" />
                  <span>Editor Piste</span>
                </button>
              )}
              {(isCustomDriveMode || isRealWorldDriveMode) && onReturnToProvingGround && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onReturnToProvingGround();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-xs font-semibold cursor-pointer"
                >
                  <Compass className="w-4 h-4 text-sky-400" />
                  <span>Piazzale</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
