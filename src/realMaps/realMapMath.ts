import type {
  RealMapSurfacePreference,
  RealMapWidthMode,
  RealWorldBuildingPolygon,
  RealWorldTrackPoint,
  RealWorldTrackStats,
  RealWorldWeatherData,
} from './types';

const EARTH_RADIUS_M = 6378137;

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat * 0.5) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon * 0.5) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Bearing in degrees clockwise from true North (0 = North, 90 = East).
 */
export function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
  const x =
    Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
    Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Equirectangular local tangent-plane projection in meters relative to (originLat, originLon):
 * +X = East, -Z = North (matching Three.js right-handed space where yaw=0 faces -Z North).
 */
export function latLonToLocalXZ(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number
): { x: number; z: number } {
  const toRad = Math.PI / 180;
  const cosLat = Math.max(0.1, Math.cos(originLat * toRad));
  const x = (lon - originLon) * toRad * EARTH_RADIUS_M * cosLat;
  const z = -(lat - originLat) * toRad * EARTH_RADIUS_M;
  return { x, z };
}

export function lonLatToTileXY(
  lon: number,
  lat: number,
  zoom: number
): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

export function tilePixelToLatLon(
  tx: number,
  ty: number,
  zoom: number,
  extent: number,
  px: number,
  py: number
): { lat: number; lon: number } {
  const n = Math.pow(2, zoom);
  const xNorm = (tx + px / extent) / n;
  const yNorm = (ty + py / extent) / n;
  const lon = xNorm * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * yNorm)));
  const lat = (latRad * 180) / Math.PI;
  return { lat, lon };
}

export function listTilesForRouteBBox(
  coords: Array<{ lat: number; lon: number }>,
  padDeg: number = 0.0022,
  zoom: number = 14,
  maxTiles: number = 36
): Array<{ z: number; x: number; y: number }> {
  if (coords.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const c of coords) {
    if (c.lat < minLat) minLat = c.lat;
    if (c.lat > maxLat) maxLat = c.lat;
    if (c.lon < minLon) minLon = c.lon;
    if (c.lon > maxLon) maxLon = c.lon;
  }
  const nw = lonLatToTileXY(minLon - padDeg, maxLat + padDeg, zoom);
  const se = lonLatToTileXY(maxLon + padDeg, minLat - padDeg, zoom);

  const tiles: Array<{ z: number; x: number; y: number }> = [];
  for (let x = nw.x; x <= se.x; x++) {
    for (let y = nw.y; y <= se.y; y++) {
      tiles.push({ z: zoom, x, y });
      if (tiles.length >= maxTiles) return tiles;
    }
  }
  return tiles;
}

/**
 * Decodes Google/Valhalla encoded polyline (precision 1e6 by default, or 1e5 for OSRM polyline5).
 */
export function decodePolyline(
  encoded: string,
  precision: number = 6
): Array<{ lat: number; lon: number }> {
  const coords: Array<{ lat: number; lon: number }> = [];
  const factor = Math.pow(10, precision);
  let index = 0;
  let lat = 0;
  let lon = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLon = result & 1 ? ~(result >> 1) : result >> 1;
    lon += dLon;

    coords.push({ lat: lat / factor, lon: lon / factor });
  }
  return coords;
}

/**
 * Estimates comfortable drivable road width in meters from OSM road class & lane count,
 * applying >= 1.35x scaling with 8.5m absolute floor and 10-13m main avenues.
 */
