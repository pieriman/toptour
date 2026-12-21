import type { SurfaceLevel, SurfaceType } from '../physics/surfaces';
import {
  TRACK_WORLD_LIMIT_M,
  clampTrackElevationM,
  normalizeYawRad,
  reconcileTrackPortConnections,
  type BlockBarrierOverride,
  type RoadWidthOption,
  type TrackBlock,
} from './trackModel';

export type FreeDrawSubTool = 'pen' | 'freehand';

export interface FreeDrawNode {
  id: string;
  x: number;
  y: number;
  z: number;
  /** True when user explicitly adjusted Y height manually (e.g. elevated bridge over valley) */
  manualY?: boolean;
}

export interface FollowTerrainSplineOptions {
  enabled: boolean;
  sampleNaturalY: (x: number, z: number) => number;
  /** Half-window radius in meters for terrain smoothing (default 10m = ~20m full window) */
  smoothRadiusM?: number;
}

export interface SplineSamplePoint {
  x: number;
  y: number;
  z: number;
  /** Unit XZ forward X */
  tx: number;
  /** Unit XZ forward Z */
  tz: number;
  /** Longitudinal slope dy / ds_xz */
  slopeRatio: number;
  /** Cumulative XZ arc distance (m) */
  arcM: number;
}

function clampCoord(v: number): number {
  const margin = TRACK_WORLD_LIMIT_M - 8;
  return Math.max(-margin, Math.min(margin, v));
}

function clampY(y: number): number {
  return clampTrackElevationM(y);
}

/**
 * Evaluates a single centripetal Catmull-Rom segment (alpha = 0.5)
 * between p1 and p2 given flanking control points p0 and p3.
 * Centripetal parameterization prevents cusps and self-loops even on uneven spacing.
 */
function evalCentripetalCatmullSegment(
  p0: FreeDrawNode,
  p1: FreeDrawNode,
  p2: FreeDrawNode,
  p3: FreeDrawNode,
  u: number
): { x: number; y: number; z: number } {
  const alpha = 0.5;
  const distPow = (a: FreeDrawNode, b: FreeDrawNode): number => {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    return Math.max(0.25, Math.pow(d, alpha));
  };

  const t0 = 0;
  const t1 = t0 + distPow(p0, p1);
  const t2 = t1 + distPow(p1, p2);
  const t3 = t2 + distPow(p2, p3);
  const t = t1 + (t2 - t1) * Math.max(0, Math.min(1, u));

  const lerpPt = (
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
    ta: number,
    tb: number
  ) => {
    const denom = Math.max(1e-5, tb - ta);
    const w = (t - ta) / denom;
    return {
      x: a.x + (b.x - a.x) * w,
      y: a.y + (b.y - a.y) * w,
      z: a.z + (b.z - a.z) * w,
    };
  };

  const A1 = lerpPt(p0, p1, t0, t1);
  const A2 = lerpPt(p1, p2, t1, t2);
  const A3 = lerpPt(p2, p3, t2, t3);
  const B1 = lerpPt(A1, A2, t0, t2);
  const B2 = lerpPt(A2, A3, t1, t3);
  return lerpPt(B1, B2, t1, t2);
}

function monotoneSlopeAtNode(
  prev: FreeDrawNode,
  curr: FreeDrawNode,
  next: FreeDrawNode
): number {
  const d0 = Math.max(1, Math.hypot(curr.x - prev.x, curr.z - prev.z));
  const d1 = Math.max(1, Math.hypot(next.x - curr.x, next.z - curr.z));
  const s0 = (curr.y - prev.y) / d0;
  const s1 = (next.y - curr.y) / d1;
  if (s0 * s1 <= 0) return 0;
  return (2 * s0 * s1) / (s0 + s1);
}

/**
 * Samples a fluid centripetal Catmull-Rom curve across control nodes
 * (open stage or closed loop) with tangent directions and arc distances,
 * using monotone C1 Fritsch-Carlson interpolation for Y elevation (zero overshoot).
 */
