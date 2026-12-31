import { WEATHER_CATALOG, type WeatherCondition } from '../physics/environment';
import type { SurfaceLevel, SurfaceType } from '../physics/surfaces';
import {
  ROAD_WIDTH_M,
  clampTrackElevationM,
  evaluateTrackBlockAtWorld,
  normalizeYawRad,
  reconcileTrackPortConnections,
  type BlockBarrierOverride,
  type CustomTrack,
  type RealCircuitWeatherSuggestion,
  type RoadWidthOption,
  type TrackBarrierMode,
  type TrackBiome,
  type TrackBlock,
  type TrackSceneryItem,
} from './trackModel';

export const REAL_CIRCUIT_V1_FORMAT = 'sim_guida_real_circuit_v1' as const;

export interface RealCircuitImportPoint {
  x: number;
  y?: number;
  z: number;
  widthM?: number;
  surface?: string;
  level?: number;
  barrierStyle?: string;
  isBridge?: boolean;
  streetName?: string;
}

export interface RealCircuitImportBuilding {
  x?: number;
  cx?: number;
  z?: number;
  cz?: number;
  widthM?: number;
  width?: number;
  w?: number;
  depthM?: number;
  depth?: number;
  d?: number;
  heightM?: number;
  height?: number;
  h?: number;
  yawRad?: number;
  yawDeg?: number;
  rotation?: number;
}

export interface RealCircuitV1ImportResult {
  ok: boolean;
  track?: CustomTrack;
  weatherSuggestion?: RealCircuitWeatherSuggestion;
  error?: string;
}

export function isRealCircuitV1Payload(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return false;
  return (raw as Record<string, unknown>).format === REAL_CIRCUIT_V1_FORMAT;
}

export function mapRealSurfaceToGame1(
  rawSurface: unknown,
  rawLevel: unknown
): { surfaceType: SurfaceType; surfaceLevel: SurfaceLevel } {
  const s =
    typeof rawSurface === 'string'
      ? rawSurface.trim().toLowerCase().replace(/[\s-]+/g, '_')
      : 'dry_asphalt';

  let surfaceType: SurfaceType = 'dry_asphalt';
  if (
    s === 'wet_asphalt' ||
    s === 'wet' ||
    s === 'bagnato' ||
    s === 'asfalto_bagnato' ||
    s === 'rain' ||
    s === 'damp_asphalt'
  ) {
    surfaceType = 'wet_asphalt';
  } else if (
    s === 'gravel' ||
    s === 'ghiaia' ||
    s === 'fine_gravel' ||
    s === 'compacted' ||
    s === 'pebblestone' ||
    s === 'strada_bianca'
  ) {
    surfaceType = 'gravel';
  } else if (
    s === 'dirt_mud' ||
    s === 'dirt' ||
    s === 'mud' ||
    s === 'sterrato' ||
    s === 'fango' ||
    s === 'sand' ||
    s === 'unpaved' ||
    s === 'cobblestone' ||
    s === 'pave'
  ) {
    surfaceType = 'dirt_mud';
  } else if (
    s === 'snow_ice' ||
    s === 'snow' ||
    s === 'ice' ||
    s === 'neve' ||
    s === 'ghiaccio' ||
    s === 'black_ice'
  ) {
    surfaceType = 'snow_ice';
  } else if (s === 'grass' || s === 'erba' || s === 'turf') {
    surfaceType = 'grass';
  } else {
    surfaceType = 'dry_asphalt';
  }

  let surfaceLevel: SurfaceLevel = 2;
  if (typeof rawLevel === 'number' && Number.isFinite(rawLevel)) {
    const rounded = Math.round(rawLevel);
    if (rounded <= 1) surfaceLevel = 1;
    else if (rounded >= 3) surfaceLevel = 3;
    else surfaceLevel = 2;
  }

  return { surfaceType, surfaceLevel };
}

export function mapRealWidthToRoadWidthOption(
  rawWidth: unknown,
  fallback: RoadWidthOption = ROAD_WIDTH_M
): RoadWidthOption {
  if (typeof rawWidth !== 'number' || !Number.isFinite(rawWidth) || rawWidth <= 0) {
    return fallback;
  }
  if (rawWidth <= 10.5) return 8;
  if (rawWidth <= 15.5) return 13;
  return 18;
}

