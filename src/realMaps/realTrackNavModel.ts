import type { EnvironmentConfig } from '../physics/environment';
import { SURFACE_CATALOG } from '../physics/surfaces';
import type {
  TrackCheckpointGate,
  TrackCheckpointsPlan,
  TrackProgressNode,
} from '../race/timeAttackModel';
import type {
  CustomTrack,
  RoadWidthOption,
  TrackBarrierMode,
  TrackStats,
  TrackSurfaceStat,
  TrackTerrainProfile,
} from '../tracks/trackModel';
import type {
  MinimapBounds,
  MinimapPoint,
  MinimapStartFinish,
  MinimapTrackGeometry,
} from '../components/minimapModel';
import type { CompiledRealWorldTrack } from './realTrackPhysics';
import type { RealWorldTrackData, RealWorldWeatherData } from './types';

export type RallyPaceUrgency = 'calm' | 'info' | 'warn' | 'danger';

export interface RallyPaceNote {
  distanceM: number;
  direction: 'left' | 'right' | 'straight';
  severity: number; // 1 (hairpin) .. 6 (fast bend), 0 = straight
  gradeLabel: string;
  slopePct: number; // signed (+ uphill, - downhill)
  slopeText: string | null;
  fullText: string;
  compactText: string;
  urgency: RallyPaceUrgency;
}

export interface RealTrackNavSnapshot {
  streetName: string | null;
  pacenote: RallyPaceNote | null;
  stationIndex: number;
  arcM: number;
}

export type RealWorldTrackProxy = CustomTrack & {
  isRealWorldProxy: true;
  realWorldTrackId: string;
  realWorldLayoutHash: string;
  realWorldStats: TrackStats;
};

/**
 * Projects a RealWorldTrackData into the shared TrackStats format used by
 * TrackSpecSheet in menus and LeaderboardModal (preserving exact real metrics).
 */
export function computeRealTrackStats(track: RealWorldTrackData): TrackStats {
  const s = track.stats;
  const totalLengthM = Math.max(0, Number.isFinite(s.totalLengthM) ? s.totalLengthM : 0);
  const totalLengthKm =
    Number.isFinite(s.totalLengthKm) && s.totalLengthKm > 0
      ? s.totalLengthKm
      : totalLengthM / 1000;
  const barrierMode: TrackBarrierMode =
    track.config.scenario === 'circuit' ? 'circuit' : 'road';
  const barrierLabel =
    barrierMode === 'circuit' ? 'Pista (Racing)' : 'Strada (Guardrail)';
  const topologyLabel: TrackStats['topologyLabel'] =
    totalLengthM <= 0
      ? 'Pista Vuota'
      : s.isClosedLoop
        ? 'Circuito Chiuso'
        : 'Tappa Aperta';

  const rawAsphaltPct = Number.isFinite(s.asphaltPct) ? Math.max(0, Math.min(100, s.asphaltPct)) : 0;
  const rawDirtPct = Number.isFinite(s.dirtPct) ? Math.max(0, Math.min(100, s.dirtPct)) : 0;
  const pctSum = rawAsphaltPct + rawDirtPct;
  const asphaltPct =
    pctSum > 0
      ? (rawAsphaltPct / pctSum) * 100
      : totalLengthM > 0
        ? 100
        : 0;
  const dirtPct = pctSum > 0 ? (rawDirtPct / pctSum) * 100 : 0;

  const surfaces: TrackSurfaceStat[] = [];
  if (totalLengthM > 0 && asphaltPct > 0.05) {
    const cat = SURFACE_CATALOG.dry_asphalt;
    surfaces.push({
      surfaceType: 'dry_asphalt',
      surfaceLevel: 2,
      label: cat?.label ?? 'Asfalto Asciutto',
      accentHex: cat?.accentHex ?? '#94a3b8',
      lengthM: (totalLengthM * asphaltPct) / 100,
      percentage: asphaltPct,
    });
  }
  if (totalLengthM > 0 && dirtPct > 0.05) {
    const cat = SURFACE_CATALOG.dirt_mud;
    surfaces.push({
      surfaceType: 'dirt_mud',
      surfaceLevel: 2,
      label: cat?.label ?? 'Terra / Fango',
      accentHex: cat?.accentHex ?? '#d97706',
      lengthM: (totalLengthM * dirtPct) / 100,
      percentage: dirtPct,
    });
  }
  surfaces.sort((a, b) => b.lengthM - a.lengthM);

  return {
    blockCount: 0,
    totalLengthM,
    totalLengthKm,
    minElevationM: Number.isFinite(s.minElevationM) ? s.minElevationM : 0,
    maxElevationM: Number.isFinite(s.maxElevationM) ? s.maxElevationM : 0,
    elevationGainM: Math.max(0, Number.isFinite(s.elevationGainM) ? s.elevationGainM : 0),
    maxSlopePct: Math.max(0, Number.isFinite(s.maxSlopePct) ? s.maxSlopePct : 0),
    minWidthM: Number.isFinite(s.minWidthM) ? s.minWidthM : 8,
    maxWidthM: Number.isFinite(s.maxWidthM) ? s.maxWidthM : 8,
    barrierMode,
    barrierLabel,
    isClosedCircuit: Boolean(s.isClosedLoop),
    topologyLabel,
    surfaces,
  };
}