export function sampleCatmullRomCurve(
  nodes: FreeDrawNode[],
  closed: boolean,
  samplesPerSegment = 20,
  followTerrain?: FollowTerrainSplineOptions
): SplineSamplePoint[] {
  const n = nodes.length;
  if (n < 2) {
    return nodes.map((p) => {
      const yVal =
        followTerrain?.enabled && !p.manualY
          ? clampY(followTerrain.sampleNaturalY(p.x, p.z))
          : clampY(p.y);
      return {
        x: p.x,
        y: yVal,
        z: p.z,
        tx: 0,
        tz: -1,
        slopeRatio: 0,
        arcM: 0,
      };
    });
  }

  const effectiveClosed = closed && n >= 3;
  const segCount = effectiveClosed ? n : n - 1;
  const steps = Math.max(6, samplesPerSegment);
  const raw: Array<{ x: number; y: number; z: number; segIdx: number; u: number }> = [];

  const evalTerrainNodeOffset = (node: FreeDrawNode): number => {
    if (!followTerrain?.enabled) return node.y;
    if (!node.manualY) return 0;
    const nat = followTerrain.sampleNaturalY(node.x, node.z);
    return node.y - nat;
  };

  const getNode = (idx: number): FreeDrawNode => {
    if (effectiveClosed) {
      return nodes[((idx % n) + n) % n];
    }
    if (idx < 0) {
      return {
        id: '_v_start',
        x: 2 * nodes[0].x - nodes[1].x,
        y: nodes[0].y,
        z: 2 * nodes[0].z - nodes[1].z,
        manualY: nodes[0].manualY,
      };
    }
    if (idx >= n) {
      return {
        id: '_v_end',
        x: 2 * nodes[n - 1].x - nodes[n - 2].x,
        y: nodes[n - 1].y,
        z: 2 * nodes[n - 1].z - nodes[n - 2].z,
        manualY: nodes[n - 1].manualY,
      };
    }
    return nodes[idx];
  };

  const toValNode = (node: FreeDrawNode): FreeDrawNode => ({
    ...node,
    y: followTerrain?.enabled ? evalTerrainNodeOffset(node) : node.y,
  });

  for (let s = 0; s < segCount; s++) {
    const p0 = toValNode(getNode(s - 1));
    const p1 = toValNode(getNode(s));
    const p2 = toValNode(getNode(s + 1));
    const p3 = toValNode(getNode(s + 2));
    const segLenXZ = Math.max(1, Math.hypot(p2.x - p1.x, p2.z - p1.z));
    const m1 = monotoneSlopeAtNode(p0, p1, p2) * segLenXZ;
    const m2 = monotoneSlopeAtNode(p1, p2, p3) * segLenXZ;
    const yMin = Math.min(p1.y, p2.y);
    const yMax = Math.max(p1.y, p2.y);

    const startStep = s === 0 ? 0 : 1;
    for (let k = startStep; k <= steps; k++) {
      const u = k / steps;
      const pt = evalCentripetalCatmullSegment(p0, p1, p2, p3, u);
      const u2 = u * u;
      const u3 = u2 * u;
      const yRaw =
        (2 * u3 - 3 * u2 + 1) * p1.y +
        (u3 - 2 * u2 + u) * m1 +
        (-2 * u3 + 3 * u2) * p2.y +
        (u3 - u2) * m2;
      raw.push({
        x: pt.x,
        y: clampY(Math.max(yMin, Math.min(yMax, yRaw))),
        z: pt.z,
        segIdx: s,
        u,
      });
    }
  }

  // Compute cumulative XZ arc distance first so terrain smoothing operates over arc meters (~20m window)
  const total = raw.length;
  const arcs = new Float64Array(total);
  for (let i = 1; i < total; i++) {
    arcs[i] = arcs[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z);
  }
  const totalArcM = arcs[total - 1];

  if (followTerrain?.enabled) {
    const rawGround = new Float64Array(total);
    for (let i = 0; i < total; i++) {
      rawGround[i] = followTerrain.sampleNaturalY(raw[i].x, raw[i].z);
    }

    const smoothRadiusM = Math.max(4, followTerrain.smoothRadiusM ?? 10);
    for (let i = 0; i < total; i++) {
      const arcI = arcs[i];
      let wSum = 1.0; // center sample j = i has dArc = 0 -> w = 1
      let ySum = rawGround[i];

      // Walk backward within smoothRadiusM
      for (let step = 1; step < total; step++) {
        let j = i - step;
        if (j < 0) {
          if (!effectiveClosed) break;
          j += total - 1;
        }
        let dArc = arcI - arcs[j];
        if (dArc < 0) dArc += totalArcM;
        if (dArc > smoothRadiusM) break;
        const w = 0.5 * (1 + Math.cos((Math.PI * dArc) / smoothRadiusM));
        wSum += w;
        ySum += rawGround[j] * w;
      }

      // Walk forward within smoothRadiusM
      for (let step = 1; step < total; step++) {
        let j = i + step;
        if (j >= total) {
          if (!effectiveClosed) break;
          j -= total - 1;
        }
        let dArc = arcs[j] - arcI;
        if (dArc < 0) dArc += totalArcM;
        if (dArc > smoothRadiusM) break;
        const w = 0.5 * (1 + Math.cos((Math.PI * dArc) / smoothRadiusM));
        wSum += w;
        ySum += rawGround[j] * w;
      }

      const smoothTerrainY = wSum > 1e-6 ? ySum / wSum : rawGround[i];
      raw[i].y = clampY(smoothTerrainY + raw[i].y);
    }
  }

  const out: SplineSamplePoint[] = [];
  for (let i = 0; i < total; i++) {
    const curr = raw[i];
    const prevIdx = i > 0 ? i - 1 : effectiveClosed ? total - 2 : 0;
    const nextIdx = i < total - 1 ? i + 1 : effectiveClosed ? 1 : total - 1;
    const pA = raw[prevIdx];
    const pB = raw[nextIdx];
    const dx = pB.x - pA.x;
    const dz = pB.z - pA.z;
    const dy = pB.y - pA.y;
    const xzSpan = Math.max(1e-5, Math.hypot(dx, dz));
    const tx = dx / xzSpan;
    const tz = dz / xzSpan;
    const slopeRatio = Math.max(-0.38, Math.min(0.38, dy / xzSpan));

    out.push({
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      tz,
      slopeRatio,
      arcM: arcs[i],
    });
  }

  return out;
}