export function estimateRoadWidthM(params: {
  roadClass: string;
  roadUse: string;
  laneCount: number;
  widthMode: RealMapWidthMode;
  fixedWidthM: number;
}): { rawWidthM: number; scaledWidthM: number } {
  const rc = params.roadClass.toLowerCase();
  const use = params.roadUse.toLowerCase();
  const lanes = Math.max(1, Math.min(8, Math.round(params.laneCount || 2)));

  let rawWidthM = 6.0;
  if (rc === 'motorway' || rc === 'trunk') {
    rawWidthM = Math.max(7.2, lanes * 3.75);
  } else if (rc === 'primary') {
    rawWidthM = Math.max(6.8, lanes * 3.5);
  } else if (rc === 'secondary') {
    rawWidthM = Math.max(6.4, lanes * 3.25);
  } else if (rc === 'tertiary') {
    rawWidthM = Math.max(5.8, lanes * 3.0);
  } else if (use === 'track' || rc === 'service_other') {
    rawWidthM = lanes <= 1 ? 4.6 : lanes * 2.85;
  } else {
    // residential / unclassified / living_street
    rawWidthM = lanes <= 1 ? 5.0 : lanes * 2.95;
  }

  if (params.widthMode === 'fixed') {
    const fixed = Math.max(
      8.5,
      Math.min(24, Number.isFinite(params.fixedWidthM) ? params.fixedWidthM : 11)
    );
    return {
      rawWidthM: Number(rawWidthM.toFixed(2)),
      scaledWidthM: Number(fixed.toFixed(2)),
    };
  }

  const isMainAvenue =
    rc === 'motorway' || rc === 'trunk' || rc === 'primary' || rc === 'secondary';
  const scaled = isMainAvenue
    ? Math.max(10.2, Math.min(13.0, rawWidthM * 1.42))
    : Math.max(8.5, Math.min(11.5, rawWidthM * 1.38));

  return {
    rawWidthM: Number(rawWidthM.toFixed(2)),
    scaledWidthM: Number(scaled.toFixed(2)),
  };
}

/**
 * Classifies OSM road surface + use into asphalt vs dirt/gravel.
 */
export function classifyRealRoadSurface(params: {
  osmSurface: string;
  roadUse: string;
  roadClass: string;
  preference: RealMapSurfacePreference;
}): 'dry_asphalt' | 'dirt_mud' | 'gravel' {
  if (params.preference === 'asphalt') return 'dry_asphalt';
  if (params.preference === 'dirt') return 'dirt_mud';

  const s = params.osmSurface.trim().toLowerCase();
  const use = params.roadUse.trim().toLowerCase();

  if (
    s === 'compacted' ||
    s === 'gravel' ||
    s === 'fine_gravel' ||
    s === 'pebblestone'
  ) {
    return 'gravel';
  }
  if (
    use === 'track' ||
    s === 'dirt' ||
    s === 'unpaved' ||
    s === 'earth' ||
    s === 'ground' ||
    s === 'mud' ||
    s === 'sand' ||
    s === 'grass' ||
    s === 'impassable'
  ) {
    return 'dirt_mud';
  }
  return 'dry_asphalt';
}

/**
 * Multi-pass Gaussian smoothing + slope-change (V-kink) limiter along route arc length
 * to completely eliminate DEM steps and sudden vertical elbows while keeping real climbs intact.
 */
