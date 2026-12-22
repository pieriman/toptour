import { useMemo } from 'react';
import {
  Clock,
  CloudRain,
  CloudSnow,
  CloudSun,
  Eye,
  Lightbulb,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  Wind,
  X,
} from 'lucide-react';
import {
  WEATHER_CATALOG,
  computeAirDensity,
  type EnvironmentConfig,
  type LightingMode,
  type WeatherCondition,
  type WiperMode,
} from '../physics/environment';
import {
  DEFAULT_SOLAR_LAT_DEG,
  DEFAULT_SOLAR_LON_DEG,
  computeSunriseSunsetMinutes,
  formatMinutesHHMM,
  resolveEffectiveSolarLightState,
} from '../physics/solarLighting';

interface EnvironmentPanelProps {
  config: EnvironmentConfig;
  airDensityKgM3: number;
  surfaceWetness: number;
  isAnyBlackIce: boolean;
  wiperMode: WiperMode;
  headlightsOn: boolean;
  hudVisible: boolean;
  solarLatDeg?: number;
  solarLonDeg?: number;
  isRealTrackGps?: boolean;
  onChangeConfig: (next: EnvironmentConfig) => void;
  onCycleWipers: () => void;
  onToggleHeadlights: () => void;
  onClose: () => void;
}

const LIGHTING_MODES: Array<{ id: LightingMode; label: string }> = [
  { id: 'standard', label: 'Standard' },
  { id: 'live', label: 'Orario Reale' },
  { id: 'manual', label: 'Manuale' },
];

const WEATHER_MODES: WeatherCondition[] = ['sunny', 'light_rain', 'storm', 'snow', 'fog'];

const WIND_COMPASS: Array<{ deg: number; label: string; pushLabel: string }> = [
  { deg: 0, label: 'N', pushLabel: 'Da Nord verso Sud' },
  { deg: 45, label: 'NE', pushLabel: 'Da Nord-Est verso SO' },
  { deg: 90, label: 'E', pushLabel: 'Da Est verso Ovest (laterale sx)' },
  { deg: 135, label: 'SE', pushLabel: 'Da Sud-Est verso NO' },
  { deg: 180, label: 'S', pushLabel: 'Da Sud verso Nord' },
  { deg: 225, label: 'SO', pushLabel: 'Da Sud-Ovest verso NE' },
  { deg: 270, label: 'O', pushLabel: 'Da Ovest verso Est (laterale dx)' },
  { deg: 315, label: 'NO', pushLabel: 'Da Nord-Ovest verso SE' },
];

function getWeatherIcon(weather: WeatherCondition) {
  switch (weather) {
    case 'sunny':
      return <Sun className="w-3.5 h-3.5 text-amber-300" />;
    case 'light_rain':
      return <CloudRain className="w-3.5 h-3.5 text-sky-300" />;
    case 'storm':
      return <CloudRain className="w-3.5 h-3.5 text-indigo-300" />;
    case 'snow':
      return <CloudSnow className="w-3.5 h-3.5 text-slate-100" />;
    case 'fog':
      return <Eye className="w-3.5 h-3.5 text-slate-300" />;
  }
}

function getWiperLabel(mode: WiperMode): string {
  if (mode === 'low') return 'Lento';
  if (mode === 'high') return 'Veloce';
  return 'Spento';
}

