import type { EnvironmentConfig, LightingMode } from './environment';

export const DEFAULT_SOLAR_LAT_DEG = 43.5; // Central Italy fallback for custom tracks / Piazzale
export const DEFAULT_SOLAR_LON_DEG = 11.3;

export type SolarPhase = 'day' | 'golden' | 'twilight' | 'night';

export interface SolarPosition {
  /** Compass azimuth in degrees (0=North/-Z, 90=East/+X, 180=South/+Z, 270=West/-X) */
  azimuthDeg: number;
  /** Elevation above horizon in degrees (-90..+90) */
  elevationDeg: number;
  /** Normalized world vector pointing FROM ground TOWARD the sun */
  dirX: number;
  dirY: number;
  dirZ: number;
}

export interface EffectiveSolarLightState {
  mode: LightingMode;
  phase: SolarPhase;
  phaseLabel: string;
  timeLabel: string;
  solar: SolarPosition;
  /** Direction used for the main DirectionalLight (sun during day/golden, moon at night) */
  keyLightDir: { x: number; y: number; z: number };
  /** Direction of the sun disc on the sky dome */
  sunDiscDir: { x: number; y: number; z: number };
  /** Direction of the moon opposite the sun on the sky dome */
  moonDiscDir: { x: number; y: number; z: number };
  /** 0 = bright day, 1 = full night */
  nightFactor: number;
  /** 0..1 peak at low sun (0°..18°) */
  goldenFactor: number;
  /** 0..1 drives automatic streetlamps (dusk, night, low-vis weather) */
  lampsOnFactor: number;
  /** 0..1 procedural stars opacity in the sky dome */
  starsOpacity: number;
  /** True when natural light is low enough to recommend headlights [L] */
  recommendHeadlights: boolean;
  zenithHex: string;
  horizonHex: string;
  groundHex: string;
  sunGlowHex: string;
  sunTintHex: string;
  hemiSkyHex: string;
  hemiGroundHex: string;
  sunStrength: number;
  moonStrength: number;
  sunIntensityMult: number;
  hemiIntensityMult: number;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const k = clamp01(t);
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, k));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k));
  const bl = Math.round(lerp(a & 255, b & 255, k));
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

export function formatMinutesHHMM(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Pure astronomical solar position calculation (NOAA / Spencer approximation).
 * Accurate to < 0.5° across modern dates. Maps azimuth directly to world XZ:
 * 0° = North (-Z), 90° = East (+X), 180° = South (+Z), 270° = West (-X).
 */
export function computeSolarPosition(
  date: Date,
  latDeg: number,
  lonDeg: number
): SolarPosition {
  const lat = Math.max(-89.5, Math.min(89.5, Number.isFinite(latDeg) ? latDeg : DEFAULT_SOLAR_LAT_DEG));
  const lon = Number.isFinite(lonDeg) ? lonDeg : DEFAULT_SOLAR_LON_DEG;

  const startOfYearUtc = Date.UTC(date.getUTCFullYear(), 0, 1, 0, 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYearUtc) / 86_400_000) + 1;
  const utcHours =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600;

  // Fractional year gamma (radians)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const timeOffsetMin = eqTime + 4 * lon;
  let trueSolarTimeMin = utcHours * 60 + timeOffsetMin;
  trueSolarTimeMin = ((trueSolarTimeMin % 1440) + 1440) % 1440;

  const hourAngleDeg = trueSolarTimeMin / 4 - 180;
  const haRad = hourAngleDeg * DEG2RAD;
  const latRad = lat * DEG2RAD;

  const sinElev =
    Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(haRad);
  const clampedSinElev = Math.max(-1, Math.min(1, sinElev));
  const elevRad = Math.asin(clampedSinElev);
  const cosElev = Math.max(1e-6, Math.cos(elevRad));

  // Azimuth measured clockwise from North (0=N, 90=E, 180=S, 270=W)
  const cosAz =
    (Math.sin(decl) - Math.sin(latRad) * clampedSinElev) /
    (Math.cos(latRad) * cosElev);
  let azDeg = Math.acos(Math.max(-1, Math.min(1, cosAz))) * RAD2DEG;
  if (Math.sin(haRad) > 0) {
    azDeg = 360 - azDeg;
  }
  azDeg = ((azDeg % 360) + 360) % 360;

  const azRad = azDeg * DEG2RAD;
  const dirX = Math.cos(elevRad) * Math.sin(azRad);
  const dirY = Math.sin(elevRad);
  const dirZ = -Math.cos(elevRad) * Math.cos(azRad);

  return {
    azimuthDeg: azDeg,
    elevationDeg: elevRad * RAD2DEG,
    dirX,
    dirY,
    dirZ,
  };
}