/**
 * Deterministic FNV-1a layout hash for a real-world track so Time Attack records
 * and Ghost replays stay strictly tied to the road geometry and scenario.
 */
export function computeRealTrackLayoutHash(track: RealWorldTrackData): string {
  const pts = track.points ?? [];
  const step = Math.max(1, Math.floor(pts.length / 48));
  const parts: string[] = [
    track.config.scenario,
    track.config.topology,
    track.stats.isClosedLoop ? 'loop' : 'stage',
    String(Math.round(track.stats.totalLengthM)),
    String(Math.round(track.originLat * 1e4)),
    String(Math.round(track.originLon * 1e4)),
  ];
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i];
    parts.push(
      `${Math.round(p.x * 2)}:${Math.round(p.y * 2)}:${Math.round(p.z * 2)}:${Math.round(p.widthM * 10)}`
    );
  }
  const str = parts.join('|');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `rw_${(hash >>> 0).toString(36)}`;
}

/**
 * Converts Open-Meteo live weather metadata from a real-world track into
 * EnvironmentConfig overrides for the live physics/visual weather engine.
 */
export function realWeatherToEnvironmentConfig(
  weather: RealWorldWeatherData
): Partial<EnvironmentConfig> {
  const clampedTemp = Math.max(-15, Math.min(45, Math.round(weather.temperatureC)));
  const clampedWind = Math.max(0, Math.min(80, Math.round(weather.windSpeedKmh)));
  const normDir = ((Math.round(weather.windDirectionDeg) % 360) + 360) % 360;
  return {
    weather: weather.weather,
    temperatureC: clampedTemp,
    windSpeedKmh: clampedWind,
    windDirectionDeg: normDir,
  };
}

/**
 * Lightweight CustomTrack metadata proxy so shared leaderboard / menu views
 * can display real-world tracks seamlessly without modifying editor schemas.
 */
