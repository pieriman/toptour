import { SURFACE_CATALOG, type SurfaceSpec, type TerrainSample } from './surfaces';
import type { TireCompound } from './vehicleConfig';

export type WeatherCondition = 'sunny' | 'light_rain' | 'storm' | 'snow' | 'fog';
export type LightingMode = 'standard' | 'live' | 'manual';
export type WiperMode = 'off' | 'low' | 'high';
export type TireThermalState = 'cold' | 'optimal' | 'warm' | 'overheated';

export interface EnvironmentConfig {
  /** Ambient air & track base temperature in Celsius (-15 .. +45) */
  temperatureC: number;
  /** Active atmospheric condition */
  weather: WeatherCondition;
  /** Crosswind / wind speed in km/h (0 .. 80) */
  windSpeedKmh: number;
  /** Meteorological direction wind blows FROM in degrees (0=N/-Z, 90=E/+X, 180=S/+Z, 270=W/-X) */
  windDirectionDeg: number;
  /** Solar lighting mode: classic fixed bright day, real-world live clock/GPS, or manual slider */
  lightingMode: LightingMode;
  /** Minutes since local midnight (0..1439) used when lightingMode === 'manual' */
  manualTimeMinutes: number;
}

export const DEFAULT_ENVIRONMENT_CONFIG: EnvironmentConfig = {
  temperatureC: 20,
  weather: 'sunny',
  windSpeedKmh: 0,
  windDirectionDeg: 90,
  lightingMode: 'standard',
  manualTimeMinutes: 12 * 60,
};

export interface WeatherSpec {
  id: WeatherCondition;
  label: string;
  targetWetness: number;
  wetRatePerSec: number;
  dryRatePerSec: number;
  precipitationDensity: number; // 0..1
  fogNear: number;
  fogFar: number;
  skyHex: string;
  sunIntensity: number;
  hemiIntensity: number;
}

export const WEATHER_CATALOG: Record<WeatherCondition, WeatherSpec> = {
  sunny: {
    id: 'sunny',
    label: 'Soleggiato',
    targetWetness: 0.0,
    wetRatePerSec: 0.05,
    dryRatePerSec: 0.045,
    precipitationDensity: 0,
    fogNear: 95,
    fogFar: 380,
    skyHex: '#cbd9e8',
    sunIntensity: 2.2,
    hemiIntensity: 0.85,
  },
  light_rain: {
    id: 'light_rain',
    label: 'Pioggia Leggera',
    targetWetness: 0.58,
    wetRatePerSec: 0.065,
    dryRatePerSec: 0.03,
    precipitationDensity: 0.45,
    fogNear: 60,
    fogFar: 245,
    skyHex: '#8fa2b7',
    sunIntensity: 1.05,
    hemiIntensity: 0.78,
  },
  storm: {
    id: 'storm',
    label: 'Temporale',
    targetWetness: 1.0,
    wetRatePerSec: 0.14,
    dryRatePerSec: 0.02,
    precipitationDensity: 1.0,
    fogNear: 36,
    fogFar: 165,
    skyHex: '#334155',
    sunIntensity: 0.48,
    hemiIntensity: 0.46,
  },
  snow: {
    id: 'snow',
    label: 'Neve',
    targetWetness: 0.85,
    wetRatePerSec: 0.075,
    dryRatePerSec: 0.02,
    precipitationDensity: 0.75,
    fogNear: 42,
    fogFar: 185,
    skyHex: '#cbd5e1',
    sunIntensity: 0.95,
    hemiIntensity: 0.92,
  },
  fog: {
    id: 'fog',
    label: 'Nebbia',
    targetWetness: 0.16,
    wetRatePerSec: 0.02,
    dryRatePerSec: 0.03,
    precipitationDensity: 0,
    fogNear: 12,
    fogFar: 78,
    skyHex: '#b8c4d0',
    sunIntensity: 0.72,
    hemiIntensity: 0.76,
  },
};

export interface TireThermalWindow {
  optimalMinC: number;
  optimalMaxC: number;
  warmMaxC: number;
  rangeLabel: string;
}