function perpDistXZ(
  pt: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number }
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(pt.x - a.x, pt.z - a.z);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.z - (a.z + t * dz));
}

function rdpSimplifyXZ<T extends { x: number; z: number }>(
  pts: T[],
  epsilon: number
): T[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistXZ(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplifyXZ(pts.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplifyXZ(pts.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/**
 * Simplifies and smooths a raw freehand cursor stroke into clean, driveable
 * Catmull-Rom control nodes without jagged corners, auto-closing if start & end converge.
 */
export function simplifyAndSmoothFreehandStroke(
  rawPoints: Array<{ x: number; z: number; y?: number }>,
  options?: {
    rdpEpsilonM?: number;
    minNodeSpacingM?: number;
  }
): { nodes: FreeDrawNode[]; closed: boolean } {
  if (rawPoints.length < 2) {
    return { nodes: [], closed: false };
  }

  // 1. Deduplicate overly dense raw samples (>= 3.5m apart)
  const deduped: Array<{ x: number; y: number; z: number }> = [
    {
      x: clampCoord(rawPoints[0].x),
      y: clampY(rawPoints[0].y ?? 0),
      z: clampCoord(rawPoints[0].z),
    },
  ];
  let totalStrokeLen = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = deduped[deduped.length - 1];
    const cx = clampCoord(rawPoints[i].x);
    const cz = clampCoord(rawPoints[i].z);
    const d = Math.hypot(cx - prev.x, cz - prev.z);
    if (d >= 3.5 || i === rawPoints.length - 1) {
      deduped.push({ x: cx, y: clampY(rawPoints[i].y ?? 0), z: cz });
      totalStrokeLen += d;
    }
  }

  if (deduped.length < 2 || totalStrokeLen < 16) {
    return { nodes: [], closed: false };
  }

  // 2. Detect intentional loop closure if start & end finish close together
  const firstPt = deduped[0];
  const lastPt = deduped[deduped.length - 1];
  const closureDist = Math.hypot(lastPt.x - firstPt.x, lastPt.z - firstPt.z);
  const autoClosed =
    deduped.length >= 6 &&
    totalStrokeLen >= 65 &&
    closureDist <= Math.min(48, Math.max(22, totalStrokeLen * 0.12));

  let working = deduped;
  if (autoClosed) {
    // Trim tail points within 14m of start so closure doesn't pinch
    while (
      working.length > 4 &&
      Math.hypot(
        working[working.length - 1].x - firstPt.x,
        working[working.length - 1].z - firstPt.z
      ) < 14
    ) {
      working = working.slice(0, -1);
    }
  }

  // 3. Ramer-Douglas-Peucker simplification
  const eps = options?.rdpEpsilonM ?? Math.max(6.5, Math.min(11, totalStrokeLen * 0.012));
  let simplified = rdpSimplifyXZ(working, eps);
  if (autoClosed && simplified.length < 3 && working.length >= 3) {
    simplified = [
      working[0],
      working[Math.floor(working.length / 3)],
      working[Math.floor((2 * working.length) / 3)],
    ];
  }

  // 4. One Laplacian corner-smoothing pass to remove sharp kinks before Catmull-Rom
  const smoothed: Array<{ x: number; y: number; z: number }> = [];
  const m = simplified.length;
  for (let i = 0; i < m; i++) {
    if (!autoClosed && (i === 0 || i === m - 1)) {
      smoothed.push({ ...simplified[i] });
      continue;
    }
    const prev = simplified[(i - 1 + m) % m];
    const curr = simplified[i];
    const next = simplified[(i + 1) % m];
    smoothed.push({
      x: clampCoord(0.2 * prev.x + 0.6 * curr.x + 0.2 * next.x),
      y: clampY(0.2 * prev.y + 0.6 * curr.y + 0.2 * next.y),
      z: clampCoord(0.2 * prev.z + 0.6 * curr.z + 0.2 * next.z),
    });
  }

  // 5. Enforce comfortable minimum spacing between final control nodes (>= 14m)
  const minSpacing = options?.minNodeSpacingM ?? 14;
  const finalPts: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < smoothed.length; i++) {
    const p = smoothed[i];
    if (finalPts.length === 0) {
      finalPts.push(p);
      continue;
    }
    const prev = finalPts[finalPts.length - 1];
    const dPrev = Math.hypot(p.x - prev.x, p.z - prev.z);
    const isLastOpen = !autoClosed && i === smoothed.length - 1;
    if (isLastOpen && dPrev < minSpacing && finalPts.length > 1) {
      finalPts[finalPts.length - 1] = p;
    } else if (dPrev >= minSpacing) {
      if (
        autoClosed &&
        Math.hypot(p.x - finalPts[0].x, p.z - finalPts[0].z) < minSpacing &&
        finalPts.length >= 3
      ) {
        continue;
      }
      finalPts.push(p);
    }
  }

  if (finalPts.length < (autoClosed ? 3 : 2)) {
    return { nodes: [], closed: false };
  }

  const stamp = Date.now().toString(36);
  const nodes: FreeDrawNode[] = finalPts.map((p, idx) => ({
    id: `fd_${stamp}_${idx}`,
    x: Math.round(p.x * 10) / 10,
    y: Math.round(p.y * 10) / 10,
    z: Math.round(p.z * 10) / 10,
  }));

  return { nodes, closed: autoClosed };
}

export interface ConvertSplineOptions {
  nodes: FreeDrawNode[];
  closed: boolean;
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  roadWidthM: RoadWidthOption;
  barrierOverride: BlockBarrierOverride;
  targetSegmentLenM?: number;
  followTerrain?: FollowTerrainSplineOptions;
}

/**
 * Converts a vector-pen / freehand Catmull-Rom spline into a continuous,
 * C1-smooth chain of editable TrackBlock segments (`connector` blocks)
 * fully compatible with track physics, bridges, Time Attack, JSON save, and Pennello.
 */
export function convertSplineToTrackBlocks(opts: ConvertSplineOptions): TrackBlock[] {
  const { nodes, closed } = opts;
  const effectiveClosed = closed && nodes.length >= 3;
  if (nodes.length < (effectiveClosed ? 3 : 2)) {
    return [];
  }

  // Dense uniform-parameter sampling then arc-length resampling
  const dense = sampleCatmullRomCurve(nodes, effectiveClosed, 28, opts.followTerrain);
  if (dense.length < 2) return [];

  const totalArcM = dense[dense.length - 1].arcM;
  if (totalArcM < 8) return [];

  const interpolateAtArc = (targetArc: number): SplineSamplePoint => {
    const s = Math.max(0, Math.min(totalArcM, targetArc));
    let lo = 0;
    let hi = dense.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (dense[mid].arcM <= s) lo = mid;
      else hi = mid;
    }
    const a = dense[lo];
    const b = dense[hi];
    const span = Math.max(1e-5, b.arcM - a.arcM);
    const t = (s - a.arcM) / span;
    const tx = a.tx + (b.tx - a.tx) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    const tLen = Math.max(1e-5, Math.hypot(tx, tz));
    return {
      x: a.x + (b.x - a.x) * t,
      y: clampY(a.y + (b.y - a.y) * t),
      z: a.z + (b.z - a.z) * t,
      tx: tx / tLen,
      tz: tz / tLen,
      slopeRatio: a.slopeRatio + (b.slopeRatio - a.slopeRatio) * t,
      arcM: s,
    };
  };

  // Curvature-adaptive segmentation so tight bends stay ultra-smooth (~13m) and straights (~24m)
  const baseTargetM = opts.targetSegmentLenM ?? 22;
  const cutArcs: number[] = [0];
  let cursorArc = 0;

  while (cursorArc < totalArcM - 1e-3) {
    const rem = totalArcM - cursorArc;
    if (rem <= baseTargetM * 1.25) {
      cutArcs.push(totalArcM);
      break;
    }

    // Measure local heading turn over the next window to adapt segment size
    const pStart = interpolateAtArc(cursorArc);
    const probeArc = Math.min(totalArcM, cursorArc + baseTargetM);
    const pProbe = interpolateAtArc(probeArc);
    const dot = Math.max(-1, Math.min(1, pStart.tx * pProbe.tx + pStart.tz * pProbe.tz));
    const turnAngle = Math.acos(dot);

    const segStep =
      turnAngle > 0.65
        ? Math.max(11, baseTargetM * 0.56)
        : turnAngle > 0.3
          ? Math.max(14, baseTargetM * 0.74)
          : baseTargetM;

    if (totalArcM - (cursorArc + segStep) < 10) {
      cutArcs.push(cursorArc + (totalArcM - cursorArc) * 0.5);
      cutArcs.push(totalArcM);
      break;
    }
    cursorArc += segStep;
    cutArcs.push(cursorArc);
  }

  const stamp = Date.now().toString(36);
  const blocks: TrackBlock[] = [];
  const hasCurbs = opts.barrierOverride !== 'off';

  for (let i = 0; i < cutArcs.length - 1; i++) {
    const arc0 = cutArcs[i];
    const arc1 = cutArcs[i + 1];
    const segArc = Math.max(4, arc1 - arc0);

    const p0 = interpolateAtArc(arc0);
    // For closed tracks, ensure final endpoint closes identically onto segment 0's start
    const p1 =
      effectiveClosed && i === cutArcs.length - 2
        ? interpolateAtArc(0)
        : interpolateAtArc(arc1);

    const entryYawRad = normalizeYawRad(Math.atan2(-p0.tx, -p0.tz));
    const exitYawRad = normalizeYawRad(Math.atan2(-p1.tx, -p1.tz));
    const endYawDeltaRad = normalizeYawRad(exitYawRad - entryYawRad);

    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const cos = Math.cos(entryYawRad);
    const sin = Math.sin(entryYawRad);
    const endLocalX = dx * cos - dz * sin;
    const endLocalZ = dx * sin + dz * cos;
    const endLocalY = p1.y - p0.y;

    // Hermite tangent handles scaled cleanly to arc segment length so C1 spline tracks the curve accurately
    const handleM = Math.max(4, Math.min(160, segArc));

    blocks.push({
      id: `fdseg_${stamp}_${i}`,
      type: 'connector',
      entryX: p0.x,
      entryY: clampY(p0.y),
      entryZ: p0.z,
      entryYawRad,
      mirror: false,
      roadWidthM: opts.roadWidthM,
      entryWidthM: opts.roadWidthM,
      surfaceType: opts.surfaceType,
      surfaceLevel: opts.surfaceLevel,
      hasCurbs,
      ...(i === 0 ? { isStart: true } : {}),
      ...(opts.barrierOverride !== 'auto' ? { barrierOverride: opts.barrierOverride } : {}),
      connector: {
        endLocalX,
        endLocalY,
        endLocalZ,
        endYawDeltaRad,
        handleInM: handleM,
        handleOutM: handleM,
        ...(Math.abs(p0.slopeRatio) > 1e-4 ? { entrySlopeRatio: p0.slopeRatio } : {}),
        ...(Math.abs(p1.slopeRatio) > 1e-4 ? { exitSlopeRatio: p1.slopeRatio } : {}),
      },
    });
  }

  return reconcileTrackPortConnections(blocks);
}