export function createRealTrackMetadataProxy(
  track: RealWorldTrackData
): RealWorldTrackProxy {
  const elevSpan = Math.max(0, track.stats.maxElevationM - track.stats.minElevationM);
  const terrainProfile: TrackTerrainProfile =
    elevSpan >= 40 || track.stats.maxSlopePct >= 10
      ? 'mountainous'
      : 'rolling_hills';

  const avgWidth = (track.stats.minWidthM + track.stats.maxWidthM) / 2;
  const roadWidthOption: RoadWidthOption =
    avgWidth <= 10 ? 8 : avgWidth <= 15.5 ? 13 : 18;
  const realWorldLayoutHash = track.layoutHash ?? computeRealTrackLayoutHash(track);
  const realWorldStats = computeRealTrackStats(track);

  return {
    id: track.id,
    name: track.config.name,
    biome:
      track.config.scenario === 'track'
        ? 'coastal_island'
        : track.config.scenario === 'rally'
          ? 'alpine_valley'
          : 'green_plains',
    terrainProfile,
    roadWidthM: roadWidthOption,
    blocks: [],
    updatedAt: track.extractedAt,
    isRealWorldProxy: true,
    realWorldTrackId: track.id,
    realWorldLayoutHash,
    realWorldStats,
  };
}

/**
 * Projects a real-world track (raw data or compiled spline) into TrackMinimap geometry.
 */
export function buildRealTrackMinimapGeometry(
  source: RealWorldTrackData | CompiledRealWorldTrack
): MinimapTrackGeometry {
  const isCompiled = 'stations' in source;
  const rawPts = isCompiled ? source.stations : source.points;
  if (!rawPts || rawPts.length < 2) {
    return {
      points: [],
      startFinish: null,
      roadWidthM: 8,
      bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 },
    };
  }

  const maxSamples = 360;
  const step = Math.max(1, Math.floor(rawPts.length / maxSamples));
  const points: MinimapPoint[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let widthSum = 0;

  for (let i = 0; i < rawPts.length; i += step) {
    const p = rawPts[i];
    points.push({ x: p.x, z: p.z });
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    widthSum += p.widthM;
  }

  const last = rawPts[rawPts.length - 1];
  const prev = points[points.length - 1];
  if (Math.hypot(last.x - prev.x, last.z - prev.z) > 1) {
    points.push({ x: last.x, z: last.z });
    if (last.x < minX) minX = last.x;
    if (last.x > maxX) maxX = last.x;
    if (last.z < minZ) minZ = last.z;
    if (last.z > maxZ) maxZ = last.z;
  }

  const isClosed = isCompiled ? source.closedLoop : source.stats.isClosedLoop;
  if (isClosed && points.length >= 3) {
    points.push({ x: points[0].x, z: points[0].z });
  }

  const p0 = rawPts[0];
  const p1 = rawPts[Math.min(3, rawPts.length - 1)];
  let fx = p1.x - p0.x;
  let fz = p1.z - p0.z;
  const flen = Math.hypot(fx, fz) || 1;
  fx /= flen;
  fz /= flen;
  const rx = -fz;
  const rz = fx;

  const avgWidth = Math.max(4, widthSum / Math.max(1, points.length));
  const startFinish: MinimapStartFinish = {
    x: p0.x,
    z: p0.z,
    fx,
    fz,
    rx,
    rz,
    halfWidthM: Math.max(4, p0.widthM * 0.55),
  };

  const bounds: MinimapBounds = { minX, maxX, minZ, maxZ };
  return {
    points,
    startFinish,
    roadWidthM: avgWidth,
    bounds,
  };
}

/**
 * Builds checkpoints and progress nodes for a compiled real-world track so
 * Time Attack timing, lap counting, sector splits, and Ghost recording all work.
 */
