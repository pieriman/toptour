import { AlertTriangle, Camera, Fuel, RotateCcw, RotateCw, Wrench } from 'lucide-react';
import {
  TIRE_THERMAL_WINDOWS,
  WEATHER_CATALOG,
  getTireThermalHex,
  type WiperMode,
} from '../physics/environment';
import {
  SHIFT_MODE_ORDER,
  SHIFT_MODE_SPECS,
  type ShiftMode,
  type TireCompound,
  formatAidLevelShort,
  type AidLevel,
} from '../physics/vehicleConfig';
import type { VehicleTelemetry, WheelId, WheelTelemetry } from '../physics/vehiclePhysics';
import type { CameraViewMode } from '../scene/SimulationCanvas';
import type { HudLayoutMode } from './hudLayoutModel';

interface TelemetryHUDProps {
  hudMode: HudLayoutMode;
  telemetry: VehicleTelemetry;
  avgConsumptionPer100Km: number | null;
  tireCompound: TireCompound;
  shiftMode: ShiftMode;
  cameraMode: CameraViewMode;
  wiperMode: WiperMode;
  headlightsOn: boolean;
  onToggleCamera: () => void;
  onResetVehicle: () => void;
  onRightVehicle: () => void;
  onChangeShiftMode: (mode: ShiftMode) => void;
  onRefuelVehicle: () => void;
  onRepairVehicle: () => void;
  onToggleAbs: () => void;
  onToggleTcs: () => void;
  onToggleEsp: () => void;
  hasExtraTopRow?: boolean;
  mobileControlsActive?: boolean;
  mobileArrowsShown?: boolean;
}

const WHEEL_ORDER: WheelId[] = ['FL', 'FR', 'RL', 'RR'];

function getGripBadgeProps(wheel: WheelTelemetry): {
  label: string;
  shortLabel: string;
  textClass: string;
  barClass: string;
  borderClass: string;
} {
  if (wheel.gripState === 'slip') {
    return {
      label: wheel.aquaplaningLoss > 0.3 ? 'AQUA / SLITTA' : 'SLITTAMENTO',
      shortLabel: wheel.aquaplaningLoss > 0.3 ? 'AQUA' : 'SLITTA',
      textClass: 'text-rose-400',
      barClass: 'bg-rose-500',
      borderClass: 'border-rose-500/80',
    };
  }
  if (wheel.gripState === 'limit') {
    return {
      label: wheel.aquaplaningLoss > 0.12 ? 'AQUA / LIMITE' : 'AL LIMITE',
      shortLabel: wheel.aquaplaningLoss > 0.12 ? 'AQUA' : 'LIMITE',
      textClass: 'text-amber-300',
      barClass: 'bg-amber-400',
      borderClass: 'border-amber-400/80',
    };
  }
  return {
    label: 'GRIP',
    shortLabel: 'GRIP',
    textClass: 'text-emerald-400',
    barClass: 'bg-emerald-500',
    borderClass: 'border-emerald-500/55',
  };
}

function getAidChipClass(level: AidLevel, active: boolean): string {
  if (level === 'off') {
    return 'bg-slate-800/80 border-slate-600/60 text-slate-400';
  }
  if (active) {
    return 'bg-amber-300 border-white text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.8)]';
  }
  if (level === 'sport') {
    return 'bg-amber-500/20 border-amber-400/75 text-amber-200 hover:border-amber-300';
  }
  return 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200 hover:border-cyan-300';
}

function formatInstantConsumptionText(telemetry: VehicleTelemetry, isElectric: boolean): string {
  if (telemetry.engineStalled) return 'RISERVA 0%';
  if (telemetry.speedKmh < 3) {
    return `${telemetry.instantFuelRatePerHour.toFixed(1)} ${isElectric ? 'kW' : 'L/h'}`;
  }
  if (isElectric && telemetry.instantConsumptionPer100Km < -0.2) {
    return `RIG ${telemetry.instantConsumptionPer100Km.toFixed(1)} kWh/100`;
  }
  return `${telemetry.instantConsumptionPer100Km.toFixed(1)} ${telemetry.consumptionUnit}`;
}

function formatAvgConsumptionText(
  avgConsumptionPer100Km: number | null,
  consumptionUnit: string
): string {
  if (avgConsumptionPer100Km === null) return `-- ${consumptionUnit}`;
  return `${avgConsumptionPer100Km.toFixed(1)} ${consumptionUnit}`;
}