export function smoothElevations(
  rawElevations: number[],
  coords: Array<{ lat: number; lon: number }>,
  closedLoop: boolean
): number[] {
  const n = rawElevations.length;
  if (n <= 2) return [...rawElevations];

  const arcM: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    arcM[i] =
      arcM[i - 1] +
      Math.max(0.5, haversineDistanceM(coords[i - 1].lat, coords[i - 1].lon, coords[i].lat, coords[i].lon));
  }
  const closingGapM = closedLoop
    ? Math.max(0.5, haversineDistanceM(coords[n - 1].lat, coords[n - 1].lon, coords[0].lat, coords[0].lon))
    : 0;
  const totalArc = arcM[n - 1] + closingGapM;

  // Estimate gentle endpoint slopes on open routes so smoothing never droops/flattens climbs at start/end
  const startSpanM = Math.max(1, arcM[Math.min(n - 1, 2)] - arcM[0]);
  const startSlope =
    !closedLoop && n >= 3
      ? (rawElevations[Math.min(n - 1, 2)] - rawElevations[0]) / startSpanM
      : 0;
  const endSpanIdx = Math.max(0, n - 3);
  const endSpanM = Math.max(1, arcM[n - 1] - arcM[endSpanIdx]);
  const endSlope =
    !closedLoop && n >= 3 ? (rawElevations[n - 1] - rawElevations[endSpanIdx]) / endSpanM : 0;

  const gaussianArcPass = (input: number[], sigmaM: number): number[] => {
    // Sample piecewise-linear curve onto a uniform arc-length grid (~10m step) so long straight
    // segments (e.g. 135m between two Valhalla vertices) never decouple neighbors into vertical steps.
    const stepM = Math.max(4, Math.min(12, totalArc / 120));
    const sampleCount = closedLoop
      ? Math.max(4, Math.min(1200, Math.round(totalArc / stepM)))
      : Math.max(4, Math.min(1200, Math.round(totalArc / stepM) + 1));
    const gridStep = closedLoop ? totalArc / sampleCount : totalArc / (sampleCount - 1);
    const gridVals = new Array<number>(sampleCount);

    let seg = 0;
    for (let g = 0; g < sampleCount; g++) {
      const s = g * gridStep;
      if (closedLoop && s >= arcM[n - 1]) {
        const t = closingGapM > 1e-4 ? (s - arcM[n - 1]) / closingGapM : 0;
        gridVals[g] = input[n - 1] + (input[0] - input[n - 1]) * Math.max(0, Math.min(1, t));
      } else {
        while (seg < n - 2 && arcM[seg + 1] < s) seg++;
        const ds = Math.max(1e-4, arcM[seg + 1] - arcM[seg]);
        const t = Math.max(0, Math.min(1, (s - arcM[seg]) / ds));
        gridVals[g] = input[seg] + (input[seg + 1] - input[seg]) * t;
      }
    }

    const radiusIdx = Math.max(1, Math.ceil((sigmaM * 2.8) / gridStep));
    const smoothedGrid = new Array<number>(sampleCount);
    const twoSigmaSq = 2 * sigmaM * sigmaM;

    for (let g = 0; g < sampleCount; g++) {
      let sumW = 0;
      let sumVal = 0;
      for (let off = -radiusIdx; off <= radiusIdx; off++) {
        const d = off * gridStep;
        const w = Math.exp(-(d * d) / twoSigmaSq);
        const k = g + off;
        let val: number;
        if (closedLoop) {
          val = gridVals[((k % sampleCount) + sampleCount) % sampleCount];
        } else if (k < 0) {
          val = gridVals[0] + startSlope * (k * gridStep);
        } else if (k >= sampleCount) {
          val = gridVals[sampleCount - 1] + endSlope * ((k - (sampleCount - 1)) * gridStep);
        } else {
          val = gridVals[k];
        }
        sumW += w;
        sumVal += val * w;
      }
      smoothedGrid[g] = sumW > 0 ? sumVal / sumW : gridVals[g];
    }

    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const f = arcM[i] / gridStep;
      if (closedLoop) {
        const i0 = ((Math.floor(f) % sampleCount) + sampleCount) % sampleCount;
        const i1 = (i0 + 1) % sampleCount;
        const frac = f - Math.floor(f);
        out[i] = smoothedGrid[i0] + (smoothedGrid[i1] - smoothedGrid[i0]) * frac;
      } else {
        const clamped = Math.max(0, Math.min(sampleCount - 1, f));
        const i0 = Math.floor(clamped);
        const i1 = Math.min(sampleCount - 1, i0 + 1);
        const frac = clamped - i0;
        out[i] = smoothedGrid[i0] + (smoothedGrid[i1] - smoothedGrid[i0]) * frac;
      }
    }
    return out;
  };

  let cur = [...rawElevations];

  // 1. 5 strong uniform-arc Gaussian smoothing passes (erases 30m/90m DEM cliff stair-steps cleanly)
  const sigmas = [28, 36, 44, 36, 28];
  for (let p = 0; p < sigmas.length; p++) {
    cur = gaussianArcPass(cur, sigmas[p]);
  }

  // 2. Global bidirectional grade envelope (<= 15.5%) + multi-iteration V-kink curvature limiter
  const MAX_GRADE = 0.155;
  const MAX_GRADE_DELTA_PER_M = 0.0028;

  const enforceBidirectionalGrade = (arr: number[]): number[] => {
    const fwd = [...arr];
    const loops = closedLoop ? 2 : 1;
    for (let lp = 0; lp < loops; lp++) {
      for (let i = 1; i < n; i++) {
        const ds = Math.max(0.5, arcM[i] - arcM[i - 1]);
        const lo = fwd[i - 1] - MAX_GRADE * ds;
        const hi = fwd[i - 1] + MAX_GRADE * ds;
        if (fwd[i] < lo) fwd[i] = lo;
        else if (fwd[i] > hi) fwd[i] = hi;
      }
      if (closedLoop && closingGapM > 0.5) {
        const lo = fwd[n - 1] - MAX_GRADE * closingGapM;
        const hi = fwd[n - 1] + MAX_GRADE * closingGapM;
        if (fwd[0] < lo) fwd[0] = lo;
        else if (fwd[0] > hi) fwd[0] = hi;
      }
    }

    const bwd = [...arr];
    for (let lp = 0; lp < loops; lp++) {
      for (let i = n - 2; i >= 0; i--) {
        const ds = Math.max(0.5, arcM[i + 1] - arcM[i]);
        const lo = bwd[i + 1] - MAX_GRADE * ds;
        const hi = bwd[i + 1] + MAX_GRADE * ds;
        if (bwd[i] < lo) bwd[i] = lo;
        else if (bwd[i] > hi) bwd[i] = hi;
      }
      if (closedLoop && closingGapM > 0.5) {
        const lo = bwd[0] - MAX_GRADE * closingGapM;
        const hi = bwd[0] + MAX_GRADE * closingGapM;
        if (bwd[n - 1] < lo) bwd[n - 1] = lo;
        else if (bwd[n - 1] > hi) bwd[n - 1] = hi;
      }
    }

    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      out[i] = 0.5 * (fwd[i] + bwd[i]);
    }
    return out;
  };

  for (let outer = 0; outer < 3; outer++) {
    cur = enforceBidirectionalGrade(cur);
    for (let iter = 0; iter < 8; iter++) {
      const next = [...cur];
      const startIdx = closedLoop ? 0 : 1;
      const endIdx = closedLoop ? n : n - 1;
      for (let i = startIdx; i < endIdx; i++) {
        const prevIdx = (i - 1 + n) % n;
        const nextIdx = (i + 1) % n;
        const dsPrev = closedLoop && i === 0 ? closingGapM : Math.max(0.5, arcM[i] - arcM[prevIdx]);
        const dsNext =
          closedLoop && i === n - 1 ? closingGapM : Math.max(0.5, arcM[nextIdx] - arcM[i]);

        const sPrev = (cur[i] - cur[prevIdx]) / dsPrev;
        const sNext = (cur[nextIdx] - cur[i]) / dsNext;
        const maxDelta = MAX_GRADE_DELTA_PER_M * ((dsPrev + dsNext) * 0.5);
        if (Math.abs(sNext - sPrev) > maxDelta) {
          const clampedTarget =
            (cur[prevIdx] * dsNext + cur[nextIdx] * dsPrev) / Math.max(0.5, dsPrev + dsNext);
          next[i] = cur[i] * 0.3 + clampedTarget * 0.7;
        }
      }
      cur = next;
    }
  }

  // 3. Final C2 polish pass + strict final grade safety check (zero cliff edges left)
  cur = gaussianArcPass(cur, 22);
  cur = enforceBidirectionalGrade(cur);
  cur = gaussianArcPass(cur, 14);
  cur = enforceBidirectionalGrade(cur);
  return cur;
}