export function buildRealTrackCheckpoints(
  compiled: CompiledRealWorldTrack
): TrackCheckpointsPlan {
  const stations = compiled.stations;
  const trackLayoutHash =
    compiled.source.layoutHash ?? computeRealTrackLayoutHash(compiled.source);
  const startGridPos = { ...compiled.spawnPose };

  if (stations.length < 2) {
    return {
      trackId: compiled.source.id,
      trackName: compiled.source.config.name,
      trackLayoutHash,
      isClosedCircuit: compiled.closedLoop,
      totalLengthM: compiled.totalLengthM,
      startGridPos,
      gates: [],
      progressNodes: [],
    };
  }

  const makeGate = (idx: number, stationIdx: number, isFinish: boolean): TrackCheckpointGate => {
    const clampedIdx = Math.max(0, Math.min(stations.length - 1, stationIdx));
    const st = stations[clampedIdx];
    const fLen = Math.hypot(st.tanX, st.tanZ) || 1;
    const fx = st.tanX / fLen;
    const fz = st.tanZ / fLen;
    const rx = -fz;
    const rz = fx;
    let insideSide: -1 | 1 | 0 = 0;
    if (!isFinish && stations.length >= 6) {
      const span = 4;
      const n = stations.length;
      const prevSt = compiled.closedLoop
        ? stations[(clampedIdx - span + n) % n]
        : stations[Math.max(0, clampedIdx - span)];
      const nextSt = compiled.closedLoop
        ? stations[(clampedIdx + span) % n]
        : stations[Math.min(n - 1, clampedIdx + span)];
      const crossTurn = prevSt.tanX * nextSt.tanZ - prevSt.tanZ * nextSt.tanX;
      if (crossTurn > 0.08) insideSide = 1;
      else if (crossTurn < -0.08) insideSide = -1;
    }
    return {
      index: idx,
      blockId: `rw_st_${stationIdx}`,
      x: st.x,
      y: st.y,
      z: st.z,
      fx,
      fz,
      rx,
      rz,
      halfWidthM: Math.max(5.5, st.halfW + 1.8),
      distanceM: st.arcM,
      isFinish,
      insideSide: isFinish ? undefined : insideSide,
    };
  };

  const totalLen = Math.max(10, compiled.totalLengthM);
  const targetSpacingM = Math.max(48, Math.min(120, totalLen / 10));
  const gates: TrackCheckpointGate[] = [];

  // Intermediate checkpoint gates spaced smoothly (plus tight corners)
  let lastArc = 0;
  let lastYaw = Math.atan2(stations[0].tanX, stations[0].tanZ);
  for (let i = 1; i < stations.length - 1; i++) {
    const st = stations[i];
    if (st.arcM < 32 || totalLen - st.arcM < 32) continue;
    const yaw = Math.atan2(st.tanX, st.tanZ);
    const turn = Math.abs(wrapAngleRad(yaw - lastYaw));
    const arcDelta = st.arcM - lastArc;
    if (arcDelta >= targetSpacingM || (arcDelta >= 38 && turn >= 0.72)) {
      gates.push(makeGate(gates.length, i, false));
      lastArc = st.arcM;
      lastYaw = yaw;
    }
  }

  // Final gate: close at station 0 for loops, or near end for point-to-point stages
  if (compiled.closedLoop) {
    gates.push(makeGate(gates.length, 0, true));
  } else {
    const finishIdx = Math.max(1, stations.length - 2);
    const finishGate = makeGate(gates.length, finishIdx, true);
    gates.push(finishGate);
  }

  const nodeStep = Math.max(1, Math.floor(stations.length / 180));
  const progressNodes: TrackProgressNode[] = [];
  for (let i = 0; i < stations.length; i += nodeStep) {
    const st = stations[i];
    progressNodes.push({ x: st.x, y: st.y, z: st.z, distanceM: st.arcM });
  }
  const endSt = stations[stations.length - 1];
  if (progressNodes.length === 0 || progressNodes[progressNodes.length - 1].distanceM < endSt.arcM - 1) {
    progressNodes.push({ x: endSt.x, y: endSt.y, z: endSt.z, distanceM: endSt.arcM });
  }

  return {
    trackId: compiled.source.id,
    trackName: compiled.source.config.name,
    trackLayoutHash,
    isClosedCircuit: compiled.closedLoop,
    totalLengthM: compiled.totalLengthM,
    startGridPos,
    gates,
    progressNodes,
  };
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function sampleStationIndexByArc(
  compiled: CompiledRealWorldTrack,
  targetArcM: number
): number | null {
  const stations = compiled.stations;
  const n = stations.length;
  if (n < 2) return null;
  const totalLen = Math.max(1, compiled.totalLengthM);
  let arc = targetArcM;
  if (compiled.closedLoop) {
    arc = ((arc % totalLen) + totalLen) % totalLen;
  } else if (arc < 0 || arc > totalLen) {
    return null;
  }

  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stations[mid].arcM < arc) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function classifyCurve(absAngleDeg: number): {
  severity: number;
  gradeLabel: string;
  urgency: RallyPaceUrgency;
} {
  if (absAngleDeg >= 105) {
    return { severity: 1, gradeLabel: '1 Tornante', urgency: 'danger' };
  }
  if (absAngleDeg >= 62) {
    return { severity: 2, gradeLabel: '2 Stretta', urgency: 'danger' };
  }
  if (absAngleDeg >= 42) {
    return { severity: 3, gradeLabel: '3 Media', urgency: 'warn' };
  }
  if (absAngleDeg >= 24) {
    return { severity: 4, gradeLabel: '4 Veloce', urgency: 'warn' };
  }
  if (absAngleDeg >= 12) {
    return { severity: 5, gradeLabel: '5 Larga', urgency: 'info' };
  }
  return { severity: 6, gradeLabel: '6 Leggera', urgency: 'calm' };
}

/**
 * Computes a WRC-style Rally pace note by scanning spline curvature and slope
 * 80–140m ahead of the car along its current driving direction.
 */
export function computeRallyPaceNoteAtStation(
  compiled: CompiledRealWorldTrack,
  stationIdx: number,
  isForward: boolean
): RallyPaceNote | null {
  const stations = compiled.stations;
  if (stations.length < 4) return null;
  const clampedIdx = Math.max(0, Math.min(stations.length - 1, stationIdx));
  const dirSign = isForward ? 1 : -1;
  const currentArc = stations[clampedIdx].arcM;

  let bestTurnAbsDeg = 0;
  let bestTurnSignedDeg = 0;
  let bestTurnDistM = 100;
  let maxAbsSlopePct = 0;
  let dominantSlopePct = 0;

  for (let d = 80; d <= 140; d += 10) {
    const centerIdx = sampleStationIndexByArc(compiled, currentArc + dirSign * d);
    const backIdx = sampleStationIndexByArc(compiled, currentArc + dirSign * (d - 18));
    const aheadIdx = sampleStationIndexByArc(compiled, currentArc + dirSign * (d + 18));
    if (centerIdx === null || backIdx === null || aheadIdx === null) continue;

    const sBack = stations[backIdx];
    const sCenter = stations[centerIdx];
    const sAhead = stations[aheadIdx];

    const h1x = (sCenter.x - sBack.x) * 1;
    const h1z = (sCenter.z - sBack.z) * 1;
    const h2x = (sAhead.x - sCenter.x) * 1;
    const h2z = (sAhead.z - sCenter.z) * 1;
    const len1 = Math.hypot(h1x, h1z);
    const len2 = Math.hypot(h2x, h2z);
    if (len1 > 1.5 && len2 > 1.5) {
      // Cross product Y in right-handed XZ (forward -Z, right +X):
      // cross = h1x * h2z - h1z * h2x; >0 = turning right, <0 = turning left
      const cross = h1x * h2z - h1z * h2x;
      const dot = h1x * h2x + h1z * h2z;
      const signedDeg = (Math.atan2(cross, dot) * 180) / Math.PI;
      const absDeg = Math.abs(signedDeg);
      if (absDeg > bestTurnAbsDeg) {
        bestTurnAbsDeg = absDeg;
        bestTurnSignedDeg = signedDeg;
        bestTurnDistM = d;
      }
    }

    const horizDist = Math.hypot(sAhead.x - sBack.x, sAhead.z - sBack.z);
    if (horizDist > 4) {
      const slopePct = ((sAhead.y - sBack.y) / horizDist) * 100;
      if (Math.abs(slopePct) > maxAbsSlopePct) {
        maxAbsSlopePct = Math.abs(slopePct);
        dominantSlopePct = slopePct;
      }
    }
  }

  const slopeRounded = Math.round(dominantSlopePct);
  const slopeAbs = Math.abs(slopeRounded);
  const slopeText =
    slopeAbs >= 4
      ? `${slopeRounded > 0 ? 'Salita' : 'Discesa'} ${slopeAbs}%`
      : null;

  if (bestTurnAbsDeg < 10) {
    const fullText = slopeText
      ? `Tra 100m: Dritto · ${slopeText}`
      : 'Tra 100m: Dritto';
    const compactText = slopeText
      ? `100m Dritto · ${slopeRounded > 0 ? '+' : ''}${slopeRounded}%`
      : '100m Dritto';
    return {
      distanceM: 100,
      direction: 'straight',
      severity: 0,
      gradeLabel: 'Dritto',
      slopePct: slopeRounded,
      slopeText,
      fullText,
      compactText,
      urgency: slopeAbs >= 8 ? 'warn' : 'calm',
    };
  }

  const direction: 'left' | 'right' = bestTurnSignedDeg >= 0 ? 'right' : 'left';
  const dirLabel = direction === 'right' ? 'Destra' : 'Sinistra';
  const dirShort = direction === 'right' ? 'Dx' : 'Sx';
  const { severity, gradeLabel, urgency } = classifyCurve(bestTurnAbsDeg);

  const fullText = slopeText
    ? `Tra ${bestTurnDistM}m: ${dirLabel} ${gradeLabel} · ${slopeText}`
    : `Tra ${bestTurnDistM}m: ${dirLabel} ${gradeLabel}`;
  const compactText = slopeText
    ? `${bestTurnDistM}m ${dirShort} ${severity} · ${slopeRounded > 0 ? '+' : ''}${slopeRounded}%`
    : `${bestTurnDistM}m ${dirShort} ${severity}`;

  return {
    distanceM: bestTurnDistM,
    direction,
    severity,
    gradeLabel,
    slopePct: slopeRounded,
    slopeText,
    fullText,
    compactText,
    urgency,
  };
}

/**
 * Looks up the nearest track station, travel direction, current street name
 * (borrowing the nearest named neighbor within 4 stations if unnamed), and Rally pace note.
 */
export function queryRealTrackNavigationAt(
  compiled: CompiledRealWorldTrack,
  x: number,
  z: number,
  yawRad: number
): RealTrackNavSnapshot | null {
  const stations = compiled.stations;
  if (!stations || stations.length < 2) return null;

  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < stations.length; i++) {
    const dx = stations[i].x - x;
    const dz = stations[i].z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  const st = stations[bestIdx];
  let streetName: string | null = st.streetName?.trim() || null;
  if (!streetName) {
    for (let offset = 1; offset <= 4; offset++) {
      const prev = bestIdx - offset >= 0 ? stations[bestIdx - offset].streetName?.trim() : '';
      if (prev) {
        streetName = prev;
        break;
      }
      const next =
        bestIdx + offset < stations.length
          ? stations[bestIdx + offset].streetName?.trim()
          : '';
      if (next) {
        streetName = next;
        break;
      }
    }
  }

  // Forward vector from Three.js car yaw (yaw=0 -> facing -Z)
  const carFx = -Math.sin(yawRad);
  const carFz = -Math.cos(yawRad);
  const dot = carFx * st.tanX + carFz * st.tanZ;
  const isForward = dot >= 0;

  return {
    streetName,
    pacenote: computeRallyPaceNoteAtStation(compiled, bestIdx, isForward),
    stationIndex: bestIdx,
    arcM: st.arcM,
  };
}