export const TIRE_THERMAL_WINDOWS: Record<TireCompound, TireThermalWindow> = {
  slick: {
    optimalMinC: 65,
    optimalMaxC: 100,
    warmMaxC: 112,
    rangeLabel: 'Slick: 65-100°C',
  },
  street: {
    optimalMinC: 20,
    optimalMaxC: 75,
    warmMaxC: 90,
    rangeLabel: 'Stradali: 20-75°C',
  },
  offroad: {
    optimalMinC: 10,
    optimalMaxC: 65,
    warmMaxC: 80,
    rangeLabel: 'Tassellate: 10-65°C',
  },
  winter: {
    optimalMinC: -15,
    optimalMaxC: 20,
    warmMaxC: 30,
    rangeLabel: 'Invernali: -15-20°C',
  },
};

/**
 * Standard ISA air density adjusted by ambient temperature (-15..+45 C).
 * Cold air is denser (~1.37 kg/m3 at -15C); hot air is thinner (~1.11 kg/m3 at +45C).
 */
export function computeAirDensity(temperatureC: number): number {
  const clampedC = Math.max(-25, Math.min(55, temperatureC));
  return 1.225 * (288.15 / (273.15 + clampedC));
}

/**
 * Combustion engine air-density intake power factor (Petrol/Diesel).
 * Electric powertrains return 1.0 (unaffected by intake oxygen density).
 */
export function computeCombustionAirPowerFactor(
  temperatureC: number,
  isElectric: boolean
): number {
  if (isElectric) return 1.0;
  const densityRatio = computeAirDensity(temperatureC) / 1.225;
  return 1.0 + (densityRatio - 1.0) * 0.55;
}

/**
 * Classifies tire temperature against the active compound's ideal operating window.
 */
export function getTireThermalState(
  compound: TireCompound,
  tempC: number
): TireThermalState {
  const win = TIRE_THERMAL_WINDOWS[compound];
  if (tempC < win.optimalMinC) return 'cold';
  if (tempC <= win.optimalMaxC) return 'optimal';
  if (tempC <= win.warmMaxC) return 'warm';
  return 'overheated';
}

export function getTireThermalHex(state: TireThermalState): string {
  switch (state) {
    case 'cold':
      return '#38bdf8';
    case 'optimal':
      return '#10b981';
    case 'warm':
      return '#f59e0b';
    case 'overheated':
      return '#ef4444';
  }
}

/**
 * Computes compound-specific grip multiplier and slip-peak softening from tire temperature.
 * - Slicks below 10C have severely reduced grip; 65-100C = 1.0; >100C degrades progressively.
 * - Winter tires peak below 7C (and stay optimal up to 20C), losing grip & precision above 25C.
 */
export function computeTireThermalModifiers(
  compound: TireCompound,
  tempC: number
): { gripMult: number; slipPeakMult: number } {
  if (compound === 'slick') {
    if (tempC <= 10) {
      const coldDrop = Math.max(0.55, 0.72 - ((10 - tempC) / 25) * 0.17);
      return { gripMult: coldDrop, slipPeakMult: 0.84 };
    }
    if (tempC < 65) {
      const t = (tempC - 10) / (65 - 10);
      const knee = Math.pow(t, 0.45);
      return {
        gripMult: 0.72 + knee * 0.28,
        slipPeakMult: 0.86 + knee * 0.14,
      };
    }
    if (tempC <= 100) {
      return { gripMult: 1.0, slipPeakMult: 1.0 };
    }
    const over = Math.min(1, (tempC - 100) / 28);
    return {
      gripMult: 1.0 - over * 0.28,
      slipPeakMult: 1.0 + over * 0.22,
    };
  }

  if (compound === 'winter') {
    if (tempC <= 7) {
      return { gripMult: 1.03, slipPeakMult: 1.0 };
    }
    if (tempC <= 20) {
      const t = (tempC - 7) / (20 - 7);
      return { gripMult: 1.03 - t * 0.05, slipPeakMult: 1.0 + t * 0.06 };
    }
    if (tempC <= 25) {
      const t = (tempC - 20) / 5;
      return { gripMult: 0.98 - t * 0.06, slipPeakMult: 1.06 + t * 0.10 };
    }
    const hot = Math.min(1, (tempC - 25) / 35);
    return {
      gripMult: 0.92 - hot * 0.22,
      slipPeakMult: 1.16 + hot * 0.24,
    };
  }

  const win = TIRE_THERMAL_WINDOWS[compound];
  if (tempC < win.optimalMinC) {
    const t = Math.min(1, (win.optimalMinC - tempC) / 30);
    return {
      gripMult: 1.0 - t * 0.18,
      slipPeakMult: 0.94,
    };
  }
  if (tempC <= win.optimalMaxC) {
    return { gripMult: 1.0, slipPeakMult: 1.0 };
  }
  const over = Math.min(1, (tempC - win.optimalMaxC) / 35);
  return {
    gripMult: 1.0 - over * 0.22,
    slipPeakMult: 1.0 + over * 0.18,
  };
}