/**
 * Detects U-turn backtracking (e.g. a one-way street forcing a 180° reverse along the same road).
 */
export function detectRouteBacktracking(coords: Array<{ lat: number; lon: number }>): {
  hasBacktrack: boolean;
  backtrackIndices: number[];
} {
  const backtrackIndices: number[] = [];
  if (coords.length < 4) return { hasBacktrack: false, backtrackIndices };

  for (let i = 1; i < coords.length - 1; i++) {
    const d1 = haversineDistanceM(coords[i - 1].lat, coords[i - 1].lon, coords[i].lat, coords[i].lon);
    const d2 = haversineDistanceM(coords[i].lat, coords[i].lon, coords[i + 1].lat, coords[i + 1].lon);
    if (d1 < 6 || d2 < 6) continue;
    const b1 = computeBearingDeg(coords[i - 1].lat, coords[i - 1].lon, coords[i].lat, coords[i].lon);
    const b2 = computeBearingDeg(coords[i].lat, coords[i].lon, coords[i + 1].lat, coords[i + 1].lon);
    let diff = Math.abs(b2 - b1);
    if (diff > 180) diff = 360 - diff;
    if (diff >= 166) {
      backtrackIndices.push(i);
    }
  }

  return {
    hasBacktrack: backtrackIndices.length > 0,
    backtrackIndices,
  };
}

