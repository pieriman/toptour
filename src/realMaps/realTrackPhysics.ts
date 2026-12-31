import * as THREE from 'three';
import {
  getSurfaceSpec,
  type SurfaceLevel,
  type SurfaceType,
  type TerrainSample,
} from '../physics/surfaces';
import type { CustomHorizontalCollider } from '../physics/vehiclePhysics';
import type {
  BarrierHullCollisionResult,
  ObstacleCollisionResult,
} from '../tracks/trackModel';
import { cleanRealRouteProjectedIndices } from './realMapMath';
import type {
  RealMapScenario,
  RealWorldBuildingCategory,
  RealWorldBuildingPolygon,
  RealWorldBuildingRoofStyle,
  RealWorldSideStreet,
  RealWorldTrackData,
  RealWorldWaterPolygon,
  RoadImperfectionSettings,
} from './types';

export interface CompiledTrackStation {
  index: number;
  u: number;
  t: number;
  arcM: number;
  x: number;
  y: number;
  z: number;
  rawElevationM: number;
  tanX: number;
  tanY: number;
  tanZ: number;
  rightX: number;
  rightZ: number;
  miterDirX: number;
  miterDirZ: number;
  miterScale: number;
  widthM: number;
  halfW: number;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
  roadClass: string;
  streetName?: string;
  isBridge: boolean;
  isTunnel: boolean;
  isOverpass: boolean;
  isUnderpass: boolean;
  isUrbanZone: boolean;
  curvatureRadPerM: number;
  isTightCorner: boolean;
  hasCurbs: boolean;
  hasLeftCurb?: boolean;
  hasRightCurb?: boolean;
  hasLeftBarrier: boolean;
  hasRightBarrier: boolean;
  barrierStyle: 'concrete' | 'guardrail' | 'none';
  runoffLeftM: number;
  runoffRightM: number;
}

export interface CompiledRoadSegment {
  index: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  abx: number;
  abz: number;
  lenSq: number;
  lenM: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  halfW0: number;
  halfW1: number;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
  tanY: number;
  isBridge: boolean;
  isOverpass: boolean;
  isUnderpass: boolean;
  runoffLeftM: number;
  runoffRightM: number;
}

export interface CompiledBarrierSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  nx: number; // inward normal pointing toward roadway
  nz: number;
  tx: number;
  tz: number;
  lenM: number;
  minY: number;
  maxY: number;
  sideSign: -1 | 1;
  style: 'concrete' | 'guardrail';
  isBridge: boolean;
}

export interface CompiledBuildingCollider {
  id: string;
  polygon: Array<{ x: number; z: number }>;
  centroidX: number;
  centroidZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  groundY: number;
  minY: number;
  maxY: number;
  heightM: number;
  minHeightM: number;
  color?: string;
  isPart: boolean;
  buildingCategory?: RealWorldBuildingCategory;
  roofStyle?: RealWorldBuildingRoofStyle;
  isChurchLike?: boolean;
  isTrueMonument?: boolean;
  chimneyCount?: number;
  osmKind?: string;
  name?: string;
}

export interface CompiledBridgePier {
  x: number;
  z: number;
  bottomY: number;
  topY: number;
  radiusM: number;
}

export interface CompiledWaterRegion {
  id: string;
  polygon: Array<{ x: number; z: number }>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  waterClass: string;
}

export interface SplineClearanceSample {
  t: number;
  x: number;
  y: number;
  z: number;
  halfW: number;
  isElevated: boolean;
}

export interface SplineClearanceIndex {
  samples: SplineClearanceSample[];
  cellSizeM: number;
  maxHalfWM: number;
  grid: Map<number, number[]>;
}

export interface CompiledSideStreet {
  id: string;
  points: Array<{ x: number; y: number; z: number }>;
  /** Exact centerline anchor on the main road so side-street asphalt flows seamlessly under the edge with zero grass gap. */
  junctionAnchor: { x: number; y: number; z: number };
  widthM: number;
  halfW: number;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
  barricade: {
    cx: number;
    cy: number;
    cz: number;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    nx: number; // inward normal pointing back onto main stage road
    nz: number;
    tx: number; // tangent along barricade face
    tz: number;
    widthM: number;
    mainTanX: number;
    mainTanZ: number;
  };
}

export interface CompiledManhole {
  x: number;
  y: number;
  z: number;
  radiusM: number;
  shape: 'round' | 'square';
  yaw: number;
  nx: number;
  ny: number;
  nz: number;
  /** Deterministic activation threshold in (0, 1]; revealed progressively by roughnessPct slider. */
  severity: number;
}

export interface CompiledAsphaltPatch {
  x: number;
  y: number;
  z: number;
  lengthM: number;
  widthM: number;
  yaw: number;
  nx: number;
  ny: number;
  nz: number;
  shade: number;
  /** Deterministic activation threshold in (0, 1]; revealed progressively by roughnessPct slider. */
  severity: number;
  /** Station span so the 3D patch conforms seamlessly to road curves and hills. */
  startStationIdx: number;
  endStationIdx: number;
  /** Lateral centerline offset (meters) at start & end of patch. */
  latOffsetStartM: number;
  latOffsetEndM: number;
  shapeKind: 'rect' | 'trench' | 'lane_strip' | 'chamfer' | 'wavy';
  seed: number;
}

export interface CompiledRealWorldTrack {
  source: RealWorldTrackData;
  scenario: RealMapScenario;
  closedLoop: boolean;
  curve: THREE.CatmullRomCurve3;
  stations: CompiledTrackStation[];
  segments: CompiledRoadSegment[];
  barrierSegments: CompiledBarrierSegment[];
  buildings: CompiledBuildingCollider[];
  bridgePiers: CompiledBridgePier[];
  waterRegions: CompiledWaterRegion[];
  sideStreets: CompiledSideStreet[];
  manholes: CompiledManhole[];
  asphaltPatches: CompiledAsphaltPatch[];
  totalLengthM: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  boundM: number;
  baseElevationM: number;
  hasCoastalSea: boolean;
  seaLevelLocalY: number;
  spawnPose: { x: number; y: number; z: number; yawRad: number };
  startTangent: { x: number; y: number; z: number };
  roadGrid: Map<number, number[]>;
  barrierGrid: Map<number, number[]>;
  buildingGrid: Map<number, number[]>;
  waterGrid: Map<number, number[]>;
  pierGrid: Map<number, number[]>;
  manholeGrid: Map<number, number[]>;
  asphaltPatchGrid: Map<number, number[]>;
  idwAnchors: Array<{ x: number; y: number; z: number }>;
  splineClearance: SplineClearanceIndex;
}

const GRID_CELL_SIZE = 28;
const MAX_MITER_SCALE = 1.25;

function gridKey(gx: number, gz: number): number {
  // Deterministic 2D integer hash (safe up to ±10000 cells)
  return (gx + 16384) * 32768 + (gz + 16384);
}

function addBoxToGrid(
  grid: Map<number, number[]>,
  index: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  pad = 0
): void {
  const gx0 = Math.floor((minX - pad) / GRID_CELL_SIZE);
  const gx1 = Math.floor((maxX + pad) / GRID_CELL_SIZE);
  const gz0 = Math.floor((minZ - pad) / GRID_CELL_SIZE);
  const gz1 = Math.floor((maxZ + pad) / GRID_CELL_SIZE);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const k = gridKey(gx, gz);
      let list = grid.get(k);
      if (!list) {
        list = [];
        grid.set(k, list);
      }
      list.push(index);
    }
  }
}

function queryGridNeighborhood(
  grid: Map<number, number[]>,
  x: number,
  z: number,
  radiusCells = 1
): number[] {
  const gxCenter = Math.floor(x / GRID_CELL_SIZE);
  const gzCenter = Math.floor(z / GRID_CELL_SIZE);
  const seen = new Set<number>();
  const out: number[] = [];
  for (let gx = gxCenter - radiusCells; gx <= gxCenter + radiusCells; gx++) {
    for (let gz = gzCenter - radiusCells; gz <= gzCenter + radiusCells; gz++) {
      const list = grid.get(gridKey(gx, gz));
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const idx = list[i];
        if (!seen.has(idx)) {
          seen.add(idx);
          out.push(idx);
        }
      }
    }
  }
  return out;
}

export function pointInPolygonXZ(
  x: number,
  z: number,
  poly: ReadonlyArray<{ x: number; z: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { x: number; z: number; t: number; distSq: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t =
    lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq)) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { x: cx, z: cz, t, distSq: dx * dx + dz * dz };
}

function buildInputSamples(data: RealWorldTrackData): {
  pts: Array<{
    x: number;
    y: number;
    z: number;
    rawElevationM: number;
    widthM: number;
    surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
    roadClass: string;
    streetName?: string;
    isBridge: boolean;
    isTunnel: boolean;
  }>;
  closedLoop: boolean;
} {
  const raw = data.points;
  const closedLoop = Boolean(data.stats.isClosedLoop && data.stats.closureDistanceM <= 35);
  const filtered: Array<{
    x: number;
    y: number;
    z: number;
    rawElevationM: number;
    widthM: number;
    surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
    roadClass: string;
    streetName?: string;
    isBridge: boolean;
    isTunnel: boolean;
  }> = [];

  const keepIndices =
    raw.length >= 3
      ? cleanRealRouteProjectedIndices(raw, closedLoop, 5.0, 145)
      : raw.map((_, idx) => idx);

  const isTrackMode = data.config.scenario === 'track';
  for (let k = 0; k < keepIndices.length; k++) {
    const p = raw[keepIndices[k]];
    const rc = (p.roadClass || '').toLowerCase();
    const isMainAvenue =
      rc === 'motorway' || rc === 'trunk' || rc === 'primary' || rc === 'secondary';
    const minStep21W = isTrackMode ? 11.2 : isMainAvenue ? 10.2 : 8.5;
    const widthScaled = isTrackMode ? p.widthM * 1.15 : p.widthM;
    filtered.push({
      x: p.x,
      y: p.y,
      z: p.z,
      rawElevationM: p.rawElevationM,
      widthM: Math.max(minStep21W, widthScaled),
      surface: p.surface,
      roadClass: p.roadClass,
      streetName: p.streetName,
      isBridge: p.isBridge,
      isTunnel: p.isTunnel,
    });
  }

  if (closedLoop && filtered.length >= 4) {
    const first = filtered[0];
    const last = filtered[filtered.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 5.0) {
      filtered.pop();
    }
  }

  // Fallback tiny straight if input was degenerate (< 2 points)
  if (filtered.length < 2) {
    filtered.push(
      {
        x: 0,
        y: 0,
        z: 0,
        rawElevationM: 0,
        widthM: 10.5,
        surface: 'dry_asphalt',
        roadClass: 'secondary',
        isBridge: false,
        isTunnel: false,
      },
      {
        x: 0,
        y: 0,
        z: -40,
        rawElevationM: 0,
        widthM: 10.5,
        surface: 'dry_asphalt',
        roadClass: 'secondary',
        isBridge: false,
        isTunnel: false,
      }
    );
  }

  const n = filtered.length;
  // Parallel outbound/return lane equal-Y safeguard BEFORE smoothing/grade-clamping
  // so it never injects unsmoothed vertical steps or >16% slopes between adjacent stations!
  if (n >= 28) {
    for (let i = 0; i < n; i++) {
      const a = filtered[i];
      if (a.isBridge || a.isTunnel) continue;
      for (let j = i + 8; j < n; j++) {
        if (closedLoop && n - (j - i) <= 8) continue;
        const b = filtered[j];
        if (b.isBridge || b.isTunnel) continue;
        const dXZ = Math.hypot(a.x - b.x, a.z - b.z);
        if (dXZ < 22 && Math.abs(a.y - b.y) < 4.6) {
          const avgY = (a.y + b.y) * 0.5;
          a.y = a.y * 0.4 + avgY * 0.6;
          b.y = b.y * 0.4 + avgY * 0.6;
        }
      }
    }
  }

  // Secondary vertical smoothing + V-kink limiter on full real-world routes (>= 28 points)
  // so even cached tracks from localStorage never retain DEM steps or abrupt slope creases.
  // Sparse synthetic unit-test tracks (< 28 points, e.g. 12-pt overpass test) are untouched.
  if (n >= 28) {
    // Gentle XZ relaxation ONLY on ultra-tight knife-edge hairpins (R < 5.5m) so the road ribbon
    // never violently self-intersects or folds over itself at 180-deg city/mountain switchbacks.
    for (let pass = 0; pass < 3; pass++) {
      const nextX = filtered.map((p) => p.x);
      const nextZ = filtered.map((p) => p.z);
      for (let i = 0; i < n; i++) {
        if (!closedLoop && (i === 0 || i === n - 1)) continue;
        const pIdx = (i - 1 + n) % n;
        const nIdx = (i + 1) % n;
        const v1x = filtered[i].x - filtered[pIdx].x;
        const v1z = filtered[i].z - filtered[pIdx].z;
        const v2x = filtered[nIdx].x - filtered[i].x;
        const v2z = filtered[nIdx].z - filtered[i].z;
        const l1 = Math.hypot(v1x, v1z);
        const l2 = Math.hypot(v2x, v2z);
        if (l1 < 0.5 || l2 < 0.5) continue;
        const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1z * v2z) / (l1 * l2)));
        const angle = Math.acos(dot);
        const localR = (l1 + l2) / Math.max(0.05, angle);
        if (localR < 5.8 && angle > 0.35) {
          const midX = (filtered[pIdx].x + filtered[nIdx].x) * 0.5;
          const midZ = (filtered[pIdx].z + filtered[nIdx].z) * 0.5;
          nextX[i] = filtered[i].x * 0.65 + midX * 0.35;
          nextZ[i] = filtered[i].z * 0.65 + midZ * 0.35;
        }
      }
      for (let i = 0; i < n; i++) {
        filtered[i].x = nextX[i];
        filtered[i].z = nextZ[i];
      }
    }

    const arcXZ = new Array<number>(n).fill(0);
    for (let i = 1; i < n; i++) {
      arcXZ[i] =
        arcXZ[i - 1] +
        Math.max(0.5, Math.hypot(filtered[i].x - filtered[i - 1].x, filtered[i].z - filtered[i - 1].z));
    }
    const closingXZ = closedLoop
      ? Math.max(0.5, Math.hypot(filtered[0].x - filtered[n - 1].x, filtered[0].z - filtered[n - 1].z))
      : 0;
    const totalArcXZ = arcXZ[n - 1] + closingXZ;

    const ys = filtered.map((p) => p.y);
    const startSlope =
      !closedLoop && arcXZ[2] > arcXZ[0]
        ? (ys[2] - ys[0]) / Math.max(1, arcXZ[2] - arcXZ[0])
        : 0;
    const endSlope =
      !closedLoop && arcXZ[n - 1] > arcXZ[n - 3]
        ? (ys[n - 1] - ys[n - 3]) / Math.max(1, arcXZ[n - 1] - arcXZ[n - 3])
        : 0;

    let curY = [...ys];
    for (const sigmaM of [24, 28, 22]) {
      const nextY = [...curY];
      const maxR = sigmaM * 2.5;
      for (let i = 0; i < n; i++) {
        // Only tunnels stay interpolated portal-to-portal; bridges smooth continuously with the curve
        if (filtered[i].isTunnel) continue;
        let sumW = 0;
        let sumV = 0;
        for (let j = 0; j < n; j++) {
          let d = Math.abs(arcXZ[j] - arcXZ[i]);
          if (closedLoop && totalArcXZ > 10) d = Math.min(d, totalArcXZ - d);
          if (d > maxR) continue;
          const w = Math.exp(-(d * d) / (2 * sigmaM * sigmaM));
          sumW += w;
          sumV += curY[j] * w;
        }
        if (!closedLoop) {
          for (let ext = 10; ext <= maxR; ext += 10) {
            if (arcXZ[i] < maxR) {
              const dL = arcXZ[i] + ext;
              if (dL <= maxR) {
                const w = Math.exp(-(dL * dL) / (2 * sigmaM * sigmaM));
                sumW += w;
                sumV += (curY[0] - startSlope * ext) * w;
              }
            }
            const distEnd = arcXZ[n - 1] - arcXZ[i];
            if (distEnd < maxR) {
              const dR = distEnd + ext;
              if (dR <= maxR) {
                const w = Math.exp(-(dR * dR) / (2 * sigmaM * sigmaM));
                sumW += w;
                sumV += (curY[n - 1] + endSlope * ext) * w;
              }
            }
          }
        }
        if (sumW > 0) nextY[i] = sumV / sumW;
      }
      curY = nextY;
    }

    const MAX_GRADE = 0.145;
    const MAX_GRADE_DELTA = 0.0024;
    for (let iter = 0; iter < 8; iter++) {
      // Bidirectional grade envelope (tunnels stay interpolated portal-to-portal)
      for (let i = 1; i < n; i++) {
        if (filtered[i].isTunnel) continue;
        const ds = Math.max(0.5, arcXZ[i] - arcXZ[i - 1]);
        curY[i] = Math.max(
          curY[i - 1] - MAX_GRADE * ds,
          Math.min(curY[i - 1] + MAX_GRADE * ds, curY[i])
        );
      }
      for (let i = n - 2; i >= 0; i--) {
        if (filtered[i].isTunnel) continue;
        const ds = Math.max(0.5, arcXZ[i + 1] - arcXZ[i]);
        curY[i] = Math.max(
          curY[i + 1] - MAX_GRADE * ds,
          Math.min(curY[i + 1] + MAX_GRADE * ds, curY[i])
        );
      }
      const nextY = [...curY];
      const sIdx = closedLoop ? 0 : 1;
      const eIdx = closedLoop ? n : n - 1;
      for (let i = sIdx; i < eIdx; i++) {
        if (filtered[i].isTunnel) continue;
        const pIdx = (i - 1 + n) % n;
        const nIdx = (i + 1) % n;
        const dsP = closedLoop && i === 0 ? closingXZ : Math.max(0.5, arcXZ[i] - arcXZ[pIdx]);
        const dsN = closedLoop && i === n - 1 ? closingXZ : Math.max(0.5, arcXZ[nIdx] - arcXZ[i]);
        const sP = (curY[i] - curY[pIdx]) / dsP;
        const sN = (curY[nIdx] - curY[i]) / dsN;
        if (Math.abs(sN - sP) > MAX_GRADE_DELTA * ((dsP + dsN) * 0.5)) {
          const target = (curY[pIdx] * dsN + curY[nIdx] * dsP) / Math.max(0.5, dsP + dsN);
          nextY[i] = curY[i] * 0.25 + target * 0.75;
        }
      }
      curY = nextY;
    }

    for (let i = 0; i < n; i++) {
      filtered[i].y = curY[i];
    }
  }

  return { pts: filtered, closedLoop };
}

function smoothWidthProfile(widths: number[], closedLoop: boolean): number[] {
  const n = widths.length;
  if (n < 3) return widths.slice();
  const out = new Array<number>(n);
  const halfWin = 3;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let wSum = 0;
    for (let k = -halfWin; k <= halfWin; k++) {
      let idx = i + k;
      if (closedLoop) {
        idx = ((idx % n) + n) % n;
      } else {
        idx = Math.max(0, Math.min(n - 1, idx));
      }
      const weight = halfWin + 1 - Math.abs(k);
      sum += widths[idx] * weight;
      wSum += weight;
    }
    out[i] = sum / Math.max(1, wSum);
  }
  return out;
}

/**
 * Assigns realistic racing curb flags per side for compiled real-world tracks:
 * - 'rally': zero curbs.
 * - 'circuit' / 'track':
 *     * inside apex along each curve run,
 *     * outside exit during the final ~45% of each curve run + up to 18m straight runout,
 *     * pure straights keep zero curbs.
 */