export function TelemetryHUD({
  hudMode,
  telemetry,
  avgConsumptionPer100Km,
  tireCompound,
  shiftMode,
  cameraMode,
  wiperMode,
  headlightsOn,
  onToggleCamera,
  onResetVehicle,
  onRightVehicle,
  onChangeShiftMode,
  onRefuelVehicle,
  onRepairVehicle,
  onToggleAbs,
  onToggleTcs,
  onToggleEsp,
  hasExtraTopRow = false,
  mobileControlsActive = false,
  mobileArrowsShown = false,
}: TelemetryHUDProps) {
  const speedRounded = Math.round(telemetry.speedKmh);
  const isElectric = telemetry.engineType === 'electric';
  const electricPct = Math.round(telemetry.electricPowerPct);
  const isRegen = isElectric && electricPct < -2;
  const tachMax = Math.max(1000, telemetry.tachMaxRpm || 8000);
  const rpmPct = isElectric
    ? Math.min(100, Math.abs(electricPct))
    : Math.min(100, Math.max(0, (telemetry.rpm / tachMax) * 100));
  const nearRedline = !isElectric && telemetry.rpm >= telemetry.redlineRpm * 0.88;

  const maxG = 1.5;
  const gBallX = Math.max(-1, Math.min(1, telemetry.gLateral / maxG)) * 20;
  const gBallY = Math.max(-1, Math.min(1, -telemetry.gLongitudinal / maxG)) * 20;

  const thermalWindow = TIRE_THERMAL_WINDOWS[tireCompound];
  const weatherLabel = WEATHER_CATALOG[telemetry.weather].label;
  const anyBlackIce = telemetry.allWheels.some((w) => w.isBlackIce);
  const dmg = telemetry.damage;
  const showDamagePanel = Boolean(dmg && (dmg.enabled || dmg.overallHealthPct < 100));
  const puncturedSet = new Set(dmg?.puncturedWheels ?? []);
  const flPunctured = puncturedSet.has('FL') || puncturedSet.has('F2L');
  const frPunctured = puncturedSet.has('FR') || puncturedSet.has('F2R');
  const rlPunctured = puncturedSet.has('RL') || puncturedSet.has('R2L');
  const rrPunctured = puncturedSet.has('RR') || puncturedSet.has('R2R');
  const engineColor =
    !dmg || dmg.enginePowerPct >= 88
      ? '#34d399'
      : dmg.enginePowerPct >= 68
        ? '#fbbf24'
        : '#f43f5e';
  const suspColor =
    !dmg || (dmg.suspensionHealthPct >= 88 && Math.abs(dmg.frontAlignmentPullDeg) < 0.6)
      ? '#34d399'
      : dmg.suspensionHealthPct >= 65
        ? '#fbbf24'
        : '#f43f5e';
  const isDamaged = Boolean(dmg && dmg.overallHealthPct < 99);

  const wheelsList =
    telemetry.allWheels.length >= 4
      ? telemetry.allWheels
      : WHEEL_ORDER.map((id) => telemetry.wheels[id]);

  const shiftSelectorPills = !isElectric ? (
    <div
      data-testid="hud-shift-mode-selector"
      className="flex items-center gap-0.5 rounded-md bg-slate-900/90 border border-slate-600/45 p-0.5 shrink-0"
      title="Modalità cambio (Eco / Standard / Sport / Manuale: palette o E/Q)"
    >
      {SHIFT_MODE_ORDER.map((mode) => {
        const active = shiftMode === mode;
        const spec = SHIFT_MODE_SPECS[mode];
        return (
          <button
            key={mode}
            type="button"
            tabIndex={-1}
            data-testid={`hud-shift-mode-${mode}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onChangeShiftMode(mode);
            }}
            title={spec.description}
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition-colors cursor-pointer ${
              active
                ? mode === 'eco'
                  ? 'bg-emerald-400 text-slate-950'
                  : mode === 'sport'
                    ? 'bg-rose-400 text-slate-950'
                    : mode === 'manual'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-sky-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            {spec.id === 'standard' ? 'Std' : spec.shortLabel}
          </button>
        );
      })}
    </div>
  ) : null;

  const overturnBanner = telemetry.isOverturned ? (
    <div
      data-testid="overturned-banner"
      className="fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex flex-wrap items-center justify-center gap-2 bg-rose-950/92 border border-rose-400/75 text-rose-100 rounded-xl px-3.5 py-2 shadow-2xl"
    >
      <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
      <span className="text-xs font-semibold whitespace-nowrap">
        Veicolo capovolto — Premi K per raddrizzare sul posto
      </span>
      <button
        type="button"
        tabIndex={-1}
        data-testid="btn-overturn-right"
        onClick={(e) => {
          e.currentTarget.blur();
          onRightVehicle();
        }}
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-bold cursor-pointer whitespace-nowrap"
      >
        <RotateCw className="w-3 h-3" />
        <span>Raddrizza [K]</span>
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-testid="btn-overturn-reset"
        onClick={(e) => {
          e.currentTarget.blur();
          onResetVehicle();
        }}
        className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold cursor-pointer whitespace-nowrap"
      >
        Rimetti in pista [R]
      </button>
    </div>
  ) : null;

  // ===========================================================================
  // MODE 1: SOLO ESSENZIALI (Clean Road)
  // - Cockpit: hides all telemetry boxes (driver uses the 3D cockpit dashboard)
  // - External: ultra-slim ~46px horizontal bottom bar with core vitals
  // ===========================================================================
  if (hudMode === 'essential') {
    return (
      <div
        data-testid="telemetry-hud"
        data-hud-mode="essential"
        className="fixed inset-0 pointer-events-none z-10"
        aria-label="Telemetria essenziale"
      >
        {overturnBanner}

        {cameraMode === 'external' && (
          <div
            data-testid="essential-external-bar"
            className={`fixed -translate-x-1/2 z-20 pointer-events-auto h-[42px] overflow-x-auto rounded-xl bg-[#0b0f17]/84 border border-slate-400/25 px-2.5 text-slate-100 shadow-xl flex items-center gap-2 whitespace-nowrap ${
              mobileControlsActive
                ? mobileArrowsShown
                  ? 'left-[calc(50%-24px)] bottom-3 max-w-[calc(100vw-350px)] sm:max-w-[calc(100vw-412px)] px-2 gap-1.5'
                  : 'left-1/2 bottom-[52px] max-w-[calc(100vw-248px)] sm:max-w-[calc(100vw-280px)]'
                : 'left-1/2 bottom-2 h-[46px] max-w-[calc(100vw-24px)] px-3 gap-2.5'
            }`}
          >
            {/* Speed & Gear */}
            <div className="flex items-baseline gap-1.5 shrink-0">
              <span
                data-testid="hud-speed"
                className="font-mono-num text-xl font-bold tracking-tight text-white leading-none"
              >
                {speedRounded}
              </span>
              <span className="text-[10px] font-medium text-slate-400">km/h</span>
              <span
                data-testid="hud-gear"
                className={`ml-1 font-display text-lg font-bold leading-none ${
                  telemetry.gear === -1 ? 'text-amber-400' : 'text-sky-400'
                }`}
              >
                {telemetry.gearLabel}
                {!isElectric && telemetry.gear >= 1 && (
                  <span className="ml-0.5 text-[10px] font-mono-num font-normal text-slate-400">
                    /{telemetry.gearCount}
                  </span>
                )}
              </span>
            </div>

            {/* RPM / kW slim bar */}
            <div className="flex flex-col gap-0.5 w-[96px] shrink-0 border-l border-slate-700/75 pl-2.5">
              <div className="h-1.5 w-full bg-slate-800/90 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${
                    isRegen ? 'bg-emerald-400' : nearRedline ? 'bg-rose-500' : 'bg-sky-400'
                  }`}
                  style={{ transform: `scaleX(${rpmPct / 100})` }}
                />
              </div>
              <span
                data-testid="hud-rpm-or-power"
                className="font-mono-num text-[9.5px] text-slate-300 leading-none"
              >
                {telemetry.engineStalled
                  ? 'SPENTO'
                  : isElectric
                    ? `${electricPct}% kW`
                    : `${telemetry.rpm} rpm`}
              </span>
            </div>

            {/* Fuel / Battery % */}
            <div
              data-testid="hud-fuel-level"
              className="flex items-center gap-1.5 border-l border-slate-700/75 pl-2.5 shrink-0 font-mono-num text-[10.5px]"
            >
              <Fuel
                className={`w-3.5 h-3.5 shrink-0 ${
                  telemetry.engineStalled || telemetry.fuelLevelPct < 15
                    ? 'text-rose-400'
                    : isElectric
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                }`}
              />
              <span className="font-bold text-white">{Math.round(telemetry.fuelLevelPct)}%</span>
              <div className="w-10 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full ${
                    telemetry.fuelLevelPct < 15
                      ? 'bg-rose-500'
                      : isElectric
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, telemetry.fuelLevelPct))}%` }}
                />
              </div>
            </div>

            {/* Turbo Boost micro bar (when Turbocharged) */}
            {telemetry.hasTurbo && (
              <div
                data-testid="hud-boost-bar"
                className="flex items-center gap-1.5 border-l border-slate-700/75 pl-2.5 shrink-0 font-mono-num text-[10px]"
              >
                <span className="text-[9px] font-bold text-slate-400">BST</span>
                <div className="w-10 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-transform duration-75 origin-left ${
                      telemetry.boostBar > 0.85
                        ? 'bg-amber-400'
                        : telemetry.boostBar > 0.05
                          ? 'bg-sky-400'
                          : 'bg-slate-600'
                    }`}
                    style={{
                      transform: `scaleX(${Math.max(
                        0,
                        Math.min(1, telemetry.boostBar / Math.max(0.5, telemetry.maxBoostBar || 1.4))
                      )})`,
                    }}
                  />
                </div>
                <span className="text-sky-300 font-bold">
                  {telemetry.boostBar >= 0
                    ? `+${telemetry.boostBar.toFixed(1)}`
                    : telemetry.boostBar.toFixed(1)}
                </span>
              </div>
            )}

            {/* ABS / TCS / ESP interactive lamps */}
            <div
              data-testid="hud-aids-bar"
              className="flex items-center gap-1 border-l border-slate-700/75 pl-2.5 shrink-0"
            >
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-toggle-abs"
                data-active={telemetry.absActive ? 'true' : 'false'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleAbs();
                }}
                title={`ABS [1]: ${formatAidLevelShort(telemetry.absLevel)} (OFF / MEDIO / TOTALE)`}
                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono-num font-extrabold cursor-pointer ${getAidChipClass(
                  telemetry.absLevel,
                  telemetry.absActive
                )}`}
              >
                ABS {formatAidLevelShort(telemetry.absLevel)}
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-toggle-tcs"
                data-active={telemetry.tcsActive ? 'true' : 'false'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleTcs();
                }}
                title={`TCS [2]: ${formatAidLevelShort(telemetry.tcsLevel)} (OFF / MEDIO / TOTALE)`}
                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono-num font-extrabold cursor-pointer ${getAidChipClass(
                  telemetry.tcsLevel,
                  telemetry.tcsActive
                )}`}
              >
                TCS {formatAidLevelShort(telemetry.tcsLevel)}
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-toggle-esp"
                data-active={telemetry.espActive ? 'true' : 'false'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleEsp();
                }}
                title={`ESP [3]: ${formatAidLevelShort(telemetry.espLevel)} (OFF / MEDIO / TOTALE)`}
                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono-num font-extrabold cursor-pointer ${getAidChipClass(
                  telemetry.espLevel,
                  telemetry.espActive
                )}`}
              >
                ESP {formatAidLevelShort(telemetry.espLevel)}
              </button>
            </div>

            {/* 4 micro colored tire thermal / grip squares */}
            <div
              data-testid="hud-wheel-grid"
              className="flex items-center gap-1 border-l border-slate-700/75 pl-2.5 shrink-0"
            >
              {wheelsList.slice(0, 4).map((w) => {
                const badge = getGripBadgeProps(w);
                const thermalHex = getTireThermalHex(w.thermalState);
                return (
                  <div
                    key={w.id}
                    data-testid={`wheel-card-${w.id}`}
                    title={`${w.label}: ${w.tireTempC}°C · ${w.verticalLoadKg}kg · μ ${w.effectiveMu.toFixed(2)}`}
                    className={`w-8 h-7 rounded border-2 ${badge.borderClass} bg-slate-950/90 flex flex-col items-center justify-center leading-none`}
                  >
                    <span className="text-[8px] font-bold text-slate-300">{w.label}</span>
                    <span
                      data-testid={`wheel-temp-${w.id}`}
                      data-thermal-state={w.thermalState}
                      className="text-[8.5px] font-mono-num font-extrabold px-0.5 rounded-xs text-slate-950"
                      style={{ backgroundColor: thermalHex }}
                    >
                      {w.tireTempC}°
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Shift Mode + Quick Camera / Right / Reset */}
            <div className="flex items-center gap-1 border-l border-slate-700/75 pl-2 shrink-0">
              {shiftSelectorPills}
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-camera"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleCamera();
                }}
                title="Cambia visuale (C)"
                className="p-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-500/30 text-sky-400 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-right-car"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRightVehicle();
                }}
                title="Raddrizza auto sul posto (K)"
                className="p-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-500/30 text-emerald-400 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-reset-car"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetVehicle();
                }}
                title="Reset veicolo (R)"
                className="p-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-500/30 text-amber-400 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // MODE 2: COMPLETO MA SNELLO (All telemetry compressed to bottom/top edges)
  // - Keeps center road completely unobstructed
  // - In Cockpit view, avoids repeating Speed/Gear/RPM/ABS-TCS-ESP cards already
  //   shown cleanly on the 3D cockpit binnacle
  // ===========================================================================
  if (hudMode === 'slim') {
    const isExternal = cameraMode === 'external';
    const isMultiAxle = wheelsList.length > 4;

    return (
      <div
        data-testid="telemetry-hud"
        data-hud-mode="slim"
        className="fixed inset-0 pointer-events-none z-10"
        aria-label="Telemetria completa snella"
      >
        {overturnBanner}

        {/* Bottom-Left Edge Wing: Fuel/Consumption (Ist + Med), Weather, G-Forces, Damage, Actions (+ Drive Core in External view) */}
        <div
          data-testid="slim-left-strip"
          className="fixed bottom-2 left-3 z-20 pointer-events-auto w-[min(540px,calc(50vw-16px))] rounded-xl bg-[#0b0f17]/86 border border-slate-400/24 px-2.5 py-1.5 text-slate-100 shadow-lg flex flex-col gap-1"
        >
          {/* In External view only: compact Speed/Gear/RPM/Boost/Aids row */}
          {isExternal && (
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-700/60 whitespace-nowrap">
              <div className="flex items-baseline gap-1.5">
                <span data-testid="hud-speed" className="font-mono-num text-lg font-bold text-white leading-none">
                  {speedRounded}
                </span>
                <span className="text-[9.5px] text-slate-400">km/h</span>
                <span
                  data-testid="hud-gear"
                  className={`ml-1 font-display text-base font-bold leading-none ${
                    telemetry.gear === -1 ? 'text-amber-400' : 'text-sky-400'
                  }`}
                >
                  {telemetry.gearLabel}
                  {!isElectric && telemetry.gear >= 1 && (
                    <span className="ml-0.5 text-[9.5px] font-mono-num font-normal text-slate-400">
                      /{telemetry.gearCount}
                    </span>
                  )}
                </span>
                <span data-testid="hud-rpm-or-power" className="ml-1 font-mono-num text-[9.5px] text-slate-300">
                  {telemetry.engineStalled
                    ? 'SPENTO'
                    : isElectric
                      ? `${electricPct}% kW`
                      : `${telemetry.rpm} rpm`}
                </span>
              </div>

              <div data-testid="hud-aids-bar" className="flex items-center gap-1">
                {telemetry.hasTurbo && (
                  <span
                    data-testid="hud-boost-bar"
                    className="font-mono-num text-[9.5px] font-bold text-sky-300 mr-1"
                  >
                    {telemetry.boostBar >= 0 ? `+${telemetry.boostBar.toFixed(1)}` : telemetry.boostBar.toFixed(1)}B
                  </span>
                )}
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-toggle-abs"
                  data-active={telemetry.absActive ? 'true' : 'false'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleAbs();
                  }}
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-num font-extrabold cursor-pointer ${getAidChipClass(
                    telemetry.absLevel,
                    telemetry.absActive
                  )}`}
                >
                  ABS:{formatAidLevelShort(telemetry.absLevel)}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-toggle-tcs"
                  data-active={telemetry.tcsActive ? 'true' : 'false'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleTcs();
                  }}
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-num font-extrabold cursor-pointer ${getAidChipClass(
                    telemetry.tcsLevel,
                    telemetry.tcsActive
                  )}`}
                >
                  TCS:{formatAidLevelShort(telemetry.tcsLevel)}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-toggle-esp"
                  data-active={telemetry.espActive ? 'true' : 'false'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleEsp();
                  }}
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-mono-num font-extrabold cursor-pointer ${getAidChipClass(
                    telemetry.espLevel,
                    telemetry.espActive
                  )}`}
                >
                  ESP:{formatAidLevelShort(telemetry.espLevel)}
                </button>
              </div>
            </div>
          )}

          {/* Row 1: Fuel % + Istantaneo + Medio + Refuel + Weather */}
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num">
            <div className="flex items-center gap-1.5 min-w-0">
              <Fuel
                className={`w-3 h-3 shrink-0 ${
                  telemetry.engineStalled || telemetry.fuelLevelPct < 15
                    ? 'text-rose-400'
                    : isElectric
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                }`}
              />
              <span data-testid="hud-fuel-level" className="font-bold text-white whitespace-nowrap">
                {Math.round(telemetry.fuelLevelPct)}%
              </span>
              <span className="text-slate-400 whitespace-nowrap">
                ({telemetry.fuelRemainingUnits.toFixed(1)}
                {isElectric ? 'kWh' : 'L'})
              </span>
              <div className="w-10 h-1.5 bg-slate-800 rounded-full overflow-hidden shrink-0">
                <div
                  className={`h-full ${
                    telemetry.fuelLevelPct < 15
                      ? 'bg-rose-500'
                      : isElectric
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, telemetry.fuelLevelPct))}%` }}
                />
              </div>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-hud-refuel"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRefuelVehicle();
                }}
                title={isElectric ? 'Ricarica batteria al 100%' : 'Rifornisci serbatoio al 100%'}
                className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold border cursor-pointer whitespace-nowrap ${
                  telemetry.engineStalled
                    ? 'bg-rose-500 text-white border-rose-300 animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-600/50'
                }`}
              >
                +100%
              </button>
            </div>

            <div data-testid="hud-consumption" className="flex items-center gap-2 whitespace-nowrap">
              <span className="text-sky-200">
                Ist {formatInstantConsumptionText(telemetry, isElectric)}
              </span>
              <span className="text-slate-400">
                Med {formatAvgConsumptionText(avgConsumptionPer100Km, telemetry.consumptionUnit)}
              </span>
            </div>
          </div>

          {/* Row 2: Mini G-Meter + Pitch/Roll/Aero + Weather + Damage + Camera/Reset */}
          <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono-num border-t border-slate-700/50 pt-1">
            <div data-testid="hud-g-meter" className="flex items-center gap-1.5 shrink-0">
              <svg width="30" height="30" viewBox="-29 -29 58 58" aria-label="Indicatore Forze G">
                <circle
                  cx="0"
                  cy="0"
                  r="25"
                  fill="rgba(15, 23, 42, 0.85)"
                  stroke="rgba(148, 163, 184, 0.35)"
                  strokeWidth="1.5"
                />
                <line x1="-25" y1="0" x2="25" y2="0" stroke="rgba(148, 163, 184, 0.25)" strokeWidth="1" />
                <line x1="0" y1="-25" x2="0" y2="25" stroke="rgba(148, 163, 184, 0.25)" strokeWidth="1" />
                <circle cx={gBallX} cy={gBallY} r="4.5" fill="#38bdf8" />
              </svg>
              <div className="flex flex-col leading-tight text-slate-300">
                <span>Lat {telemetry.gLateral.toFixed(2)}g</span>
                <span>Lon {telemetry.gLongitudinal.toFixed(2)}g</span>
              </div>
            </div>

            <div data-testid="hud-env-summary" className="flex flex-col leading-tight text-slate-300 min-w-0 truncate">
              <span className="truncate">
                {telemetry.ambientTempC > 0 ? `+${telemetry.ambientTempC}` : telemetry.ambientTempC}°C ·{' '}
                {weatherLabel}
                {telemetry.windSpeedKmh > 0 ? ` · V${telemetry.windSpeedKmh}` : ''}
              </span>
              <span className="text-slate-400 truncate">
                B{(telemetry.pitchRad * (180 / Math.PI)).toFixed(1)}° R{(telemetry.rollRad * (180 / Math.PI)).toFixed(1)}°
                {telemetry.aeroDownforceKg >= 8 ? ` · +${telemetry.aeroDownforceKg}kg` : ''}
                {wiperMode !== 'off' ? ' · Tergi' : ''}
                {headlightsOn ? ' · Fari' : ''}
              </span>
            </div>

            {showDamagePanel && dmg && (
              <div data-testid="hud-damage-panel" className="flex items-center gap-1 shrink-0">
                <span
                  className={`font-bold ${
                    dmg.overallHealthPct < 75
                      ? 'text-rose-400'
                      : dmg.overallHealthPct < 98
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  Int.{dmg.overallHealthPct}%
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-repair-vehicle"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRepairVehicle();
                  }}
                  title="Ripara danni meccanici"
                  className={`p-1 rounded border cursor-pointer ${
                    isDamaged
                      ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                      : 'bg-slate-800 border-slate-600/50 text-slate-300'
                  }`}
                >
                  <Wrench className="w-3 h-3" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 shrink-0">
              {shiftSelectorPills}
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-camera"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleCamera();
                }}
                className="flex items-center gap-1 px-1.5 py-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-500/30 text-[10px] font-semibold text-slate-100 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3 h-3 text-sky-400" />
                <span>{cameraMode === 'cockpit' ? 'Est [C]' : 'Int [C]'}</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-right-car"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRightVehicle();
                }}
                title="Raddrizza veicolo sul posto (K)"
                className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-500/30 text-[10px] font-semibold text-emerald-300 cursor-pointer whitespace-nowrap"
              >
                <RotateCw className="w-3 h-3" />
                <span>[K]</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-reset-car"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetVehicle();
                }}
                title="Ripristina posizione iniziale (R)"
                className="flex items-center gap-1 px-1.5 py-1 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-500/30 text-[10px] font-semibold text-amber-300 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>[R]</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom-Right Edge Wing: Full 4-Wheel Matrix (kg, μ, surface name, °C, grip) in 1 slim row */}
        <div
          data-testid="slim-right-wheels"
          className="fixed bottom-2 right-3 z-20 pointer-events-auto w-[min(520px,calc(50vw-16px))] rounded-xl bg-[#0b0f17]/86 border border-slate-400/24 px-2.5 py-1.5 text-slate-100 shadow-lg flex flex-col gap-1"
        >
          <div className="flex items-center justify-between gap-2 text-[9px] font-mono-num">
            <span data-testid="hud-tire-window" className="text-slate-300">
              Finestra {thermalWindow.rangeLabel}
              {telemetry.axleCount > 2 ? ` · ${telemetry.axleCount} Assi` : ''}
            </span>
            {anyBlackIce ? (
              <span
                data-testid="hud-black-ice-badge"
                className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-400/70 text-cyan-200 font-bold"
              >
                GHIACCIO NERO
              </span>
            ) : (
              <span className="text-slate-400">Carico kg · Grip μ · Fondo</span>
            )}
          </div>

          <div
            data-testid="hud-wheel-grid"
            className={`grid gap-1 ${isMultiAxle ? 'grid-cols-3' : 'grid-cols-4'}`}
          >
            {wheelsList.map((w) => {
              const badge = getGripBadgeProps(w);
              const thermalHex = getTireThermalHex(w.thermalState);
              return (
                <div
                  key={w.id}
                  data-testid={`wheel-card-${w.id}`}
                  className={`bg-slate-950/90 border-2 ${badge.borderClass} rounded-lg px-1.5 py-1 flex flex-col gap-0.5 min-w-0`}
                >
                  <div className="flex items-center justify-between gap-1 leading-none">
                    <span className="text-[9.5px] font-bold text-slate-200">{w.label}</span>
                    <span
                      data-testid={`wheel-temp-${w.id}`}
                      data-thermal-state={w.thermalState}
                      className="px-1 py-0.5 rounded font-mono-num text-[9px] font-extrabold text-slate-950 leading-none"
                      style={{ backgroundColor: thermalHex }}
                    >
                      {w.tireTempC}°
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono-num leading-none whitespace-nowrap">
                    <span className="font-bold text-white">{w.verticalLoadKg}kg</span>
                    <span className="text-slate-300">μ{w.effectiveMu.toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[8.5px] leading-none">
                    <span className="text-slate-400 truncate">{w.surfaceLabel}</span>
                    <span className={`font-bold shrink-0 ${badge.textClass}`}>{badge.shortLabel}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // MODE 3: ESTESO / LABORATORIO (Full analytical telemetry cards)
  // ===========================================================================
  return (
    <div
      data-testid="telemetry-hud"
      data-hud-mode="extended"
      className={`fixed inset-0 pointer-events-none z-10 p-3 flex items-start justify-between gap-3 ${
        hasExtraTopRow ? 'pt-[78px]' : 'pt-12'
      }`}
      aria-label="Telemetria veicolo in tempo reale"
    >
      {overturnBanner}

      {/* Top-Left: Full Speedometer, Gear, Aids (ABS/TCS/ESP), Fuel/Consumption, Damage & Camera/Reset */}
      <div className="pointer-events-auto flex flex-col gap-2 bg-[#0b0f17]/82 border border-slate-400/20 rounded-xl px-3.5 py-2.5 text-slate-100 shadow-lg w-[280px]">
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-1.5">
            <span
              data-testid="hud-speed"
              className="font-mono-num text-2xl font-bold tracking-tight text-white"
            >
              {speedRounded}
            </span>
            <span className="text-[11px] font-medium text-slate-400">km/h</span>
            {telemetry.aeroDownforceKg >= 8 && (
              <span
                data-testid="hud-aero-downforce"
                className="ml-1 text-[10px] font-mono-num font-semibold text-emerald-300"
                title="Carico aerodinamico generato ad alta velocità"
              >
                +{telemetry.aeroDownforceKg} kg aero
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Marcia</span>
            <span
              data-testid="hud-gear"
              className={`font-display text-xl font-bold ${
                telemetry.gear === -1 ? 'text-amber-400' : 'text-sky-400'
              }`}
            >
              {telemetry.gearLabel}
              {!isElectric && telemetry.gear >= 1 && (
                <span className="ml-0.5 text-xs font-mono-num font-normal text-slate-400">
                  /{telemetry.gearCount}
                </span>
              )}
            </span>
          </div>
        </div>

        {/* RPM / Electric Power & Regen Bar */}
        <div className="flex flex-col gap-1">
          <div className="h-1.5 w-full bg-slate-800/90 rounded-full overflow-hidden">
            <div
              className={`h-full transition-transform duration-75 origin-left ${
                isRegen ? 'bg-emerald-400' : nearRedline ? 'bg-rose-500' : 'bg-sky-400'
              }`}
              style={{ transform: `scaleX(${rpmPct / 100})` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 font-mono-num whitespace-nowrap">
            <span data-testid="hud-rpm-or-power">
              {telemetry.engineStalled
                ? 'MOTORE SPENTO (0%)'
                : isElectric
                  ? isRegen
                    ? `RIGENERAZ. ${electricPct}%`
                    : `Potenza ${electricPct}% kW`
                  : `${telemetry.rpm} / ${telemetry.redlineRpm} rpm`}
            </span>
            <span>
              Becc. {(telemetry.pitchRad * (180 / Math.PI)).toFixed(1)}° · Roll.{' '}
              {(telemetry.rollRad * (180 / Math.PI)).toFixed(1)}°
            </span>
          </div>
          {!isElectric && (
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px]">
              <span className="text-slate-400 uppercase tracking-wider font-semibold">
                Cambio Auto
              </span>
              {shiftSelectorPills}
            </div>
          )}
        </div>

        {/* Turbo Boost (when Turbocharged) + Fuel / Battery & Live + Avg Consumption */}
        <div className="flex flex-col gap-1 border-t border-slate-700/60 pt-1.5">
          {telemetry.hasTurbo && (
            <div data-testid="hud-boost-bar" className="flex items-center gap-2 text-[10px] font-mono-num">
              <span className="text-[9px] uppercase tracking-wider text-slate-400 w-10 shrink-0">
                Boost
              </span>
              <div className="flex-1 h-1.5 bg-slate-800/90 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${
                    telemetry.boostBar > 0.85
                      ? 'bg-amber-400'
                      : telemetry.boostBar > 0.05
                        ? 'bg-sky-400'
                        : 'bg-slate-600'
                  }`}
                  style={{
                    transform: `scaleX(${Math.max(
                      0,
                      Math.min(1, telemetry.boostBar / Math.max(0.5, telemetry.maxBoostBar || 1.4))
                    )})`,
                  }}
                />
              </div>
              <span
                className={`w-16 text-right font-bold ${
                  telemetry.boostBar > 0.05 ? 'text-sky-300' : 'text-slate-400'
                }`}
              >
                {telemetry.boostBar >= 0
                  ? `+${telemetry.boostBar.toFixed(2)}`
                  : telemetry.boostBar.toFixed(2)}{' '}
                Bar
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono-num">
            <div data-testid="hud-fuel-level" className="flex items-center gap-1.5 min-w-0">
              <Fuel
                className={`w-3 h-3 shrink-0 ${
                  telemetry.engineStalled || telemetry.fuelLevelPct < 15
                    ? 'text-rose-400'
                    : isElectric
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                }`}
              />
              <span className="font-bold text-white whitespace-nowrap">
                {Math.round(telemetry.fuelLevelPct)}%
              </span>
              <span className="text-slate-400 truncate">
                {telemetry.fuelRemainingUnits.toFixed(1)} {isElectric ? 'kWh' : 'L'}
                {telemetry.infiniteFuel ? ' ∞' : ''}
              </span>
            </div>

            <div data-testid="hud-consumption" className="text-right whitespace-nowrap flex flex-col leading-tight">
              <span
                className={
                  telemetry.engineStalled
                    ? 'text-rose-400 font-bold'
                    : isElectric && telemetry.instantConsumptionPer100Km < -0.2
                      ? 'text-emerald-300 font-bold'
                      : 'text-sky-200 font-semibold'
                }
              >
                {formatInstantConsumptionText(telemetry, isElectric)}
              </span>
              <span className="text-[9px] text-slate-400">
                Med: {formatAvgConsumptionText(avgConsumptionPer100Km, telemetry.consumptionUnit)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex-1 h-1.5 bg-slate-800/90 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  telemetry.fuelLevelPct < 15
                    ? 'bg-rose-500'
                    : isElectric
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, telemetry.fuelLevelPct))}%` }}
              />
            </div>
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-hud-refuel"
              onClick={(e) => {
                e.currentTarget.blur();
                onRefuelVehicle();
              }}
              title={isElectric ? 'Ricarica batteria al 100%' : 'Rifornisci serbatoio al 100%'}
              className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                telemetry.engineStalled
                  ? 'bg-rose-500 text-white border-rose-300 animate-pulse'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-emerald-300 border-slate-600/50'
              }`}
            >
              {isElectric ? 'Ricarica 100%' : 'Rifornisci 100%'}
            </button>
          </div>
        </div>

        {/* Electronic Driving Aids Toggles & Live Intervention Lamps */}
        <div data-testid="hud-aids-bar" className="grid grid-cols-3 gap-1 pt-0.5">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-toggle-abs"
            data-active={telemetry.absActive ? 'true' : 'false'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAbs();
            }}
            title="Cambia livello ABS [1]: OFF / MEDIO / TOTALE"
            className={`py-1 px-1 rounded-md border text-[9.5px] font-mono-num font-extrabold tracking-wide transition-colors cursor-pointer ${getAidChipClass(
              telemetry.absLevel,
              telemetry.absActive
            )}`}
          >
            ABS {formatAidLevelShort(telemetry.absLevel)}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-toggle-tcs"
            data-active={telemetry.tcsActive ? 'true' : 'false'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleTcs();
            }}
            title="Cambia livello TCS [2]: OFF / MEDIO / TOTALE"
            className={`py-1 px-1 rounded-md border text-[9.5px] font-mono-num font-extrabold tracking-wide transition-colors cursor-pointer ${getAidChipClass(
              telemetry.tcsLevel,
              telemetry.tcsActive
            )}`}
          >
            TCS {formatAidLevelShort(telemetry.tcsLevel)}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-toggle-esp"
            data-active={telemetry.espActive ? 'true' : 'false'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleEsp();
            }}
            title="Cambia livello ESP [3]: OFF / MEDIO / TOTALE"
            className={`py-1 px-1 rounded-md border text-[9.5px] font-mono-num font-extrabold tracking-wide transition-colors cursor-pointer ${getAidChipClass(
              telemetry.espLevel,
              telemetry.espActive
            )}`}
          >
            ESP {formatAidLevelShort(telemetry.espLevel)}
          </button>
        </div>

        {/* Compact Environment & Cockpit Strip */}
        <div
          data-testid="hud-env-summary"
          className="flex items-center justify-between gap-1.5 text-[10px] font-mono-num text-slate-300 border-t border-slate-700/60 pt-1"
        >
          <span>
            {telemetry.ambientTempC > 0 ? `+${telemetry.ambientTempC}` : telemetry.ambientTempC}°C · {weatherLabel}
          </span>
          <span className="text-slate-400">
            {telemetry.windSpeedKmh > 0 ? `Vento ${telemetry.windSpeedKmh} km/h` : 'Calma'}
            {wiperMode !== 'off' ? ' · Tergi' : ''}
            {headlightsOn ? ' · Fari' : ''}
          </span>
        </div>

        {/* Compact Mini-Car Damage Schematic & Ripara Veicolo */}
        {showDamagePanel && dmg && (
          <div
            data-testid="hud-damage-panel"
            className={`flex items-center gap-2 border-t border-slate-700/60 pt-1.5 ${
              isDamaged ? 'text-rose-100' : 'text-slate-200'
            }`}
          >
            <svg width="34" height="44" viewBox="0 0 34 44" aria-label="Schema danni veicolo" className="shrink-0">
              <rect x="8" y="4" width="18" height="36" rx="4" fill="#0f172a" stroke={suspColor} strokeWidth="1.4" />
              <rect x="10.5" y="6.5" width="13" height="9" rx="2" fill={engineColor} opacity="0.88" />
              <line x1="17" y1="17" x2="17" y2="35" stroke={suspColor} strokeWidth="1.8" />
              <line x1="10" y1="12" x2="24" y2="12" stroke={suspColor} strokeWidth="1.3" />
              <line x1="10" y1="33" x2="24" y2="33" stroke={suspColor} strokeWidth="1.3" />
              <rect x="3" y="7" width="4" height="9" rx="1" fill={flPunctured ? '#f43f5e' : '#34d399'} />
              <rect x="27" y="7" width="4" height="9" rx="1" fill={frPunctured ? '#f43f5e' : '#34d399'} />
              <rect x="3" y="28" width="4" height="9" rx="1" fill={rlPunctured ? '#f43f5e' : '#34d399'} />
              <rect x="27" y="28" width="4" height="9" rx="1" fill={rrPunctured ? '#f43f5e' : '#34d399'} />
            </svg>

            <div className="flex-1 min-w-0 flex flex-col gap-0.5 text-[9.5px] font-mono-num">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-slate-200">Integrità {dmg.overallHealthPct}%</span>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-repair-vehicle"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRepairVehicle();
                  }}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    isDamaged
                      ? 'bg-amber-500/25 hover:bg-amber-500/40 text-amber-200 border-amber-400/60'
                      : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300 border-slate-600/50'
                  }`}
                >
                  <Wrench className="w-2.5 h-2.5" />
                  <span>Ripara Veicolo</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-slate-400">
                <span className={dmg.enginePowerPct < 88 ? 'text-amber-300 font-semibold' : ''}>
                  Motore {dmg.enginePowerPct}%
                </span>
                <span className={dmg.suspensionHealthPct < 88 ? 'text-amber-300 font-semibold' : ''}>
                  Sosp. {dmg.suspensionHealthPct}%
                </span>
                {Math.abs(dmg.frontAlignmentPullDeg) >= 0.4 && (
                  <span className="text-rose-300 font-semibold">
                    Sterzo {dmg.frontAlignmentPullDeg > 0 ? 'Dx' : 'Sx'}{' '}
                    {Math.abs(dmg.frontAlignmentPullDeg).toFixed(1)}°
                  </span>
                )}
                {dmg.puncturedWheels.length > 0 && (
                  <span className="text-rose-400 font-bold">Forata: {dmg.puncturedWheels.join(', ')}</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Utility Buttons: Camera Toggle [C], Right [K] & Reset [R] */}
        <div className="flex items-center gap-1 pt-0.5">
          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-toggle-camera"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            className="flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700/90 border border-slate-400/20 text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" />
            <span>{cameraMode === 'cockpit' ? 'Abitacolo [C]' : 'Esterna [C]'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-right-car"
            onClick={(e) => {
              e.currentTarget.blur();
              onRightVehicle();
            }}
            title="Raddrizza veicolo sul posto (K)"
            className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700/90 border border-slate-400/20 text-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCw className="w-3.5 h-3.5 text-emerald-400" />
            <span>Raddrizza [K]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-reset-car"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetVehicle();
            }}
            title="Ripristina posizione iniziale (R)"
            className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-800/90 hover:bg-slate-700/90 border border-slate-400/20 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Reset [R]</span>
          </button>
        </div>
      </div>

      {/* Top-Right: Compact 4-Wheel Thermal + Grip Matrix & G-Force Indicator */}
      <div className="pointer-events-auto bg-[#0b0f17]/82 border border-slate-400/20 rounded-xl px-3 py-2 text-slate-100 shadow-lg flex items-center gap-3">
        <div className="flex flex-col gap-1 w-[324px]">
          <div className="flex items-center justify-between gap-2 text-[9px] font-mono-num">
            <span data-testid="hud-tire-window" className="text-slate-300">
              Finestra {thermalWindow.rangeLabel}
              {telemetry.axleCount > 2 ? ` · ${telemetry.axleCount} Assi` : ''}
            </span>
            {anyBlackIce ? (
              <span
                data-testid="hud-black-ice-badge"
                className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-400/70 text-cyan-200 font-bold tracking-wide"
              >
                GHIACCIO NERO
              </span>
            ) : (
              <span className="text-slate-400">Interno: °C · Bordo: Grip</span>
            )}
          </div>

          <div data-testid="hud-wheel-grid" className="grid grid-cols-2 gap-1.5">
            {wheelsList.map((w) => {
              const id = w.id;
              const badge = getGripBadgeProps(w);
              const thermalHex = getTireThermalHex(w.thermalState);
              const isMultiAxle = wheelsList.length > 4;
              return (
                <div
                  key={id}
                  data-testid={`wheel-card-${id}`}
                  className={`bg-slate-950/90 border-2 ${badge.borderClass} rounded-lg ${
                    isMultiAxle ? 'px-1.5 py-0.5' : 'px-2 py-1'
                  } flex flex-col gap-0.5`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-semibold text-slate-300">{w.label}</span>
                    <span className={`text-[9px] font-bold tracking-wide whitespace-nowrap ${badge.textClass}`}>
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                    <span
                      data-testid={`wheel-temp-${id}`}
                      data-thermal-state={w.thermalState}
                      className="px-1.5 py-0.5 rounded font-mono-num text-[10px] font-extrabold text-slate-950 leading-none shrink-0"
                      style={{ backgroundColor: thermalHex }}
                    >
                      {w.tireTempC}°C
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-white whitespace-nowrap">
                      {w.verticalLoadKg} kg
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-400 whitespace-nowrap">
                      μ {w.effectiveMu.toFixed(2)}
                    </span>
                  </div>

                  <div className="text-[9px] text-slate-300 truncate">
                    {w.surfaceLabel} · Lv.{w.surfaceLevel}
                  </div>

                  <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${badge.barClass}`}
                      style={{
                        width: `${Math.min(100, Math.round(w.suspensionCompression * 180))}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          data-testid="hud-g-meter"
          className="flex flex-col items-center justify-center pl-2.5 border-l border-slate-400/15 min-w-[78px]"
        >
          <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
            Forze G
          </span>

          <svg width="56" height="56" viewBox="-29 -29 58 58" aria-label="Indicatore Forze G">
            <circle cx="0" cy="0" r="25" fill="rgba(15, 23, 42, 0.8)" stroke="rgba(148, 163, 184, 0.28)" strokeWidth="1" />
            <circle
              cx="0"
              cy="0"
              r="12.5"
              fill="none"
              stroke="rgba(148, 163, 184, 0.16)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            <line x1="-25" y1="0" x2="25" y2="0" stroke="rgba(148, 163, 184, 0.22)" strokeWidth="1" />
            <line x1="0" y1="-25" x2="0" y2="25" stroke="rgba(148, 163, 184, 0.22)" strokeWidth="1" />
            <circle cx={gBallX} cy={gBallY} r="4" fill="#38bdf8" />
          </svg>

          <div className="flex flex-col items-center text-[10px] font-mono-num text-slate-300 mt-1 leading-tight">
            <span>Lat {telemetry.gLateral.toFixed(2)}g</span>
            <span>Lon {telemetry.gLongitudinal.toFixed(2)}g</span>
          </div>
        </div>
      </div>
    </div>
  );
}