/**
 * Advances a single tire's carcass/tread temperature (C) due to friction work,
 * braking heat, rolling hysteresis, and speed + moisture cooling toward ambient.
 */
export function stepTireTemperature(
  currentTempC: number,
  ambientTempC: number,
  slipPowerWatts: number,
  brakePowerWatts: number,
  groundSpeedMs: number,
  rollingDragWatts: number,
  isWetOrSnowGround: boolean,
  weather: WeatherCondition,
  dt: number,
  carcassFlexWatts: number = 0
): number {
  const heatRateCPerWatt = 0.000148;
  const totalFrictionWatts =
    slipPowerWatts * 0.50 +
    brakePowerWatts * 0.26 +
    rollingDragWatts * 0.25 +
    carcassFlexWatts;
  const highTempHeatScale =
    currentTempC > 82 ? Math.max(0.52, 1.0 - (currentTempC - 82) / 55) : 1.0;
  const heating = totalFrictionWatts * heatRateCPerWatt * highTempHeatScale;

  const isPrecip = weather === 'light_rain' || weather === 'storm' || weather === 'snow';
  const baseCoolingCoeff = 0.013;
  const airCoolingCoeff = 0.0014 * Math.min(45, groundSpeedMs);
  const wetCoolingCoeff = isWetOrSnowGround || isPrecip ? 0.022 : 0;
  const highTempDamping =
    currentTempC > 82 ? 0.016 * Math.min(1, (currentTempC - 82) / 22) : 0;
  const totalCooling =
    (baseCoolingCoeff + airCoolingCoeff + wetCoolingCoeff + highTempDamping) *
    (currentTempC - ambientTempC);

  const next = currentTempC + (heating - totalCooling) * dt;
  return Math.max(-25, Math.min(138, next));
}

/**
 * Advances a tire's thin tread-surface flash temperature (C).
 * Responds within tenths of a second to hard wheelspin, lockup, or sustained drifting
 * on dry asphalt (enabling realistic white tire smoke even while core carcass is 50-60C),
 * and cools quickly back toward the carcass core temperature when rolling straight or on wet/snow.
 */