export function applyRealisticCurbFlags(
  stations: CompiledTrackStation[],
  closedLoop: boolean,
  scenario: 'circuit' | 'track' | 'rally',
  windowStep = 3
): void {
  const n = stations.length;
  for (let i = 0; i < n; i++) {
    stations[i].hasLeftCurb = false;
    stations[i].hasRightCurb = false;
    stations[i].hasCurbs = false;
  }
  if (scenario === 'rally' || n < 3) return;

  const step = Math.max(1, Math.min(windowStep, Math.floor(n / 4) || 1));
  const turnSign = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    const backIdx = closedLoop ? (i - step + n) % n : Math.max(0, i - step);
    const fwdIdx = closedLoop ? (i + step) % n : Math.min(n - 1, i + step);
    const stB = stations[backIdx];
    const stF = stations[fwdIdx];
    const crossTurn = stB.tanX * stF.tanZ - stB.tanZ * stF.tanX;
    if (stations[i].curvatureRadPerM > 0.0085 && Math.abs(crossTurn) > 0.035) {
      turnSign[i] = crossTurn > 0 ? 1 : -1;
    }
  }

  // Pick a rotation origin on a straight station if closedLoop so curves don't split across index 0
  let origin = 0;
  if (closedLoop) {
    for (let i = 0; i < n; i++) {
      if (turnSign[i] === 0) {
        origin = i;
        break;
      }
    }
  }

  const EXIT_RUNOUT_M = 18;
  let offset = 0;
  while (offset < n) {
    const idx = (origin + offset) % n;
    const sign = turnSign[idx];
    if (sign === 0) {
      offset++;
      continue;
    }
    const runIndices: number[] = [];
    while (offset < n) {
      const rIdx = (origin + offset) % n;
      if (turnSign[rIdx] !== sign) break;
      runIndices.push(rIdx);
      offset++;
    }

    const exitStartPos = Math.floor(runIndices.length * 0.55);
    for (let k = 0; k < runIndices.length; k++) {
      const s = stations[runIndices[k]];
      if (sign > 0) {
        // Right turn: inside apex = RIGHT, outside exit = LEFT
        s.hasRightCurb = true;
        if (k >= exitStartPos) s.hasLeftCurb = true;
      } else {
        // Left turn: inside apex = LEFT, outside exit = RIGHT
        s.hasLeftCurb = true;
        if (k >= exitStartPos) s.hasRightCurb = true;
      }
    }

    // Outside exit curb runout onto following straight (~18m)
    let runoutDist = 0;
    let prevSt = stations[runIndices[runIndices.length - 1]];
    for (let stepOut = 1; stepOut < n; stepOut++) {
      const rawNext = runIndices[runIndices.length - 1] + stepOut;
      if (!closedLoop && rawNext >= n) break;
      const nextIdx = rawNext % n;
      if (turnSign[nextIdx] !== 0) break;
      const nextSt = stations[nextIdx];
      runoutDist += Math.hypot(nextSt.x - prevSt.x, nextSt.z - prevSt.z);
      prevSt = nextSt;
      if (sign > 0) nextSt.hasLeftCurb = true;
      else nextSt.hasRightCurb = true;
      if (runoutDist >= EXIT_RUNOUT_M) break;
    }
  }

  for (let i = 0; i < n; i++) {
    stations[i].hasCurbs = Boolean(stations[i].hasLeftCurb || stations[i].hasRightCurb);
  }
}

/**
 * Compiles RealWorldTrackData into a spatially indexed 3D spline + physics model.
 * Guarantees 1:1 agreement between visual 3D road/terrain/barriers and 240Hz vehicle physics.
 */