function mapRealBarrierStyle(rawStyle: unknown): {
  barrierOverride: BlockBarrierOverride;
  hasCurbs: boolean;
} {
  const s =
    typeof rawStyle === 'string' ? rawStyle.trim().toLowerCase() : 'auto';
  if (s === 'circuit' || s === 'track' || s === 'pista' || s === 'wall') {
    return { barrierOverride: 'circuit', hasCurbs: true };
  }
  if (s === 'guardrail' || s === 'road' || s === 'strada' || s === 'rail') {
    return { barrierOverride: 'road', hasCurbs: false };
  }
  if (s === 'none' || s === 'open' || s === 'off' || s === 'nessuna') {
    return { barrierOverride: 'off', hasCurbs: false };
  }
  return { barrierOverride: 'auto', hasCurbs: false };
}

export function parseRealWeatherSuggestion(
  raw: unknown
): RealCircuitWeatherSuggestion | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;

  const rawWeather =
    typeof r.weather === 'string'
      ? r.weather
      : typeof r.condition === 'string'
        ? r.condition
        : typeof r.meteo === 'string'
          ? r.meteo
          : '';
  const wNorm = rawWeather.trim().toLowerCase().replace(/[\s-]+/g, '_');

  let weather: WeatherCondition = 'sunny';
  let hasKnownWeather = false;
  if (wNorm === 'sunny' || wNorm === 'clear' || wNorm === 'sereno' || wNorm === 'soleggiato') {
    weather = 'sunny';
    hasKnownWeather = true;
  } else if (
    wNorm === 'light_rain' ||
    wNorm === 'rain' ||
    wNorm === 'pioggia' ||
    wNorm === 'pioggia_leggera' ||
    wNorm === 'drizzle'
  ) {
    weather = 'light_rain';
    hasKnownWeather = true;
  } else if (wNorm === 'storm' || wNorm === 'heavy_rain' || wNorm === 'temporale') {
    weather = 'storm';
    hasKnownWeather = true;
  } else if (wNorm === 'snow' || wNorm === 'neve' || wNorm === 'blizzard') {
    weather = 'snow';
    hasKnownWeather = true;
  } else if (wNorm === 'fog' || wNorm === 'mist' || wNorm === 'nebbia') {
    weather = 'fog';
    hasKnownWeather = true;
  }

  const rawTemp =
    typeof r.temperatureC === 'number'
      ? r.temperatureC
      : typeof r.tempC === 'number'
        ? r.tempC
        : typeof r.temp === 'number'
          ? r.temp
          : undefined;
  const hasTemp = typeof rawTemp === 'number' && Number.isFinite(rawTemp);

  if (!hasKnownWeather && !hasTemp) return undefined;

  const temperatureC = hasTemp
    ? Math.max(-15, Math.min(45, Math.round(rawTemp * 10) / 10))
    : weather === 'snow'
      ? -2
      : 18;

  const rawWindSpeed =
    typeof r.windSpeedKmh === 'number'
      ? r.windSpeedKmh
      : typeof r.windKmh === 'number'
        ? r.windKmh
        : undefined;
  const windSpeedKmh =
    typeof rawWindSpeed === 'number' && Number.isFinite(rawWindSpeed)
      ? Math.max(0, Math.min(80, Math.round(rawWindSpeed)))
      : undefined;

  const rawWindDir =
    typeof r.windDirectionDeg === 'number'
      ? r.windDirectionDeg
      : typeof r.windDeg === 'number'
        ? r.windDeg
        : undefined;
  const windDirectionDeg =
    typeof rawWindDir === 'number' && Number.isFinite(rawWindDir)
      ? ((Math.round(rawWindDir) % 360) + 360) % 360
      : undefined;

  const weatherLabel = WEATHER_CATALOG[weather]?.label ?? 'Soleggiato';
  const tempLabel = `${Math.round(temperatureC)}°C`;
  const summaryLabel =
    windSpeedKmh !== undefined && windSpeedKmh > 0
      ? `${tempLabel}, ${weatherLabel}, Vento ${windSpeedKmh} km/h`
      : `${tempLabel}, ${weatherLabel}`;

  return {
    weather,
    temperatureC,
    ...(windSpeedKmh !== undefined ? { windSpeedKmh } : {}),
    ...(windDirectionDeg !== undefined ? { windDirectionDeg } : {}),
    summaryLabel,
  };
}

interface CleanPoint {
  x: number;
  y: number;
  z: number;
  roadWidthM: RoadWidthOption;
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  barrierOverride: BlockBarrierOverride;
  hasCurbs: boolean;
  isBridge: boolean;
  streetName?: string;
}