/**
 * Cleans an ordered list of 2D XZ points before building a centripetal CatmullRomCurve3:
 * 1) drops consecutive vertices closer than minSpacingM (default 5.0m),
 * 2) removes local micro-zigzags / reversals where turn angle > maxTurnDeg (default 145deg),
 * preventing spline loops, cusps, and bow-tie twists.
 * Returns the surviving indices from the original array.
 */
export function cleanRealRouteProjectedIndices(
  points: ReadonlyArray<{ x: number; z: number }>,
  closedLoop: boolean,
  minSpacingM: number = 5.0,
  maxTurnDeg: number = 145
): number[] {
  const n = points.length;
  if (n <= 2) return points.map((_, i) => i);

  // Pass 1: Enforce >= minSpacingM consecutive spacing
  let indices: number[] = [0];
  for (let i = 1; i < n; i++) {
    const prev = points[indices[indices.length - 1]];
    const cur = points[i];
    const dist = Math.hypot(cur.x - prev.x, cur.z - prev.z);
    const isLast = i === n - 1;
    if (dist >= minSpacingM) {
      indices.push(i);
    } else if (!closedLoop && isLast && indices.length >= 2) {
      // Preserve true open-route endpoint without keeping a < minSpacingM stub
      const prev2 = points[indices[indices.length - 2]];
      if (Math.hypot(cur.x - prev2.x, cur.z - prev2.z) >= minSpacingM * 0.6) {
        indices[indices.length - 1] = i;
      }
    }
  }

  // Drop closing duplicate in closed loop if within minSpacingM of start point
  if (closedLoop && indices.length >= 4) {
    const first = points[indices[0]];
    const last = points[indices[indices.length - 1]];
    if (Math.hypot(last.x - first.x, last.z - first.z) < minSpacingM) {
      indices.pop();
    }
  }

  if (indices.length <= 3) return indices;

  // Pass 2: Prune sharp local micro-zigzags / reversal spikes (> maxTurnDeg)
  const cosLimit = Math.cos((maxTurnDeg * Math.PI) / 180);
  const minKeep = closedLoop ? 4 : 3;

  for (let pass = 0; pass < 4; pass++) {
    if (indices.length <= minKeep) break;
    let removedAny = false;
    const next: number[] = [];
    const len = indices.length;

    for (let k = 0; k < len; k++) {
      if (!closedLoop && (k === 0 || k === len - 1)) {
        next.push(indices[k]);
        continue;
      }
      if (indices.length - (k - next.length) <= minKeep) {
        next.push(indices[k]);
        continue;
      }
      const prevIdx =
        next.length > 0
          ? next[next.length - 1]
          : closedLoop
            ? indices[len - 1]
            : indices[0];
      const nextIdx = k + 1 < len ? indices[k + 1] : indices[0];

      const a = points[prevIdx];
      const b = points[indices[k]];
      const c = points[nextIdx];

      const v1x = b.x - a.x;
      const v1z = b.z - a.z;
      const v2x = c.x - b.x;
      const v2z = c.z - b.z;
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);

      if (l1 < 1e-4 || l2 < 1e-4) {
        removedAny = true;
        continue;
      }

      const cosTheta = (v1x * v2x + v1z * v2z) / (l1 * l2);
      if (cosTheta < cosLimit) {
        // Check for 2-vertex Z-backtrack (cur & next both reverse > maxTurnDeg): keep whichever sits closer to chord prev->next2
        const next2Idx = k + 2 < len ? indices[k + 2] : closedLoop ? indices[(k + 2) % len] : -1;
        if (next2Idx >= 0 && next2Idx !== prevIdx && k + 1 < len) {
          const d = points[next2Idx];
          const v3x = d.x - c.x;
          const v3z = d.z - c.z;
          const l3 = Math.hypot(v3x, v3z);
          if (l3 > 1e-4) {
            const cosNext = (v2x * v3x + v2z * v3z) / (l2 * l3);
            if (cosNext < cosLimit) {
              const chordX = d.x - a.x;
              const chordZ = d.z - a.z;
              const chordLen = Math.hypot(chordX, chordZ);
              if (chordLen > 1e-4) {
                const distB = Math.abs((b.x - a.x) * chordZ - (b.z - a.z) * chordX) / chordLen;
                const distC = Math.abs((c.x - a.x) * chordZ - (c.z - a.z) * chordX) / chordLen;
                if (distB <= distC) {
                  // Keep b (cur), keep loop moving so c (next) gets dropped on next iteration
                  next.push(indices[k]);
                  continue;
                }
              }
            }
          }
        }
        removedAny = true;
        continue;
      }
      next.push(indices[k]);
    }

    indices = next;
    if (!removedAny) break;

    // Re-enforce minSpacingM after vertex removal
    if (indices.length > minKeep) {
      const respaced: number[] = [indices[0]];
      for (let k = 1; k < indices.length; k++) {
        const prev = points[respaced[respaced.length - 1]];
        const cur = points[indices[k]];
        if (
          Math.hypot(cur.x - prev.x, cur.z - prev.z) >= minSpacingM ||
          (!closedLoop && k === indices.length - 1)
        ) {
          respaced.push(indices[k]);
        }
      }
      indices = respaced;
    }
  }

  return indices;
}