export function compileRealWorldTrack(data: RealWorldTrackData): CompiledRealWorldTrack {
  const scenario = data.config.scenario;
  const { pts, closedLoop } = buildInputSamples(data);
  const smoothedWidths = smoothWidthProfile(
    pts.map((p) => p.widthM),
    closedLoop
  );

  const curvePts = pts.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(curvePts, closedLoop, 'centripetal');
  curve.arcLengthDivisions = Math.max(800, pts.length * 6);
  const curveLenM = Math.max(20, curve.getLength());

  // Uniform 2.0m roadSamples[] spacing so visual ribbon triangles & physics segment sampler share exact vertices
  const targetStepM = 2.0;
  const stationCount = Math.max(120, Math.min(4500, Math.ceil(curveLenM / targetStepM)));
  const totalStations = closedLoop ? stationCount : stationCount + 1;

  // Build spatial grid of buildings first (even in 'track' where visuals hide them, urban check is still handy,
  // though 'track' removes urban buildings completely from physics & visuals)
  const rawBuildings = data.buildings ?? [];
  const rawBuildingGrid = new Map<number, number[]>();
  for (let bi = 0; bi < rawBuildings.length; bi++) {
    const b = rawBuildings[bi];
    addBoxToGrid(
      rawBuildingGrid,
      bi,
      b.centroidX - 18,
      b.centroidX + 18,
      b.centroidZ - 18,
      b.centroidZ + 18
    );
  }

  const rawStations: Array<{
    u: number;
    t: number;
    pos: THREE.Vector3;
    tan: THREE.Vector3;
    tanX: number;
    tanZ: number;
    rightX: number;
    rightZ: number;
    widthM: number;
    rawElevationM: number;
    surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
    roadClass: string;
    streetName?: string;
    isBridge: boolean;
    isTunnel: boolean;
    isUrbanZone: boolean;
  }> = [];

  const ptCount = pts.length;
  let prevTanX = 0;
  let prevTanZ = -1;
  let prevRightX = 1;
  let prevRightZ = 0;

  for (let i = 0; i < totalStations; i++) {
    const u = closedLoop ? i / totalStations : i / Math.max(1, totalStations - 1);
    const t = curve.getUtoTmapping(u, 0);
    const pos = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const horizLen = Math.hypot(tan.x, tan.z);
    let tanX = horizLen > 1e-5 ? tan.x / horizLen : prevTanX;
    let tanZ = horizLen > 1e-5 ? tan.z / horizLen : prevTanZ;
    let rightX = -tanZ;
    let rightZ = tanX;

    // Enforce positive dot-product continuity on 2D XZ right-normal so left & right never swap across centerline
    if (i > 0) {
      const dotPrev = rightX * prevRightX + rightZ * prevRightZ;
      if (dotPrev <= 0) {
        const blendX = prevRightX * 0.85 + rightX * 0.15;
        const blendZ = prevRightZ * 0.85 + rightZ * 0.15;
        const bLen = Math.hypot(blendX, blendZ);
        if (bLen > 1e-4 && blendX * prevRightX + blendZ * prevRightZ > 0) {
          rightX = blendX / bLen;
          rightZ = blendZ / bLen;
        } else {
          rightX = prevRightX;
          rightZ = prevRightZ;
        }
        tanX = rightZ;
        tanZ = -rightX;
      }
    }
    prevTanX = tanX;
    prevTanZ = tanZ;
    prevRightX = rightX;
    prevRightZ = rightZ;

    // Nearest control sample index for metadata & smoothly blended width
    const fIdx = t * (closedLoop ? ptCount : Math.max(1, ptCount - 1));
    const i0 = Math.floor(fIdx) % ptCount;
    const i1 = closedLoop ? (i0 + 1) % ptCount : Math.min(ptCount - 1, i0 + 1);
    const frac = fIdx - Math.floor(fIdx);
    const p0 = pts[i0];
    const p1 = pts[i1];
    const w0 = smoothedWidths[i0] ?? p0.widthM;
    const w1 = smoothedWidths[i1] ?? p1.widthM;
    const widthM = w0 + (w1 - w0) * frac;
    const rawElevationM = p0.rawElevationM + (p1.rawElevationM - p0.rawElevationM) * frac;

    // Check distance to nearest OSM building (< 35m = urban cluster)
    let nearestBuildDist = Infinity;
    const nearbyBIdx = queryGridNeighborhood(rawBuildingGrid, pos.x, pos.z, 2);
    for (let k = 0; k < nearbyBIdx.length; k++) {
      const b = rawBuildings[nearbyBIdx[k]];
      const d = Math.hypot(pos.x - b.centroidX, pos.z - b.centroidZ);
      if (d < nearestBuildDist) nearestBuildDist = d;
    }

    const refPt = frac < 0.5 ? p0 : p1;
    rawStations.push({
      u,
      t,
      pos,
      tan,
      tanX,
      tanZ,
      rightX,
      rightZ,
      widthM,
      rawElevationM,
      surface: refPt.surface,
      roadClass: refPt.roadClass,
      streetName: refPt.streetName,
      isBridge: p0.isBridge || p1.isBridge,
      isTunnel: p0.isTunnel || p1.isTunnel,
      isUrbanZone: nearestBuildDist < 35,
    });
  }

  // Arc length & bounds & overpass/underpass pairing
  const stations: CompiledTrackStation[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let cumArc = 0;

  const arcStepApprox = curveLenM / Math.max(1, totalStations);
  const windowStep = Math.max(1, Math.round(12 / Math.max(1, arcStepApprox)));

  // First pass: curvature + miterScale + arcM
  for (let i = 0; i < totalStations; i++) {
    const cur = rawStations[i];
    if (i > 0) {
      const prev = rawStations[i - 1];
      cumArc += cur.pos.distanceTo(prev.pos);
    }

    minX = Math.min(minX, cur.pos.x);
    maxX = Math.max(maxX, cur.pos.x);
    minZ = Math.min(minZ, cur.pos.z);
    maxZ = Math.max(maxZ, cur.pos.z);
    minY = Math.min(minY, cur.pos.y);
    maxY = Math.max(maxY, cur.pos.y);

    const prevIdx = closedLoop ? (i - 1 + totalStations) % totalStations : Math.max(0, i - 1);
    const nextIdx = closedLoop ? (i + 1) % totalStations : Math.min(totalStations - 1, i + 1);
    const stPrev = rawStations[prevIdx];
    const stNext = rawStations[nextIdx];

    // Bisector normal & capped miterScale (Math.min(1.25, ...)) for zero hairpin wings or flips!
    const avgRx = stPrev.rightX + stNext.rightX;
    const avgRz = stPrev.rightZ + stNext.rightZ;
    const avgLen = Math.hypot(avgRx, avgRz);
    let miterDirX = avgLen > 1e-4 ? avgRx / avgLen : cur.rightX;
    let miterDirZ = avgLen > 1e-4 ? avgRz / avgLen : cur.rightZ;
    if (miterDirX * cur.rightX + miterDirZ * cur.rightZ <= 0) {
      miterDirX = cur.rightX;
      miterDirZ = cur.rightZ;
    }
    const dotN = Math.max(1 / MAX_MITER_SCALE, miterDirX * cur.rightX + miterDirZ * cur.rightZ);
    const miterScale = Math.min(MAX_MITER_SCALE, 1 / dotN);

    // Local curvature across +-12m window
    const backIdx = closedLoop
      ? (i - windowStep + totalStations) % totalStations
      : Math.max(0, i - windowStep);
    const fwdIdx = closedLoop
      ? (i + windowStep) % totalStations
      : Math.min(totalStations - 1, i + windowStep);
    const stB = rawStations[backIdx];
    const stF = rawStations[fwdIdx];
    const dotYaw = Math.max(-1, Math.min(1, stB.tanX * stF.tanX + stB.tanZ * stF.tanZ));
    const dAngle = Math.acos(dotYaw);
    const spanLen = Math.max(4, stB.pos.distanceTo(stF.pos));
    const curvatureRadPerM = dAngle / spanLen;
    const isTightCorner = curvatureRadPerM > 0.018 || dAngle > 0.36;

    const halfW = cur.widthM * 0.5;
    let hasCurbs = false;
    let hasLeftBarrier = true;
    let hasRightBarrier = true;
    let barrierStyle: 'concrete' | 'guardrail' | 'none' = 'none';
    let runoffLeftM = 0;
    let runoffRightM = 0;

    if (scenario === 'circuit') {
      hasCurbs = false;
      const needsWall = cur.isUrbanZone || cur.isBridge;
      barrierStyle = needsWall ? 'concrete' : 'none';
      hasLeftBarrier = needsWall;
      hasRightBarrier = needsWall;
    } else if (scenario === 'track') {
      hasCurbs = false;
      barrierStyle = 'concrete';
      runoffLeftM = isTightCorner || curvatureRadPerM > 0.01 ? 7.5 : 3.2;
      runoffRightM = isTightCorner || curvatureRadPerM > 0.01 ? 7.5 : 3.2;
    } else {
      // rally: no curbs; metallic guardrails only on tight/exposed bends & bridges outside towns
      hasCurbs = false;
      const needsGuardrail =
        cur.isBridge || (!cur.isUrbanZone && (isTightCorner || Math.abs(cur.tan.y) > 0.065));
      barrierStyle = needsGuardrail ? 'guardrail' : 'none';
      hasLeftBarrier = needsGuardrail;
      hasRightBarrier = needsGuardrail;
    }

    stations.push({
      index: i,
      u: cur.u,
      t: cur.t,
      arcM: cumArc,
      x: cur.pos.x,
      y: cur.pos.y,
      z: cur.pos.z,
      rawElevationM: cur.rawElevationM,
      tanX: cur.tanX,
      tanY: cur.tan.y,
      tanZ: cur.tanZ,
      rightX: cur.rightX,
      rightZ: cur.rightZ,
      miterDirX,
      miterDirZ,
      miterScale,
      widthM: cur.widthM,
      halfW,
      surface: cur.surface,
      roadClass: cur.roadClass,
      streetName: cur.streetName,
      isBridge: cur.isBridge,
      isTunnel: cur.isTunnel,
      isOverpass: false,
      isUnderpass: false,
      isUrbanZone: cur.isUrbanZone,
      curvatureRadPerM,
      isTightCorner,
      hasCurbs,
      hasLeftCurb: false,
      hasRightCurb: false,
      hasLeftBarrier,
      hasRightBarrier,
      barrierStyle,
      runoffLeftM,
      runoffRightM,
    });
  }

  applyRealisticCurbFlags(stations, closedLoop, scenario, windowStep);

  const closingDist =
    closedLoop && stations.length >= 2
      ? Math.hypot(
          stations[0].x - stations[stations.length - 1].x,
          stations[0].z - stations[stations.length - 1].z
        )
      : 0;
  const totalLengthM = cumArc + closingDist;

  // Detect crossing sections (|i - j| > 30 samples, distXZ < halfWidthA + halfWidthB + 5.0m)
  // and automatically elevate upper bridges to +5.5m above the lower roadway with a 60m cosine ramp.
  const stationGrid = new Map<number, number[]>();
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    addBoxToGrid(stationGrid, i, s.x - 14, s.x + 14, s.z - 14, s.z + 14);
  }

  const circIdxDist = (aIdx: number, bIdx: number): number => {
    const d = Math.abs(bIdx - aIdx);
    return closedLoop ? Math.min(d, totalStations - d) : d;
  };
  const circArcDist = (aIdx: number, bIdx: number): number => {
    const d = Math.abs(stations[bIdx].arcM - stations[aIdx].arcM);
    return closedLoop ? Math.min(d, Math.max(0, totalLengthM - d)) : d;
  };

  const doSegmentsIntersect2D = (
    ax0: number,
    az0: number,
    ax1: number,
    az1: number,
    bx0: number,
    bz0: number,
    bx1: number,
    bz1: number
  ): boolean => {
    const d1x = ax1 - ax0;
    const d1z = az1 - az0;
    const d2x = bx1 - bx0;
    const d2z = bz1 - bz0;
    const denom = d1x * d2z - d1z * d2x;
    if (Math.abs(denom) < 1e-6) return false;
    const qpx = bx0 - ax0;
    const qpz = bz0 - az0;
    const t = (qpx * d2z - qpz * d2x) / denom;
    const u = (qpx * d1z - qpz * d1x) / denom;
    return t >= -0.15 && t <= 1.15 && u >= -0.15 && u <= 1.15;
  };

  interface RawCrossPair {
    i: number;
    j: number;
    distXZ: number;
  }
  const rawPairs: RawCrossPair[] = [];
  const minIdxDiff = 30;
  const minArcGapM = 55;

  for (let i = 0; i < stations.length; i++) {
    const a = stations[i];
    const aNext =
      i + 1 < stations.length ? stations[i + 1] : closedLoop ? stations[0] : a;
    const near = queryGridNeighborhood(stationGrid, a.x, a.z, 1);
    for (let k = 0; k < near.length; k++) {
      const j = near[k];
      if (j <= i) continue;
      if (circIdxDist(i, j) <= minIdxDiff) continue;
      if (circArcDist(i, j) < minArcGapM) continue;

      const b = stations[j];
      const bNext =
        j + 1 < stations.length ? stations[j + 1] : closedLoop ? stations[0] : b;

      // Skip parallel/divided avenues running side-by-side at ground level
      const dotTanAbs = Math.abs(a.tanX * b.tanX + a.tanZ * b.tanZ);
      if (!a.isBridge && !b.isBridge && Math.abs(a.y - b.y) < 2.2 && dotTanAbs >= 0.78) {
        continue;
      }

      const distXZ = Math.hypot(a.x - b.x, a.z - b.z);
      const tightOverlapDist = Math.max(3.2, Math.min(a.halfW, b.halfW) * 0.68);
      const intersects =
        distXZ <= a.halfW + b.halfW + 4.0 &&
        doSegmentsIntersect2D(a.x, a.z, aNext.x, aNext.z, b.x, b.z, bNext.x, bNext.z);

      if (!intersects && distXZ > tightOverlapDist) continue;
      rawPairs.push({ i, j, distXZ });
    }
  }

  interface CrossCluster {
    pairs: RawCrossPair[];
  }
  const clusters: CrossCluster[] = [];
  for (let p = 0; p < rawPairs.length; p++) {
    const rp = rawPairs[p];
    let assigned = false;
    for (let c = 0; c < clusters.length; c++) {
      const rep = clusters[c].pairs[0];
      if (
        (circIdxDist(rp.i, rep.i) <= 18 && circIdxDist(rp.j, rep.j) <= 18) ||
        (circIdxDist(rp.i, rep.j) <= 18 && circIdxDist(rp.j, rep.i) <= 18)
      ) {
        clusters[c].pairs.push(rp);
        assigned = true;
        break;
      }
    }
    if (!assigned) {
      clusters.push({ pairs: [rp] });
    }
  }

  const origY = stations.map((s) => s.y);
  const liftAmt = new Float64Array(stations.length);
  const bridgeCoreChecks: Array<{
    upperCenterIdx: number;
    upperIndices: number[];
    targetBridgeY: number;
    bumpHalfSpanM: number;
  }> = [];

  for (let c = 0; c < clusters.length; c++) {
    const pairs = clusters[c].pairs;
    let bestPair = pairs[0];
    const aSet = new Set<number>();
    const bSet = new Set<number>();
    for (let p = 0; p < pairs.length; p++) {
      const pr = pairs[p];
      if (pr.distXZ < bestPair.distXZ) bestPair = pr;
      if (circIdxDist(pr.i, bestPair.i) <= 20) {
        aSet.add(pr.i);
        bSet.add(pr.j);
      } else {
        aSet.add(pr.j);
        bSet.add(pr.i);
      }
    }

    const aIndices = Array.from(aSet);
    const bIndices = Array.from(bSet);
    const aHasBridge = aIndices.some((idx) => stations[idx].isBridge);
    const bHasBridge = bIndices.some((idx) => stations[idx].isBridge);

    let upperIsA = false;
    if (aHasBridge !== bHasBridge) {
      upperIsA = aHasBridge;
    } else if (Math.abs(origY[bestPair.i] - origY[bestPair.j]) >= 0.6) {
      upperIsA = origY[bestPair.i] > origY[bestPair.j];
    } else {
      upperIsA = false;
    }

    const upperCenterIdx = upperIsA ? bestPair.i : bestPair.j;
    const lowerCenterIdx = upperIsA ? bestPair.j : bestPair.i;
    const upperIndices = upperIsA ? aIndices : bIndices;
    const lowerIndices = upperIsA ? bIndices : aIndices;

    for (let k = 0; k < lowerIndices.length; k++) {
      stations[lowerIndices[k]].isUnderpass = true;
    }
    const lowerCrossRadius = stations[lowerCenterIdx].halfW + 3.0;
    for (let k = 0; k < stations.length; k++) {
      if (circArcDist(k, lowerCenterIdx) <= lowerCrossRadius) {
        stations[k].isUnderpass = true;
      }
    }

    let maxLowerOrigY = origY[lowerCenterIdx];
    for (let k = 0; k < lowerIndices.length; k++) {
      if (origY[lowerIndices[k]] > maxLowerOrigY) {
        maxLowerOrigY = origY[lowerIndices[k]];
      }
    }
    const upperCenterOrigY = origY[upperCenterIdx];
    const targetBridgeY = Math.max(upperCenterOrigY, maxLowerOrigY + 5.5);
    const rawDeltaY = Math.max(0, targetBridgeY - upperCenterOrigY);
    // Small headroom compensates for multi-pass Gaussian smoothing without needing a hard box clamp
    const deltaY = rawDeltaY > 0.01 ? rawDeltaY + 0.18 : 0;

    const plateauHalfM = Math.max(stations[lowerCenterIdx].halfW + 2.5, 6.5);
    const arcBetweenCenters = circArcDist(upperCenterIdx, lowerCenterIdx);
    const maxSafeRampM = Math.max(24.0, arcBetweenCenters - plateauHalfM - 6.0);
    const rampLenM = Math.min(95.0, maxSafeRampM);
    const upperSet = new Set(upperIndices);

    bridgeCoreChecks.push({
      upperCenterIdx,
      upperIndices,
      targetBridgeY,
      bumpHalfSpanM: Math.min(85.0, Math.max(28.0, plateauHalfM + rampLenM)),
    });

    for (let k = 0; k < stations.length; k++) {
      let dArc = circArcDist(k, upperCenterIdx);
      if (upperSet.has(k)) {
        dArc = 0;
      } else {
        for (let u = 0; u < upperIndices.length; u++) {
          const du = circArcDist(k, upperIndices[u]);
          if (du < dArc) dArc = du;
        }
      }

      if (dArc <= plateauHalfM) {
        liftAmt[k] = Math.max(liftAmt[k], deltaY);
        stations[k].isOverpass = true;
        stations[k].isBridge = true;
      } else if (dArc < plateauHalfM + rampLenM && !stations[k].isUnderpass) {
        const u = (dArc - plateauHalfM) / rampLenM;
        const factor = 0.5 * (1 + Math.cos(Math.PI * u));
        liftAmt[k] = Math.max(liftAmt[k], deltaY * factor);
        if (factor >= 0.35 || liftAmt[k] >= 1.5) {
          stations[k].isOverpass = true;
          stations[k].isBridge = true;
        } else if (liftAmt[k] >= 0.4) {
          stations[k].isBridge = true;
        }
      }
    }
  }

  // Apply lifted bridge elevations & smooth the entire transition zone continuously (NO hard plateau edge clamp!)
  const elevatedY = new Float64Array(stations.length);
  let hasAnyLift = false;
  for (let i = 0; i < stations.length; i++) {
    if (liftAmt[i] > 0.01) hasAnyLift = true;
    elevatedY[i] = origY[i] + liftAmt[i];
  }

  if (hasAnyLift && stations.length >= 5) {
    const buf = new Float64Array(stations.length);
    for (let pass = 0; pass < 10; pass++) {
      for (let i = 0; i < stations.length; i++) {
        // Blend smoothly across underpass entry/exit instead of hard-pinning a 19cm vertical step!
        const iM2 = closedLoop ? (i - 2 + totalStations) % totalStations : Math.max(0, i - 2);
        const iM1 = closedLoop ? (i - 1 + totalStations) % totalStations : Math.max(0, i - 1);
        const iP1 = closedLoop ? (i + 1) % totalStations : Math.min(totalStations - 1, i + 1);
        const iP2 = closedLoop ? (i + 2) % totalStations : Math.min(totalStations - 1, i + 2);
        const nearLift =
          liftAmt[i] > 0 ||
          liftAmt[iM1] > 0 ||
          liftAmt[iP1] > 0 ||
          liftAmt[iM2] > 0 ||
          liftAmt[iP2] > 0;
        if (!nearLift) {
          buf[i] = elevatedY[i];
          continue;
        }
        const smoothed =
          0.0625 * elevatedY[iM2] +
          0.25 * elevatedY[iM1] +
          0.375 * elevatedY[i] +
          0.25 * elevatedY[iP1] +
          0.0625 * elevatedY[iP2];
        // Keep interior underpass stations firmly grounded, but feather the outer boundary softly
        if (stations[i].isUnderpass && stations[iM1].isUnderpass && stations[iP1].isUnderpass) {
          buf[i] = elevatedY[i];
        } else if (stations[i].isUnderpass) {
          buf[i] = elevatedY[i] * 0.72 + smoothed * 0.28;
        } else {
          buf[i] = smoothed;
        }
      }
      elevatedY.set(buf);
    }

    // If smoothing pulled an exact crossing center below targetBridgeY, add a gentle full-width cosine bump (never a step!)
    for (let c = 0; c < bridgeCoreChecks.length; c++) {
      const check = bridgeCoreChecks[c];
      let minCoreY = Infinity;
      for (const idx of check.upperIndices) {
        if (elevatedY[idx] < minCoreY) minCoreY = elevatedY[idx];
      }
      const deficit = check.targetBridgeY - minCoreY;
      if (deficit > 0.02) {
        for (let k = 0; k < stations.length; k++) {
          if (stations[k].isUnderpass) continue;
          const dArc = circArcDist(k, check.upperCenterIdx);
          if (dArc < check.bumpHalfSpanM) {
            const u = dArc / check.bumpHalfSpanM;
            elevatedY[k] += deficit * 0.5 * (1 + Math.cos(Math.PI * u));
          }
        }
      }
    }
  }

  // Eliminate vertical cliffs across tight hairpin bends where entry and exit pass close in XZ
  // (e.g. R = 3–10m switchbacks where a 10–13% hill creates a 0.5–4.4m step between overlapping legs!).
  if (stations.length >= 24) {
    const buf = new Float64Array(stations.length);
    // 1a. Detect overlapping/close same-layer curve legs (non-bridge, 4 <= ringDist <= 44)
    const overlapPairs: Array<{ a: number; b: number; w: number }> = [];
    const isHairpinZone = new Uint8Array(stations.length);
    for (let i = 0; i < stations.length; i++) {
      if (stations[i].isOverpass || stations[i].isUnderpass || stations[i].isBridge) continue;
      if (stations[i].curvatureRadPerM > 0.05) {
        for (let k = -12; k <= 12; k++) {
          const idx = closedLoop
            ? (i + k + totalStations) % totalStations
            : Math.max(0, Math.min(totalStations - 1, i + k));
          if (!stations[idx].isOverpass && !stations[idx].isUnderpass && !stations[idx].isBridge) {
            isHairpinZone[idx] = 1;
          }
        }
      }
      const jMax = closedLoop
        ? Math.min(stations.length - 1, i + 80)
        : Math.min(stations.length - 1, i + 80);
      for (let j = i + 4; j <= jMax; j++) {
        if (closedLoop && stations.length - (j - i) < 4) continue;
        if (stations[j].isOverpass || stations[j].isUnderpass || stations[j].isBridge) continue;
        // Require genuinely curving/opposing legs (>75 deg turn) so consecutive stations on a straight road never match!
        const tanDot = stations[i].tanX * stations[j].tanX + stations[i].tanZ * stations[j].tanZ;
        if (tanDot >= 0.25) continue;
        const limit = stations[i].halfW + stations[j].halfW + 3.0;
        const dx = stations[j].x - stations[i].x;
        const dz = stations[j].z - stations[i].z;
        const dSq = dx * dx + dz * dz;
        if (dSq >= limit * limit) continue;
        const d = Math.sqrt(dSq);
        // Stronger pull when the two legs genuinely touch or overlap in XZ
        const w = Math.max(0, Math.min(1, (limit - d) / Math.max(2.0, limit * 0.55)));
        if (w > 0.02) {
          overlapPairs.push({ a: i, b: j, w });
          // Expand hairpin smoothing halo smoothly around both legs
          for (let k = -10; k <= 10; k++) {
            const ia = closedLoop ? (i + k + totalStations) % totalStations : Math.max(0, Math.min(totalStations - 1, i + k));
            const ib = closedLoop ? (j + k + totalStations) % totalStations : Math.max(0, Math.min(totalStations - 1, j + k));
            if (!stations[ia].isOverpass && !stations[ia].isUnderpass && !stations[ia].isBridge) isHairpinZone[ia] = 1;
            if (!stations[ib].isOverpass && !stations[ib].isUnderpass && !stations[ib].isBridge) isHairpinZone[ib] = 1;
          }
        }
      }
    }

    const shouldRunPostSmooth = stations.length >= 200 || overlapPairs.length > 0;
    if (!shouldRunPostSmooth) {
      // Nothing to equalize on short non-overlapping tracks; preserve pure slope profile
    } else {
      // 1b. Iteratively relax overlapping hairpin legs to a shared level & feather smoothly along approach/exit
      const relaxPasses = overlapPairs.length > 0 ? 28 : 16;
      for (let pass = 0; pass < relaxPasses; pass++) {
        for (let p = 0; p < overlapPairs.length; p++) {
          const pair = overlapPairs[p];
          const avg = (elevatedY[pair.a] + elevatedY[pair.b]) * 0.5;
          const alpha = 0.45 * pair.w;
          elevatedY[pair.a] += (avg - elevatedY[pair.a]) * alpha;
          elevatedY[pair.b] += (avg - elevatedY[pair.b]) * alpha;
        }
        for (let i = 0; i < stations.length; i++) {
          if (!isHairpinZone[i]) {
            buf[i] = elevatedY[i];
            continue;
          }
          const iM2 = closedLoop ? (i - 2 + totalStations) % totalStations : Math.max(0, i - 2);
          const iM1 = closedLoop ? (i - 1 + totalStations) % totalStations : Math.max(0, i - 1);
          const iP1 = closedLoop ? (i + 1) % totalStations : Math.min(totalStations - 1, i + 1);
          const iP2 = closedLoop ? (i + 2) % totalStations : Math.min(totalStations - 1, i + 2);
          buf[i] =
            0.1 * elevatedY[iM2] +
            0.2 * elevatedY[iM1] +
            0.4 * elevatedY[i] +
            0.2 * elevatedY[iP1] +
            0.1 * elevatedY[iP2];
        }
        elevatedY.set(buf);
      }

    // 2. Global post-lift grade-clamp & C2 curvature smoothing (preserves overpass core clearance!)
    const isProtectedCore = new Uint8Array(stations.length);
    for (let c = 0; c < bridgeCoreChecks.length; c++) {
      for (const idx of bridgeCoreChecks[c].upperIndices) isProtectedCore[idx] = 1;
    }
    const MAX_POST_GRADE = 0.145;
    for (let pass = 0; pass < 10; pass++) {
      for (let i = 1; i < stations.length; i++) {
        if (isProtectedCore[i]) continue;
        const ds = Math.max(
          0.5,
          Math.hypot(stations[i].x - stations[i - 1].x, stations[i].z - stations[i - 1].z)
        );
        elevatedY[i] = Math.max(
          elevatedY[i - 1] - MAX_POST_GRADE * ds,
          Math.min(elevatedY[i - 1] + MAX_POST_GRADE * ds, elevatedY[i])
        );
      }
      for (let i = stations.length - 2; i >= 0; i--) {
        if (isProtectedCore[i]) continue;
        const ds = Math.max(
          0.5,
          Math.hypot(stations[i + 1].x - stations[i].x, stations[i + 1].z - stations[i].z)
        );
        elevatedY[i] = Math.max(
          elevatedY[i + 1] - MAX_POST_GRADE * ds,
          Math.min(elevatedY[i + 1] + MAX_POST_GRADE * ds, elevatedY[i])
        );
      }
      for (let p = 0; p < overlapPairs.length; p++) {
        const pair = overlapPairs[p];
        if (isProtectedCore[pair.a] || isProtectedCore[pair.b]) continue;
        const avg = (elevatedY[pair.a] + elevatedY[pair.b]) * 0.5;
        const alpha = 0.5 * pair.w;
        elevatedY[pair.a] += (avg - elevatedY[pair.a]) * alpha;
        elevatedY[pair.b] += (avg - elevatedY[pair.b]) * alpha;
      }
      for (let i = 0; i < stations.length; i++) {
        if (isProtectedCore[i]) {
          buf[i] = elevatedY[i];
          continue;
        }
        const iM1 = closedLoop ? (i - 1 + totalStations) % totalStations : Math.max(0, i - 1);
        const iP1 = closedLoop ? (i + 1) % totalStations : Math.min(totalStations - 1, i + 1);
        const iM2 = closedLoop ? (i - 2 + totalStations) % totalStations : Math.max(0, i - 2);
        const iP2 = closedLoop ? (i + 2) % totalStations : Math.min(totalStations - 1, i + 2);
        // Arc-length proportional smoothing so short spline chords (e.g. ds=0.7m) never spike grade!
        const dsM1 = Math.max(0.25, Math.hypot(stations[i].x - stations[iM1].x, stations[i].z - stations[iM1].z));
        const dsP1 = Math.max(0.25, Math.hypot(stations[iP1].x - stations[i].x, stations[iP1].z - stations[i].z));
        const dsM2 = dsM1 + Math.max(0.25, Math.hypot(stations[iM1].x - stations[iM2].x, stations[iM1].z - stations[iM2].z));
        const dsP2 = dsP1 + Math.max(0.25, Math.hypot(stations[iP2].x - stations[iP1].x, stations[iP2].z - stations[iP1].z));
        const yLin1 = (elevatedY[iM1] * dsP1 + elevatedY[iP1] * dsM1) / (dsM1 + dsP1);
        const yLin2 = (elevatedY[iM2] * dsP2 + elevatedY[iP2] * dsM2) / (dsM2 + dsP2);
        buf[i] = elevatedY[i] * 0.4 + yLin1 * 0.42 + yLin2 * 0.18;
      }
      elevatedY.set(buf);
    }

    // Final hard grade envelope after smoothing so NO short chord can exceed 14.5%
    for (let i = 1; i < stations.length; i++) {
      if (isProtectedCore[i]) continue;
      const ds = Math.max(0.25, Math.hypot(stations[i].x - stations[i - 1].x, stations[i].z - stations[i - 1].z));
      elevatedY[i] = Math.max(
        elevatedY[i - 1] - MAX_POST_GRADE * ds,
        Math.min(elevatedY[i - 1] + MAX_POST_GRADE * ds, elevatedY[i])
      );
    }
    for (let i = stations.length - 2; i >= 0; i--) {
      if (isProtectedCore[i]) continue;
      const ds = Math.max(0.25, Math.hypot(stations[i + 1].x - stations[i].x, stations[i + 1].z - stations[i].z));
      elevatedY[i] = Math.max(
        elevatedY[i + 1] - MAX_POST_GRADE * ds,
        Math.min(elevatedY[i + 1] + MAX_POST_GRADE * ds, elevatedY[i])
      );
    }

    // Re-check closed-loop seam smoothness at index 0 <-> n-1
    if (closedLoop && stations.length >= 10) {
      const avgSeam = (elevatedY[0] + elevatedY[totalStations - 1]) * 0.5;
      for (let k = -4; k <= 4; k++) {
        const idx = (k + totalStations) % totalStations;
        if (isProtectedCore[idx]) continue;
        const w = 0.55 * (1 - Math.abs(k) / 5);
        elevatedY[idx] = elevatedY[idx] * (1 - w) + avgSeam * w;
      }
    }
    } // end shouldRunPostSmooth
  }

  minY = Infinity;
  maxY = -Infinity;
  for (let i = 0; i < stations.length; i++) {
    stations[i].y = elevatedY[i];
    if (elevatedY[i] < minY) minY = elevatedY[i];
    if (elevatedY[i] > maxY) maxY = elevatedY[i];
  }
  for (let i = 0; i < stations.length; i++) {
    const prevIdx = closedLoop ? (i - 1 + totalStations) % totalStations : Math.max(0, i - 1);
    const nextIdx = closedLoop ? (i + 1) % totalStations : Math.min(totalStations - 1, i + 1);
    const sPrev = stations[prevIdx];
    const sNext = stations[nextIdx];
    const dsXZ = Math.max(
      0.5,
      Math.hypot(sNext.x - stations[i].x, sNext.z - stations[i].z) +
        Math.hypot(stations[i].x - sPrev.x, stations[i].z - sPrev.z)
    );
    const dy = sNext.y - sPrev.y;
    const len3 = Math.hypot(dsXZ, dy);
    stations[i].tanY = len3 > 1e-5 ? dy / len3 : 0;
  }
  // Lightly smooth longitudinal tanY across neighbors so road surface normals never step at segment joints
  if (stations.length >= 3) {
    const rawTanY = stations.map((s) => s.tanY);
    for (let i = 0; i < stations.length; i++) {
      const prevIdx = closedLoop ? (i - 1 + totalStations) % totalStations : Math.max(0, i - 1);
      const nextIdx = closedLoop ? (i + 1) % totalStations : Math.min(totalStations - 1, i + 1);
      stations[i].tanY = 0.25 * rawTanY[prevIdx] + 0.5 * rawTanY[i] + 0.25 * rawTanY[nextIdx];
    }
  }

  // Reconcile scenario barriers after overpass/bridge promotion & taper track runoff widths smoothly
  if (scenario === 'track' && stations.length >= 3) {
    const rawL = stations.map((s) => s.runoffLeftM);
    const rawR = stations.map((s) => s.runoffRightM);
    const smoothL = smoothWidthProfile(smoothWidthProfile(rawL, closedLoop), closedLoop);
    const smoothR = smoothWidthProfile(smoothWidthProfile(rawR, closedLoop), closedLoop);
    for (let i = 0; i < stations.length; i++) {
      stations[i].runoffLeftM = smoothL[i];
      stations[i].runoffRightM = smoothR[i];
    }
  }
  // Track-priority building placement (in 'circuit' & 'rally'):
  // Preserve the real track geometry, width, curbs, and barriers completely unobstructed.
  // Any building polygon whose vertices/edges encroach inside (halfW * miter + roadside margin)
  // is rigidly shifted outward onto its own side of the road so it sits neatly at the roadside.
  // Only buildings that exceed maxShiftM or remain overlapping any road segment (e.g. wedged
  // between parallel streets or spanning the entire carriageway) are discarded.
  const keptRawBuildings: RealWorldBuildingPolygon[] = [];
  if (scenario !== 'track' && rawBuildings.length > 0 && stations.length >= 2) {
    const segCnt = closedLoop ? stations.length : stations.length - 1;
    const SIDE_MARGIN_M = scenario === 'circuit' ? 2.2 : 1.6;
    const MAX_SHIFT_M = 18.0;

    // Build spatial grid of road segments padded generously to catch wide buildings & curves
    const maxRoadPad = stations.reduce((acc, s) => Math.max(acc, s.halfW * 1.25), 6) + SIDE_MARGIN_M + 8;
    const roughRoadGrid = new Map<number, number[]>();
    for (let i = 0; i < segCnt; i++) {
      const a = stations[i];
      const b = stations[(i + 1) % stations.length];
      addBoxToGrid(
        roughRoadGrid,
        i,
        Math.min(a.x, b.x) - maxRoadPad,
        Math.max(a.x, b.x) + maxRoadPad,
        Math.min(a.z, b.z) - maxRoadPad,
        Math.max(a.z, b.z) + maxRoadPad,
        24
      );
    }

    const gatherGridSegs = (minX: number, maxX: number, minZ: number, maxZ: number): number[] => {
      const seen = new Set<number>();
      const out: number[] = [];
      const x0 = Math.floor(minX / GRID_CELL_SIZE);
      const x1 = Math.floor(maxX / GRID_CELL_SIZE);
      const z0 = Math.floor(minZ / GRID_CELL_SIZE);
      const z1 = Math.floor(maxZ / GRID_CELL_SIZE);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const cell = roughRoadGrid.get(gridKey(gx, gz));
          if (!cell) continue;
          for (let k = 0; k < cell.length; k++) {
            const idx = cell[k];
            if (!seen.has(idx)) {
              seen.add(idx);
              out.push(idx);
            }
          }
        }
      }
      return out;
    };

    const getSamplePoints = (poly: ReadonlyArray<{ x: number; z: number }>): Array<{ x: number; z: number }> => {
      const pts: Array<{ x: number; z: number }> = [];
      for (let pIdx = 0; pIdx < poly.length; pIdx++) {
        const p0 = poly[pIdx];
        const p1 = poly[(pIdx + 1) % poly.length];
        pts.push(p0);
        const edgeLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const steps = Math.ceil(edgeLen / 1.8);
        for (let st = 1; st < steps; st++) {
          const ft = st / steps;
          pts.push({ x: p0.x + (p1.x - p0.x) * ft, z: p0.z + (p1.z - p0.z) * ft });
        }
      }
      return pts;
    };

    const polyAreaXZ = (poly: ReadonlyArray<{ x: number; z: number }>): number => {
      let a = 0;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        a += p.x * q.z - q.x * p.z;
      }
      return Math.abs(a) * 0.5;
    };

    // Fallback for dense curved/hairpin blocks wedged between two streets (like Siena's Ravacciano):
    // retract only encroaching vertices outward from their nearest road segment (keeping the
    // real building silhouette present instead of turning the entire block into bare grass!).
    const retractPolygonFromRoads = (
      origPoly: ReadonlyArray<{ x: number; z: number }>,
      origCx: number,
      origCz: number
    ): Array<{ x: number; z: number }> | null => {
      const work = origPoly.map((p) => ({ x: p.x, z: p.z }));
      const origArea = polyAreaXZ(origPoly);
      if (origArea < 18) return null;

      // Never salvage a building whose own centroid sits ON the road asphalt centerline
      const cSegs = gatherGridSegs(origCx - 12, origCx + 12, origCz - 12, origCz + 12);
      for (let sIdx = 0; sIdx < cSegs.length; sIdx++) {
        const idx = cSegs[sIdx];
        const a = stations[idx];
        const c = stations[(idx + 1) % stations.length];
        const cp = closestPointOnSegment2D(origCx, origCz, a.x, a.z, c.x, c.z);
        const halfW = a.halfW + (c.halfW - a.halfW) * cp.t;
        if (cp.distSq < (halfW + 0.5) * (halfW + 0.5)) {
          return null;
        }
      }

      for (let iter = 0; iter < 6; iter++) {
        let movedAny = false;
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let k = 0; k < work.length; k++) {
          const p = work[k];
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
        }
        const nearSegs = gatherGridSegs(minX - 4, maxX + 4, minZ - 4, maxZ + 4);
        if (nearSegs.length === 0) break;

        for (let k = 0; k < work.length; k++) {
          const p = work[k];
          let pushX = 0;
          let pushZ = 0;
          let maxNeed = 0;

          for (let sIdx = 0; sIdx < nearSegs.length; sIdx++) {
            const idx = nearSegs[sIdx];
            const a = stations[idx];
            const c = stations[(idx + 1) % stations.length];
            const cp = closestPointOnSegment2D(p.x, p.z, a.x, a.z, c.x, c.z);
            const halfW = a.halfW + (c.halfW - a.halfW) * cp.t;
            const miter = Math.min(1.25, Math.max(a.miterScale, c.miterScale));
            const requiredClear = halfW * miter + SIDE_MARGIN_M;
            const dist = Math.sqrt(cp.distSq);
            if (dist < requiredClear) {
              const need = requiredClear - dist + 0.2;
              if (need > maxNeed) {
                maxNeed = need;
                let dx = p.x - cp.x;
                let dz = p.z - cp.z;
                let dl = Math.hypot(dx, dz);
                if (dl < 0.05) {
                  dx = origCx - cp.x;
                  dz = origCz - cp.z;
                  dl = Math.hypot(dx, dz);
                }
                if (dl > 0.05) {
                  pushX = (dx / dl) * need;
                  pushZ = (dz / dl) * need;
                }
              }
            }
          }
          if (maxNeed > 0.02) {
            // Pull slightly toward centroid when vertex was wedged deep on road centerline
            const towardCx = origCx - p.x;
            const towardCz = origCz - p.z;
            const cLen = Math.hypot(towardCx, towardCz);
            if (cLen > 0.5 && maxNeed > 2.0) {
              const blend = Math.min(0.65, maxNeed / 6.0);
              p.x += pushX * (1 - blend) + (towardCx / cLen) * Math.min(maxNeed, cLen * 0.55) * blend;
              p.z += pushZ * (1 - blend) + (towardCz / cLen) * Math.min(maxNeed, cLen * 0.55) * blend;
            } else {
              p.x += pushX;
              p.z += pushZ;
            }
            movedAny = true;
          }
        }
        if (!movedAny) break;
      }

      const newArea = polyAreaXZ(work);
      if (newArea < Math.max(14, origArea * 0.22)) return null;
      return work;
    };

    const verifyZeroOverlap = (poly: ReadonlyArray<{ x: number; z: number }>): boolean => {
      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinZ = Infinity;
      let bMaxZ = -Infinity;
      for (let k = 0; k < poly.length; k++) {
        const p = poly[k];
        if (p.x < bMinX) bMinX = p.x;
        if (p.x > bMaxX) bMaxX = p.x;
        if (p.z < bMinZ) bMinZ = p.z;
        if (p.z > bMaxZ) bMaxZ = p.z;
      }
      const finalNearSegs = gatherGridSegs(bMinX - 3, bMaxX + 3, bMinZ - 3, bMaxZ + 3);
      if (finalNearSegs.length === 0) return true;
      const finalSamples = getSamplePoints(poly);
      for (let sIdx = 0; sIdx < finalNearSegs.length; sIdx++) {
        const idx = finalNearSegs[sIdx];
        const a = stations[idx];
        const c = stations[(idx + 1) % stations.length];
        const midX = (a.x + c.x) * 0.5;
        const midZ = (a.z + c.z) * 0.5;
        if (pointInPolygonXZ(midX, midZ, poly) || pointInPolygonXZ(a.x, a.z, poly)) {
          return false;
        }
        for (let k = 0; k < finalSamples.length; k++) {
          const p = finalSamples[k];
          const cp = closestPointOnSegment2D(p.x, p.z, a.x, a.z, c.x, c.z);
          const halfW = a.halfW + (c.halfW - a.halfW) * cp.t;
          const miter = Math.min(1.25, Math.max(a.miterScale, c.miterScale));
          const requiredClear = halfW * miter + SIDE_MARGIN_M - 0.25;
          if (cp.distSq < requiredClear * requiredClear) {
            return false;
          }
        }
      }
      return true;
    };

    const keptBuildingGrid = new Map<number, number[]>();

    for (let bi = 0; bi < rawBuildings.length; bi++) {
      const b = rawBuildings[bi];
      if (b.pointsXZ.length < 3) continue;

      const baseSamples = getSamplePoints(b.pointsXZ);
      let shiftX = 0;
      let shiftZ = 0;
      let valid = true;

      for (let iter = 0; iter < 5; iter++) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let k = 0; k < b.pointsXZ.length; k++) {
          const px = b.pointsXZ[k].x + shiftX;
          const pz = b.pointsXZ[k].z + shiftZ;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }

        const nearSegs = gatherGridSegs(minX - 4, maxX + 4, minZ - 4, maxZ + 4);
        if (nearSegs.length === 0) break;

        const curCx = b.centroidX + shiftX;
        const curCz = b.centroidZ + shiftZ;

        // Track the largest outward push needed across any encroached road segment
        let bestNeeded = 0;
        let pushDirX = 0;
        let pushDirZ = 0;

        for (let sIdx = 0; sIdx < nearSegs.length; sIdx++) {
          const idx = nearSegs[sIdx];
          const a = stations[idx];
          const c = stations[(idx + 1) % stations.length];
          const segDx = c.x - a.x;
          const segDz = c.z - a.z;
          const segLen = Math.hypot(segDx, segDz);
          if (segLen < 1e-4) continue;
          const rx = -segDz / segLen;
          const rz = segDx / segLen;

          const cpCenter = closestPointOnSegment2D(curCx, curCz, a.x, a.z, c.x, c.z);
          const sideDot = (curCx - cpCenter.x) * rx + (curCz - cpCenter.z) * rz;
          const sideSign = sideDot >= 0 ? 1 : -1;

          let segMaxPush = 0;
          for (let k = 0; k < baseSamples.length; k++) {
            const px = baseSamples[k].x + shiftX;
            const pz = baseSamples[k].z + shiftZ;
            const cp = closestPointOnSegment2D(px, pz, a.x, a.z, c.x, c.z);
            const halfW = a.halfW + (c.halfW - a.halfW) * cp.t;
            const miter = Math.min(1.25, Math.max(a.miterScale, c.miterScale));
            const requiredClear = halfW * miter + SIDE_MARGIN_M;
            const dist = Math.sqrt(cp.distSq);
            if (dist < requiredClear) {
              const signedLat = ((px - cp.x) * rx + (pz - cp.z) * rz) * sideSign;
              const needed = Math.max(requiredClear - dist, requiredClear - signedLat) + 0.12;
              if (needed > segMaxPush) {
                segMaxPush = needed;
              }
            }
          }

          if (segMaxPush > bestNeeded) {
            bestNeeded = segMaxPush;
            pushDirX = rx * sideSign;
            pushDirZ = rz * sideSign;
          }
        }

        if (bestNeeded <= 0.05) {
          break;
        }

        shiftX += pushDirX * bestNeeded;
        shiftZ += pushDirZ * bestNeeded;

        if (Math.hypot(shiftX, shiftZ) > MAX_SHIFT_M) {
          valid = false;
          break;
        }
      }

      let finalPoly: Array<{ x: number; z: number }> | null = valid
        ? shiftX !== 0 || shiftZ !== 0
          ? b.pointsXZ.map((p) => ({ x: p.x + shiftX, z: p.z + shiftZ }))
          : b.pointsXZ
        : null;

      if (!finalPoly || !verifyZeroOverlap(finalPoly)) {
        // Fallback: gently retract only the encroaching corners of the original polygon
        const retracted = retractPolygonFromRoads(b.pointsXZ, b.centroidX, b.centroidZ);
        if (retracted && verifyZeroOverlap(retracted)) {
          finalPoly = retracted;
        } else {
          finalPoly = null;
        }
      }

      if (!finalPoly) continue;

      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinZ = Infinity;
      let bMaxZ = -Infinity;
      let sumX = 0;
      let sumZ = 0;
      for (let k = 0; k < finalPoly.length; k++) {
        const p = finalPoly[k];
        if (p.x < bMinX) bMinX = p.x;
        if (p.x > bMaxX) bMaxX = p.x;
        if (p.z < bMinZ) bMinZ = p.z;
        if (p.z > bMaxZ) bMaxZ = p.z;
        sumX += p.x;
        sumZ += p.z;
      }
      const keptCx = sumX / finalPoly.length;
      const keptCz = sumZ / finalPoly.length;

      const keptBuilding: RealWorldBuildingPolygon =
        finalPoly !== b.pointsXZ
          ? {
              ...b,
              pointsXZ: finalPoly,
              centroidX: keptCx,
              centroidZ: keptCz,
            }
          : b;

      const kIdx = keptRawBuildings.length;
      keptRawBuildings.push(keptBuilding);
      addBoxToGrid(keptBuildingGrid, kIdx, bMinX - 12, bMaxX + 12, bMinZ - 12, bMaxZ + 12, 24);
    }

    // Recompute isUrbanZone against kept/shifted roadside buildings (< 38m)
    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      const nearB = queryGridNeighborhood(keptBuildingGrid, s.x, s.z, 2);
      let isUrban = false;
      for (let k = 0; k < nearB.length; k++) {
        const b = keptRawBuildings[nearB[k]];
        if (Math.hypot(s.x - b.centroidX, s.z - b.centroidZ) < 38) {
          isUrban = true;
          break;
        }
      }
      s.isUrbanZone = isUrban;
    }
  }

  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    if (scenario === 'circuit') {
      const needsWall = s.isUrbanZone || s.isBridge || s.isOverpass;
      s.barrierStyle = needsWall ? 'concrete' : 'none';
      s.hasLeftBarrier = needsWall;
      s.hasRightBarrier = needsWall;
    } else if (scenario === 'rally') {
      const needsGuardrail =
        s.isBridge ||
        s.isOverpass ||
        (!s.isUrbanZone && (s.isTightCorner || Math.abs(s.tanY) > 0.065));
      s.barrierStyle = needsGuardrail ? 'guardrail' : 'none';
      s.hasLeftBarrier = needsGuardrail;
      s.hasRightBarrier = needsGuardrail;
    }
  }

  // Build road segments & index them in roadGrid
  const segments: CompiledRoadSegment[] = [];
  const roadGrid = new Map<number, number[]>();
  const segCount = closedLoop ? stations.length : stations.length - 1;
  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const s1 = stations[(i + 1) % stations.length];
    const abx = s1.x - s0.x;
    const abz = s1.z - s0.z;
    const lenSq = abx * abx + abz * abz;
    const lenM = Math.sqrt(lenSq);
    const maxEdgePad =
      Math.max(s0.halfW, s1.halfW) +
      Math.max(s0.runoffLeftM, s0.runoffRightM, s1.runoffLeftM, s1.runoffRightM) +
      6;
    const seg: CompiledRoadSegment = {
      index: i,
      ax: s0.x,
      ay: s0.y,
      az: s0.z,
      bx: s1.x,
      by: s1.y,
      bz: s1.z,
      abx,
      abz,
      lenSq,
      lenM,
      minX: Math.min(s0.x, s1.x) - maxEdgePad,
      maxX: Math.max(s0.x, s1.x) + maxEdgePad,
      minZ: Math.min(s0.z, s1.z) - maxEdgePad,
      maxZ: Math.max(s0.z, s1.z) + maxEdgePad,
      halfW0: s0.halfW,
      halfW1: s1.halfW,
      surface: s0.surface,
      tanY: (s0.tanY + s1.tanY) * 0.5,
      isBridge: s0.isBridge || s1.isBridge,
      isOverpass: s0.isOverpass || s1.isOverpass,
      isUnderpass: s0.isUnderpass || s1.isUnderpass,
      runoffLeftM: Math.max(s0.runoffLeftM, s1.runoffLeftM),
      runoffRightM: Math.max(s0.runoffRightM, s1.runoffRightM),
    };
    segments.push(seg);
    addBoxToGrid(roadGrid, i, seg.minX, seg.maxX, seg.minZ, seg.maxZ, 24);
  }

  // Build outer barrier segments using clamped miter offset (<= 1.25) and excluding segments
  // that fold backwards inside tight hairpins or overlap another distant road carriageway.
  const barrierSegments: CompiledBarrierSegment[] = [];
  const barrierGrid = new Map<number, number[]>();
  const getSideBarrierOffset = (s: CompiledTrackStation, sideSign: -1 | 1): number => {
    const curbExtra = s.hasCurbs ? 1.05 : 0.35;
    const runoffExtra = sideSign < 0 ? s.runoffLeftM : s.runoffRightM;
    return s.halfW + curbExtra + runoffExtra + 0.55;
  };

  const isBarrierInsideDistantRoad = (
    stationIdx: number,
    midY: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): boolean => {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const nearSegIdxs = queryGridNeighborhood(roadGrid, mx, mz, 1);
    const checkPts: ReadonlyArray<[number, number]> = [
      [ax, az],
      [ax + (bx - ax) * 0.25, az + (bz - az) * 0.25],
      [mx, mz],
      [ax + (bx - ax) * 0.75, az + (bz - az) * 0.75],
      [bx, bz],
    ];
    const ringDistSeg = (a: number, b: number): number => {
      const raw = Math.abs(a - b);
      return closedLoop ? Math.min(raw, stations.length - raw) : raw;
    };
    for (let k = 0; k < nearSegIdxs.length; k++) {
      const seg = segments[nearSegIdxs[k]];
      // Skip adjacent stations along the SAME tight bend so barriers don't break into exposed wall end-caps
      if (ringDistSeg(seg.index, stationIdx) <= 7) continue;

      const segMidY = (seg.ay + seg.by) * 0.5;
      if (Math.abs(segMidY - midY) > 3.6) continue;

      for (let pIdx = 0; pIdx < checkPts.length; pIdx++) {
        const [px, pz] = checkPts[pIdx];
        if (px < seg.minX || px > seg.maxX || pz < seg.minZ || pz > seg.maxZ) continue;
        const cp = closestPointOnSegment2D(px, pz, seg.ax, seg.az, seg.bx, seg.bz);
        const segHalfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
        const limit = segHalfW + 0.35;
        if (cp.distSq < limit * limit) {
          return true;
        }
      }
    }
    return false;
  };

  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const s1 = stations[(i + 1) % stations.length];
    const midTanX = s0.tanX + s1.tanX;
    const midTanZ = s0.tanZ + s1.tanZ;
    const midTanLen = Math.hypot(midTanX, midTanZ);
    const midY = (s0.y + s1.y) * 0.5;

    for (const sideSign of [-1, 1] as const) {
      const enabled =
        sideSign < 0
          ? s0.hasLeftBarrier || s1.hasLeftBarrier
          : s0.hasRightBarrier || s1.hasRightBarrier;
      if (!enabled) continue;
      const style = s0.barrierStyle !== 'none' ? s0.barrierStyle : s1.barrierStyle;
      if (style === 'none') continue;

      const off0 = getSideBarrierOffset(s0, sideSign) * s0.miterScale;
      const off1 = getSideBarrierOffset(s1, sideSign) * s1.miterScale;
      const ax = s0.x + s0.miterDirX * sideSign * off0;
      const az = s0.z + s0.miterDirZ * sideSign * off0;
      const bx = s1.x + s1.miterDirX * sideSign * off1;
      const bz = s1.z + s1.miterDirZ * sideSign * off1;
      const dx = bx - ax;
      const dz = bz - az;
      const lenM = Math.hypot(dx, dz);
      if (lenM < 0.25) continue;

      // Skip inverted/bow-tie barrier segments that fold backward inside acute turns
      if (midTanLen > 1e-4 && (dx * midTanX + dz * midTanZ) <= 0) continue;

      // Skip any side barrier falling inside another road carriageway of the same track
      if (isBarrierInsideDistantRoad(i, midY, ax, az, bx, bz)) continue;

      const tx = dx / lenM;
      const tz = dz / lenM;
      // Inward normal pointing toward road center
      let nx = -tz;
      let nz = tx;
      const midToCenterX = (s0.x + s1.x) * 0.5 - (ax + bx) * 0.5;
      const midToCenterZ = (s0.z + s1.z) * 0.5 - (az + bz) * 0.5;
      if (nx * midToCenterX + nz * midToCenterZ < 0) {
        nx = -nx;
        nz = -nz;
      }

      const minBarrierY = Math.min(s0.y, s1.y) - 0.6;
      const maxBarrierY = Math.max(s0.y, s1.y) + 1.4;
      const bIdx = barrierSegments.length;
      barrierSegments.push({
        ax,
        ay: s0.y,
        az,
        bx,
        by: s1.y,
        bz,
        nx,
        nz,
        tx,
        tz,
        lenM,
        minY: minBarrierY,
        maxY: maxBarrierY,
        sideSign,
        style,
        isBridge: s0.isBridge || s1.isBridge,
      });
      addBoxToGrid(
        barrierGrid,
        bIdx,
        Math.min(ax, bx),
        Math.max(ax, bx),
        Math.min(az, bz),
        Math.max(az, bz),
        3
      );
    }
  }

  // Coastal sea & water polygon setup
  const baseElevationM = pts[0].rawElevationM - pts[0].y;
  const seaLevelLocalY = -baseElevationM;
  const hasCoastalWaterPoly = data.waterPolygons.some((w) =>
    /ocean|sea|bay|harbour|dock|coast/i.test(w.waterClass)
  );
  const hasCoastalSea = data.stats.minElevationM < 80 || hasCoastalWaterPoly;

  const waterRegions: CompiledWaterRegion[] = [];
  const waterGrid = new Map<number, number[]>();
  for (let wi = 0; wi < data.waterPolygons.length; wi++) {
    const w: RealWorldWaterPolygon = data.waterPolygons[wi];
    if (w.pointsXZ.length < 3) continue;
    let wMinX = Infinity;
    let wMaxX = -Infinity;
    let wMinZ = Infinity;
    let wMaxZ = -Infinity;
    for (let k = 0; k < w.pointsXZ.length; k++) {
      const p = w.pointsXZ[k];
      if (p.x < wMinX) wMinX = p.x;
      if (p.x > wMaxX) wMaxX = p.x;
      if (p.z < wMinZ) wMinZ = p.z;
      if (p.z > wMaxZ) wMaxZ = p.z;
    }
    const idx = waterRegions.length;
    waterRegions.push({
      id: w.id,
      polygon: w.pointsXZ,
      minX: wMinX,
      maxX: wMaxX,
      minZ: wMinZ,
      maxZ: wMaxZ,
      waterClass: w.waterClass,
    });
    addBoxToGrid(waterGrid, idx, wMinX, wMaxX, wMinZ, wMaxZ, 4);
  }

  // IDW elevation anchors along the track (~every 35m) for continuous surrounding mountain relief
  const idwAnchors: Array<{ x: number; y: number; z: number }> = [];
  const anchorStep = Math.max(1, Math.floor(stations.length / 180));
  for (let i = 0; i < stations.length; i += anchorStep) {
    const s = stations[i];
    idwAnchors.push({ x: s.x, y: s.y, z: s.z });
  }

  // Compile buildings (omitted when scenario === 'track'!)
  const buildings: CompiledBuildingCollider[] = [];
  const buildingGrid = new Map<number, number[]>();

  // Temporary partial object for sampling terrain ground height at building centroids
  const baseHalfInfo = {
    source: data,
    scenario,
    closedLoop,
    curve,
    stations,
    segments,
    barrierSegments,
    buildings,
    bridgePiers: [] as CompiledBridgePier[],
    waterRegions,
    totalLengthM,
    minX,
    maxX,
    minZ,
    maxZ,
    minY,
    maxY,
    boundM: 600,
    baseElevationM,
    hasCoastalSea,
    seaLevelLocalY,
    spawnPose: { x: 0, y: 0, z: 0, yawRad: 0 },
    startTangent: { x: 0, y: 0, z: -1 },
    roadGrid,
    barrierGrid,
    buildingGrid,
    waterGrid,
    pierGrid: new Map<number, number[]>(),
    idwAnchors,
  };

  const splineClearance = buildSplineClearanceIndex(
    { curve, stations, closedLoop, totalLengthM },
    2.0
  );

  if (scenario !== 'track') {
    const buildingCandidates: Array<{ b: RealWorldBuildingPolygon; minDistSq: number; nearestRoadY: number | null }> = [];
    for (let bi = 0; bi < keptRawBuildings.length; bi++) {
      const b: RealWorldBuildingPolygon = keptRawBuildings[bi];
      let minDistSq = Infinity;
      let nearestRoadY: number | null = null;
      const nearCheck = queryGridNeighborhood(roadGrid, b.centroidX, b.centroidZ, 2);
      for (let k = 0; k < nearCheck.length; k++) {
        const seg = segments[nearCheck[k]];
        const cp = closestPointOnSegment2D(b.centroidX, b.centroidZ, seg.ax, seg.az, seg.bx, seg.bz);
        if (cp.distSq < minDistSq) {
          minDistSq = cp.distSq;
          if (!seg.isOverpass) {
            nearestRoadY = seg.ay + (seg.by - seg.ay) * cp.t;
          }
        }
      }
      buildingCandidates.push({ b, minDistSq, nearestRoadY });
    }

    // Prioritize street-front buildings nearest the track so software-WebGL limits never cull adjacent facades
    buildingCandidates.sort((a, b) => a.minDistSq - b.minDistSq);

    for (let ci = 0; ci < buildingCandidates.length; ci++) {
      const cand = buildingCandidates[ci];
      const b = cand.b;
      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinZ = Infinity;
      let bMaxZ = -Infinity;
      for (let k = 0; k < b.pointsXZ.length; k++) {
        const p = b.pointsXZ[k];
        if (p.x < bMinX) bMinX = p.x;
        if (p.x > bMaxX) bMaxX = p.x;
        if (p.z < bMinZ) bMinZ = p.z;
        if (p.z > bMaxZ) bMaxZ = p.z;
      }
      // Anchor nearby buildings directly to the adjacent road elevation (extruded -20m underground in 3D)
      const groundY =
        cand.nearestRoadY !== null && cand.minDistSq <= 28 * 28
          ? cand.nearestRoadY
          : evaluateNaturalTerrainHeightOnly(baseHalfInfo, b.centroidX, b.centroidZ);
      const colIdx = buildings.length;
      buildings.push({
        id: b.id,
        polygon: b.pointsXZ,
        centroidX: b.centroidX,
        centroidZ: b.centroidZ,
        minX: bMinX,
        maxX: bMaxX,
        minZ: bMinZ,
        maxZ: bMaxZ,
        groundY,
        minY: groundY + b.minHeightM,
        maxY: groundY + b.heightM,
        heightM: b.heightM,
        minHeightM: b.minHeightM,
        color: b.color,
        isPart: b.isPart,
        buildingCategory: b.buildingCategory,
        roofStyle: b.roofStyle,
        isChurchLike: b.isChurchLike,
        ...(b.isTrueMonument !== undefined ? { isTrueMonument: b.isTrueMonument } : {}),
        chimneyCount: b.chimneyCount,
        osmKind: b.osmKind,
        ...(b.name ? { name: b.name } : {}),
      });
      addBoxToGrid(buildingGrid, colIdx, bMinX, bMaxX, bMinZ, bMaxZ, 2);
    }
  }

  // Bridge piers strictly outside roadway & never blocking lower crossing road!
  const bridgePiers: CompiledBridgePier[] = [];
  const pierGrid = new Map<number, number[]>();
  let lastPierArc = -100;
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    if (!s.isBridge && !s.isOverpass) continue;
    if (s.arcM - lastPierArc < 26) continue;
    lastPierArc = s.arcM;

    for (const sideSign of [-1, 1] as const) {
      const pierOffset = s.halfW + 1.65;
      const px = s.x + s.rightX * sideSign * pierOffset;
      const pz = s.z + s.rightZ * sideSign * pierOffset;

      // Skip pier if a lower crossing road runs through (px, pz)
      let hitsLowerRoad = false;
      const nearSegs = queryGridNeighborhood(roadGrid, px, pz, 1);
      for (let k = 0; k < nearSegs.length; k++) {
        const seg = segments[nearSegs[k]];
        const segMidY = (seg.ay + seg.by) * 0.5;
        if (segMidY < s.y - 2.5) {
          const cp = closestPointOnSegment2D(px, pz, seg.ax, seg.az, seg.bx, seg.bz);
          const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
          if (Math.sqrt(cp.distSq) < halfW + 1.6) {
            hitsLowerRoad = true;
            break;
          }
        }
      }
      if (hitsLowerRoad) continue;

      const groundY = evaluateNaturalTerrainHeightOnly(baseHalfInfo, px, pz, s.y - 8);
      if (s.y - groundY < 1.8) continue;

      const pIdx = bridgePiers.length;
      bridgePiers.push({
        x: px,
        z: pz,
        bottomY: groundY - 2.0,
        topY: s.y - 0.35,
        radiusM: 0.62,
      });
      addBoxToGrid(pierGrid, pIdx, px - 1, px + 1, pz - 1, pz + 1, 1);
    }
  }

  // Diverging real side streets for BOTH 'rally' (with barricades) and 'circuit' (visual city continuation)
  // Kept strictly empty in 'track' (Pista pura) mode.
  const sideStreets: CompiledSideStreet[] = [];
  const rawSideStreets: RealWorldSideStreet[] = data.sideStreets ?? [];
  if ((scenario === 'rally' || scenario === 'circuit') && rawSideStreets.length > 0 && segments.length > 0) {
    for (let si = 0; si < rawSideStreets.length; si++) {
      const rs = rawSideStreets[si];
      if (!rs.pointsXZ || rs.pointsXZ.length < 2) continue;

      // Skip elevated bridges / overpasses: ground side streets shouldn't sprout from midair
      let nearestSeg: CompiledRoadSegment | null = null;
      let nearestDistSq = Infinity;
      let nearestRoadY = 0;
      let nearestHalfW = 4.5;
      const nearSegs = queryGridNeighborhood(roadGrid, rs.junctionX, rs.junctionZ, 1);
      for (let k = 0; k < nearSegs.length; k++) {
        const seg = segments[nearSegs[k]];
        const cp = closestPointOnSegment2D(rs.junctionX, rs.junctionZ, seg.ax, seg.az, seg.bx, seg.bz);
        if (cp.distSq < nearestDistSq) {
          nearestDistSq = cp.distSq;
          nearestSeg = seg;
          nearestRoadY = seg.ay + (seg.by - seg.ay) * cp.t;
          nearestHalfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
        }
      }
      if (!nearestSeg || nearestSeg.isOverpass) continue;
      if (nearestSeg.isBridge) {
        const gY = evaluateNaturalTerrainHeightOnly(baseHalfInfo, rs.junctionX, rs.junctionZ, nearestRoadY - 6);
        if (nearestRoadY - gY > 2.0) continue;
      }

      const mainEdgeOffset = nearestHalfW + 0.35; // meets cleanly outside main asphalt edge
      const resampledXZ: Array<{ x: number; z: number; distFromStart: number }> = [];
      let accum = 0;
      for (let p = 0; p < rs.pointsXZ.length - 1; p++) {
        const a = rs.pointsXZ[p];
        const b = rs.pointsXZ[p + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 0.25) continue;
        const steps = Math.max(1, Math.ceil(segLen / 4.5));
        for (let st = p === 0 ? 0 : 1; st <= steps; st++) {
          const ft = st / steps;
          resampledXZ.push({
            x: a.x + (b.x - a.x) * ft,
            z: a.z + (b.z - a.z) * ft,
            distFromStart: accum + segLen * ft,
          });
        }
        accum += segLen;
      }

      // Clip points strictly OUTSIDE the main road edge (never overlapping or punching holes in main asphalt)
      const isOutsideAllMainRoads = (px: number, pz: number, extraPad: number): boolean => {
        const checkSegs = queryGridNeighborhood(roadGrid, px, pz, 1);
        for (let k = 0; k < checkSegs.length; k++) {
          const seg = segments[checkSegs[k]];
          if (seg.isOverpass) continue;
          const cp = closestPointOnSegment2D(px, pz, seg.ax, seg.az, seg.bx, seg.bz);
          const hw = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
          if (cp.distSq < (hw + extraPad) * (hw + extraPad)) {
            return false;
          }
        }
        return true;
      };

      let startIdx = -1;
      for (let i = 0; i < resampledXZ.length; i++) {
        if (isOutsideAllMainRoads(resampledXZ[i].x, resampledXZ[i].z, 0.28)) {
          startIdx = i;
          break;
        }
      }
      if (startIdx < 0) continue;

      const clippedXZ: Array<{ x: number; z: number }> = [];
      let clippedArc = 0;
      for (let i = startIdx; i < resampledXZ.length; i++) {
        const p = resampledXZ[i];
        if (i > startIdx) {
          if (!isOutsideAllMainRoads(p.x, p.z, 0.2)) break; // stop before re-crossing another road
          const prev = clippedXZ[clippedXZ.length - 1];
          clippedArc += Math.hypot(p.x - prev.x, p.z - prev.z);
        }
        clippedXZ.push({ x: p.x, z: p.z });
      }
      if (clippedXZ.length < 2 || clippedArc < 10.0) continue;

      // Also compute exact anchor right on the main-road centerline so the side-street ribbon
      // bridges continuously across the main edge with ZERO grass strip in front of the barricade.
      const firstPt = clippedXZ[0];
      const cpFirst = closestPointOnSegment2D(firstPt.x, firstPt.z, nearestSeg.ax, nearestSeg.az, nearestSeg.bx, nearestSeg.bz);
      const distFirst = Math.sqrt(cpFirst.distSq);
      const startRoadY = nearestSeg.ay + (nearestSeg.by - nearestSeg.ay) * cpFirst.t;
      const junctionAnchor = {
        x: cpFirst.x,
        y: startRoadY - 0.015,
        z: cpFirst.z,
      };

      // Compute outward normal & blend Y from adjacent main road elevation smoothly onto natural terrain
      const points3D: Array<{ x: number; y: number; z: number }> = [];
      let arcFromEdge = 0;
      for (let i = 0; i < clippedXZ.length; i++) {
        const p = clippedXZ[i];
        if (i > 0) {
          arcFromEdge += Math.hypot(p.x - clippedXZ[i - 1].x, p.z - clippedXZ[i - 1].z);
        }
        const terrainY = evaluateNaturalTerrainHeightOnly(baseHalfInfo, p.x, p.z, startRoadY);
        const blend = Math.max(0, Math.min(1, arcFromEdge / 18.0));
        const y = startRoadY * (1 - blend) + terrainY * blend + 0.025;
        points3D.push({ x: p.x, y, z: p.z });
      }

      // Position barricade cleanly across the side-street mouth (~1.4m outside main road edge)
      const dxOut = clippedXZ[Math.min(clippedXZ.length - 1, 2)].x - firstPt.x;
      const dzOut = clippedXZ[Math.min(clippedXZ.length - 1, 2)].z - firstPt.z;
      const dLen = Math.hypot(dxOut, dzOut);
      const outX = dLen > 0.2 ? dxOut / dLen : rs.outDirX;
      const outZ = dLen > 0.2 ? dzOut / dLen : rs.outDirZ;
      const nx = -outX; // inward normal pointing back onto main stage road
      const nz = -outZ;
      const tx = -nz;
      const tz = nx;

      // Ensure barricade center sits just outside main edge (at least nearestHalfW + 1.2m from nearest segment)
      let barX = firstPt.x + outX * 1.1;
      let barZ = firstPt.z + outZ * 1.1;
      if (distFirst < mainEdgeOffset + 0.85) {
        barX = firstPt.x + outX * (mainEdgeOffset + 0.9 - distFirst);
        barZ = firstPt.z + outZ * (mainEdgeOffset + 0.9 - distFirst);
      }
      const barY = Math.max(
        startRoadY - 0.12,
        evaluateNaturalTerrainHeightOnly(baseHalfInfo, barX, barZ, startRoadY)
      );
      const barWidth = Math.max(4.4, Math.min(9.5, rs.widthM + 1.4));
      const barHalf = barWidth * 0.5;
      const mainLen = Math.max(1e-4, nearestSeg.lenM);

      sideStreets.push({
        id: rs.id,
        points: points3D,
        junctionAnchor,
        widthM: rs.widthM,
        halfW: rs.widthM * 0.5,
        surface: rs.surface,
        barricade: {
          cx: barX,
          cy: barY,
          cz: barZ,
          ax: barX - tx * barHalf,
          az: barZ - tz * barHalf,
          bx: barX + tx * barHalf,
          bz: barZ + tz * barHalf,
          nx,
          nz,
          tx,
          tz,
          widthM: barWidth,
          mainTanX: nearestSeg.abx / mainLen,
          mainTanZ: nearestSeg.abz / mainLen,
        },
      });
    }
  }

  // Deterministic manholes (urban-density scaled) & asphalt repair patches ('circuit' and 'rally' ONLY, NEVER 'track')
  const manholes: CompiledManhole[] = [];
  const asphaltPatches: CompiledAsphaltPatch[] = [];
  const manholeGrid = new Map<number, number[]>();
  const asphaltPatchGrid = new Map<number, number[]>();

  if ((scenario === 'circuit' || scenario === 'rally') && stations.length > 2) {
    const detRand = (seed: number): number => {
      const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
      return v - Math.floor(v);
    };

    const countNearbyBuildings = (px: number, pz: number, radiusM = 65): number => {
      const rSq = radiusM * radiusM;
      const near = queryGridNeighborhood(buildingGrid, px, pz, 3);
      let hits = 0;
      for (let bi = 0; bi < near.length; bi++) {
        const b = buildings[near[bi]];
        if (!b) continue;
        const dx = b.centroidX - px;
        const dz = b.centroidZ - pz;
        if (dx * dx + dz * dz <= rSq) {
          hits++;
          if (hits >= 10) return hits;
        }
      }
      return hits;
    };

    const MAX_MANHOLES = 420;
    const MAX_PATCHES = 680; // >= +50% more patches than previous 360 cap at 100% Dissesto
    let nextManholeArc = 18;
    let nextPatchArc = 8;

    for (let i = 1; i < stations.length - 1; i++) {
      const s = stations[i];
      if (s.surface !== 'dry_asphalt' || s.isBridge || s.isTunnel) continue;

      const nearbyBuildings = countNearbyBuildings(s.x, s.z, 65);
      const urbanDensity = Math.min(1, nearbyBuildings / 7);

      // Compute exact road surface normal from longitudinal tangent (zero cross-slope)
      const invLen = 1 / Math.max(1e-4, Math.hypot(s.tanX, s.tanY, s.tanZ));
      const tx = s.tanX * invLen;
      const ty = s.tanY * invLen;
      const tz = s.tanZ * invLen;
      let rx = -tz;
      let rz = tx;
      const rLen = Math.hypot(rx, rz) || 1;
      rx /= rLen;
      rz /= rLen;
      // normal = cross(right, tangent) with ny > 0
      let nx = -rz * ty;
      let ny = rz * tx - rx * tz;
      let nz = rx * ty;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const roadYaw = Math.atan2(tx, tz);

      // 1. Manholes: strictly proportional to nearby real buildings (zero in open countryside!)
      if (manholes.length < MAX_MANHOLES && nearbyBuildings >= 1 && s.arcM >= nextManholeArc) {
        const spacing = 14 + (1 - urbanDensity) * 34; // dense urban ~14m, sparse outskirts ~48m
        nextManholeArc = s.arcM + spacing * (0.65 + detRand(i * 1.37) * 0.8);
        const maxLat = Math.max(0.4, s.halfW - 1.0);
        // Cluster along wheel tracks & gutters realistically
        const laneChoice = detRand(i * 2.91);
        let latOffset = 0;
        if (laneChoice < 0.36) latOffset = -maxLat * (0.45 + detRand(i * 3.13) * 0.45);
        else if (laneChoice < 0.72) latOffset = maxLat * (0.45 + detRand(i * 4.07) * 0.45);
        else latOffset = (detRand(i * 5.23) - 0.5) * maxLat * 0.65;

        const mx = s.x + s.rightX * latOffset;
        const mz = s.z + s.rightZ * latOffset;
        const isSquare = detRand(i * 7.11) > 0.66;
        const radiusM = isSquare ? 0.34 + detRand(i * 8.3) * 0.08 : 0.36 + detRand(i * 9.1) * 0.08;
        // Favor urban dense areas appearing even at lower roughness%
        const sevRaw = detRand(i * 11.73);
        const severity = Math.max(0.03, Math.min(1, sevRaw * (1.0 - urbanDensity * 0.25)));

        manholes.push({
          x: mx,
          y: s.y,
          z: mz,
          radiusM,
          shape: isSquare ? 'square' : 'round',
          yaw: roadYaw + (isSquare ? 0 : detRand(i * 13.9) * Math.PI),
          nx,
          ny,
          nz,
          severity,
        });
      }

      // 2. Asphalt repair patches: >= +50% denser, random organic shapes & sizes from 1x2m up to 6x50m!
      if (asphaltPatches.length < MAX_PATCHES && s.arcM >= nextPatchArc) {
        const patchSpacing = 4.6 + (1 - urbanDensity) * 10.5;
        nextPatchArc = s.arcM + patchSpacing * (0.45 + detRand(i * 17.3) * 0.85);

        const shapeRoll = detRand(i * 18.9);
        let shapeKind: CompiledAsphaltPatch['shapeKind'];
        let targetLen: number;
        let targetWid: number;
        if (shapeRoll < 0.30) {
          // Small/medium irregular rectangular repair (1x2m .. 3.5x9m)
          shapeKind = 'rect';
          targetWid = 1.0 + detRand(i * 19.7) * 2.5;
          targetLen = 2.0 + detRand(i * 23.1) * 7.0;
        } else if (shapeRoll < 0.50) {
          // Long narrow utility trench (1x8m .. 2.2x46m)
          shapeKind = 'trench';
          targetWid = 1.0 + detRand(i * 19.7) * 1.2;
          targetLen = 8.0 + detRand(i * 23.1) * 38.0;
        } else if (shapeRoll < 0.68) {
          // Wide resurfaced lane strip (2.8x14m .. 6x50m)
          shapeKind = 'lane_strip';
          targetWid = 2.8 + detRand(i * 19.7) * 3.2;
          targetLen = 14.0 + detRand(i * 23.1) * 36.0;
        } else if (shapeRoll < 0.84) {
          // Chamfered / angled repair cut (1.2x3m .. 4.5x15m)
          shapeKind = 'chamfer';
          targetWid = 1.2 + detRand(i * 19.7) * 3.3;
          targetLen = 3.0 + detRand(i * 23.1) * 12.0;
        } else {
          // Wavy organic edge tar patch (1.1x4m .. 5.2x24m)
          shapeKind = 'wavy';
          targetWid = 1.1 + detRand(i * 19.7) * 4.1;
          targetLen = 4.0 + detRand(i * 23.1) * 20.0;
        }

        // Clamp patch end station so it stays strictly on asphalt, non-bridge, and <= 50.0m long
        const startIdx = i;
        let endIdx = startIdx;
        let minWidthAlong = s.widthM;
        const maxEndIdx = stations.length - 2;
        const clampedTargetLen = Math.min(50.0, targetLen);
        while (endIdx < maxEndIdx) {
          const nxt = stations[endIdx + 1];
          if (nxt.surface !== 'dry_asphalt' || nxt.isBridge || nxt.isTunnel) break;
          if (nxt.arcM - s.arcM > 50.0) break;
          if (nxt.arcM - s.arcM >= clampedTargetLen) {
            endIdx++;
            minWidthAlong = Math.min(minWidthAlong, nxt.widthM);
            break;
          }
          endIdx++;
          minWidthAlong = Math.min(minWidthAlong, nxt.widthM);
        }
        if (endIdx <= startIdx) continue;

        const actualLen = Math.max(2.0, Math.min(50.0, stations[endIdx].arcM - s.arcM));
        const pw = Math.max(1.0, Math.min(6.0, Math.min(minWidthAlong - 0.7, targetWid)));
        const maxLat = Math.max(0, minWidthAlong * 0.5 - pw * 0.5 - 0.35);
        const latStart = (detRand(i * 29.4) - 0.5) * 2 * maxLat;
        const driftScale = shapeKind === 'lane_strip' || shapeKind === 'trench' ? 0.25 : 0.45;
        const latEnd = Math.max(
          -maxLat,
          Math.min(maxLat, latStart + (detRand(i * 33.7) - 0.5) * 2 * maxLat * driftScale)
        );
        const px = s.x + s.rightX * latStart;
        const pz = s.z + s.rightZ * latStart;
        const shade = 0.44 + detRand(i * 31.8) * 0.28;
        const severity = Math.max(0.02, Math.min(1, detRand(i * 37.2)));

        asphaltPatches.push({
          x: px,
          y: s.y,
          z: pz,
          lengthM: actualLen,
          widthM: pw,
          yaw: roadYaw + (detRand(i * 41.5) - 0.5) * 0.04,
          nx,
          ny,
          nz,
          shade,
          severity,
          startStationIdx: startIdx,
          endStationIdx: endIdx,
          latOffsetStartM: latStart,
          latOffsetEndM: latEnd,
          shapeKind,
          seed: i * 1.618 + detRand(i * 47.3) * 100,
        });
      }
    }

    // Sort by severity so InstancedMesh / bucket visibility can slice active count in O(1)
    manholes.sort((a, b) => a.severity - b.severity);
    asphaltPatches.sort((a, b) => a.severity - b.severity);
    // Build manholeGrid & asphaltPatchGrid indices matching sorted arrays
    manholeGrid.clear();
    for (let mIdx = 0; mIdx < manholes.length; mIdx++) {
      const m = manholes[mIdx];
      addBoxToGrid(
        manholeGrid,
        mIdx,
        m.x - m.radiusM - 0.35,
        m.x + m.radiusM + 0.35,
        m.z - m.radiusM - 0.35,
        m.z + m.radiusM + 0.35
      );
    }
    asphaltPatchGrid.clear();
    for (let pIdx = 0; pIdx < asphaltPatches.length; pIdx++) {
      const p = asphaltPatches[pIdx];
      const sStart = Math.max(0, Math.min(stations.length - 1, p.startStationIdx));
      const sEnd = Math.max(sStart, Math.min(stations.length - 1, p.endStationIdx));
      let pMinX = Infinity;
      let pMaxX = -Infinity;
      let pMinZ = Infinity;
      let pMaxZ = -Infinity;
      const pad = p.widthM * 0.65 + 1.2;
      for (let si = sStart; si <= sEnd; si++) {
        const st = stations[si];
        const u = sEnd > sStart ? (si - sStart) / (sEnd - sStart) : 0;
        const lat = p.latOffsetStartM + (p.latOffsetEndM - p.latOffsetStartM) * u;
        const cx = st.x + st.rightX * lat;
        const cz = st.z + st.rightZ * lat;
        if (cx - pad < pMinX) pMinX = cx - pad;
        if (cx + pad > pMaxX) pMaxX = cx + pad;
        if (cz - pad < pMinZ) pMinZ = cz - pad;
        if (cz + pad > pMaxZ) pMaxZ = cz + pad;
      }
      if (Number.isFinite(pMinX)) {
        addBoxToGrid(asphaltPatchGrid, pIdx, pMinX, pMaxX, pMinZ, pMaxZ);
      }
    }
  }

  // Calculate dynamic arena bound (at least 600m, up to 8000m covering track + 350m landscape)
  const maxAbsCoord = Math.max(
    Math.abs(minX),
    Math.abs(maxX),
    Math.abs(minZ),
    Math.abs(maxZ)
  );
  const boundM = Math.max(600, Math.min(8000, Math.ceil(maxAbsCoord + 350)));

  // Spawn directly on stations[0] (including any lifted elevation) aligned with tangent(0)
  const sStart = stations[0];
  const fwdX = sStart ? sStart.tanX : 0;
  const fwdZ = sStart ? sStart.tanZ : -1;
  // In VehiclePhysicsEngine: fwd = (-sin(yaw), 0, -cos(yaw)) => yawRad = Math.atan2(-fwdX, -fwdZ)
  const spawnYawRad = Math.atan2(-fwdX, -fwdZ);

  return {
    ...baseHalfInfo,
    buildings,
    bridgePiers,
    sideStreets,
    manholes,
    asphaltPatches,
    boundM,
    spawnPose: {
      x: sStart ? sStart.x : 0,
      y: sStart ? sStart.y : 0,
      z: sStart ? sStart.z : 0,
      yawRad: spawnYawRad,
    },
    startTangent: {
      x: sStart ? sStart.tanX : 0,
      y: sStart ? sStart.tanY : 0,
      z: sStart ? sStart.tanZ : -1,
    },
    buildingGrid,
    pierGrid,
    manholeGrid,
    asphaltPatchGrid,
    splineClearance,
  };
}