interface DenseCurvePoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  slopeRatio: number;
  arcM: number;
  roadWidthM: RoadWidthOption;
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  barrierOverride: BlockBarrierOverride;
  hasCurbs: boolean;
  isBridge: boolean;
  streetName?: string;
}

function evalCentripetalXZ(
  p0: CleanPoint,
  p1: CleanPoint,
  p2: CleanPoint,
  p3: CleanPoint,
  u: number
): { x: number; z: number } {
  const distPow = (a: CleanPoint, b: CleanPoint): number =>
    Math.max(0.25, Math.pow(Math.hypot(b.x - a.x, b.z - a.z), 0.5));
  const t0 = 0;
  const t1 = t0 + distPow(p0, p1);
  const t2 = t1 + distPow(p1, p2);
  const t3 = t2 + distPow(p2, p3);
  const t = t1 + (t2 - t1) * Math.max(0, Math.min(1, u));

  const lerp2 = (
    a: { x: number; z: number },
    b: { x: number; z: number },
    ta: number,
    tb: number
  ) => {
    const w = (t - ta) / Math.max(1e-5, tb - ta);
    return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w };
  };

  const A1 = lerp2(p0, p1, t0, t1);
  const A2 = lerp2(p1, p2, t1, t2);
  const A3 = lerp2(p2, p3, t2, t3);
  const B1 = lerp2(A1, A2, t0, t2);
  const B2 = lerp2(A2, A3, t1, t3);
  return lerp2(B1, B2, t1, t2);
}

function monotoneSlopeY(prev: CleanPoint, curr: CleanPoint, next: CleanPoint): number {
  const d0 = Math.max(1, Math.hypot(curr.x - prev.x, curr.z - prev.z));
  const d1 = Math.max(1, Math.hypot(next.x - curr.x, next.z - curr.z));
  const s0 = (curr.y - prev.y) / d0;
  const s1 = (next.y - curr.y) / d1;
  if (s0 * s1 <= 0) return 0;
  return (2 * s0 * s1) / (s0 + s1);
}

function buildConnectorBetweenPoints(
  id: string,
  a: DenseCurvePoint,
  b: DenseCurvePoint,
  arcSpanM: number,
  isFirst: boolean
): TrackBlock {
  const entryYawRad = normalizeYawRad(Math.atan2(-a.tx, -a.tz));
  const exitYawRad = normalizeYawRad(Math.atan2(-b.tx, -b.tz));
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const cos = Math.cos(entryYawRad);
  const sin = Math.sin(entryYawRad);
  const endLocalX = dx * cos - dz * sin;
  const endLocalZ = dx * sin + dz * cos;
  const endLocalY = b.y - a.y;
  const endYawDeltaRad = normalizeYawRad(exitYawRad - entryYawRad);

  const chordDist = Math.max(1.5, Math.hypot(endLocalX, endLocalZ));
  const handle = Math.max(2, Math.min(180, Math.max(chordDist, arcSpanM) * 0.34));

  return {
    id,
    type: 'connector',
    entryX: a.x,
    entryY: a.y,
    entryZ: a.z,
    entryYawRad,
    mirror: false,
    roadWidthM: a.roadWidthM,
    entryWidthM: a.roadWidthM,
    surfaceType: a.surfaceType,
    surfaceLevel: a.surfaceLevel,
    hasCurbs: a.hasCurbs,
    barrierOverride: a.barrierOverride,
    ...(a.streetName ? { streetName: a.streetName } : {}),
    ...(isFirst ? { isStart: true } : {}),
    connector: {
      endLocalX,
      endLocalY,
      endLocalZ,
      endYawDeltaRad,
      handleInM: handle,
      handleOutM: handle,
      entrySlopeRatio: Math.max(-0.45, Math.min(0.45, a.slopeRatio)),
      exitSlopeRatio: Math.max(-0.45, Math.min(0.45, b.slopeRatio)),
    },
  };
}

function inferBiomeFromCircuit(points: CleanPoint[], weather?: RealCircuitWeatherSuggestion): TrackBiome {
  if (weather?.weather === 'snow') return 'alpine_valley';
  if (points.some((p) => p.isBridge)) return 'lake_river';
  const ys = points.map((p) => p.y);
  const relief = Math.max(...ys) - Math.min(...ys);
  if (relief >= 12) return 'alpine_valley';
  return 'green_plains';
}