/**
 * Cleans extracted GPS route coordinates before trace matching / elevation sampling / spline building.
 */
export function cleanRealRouteLatLonPoints<T extends { lat: number; lon: number }>(
  coords: ReadonlyArray<T>,
  closedLoop: boolean,
  minSpacingM: number = 5.0,
  maxTurnDeg: number = 145
): T[] {
  if (coords.length <= 2) return [...coords];
  const originLat = coords[0].lat;
  const originLon = coords[0].lon;
  const projected = coords.map((c) => latLonToLocalXZ(c.lat, c.lon, originLat, originLon));
  const keepIndices = cleanRealRouteProjectedIndices(
    projected,
    closedLoop,
    minSpacingM,
    maxTurnDeg
  );
  return keepIndices.map((idx) => coords[idx]);
}

/**
 * Removes short micro-detour U-turns into side parking aisles or service roads:
 * if a route excursion of arc length < maxDetourArcM (default 65m) returns within
 * returnDistM (default 12m) of where it left while making a > minReversalDeg turn,
 * AND the surrounding main road continues forward rather than reversing 180 deg
 * (protecting genuine mountain switchbacks/hairpins), excises intermediate detour vertices.
 */
export function removeServiceRoadUTurnDetours<T extends { lat: number; lon: number }>(
  coords: ReadonlyArray<T>,
  closedLoop: boolean,
  maxDetourArcM: number = 65,
  returnDistM: number = 12,
  minReversalDeg: number = 140
): T[] {
  if (coords.length < 4) return [...coords];

  const originLat = coords[0].lat;
  const originLon = coords[0].lon;
  const pts = coords.map((c) => latLonToLocalXZ(c.lat, c.lon, originLat, originLon));
  let indices = coords.map((_, i) => i);
  const cosReversalLimit = Math.cos((minReversalDeg * Math.PI) / 180);

  for (let pass = 0; pass < 4; pass++) {
    const len = indices.length;
    if (len < 4) break;

    const cumArc = new Float64Array(len);
    for (let k = 1; k < len; k++) {
      const a = pts[indices[k - 1]];
      const b = pts[indices[k]];
      cumArc[k] = cumArc[k - 1] + Math.hypot(b.x - a.x, b.z - a.z);
    }
    const totalArc = cumArc[len - 1];
    if (totalArc < maxDetourArcM * 1.2) break;

    let cutStart = -1;
    let cutEnd = -1;

    for (let i = 0; i < len - 2; i++) {
      const pi = pts[indices[i]];
      let bestJ = -1;

      for (let j = i + 2; j < len; j++) {
        const arc = cumArc[j] - cumArc[i];
        if (arc >= maxDetourArcM) break;
        if (closedLoop && i === 0 && j >= len - 2) continue;
        if (len - (j - i - 1) < (closedLoop ? 4 : 3)) continue;

        const pj = pts[indices[j]];
        const chordDist = Math.hypot(pj.x - pi.x, pj.z - pi.z);
        if (chordDist <= returnDistM) {
          bestJ = j;
        }
      }

      if (bestJ < 0) continue;

      // Verify sharp reversal (> minReversalDeg) inside the [i..bestJ] excursion
      let hasSharpReversal = false;
      const segDirs: Array<{ ux: number; uz: number }> = [];
      for (let k = i; k < bestJ; k++) {
        const a = pts[indices[k]];
        const b = pts[indices[k + 1]];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dLen = Math.hypot(dx, dz);
        if (dLen >= 0.5) {
          segDirs.push({ ux: dx / dLen, uz: dz / dLen });
        }
      }
      for (let a = 0; a < segDirs.length && !hasSharpReversal; a++) {
        for (let b = a + 1; b < segDirs.length; b++) {
          const dot = segDirs[a].ux * segDirs[b].ux + segDirs[a].uz * segDirs[b].uz;
          if (dot < cosReversalLimit) {
            hasSharpReversal = true;
            break;
          }
        }
      }
      if (!hasSharpReversal) continue;

      // Ensure peak lateral/radial excursion >= 2.5m so tiny GPS jitter isn't flagged unless U-turn
      const pj = pts[indices[bestJ]];
      const midX = (pi.x + pj.x) * 0.5;
      const midZ = (pi.z + pj.z) * 0.5;
      let maxExcursion = 0;
      for (let k = i + 1; k < bestJ; k++) {
        const pk = pts[indices[k]];
        const d = Math.hypot(pk.x - midX, pk.z - midZ);
        if (d > maxExcursion) maxExcursion = d;
      }
      if (maxExcursion < 2.5) continue;

      // Protect genuine mountain switchbacks / hairpins:
      // On a true hairpin, main road incoming vector (before i) and outgoing vector (after bestJ)
      // point in opposite directions (cos < -0.25). On a service/parking spur, the road continues forward.
      let pBackIdx = i;
      while (pBackIdx > 0 && cumArc[i] - cumArc[pBackIdx] < 14) {
        pBackIdx--;
      }
      let pFwdIdx = bestJ;
      while (pFwdIdx < len - 1 && cumArc[pFwdIdx] - cumArc[bestJ] < 14) {
        pFwdIdx++;
      }

      if (pBackIdx < i && pFwdIdx > bestJ) {
        const pBack = pts[indices[pBackIdx]];
        const pFwd = pts[indices[pFwdIdx]];
        const bx = pi.x - pBack.x;
        const bz = pi.z - pBack.z;
        const ax = pFwd.x - pj.x;
        const az = pFwd.z - pj.z;
        const bLen = Math.hypot(bx, bz);
        const aLen = Math.hypot(ax, az);
        if (bLen >= 4 && aLen >= 4) {
          const cosMain = (bx * ax + bz * az) / (bLen * aLen);
          if (cosMain < -0.25) {
            continue;
          }
        }
      }

      cutStart = i;
      cutEnd = bestJ;
      break;
    }

    if (cutStart < 0) break;
    indices = [...indices.slice(0, cutStart + 1), ...indices.slice(cutEnd)];
  }

  return indices.map((idx) => coords[idx]);
}