/**
 * Interpolates road width smoothly at normalized spline parameter t in [0, 1].
 */
export function getRoadWidthAt(
  compiled: Pick<CompiledRealWorldTrack, 'stations' | 'closedLoop'>,
  t: number
): number {
  const stations = compiled.stations;
  const n = stations.length;
  if (n === 0) return 10;
  if (n === 1) return stations[0].widthM;

  const clampedT = compiled.closedLoop
    ? ((t % 1) + 1) % 1
    : Math.max(0, Math.min(1, t));

  if (clampedT <= stations[0].t) return stations[0].widthM;
  const last = stations[n - 1];
  if (clampedT >= last.t) {
    if (compiled.closedLoop && last.t < 0.999999) {
      const span = 1 - last.t;
      const frac = Math.max(0, Math.min(1, (clampedT - last.t) / span));
      return last.widthM + (stations[0].widthM - last.widthM) * frac;
    }
    return last.widthM;
  }

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (stations[mid].t <= clampedT) lo = mid;
    else hi = mid;
  }

  const s0 = stations[lo];
  const s1 = stations[hi];
  const dt = Math.max(1e-6, s1.t - s0.t);
  const frac = Math.max(0, Math.min(1, (clampedT - s0.t) / dt));
  return s0.widthM + (s1.widthM - s0.widthM) * frac;
}