export function EnvironmentPanel({
  config,
  airDensityKgM3,
  surfaceWetness,
  isAnyBlackIce,
  wiperMode,
  headlightsOn,
  hudVisible,
  solarLatDeg = DEFAULT_SOLAR_LAT_DEG,
  solarLonDeg = DEFAULT_SOLAR_LON_DEG,
  isRealTrackGps = false,
  onChangeConfig,
  onCycleWipers,
  onToggleHeadlights,
  onClose,
}: EnvironmentPanelProps) {
  const computedDensity = airDensityKgM3 || computeAirDensity(config.temperatureC);
  const densityDeltaPct = Math.round(((computedDensity - 1.225) / 1.225) * 100);
  const activeCompass =
    WIND_COMPASS.find((d) => d.deg === config.windDirectionDeg) ?? WIND_COMPASS[2];
  const isFreezing = config.temperatureC < 0;
  const isWetRisk =
    config.weather === 'light_rain' ||
    config.weather === 'storm' ||
    surfaceWetness > 0.2 ||
    isAnyBlackIce;

  const activeLightingMode: LightingMode = config.lightingMode ?? 'standard';
  const activeManualMinutes = config.manualTimeMinutes ?? 720;

  const solarSummary = useMemo(
    () => resolveEffectiveSolarLightState(config, new Date(), solarLatDeg, solarLonDeg),
    [config.weather, activeLightingMode, activeManualMinutes, solarLatDeg, solarLonDeg]
  );

  const seasonalPresets = useMemo(() => {
    const { sunriseMin, sunsetMin, noonMin } = computeSunriseSunsetMinutes(
      new Date(),
      solarLatDeg,
      solarLonDeg
    );
    return [
      { id: 'dawn', label: 'Alba', minutes: (sunriseMin + 20) % 1440, icon: 'dawn' as const },
      { id: 'noon', label: '12:00', minutes: noonMin, icon: 'noon' as const },
      {
        id: 'sunset',
        label: 'Tramonto',
        minutes: (sunsetMin - 20 + 1440) % 1440,
        icon: 'sunset' as const,
      },
      { id: 'night', label: 'Notte', minutes: 22 * 60 + 30, icon: 'night' as const },
    ];
  }, [solarLatDeg, solarLonDeg]);

  const patch = (partial: Partial<EnvironmentConfig>) => {
    onChangeConfig({ ...config, ...partial });
  };

  const gpsLabel = isRealTrackGps
    ? `GPS Pista ${solarLatDeg.toFixed(1)}°N`
    : `Italia ${DEFAULT_SOLAR_LAT_DEG.toFixed(1)}°N`;

  return (
    <aside
      data-testid="environment-panel"
      aria-label="Ambiente e Meteo"
      className={`fixed right-3 z-30 w-[min(356px,calc(100vw-24px))] overflow-y-auto bg-[#0b0f17]/95 border border-slate-400/25 rounded-xl p-2 text-slate-100 shadow-2xl flex flex-col gap-1.5 pointer-events-auto ${
        hudVisible ? 'top-[224px] max-h-[calc(100vh-236px)]' : 'top-[94px] max-h-[calc(100vh-108px)]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-700/60">
        <div className="flex items-center gap-2">
          <CloudSun className="w-4 h-4 text-sky-400 shrink-0" />
          <div>
            <h2 className="font-display text-sm font-bold tracking-wide text-white leading-tight">
              Ambiente / Meteo
            </h2>
            <p className="text-[10px] text-slate-400 leading-tight">
              Orario solare, temperatura gomme, vento e visibilità
            </p>
          </div>
        </div>

        <button
          type="button"
          tabIndex={-1}
          data-testid="btn-close-environment"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          title="Chiudi pannello Ambiente (M)"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 0. Lighting / Real-Time Astronomical Solar Position */}
      <section className="flex flex-col gap-1 bg-slate-900/75 border border-amber-400/25 rounded-lg px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            Illuminazione / Orario
          </span>
          <span
            data-testid="env-solar-readout"
            className="font-mono-num text-[10px] font-bold text-slate-200"
          >
            {solarSummary.timeLabel} · {solarSummary.phaseLabel}
            {activeLightingMode !== 'standard'
              ? ` (${solarSummary.solar.elevationDeg >= 0 ? '+' : ''}${Math.round(solarSummary.solar.elevationDeg)}°)`
              : ''}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {LIGHTING_MODES.map((m) => {
            const active = activeLightingMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                tabIndex={-1}
                data-testid={`lighting-mode-${m.id}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  patch({ lightingMode: m.id });
                }}
                className={`px-1.5 py-1 rounded-md text-[10.5px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                    : 'bg-slate-800/80 border-slate-700/60 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {activeLightingMode === 'manual' && (
          <div className="flex flex-col gap-1 pt-0.5">
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={1439}
                step={5}
                tabIndex={-1}
                data-testid="slider-env-time"
                aria-label="Orario manuale"
                value={activeManualMinutes}
                onChange={(e) => {
                  e.currentTarget.blur();
                  patch({ lightingMode: 'manual', manualTimeMinutes: Number(e.target.value) });
                }}
                className="flex-1 accent-amber-400 cursor-pointer h-1.5"
              />
              <span
                data-testid="env-time-value"
                className="font-mono-num text-[11px] font-bold text-amber-200 w-10 text-right"
              >
                {formatMinutesHHMM(activeManualMinutes)}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {seasonalPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  tabIndex={-1}
                  data-testid={`solar-preset-${p.id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    patch({ lightingMode: 'manual', manualTimeMinutes: p.minutes });
                  }}
                  title={`${p.label} (${formatMinutesHHMM(p.minutes)})`}
                  className="flex items-center justify-center gap-0.5 py-0.5 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-700/70 text-[10px] font-semibold text-slate-200 cursor-pointer"
                >
                  {p.icon === 'dawn' && <Sunrise className="w-3 h-3 text-amber-300" />}
                  {p.icon === 'noon' && <Sun className="w-3 h-3 text-yellow-300" />}
                  {p.icon === 'sunset' && <Sunset className="w-3 h-3 text-orange-400" />}
                  {p.icon === 'night' && <Moon className="w-3 h-3 text-indigo-300" />}
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between text-[10px] text-slate-400">
          <span>{activeLightingMode === 'standard' ? 'Luce diurna costante' : gpsLabel}</span>
          {solarSummary.recommendHeadlights && !headlightsOn && (
            <span
              data-testid="env-headlights-hint"
              className="px-1.5 py-0 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 font-semibold"
            >
              Fari [L] consigliati
            </span>
          )}
        </div>
      </section>

      {/* 1. Ambient Temperature & Air Density */}
      <section className="flex flex-col gap-1 bg-slate-900/70 border border-slate-700/50 rounded-lg px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
            Temperatura Esterna
          </span>
          <span
            data-testid="env-temp-value"
            className={`font-mono-num text-xs font-bold ${
              isFreezing
                ? 'text-sky-300'
                : config.temperatureC >= 32
                  ? 'text-amber-300'
                  : 'text-white'
            }`}
          >
            {config.temperatureC > 0 ? `+${config.temperatureC}` : config.temperatureC}°C
          </span>
        </div>

        <input
          type="range"
          min={-15}
          max={45}
          step={1}
          tabIndex={-1}
          data-testid="slider-env-temp"
          value={config.temperatureC}
          onChange={(e) => {
            e.currentTarget.blur();
            patch({ temperatureC: Number(e.target.value) });
          }}
          className="w-full accent-sky-400 cursor-pointer h-1.5"
        />

        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono-num">
          <span>-15°C</span>
          <span>
            Aria: {computedDensity.toFixed(3)} kg/m³ ({densityDeltaPct >= 0 ? `+${densityDeltaPct}` : densityDeltaPct}%)
          </span>
          <span>+45°C</span>
        </div>

        {isFreezing && isWetRisk && (
          <div
            data-testid="env-black-ice-alert"
            className="mt-0.5 px-2 py-0.5 rounded bg-cyan-950/90 border border-cyan-400/50 text-[10px] font-semibold text-cyan-200 leading-snug"
          >
            Ghiaccio Nero attivo (&lt; 0°C): fondo umido/pioggia diventa vetro!
          </div>
        )}
      </section>

      {/* 2. Atmospheric Condition Selector */}
      <section className="flex flex-col gap-1 bg-slate-900/70 border border-slate-700/50 rounded-lg px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
            Condizioni Atmosferiche
          </span>
          <span className="text-[10px] font-mono-num text-sky-300">
            Fondo umido {Math.round(surfaceWetness * 100)}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1">
          {WEATHER_MODES.map((wId) => {
            const spec = WEATHER_CATALOG[wId];
            const active = config.weather === wId;
            return (
              <button
                key={wId}
                type="button"
                tabIndex={-1}
                data-testid={`weather-btn-${wId}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  patch({ weather: wId });
                }}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/22 border-sky-400 text-white'
                    : 'bg-slate-800/80 border-slate-700/60 text-slate-300 hover:text-white hover:bg-slate-800'
                } ${wId === 'fog' ? 'col-span-2 justify-center' : ''}`}
              >
                {getWeatherIcon(wId)}
                <span>{spec.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Crosswind Speed & Direction */}
      <section className="flex flex-col gap-1 bg-slate-900/70 border border-slate-700/50 rounded-lg px-2 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">
            <Wind className="w-3.5 h-3.5 text-sky-400" />
            Vento Laterale
          </span>
          <span
            data-testid="env-wind-value"
            className="font-mono-num text-xs font-bold text-white"
          >
            {config.windSpeedKmh} km/h · {activeCompass.label}
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={80}
          step={5}
          tabIndex={-1}
          data-testid="slider-env-wind"
          value={config.windSpeedKmh}
          onChange={(e) => {
            e.currentTarget.blur();
            patch({ windSpeedKmh: Number(e.target.value) });
          }}
          className="w-full accent-sky-400 cursor-pointer h-1.5"
        />

        <div className="grid grid-cols-4 gap-1">
          {WIND_COMPASS.map((dir) => {
            const active = config.windDirectionDeg === dir.deg;
            return (
              <button
                key={dir.deg}
                type="button"
                tabIndex={-1}
                data-testid={`wind-dir-${dir.deg}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  patch({ windDirectionDeg: dir.deg });
                }}
                className={`py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700/60 hover:text-white'
                }`}
              >
                {dir.label}
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-slate-400 leading-tight">{activeCompass.pushLabel}</p>
      </section>

      {/* 4. Cockpit Controls: Wipers [T] & Headlights [L] */}
      <section className="flex items-center gap-1.5 bg-slate-900/70 border border-slate-700/50 rounded-lg p-1.5">
        <button
          type="button"
          tabIndex={-1}
          data-testid="btn-env-wipers"
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleWipers();
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
            wiperMode !== 'off'
              ? 'bg-sky-500/25 border-sky-400 text-white'
              : 'bg-slate-800/85 border-slate-700 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <CloudRain className="w-3.5 h-3.5 text-sky-300" />
          <span>Tergi [T]: {getWiperLabel(wiperMode)}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          data-testid="btn-env-headlights"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleHeadlights();
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
            headlightsOn
              ? 'bg-amber-400/25 border-amber-300 text-amber-100'
              : 'bg-slate-800/85 border-slate-700 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <Lightbulb className={`w-3.5 h-3.5 ${headlightsOn ? 'text-amber-300' : 'text-slate-400'}`} />
          <span>Fari [L]: {headlightsOn ? 'Accesi' : 'Spenti'}</span>
        </button>
      </section>
    </aside>
  );
}