export function pointToSegmentDistSqXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

/**
 * Filters out buildings whose vertices or centroid fall inside the road footprint + clearance margin.
 */
export function isBuildingClearOfRoute(
  building: Pick<RealWorldBuildingPolygon, 'pointsXZ' | 'centroidX' | 'centroidZ'>,
  routePoints: Array<{ x: number; z: number; widthM: number }>,
  extraClearanceM: number = 1.6
): boolean {
  if (routePoints.length < 2 || building.pointsXZ.length < 3) return false;

  const testPts = [
    { x: building.centroidX, z: building.centroidZ },
    ...building.pointsXZ,
  ];

  // Quick coarse bounding box check + exact segment distance
  for (let i = 0; i < routePoints.length - 1; i++) {
    const a = routePoints[i];
    const b = routePoints[i + 1];
    const halfW = Math.max(a.widthM, b.widthM) * 0.5 + extraClearanceM;
    const limitSq = halfW * halfW;

    const minSegX = Math.min(a.x, b.x) - halfW;
    const maxSegX = Math.max(a.x, b.x) + halfW;
    const minSegZ = Math.min(a.z, b.z) - halfW;
    const maxSegZ = Math.max(a.z, b.z) + halfW;

    for (let k = 0; k < testPts.length; k++) {
      const p = testPts[k];
      if (p.x < minSegX || p.x > maxSegX || p.z < minSegZ || p.z > maxSegZ) continue;
      if (pointToSegmentDistSqXZ(p.x, p.z, a.x, a.z, b.x, b.z) < limitSq) {
        return false;
      }
    }
  }
  return true;
}