/**
 * Samples the compiled CatmullRomCurve3 at <= stepM (default 3m) intervals
 * and indexes samples in a fast 2D spatial hash grid.
 */
export function buildSplineClearanceIndex(
  compiled: Pick<CompiledRealWorldTrack, 'curve' | 'stations' | 'closedLoop' | 'totalLengthM'>,
  stepM: number = 2.0
): SplineClearanceIndex {
  const cellSizeM = 20;
  const samples: SplineClearanceSample[] = [];
  const grid = new Map<number, number[]>();
  let maxHalfWM = 5;

  const stations = compiled.stations;
  const nSt = stations.length;
  if (nSt === 0) {
    return { samples, cellSizeM, maxHalfWM, grid };
  }

  // Use the exact lifted roadSamples (stations[]) when stepM matches or interpolate linearly between stations
  const useStationsDirectly = stepM >= 1.8 && nSt >= 2;
  if (useStationsDirectly) {
    for (let i = 0; i < nSt; i++) {
      const st = stations[i];
      if (st.halfW > maxHalfWM) maxHalfWM = st.halfW;
      const idx = samples.length;
      samples.push({
        t: st.t,
        x: st.x,
        y: st.y,
        z: st.z,
        halfW: st.halfW,
        isElevated: st.isBridge || st.isOverpass,
      });
      const gx = Math.floor(st.x / cellSizeM);
      const gz = Math.floor(st.z / cellSizeM);
      const k = gridKey(gx, gz);
      let bucket = grid.get(k);
      if (!bucket) {
        bucket = [];
        grid.set(k, bucket);
      }
      bucket.push(idx);
    }
    return { samples, cellSizeM, maxHalfWM, grid };
  }

  const count = Math.max(24, Math.ceil(Math.max(10, compiled.totalLengthM) / Math.max(1.0, stepM)));
  let stCursor = 0;
  const maxIdx = compiled.closedLoop ? count - 1 : count;
  for (let i = 0; i <= maxIdx; i++) {
    const u = i / count;
    while (stCursor + 1 < nSt && stations[stCursor + 1].u <= u) {
      stCursor++;
    }
    const st0 = stations[stCursor];
    const st1 = compiled.closedLoop
      ? stations[(stCursor + 1) % nSt]
      : stations[Math.min(nSt - 1, stCursor + 1)];
    const u1 = st1.u <= st0.u && compiled.closedLoop ? 1 : st1.u;
    const spanU = Math.max(1e-6, u1 - st0.u);
    const frac = Math.max(0, Math.min(1, (u - st0.u) / spanU));

    const sx = st0.x + (st1.x - st0.x) * frac;
    const sy = st0.y + (st1.y - st0.y) * frac;
    const sz = st0.z + (st1.z - st0.z) * frac;
    const halfW = st0.halfW + (st1.halfW - st0.halfW) * frac;
    if (halfW > maxHalfWM) maxHalfWM = halfW;

    const isElevated = Boolean(
      st0.isBridge || st0.isOverpass || st1.isBridge || st1.isOverpass
    );

    const idx = samples.length;
    samples.push({
      t: st0.t + ((st1.t <= st0.t && compiled.closedLoop ? 1 : st1.t) - st0.t) * frac,
      x: sx,
      y: sy,
      z: sz,
      halfW,
      isElevated,
    });

    const gx = Math.floor(sx / cellSizeM);
    const gz = Math.floor(sz / cellSizeM);
    const k = gridKey(gx, gz);
    let bucket = grid.get(k);
    if (!bucket) {
      bucket = [];
      grid.set(k, bucket);
    }
    bucket.push(idx);
  }

  return { samples, cellSizeM, maxHalfWM, grid };
}

