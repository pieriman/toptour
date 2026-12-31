import type { WeatherCondition } from '../physics/environment';
import type { SurfaceLevel, SurfaceType } from '../physics/surfaces';
import type { EngineType } from '../physics/vehicleConfig';
import type { RoadDefectEvent, VehicleTelemetry, WheelId } from '../physics/vehiclePhysics';

export interface AudioMixerSettings {
  master: number; // 0..1
  engine: number; // 0..1
  tires: number; // 0..1 (tires, suspension thumps, curbs, barrier scrapes)
  ambient: number; // 0..1 (aero wind, crosswind gusts, cabin rain & wipers)
}

export const AUDIO_MIXER_STORAGE_KEY = 'vdl_audio_mixer_v1';

export const DEFAULT_AUDIO_MIXER_SETTINGS: AudioMixerSettings = {
  master: 0.85,
  engine: 0.90,
  tires: 0.92,
  ambient: 0.80,
};

export interface VehicleAudioContext {
  dt: number;
  dragAreaCdA: number;
  isCockpit: boolean;
  wiperMode: 'off' | 'low' | 'high';
  roadRoughnessPct: number; // 0..100
  curbIntensity: number; // 0..1 (from road curb apron / shoulder detection)
  roadDefectEvents?: readonly RoadDefectEvent[];
}

export const DEFAULT_VEHICLE_AUDIO_CONTEXT: VehicleAudioContext = {
  dt: 1 / 60,
  dragAreaCdA: 0.72,
  isCockpit: false,
  wiperMode: 'off',
  roadRoughnessPct: 0,
  curbIntensity: 0,
};

const WHEEL_IDS: WheelId[] = ['FL', 'FR', 'RL', 'RR'];

export function clampMixerLevel(value: unknown, fallback = 0.85): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function normalizeAudioMixerSettings(raw: unknown): AudioMixerSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<AudioMixerSettings>;
  return {
    master: clampMixerLevel(src.master, DEFAULT_AUDIO_MIXER_SETTINGS.master),
    engine: clampMixerLevel(src.engine, DEFAULT_AUDIO_MIXER_SETTINGS.engine),
    tires: clampMixerLevel(src.tires, DEFAULT_AUDIO_MIXER_SETTINGS.tires),
    ambient: clampMixerLevel(src.ambient, DEFAULT_AUDIO_MIXER_SETTINGS.ambient),
  };
}

export function loadAudioMixerSettings(): AudioMixerSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_AUDIO_MIXER_SETTINGS };
    }
    const raw = window.localStorage.getItem(AUDIO_MIXER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_MIXER_SETTINGS };
    return normalizeAudioMixerSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AUDIO_MIXER_SETTINGS };
  }
}