export function mapOpenMeteoWmoCodeToWeather(code: number): {
  weather: RealWorldWeatherData['weather'];
  weatherLabel: string;
} {
  if (code === 0 || code === 1) return { weather: 'sunny', weatherLabel: 'Soleggiato' };
  if (code === 2 || code === 3) return { weather: 'sunny', weatherLabel: 'Parzialmente Nuvoloso' };
  if (code === 45 || code === 48) return { weather: 'fog', weatherLabel: 'Nebbia' };
  if (
    (code >= 71 && code <= 77) ||
    code === 85 ||
    code === 86
  ) {
    return { weather: 'snow', weatherLabel: 'Neve' };
  }
  if (code >= 95) return { weather: 'storm', weatherLabel: 'Temporale' };
  if (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82)
  ) {
    return { weather: code >= 63 || code >= 81 ? 'storm' : 'light_rain', weatherLabel: code >= 63 || code >= 81 ? 'Pioggia Intensa' : 'Pioggia Leggera' };
  }
  return { weather: 'sunny', weatherLabel: 'Sereno' };
}

export function computeRealWorldTrackStats(params: {
  points: RealWorldTrackPoint[];
  buildingCount: number;
  waterCount: number;
  isClosedLoop: boolean;
  closureDistanceM: number;
}): RealWorldTrackStats {
  const { points, buildingCount, waterCount, isClosedLoop, closureDistanceM } = params;
  if (points.length === 0) {
    return {
      totalLengthKm: 0,
      totalLengthM: 0,
      elevationGainM: 0,
      elevationLossM: 0,
      minElevationM: 0,
      maxElevationM: 0,
      maxSlopePct: 0,
      minWidthM: 0,
      maxWidthM: 0,
      asphaltPct: 100,
      dirtPct: 0,
      buildingCount,
      waterCount,
      isClosedLoop,
      closureDistanceM,
    };
  }

  let totalLengthM = 0;
  let elevationGainM = 0;
  let elevationLossM = 0;
  let minElevationM = points[0].rawElevationM;
  let maxElevationM = points[0].rawElevationM;
  let maxSlopePct = 0;
  let minWidthM = points[0].widthM;
  let maxWidthM = points[0].widthM;
  let asphaltLen = 0;
  let dirtLen = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.rawElevationM < minElevationM) minElevationM = p.rawElevationM;
    if (p.rawElevationM > maxElevationM) maxElevationM = p.rawElevationM;
    if (p.widthM < minWidthM) minWidthM = p.widthM;
    if (p.widthM > maxWidthM) maxWidthM = p.widthM;

    if (i > 0) {
      const prev = points[i - 1];
      const segHoriz = Math.max(0.01, Math.hypot(p.x - prev.x, p.z - prev.z));
      totalLengthM += segHoriz;
      const dy = p.y - prev.y;
      if (dy > 0) elevationGainM += dy;
      else elevationLossM += -dy;

      if (segHoriz >= 2.0) {
        const slopePct = (Math.abs(dy) / segHoriz) * 100;
        if (slopePct > maxSlopePct) maxSlopePct = slopePct;
      }

      if (prev.surface === 'dirt_mud' || prev.surface === 'gravel') dirtLen += segHoriz;
      else asphaltLen += segHoriz;
    }
  }

  const totalSurf = asphaltLen + dirtLen;
  const asphaltPct = totalSurf > 0 ? Math.round((asphaltLen / totalSurf) * 100) : 100;
  const dirtPct = 100 - asphaltPct;

  return {
    totalLengthKm: Number((totalLengthM / 1000).toFixed(2)),
    totalLengthM: Math.round(totalLengthM),
    elevationGainM: Math.round(elevationGainM),
    elevationLossM: Math.round(elevationLossM),
    minElevationM: Math.round(minElevationM),
    maxElevationM: Math.round(maxElevationM),
    maxSlopePct: Number(Math.min(45, maxSlopePct).toFixed(1)),
    minWidthM: Number(minWidthM.toFixed(1)),
    maxWidthM: Number(maxWidthM.toFixed(1)),
    asphaltPct,
    dirtPct,
    buildingCount,
    waterCount,
    isClosedLoop,
    closureDistanceM: Math.round(closureDistanceM),
  };
}