/**
 * Returns true iff horizontal XZ distance from (x, z) to every 3m spline sample
 * is >= sample.halfW + extraMarginM.
 */
export function isPointClearOfSplineCorridor(
  index: SplineClearanceIndex,
  x: number,
  z: number,
  extraMarginM: number = 4.5,
  includeElevated: boolean = true
): boolean {
  const maxCheckDist = index.maxHalfWM + extraMarginM + 3.0;
  const rCells = Math.max(1, Math.ceil(maxCheckDist / index.cellSizeM));
  const gx = Math.floor(x / index.cellSizeM);
  const gz = Math.floor(z / index.cellSizeM);

  for (let ix = gx - rCells; ix <= gx + rCells; ix++) {
    for (let iz = gz - rCells; iz <= gz + rCells; iz++) {
      const bucket = index.grid.get(gridKey(ix, iz));
      if (!bucket) continue;
      for (let b = 0; b < bucket.length; b++) {
        const s = index.samples[bucket[b]];
        if (!includeElevated && s.isElevated) continue;
        const limit = s.halfW + extraMarginM;
        const dx = x - s.x;
        const dz = z - s.z;
        if (dx * dx + dz * dz < limit * limit) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Finds the lowest ground-level spline Y within halfW + extraMarginM of (x, z).
 */
export function getNearestGroundRoadFloorAt(
  index: SplineClearanceIndex,
  x: number,
  z: number,
  extraMarginM: number
): { minRoadY: number; minEdgeDistM: number } | null {
  const maxCheckDist = index.maxHalfWM + extraMarginM + 3.0;
  const rCells = Math.max(1, Math.ceil(maxCheckDist / index.cellSizeM));
  const gx = Math.floor(x / index.cellSizeM);
  const gz = Math.floor(z / index.cellSizeM);

  let minRoadY = Infinity;
  let minEdgeDistM = Infinity;
  let found = false;

  for (let ix = gx - rCells; ix <= gx + rCells; ix++) {
    for (let iz = gz - rCells; iz <= gz + rCells; iz++) {
      const bucket = index.grid.get(gridKey(ix, iz));
      if (!bucket) continue;
      for (let b = 0; b < bucket.length; b++) {
        const s = index.samples[bucket[b]];
        if (s.isElevated) continue;
        const dist = Math.hypot(x - s.x, z - s.z);
        if (dist <= s.halfW + extraMarginM) {
          if (s.y < minRoadY) minRoadY = s.y;
          const edgeDist = dist - s.halfW;
          if (edgeDist < minEdgeDistM) minEdgeDistM = edgeDist;
          found = true;
        }
      }
    }
  }

  return found ? { minRoadY, minEdgeDistM } : null;
}

/**
 * Evaluates natural hillside/valley relief blended smoothly from road edges,
 * carving open underpasses beneath elevated bridges and -8m basins under water polygons.
 */
export function evaluateNaturalTerrainHeightOnly(
  compiled: Pick<
    CompiledRealWorldTrack,
    | 'segments'
    | 'roadGrid'
    | 'waterRegions'
    | 'waterGrid'
    | 'idwAnchors'
    | 'hasCoastalSea'
    | 'seaLevelLocalY'
    | 'minY'
  >,
  x: number,
  z: number,
  yHint?: number
): number {
  const candRoad = queryGridNeighborhood(compiled.roadGrid, x, z, 2);

  let bestScore = Infinity;
  let bestTrueEdgeDist = Infinity;
  let bestDeckY = 0;
  let bestHalfW = 5;
  let bestRunoffW = 0;

  let hasOverpassAbove = false;
  let minOverpassY = Infinity;
  let hasUnderpassRoad = false;
  let underpassRoadY = 0;
  let underpassDist = Infinity;

  for (let i = 0; i < candRoad.length; i++) {
    const seg = compiled.segments[candRoad[i]];
    const cp = closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    const dist = Math.sqrt(cp.distSq);
    const segY = seg.ay + (seg.by - seg.ay) * cp.t;
    const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
    const runoffW = Math.max(seg.runoffLeftM, seg.runoffRightM);
    const edgeDist = Math.max(0, dist - halfW);

    if ((seg.isBridge || seg.isOverpass) && dist <= halfW + 6.5) {
      hasOverpassAbove = true;
      if (segY < minOverpassY) minOverpassY = segY;
    }
    if (seg.isUnderpass && dist <= halfW + 10) {
      if (dist < underpassDist) {
        underpassDist = dist;
        hasUnderpassRoad = true;
        underpassRoadY = segY;
      }
    }

    // Ignore elevated bridge deck when computing ground height underneath
    if ((seg.isBridge || seg.isOverpass) && yHint !== undefined && yHint < segY - 3.2) {
      continue;
    }

    const layerBias =
      yHint !== undefined
        ? Math.abs(segY - yHint) * 0.45
        : seg.isOverpass
          ? 200
          : seg.isBridge
            ? 25
            : 0;
    const score = edgeDist + layerBias;
    if (score < bestScore) {
      bestScore = score;
      bestTrueEdgeDist = edgeDist;
      bestDeckY = segY;
      bestHalfW = halfW;
      bestRunoffW = runoffW;
    }
  }

  // Regional elevation from nearest track anchors (IDW)
  let idwNum = 0;
  let idwDen = 0;
  const anchors = compiled.idwAnchors;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const dSq = (x - a.x) * (x - a.x) + (z - a.z) * (z - a.z) + 2500;
    const w = 1 / dSq;
    idwNum += a.y * w;
    idwDen += w;
  }
  const idwBaseY = idwDen > 0 ? idwNum / idwDen : 0;

  let terrainY: number;
  if (bestTrueEdgeDist < Infinity) {
    // Gentle leveled shoulder (~12m) flush with road edge, then gradual 110m landscape blend
    const flatShoulder = bestRunoffW > 0 ? bestRunoffW + 9.0 : 12.0;
    if (bestTrueEdgeDist <= flatShoulder) {
      terrainY = bestDeckY;
    } else {
      const tOut = Math.min(1, (bestTrueEdgeDist - flatShoulder) / 110);
      const smoothOut = tOut * tOut * (3 - 2 * tOut);
      // Mild rolling variation further off-road
      const hill =
        smoothOut *
        (Math.sin(x * 0.014 + z * 0.01) * 1.4 + Math.cos(x * 0.007 - z * 0.012) * 1.1);
      terrainY = bestDeckY * (1 - smoothOut) + (idwBaseY + hill) * smoothOut;
    }
  } else {
    const hill =
      Math.sin(x * 0.014 + z * 0.01) * 1.6 + Math.cos(x * 0.007 - z * 0.012) * 1.2;
    terrainY = idwBaseY + hill;
  }

  // Underpass safety: keep ground flush with lower road & well below elevated bridge decks
  if (hasUnderpassRoad && hasOverpassAbove) {
    terrainY = Math.min(underpassRoadY, minOverpassY - 5.2);
  } else if (hasOverpassAbove && terrainY > minOverpassY - 4.8 && bestTrueEdgeDist > bestHalfW + 1.5) {
    terrainY = Math.min(terrainY, minOverpassY - 4.8);
  }

  // Water polygons carve basin to -8m below local water surface
  const candWater = queryGridNeighborhood(compiled.waterGrid, x, z, 1);
  for (let i = 0; i < candWater.length; i++) {
    const w = compiled.waterRegions[candWater[i]];
    if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
    if (pointInPolygonXZ(x, z, w.polygon)) {
      const waterRefY = compiled.hasCoastalSea
        ? compiled.seaLevelLocalY
        : Math.min(compiled.minY - 0.5, terrainY);
      terrainY = Math.min(terrainY, waterRefY - 8.0);
      break;
    }
  }

  return terrainY;
}

/**
 * Queries the lowest ground-level road deck near (x, z) within maxMarginM so coarse terrain grid
 * vertices never straddle across a road above the asphalt surface.
 */
export function evaluateRoadCorridorFloorAt(
  compiled: Pick<CompiledRealWorldTrack, 'segments' | 'roadGrid'>,
  x: number,
  z: number,
  maxMarginM: number
): { minRoadY: number; insideRoad: boolean } | null {
  const radiusCells = Math.max(1, Math.min(3, Math.ceil((maxMarginM + 14) / GRID_CELL_SIZE)));
  const candRoad = queryGridNeighborhood(compiled.roadGrid, x, z, radiusCells);
  let minRoadY = Infinity;
  let insideRoad = false;
  let found = false;

  for (let i = 0; i < candRoad.length; i++) {
    const seg = compiled.segments[candRoad[i]];
    if (seg.isOverpass || seg.isBridge) continue;
    const cp = closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    const dist = Math.sqrt(cp.distSq);
    const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
    const runoff = Math.max(seg.runoffLeftM, seg.runoffRightM);
    const roadEdge = halfW + runoff;
    if (dist <= roadEdge + maxMarginM) {
      const segY = seg.ay + (seg.by - seg.ay) * cp.t;
      if (segY < minRoadY) minRoadY = segY;
      if (dist <= roadEdge + 0.65) insideRoad = true;
      found = true;
    }
  }

  return found ? { minRoadY, insideRoad } : null;
}

/**
 * Finds the best road layer (considering yHint for multi-level overpasses/underpasses).
 */
export function sampleCompiledRoadLayerAt(
  compiled: CompiledRealWorldTrack,
  x: number,
  z: number,
  yHint: number
): {
  onAsphalt: boolean;
  onRunoff: boolean;
  onBridge: boolean;
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  streetName?: string;
} {
  const candRoad = queryGridNeighborhood(compiled.roadGrid, x, z, 1);
  let bestSeg: CompiledRoadSegment | null = null;
  let bestCp = { x: 0, z: 0, t: 0, distSq: Infinity };
  let bestScore = Infinity;

  let hasMultiLayerCandidate = false;
  for (let i = 0; i < candRoad.length; i++) {
    const seg = compiled.segments[candRoad[i]];
    if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
    if (seg.isBridge || seg.isOverpass || seg.isUnderpass) {
      hasMultiLayerCandidate = true;
      break;
    }
  }

  for (let i = 0; i < candRoad.length; i++) {
    const seg = compiled.segments[candRoad[i]];
    if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
    const cp = closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    const dist = Math.sqrt(cp.distSq);
    const segY = seg.ay + (seg.by - seg.ay) * cp.t;
    const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
    const maxRelevant = halfW + Math.max(seg.runoffLeftM, seg.runoffRightM) + 2.5;
    if (dist > maxRelevant) continue;

    // Layer disambiguation via yHint ONLY when a real bridge/overpass/underpass exists in the cell,
    // with a 2.2m same-layer deadzone so normal hills/hairpins never snap to a distant uphill segment!
    let layerPenalty = 0;
    if (hasMultiLayerCandidate) {
      const dy = Math.abs(segY - yHint);
      layerPenalty = dy <= 2.2 ? 0 : (dy - 2.2) * 12.0;
    }
    const score = dist + layerPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestSeg = seg;
      bestCp = cp;
    }
  }

  if (bestSeg) {
    const stCount = compiled.stations.length;
    const segCount = compiled.segments.length;
    // Continuous miter-plane longitudinal parameterization (matches 3D ribbon quads exactly!):
    // Prevents piecewise closest-point projections from skipping 1+ meter of arc-length on the
    // inside of sloped curves (which created 15-20cm vertical cliffs at curved segment joints!).
    let hSeg = bestSeg;
    let hIdx = bestSeg.index;
    let hT = bestCp.t;
    for (let step = 0; step < 3; step++) {
      const aSt = compiled.stations[hIdx];
      const bSt = compiled.stations[(hIdx + 1) % stCount];
      if (!aSt || !bSt) break;
      const d0 = (x - aSt.x) * aSt.tanX + (z - aSt.z) * aSt.tanZ;
      const d1 = (x - bSt.x) * bSt.tanX + (z - bSt.z) * bSt.tanZ;
      if (d0 < 0) {
        const prevIdx = compiled.closedLoop ? (hIdx - 1 + segCount) % segCount : hIdx - 1;
        if (prevIdx >= 0 && prevIdx < segCount && compiled.segments[prevIdx]) {
          hIdx = prevIdx;
          hSeg = compiled.segments[prevIdx];
          continue;
        }
        hT = 0;
        break;
      }
      if (d1 > 0) {
        const nextIdx = compiled.closedLoop ? (hIdx + 1) % segCount : hIdx + 1;
        if (nextIdx >= 0 && nextIdx < segCount && compiled.segments[nextIdx]) {
          hIdx = nextIdx;
          hSeg = compiled.segments[nextIdx];
          continue;
        }
        hT = 1;
        break;
      }
      const span = d0 - d1;
      if (span > 1e-4) {
        hT = Math.max(0, Math.min(1, d0 / span));
      }
      break;
    }

    const st0 = compiled.stations[hIdx];
    const st1 = compiled.stations[(hIdx + 1) % stCount];
    const segT = hT;
    const horizLen = Math.max(1e-4, hSeg.lenM);
    const tanX = hSeg.abx / horizLen;
    const tanZ = hSeg.abz / horizLen;

    // C1 cubic Hermite elevation & exact derivative slope along [st0, st1] so EVERY 2m station
    // boundary is slope-continuous (eliminates instantaneous damper spikes & bouncing on hills!).
    const tanY0 = Math.max(-0.32, Math.min(0.32, st0 ? st0.tanY : hSeg.tanY));
    const tanY1 = Math.max(-0.32, Math.min(0.32, st1 ? st1.tanY : hSeg.tanY));
    const slope0 = tanY0 / Math.sqrt(Math.max(1e-4, 1 - tanY0 * tanY0));
    const slope1 = tanY1 / Math.sqrt(Math.max(1e-4, 1 - tanY1 * tanY1));
    const t = segT;
    const t2 = t * t;
    const t3 = t2 * t;
    const m0 = slope0 * horizLen;
    const m1 = slope1 * horizLen;
    let roadY =
      (2 * t3 - 3 * t2 + 1) * hSeg.ay +
      (t3 - 2 * t2 + t) * m0 +
      (-2 * t3 + 3 * t2) * hSeg.by +
      (t3 - t2) * m1;
    const dYdT =
      (6 * t2 - 6 * t) * hSeg.ay +
      (3 * t2 - 4 * t + 1) * m0 +
      (-6 * t2 + 6 * t) * hSeg.by +
      (3 * t2 - 2 * t) * m1;
    let slopeExact = Math.max(-0.32, Math.min(0.32, dYdT / horizLen));

    const dxSeg = x - bestCp.x;
    const dzSeg = z - bestCp.z;
    const dist = Math.sqrt(bestCp.distSq);
    const halfW = bestSeg.halfW0 + (bestSeg.halfW1 - bestSeg.halfW0) * segT;

    // On tight/overlapping curved slopes, blend height smoothly across ALL close same-layer segments
    // (including the opposite leg of a hairpin!) so switching bestSeg never produces a vertical step.
    if (!bestSeg.isOverpass && !bestSeg.isBridge) {
      let overlapSum = 0;
      let overlapW = 0;
      let oppBlend = 0;
      for (let i = 0; i < candRoad.length; i++) {
        const seg = compiled.segments[candRoad[i]];
        if (seg.isOverpass || seg.isBridge) continue;
        if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
        const cp = closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        const dSeg = Math.sqrt(cp.distSq);
        const hw = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
        const blendMargin = hw + 2.2;
        if (dSeg > blendMargin) continue;
        const ySeg = seg.ay + (seg.by - seg.ay) * cp.t;
        if (Math.abs(ySeg - roadY) > 2.2) continue;
        const rawRing = Math.abs(seg.index - bestSeg.index);
        const ringDist = compiled.closedLoop ? Math.min(rawRing, stCount - rawRing) : rawRing;
        if (ringDist >= 4) {
          const segLen = Math.max(1e-4, seg.lenM);
          const tanDot =
            (seg.abx / segLen) * tanX + (seg.abz / segLen) * tanZ;
          if (tanDot < 0.25) {
            const oppT = Math.max(0, Math.min(1, (hw + 1.8 - dSeg) / 1.8));
            const sOpp = oppT * oppT * (3 - 2 * oppT);
            if (sOpp > oppBlend) oppBlend = sOpp;
          }
        }
        const edgeFade = Math.max(0, 1 - dSeg / blendMargin);
        const w = edgeFade * edgeFade + 1e-4;
        overlapSum += ySeg * w;
        overlapW += w;
      }
      if (oppBlend > 0 && overlapW > 0) {
        // Smooth C1 ramp into 100% pure distance-weighted blend removes ANY jump across Voronoi seams OR edge entry!
        const blendedY = overlapSum / overlapW;
        roadY = roadY * (1 - oppBlend) + blendedY * oppBlend;
        slopeExact *= 1 - 0.6 * oppBlend;
      } else {
        const localCurv =
          st0 && st1
            ? st0.curvatureRadPerM + (st1.curvatureRadPerM - st0.curvatureRadPerM) * segT
            : st0
              ? st0.curvatureRadPerM
              : 0;
        if (localCurv > 0.09) {
          let wSum = 0;
          let ySum = 0;
          for (let k = -5; k <= 5; k++) {
            const idx = compiled.closedLoop
              ? (bestSeg.index + k + stCount) % stCount
              : Math.max(0, Math.min(stCount - 1, bestSeg.index + k));
            const cand = compiled.stations[idx];
            if (!cand || Math.abs(cand.y - roadY) > 2.2) continue;
            const dSq = (x - cand.x) * (x - cand.x) + (z - cand.z) * (z - cand.z) + 2.0;
            const w = 1 / dSq;
            wSum += w;
            ySum += cand.y * w;
          }
          if (wSum > 0) {
            const uCurv = Math.max(0, Math.min(1, (localCurv - 0.09) / 0.10));
            const blend = 0.65 * uCurv * uCurv * (3 - 2 * uCurv);
            roadY = roadY * (1 - blend) + (ySum / wSum) * blend;
            slopeExact = slopeExact * (1 - blend * 0.35);
          }
        }
      }
    }

    // Exact surface normal matching the derivative of our C1 Hermite road profile (zero cross-slope)
    const invNormLen = 1 / Math.sqrt(1 + slopeExact * slopeExact);
    const ny = invNormLen;
    const nx = -tanX * slopeExact * invNormLen;
    const nz = -tanZ * slopeExact * invNormLen;

    // Signed side relative to segment tangent direction: >0 right, <0 left
    const rightX = -tanZ;
    const rightZ = tanX;
    const signedSide = dxSeg * rightX + dzSeg * rightZ;
    const runoffW = signedSide < 0 ? bestSeg.runoffLeftM : bestSeg.runoffRightM;

    if (dist <= halfW + 0.15) {
      return {
        onAsphalt: true,
        onRunoff: false,
        onBridge: bestSeg.isBridge || bestSeg.isOverpass,
        height: roadY,
        normalX: nx,
        normalY: ny,
        normalZ: nz,
        surfaceType: bestSeg.surface,
        surfaceLevel: bestSeg.surface === 'dry_asphalt' ? 2 : 1,
        streetName: st0?.streetName,
      };
    }

    // Drivable curb apron on circuit/track with smooth height feathering so wheels never hit a curb lip or sand drop
    const sideHasCurb =
      signedSide < 0 ? (st0?.hasLeftCurb ?? st0?.hasCurbs) : (st0?.hasRightCurb ?? st0?.hasCurbs);
    if (sideHasCurb && dist <= halfW + 1.25) {
      const curbT = Math.max(0, Math.min(1, (dist - (halfW + 0.15)) / 0.45));
      const curbLift = 0.015 * curbT * curbT * (3 - 2 * curbT);
      return {
        onAsphalt: true,
        onRunoff: false,
        onBridge: bestSeg.isBridge || bestSeg.isOverpass,
        height: roadY + curbLift,
        normalX: nx,
        normalY: ny,
        normalZ: nz,
        surfaceType: bestSeg.surface,
        surfaceLevel: bestSeg.surface === 'dry_asphalt' ? 2 : 1,
        streetName: st0?.streetName,
      };
    }

    if (runoffW > 0 && dist <= halfW + 1.15 + runoffW) {
      return {
        onAsphalt: false,
        onRunoff: true,
        onBridge: bestSeg.isBridge || bestSeg.isOverpass,
        height: roadY,
        normalX: nx,
        normalY: ny,
        normalZ: nz,
        surfaceType: 'gravel',
        surfaceLevel: 1,
      };
    }
  }

  // Off-road surrounding terrain
  const hC = evaluateNaturalTerrainHeightOnly(compiled, x, z, yHint);
  const eps = 0.6;
  const hx =
    evaluateNaturalTerrainHeightOnly(compiled, x + eps, z, yHint) -
    evaluateNaturalTerrainHeightOnly(compiled, x - eps, z, yHint);
  const hz =
    evaluateNaturalTerrainHeightOnly(compiled, x, z + eps, yHint) -
    evaluateNaturalTerrainHeightOnly(compiled, x, z - eps, yHint);
  const sx = -hx / (2 * eps);
  const sz = -hz / (2 * eps);
  const invLen = 1 / Math.sqrt(sx * sx + 1 + sz * sz);

  return {
    onAsphalt: false,
    onRunoff: false,
    onBridge: false,
    height: hC,
    normalX: sx * invLen,
    normalY: invLen,
    normalZ: sz * invLen,
    surfaceType: 'grass',
    surfaceLevel: 1,
  };
}

/** Max continuous asphalt undulation & micro-breakup amplitude at 100% Dissesto (4.4 cm). */
export const MAX_ASPHALT_UNDULATION_M = 0.044;

/** Max recessed/proud manhole bump depth/height (5.6 cm — unmistakable "tu-tum" yet safe). */
export const MAX_MANHOLE_BUMP_M = 0.056;

/** Max asphalt repair patch trench/slab step + edge seam height (4.0 cm). */
export const MAX_PATCH_BUMP_M = 0.040;

/**
 * Multi-scale continuous road imperfection wave (bounded in [-1, 1]):
 * combines long heave, mid-wavelength chassis roll/pitch breakup, and crisp wheel-by-wheel L/R
 * asymmetry across a 1.6m track width so left & right tires work independently over rough asphalt.
 */
export function computeRoadImperfectionWave(x: number, z: number): number {
  return (
    0.34 * Math.sin(x * 0.31 + z * 0.21) * Math.cos(z * 0.36 - x * 0.19) +
    0.38 * Math.sin(x * 1.12 - z * 0.91) * Math.cos((x + z) * 0.54) +
    0.28 * Math.sin(x * 2.45 + z * 1.98)
  );
}

/**
 * Creates a VehiclePhysicsEngine-compatible ground sampler for CompiledRealWorldTrack.
 * Supports live road imperfection settings (multi-scale rough asphalt, recessed/proud cast-iron
 * manholes with grip drop, and physical asphalt repair patches with seam lips & tar grip variance)
 * strictly in 'circuit' and 'rally' scenarios (NEVER in 'track').
 */
export function createRealWorldGroundSampler(
  compiled: CompiledRealWorldTrack,
  getImperfectionSettings?: () => RoadImperfectionSettings,
  getSurfaceWetness?: () => number
): (x: number, z: number, yHint: number, speedMs: number) => TerrainSample {
  const baseGravel = getSurfaceSpec('gravel', 1);
  const trackSandRunoffSpec = {
    ...baseGravel,
    label: 'Ghiaia / Sabbia',
    levelLabel: 'Via di fuga',
    shortLabel: 'Sabbia',
    description: 'Via di fuga in sabbia e ghiaia ad alta resistenza al rotolamento che rallenta il veicolo.',
    peakGripMu: 0.62,
    lateralGripRatio: 0.85,
    rollingResistanceCoeff: 0.24,
    roughnessAmplitude: 0.008,
  };
  const allowImperfections =
    compiled.scenario === 'circuit' || compiled.scenario === 'rally';

  const detFrac = (a: number, b: number): number => {
    const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };

  return (x: number, z: number, yHint: number, speedMs: number): TerrainSample => {
    const layer = sampleCompiledRoadLayerAt(compiled, x, z, yHint);
    const baseSpec = getSurfaceSpec(layer.surfaceType, layer.surfaceLevel);
    const isRealAsphalt = layer.onAsphalt && layer.surfaceType === 'dry_asphalt';
    const isTrackSandRunoff = layer.onRunoff && compiled.scenario === 'track';
    let spec = isRealAsphalt
      ? { ...baseSpec, roughnessAmplitude: 0 }
      : isTrackSandRunoff
        ? trackSandRunoffSpec
        : baseSpec;
    const absSpeed = Math.abs(speedMs);
    const speedBlend = absSpeed <= 0.6 ? 0 : Math.min(1, (absSpeed - 0.6) / 2.8);
    let microBump = 0;

    if (isRealAsphalt) {
      if (allowImperfections && getImperfectionSettings) {
        const settings = getImperfectionSettings();
        const pct = Math.max(0, Math.min(100, settings.roughnessPct));
        if (settings.enabled && pct > 0) {
          const k = pct / 100;
          // Nonlinear perceptual scale so default 30% feels genuinely alive (~0.42) instead of flat 4mm
          const kEff = Math.pow(k, 0.72);
          const wetness = Math.max(0, Math.min(1, getSurfaceWetness ? getSurfaceWetness() : 0));

          // 1. Multi-scale rough/broken asphalt undulation + L/R differential chatter
          const wave = computeRoadImperfectionWave(x, z);
          microBump = speedBlend * (kEff * MAX_ASPHALT_UNDULATION_M) * wave;

          // Subtle physical rolling resistance & rough-asphalt classification on degraded roads
          if (kEff > 0.18) {
            spec = {
              ...spec,
              label: k >= 0.48 ? 'Asfalto Dissestato' : spec.label,
              shortLabel: k >= 0.48 ? 'Dissestato' : spec.shortLabel,
              roughnessAmplitude: kEff * 0.022,
              rollingResistanceCoeff: spec.rollingResistanceCoeff + kEff * 0.0055,
            };
          }

          // 2. O(1) asphalt repair patch check: seam lip + sunken trench/repair slab + tar grip/rolling change
          let hitManhole = false;
          if (compiled.asphaltPatches.length > 0 && compiled.asphaltPatchGrid.size > 0) {
            const nearPatches = queryGridNeighborhood(compiled.asphaltPatchGrid, x, z, 0);
            const stations = compiled.stations;
            for (let pi = 0; pi < nearPatches.length; pi++) {
              const p = compiled.asphaltPatches[nearPatches[pi]];
              if (p.severity > k) continue;
              const sStart = Math.max(0, Math.min(stations.length - 1, p.startStationIdx));
              const sEnd = Math.max(sStart, Math.min(stations.length - 1, p.endStationIdx));
              const span = sEnd - sStart;
              if (span < 1) continue;

              // Find closest segment along patch span
              let bestDistSq = Infinity;
              let bestK = 0;
              let bestT = 0;
              for (let segIdx = 0; segIdx < span; segIdx++) {
                const st0 = stations[sStart + segIdx];
                const st1 = stations[sStart + segIdx + 1];
                const abx = st1.x - st0.x;
                const abz = st1.z - st0.z;
                const abLenSq = abx * abx + abz * abz;
                const tProj =
                  abLenSq > 1e-6
                    ? Math.max(0, Math.min(1, ((x - st0.x) * abx + (z - st0.z) * abz) / abLenSq))
                    : 0;
                const cx = st0.x + abx * tProj;
                const cz = st0.z + abz * tProj;
                const dx = x - cx;
                const dz = z - cz;
                const dSq = dx * dx + dz * dz;
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  bestK = segIdx;
                  bestT = tProj;
                }
              }

              const st0 = stations[sStart + bestK];
              const st1 = stations[sStart + bestK + 1];
              const py = st0.y + (st1.y - st0.y) * bestT;
              if (Math.abs(layer.height - py) > 1.5) continue;

              const u = (bestK + bestT) / span;
              const latCenter = p.latOffsetStartM + (p.latOffsetEndM - p.latOffsetStartM) * u;
              const px = st0.x + (st1.x - st0.x) * bestT;
              const pz = st0.z + (st1.z - st0.z) * bestT;
              const rx = st0.rightX + (st1.rightX - st0.rightX) * bestT;
              const rz = st0.rightZ + (st1.rightZ - st0.rightZ) * bestT;
              const wheelLat = (x - px) * rx + (z - pz) * rz;
              const halfW = p.widthM * 0.5;
              const distFromPatchCenter = Math.abs(wheelLat - latCenter);

              if (distFromPatchCenter <= halfW) {
                const latNorm = Math.max(0, Math.min(1, distFromPatchCenter / Math.max(0.25, halfW)));
                const latEnv = Math.cos(latNorm * Math.PI * 0.5);
                const strength = 0.62 + 0.38 * kEff;

                // Entry/exit crisp tar seam lip for unmistakable wheel bump
                const distFromEndM = Math.min(u, 1 - u) * p.lengthM;
                let patchOffset = 0;
                if (distFromEndM < 0.65) {
                  patchOffset += Math.sin((distFromEndM / 0.65) * Math.PI) * 0.026 * strength * latEnv;
                }

                // Interior profile varies realistically by patch kind
                if (p.shapeKind === 'trench') {
                  // Sunken utility trench (sharp dip + choppy transverse ripple)
                  const ripple = Math.sin(u * p.lengthM * 3.1 + p.seed) * 0.011;
                  patchOffset += (-0.034 * strength + ripple) * latEnv;
                } else if (p.shapeKind === 'rect' || p.shapeKind === 'chamfer') {
                  // Proud or recessed irregular repair slab
                  const sign = detFrac(p.seed, 3.1) > 0.45 ? -1 : 1;
                  const chatter = Math.sin(x * 3.4 + z * 2.9 + p.seed) * 0.010;
                  patchOffset += (sign * 0.025 * strength + chatter) * latEnv;
                } else {
                  // Lane strip or wavy patch: crown/rutting + coarse aggregate chatter
                  const chatter =
                    Math.sin(x * 2.8 - z * 2.3 + p.seed) * 0.012 +
                    Math.cos((x + z) * 4.5 + p.seed) * 0.006;
                  patchOffset += (0.016 * strength * (detFrac(p.seed, 7.3) > 0.5 ? 1 : -1) + chatter) * latEnv;
                }

                // Clamp strictly within [-MAX_PATCH_BUMP_M, +MAX_PATCH_BUMP_M]
                patchOffset = Math.max(-MAX_PATCH_BUMP_M, Math.min(MAX_PATCH_BUMP_M, patchOffset));
                microBump += speedBlend * patchOffset;

                const isFreshTar = p.shade < 0.54;
                const gripFactor = isFreshTar
                  ? 0.85 - 0.23 * wetness // glossy tar patch: 0.85x dry -> 0.62x wet
                  : 0.93 - 0.13 * wetness; // coarse older patch
                spec = {
                  ...spec,
                  label: 'Toppa Asfalto',
                  shortLabel: 'Toppa',
                  peakGripMu: spec.peakGripMu * gripFactor,
                  lateralGripRatio: Math.max(0.74, spec.lateralGripRatio * (isFreshTar ? 0.93 : 0.97)),
                  rollingResistanceCoeff:
                    spec.rollingResistanceCoeff + (isFreshTar ? 0.0025 : 0.0065),
                  roughnessAmplitude: Math.max(spec.roughnessAmplitude, 0.018 * strength),
                };
                break;
              }
            }
          }

          // 3. O(1) manhole disc check: crisp recessed (-4.4..-5.6cm) or proud (+3.6..+4.6cm)
          //    cast-iron cover with shoulder rim + slippery cast-iron grip (much worse when wet!)
          if (compiled.manholes.length > 0) {
            const nearManholes = queryGridNeighborhood(compiled.manholeGrid, x, z, 0);
            for (let i = 0; i < nearManholes.length; i++) {
              const m = compiled.manholes[nearManholes[i]];
              if (m.severity > k) continue;
              if (Math.abs(layer.height - m.y) > 1.2) continue;
              const dist = Math.hypot(x - m.x, z - m.z);
              const rHit = m.radiusM + 0.18;
              if (dist < rHit) {
                hitManhole = true;
                const rn = dist / rHit; // 0 center .. 1 outer rim
                const strength = 0.78 + 0.22 * kEff; // every visible manhole is sharply felt!
                const isRecessed = detFrac(m.x, m.z) < 0.65;
                let manholeDelta = 0;
                if (isRecessed) {
                  // Sunken manhole pocket with crisp raised cast-iron collar around outer edge
                  if (rn < 0.76) {
                    const edge = 1 - Math.pow(rn / 0.76, 4);
                    manholeDelta = -MAX_MANHOLE_BUMP_M * (0.80 + 0.20 * detFrac(m.z, m.x)) * edge;
                  } else {
                    const rimT = (rn - 0.76) / 0.24;
                    manholeDelta = Math.sin(rimT * Math.PI) * 0.018;
                  }
                } else {
                  // Proud/raised cast-iron manhole cover with sharp entry/exit lip
                  const step = 1 - Math.pow(rn, 3);
                  manholeDelta = 0.046 * step;
                }
                microBump += speedBlend * manholeDelta * strength;

                const gripFactor = 0.64 - 0.28 * wetness; // 0.64x dry -> 0.36x wet cast-iron!
                spec = {
                  ...spec,
                  label: 'Tombino Ghisa',
                  shortLabel: 'Tombino',
                  peakGripMu: baseSpec.peakGripMu * gripFactor,
                  lateralGripRatio: Math.max(0.64, baseSpec.lateralGripRatio * (0.84 - 0.16 * wetness)),
                  roughnessAmplitude: 0.026,
                };
                break;
              }
            }
          }
          void hitManhole;
        }
      }
    } else {
      microBump =
        speedBlend *
        spec.roughnessAmplitude *
        (Math.sin(x * spec.roughnessFrequency) * Math.cos(z * spec.roughnessFrequency * 1.13) +
          0.5 * Math.sin((x + z) * spec.roughnessFrequency * 1.7));
    }

    return {
      height: layer.height + microBump,
      normalX: layer.normalX,
      normalY: layer.normalY,
      normalZ: layer.normalZ,
      surface: spec,
      onRamp: layer.onBridge || Math.abs(layer.normalY) < 0.996,
    };
  };
}

function closestEdgeToPolygonXZ(
  px: number,
  pz: number,
  poly: ReadonlyArray<{ x: number; z: number }>
): { nx: number; nz: number; dist: number; cx: number; cz: number } {
  let bestDistSq = Infinity;
  let bestCx = px;
  let bestCz = pz;
  let bestNx = 0;
  let bestNz = 1;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const cp = closestPointOnSegment2D(px, pz, a.x, a.z, b.x, b.z);
    if (cp.distSq < bestDistSq) {
      bestDistSq = cp.distSq;
      bestCx = cp.x;
      bestCz = cp.z;
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const eLen = Math.max(1e-5, Math.hypot(ex, ez));
      bestNx = -ez / eLen;
      bestNz = ex / eLen;
    }
  }

  return {
    nx: bestNx,
    nz: bestNz,
    dist: Math.sqrt(bestDistSq),
    cx: bestCx,
    cz: bestCz,
  };
}