export function stepTireSurfaceTempC(
  currentSurfaceTempC: number,
  carcassTempC: number,
  slipPowerWatts: number,
  isDryAsphalt: boolean,
  isWetOrSnowGround: boolean,
  groundSpeedMs: number,
  dt: number
): number {
  const dryScrubWatts = isDryAsphalt && !isWetOrSnowGround ? slipPowerWatts : 0;
  // Flash heating kicks in clearly above ~3.5 kW of slip friction power
  const scrubExcessW = Math.max(0, dryScrubWatts - 3500);
  const flashHeatRate = scrubExcessW * 0.0052;
  const coolCoeff = isWetOrSnowGround
    ? 4.5
    : 0.72 + Math.min(1.1, groundSpeedMs * 0.025);
  const cooling = (currentSurfaceTempC - carcassTempC) * coolCoeff;
  const next = currentSurfaceTempC + (flashHeatRate - cooling) * dt;
  return Math.max(carcassTempC - 6, Math.min(185, next));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function blendSurfaceSpecs(a: SurfaceSpec, b: SurfaceSpec, t: number): SurfaceSpec {
  const k = Math.max(0, Math.min(1, t));
  if (k <= 0.01) return a;
  if (k >= 0.99) return b;
  return {
    ...a,
    peakGripMu: lerp(a.peakGripMu, b.peakGripMu, k),
    lateralGripRatio: lerp(a.lateralGripRatio, b.lateralGripRatio, k),
    slipPeakFactor: lerp(a.slipPeakFactor, b.slipPeakFactor, k),
    rollingResistanceCoeff: lerp(a.rollingResistanceCoeff, b.rollingResistanceCoeff, k),
    aquaplaningStartKmh: lerp(a.aquaplaningStartKmh, b.aquaplaningStartKmh, k),
    aquaplaningSeverity: lerp(a.aquaplaningSeverity, b.aquaplaningSeverity, k),
    roughnessAmplitude: lerp(a.roughnessAmplitude, b.roughnessAmplitude, k),
    roughnessFrequency: lerp(a.roughnessFrequency, b.roughnessFrequency, k),
    label: k > 0.5 ? b.label : a.label,
    levelLabel: k > 0.5 ? b.levelLabel : a.levelLabel,
    shortLabel: k > 0.5 ? b.shortLabel : a.shortLabel,
  };
}

/**
 * Resolves live environmental evolution on any surface:
 * 1. Below 0 C on wet surfaces or during rain -> Black Ice ("Ghiaccio Nero").
 * 2. Rain progressively wets dry asphalt & muddies dry dirt / grass.
 * 3. Snow progressively covers lanes with compact snow physics.
 */
export function resolveEffectiveSurfaceSpec(
  baseSpec: SurfaceSpec,
  env: EnvironmentConfig,
  surfaceWetness: number
): { surface: SurfaceSpec; isBlackIce: boolean } {
  const isFreezing = env.temperatureC < 0;
  const isRaining = env.weather === 'light_rain' || env.weather === 'storm';
  const isSnowing = env.weather === 'snow';
  const blackIceSpec = SURFACE_CATALOG.snow_ice.levels[3];

  // 1. Black Ice: freezing (< 0C) + wet surface or active rain
  const isNaturallyWet =
    baseSpec.type === 'wet_asphalt' ||
    (baseSpec.type === 'grass' && baseSpec.level >= 2) ||
    (baseSpec.type === 'dirt_mud' && baseSpec.level === 3);

  const isRainWetted =
    (isRaining || surfaceWetness > 0.2) &&
    (baseSpec.type === 'dry_asphalt' || baseSpec.type === 'grass' || baseSpec.type === 'gravel');

  if (isFreezing && (isNaturallyWet || isRainWetted)) {
    const iceSeverity = isNaturallyWet ? 1.0 : Math.min(1.0, Math.max(isRaining ? 0.72 : 0, surfaceWetness * 1.15));
    const iced = blendSurfaceSpecs(baseSpec, blackIceSpec, iceSeverity);
    return {
      surface: {
        ...iced,
        label: iceSeverity > 0.45 ? 'Ghiaccio Nero' : baseSpec.label,
        levelLabel: iceSeverity > 0.45 ? 'Gelo (< 0°C)' : baseSpec.levelLabel,
        shortLabel: iceSeverity > 0.45 ? 'Ghiaccio Nero' : baseSpec.shortLabel,
      },
      isBlackIce: iceSeverity > 0.35,
    };
  }

  // 2. Snowfall accumulation across surfaces
  if (isSnowing && surfaceWetness > 0.08) {
    if (baseSpec.type === 'snow_ice') {
      return { surface: baseSpec, isBlackIce: baseSpec.level === 3 };
    }
    const snowTarget = SURFACE_CATALOG.snow_ice.levels[1];
    const snowBlend = Math.min(0.92, surfaceWetness * 0.95);
    return {
      surface: blendSurfaceSpecs(baseSpec, snowTarget, snowBlend),
      isBlackIce: false,
    };
  }

  // 3. Rain / dynamic wetness on dry asphalt, dirt, and grass
  if (surfaceWetness > 0.05) {
    if (baseSpec.type === 'dry_asphalt') {
      const wetTarget =
        surfaceWetness > 0.72
          ? SURFACE_CATALOG.wet_asphalt.levels[3]
          : SURFACE_CATALOG.wet_asphalt.levels[2];
      const blended = blendSurfaceSpecs(baseSpec, wetTarget, Math.min(1, surfaceWetness * 1.1));
      const isRoadDefect =
        baseSpec.label === 'Tombino Ghisa' ||
        baseSpec.label === 'Toppa Asfalto' ||
        baseSpec.label === 'Asfalto Dissestato';
      if (isRoadDefect) {
        return {
          surface: {
            ...blended,
            label: baseSpec.label,
            levelLabel: baseSpec.levelLabel,
            shortLabel: baseSpec.shortLabel,
            // Never let rain "heal" slippery cast-iron manholes, tar patches, or rough asphalt
            peakGripMu: Math.min(blended.peakGripMu, baseSpec.peakGripMu),
            lateralGripRatio: Math.min(blended.lateralGripRatio, baseSpec.lateralGripRatio),
            roughnessAmplitude: Math.max(blended.roughnessAmplitude, baseSpec.roughnessAmplitude),
          },
          isBlackIce: false,
        };
      }
      return {
        surface: blended,
        isBlackIce: false,
      };
    }
    if (baseSpec.type === 'dirt_mud' && baseSpec.level < 3) {
      const mudTarget =
        surfaceWetness > 0.68
          ? SURFACE_CATALOG.dirt_mud.levels[3]
          : SURFACE_CATALOG.dirt_mud.levels[2];
      return {
        surface: blendSurfaceSpecs(baseSpec, mudTarget, surfaceWetness),
        isBlackIce: false,
      };
    }
    if (baseSpec.type === 'gravel') {
      const wetFactor = Math.min(1, surfaceWetness);
      return {
        surface: {
          ...baseSpec,
          peakGripMu: Math.max(0.38, baseSpec.peakGripMu * (1 - wetFactor * 0.14)),
          lateralGripRatio: Math.max(0.68, baseSpec.lateralGripRatio * (1 - wetFactor * 0.08)),
          rollingResistanceCoeff: baseSpec.rollingResistanceCoeff * (1 + wetFactor * 0.22),
          slipPeakFactor: baseSpec.slipPeakFactor + wetFactor * 0.12,
        },
        isBlackIce: false,
      };
    }
    if (baseSpec.type === 'grass' && baseSpec.level < 3) {
      const wetGrassTarget =
        surfaceWetness > 0.7
          ? SURFACE_CATALOG.grass.levels[3]
          : SURFACE_CATALOG.grass.levels[2];
      return {
        surface: blendSurfaceSpecs(baseSpec, wetGrassTarget, surfaceWetness),
        isBlackIce: false,
      };
    }
  }

  return {
    surface: baseSpec,
    isBlackIce: baseSpec.type === 'snow_ice' && baseSpec.level === 3,
  };
}

export function resolveEffectiveTerrainSample(
  sample: TerrainSample,
  env: EnvironmentConfig,
  surfaceWetness: number
): TerrainSample & { isBlackIce: boolean } {
  const { surface, isBlackIce } = resolveEffectiveSurfaceSpec(
    sample.surface,
    env,
    surfaceWetness
  );
  return {
    ...sample,
    surface,
    isBlackIce,
  };
}

/**
 * Returns world XZ wind velocity vector (m/s) toward which the air mass moves.
 * windDirectionDeg: 0 = blowing from North (-Z -> +Z), 90 = from East (+X -> -X),
 * 180 = from South (+Z -> -Z), 270 = from West (-X -> +X).
 */
export function getWindVelocityWorldXZ(
  windSpeedKmh: number,
  windDirectionDeg: number
): { vx: number; vz: number } {
  if (windSpeedKmh <= 0.1) return { vx: 0, vz: 0 };
  const speedMs = windSpeedKmh / 3.6;
  const rad = (windDirectionDeg * Math.PI) / 180;
  // Wind blowing FROM direction (sin(rad), -cos(rad)) moves TOWARD (-sin(rad), cos(rad))
  return {
    vx: -Math.sin(rad) * speedMs,
    vz: Math.cos(rad) * speedMs,
  };
}