/**
 * Builds a Date object for a given local-solar minutes-of-day (0..1439) on the reference date,
 * adjusted smoothly by longitude so 06:00 is dawn, 12:00 is solar noon, 18:00 is dusk/sunset
 * anywhere on Earth.
 */
export function buildDateForLocalMinutes(
  minutesSinceMidnight: number,
  referenceDate: Date,
  lonDeg: number
): Date {
  const clampedMin = ((minutesSinceMidnight % 1440) + 1440) % 1440;
  // Approximate standard timezone offset from longitude (rounded to nearest 1h, e.g. Italy +1h)
  const tzOffsetHours = Math.round((Number.isFinite(lonDeg) ? lonDeg : DEFAULT_SOLAR_LON_DEG) / 15);
  const utcMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
    0,
    0,
    0
  );
  const offsetMs = (clampedMin - tzOffsetHours * 60) * 60_000;
  return new Date(utcMs + offsetMs);
}

/**
 * Computes approximate local sunrise & sunset minutes-of-day (when sun crosses 0° elevation)
 * for any date and latitude/longitude, so Alba/Tramonto presets stay astronomically accurate
 * in every season (e.g. ~07:45 / ~16:35 in Italy on Dec 22 vs ~05:35 / ~20:55 on Jun 21).
 */
export function computeSunriseSunsetMinutes(
  referenceDate: Date = new Date(),
  latDeg: number = DEFAULT_SOLAR_LAT_DEG,
  lonDeg: number = DEFAULT_SOLAR_LON_DEG
): { sunriseMin: number; sunsetMin: number; noonMin: number } {
  let prevElev = computeSolarPosition(
    buildDateForLocalMinutes(0, referenceDate, lonDeg),
    latDeg,
    lonDeg
  ).elevationDeg;
  let sunriseMin = 390;
  let sunsetMin = 1080;
  let maxElev = -999;
  let noonMin = 720;

  for (let m = 5; m <= 1435; m += 5) {
    const elev = computeSolarPosition(
      buildDateForLocalMinutes(m, referenceDate, lonDeg),
      latDeg,
      lonDeg
    ).elevationDeg;
    if (elev > maxElev) {
      maxElev = elev;
      noonMin = m;
    }
    if (prevElev < 0 && elev >= 0) {
      sunriseMin = m;
    } else if (prevElev >= 0 && elev < 0) {
      sunsetMin = m;
    }
    prevElev = elev;
  }

  return { sunriseMin, sunsetMin, noonMin };
}

/**
 * Resolves full sky, fog, sun/moon direction, star visibility, streetlamp factor, and headlight
 * recommendation for the active EnvironmentConfig, combining cleanly with all 5 weather modes.
 */