/**
 * Creates smooth horizontal collisions against OSM buildings, bridge piers, and outer barriers/guardrails.
 * Bridges overhead are cleanly ignored when the vehicle drives underneath!
 */
export function createRealWorldObstacleCollider(
  compiled: CompiledRealWorldTrack
): CustomHorizontalCollider {
  return {
    evaluateObstacle(
      carX: number,
      carY: number,
      carZ: number,
      halfW: number,
      halfL: number,
      fwdX: number,
      fwdZ: number
    ): ObstacleCollisionResult | null {
      const rightX = -fwdZ;
      const rightZ = fwdX;
      let best: ObstacleCollisionResult | null = null;

      // 1. Bridge piers (circle vs OBB)
      const nearPiers = queryGridNeighborhood(compiled.pierGrid, carX, carZ, 1);
      for (let i = 0; i < nearPiers.length; i++) {
        const pier = compiled.bridgePiers[nearPiers[i]];
        if (carY > pier.topY + 0.35 || carY < pier.bottomY - 0.5) continue;
        const dx = pier.x - carX;
        const dz = pier.z - carZ;
        const localR = dx * rightX + dz * rightZ;
        const localF = dx * fwdX + dz * fwdZ;
        const clampedR = Math.max(-halfW, Math.min(halfW, localR));
        const clampedF = Math.max(-halfL, Math.min(halfL, localF));
        const diffR = localR - clampedR;
        const diffF = localF - clampedF;
        const distSq = diffR * diffR + diffF * diffF;
        if (distSq >= pier.radiusM * pier.radiusM) continue;

        let nLocalX = 0;
        let nLocalZ = 0;
        let pen = 0;
        if (distSq > 1e-6) {
          const d = Math.sqrt(distSq);
          nLocalX = -diffR / d;
          nLocalZ = -diffF / d;
          pen = pier.radiusM - d;
        } else {
          nLocalX = localR >= 0 ? -1 : 1;
          pen = pier.radiusM + 0.1;
        }
        if (!best || pen > best.penetrationM) {
          const nwx = nLocalX * rightX + nLocalZ * fwdX;
          const nwz = nLocalX * rightZ + nLocalZ * fwdZ;
          best = {
            pushX: nwx * pen,
            pushZ: nwz * pen,
            normalX: nwx,
            normalZ: nwz,
            penetrationM: pen,
            tag: 'pier',
            contactX: carX + clampedR * rightX + clampedF * fwdX,
            contactZ: carZ + clampedR * rightZ + clampedF * fwdZ,
          };
        }
      }

      // 2. Real OSM Buildings (Polygon footprint check against 5 car perimeter points)
      if (compiled.buildings.length > 0) {
        const nearB = queryGridNeighborhood(compiled.buildingGrid, carX, carZ, 1);
        const hullPts = [
          [0, 0, Math.min(halfW, halfL) * 0.72],
          [-halfW * 0.88, halfL * 0.88, 0.2],
          [halfW * 0.88, halfL * 0.88, 0.2],
          [-halfW * 0.88, -halfL * 0.88, 0.2],
          [halfW * 0.88, -halfL * 0.88, 0.2],
        ];
        const carPad = Math.hypot(halfW, halfL) + 1.5;

        for (let i = 0; i < nearB.length; i++) {
          const b = compiled.buildings[nearB[i]];
          if (carY > b.maxY + 0.35 || carY < b.minY - 1.2) continue;
          if (
            carX < b.minX - carPad ||
            carX > b.maxX + carPad ||
            carZ < b.minZ - carPad ||
            carZ > b.maxZ + carPad
          ) {
            continue;
          }

          for (let pIdx = 0; pIdx < hullPts.length; pIdx++) {
            const [rOff, fOff, pad] = hullPts[pIdx];
            const px = carX + rightX * rOff + fwdX * fOff;
            const pz = carZ + rightZ * rOff + fwdZ * fOff;
            const inside = pointInPolygonXZ(px, pz, b.polygon);
            const edge = closestEdgeToPolygonXZ(px, pz, b.polygon);
            if (!inside && edge.dist >= pad) continue;

            const pen = inside ? edge.dist + pad : pad - edge.dist;
            let nwx: number;
            let nwz: number;
            if (edge.dist > 1e-4) {
              const dirSign = inside ? -1 : 1;
              nwx = ((px - edge.cx) / edge.dist) * dirSign;
              nwz = ((pz - edge.cz) / edge.dist) * dirSign;
            } else {
              const dxC = px - b.centroidX;
              const dzC = pz - b.centroidZ;
              const dLen = Math.max(1e-4, Math.hypot(dxC, dzC));
              nwx = dxC / dLen;
              nwz = dzC / dLen;
            }

            if (!best || pen > best.penetrationM) {
              best = {
                pushX: nwx * pen,
                pushZ: nwz * pen,
                normalX: nwx,
                normalZ: nwz,
                penetrationM: pen,
                tag: 'building',
                contactX: edge.cx,
                contactZ: edge.cz,
              };
            }
          }
        }
      }

      return best;
    },

    evaluateBarrierHull(
      carX: number,
      carY: number,
      carZ: number,
      hullHalfW: number,
      frontDist: number,
      rearDist: number,
      fwdX: number,
      fwdZ: number
    ): BarrierHullCollisionResult | null {
      const nearBarriers = queryGridNeighborhood(compiled.barrierGrid, carX, carZ, 1);
      const hasSideBarricades = compiled.scenario === 'rally' && compiled.sideStreets.length > 0;
      if (nearBarriers.length === 0 && !hasSideBarricades) return null;

      const rightX = -fwdZ;
      const rightZ = fwdX;
      const pts: Array<[number, number]> = [
        [-hullHalfW, frontDist],
        [hullHalfW, frontDist],
        [-hullHalfW, 0],
        [hullHalfW, 0],
        [-hullHalfW, -rearDist],
        [hullHalfW, -rearDist],
      ];

      let best: BarrierHullCollisionResult | null = null;
      let leftHits = 0;
      let rightHits = 0;

      for (let p = 0; p < pts.length; p++) {
        const [rOff, fOff] = pts[p];
        const px = carX + rightX * rOff + fwdX * fOff;
        const pz = carZ + rightZ * rOff + fwdZ * fOff;

        let ptBest: { pen: number; nx: number; nz: number } | null = null;
        for (let i = 0; i < nearBarriers.length; i++) {
          const b = compiled.barrierSegments[nearBarriers[i]];
          // Height layer filter: ignore elevated bridge barriers when car drives underneath!
          if (carY < b.minY - 1.2 || carY > b.maxY + 1.2) continue;

          const cp = closestPointOnSegment2D(px, pz, b.ax, b.az, b.bx, b.bz);
          const hitRadius = b.style === 'concrete' ? 0.44 : 0.40;
          const signedToInward = (px - cp.x) * b.nx + (pz - cp.z) * b.nz;
          if (signedToInward >= hitRadius || signedToInward < -1.8) continue;
          const axialSq = Math.max(0, cp.distSq - signedToInward * signedToInward);
          if (axialSq > hitRadius * hitRadius) continue;

          const pen = hitRadius - signedToInward;
          if (pen <= 0 || pen > 2.4) continue;

          if (!ptBest || pen > ptBest.pen) {
            ptBest = { pen, nx: b.nx, nz: b.nz };
          }
        }

        // Soft horizontal collision against Rally side-street junction barricades
        if (hasSideBarricades) {
          for (let sIdx = 0; sIdx < compiled.sideStreets.length; sIdx++) {
            const bar = compiled.sideStreets[sIdx].barricade;
            if (Math.abs(carX - bar.cx) > bar.widthM + 4 || Math.abs(carZ - bar.cz) > bar.widthM + 4) continue;
            if (carY < bar.cy - 1.5 || carY > bar.cy + 2.2) continue;

            const cp = closestPointOnSegment2D(px, pz, bar.ax, bar.az, bar.bx, bar.bz);
            const hitRadius = 0.48;
            const signedToInward = (px - cp.x) * bar.nx + (pz - cp.z) * bar.nz;
            if (signedToInward >= hitRadius || signedToInward < -1.8) continue;
            const axialSq = Math.max(0, cp.distSq - signedToInward * signedToInward);
            if (axialSq > hitRadius * hitRadius) continue;

            const pen = hitRadius - signedToInward;
            if (pen <= 0 || pen > 2.4) continue;
            if (!ptBest || pen > ptBest.pen) {
              ptBest = { pen, nx: bar.nx, nz: bar.nz };
            }
          }
        }

        if (!ptBest) continue;
        if (rOff < 0) leftHits++;
        else rightHits++;

        if (!best || ptBest.pen > best.penetrationM) {
          best = {
            pushX: ptBest.nx * ptBest.pen,
            pushZ: ptBest.nz * ptBest.pen,
            normalX: ptBest.nx,
            normalZ: ptBest.nz,
            penetrationM: ptBest.pen,
            contactWorldX: px,
            contactWorldZ: pz,
            sideSign: rOff < 0 ? -1 : 1,
            sameSideMultiPoint: false,
          };
        }
      }

      if (best) {
        best.sameSideMultiPoint = best.sideSign < 0 ? leftHits >= 2 : rightHits >= 2;
      }
      return best;
    },
  };
}