function parseAndFilterBuildings(
  rawBuildings: unknown,
  offsetX: number,
  offsetZ: number,
  blocks: TrackBlock[]
): TrackSceneryItem[] {
  if (!Array.isArray(rawBuildings)) return [];
  const scenery: TrackSceneryItem[] = [];

  for (let i = 0; i < rawBuildings.length; i++) {
    const item = rawBuildings[i];
    if (!item || typeof item !== 'object') continue;
    const r = item as RealCircuitImportBuilding & Record<string, unknown>;
    const rawX = typeof r.x === 'number' ? r.x : typeof r.cx === 'number' ? r.cx : NaN;
    const rawZ = typeof r.z === 'number' ? r.z : typeof r.cz === 'number' ? r.cz : NaN;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) continue;

    const x = Math.max(-2150, Math.min(2150, rawX - offsetX));
    const z = Math.max(-2150, Math.min(2150, rawZ - offsetZ));
    const widthM = Math.max(
      3,
      Math.min(
        140,
        typeof r.widthM === 'number'
          ? r.widthM
          : typeof r.width === 'number'
            ? r.width
            : typeof r.w === 'number'
              ? r.w
              : 14
      )
    );
    const depthM = Math.max(
      3,
      Math.min(
        140,
        typeof r.depthM === 'number'
          ? r.depthM
          : typeof r.depth === 'number'
            ? r.depth
            : typeof r.d === 'number'
              ? r.d
              : 14
      )
    );
    const heightM = Math.max(
      3,
      Math.min(
        90,
        typeof r.heightM === 'number'
          ? r.heightM
          : typeof r.height === 'number'
            ? r.height
            : typeof r.h === 'number'
              ? r.h
              : 12
      )
    );
    const yawRad =
      typeof r.yawRad === 'number' && Number.isFinite(r.yawRad)
        ? normalizeYawRad(r.yawRad)
        : typeof r.yawDeg === 'number' && Number.isFinite(r.yawDeg)
          ? normalizeYawRad((r.yawDeg * Math.PI) / 180)
          : typeof r.rotation === 'number' && Number.isFinite(r.rotation)
            ? normalizeYawRad(r.rotation)
            : 0;

    // Ensure building footprint stays safely clear of road surface (with 1.8m shoulder clearance)
    const cos = Math.cos(yawRad);
    const sin = Math.sin(yawRad);
    const hw = widthM * 0.5;
    const hd = depthM * 0.5;
    const checkPts: Array<[number, number]> = [
      [x, z],
      [x + (-hw * cos + -hd * sin), z + (hw * sin + -hd * cos)],
      [x + (hw * cos + -hd * sin), z + (-hw * sin + -hd * cos)],
      [x + (-hw * cos + hd * sin), z + (hw * sin + hd * cos)],
      [x + (hw * cos + hd * sin), z + (-hw * sin + hd * cos)],
    ];

    let overlapsRoad = false;
    for (let bi = 0; bi < blocks.length && !overlapsRoad; bi++) {
      const blk = blocks[bi];
      for (const [px, pz] of checkPts) {
        const s = evaluateTrackBlockAtWorld(blk, px, pz);
        if (s.insideCell && (s.onRoad || s.signedRoadMargin > -1.8)) {
          overlapsRoad = true;
          break;
        }
      }
    }
    if (overlapsRoad) continue;

    scenery.push({
      id:
        typeof r.id === 'string' && r.id.trim().length > 0
          ? r.id
          : `city_bld_${i}_${Math.round(x)}_${Math.round(z)}`,
      type: 'city_building',
      x,
      z,
      yawRad,
      scale: 1,
      widthM,
      depthM,
      heightM,
    });
  }

  return scenery;
}