export function resolveEffectiveSolarLightState(
  env: Pick<EnvironmentConfig, 'weather' | 'lightingMode' | 'manualTimeMinutes'>,
  nowDate: Date = new Date(),
  latDeg: number = DEFAULT_SOLAR_LAT_DEG,
  lonDeg: number = DEFAULT_SOLAR_LON_DEG
): EffectiveSolarLightState {
  const mode: LightingMode = env.lightingMode ?? 'standard';

  // Classic fixed bright daylight (exact original sun vector (48, 76, 42) normalized)
  if (mode === 'standard') {
    const len = Math.hypot(48, 76, 42);
    const stdDir = { x: 48 / len, y: 76 / len, z: 42 / len };
    const isLowVisWeather =
      env.weather === 'fog' || env.weather === 'light_rain' || env.weather === 'storm';
    return {
      mode: 'standard',
      phase: 'day',
      phaseLabel: 'Giorno Fisso',
      timeLabel: 'Standard',
      solar: {
        azimuthDeg: 131,
        elevationDeg: 50,
        dirX: stdDir.x,
        dirY: stdDir.y,
        dirZ: stdDir.z,
      },
      keyLightDir: stdDir,
      sunDiscDir: stdDir,
      moonDiscDir: { x: -stdDir.x, y: -stdDir.y, z: -stdDir.z },
      nightFactor: 0,
      goldenFactor: 0,
      lampsOnFactor: isLowVisWeather ? 1 : env.weather === 'snow' ? 0.45 : 0,
      starsOpacity: 0,
      recommendHeadlights: env.weather === 'storm' || env.weather === 'fog',
      zenithHex: '#1f6fd1',
      horizonHex: '#c4e3ff',
      groundHex: '#475569',
      sunGlowHex: '#fffdf5',
      sunTintHex: '#fff8eb',
      hemiSkyHex: '#dbeafe',
      hemiGroundHex: '#475569',
      sunStrength: 0.72,
      moonStrength: 0,
      sunIntensityMult: 1.0,
      hemiIntensityMult: 1.0,
    };
  }

  const effectiveDate =
    mode === 'live'
      ? nowDate
      : buildDateForLocalMinutes(env.manualTimeMinutes ?? 720, nowDate, lonDeg);

  const tzOffsetHours = Math.round((Number.isFinite(lonDeg) ? lonDeg : DEFAULT_SOLAR_LON_DEG) / 15);
  const timeLabel =
    mode === 'live'
      ? `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`
      : formatMinutesHHMM(env.manualTimeMinutes ?? 720);
  void tzOffsetHours;

  const solar = computeSolarPosition(effectiveDate, latDeg, lonDeg);
  const elev = solar.elevationDeg;

  const phase: SolarPhase =
    elev > 20 ? 'day' : elev >= 0 ? 'golden' : elev >= -10 ? 'twilight' : 'night';
  const phaseLabel =
    phase === 'day'
      ? 'Giorno'
      : phase === 'golden'
        ? solar.azimuthDeg < 180
          ? 'Alba'
          : 'Tramonto'
        : phase === 'twilight'
          ? 'Crepuscolo'
          : 'Notte';

  // Smooth blending factors
  const goldenUp = 1 - smoothstep(10, 26, elev);
  const goldenDown = smoothstep(-10, 2, elev);
  const goldenFactor = clamp01(goldenUp * goldenDown);
  const nightFactor = 1 - smoothstep(-11, 2, elev);
  const twilightFactor = 1 - smoothstep(-8, 6, elev);
  const starsOpacity =
    env.weather === 'storm'
      ? 0
      : env.weather === 'light_rain' || env.weather === 'fog' || env.weather === 'snow'
        ? (1 - smoothstep(-12, -2, elev)) * 0.25
        : 1 - smoothstep(-12, -1.5, elev);

  const isLowVisWeather =
    env.weather === 'fog' || env.weather === 'light_rain' || env.weather === 'storm';
  const lampsOnFactor = Math.max(
    1 - smoothstep(-4, 7, elev),
    isLowVisWeather ? 1 : env.weather === 'snow' ? 0.45 : 0
  );
  const recommendHeadlights = elev < 3.5 || env.weather === 'storm' || env.weather === 'fog';

  // Base clear-sky colors across Day -> Golden -> Twilight -> Night
  let zenithHex = '#1f6fd1';
  let horizonHex = '#c4e3ff';
  let groundHex = '#475569';
  let sunGlowHex = '#fffdf5';
  let sunTintHex = '#fff8eb';
  let hemiSkyHex = '#dbeafe';
  let hemiGroundHex = '#475569';

  if (goldenFactor > 0.001) {
    zenithHex = lerpHex(zenithHex, '#3a5380', goldenFactor * 0.85);
    horizonHex = lerpHex(horizonHex, '#f4a261', goldenFactor * 0.92);
    groundHex = lerpHex(groundHex, '#5c463e', goldenFactor * 0.65);
    sunGlowHex = lerpHex(sunGlowHex, '#ffbe6b', goldenFactor);
    sunTintHex = lerpHex(sunTintHex, '#ffb36b', goldenFactor * 0.9);
    hemiSkyHex = lerpHex(hemiSkyHex, '#ffd8b0', goldenFactor * 0.7);
    hemiGroundHex = lerpHex(hemiGroundHex, '#4f4038', goldenFactor * 0.55);
  }

  if (twilightFactor > 0.001) {
    zenithHex = lerpHex(zenithHex, '#0c1833', twilightFactor);
    horizonHex = lerpHex(horizonHex, '#283254', twilightFactor);
    groundHex = lerpHex(groundHex, '#182033', twilightFactor);
    sunGlowHex = lerpHex(sunGlowHex, '#e27d5f', Math.min(1, twilightFactor * 0.75) * (1 - nightFactor));
    sunTintHex = lerpHex(sunTintHex, '#7da1d4', nightFactor);
    hemiSkyHex = lerpHex(hemiSkyHex, '#3b5280', twilightFactor);
    hemiGroundHex = lerpHex(hemiGroundHex, '#18202c', twilightFactor);
  }

  if (nightFactor > 0.001) {
    zenithHex = lerpHex(zenithHex, '#050b1a', nightFactor);
    horizonHex = lerpHex(horizonHex, '#10203d', nightFactor);
    groundHex = lerpHex(groundHex, '#0b1220', nightFactor);
    sunTintHex = lerpHex(sunTintHex, '#8eb2e0', nightFactor);
    hemiSkyHex = lerpHex(hemiSkyHex, '#2b3e66', nightFactor);
    hemiGroundHex = lerpHex(hemiGroundHex, '#111827', nightFactor);
  }

  // Blend weather overcast/mood without erasing night/golden hour identity
  if (env.weather === 'light_rain') {
    zenithHex = lerpHex(zenithHex, nightFactor > 0.5 ? '#101926' : '#4c5f76', 0.62);
    horizonHex = lerpHex(horizonHex, nightFactor > 0.5 ? '#1c2a3d' : '#9eb0c4', 0.62);
    sunTintHex = lerpHex(sunTintHex, '#9db1c7', 0.55);
  } else if (env.weather === 'storm') {
    zenithHex = lerpHex(zenithHex, nightFactor > 0.5 ? '#080c14' : '#263244', 0.78);
    horizonHex = lerpHex(horizonHex, nightFactor > 0.5 ? '#131b26' : '#526275', 0.78);
    sunTintHex = lerpHex(sunTintHex, '#6c7e96', 0.7);
  } else if (env.weather === 'snow') {
    zenithHex = lerpHex(zenithHex, nightFactor > 0.5 ? '#131f33' : '#7a8fa6', 0.55);
    horizonHex = lerpHex(horizonHex, nightFactor > 0.5 ? '#26354d' : '#dce5ee', 0.55);
  } else if (env.weather === 'fog') {
    zenithHex = lerpHex(zenithHex, nightFactor > 0.5 ? '#151f2e' : '#8494a8', 0.70);
    horizonHex = lerpHex(horizonHex, nightFactor > 0.5 ? '#233042' : '#d2dbe4', 0.70);
  }

  // Key directional light vector (clamped above horizon pitch so shadows stay crisp and never flip)
  const moonDiscDir = {
    x: -solar.dirX,
    y: -solar.dirY,
    z: -solar.dirZ,
  };
  let keyLightDir = { x: solar.dirX, y: solar.dirY, z: solar.dirZ };
  if (elev < 6) {
    if (nightFactor > 0.55) {
      // Switch smoothly to elevated moon shadow angle at night
      const mY = Math.max(0.36, moonDiscDir.y);
      const mLen = Math.hypot(moonDiscDir.x, mY, moonDiscDir.z);
      keyLightDir = {
        x: moonDiscDir.x / mLen,
        y: mY / mLen,
        z: moonDiscDir.z / mLen,
      };
    } else {
      // Low golden sunset / dawn: keep minimum 6° vertical pitch for dramatic ultra-long shadows
      const kY = Math.max(0.11, solar.dirY);
      const kLen = Math.hypot(solar.dirX, kY, solar.dirZ);
      keyLightDir = {
        x: solar.dirX / kLen,
        y: kY / kLen,
        z: solar.dirZ / kLen,
      };
    }
  }

  const sunClearMult = env.weather === 'sunny' ? 1.0 : env.weather === 'storm' ? 0.25 : 0.48;
  const sunStrength = clamp01(smoothstep(-4, 12, elev)) * (0.72 + goldenFactor * 0.45) * sunClearMult;
  const moonStrength =
    clamp01(smoothstep(-10, -2, -elev)) *
    (env.weather === 'storm' ? 0.1 : env.weather === 'sunny' ? 0.55 : 0.22);

  // Light intensity multipliers relative to WEATHER_CATALOG base values
  const sunIntensityMult =
    elev > 15
      ? 1.0
      : elev >= 0
        ? lerp(0.58, 1.0, elev / 15)
        : elev >= -10
          ? lerp(0.24, 0.58, (elev + 10) / 10)
          : 0.22; // Soft readable moonlit key light

  const hemiIntensityMult =
    elev > 15
      ? 1.0
      : elev >= 0
        ? lerp(0.68, 1.0, elev / 15)
        : elev >= -10
          ? lerp(0.32, 0.68, (elev + 10) / 10)
          : 0.30; // Keeps dark blue night world softly legible

  return {
    mode,
    phase,
    phaseLabel,
    timeLabel,
    solar,
    keyLightDir,
    sunDiscDir: { x: solar.dirX, y: solar.dirY, z: solar.dirZ },
    moonDiscDir,
    nightFactor,
    goldenFactor,
    lampsOnFactor,
    starsOpacity,
    recommendHeadlights,
    zenithHex,
    horizonHex,
    groundHex,
    sunGlowHex,
    sunTintHex,
    hemiSkyHex,
    hemiGroundHex,
    sunStrength,
    moonStrength,
    sunIntensityMult,
    hemiIntensityMult,
  };
}