export function saveAudioMixerSettings(settings: AudioMixerSettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const normalized = normalizeAudioMixerSettings(settings);
    window.localStorage.setItem(AUDIO_MIXER_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

export interface AxleTireAcousticBand {
  gain: number;
  freqA: number; // primary body bandpass Hz
  freqB: number; // secondary harmonic/scrub bandpass Hz
  qA: number;
  qB: number;
  pan: number; // -0.6..+0.6
  wobbleHz: number;
  wobbleDepthHz: number;
}

export interface TireAcousticMix {
  dominantSurface: SurfaceType;
  dominantLevel: SurfaceLevel;
  peakUtil: number;
  peakAqua: number;
  front: AxleTireAcousticBand;
  rear: AxleTireAcousticBand;
  wetSprayGain: number;
  wetSprayFreq: number;
  gravelGain: number;
  gravelFreq: number;
  mudSquelchGain: number;
  mudSquelchFreq: number;
  snowScrapeGain: number;
  snowScrapeFreq: number;
  grassGain: number;
  grassFreq: number;
}

function predictiveCurve(util: number): number {
  const norm = Math.max(0, Math.min(1, (util - 0.65) / 0.48));
  return Math.pow(norm, 1.28);
}

function clampPan(pan: number): number {
  return Math.max(-0.58, Math.min(0.58, pan));
}

/**
 * Computes organic dual-bandpass tire audio separated by axle (Front understeer = darker scrub,
 * Rear oversteer = brighter tense sing), stereo L/R pan, and differentiated layers across all 5 surfaces.
 */
export function computeTireAcousticMix(telemetry: VehicleTelemetry): TireAcousticMix {
  const speedKmh = telemetry.speedKmh;
  const wheelR = telemetry.wheelRadiusM || 0.34;
  const anySpinning = WHEEL_IDS.some(
    (id) => Math.abs(telemetry.wheels[id].omegaRadS * wheelR) > 1.2
  );

  const fl = telemetry.wheels.FL;
  const fr = telemetry.wheels.FR;
  const rl = telemetry.wheels.RL;
  const rr = telemetry.wheels.RR;

  let peakUtil = 0;
  let peakAqua = 0;
  let dominantSurface: SurfaceType = 'dry_asphalt';
  let dominantLevel: SurfaceLevel = 2;

  for (const id of WHEEL_IDS) {
    const w = telemetry.wheels[id];
    const score = w.utilization + w.aquaplaningLoss * 0.9;
    if (score >= peakUtil + peakAqua * 0.9) {
      peakUtil = w.utilization;
      peakAqua = w.aquaplaningLoss;
      dominantSurface = w.surfaceType;
      dominantLevel = w.surfaceLevel;
    }
  }

  const zeroBand: AxleTireAcousticBand = {
    gain: 0,
    freqA: 900,
    freqB: 1600,
    qA: 2.2,
    qB: 3.0,
    pan: 0,
    wobbleHz: 6,
    wobbleDepthHz: 0,
  };

  if (speedKmh < 1.0 && !anySpinning) {
    return {
      dominantSurface,
      dominantLevel,
      peakUtil,
      peakAqua,
      front: { ...zeroBand },
      rear: { ...zeroBand },
      wetSprayGain: 0,
      wetSprayFreq: 1000,
      gravelGain: 0,
      gravelFreq: 480,
      mudSquelchGain: 0,
      mudSquelchFreq: 210,
      snowScrapeGain: 0,
      snowScrapeFreq: 2800,
      grassGain: 0,
      grassFreq: 620,
    };
  }

  const speedFactor = Math.min(1, Math.max(0.24, speedKmh / 48));
  const frontLeftUtil = fl.utilization;
  const frontRightUtil = fr.utilization;
  const rearLeftUtil = rl.utilization;
  const rearRightUtil = rr.utilization;

  const frontPeak = Math.max(frontLeftUtil, frontRightUtil);
  const rearPeak = Math.max(rearLeftUtil, rearRightUtil);

  // Subtle stereo panning when only one side of the car is sliding
  const frontPanRaw =
    (predictiveCurve(frontRightUtil) - predictiveCurve(frontLeftUtil)) * 0.62;
  const rearPanRaw =
    (predictiveCurve(rearRightUtil) - predictiveCurve(rearLeftUtil)) * 0.62;

  const frontIntensity = predictiveCurve(frontPeak);
  const rearIntensity = predictiveCurve(rearPeak);

  // Surface-specific dry rubber vs loose/wet damping
  const isDry = dominantSurface === 'dry_asphalt';
  const dryScale = isDry ? 1.0 : dominantSurface === 'wet_asphalt' ? 0.28 : 0.12;
  const speedAmp = 0.42 + 0.58 * speedFactor;

  // Sidewall acoustic tint: low-profile (30-40%) = tighter/brighter sing; tall sidewall (65-80%) = duller/broader scrub
  const profilePct = typeof telemetry.tireProfilePct === 'number' ? telemetry.tireProfilePct : 45;
  const profileNorm = Math.max(-0.8, Math.min(1.15, (profilePct - 45) / 30));
  const sidewallFreqMult = 1.0 - profileNorm * 0.14; // 30% -> 1.07x, 75% -> 0.86x
  const sidewallQMult = 1.0 - profileNorm * 0.18;    // 30% -> 1.09x, 75% -> 0.82x

  // Front axle (understeer): darker, warmer, broader rubber scrub (lower Q = zero digital whistle)
  const front: AxleTireAcousticBand = {
    gain: frontIntensity * 0.29 * dryScale * speedAmp,
    freqA: (640 + frontIntensity * 290 + speedFactor * 110) * sidewallFreqMult,
    freqB: (1220 + frontIntensity * 430 + speedFactor * 180) * sidewallFreqMult,
    qA: (isDry ? 2.6 : 1.5) * sidewallQMult,
    qB: (isDry ? 3.8 : 1.9) * sidewallQMult,
    pan: clampPan(frontPanRaw),
    wobbleHz: 6.2 + speedFactor * 4.5,
    wobbleDepthHz: isDry ? 58 * frontIntensity : 24 * frontIntensity,
  };

  // Rear axle (oversteer): slightly brighter, tighter, more urgent rubber sing
  const rear: AxleTireAcousticBand = {
    gain: rearIntensity * 0.32 * dryScale * speedAmp,
    freqA: (890 + rearIntensity * 410 + speedFactor * 150) * sidewallFreqMult,
    freqB: (1680 + rearIntensity * 620 + speedFactor * 240) * sidewallFreqMult,
    qA: (isDry ? 3.1 : 1.7) * sidewallQMult,
    qB: (isDry ? 4.4 : 2.1) * sidewallQMult,
    pan: clampPan(rearPanRaw),
    wobbleHz: 7.4 + speedFactor * 5.2,
    wobbleDepthHz: isDry ? 72 * rearIntensity : 28 * rearIntensity,
  };

  // Differentiated layers for all 5 surface types
  const overallIntensity = Math.max(frontIntensity, rearIntensity);

  let wetCount = 0;
  let dirtCount = 0;
  let gravelCount = 0;
  let gravelRoughSum = 0;
  let mudLevel3Count = 0;
  let snowCount = 0;
  let grassCount = 0;
  for (const id of WHEEL_IDS) {
    const w = telemetry.wheels[id];
    if (w.surfaceType === 'wet_asphalt') wetCount++;
    else if (w.surfaceType === 'dirt_mud') {
      dirtCount++;
      if (w.surfaceLevel === 3) mudLevel3Count++;
    } else if (w.surfaceType === 'gravel') {
      gravelCount++;
      gravelRoughSum += w.surfaceLevel;
    } else if (w.surfaceType === 'snow_ice') snowCount++;
    else if (w.surfaceType === 'grass') grassCount++;
  }

  const wetShare = wetCount / 4;
  const dirtShare = dirtCount / 4;
  const gravelShare = gravelCount / 4;
  const avgGravelLevel = gravelCount > 0 ? gravelRoughSum / gravelCount : 1;
  const mudShare = mudLevel3Count / 4;
  const snowShare = snowCount / 4;
  const grassShare = grassCount / 4;

  const wetSprayDemand =
    wetShare * Math.min(1, (speedKmh / 78) * 0.48 + peakAqua * 0.85 + overallIntensity * 0.35) +
    (wetShare === 0 ? peakAqua * 0.65 : 0);
  const wetSprayGain = Math.min(0.32, wetSprayDemand * 0.28);
  const wetSprayFreq = 820 + speedKmh * 13 + peakAqua * 450;

  const rollDemand = Math.min(1, speedKmh / 62);
  const gravelLayerGain =
    gravelShare *
    Math.min(
      0.44,
      (0.11 + (avgGravelLevel - 1) * 0.065) * rollDemand + overallIntensity * 0.26
    );
  const dirtCrunchGain =
    dirtShare *
    Math.min(0.24, 0.055 * rollDemand + overallIntensity * 0.18) *
    (1 - mudShare * 0.45);
  const gravelGain = Math.min(0.46, gravelLayerGain + dirtCrunchGain);
  const gravelFreq =
    gravelShare >= dirtShare
      ? 680 + (avgGravelLevel - 1) * 145 + speedFactor * 280 + overallIntensity * 260
      : 340 + speedFactor * 220 + overallIntensity * 190;

  const mudSquelchGain =
    mudShare * Math.min(0.34, 0.07 * rollDemand + overallIntensity * 0.26);
  const mudSquelchFreq = 165 + speedFactor * 95 + overallIntensity * 75;

  const snowScrapeGain =
    snowShare * Math.min(0.28, 0.05 * rollDemand + overallIntensity * 0.24);
  const snowScrapeFreq = 2250 + speedFactor * 900 + overallIntensity * 950;

  const grassGain =
    grassShare * Math.min(0.24, 0.06 * rollDemand + overallIntensity * 0.16);
  const grassFreq = 440 + speedFactor * 260 + overallIntensity * 190;

  return {
    dominantSurface,
    dominantLevel,
    peakUtil,
    peakAqua,
    front,
    rear,
    wetSprayGain,
    wetSprayFreq,
    gravelGain,
    gravelFreq,
    mudSquelchGain,
    mudSquelchFreq,
    snowScrapeGain,
    snowScrapeFreq,
    grassGain,
    grassFreq,
  };
}

export interface AeroWindMix {
  bodyGain: number; // low-mid air rush around chassis
  bodyFreq: number;
  whistleGain: number; // higher window/A-pillar whisper
  whistleFreq: number;
  gustFactor: number; // 0..1 dynamic gust intensity
}

/**
 * Computes aerodynamic wind rush starting smoothly above ~62 km/h,
 * scaled strongly by real dragAreaCdA (tall van/camper >> low sports car),
 * plus organic gusting when crosswind is active.
 */
export function computeAeroWindMix(
  speedKmh: number,
  dragAreaCdA: number,
  windSpeedKmh: number,
  crosswindForceN: number,
  timeSec: number
): AeroWindMix {
  const safeSpeed = Math.max(0, Number.isFinite(speedKmh) ? speedKmh : 0);
  const safeCdA = Math.max(0.45, Math.min(4.2, Number.isFinite(dragAreaCdA) ? dragAreaCdA : 0.72));
  const safeWind = Math.max(0, Number.isFinite(windSpeedKmh) ? windSpeedKmh : 0);
  const safeCross = Math.abs(Number.isFinite(crosswindForceN) ? crosswindForceN : 0);

  // Smooth aerodynamic rush onset above ~62 km/h
  const speedNorm = safeSpeed > 62 ? Math.min(1, (safeSpeed - 62) / 168) : 0;
  const speedCurve = Math.pow(speedNorm, 1.45);

  // Normalize CdA relative to a sleek coupe (~0.65 m^2) vs tall van/camper (~2.2-3.4 m^2)
  const cdaScale = Math.max(0.65, Math.min(2.35, 0.52 + safeCdA * 0.58));

  // Crosswind gusting using layered non-repeating waves
  const crossStrength = Math.min(1, safeWind / 55 + safeCross / 1800);
  const gustWave =
    0.52 +
    0.28 * Math.sin(timeSec * 0.85) +
    0.20 * Math.sin(timeSec * 1.93 + 1.37);
  const gustBoost = crossStrength * Math.max(0, gustWave);

  // Ambient wind can still whisper gently around tall bodies even at lower speeds
  const baseBody =
    speedCurve * 0.24 * cdaScale +
    gustBoost * 0.08 * cdaScale * Math.min(1, 0.35 + safeSpeed / 95);
  const bodyGain = Math.min(0.42, baseBody);
  const bodyFreq = 190 + speedNorm * 340 + gustBoost * 160;

  const whistleGain = Math.min(
    0.22,
    Math.pow(speedNorm, 1.7) * 0.11 * cdaScale + gustBoost * 0.065 * Math.min(1, safeSpeed / 80)
  );
  const whistleFreq = 680 + speedNorm * 920 + gustBoost * 360;

  return {
    bodyGain,
    bodyFreq,
    whistleGain,
    whistleFreq,
    gustFactor: Math.min(1, gustBoost),
  };
}

export interface SuspensionImpact {
  triggered: boolean;
  strength: number; // 0..1
  freqHz: number; // 65..110 Hz
}

/**
 * Detects sudden wheel compression OR sharp drop-into-hole spikes
 * (dossi, tombini incassati/rialzati, toppe, atterraggi).
 */
export function computeSuspensionImpact(
  prevCompression: number,
  currCompression: number,
  dt: number,
  speedKmh: number
): SuspensionImpact {
  const safeDt = Math.max(1 / 240, Math.min(0.08, dt));
  const delta = currCompression - prevCompression;
  const absDelta = Math.abs(delta);
  if (absDelta <= 0.017) {
    return { triggered: false, strength: 0, freqHz: 85 };
  }
  const vel = absDelta / safeDt; // normalized travel / sec
  // Ignore gentle weight transfer; fire on crisp bumps, recessed/proud manholes, patch seams & landings
  const threshold = speedKmh > 12 ? 0.92 : 1.55;
  if (vel < threshold) {
    return { triggered: false, strength: 0, freqHz: 85 };
  }
  const norm = Math.max(0, Math.min(1, (vel - threshold) / 4.2));
  const strength = Math.pow(norm, 0.78);
  // Harder hits sound slightly tighter/higher within 65..110 Hz
  const freqHz = 66 + strength * 42;
  return { triggered: true, strength, freqHz };
}

export interface SurfaceRumbleMix {
  gain: number;
  freqHz: number;
  modHz: number;
}

/**
 * Computes rhythmic low-frequency suspension rumble for curbs (cordoli),
 * rough/patched asphalt (% Dissesto Stradale), and cast-iron manholes.
 */
export function computeSurfaceRumbleMix(
  telemetry: VehicleTelemetry,
  roadRoughnessPct: number,
  curbIntensity: number
): SurfaceRumbleMix {
  const speedKmh = telemetry.speedKmh;
  if (speedKmh < 5) {
    return { gain: 0, freqHz: 115, modHz: 18 };
  }
  const speedNorm = Math.min(1, speedKmh / 85);
  const clampedRough = Math.max(0, Math.min(1, roadRoughnessPct / 100));
  const clampedCurb = Math.max(0, Math.min(1, curbIntensity));

  let roughSurfaceCount = 0;
  let patchCount = 0;
  let manholeCount = 0;
  for (const id of WHEEL_IDS) {
    const w = telemetry.wheels[id];
    if (w.surfaceType === 'dry_asphalt' && w.surfaceLevel === 3) {
      roughSurfaceCount++;
    }
    if (w.surfaceLabel === 'Toppa Asfalto') {
      patchCount++;
    } else if (w.surfaceLabel === 'Tombino Ghisa') {
      manholeCount++;
    } else if (w.surfaceLabel === 'Asfalto Dissestato') {
      roughSurfaceCount++;
    }
  }
  const roughLevelFactor = Math.min(1, roughSurfaceCount / 4);
  const patchFactor = Math.min(1, patchCount / 2);

  // Continuous suspension rumble proportional to % Dissesto even below the 48% label threshold
  const dissestoDemand =
    clampedRough > 0.04 ? Math.pow((clampedRough - 0.04) / 0.96, 0.72) * 0.82 : 0;

  const roughDemand = Math.max(
    roughLevelFactor * 0.90,
    patchFactor * 0.76,
    manholeCount > 0 ? 0.86 : 0,
    dissestoDemand
  );
  const combined = Math.min(1, Math.max(clampedCurb * 0.95, roughDemand));

  if (combined <= 0.02) {
    return { gain: 0, freqHz: 115, modHz: 18 };
  }

  return {
    gain: combined * (0.28 + 0.72 * speedNorm) * 0.34,
    freqHz:
      manholeCount > 0
        ? 148 + speedNorm * 48
        : clampedCurb > roughDemand
          ? 122 + speedNorm * 46
          : 118 + speedNorm * 58,
    modHz: clampedCurb > roughDemand ? 20 + speedNorm * 24 : 13 + speedNorm * 21,
  };
}

/**
 * Returns the smooth thermal engine torque-cut multiplier (~85ms dip) on gear change.
 * Electric powertrains return 1.0 seamlessly.
 */
export function computeShiftCutGain(
  timeSinceShiftSec: number,
  engineType: EngineType
): number {
  if (engineType === 'electric') return 1;
  if (timeSinceShiftSec < 0 || timeSinceShiftSec >= 0.095) return 1;
  // Smooth asymmetric drop (~20ms down, ~75ms back up)
  if (timeSinceShiftSec < 0.022) {
    const u = timeSinceShiftSec / 0.022;
    return 1 - 0.76 * (u * u * (3 - 2 * u));
  }
  const u = (timeSinceShiftSec - 0.022) / 0.073;
  return 0.24 + 0.76 * (u * u * (3 - 2 * u));
}

export interface RainAndWiperMix {
  rainRoofGain: number;
  rainRoofFreq: number;
  wiperGain: number;
  wiperFreq: number;
}

/**
 * Cabin rain patter & wiper blade swoosh — strictly active inside Cockpit view.
 */
export function computeRainAndWiperMix(
  weather: WeatherCondition,
  isCockpit: boolean,
  wiperMode: 'off' | 'low' | 'high',
  timeSec: number
): RainAndWiperMix {
  if (!isCockpit) {
    return { rainRoofGain: 0, rainRoofFreq: 950, wiperGain: 0, wiperFreq: 650 };
  }

  const isStorm = weather === 'storm';
  const isLightRain = weather === 'light_rain';
  const isRaining = isStorm || isLightRain;

  const rainRoofGain = isStorm ? 0.14 : isLightRain ? 0.075 : 0;
  const rainRoofFreq = isStorm ? 1150 : 880;

  let wiperGain = 0;
  let wiperFreq = 620;
  if (wiperMode !== 'off') {
    const cycleSec = wiperMode === 'high' ? 0.85 : 1.55;
    const phase = (timeSec % cycleSec) / cycleSec; // 0..1
    // Two soft swooshes per cycle (up & return)
    const sweepA = Math.sin(Math.min(1, Math.max(0, phase / 0.42)) * Math.PI);
    const sweepB =
      phase > 0.5 && phase < 0.92
        ? Math.sin(Math.min(1, Math.max(0, (phase - 0.5) / 0.42)) * Math.PI)
        : 0;
    const env = Math.max(sweepA, sweepB * 0.88);
    // Dry windshield gives slightly drier friction than wet glass
    const wetScale = isRaining ? 0.65 : 1.0;
    wiperGain = env * 0.055 * wetScale;
    wiperFreq = isRaining ? 560 + env * 220 : 840 + env * 320;
  }

  return {
    rainRoofGain,
    rainRoofFreq,
    wiperGain,
    wiperFreq,
  };
}