export function parseRealCircuitV1ToTrack(raw: unknown): RealCircuitV1ImportResult {
  if (!isRealCircuitV1Payload(raw)) {
    return { ok: false, error: 'Formato circuito reale non riconosciuto.' };
  }

  const obj = raw as Record<string, unknown>;
  const rawPoints = Array.isArray(obj.points)
    ? obj.points
    : Array.isArray(obj.trackPoints)
      ? obj.trackPoints
      : null;

  if (!rawPoints || rawPoints.length < 2) {
    return {
      ok: false,
      error: 'Il circuito reale non contiene almeno 2 punti validi.',
    };
  }

  const defaultWidth = mapRealWidthToRoadWidthOption(obj.roadWidthM ?? obj.widthM, ROAD_WIDTH_M);

  const prelim: CleanPoint[] = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const rp = rawPoints[i];
    if (!rp || typeof rp !== 'object') continue;
    const r = rp as Record<string, unknown>;
    if (typeof r.x !== 'number' || typeof r.z !== 'number' || !Number.isFinite(r.x) || !Number.isFinite(r.z)) {
      continue;
    }
    const yVal = typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 0;
    const { surfaceType, surfaceLevel } = mapRealSurfaceToGame1(r.surface, r.level);
    const roadWidthM = mapRealWidthToRoadWidthOption(r.widthM, defaultWidth);
    const barrier = mapRealBarrierStyle(r.barrierStyle);
    const isBridge = Boolean(r.isBridge);
    const streetName =
      typeof r.streetName === 'string' && r.streetName.trim().length > 0
        ? r.streetName.trim().slice(0, 64)
        : undefined;

    if (prelim.length > 0) {
      const prev = prelim[prelim.length - 1];
      if (Math.hypot(r.x - prev.x, r.z - prev.z) < 1.0) continue;
    }

    prelim.push({
      x: r.x,
      y: yVal,
      z: r.z,
      roadWidthM,
      surfaceType,
      surfaceLevel,
      barrierOverride:
        isBridge && barrier.barrierOverride === 'auto'
          ? 'road'
          : barrier.barrierOverride,
      hasCurbs: barrier.hasCurbs,
      isBridge,
      streetName,
    });
  }

  if (prelim.length < 2) {
    return { ok: false, error: 'Punti insufficienti dopo la pulizia del tracciato reale.' };
  }

  // Re-center huge GPS-origin coordinates cleanly near world origin while keeping real circuit already centered around 0 untouched
  let sumX = 0;
  let sumZ = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of prelim) {
    sumX += p.x;
    sumZ += p.z;
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const avgX = sumX / prelim.length;
  const avgZ = sumZ / prelim.length;
  const recenterOffsetX = Math.max(Math.abs(avgX), Math.abs(avgZ)) > 2000 ? avgX : 0;
  const recenterOffsetZ = Math.max(Math.abs(avgX), Math.abs(avgZ)) > 2000 ? avgZ : 0;
  const rebaseYOffset = minY > 25 || maxY > 84 ? minY : 0;

  for (const p of prelim) {
    p.x = Math.max(-2100, Math.min(2100, p.x - recenterOffsetX));
    p.z = Math.max(-2100, Math.min(2100, p.z - recenterOffsetZ));
    p.y = clampTrackElevationM(p.y - rebaseYOffset);
  }

  // Determine open vs closed loop
  const firstRaw = prelim[0];
  const lastRaw = prelim[prelim.length - 1];
  const endpointDist = Math.hypot(lastRaw.x - firstRaw.x, lastRaw.z - firstRaw.z);
  let closed =
    typeof obj.closed === 'boolean'
      ? obj.closed && prelim.length >= 3
      : prelim.length >= 3 && endpointDist <= 38;

  if (closed && endpointDist < 2.5 && prelim.length > 3) {
    prelim.pop();
  }
  if (prelim.length < 2) {
    return { ok: false, error: 'Il circuito richiede almeno 2 punti distinti.' };
  }
  if (prelim.length < 3) closed = false;

  // Lift low flat bridge spans gently so viaduct piers & bridge guardrails render cleanly
  const hasAnyBridge = prelim.some((p) => p.isBridge);
  if (hasAnyBridge) {
    const elevated = prelim.map((p) => p.y);
    for (let i = 0; i < prelim.length; i++) {
      if (prelim[i].isBridge && prelim[i].y < 0.9) {
        elevated[i] = Math.max(prelim[i].y, 2.8);
      }
    }
    // Smoothly ramp adjacent ground points beside bridge starts/ends
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < prelim.length; i++) {
        if (prelim[i].isBridge) continue;
        const prevIdx = closed ? (i - 1 + prelim.length) % prelim.length : Math.max(0, i - 1);
        const nextIdx = closed ? (i + 1) % prelim.length : Math.min(prelim.length - 1, i + 1);
        if (prelim[prevIdx].isBridge || prelim[nextIdx].isBridge) {
          elevated[i] = Math.max(elevated[i], 0.9);
        }
      }
    }
    for (let i = 0; i < prelim.length; i++) {
      prelim[i].y = clampTrackElevationM(elevated[i]);
    }
  }

  // Sample smooth centripetal Catmull-Rom curve across all source points
  const segCount = closed ? prelim.length : prelim.length - 1;
  const substeps = Math.max(4, Math.min(12, Math.round(280 / Math.max(1, segCount))));
  const dense: DenseCurvePoint[] = [];

  const getP = (idx: number): CleanPoint => {
    if (closed) {
      return prelim[((idx % prelim.length) + prelim.length) % prelim.length];
    }
    if (idx < 0) {
      return {
        ...prelim[0],
        x: 2 * prelim[0].x - prelim[1].x,
        z: 2 * prelim[0].z - prelim[1].z,
      };
    }
    if (idx >= prelim.length) {
      const n = prelim.length;
      return {
        ...prelim[n - 1],
        x: 2 * prelim[n - 1].x - prelim[n - 2].x,
        z: 2 * prelim[n - 1].z - prelim[n - 2].z,
      };
    }
    return prelim[idx];
  };

  for (let s = 0; s < segCount; s++) {
    const p0 = getP(s - 1);
    const p1 = getP(s);
    const p2 = getP(s + 1);
    const p3 = getP(s + 2);
    const segLen = Math.max(1, Math.hypot(p2.x - p1.x, p2.z - p1.z));
    const m1 = monotoneSlopeY(p0, p1, p2) * segLen;
    const m2 = monotoneSlopeY(p1, p2, p3) * segLen;
    const yMin = Math.min(p1.y, p2.y);
    const yMax = Math.max(p1.y, p2.y);

    const kStart = s === 0 ? 0 : 1;
    const kEnd = closed && s === segCount - 1 ? substeps - 1 : substeps;
    for (let k = kStart; k <= kEnd; k++) {
      const u = k / substeps;
      const xz = evalCentripetalXZ(p0, p1, p2, p3, u);
      const u2 = u * u;
      const u3 = u2 * u;
      const yRaw =
        (2 * u3 - 3 * u2 + 1) * p1.y +
        (u3 - 2 * u2 + u) * m1 +
        (-2 * u3 + 3 * u2) * p2.y +
        (u3 - u2) * m2;
      const y = clampTrackElevationM(Math.max(yMin, Math.min(yMax, yRaw)));

      // Preserve exact road attribute span transitions cleanly
      const attrSrc = u < 0.999 ? p1 : p2;
      dense.push({
        x: xz.x,
        y,
        z: xz.z,
        tx: 0,
        tz: -1,
        slopeRatio: 0,
        arcM: 0,
        roadWidthM: attrSrc.roadWidthM,
        surfaceType: attrSrc.surfaceType,
        surfaceLevel: attrSrc.surfaceLevel,
        barrierOverride: attrSrc.barrierOverride,
        hasCurbs: attrSrc.hasCurbs,
        isBridge: attrSrc.isBridge,
        streetName: attrSrc.streetName,
      });
    }
  }

  if (dense.length < 3) {
    return { ok: false, error: 'Impossibile ricostruire spline valida dal tracciato reale.' };
  }

  // Compute cumulative arc length & smooth XZ tangents / vertical slopes
  const M = dense.length;
  for (let i = 1; i < M; i++) {
    dense[i].arcM = dense[i - 1].arcM + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z);
  }
  const closingStep = closed
    ? Math.hypot(dense[0].x - dense[M - 1].x, dense[0].z - dense[M - 1].z)
    : 0;
  const totalArcM = dense[M - 1].arcM + closingStep;

  for (let i = 0; i < M; i++) {
    const prev = closed ? dense[(i - 1 + M) % M] : dense[Math.max(0, i - 1)];
    const next = closed ? dense[(i + 1) % M] : dense[Math.min(M - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dense[i].tx = dx / len;
    dense[i].tz = dz / len;
    dense[i].slopeRatio = (next.y - prev.y) / Math.max(1, len);
  }

  // Partition into C1 native connector blocks (max ~170 blocks, breaking on attribute changes or curvature/step thresholds)
  const targetMinSegM = totalArcM > 2800 ? Math.max(16, totalArcM / 150) : 11;
  const targetMaxSegM = totalArcM > 2800 ? Math.max(36, totalArcM / 110) : 30;

  const sameAttrs = (a: DenseCurvePoint, b: DenseCurvePoint): boolean =>
    a.surfaceType === b.surfaceType &&
    a.surfaceLevel === b.surfaceLevel &&
    a.roadWidthM === b.roadWidthM &&
    a.barrierOverride === b.barrierOverride &&
    a.hasCurbs === b.hasCurbs &&
    a.streetName === b.streetName;

  const keyIndices: number[] = [0];
  let lastIdx = 0;
  for (let i = 1; i < M; i++) {
    const dArc = dense[i].arcM - dense[lastIdx].arcM;
    const remaining = totalArcM - dense[i].arcM;
    const attrChanged = !sameAttrs(dense[lastIdx], dense[i]);

    const prevYaw = Math.atan2(-dense[lastIdx].tx, -dense[lastIdx].tz);
    const currYaw = Math.atan2(-dense[i].tx, -dense[i].tz);
    const turnAbs = Math.abs(normalizeYawRad(currYaw - prevYaw));

    if (attrChanged && dArc >= 4.5 && (!closed || remaining >= 4.5)) {
      keyIndices.push(i);
      lastIdx = i;
      continue;
    }

    if (
      dArc >= targetMinSegM &&
      (!closed || remaining >= targetMinSegM * 0.8) &&
      (dArc >= targetMaxSegM || turnAbs >= 0.42)
    ) {
      keyIndices.push(i);
      lastIdx = i;
    }
  }

  if (!closed && keyIndices[keyIndices.length - 1] !== M - 1) {
    if (dense[M - 1].arcM - dense[keyIndices[keyIndices.length - 1]].arcM < 4 && keyIndices.length > 1) {
      keyIndices[keyIndices.length - 1] = M - 1;
    } else {
      keyIndices.push(M - 1);
    }
  }

  const stamp = Date.now().toString(36);
  const rawBlocks: TrackBlock[] = [];

  if (closed) {
    for (let k = 0; k < keyIndices.length; k++) {
      const iA = keyIndices[k];
      const iB = keyIndices[(k + 1) % keyIndices.length];
      const arcSpan =
        k + 1 < keyIndices.length
          ? dense[iB].arcM - dense[iA].arcM
          : totalArcM - dense[iA].arcM;
      rawBlocks.push(
        buildConnectorBetweenPoints(
          `rc_${stamp}_${k}`,
          dense[iA],
          dense[iB],
          Math.max(4, arcSpan),
          k === 0
        )
      );
    }
  } else {
    for (let k = 0; k < keyIndices.length - 1; k++) {
      const iA = keyIndices[k];
      const iB = keyIndices[k + 1];
      const arcSpan = dense[iB].arcM - dense[iA].arcM;
      rawBlocks.push(
        buildConnectorBetweenPoints(
          `rc_${stamp}_${k}`,
          dense[iA],
          dense[iB],
          Math.max(4, arcSpan),
          k === 0
        )
      );
    }
  }

  if (rawBlocks.length === 0) {
    return { ok: false, error: 'Nessun segmento valido generato dal file circuito reale.' };
  }

  const blocks = reconcileTrackPortConnections(rawBlocks);

  // Determine track-level barrierMode & average width
  let circuitWeight = 0;
  let roadWeight = 0;
  for (const b of blocks) {
    if (b.barrierOverride === 'circuit') circuitWeight++;
    else if (b.barrierOverride === 'road') roadWeight++;
  }
  const barrierMode: TrackBarrierMode = circuitWeight >= roadWeight ? 'circuit' : 'road';

  const weatherSuggestion = parseRealWeatherSuggestion(obj.weatherSuggestion);
  const scenery = parseAndFilterBuildings(
    obj.buildings,
    recenterOffsetX,
    recenterOffsetZ,
    blocks
  );
  const biome = inferBiomeFromCircuit(prelim, weatherSuggestion);

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 48)
      : 'Circuito Reale Importato';
  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim()
      : `real_${stamp}_${Math.random().toString(36).slice(2, 6)}`;

  const track: CustomTrack = {
    id,
    name,
    updatedAt: Date.now(),
    roadWidthM: blocks[0].roadWidthM,
    barrierMode,
    biome,
    terrainProfile: 'flat',
    terrainSeed: 1,
    blocks,
    scenery,
    ...(weatherSuggestion ? { weatherSuggestion } : {}),
  };

  return {
    ok: true,
    track,
    ...(weatherSuggestion ? { weatherSuggestion } : {}),
  };
}
