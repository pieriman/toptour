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
  RealWorldBuildingPolygon,
  RealWorldSideStreet,
  RealWorldTrackData,
  RealWorldWaterPolygon,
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
  surface: 'dry_asphalt' | 'dirt_mud';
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
  surface: 'dry_asphalt' | 'dirt_mud';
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
  widthM: number;
  halfW: number;
  surface: 'dry_asphalt' | 'dirt_mud';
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
    surface: 'dry_asphalt' | 'dirt_mud';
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
    surface: 'dry_asphalt' | 'dirt_mud';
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

  // Secondary vertical smoothing + V-kink limiter on full real-world routes (>= 28 points)
  // so even cached tracks from localStorage never retain DEM steps or abrupt slope creases.
  // Sparse synthetic unit-test tracks (< 28 points, e.g. 12-pt overpass test) are untouched.
  const n = filtered.length;
  if (n >= 28) {
    const arcXZ = new Array<number>(n).fill(0);
    for (let i = 1; i < n; i++) {
      arcXZ[i] = arcXZ[i - 1] + Math.max(0.5, Math.hypot(filtered[i].x - filtered[i - 1].x, filtered[i].z - filtered[i - 1].z));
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
    for (const sigmaM of [22, 26, 20]) {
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

    const MAX_GRADE = 0.16;
    const MAX_GRADE_DELTA = 0.0032;
    for (let iter = 0; iter < 6; iter++) {
      // Bidirectional grade envelope (tunnels stay interpolated portal-to-portal)
      for (let i = 1; i < n; i++) {
        if (filtered[i].isTunnel) continue;
        const ds = Math.max(0.5, arcXZ[i] - arcXZ[i - 1]);
        curY[i] = Math.max(curY[i - 1] - MAX_GRADE * ds, Math.min(curY[i - 1] + MAX_GRADE * ds, curY[i]));
      }
      for (let i = n - 2; i >= 0; i--) {
        if (filtered[i].isTunnel) continue;
        const ds = Math.max(0.5, arcXZ[i + 1] - arcXZ[i]);
        curY[i] = Math.max(curY[i + 1] - MAX_GRADE * ds, Math.min(curY[i + 1] + MAX_GRADE * ds, curY[i]));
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
          nextY[i] = curY[i] * 0.3 + target * 0.7;
        }
      }
      curY = nextY;
    }

    for (let i = 0; i < n; i++) {
      filtered[i].y = curY[i];
    }
  }

  // Parallel outbound/return lane equal-Y safeguard:
  // If two non-adjacent sections run horizontally side-by-side (< 22m) and are NOT an overpass (>= 4.6m gap),
  // equalize their Y elevation gently so opposing carriageways never form jagged steps between lanes.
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
    surface: 'dry_asphalt' | 'dirt_mud';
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
      hasCurbs = true;
      const needsWall = cur.isUrbanZone || cur.isBridge;
      barrierStyle = needsWall ? 'concrete' : 'none';
      hasLeftBarrier = needsWall;
      hasRightBarrier = needsWall;
    } else if (scenario === 'track') {
      hasCurbs = true;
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
      hasLeftBarrier,
      hasRightBarrier,
      barrierStyle,
      runoffLeftM,
      runoffRightM,
    });
  }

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
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < stations.length; i++) {
        if (stations[i].isUnderpass) {
          buf[i] = elevatedY[i];
          continue;
        }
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
        const yM2 = stations[iM2].isUnderpass ? elevatedY[i] : elevatedY[iM2];
        const yM1 = stations[iM1].isUnderpass ? elevatedY[i] : elevatedY[iM1];
        const yP1 = stations[iP1].isUnderpass ? elevatedY[i] : elevatedY[iP1];
        const yP2 = stations[iP2].isUnderpass ? elevatedY[i] : elevatedY[iP2];
        buf[i] = 0.0625 * yM2 + 0.25 * yM1 + 0.375 * elevatedY[i] + 0.25 * yP1 + 0.0625 * yP2;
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
              // Signed lateral offset along the building's own side of the road
              const signedLat = ((px - cp.x) * rx + (pz - cp.z) * rz) * sideSign;
              const needed = Math.max(requiredClear - dist, requiredClear - signedLat) + 0.15;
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
          break; // Completely clear of all nearby road segments!
        }

        shiftX += pushDirX * bestNeeded;
        shiftZ += pushDirZ * bestNeeded;

        if (Math.hypot(shiftX, shiftZ) > MAX_SHIFT_M) {
          valid = false;
          break;
        }
      }

      if (!valid) continue;

      const shiftedPoly =
        shiftX !== 0 || shiftZ !== 0
          ? b.pointsXZ.map((p) => ({ x: p.x + shiftX, z: p.z + shiftZ }))
          : b.pointsXZ;
      const shiftedCx = b.centroidX + shiftX;
      const shiftedCz = b.centroidZ + shiftZ;

      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinZ = Infinity;
      let bMaxZ = -Infinity;
      for (let k = 0; k < shiftedPoly.length; k++) {
        const p = shiftedPoly[k];
        if (p.x < bMinX) bMinX = p.x;
        if (p.x > bMaxX) bMaxX = p.x;
        if (p.z < bMinZ) bMinZ = p.z;
        if (p.z > bMaxZ) bMaxZ = p.z;
      }

      // Final strict zero-overlap verification (vertices, dense edges, AND road centerline inside polygon)
      const finalNearSegs = gatherGridSegs(bMinX - 3, bMaxX + 3, bMinZ - 3, bMaxZ + 3);
      if (finalNearSegs.length > 0) {
        const finalSamples = getSamplePoints(shiftedPoly);
        for (let sIdx = 0; sIdx < finalNearSegs.length && valid; sIdx++) {
          const idx = finalNearSegs[sIdx];
          const a = stations[idx];
          const c = stations[(idx + 1) % stations.length];

          // Reject if road centerline itself runs inside the building footprint
          const midX = (a.x + c.x) * 0.5;
          const midZ = (a.z + c.z) * 0.5;
          if (pointInPolygonXZ(midX, midZ, shiftedPoly) || pointInPolygonXZ(a.x, a.z, shiftedPoly)) {
            valid = false;
            break;
          }

          for (let k = 0; k < finalSamples.length; k++) {
            const p = finalSamples[k];
            const cp = closestPointOnSegment2D(p.x, p.z, a.x, a.z, c.x, c.z);
            const halfW = a.halfW + (c.halfW - a.halfW) * cp.t;
            const miter = Math.min(1.25, Math.max(a.miterScale, c.miterScale));
            const requiredClear = halfW * miter + SIDE_MARGIN_M - 0.25;
            if (cp.distSq < requiredClear * requiredClear) {
              valid = false;
              break;
            }
          }
        }
      }

      if (!valid) continue;

      const keptBuilding: RealWorldBuildingPolygon =
        shiftX !== 0 || shiftZ !== 0
          ? {
              ...b,
              pointsXZ: shiftedPoly,
              centroidX: shiftedCx,
              centroidZ: shiftedCz,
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
    for (let k = 0; k < nearSegIdxs.length; k++) {
      const seg = segments[nearSegIdxs[k]];
      if (seg.index === stationIdx) continue;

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

  // Rally-only diverging real side streets (hugging natural terrain, clipped cleanly outside main road edge)
  // + chevron junction barricades closing each branch right at its mouth!
  const sideStreets: CompiledSideStreet[] = [];
  const rawSideStreets: RealWorldSideStreet[] = data.sideStreets ?? [];
  if (scenario === 'rally' && rawSideStreets.length > 0 && segments.length > 0) {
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

      // Also prepend exact seam vertex right at mainEdgeOffset along outward ray for a seamless T-junction look
      const firstPt = clippedXZ[0];
      const cpFirst = closestPointOnSegment2D(firstPt.x, firstPt.z, nearestSeg.ax, nearestSeg.az, nearestSeg.bx, nearestSeg.bz);
      const distFirst = Math.sqrt(cpFirst.distSq);
      const startRoadY = nearestSeg.ay + (nearestSeg.by - nearestSeg.ay) * cpFirst.t;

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
        const y = startRoadY * (1 - blend) + terrainY * blend + 0.06;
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
        startRoadY - 0.15,
        evaluateNaturalTerrainHeightOnly(baseHalfInfo, barX, barZ, startRoadY)
      );
      const barWidth = Math.max(4.4, Math.min(9.5, rs.widthM + 1.4));
      const barHalf = barWidth * 0.5;
      const mainLen = Math.max(1e-4, nearestSeg.lenM);

      sideStreets.push({
        id: rs.id,
        points: points3D,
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

  for (let i = 0; i < candRoad.length; i++) {
    const seg = compiled.segments[candRoad[i]];
    if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
    const cp = closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    const dist = Math.sqrt(cp.distSq);
    const segY = seg.ay + (seg.by - seg.ay) * cp.t;
    const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * cp.t;
    const maxRelevant = halfW + Math.max(seg.runoffLeftM, seg.runoffRightM) + 2.5;
    if (dist > maxRelevant) continue;

    // Layer disambiguation via yHint: strongly penalize layers far vertically from vehicle
    const dy = Math.abs(segY - yHint);
    const score = dist + dy * 4.5;
    if (score < bestScore) {
      bestScore = score;
      bestSeg = seg;
      bestCp = cp;
    }
  }

  if (bestSeg) {
    const st0 = compiled.stations[bestSeg.index];
    const segT = bestCp.t;
    // 0.000m exact match with visual road ribbon triangle [roadSamples[i], roadSamples[i+1]]
    const roadY = bestSeg.ay + (bestSeg.by - bestSeg.ay) * segT;
    const dxSeg = x - bestCp.x;
    const dzSeg = z - bestCp.z;
    const dist = Math.sqrt(bestCp.distSq);
    const halfW = bestSeg.halfW0 + (bestSeg.halfW1 - bestSeg.halfW0) * segT;

    const st1 = compiled.stations[(bestSeg.index + 1) % compiled.stations.length];
    const horizLen = bestSeg.lenM;
    const tanX = horizLen > 1e-5 ? bestSeg.abx / horizLen : (st0?.tanX ?? 0);
    const tanZ = horizLen > 1e-5 ? bestSeg.abz / horizLen : (st0?.tanZ ?? -1);
    // Smooth longitudinal normal interpolated from spline station tangents (zero cross-slope, zero edge finite-diff)
    const rawTanY =
      st0 && st1 ? st0.tanY + (st1.tanY - st0.tanY) * segT : (st0?.tanY ?? bestSeg.tanY);
    const clampedTanY = Math.max(-0.35, Math.min(0.35, rawTanY));
    const ny = Math.sqrt(Math.max(1e-4, 1 - clampedTanY * clampedTanY));
    const nx = -tanX * clampedTanY;
    const nz = -tanZ * clampedTanY;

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

    if (runoffW > 0 && dist <= halfW + 1.15 + runoffW) {
      return {
        onAsphalt: false,
        onRunoff: true,
        onBridge: bestSeg.isBridge || bestSeg.isOverpass,
        height: roadY,
        normalX: nx,
        normalY: ny,
        normalZ: nz,
        surfaceType: 'dirt_mud',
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

/**
 * Creates a VehiclePhysicsEngine-compatible ground sampler for CompiledRealWorldTrack.
 */
export function createRealWorldGroundSampler(
  compiled: CompiledRealWorldTrack
): (x: number, z: number, yHint: number, speedMs: number) => TerrainSample {
  const baseGravel = getSurfaceSpec('dirt_mud', 1);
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

  return (x: number, z: number, yHint: number, speedMs: number): TerrainSample => {
    const layer = sampleCompiledRoadLayerAt(compiled, x, z, yHint);
    const baseSpec = getSurfaceSpec(layer.surfaceType, layer.surfaceLevel);
    const isRealAsphalt = layer.onAsphalt && layer.surfaceType === 'dry_asphalt';
    const isTrackSandRunoff = layer.onRunoff && compiled.scenario === 'track';
    const spec = isRealAsphalt
      ? { ...baseSpec, roughnessAmplitude: 0 }
      : isTrackSandRunoff
        ? trackSandRunoffSpec
        : baseSpec;
    const absSpeed = Math.abs(speedMs);
    const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
    const microBump = isRealAsphalt
      ? 0
      : speedBlend *
        spec.roughnessAmplitude *
        (Math.sin(x * spec.roughnessFrequency) * Math.cos(z * spec.roughnessFrequency * 1.13) +
          0.5 * Math.sin((x + z) * spec.roughnessFrequency * 1.7));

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
      const hasSideBarricades = compiled.sideStreets.length > 0;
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
