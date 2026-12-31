import * as THREE from 'three';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  type EnvironmentConfig,
} from '../physics/environment';
import {
  getCachedHotWheelsCurbTexture,
  getCachedCurbStripeTexture,
  getCachedRacingCurbTexture,
  getCachedStartCheckeredTexture,
  getCachedSurfaceTextureSet,
} from '../scene/textures';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from '../scene/graphicStyle';
import {
  compileRealWorldTrack,
  evaluateNaturalTerrainHeightOnly,
  evaluateRoadCorridorFloorAt,
  getNearestGroundRoadFloorAt,
  getRoadWidthAt,
  isPointClearOfSplineCorridor,
  pointInPolygonXZ,
  type CompiledAsphaltPatch,
  type CompiledRealWorldTrack,
  type CompiledTrackStation,
} from './realTrackPhysics';
import {
  DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  type RealWorldTrackData,
  type RoadImperfectionSettings,
} from './types';
import {
  appendDashedCenterLineQuads,
  applyRealRoadWetnessMaterials,
  applyStreetLampLighting,
  buildAltitudeVegetationFromPlacements,
  buildArtOfRallyBuildingMeshes,
  buildPoiSignsGroup,
  buildStreetLampsFromSpots,
  createRealAsphaltMaterial,
  createRealDirtMaterial,
  createRealGravelMaterial,
  createRealSeaMaterial,
  createRealTerrainMaterial,
  createRoadCenterLineMaterial,
  mergeSimpleBufferGeometries,
  selectAltitudeTreeArchetype,
  type AlpineRockSpot,
  type AltitudeTreePlacement,
  type StreetLampRigRefs,
  type TreeArchetype,
} from './realWorldVisuals';
import {
  BRAKE_MARKER_DISTANCES_M,
  type BrakeMarkerPlacement,
} from '../tracks/trackRoadFeatures';

export { selectAltitudeTreeArchetype, type AltitudeTreePlacement, type TreeArchetype };

export interface RealTrackSceneRig {
  group: THREE.Group;
  setRealWorldTrack: (data: RealWorldTrackData | null) => CompiledRealWorldTrack | null;
  getCompiledTrack: () => CompiledRealWorldTrack | null;
  setGraphicStyle: (style: GraphicStyle) => void;
  setRoadImperfectionSettings: (settings: RoadImperfectionSettings) => void;
  setShowPoiSigns: (show: boolean) => void;
  updateEnvironmentVisuals: (
    env: EnvironmentConfig,
    surfaceWetness: number,
    lampsOnFactor?: number
  ) => void;
  updateAnimation: (elapsedSec: number) => void;
  dispose: () => void;
}

export const ROAD_DECK_Y_OFFSET = 0.0;
const CURB_Y_OFFSET = 0.0;
const CURB_OUTER_WIDTH_M = 0.9;

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function createPortalBannerTexture(trackName: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 192);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 178, 1024, 14);

  // Subtle checkered flanks
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#1e293b';
      ctx.fillRect(16 + c * 22, 34 + r * 31, 22, 31);
      ctx.fillRect(1024 - 16 - (4 - c) * 22, 34 + r * 31, 22, 31);
    }
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cleanTitle = (trackName || 'CIRCUITO REALE').toUpperCase().slice(0, 34);
  ctx.fillText(cleanTitle, 512, 84);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText('PARTENZA / TRAGUARDO', 512, 136);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


/**
 * Computes non-folding left/right offset edge points along all track stations.
 * Prevents inner hairpin edges from crossing backwards past the center of curvature,
 * eliminating inverted Z-fighting fan triangles and grass notches on tight bends.
 */
export function computeNonFoldingEdgePoints(
  compiled: CompiledRealWorldTrack,
  sideSign: -1 | 1,
  offsetAtStation: (s: CompiledTrackStation) => number
): Array<{ x: number; z: number }> {
  const stations = compiled.stations;
  const n = stations.length;
  const pts: Array<{ x: number; z: number }> = new Array(n);
  if (n === 0) return pts;

  // Compute safe per-station offset clamped by local discrete radius of curvature on the INSIDE of bends
  const safeOffsets: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const s = stations[i];
    const prev = stations[compiled.closedLoop ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = stations[compiled.closedLoop ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const rawOff = offsetAtStation(s);

    // 2D cross product tells us turn direction (in XZ with right = (-tanZ, tanX))
    const crossTurn = prev.tanX * next.tanZ - prev.tanZ * next.tanX;
    const isInside = (sideSign > 0 && crossTurn > 1e-4) || (sideSign < 0 && crossTurn < -1e-4);
    if (!isInside) {
      safeOffsets[i] = rawOff * s.miterScale;
      continue;
    }

    const dotTurn = Math.max(-1, Math.min(1, prev.tanX * next.tanX + prev.tanZ * next.tanZ));
    const dAngle = Math.acos(dotTurn);
    const ds =
      Math.hypot(s.x - prev.x, s.z - prev.z) + Math.hypot(next.x - s.x, next.z - s.z);
    if (dAngle > 1e-4 && ds > 1e-4) {
      const radiusLocal = ds / dAngle;
      safeOffsets[i] = Math.min(rawOff, Math.max(0.05, radiusLocal * 0.72));
    } else {
      safeOffsets[i] = rawOff;
    }
  }

  // Smooth inner offset transitions so curves never pinch sharply at a single station
  if (n >= 5) {
    const smoothed = new Array<number>(n);
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < n; i++) {
        const pIdx = compiled.closedLoop ? (i - 1 + n) % n : Math.max(0, i - 1);
        const nIdx = compiled.closedLoop ? (i + 1) % n : Math.min(n - 1, i + 1);
        smoothed[i] = Math.min(
          safeOffsets[i],
          0.25 * safeOffsets[pIdx] + 0.5 * safeOffsets[i] + 0.25 * safeOffsets[nIdx]
        );
      }
      for (let i = 0; i < n; i++) safeOffsets[i] = smoothed[i];
    }
  }

  // Radially shrink any consecutive pair whose edge still steps backward along the chord
  // (keeps every edge point aligned to its own station's exact Y elevation — zero 3m forward stretching!)
  const segCount = compiled.closedLoop ? n : n - 1;
  const minForward = 0.02;
  for (let pass = 0; pass < 10; pass++) {
    let anyShrunk = false;
    for (let i = 0; i < segCount; i++) {
      const j = (i + 1) % n;
      const s0 = stations[i];
      const s1 = stations[j];
      const cx = s1.x - s0.x;
      const cz = s1.z - s0.z;
      const cLen = Math.hypot(cx, cz);
      if (cLen < 1e-4) continue;
      const tx = cx / cLen;
      const tz = cz / cLen;

      const x0 = s0.x + s0.miterDirX * sideSign * safeOffsets[i];
      const z0 = s0.z + s0.miterDirZ * sideSign * safeOffsets[i];
      const x1 = s1.x + s1.miterDirX * sideSign * safeOffsets[j];
      const z1 = s1.z + s1.miterDirZ * sideSign * safeOffsets[j];
      const fwd = (x1 - x0) * tx + (z1 - z0) * tz;
      if (fwd < minForward) {
        safeOffsets[i] = Math.max(0.05, safeOffsets[i] * 0.72);
        safeOffsets[j] = Math.max(0.05, safeOffsets[j] * 0.72);
        anyShrunk = true;
      }
    }
    if (!anyShrunk) break;
  }

  for (let i = 0; i < n; i++) {
    const s = stations[i];
    const off = safeOffsets[i];
    pts[i] = {
      x: s.x + s.miterDirX * sideSign * off,
      z: s.z + s.miterDirZ * sideSign * off,
    };
  }

  // Final micro-guard (clamped <= 0.25m) to prevent exact zero-area degenerate edges on razor hairpins
  for (let pass = 0; pass < 4; pass++) {
    let anyAdjusted = false;
    for (let i = 0; i < segCount; i++) {
      const j = (i + 1) % n;
      const s0 = stations[i];
      const s1 = stations[j];
      const cx = s1.x - s0.x;
      const cz = s1.z - s0.z;
      const cLen = Math.hypot(cx, cz);
      if (cLen < 1e-4) continue;
      const tx = cx / cLen;
      const tz = cz / cLen;

      const p0 = pts[i];
      const p1 = pts[j];
      const fwd = (p1.x - p0.x) * tx + (p1.z - p0.z) * tz;
      if (fwd < minForward) {
        const push = Math.min(0.25, (minForward - fwd) * 0.5);
        p0.x -= tx * push;
        p0.z -= tz * push;
        p1.x += tx * push;
        p1.z += tz * push;
        anyAdjusted = true;
      }
    }
    if (!anyAdjusted) break;
  }

  return pts;
}

function buildRoadRibbonGeometry(
  compiled: CompiledRealWorldTrack,
  targetSurface: 'dry_asphalt' | 'dirt_mud' | 'gravel'
): THREE.BufferGeometry | null {
  const stations = compiled.stations;
  const n = stations.length;
  const segCount = compiled.closedLoop ? n : n - 1;
  if (segCount < 1) return null;

  const leftEdge = computeNonFoldingEdgePoints(compiled, -1, (s) => s.halfW);
  const rightEdge = computeNonFoldingEdgePoints(compiled, 1, (s) => s.halfW);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  const pushStationCrossSection = (idx: number, arcCoord: number) => {
    const s = stations[idx];
    const lp = leftEdge[idx];
    const rp = rightEdge[idx];
    const py = s.y + ROAD_DECK_Y_OFFSET;

    positions.push(lp.x, py, lp.z);
    positions.push(s.x, py, s.z);
    positions.push(rp.x, py, rp.z);

    const uRepeat = Math.max(0.5, s.widthM / 14);
    const vCoord = arcCoord / 14;
    uvs.push(0, vCoord);
    uvs.push(uRepeat * 0.5, vCoord);
    uvs.push(uRepeat, vCoord);
  };

  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const nextIdx = (i + 1) % n;
    if (s0.surface !== targetSurface) continue;

    const arc0 = s0.arcM;
    const arc1 = i + 1 < n ? stations[nextIdx].arcM : compiled.totalLengthM;

    pushStationCrossSection(i, arc0);
    pushStationCrossSection(nextIdx, arc1);

    const s1 = stations[nextIdx];
    const a0 = vertBase;
    const a1 = vertBase + 1;
    const a2 = vertBase + 2;
    const b0 = vertBase + 3;
    const b1 = vertBase + 4;
    const b2 = vertBase + 5;

    // Emit each sub-triangle ONLY when its XZ winding faces upward (prevents flipped dark origami shards on razor hairpins!)
    const isUpwardXZ = (ia: number, ib: number, ic: number): boolean => {
      const ax = positions[ia * 3];
      const az = positions[ia * 3 + 2];
      const bx = positions[ib * 3];
      const bz = positions[ib * 3 + 2];
      const cx = positions[ic * 3];
      const cz = positions[ic * 3 + 2];
      // Cross product Y of (B - A) x (C - A) is (az - bz)*(cx - ax) + ... -> (bz - az)*(cx - ax) - (bx - ax)*(cz - az)
      const areaY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      return areaY > 1e-4;
    };

    if (s0 && s1) {
      if (isUpwardXZ(a0, a1, b0)) indices.push(a0, a1, b0);
      if (isUpwardXZ(a1, b1, b0)) indices.push(a1, b1, b0);
      if (isUpwardXZ(a1, a2, b1)) indices.push(a1, a2, b1);
      if (isUpwardXZ(a2, b2, b1)) indices.push(a2, b2, b1);
    }

    vertBase += 6;
  }

  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds curbs strictly outside halfW using non-folding edge points so hairpins have ZERO spikes,
 * ZERO grass notches, and skipping only curbs landing inside genuinely distant overlapping roads.
 */
function buildCurbsGeometry(compiled: CompiledRealWorldTrack): THREE.BufferGeometry | null {
  const stations = compiled.stations;
  const n = stations.length;
  const segCount = compiled.closedLoop ? n : n - 1;
  if (segCount < 1) return null;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  const curbW = compiled.scenario === 'track' ? 1.15 : CURB_OUTER_WIDTH_M;
  const leftInner = computeNonFoldingEdgePoints(compiled, -1, (s) => s.halfW);
  const rightInner = computeNonFoldingEdgePoints(compiled, 1, (s) => s.halfW);

  // Derive outer curb points directly from inner points along station miter direction so inner/outer
  // edges NEVER cross, twist, or fold inside the asphalt on razor-tight sloped hairpins!
  const deriveOuterFromInner = (
    inner: Array<{ x: number; z: number }>,
    sideSign: -1 | 1
  ): Array<{ x: number; z: number }> => {
    const out: Array<{ x: number; z: number }> = new Array(n);
    for (let i = 0; i < n; i++) {
      const s = stations[i];
      const prev = stations[compiled.closedLoop ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const next = stations[compiled.closedLoop ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const crossTurn = prev.tanX * next.tanZ - prev.tanZ * next.tanX;
      const isInside = (sideSign > 0 && crossTurn > 1e-4) || (sideSign < 0 && crossTurn < -1e-4);
      let wLocal = curbW;
      if (isInside) {
        const dotTurn = Math.max(-1, Math.min(1, prev.tanX * next.tanX + prev.tanZ * next.tanZ));
        const dAngle = Math.acos(dotTurn);
        const ds = Math.hypot(s.x - prev.x, s.z - prev.z) + Math.hypot(next.x - s.x, next.z - s.z);
        if (dAngle > 1e-4 && ds > 1e-4) {
          const radiusLocal = ds / dAngle;
          const innerDist = Math.hypot(inner[i].x - s.x, inner[i].z - s.z);
          const room = Math.max(0.18, radiusLocal * 0.9 - innerDist);
          wLocal = Math.min(curbW, room);
        }
      }
      out[i] = {
        x: inner[i].x + s.miterDirX * sideSign * wLocal,
        z: inner[i].z + s.miterDirZ * sideSign * wLocal,
      };
    }
    return out;
  };
  const leftOuter = deriveOuterFromInner(leftInner, -1);
  const rightOuter = deriveOuterFromInner(rightInner, 1);

  const ringStationDist = (a: number, b: number): number => {
    const raw = Math.abs(a - b);
    return compiled.closedLoop ? Math.min(raw, n - raw) : raw;
  };

  const isCurbInsideOtherRoad = (
    stationIdx: number,
    midY: number,
    x0i: number,
    z0i: number,
    x0o: number,
    z0o: number,
    x1i: number,
    z1i: number,
    x1o: number,
    z1o: number
  ): boolean => {
    const mx = (x0i + x0o + x1i + x1o) * 0.25;
    const mz = (z0i + z0o + z1i + z1o) * 0.25;
    const pts: ReadonlyArray<[number, number]> = [
      [x0i, z0i],
      [x1i, z1i],
      [x0o, z0o],
      [mx, mz],
      [x1o, z1o],
    ];
    for (let j = 0; j < compiled.segments.length; j++) {
      const seg = compiled.segments[j];
      if (ringStationDist(seg.index, stationIdx) <= 4) continue;
      if (mx < seg.minX - 5 || mx > seg.maxX + 5 || mz < seg.minZ - 5 || mz > seg.maxZ + 5) continue;
      const segMidY = (seg.ay + seg.by) * 0.5;
      if (Math.abs(segMidY - midY) > 3.6) continue;
      for (let p = 0; p < pts.length; p++) {
        const [px, pz] = pts[p];
        const abx = seg.abx;
        const abz = seg.abz;
        const lenSq = seg.lenSq;
        const t =
          lenSq > 1e-8
            ? Math.max(0, Math.min(1, ((px - seg.ax) * abx + (pz - seg.az) * abz) / lenSq))
            : 0;
        const dx = px - (seg.ax + abx * t);
        const dz = pz - (seg.az + abz * t);
        const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * t;
        // Skip curb whenever ANY vertex pokes inside another road leg's asphalt (with small safety margin)
        const margin = p < 2 ? 0.05 : 0.25;
        if (dx * dx + dz * dz < (halfW + margin) * (halfW + margin)) {
          return true;
        }
      }
    }
    return false;
  };

  // Precompute visibility mask so curb ends abutting a skipped segment taper smoothly flush to road level
  const sideHasCurb = (st: CompiledTrackStation, sideVal: number): boolean =>
    sideVal < 0 ? Boolean(st.hasLeftCurb ?? st.hasCurbs) : Boolean(st.hasRightCurb ?? st.hasCurbs);

  const emitMask = new Uint8Array(segCount * 2);
  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const nextIdx = (i + 1) % n;
    const s1 = stations[nextIdx];
    const midY = (s0.y + s1.y) * 0.5;
    for (let si = 0; si < 2; si++) {
      const side = si === 0 ? -1 : 1;
      if (!sideHasCurb(s0, side) && !sideHasCurb(s1, side)) continue;
      const p0i = side < 0 ? leftInner[i] : rightInner[i];
      const p0o = side < 0 ? leftOuter[i] : rightOuter[i];
      const p1i = side < 0 ? leftInner[nextIdx] : rightInner[nextIdx];
      const p1o = side < 0 ? leftOuter[nextIdx] : rightOuter[nextIdx];
      if (!isCurbInsideOtherRoad(i, midY, p0i.x, p0i.z, p0o.x, p0o.z, p1i.x, p1i.z, p1o.x, p1o.z)) {
        emitMask[i * 2 + si] = 1;
      }
    }
  }

  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const nextIdx = (i + 1) % n;
    const s1 = stations[nextIdx];
    if (!emitMask[i * 2] && !emitMask[i * 2 + 1]) continue;

    const arc0 = s0.arcM;
    const arc1 = i + 1 < n ? s1.arcM : compiled.totalLengthM;

    for (let si = 0; si < 2; si++) {
      if (!emitMask[i * 2 + si]) continue;
      const side = si === 0 ? -1 : 1;
      const p0i = side < 0 ? leftInner[i] : rightInner[i];
      const p0o = side < 0 ? leftOuter[i] : rightOuter[i];
      const p1i = side < 0 ? leftInner[nextIdx] : rightInner[nextIdx];
      const p1o = side < 0 ? leftOuter[nextIdx] : rightOuter[nextIdx];

      const prevSegIdx = compiled.closedLoop ? (i - 1 + segCount) % segCount : i - 1;
      const nextSegIdx = compiled.closedLoop ? (i + 1) % segCount : i + 1;
      const prevOpen = prevSegIdx < 0 || !emitMask[prevSegIdx * 2 + si];
      const nextOpen = nextSegIdx >= segCount || !emitMask[nextSegIdx * 2 + si];

      const lift0 = prevOpen ? 0.0 : 0.035;
      const lift1 = nextOpen ? 0.0 : 0.035;
      const base0 = prevOpen ? ROAD_DECK_Y_OFFSET : CURB_Y_OFFSET;
      const base1 = nextOpen ? ROAD_DECK_Y_OFFSET : CURB_Y_OFFSET;

      const y0i = s0.y + base0;
      const y0o = s0.y + base0 + lift0;
      const y1i = s1.y + base1;
      const y1o = s1.y + base1 + lift1;

      if (side < 0) {
        positions.push(p0o.x, y0o, p0o.z, p0i.x, y0i, p0i.z, p1o.x, y1o, p1o.z, p1i.x, y1i, p1i.z);
      } else {
        positions.push(p0i.x, y0i, p0i.z, p0o.x, y0o, p0o.z, p1i.x, y1i, p1i.z, p1o.x, y1o, p1o.z);
      }

      uvs.push(0, arc0 / 3.2, 1, arc0 / 3.2, 0, arc1 / 3.2, 1, arc1 / 3.2);
      indices.push(
        vertBase,
        vertBase + 1,
        vertBase + 2,
        vertBase + 1,
        vertBase + 3,
        vertBase + 2
      );
      vertBase += 4;
    }
  }

  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds crisp white outer edge lines separating asphalt from off-road whenever a side has NO curb
 * (all asphalt straights in 'circuit' & 'track', and full asphalt sides in 'rally').
 */
export function buildRoadEdgeLinesGeometry(
  compiled: CompiledRealWorldTrack
): THREE.BufferGeometry | null {
  const stations = compiled.stations;
  const n = stations.length;
  const segCount = compiled.closedLoop ? n : n - 1;
  if (segCount < 1) return null;

  const sideHasCurb = (st: CompiledTrackStation, sideVal: number): boolean =>
    sideVal < 0 ? Boolean(st.hasLeftCurb ?? st.hasCurbs) : Boolean(st.hasRightCurb ?? st.hasCurbs);

  const LINE_W = 0.19;
  const EDGE_INSET = 0.08;
  const LINE_Y = ROAD_DECK_Y_OFFSET + 0.019;

  const leftOuter = computeNonFoldingEdgePoints(compiled, -1, (s) => Math.max(0.5, s.halfW - EDGE_INSET));
  const leftInner = computeNonFoldingEdgePoints(compiled, -1, (s) => Math.max(0.3, s.halfW - EDGE_INSET - LINE_W));
  const rightOuter = computeNonFoldingEdgePoints(compiled, 1, (s) => Math.max(0.5, s.halfW - EDGE_INSET));
  const rightInner = computeNonFoldingEdgePoints(compiled, 1, (s) => Math.max(0.3, s.halfW - EDGE_INSET - LINE_W));

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  const isEdgeInsideOtherRoad = (
    segIdx: number,
    midY: number,
    px: number,
    pz: number
  ): boolean => {
    const cx = Math.floor(px / 32);
    const cz = Math.floor(pz / 32);
    for (let dxC = -1; dxC <= 1; dxC++) {
      for (let dzC = -1; dzC <= 1; dzC++) {
        const key = (cx + dxC + 512) * 2048 + (cz + dzC + 512);
        const list = compiled.roadGrid.get(key);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const otherIdx = list[k];
          const diff = compiled.closedLoop
            ? Math.min(Math.abs(otherIdx - segIdx), segCount - Math.abs(otherIdx - segIdx))
            : Math.abs(otherIdx - segIdx);
          if (diff <= 14) continue;
          const seg = compiled.segments[otherIdx];
          if (Math.abs((seg.ay + seg.by) * 0.5 - midY) > 2.2) continue;
          const t = Math.max(
            0,
            Math.min(1, ((px - seg.ax) * seg.abx + (pz - seg.az) * seg.abz) / Math.max(1e-4, seg.lenSq))
          );
          const dx = px - (seg.ax + seg.abx * t);
          const dz = pz - (seg.az + seg.abz * t);
          const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * t;
          if (dx * dx + dz * dz < (halfW - 0.15) * (halfW - 0.15)) {
            return true;
          }
        }
      }
    }
    return false;
  };

  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const nextIdx = (i + 1) % n;
    const s1 = stations[nextIdx];
    if (s0.surface !== 'dry_asphalt' && s1.surface !== 'dry_asphalt') continue;
    const midY = (s0.y + s1.y) * 0.5;

    for (let si = 0; si < 2; si++) {
      const side = si === 0 ? -1 : 1;
      // Draw crisp white edge line ONLY where there is NO curb on this side
      if (sideHasCurb(s0, side) || sideHasCurb(s1, side)) continue;

      const p0o = side < 0 ? leftOuter[i] : rightOuter[i];
      const p0i = side < 0 ? leftInner[i] : rightInner[i];
      const p1o = side < 0 ? leftOuter[nextIdx] : rightOuter[nextIdx];
      const p1i = side < 0 ? leftInner[nextIdx] : rightInner[nextIdx];

      const midX = (p0o.x + p1o.x) * 0.5;
      const midZ = (p0o.z + p1o.z) * 0.5;
      if (isEdgeInsideOtherRoad(i, midY, midX, midZ)) continue;

      const y0 = s0.y + LINE_Y;
      const y1 = s1.y + LINE_Y;
      // Consistent upward-facing winding for both left (-1) and right (+1) strips
      if (side < 0) {
        positions.push(p0o.x, y0, p0o.z, p0i.x, y0, p0i.z, p1o.x, y1, p1o.z, p1i.x, y1, p1i.z);
      } else {
        positions.push(p0i.x, y0, p0i.z, p0o.x, y0, p0o.z, p1i.x, y1, p1i.z, p1o.x, y1, p1o.z);
      }
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      indices.push(
        vertBase,
        vertBase + 1,
        vertBase + 2,
        vertBase + 1,
        vertBase + 3,
        vertBase + 2
      );
      vertBase += 4;
    }
  }

  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

/**
 * Computes FIA-style 200 / 150 / 100 / 50m braking marker placements before curves on real-world
 * tracks ('track', 'circuit', 'rally'), strictly when preceded by >= 200m of straight roadway.
 */
export function computeRealTrackBrakeMarkers(
  compiled: CompiledRealWorldTrack
): BrakeMarkerPlacement[] {
  const stations = compiled.stations;
  const n = stations.length;
  if (n < 12) return [];

  const step = Math.max(1, Math.min(3, Math.floor(n / 4) || 1));
  const turnSign = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    const backIdx = compiled.closedLoop ? (i - step + n) % n : Math.max(0, i - step);
    const fwdIdx = compiled.closedLoop ? (i + step) % n : Math.min(n - 1, i + step);
    const stB = stations[backIdx];
    const stF = stations[fwdIdx];
    const crossTurn = stB.tanX * stF.tanZ - stB.tanZ * stF.tanX;
    if (stations[i].curvatureRadPerM > 0.0085 && Math.abs(crossTurn) > 0.035) {
      turnSign[i] = crossTurn > 0 ? 1 : -1;
    }
  }

  // Pick a curved origin on closed loops so straights don't get split across index 0
  let origin = 0;
  if (compiled.closedLoop) {
    for (let i = 0; i < n; i++) {
      if (turnSign[i] !== 0) {
        origin = i;
        break;
      }
    }
  }

  const out: BrakeMarkerPlacement[] = [];
  let offset = 0;
  while (offset < n) {
    const startIdx = (origin + offset) % n;
    if (turnSign[startIdx] !== 0) {
      offset++;
      continue;
    }

    // Collect contiguous straight run stations & cumulative arc length
    const straightIndices: number[] = [];
    const cumArc: number[] = [];
    let accLen = 0;
    while (offset < n) {
      const idx = (origin + offset) % n;
      if (turnSign[idx] !== 0) break;
      if (straightIndices.length > 0) {
        const prev = stations[straightIndices[straightIndices.length - 1]];
        const cur = stations[idx];
        accLen += Math.hypot(cur.x - prev.x, cur.z - prev.z);
      }
      straightIndices.push(idx);
      cumArc.push(accLen);
      offset++;
    }

    if (accLen < 200 || straightIndices.length < 2) continue;

    // Identify the upcoming curve direction immediately after this straight
    const endRaw = (origin + offset) % n;
    if (!compiled.closedLoop && offset >= n) continue;
    const nextCurveSign = turnSign[endRaw];
    if (nextCurveSign === 0) continue;

    // Place braking boards on the OUTSIDE of the upcoming turn
    // (Right turn +1 -> LEFT -1; Left turn -1 -> RIGHT +1)
    const boardSide: -1 | 1 = nextCurveSign > 0 ? -1 : 1;

    for (const distM of BRAKE_MARKER_DISTANCES_M) {
      const targetArc = accLen - distM;
      if (targetArc < -0.5) continue;

      let chosenIdx = straightIndices[0];
      let bestDiff = Infinity;
      for (let k = 0; k < straightIndices.length; k++) {
        const diff = Math.abs(cumArc[k] - Math.max(0, targetArc));
        if (diff < bestDiff) {
          bestDiff = diff;
          chosenIdx = straightIndices[k];
        }
      }

      const st = stations[chosenIdx];
      if (st.isBridge || st.isTunnel) continue;
      const runoffW = boardSide < 0 ? st.runoffLeftM : st.runoffRightM;
      const lateralOffset = st.halfW + (runoffW > 0 ? Math.min(runoffW, 2.0) : 0) + 1.9;
      const bx = st.x + st.rightX * boardSide * lateralOffset;
      const bz = st.z + st.rightZ * boardSide * lateralOffset;
      if (!isPointClearOfSplineCorridor(compiled.splineClearance, bx, bz, 0.8)) continue;

      const groundY = evaluateNaturalTerrainHeightOnly(compiled, bx, bz, st.y);
      const baseY = st.y + 0.15;

      out.push({
        x: bx,
        y: baseY,
        z: bz,
        // BoxGeometry front face (+Z local) looks directly back toward oncoming traffic
        yawRad: Math.atan2(-st.tanX, -st.tanZ),
        distanceM: distM,
        side: boardSide,
        groundY,
      });
    }
  }

  return out;
}

function createRealBrakeMarkerTexture(distanceM: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 494, 302);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(18, 18, 476, 20);
  ctx.fillRect(18, 282, 476, 20);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 186px "Chakra Petch", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(distanceM), 256, 168);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildRealTrackBrakeMarkersGroup(
  compiled: CompiledRealWorldTrack,
  maxAnisotropy: number,
  registerTex: (t: THREE.Texture) => void
): THREE.Group | null {
  const placements = computeRealTrackBrakeMarkers(compiled);
  if (placements.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'real_track_brake_markers';

  const boardGeo = new THREE.BoxGeometry(1.75, 1.1, 0.08);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.55,
    metalness: 0.65,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.2,
  });

  const faceMats = new Map<number, THREE.MeshStandardMaterial>();
  for (const distM of BRAKE_MARKER_DISTANCES_M) {
    const tex = createRealBrakeMarkerTexture(distM, maxAnisotropy);
    registerTex(tex);
    faceMats.set(
      distM,
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.45,
        metalness: 0.05,
      })
    );
  }

  for (const m of placements) {
    const holder = new THREE.Group();
    holder.position.set(m.x, m.y, m.z);
    holder.rotation.y = m.yawRad;

    const frontMat = faceMats.get(m.distanceM)!;
    const mats = [backMat, backMat, backMat, backMat, frontMat, backMat];
    const board = new THREE.Mesh(boardGeo, mats);
    board.position.set(0, 1.35, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    holder.add(board);

    const postDropM = Math.max(0.25, m.y - m.groundY + 0.35);
    const postHeight = Math.max(0.8, 0.8 + postDropM);
    const postGeo = new THREE.CylinderGeometry(0.055, 0.065, postHeight, 6);
    for (const px of [-0.55, 0.55]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, 0.8 - postHeight * 0.5, -0.02);
      holder.add(post);
    }

    group.add(holder);
  }

  return group;
}

/**
 * Builds gravel runoff aprons for the 'track' scenario strictly outside curbs using non-folding edges.
 */
function buildTrackRunoffGeometry(compiled: CompiledRealWorldTrack): THREE.BufferGeometry | null {
  if (compiled.scenario !== 'track') return null;
  const stations = compiled.stations;
  const n = stations.length;
  const segCount = compiled.closedLoop ? n : n - 1;
  if (segCount < 1) return null;

  const leftIn = computeNonFoldingEdgePoints(compiled, -1, (s) => s.halfW + 1.1);
  const rightIn = computeNonFoldingEdgePoints(compiled, 1, (s) => s.halfW + 1.1);
  const leftOut = computeNonFoldingEdgePoints(compiled, -1, (s) => s.halfW + 1.1 + s.runoffLeftM);
  const rightOut = computeNonFoldingEdgePoints(compiled, 1, (s) => s.halfW + 1.1 + s.runoffRightM);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  const ringStationDist = (a: number, b: number): number => {
    const raw = Math.abs(a - b);
    return compiled.closedLoop ? Math.min(raw, n - raw) : raw;
  };

  const isRunoffInsideOtherRoad = (
    stationIdx: number,
    midY: number,
    px: number,
    pz: number
  ): boolean => {
    for (let j = 0; j < compiled.segments.length; j++) {
      const seg = compiled.segments[j];
      if (ringStationDist(seg.index, stationIdx) <= 4) continue;
      if (px < seg.minX - 2 || px > seg.maxX + 2 || pz < seg.minZ - 2 || pz > seg.maxZ + 2) continue;
      const segMidY = (seg.ay + seg.by) * 0.5;
      if (Math.abs(segMidY - midY) > 3.6) continue;
      const t =
        seg.lenSq > 1e-8
          ? Math.max(0, Math.min(1, ((px - seg.ax) * seg.abx + (pz - seg.az) * seg.abz) / seg.lenSq))
          : 0;
      const dx = px - (seg.ax + seg.abx * t);
      const dz = pz - (seg.az + seg.abz * t);
      const halfW = seg.halfW0 + (seg.halfW1 - seg.halfW0) * t;
      if (dx * dx + dz * dz < (halfW + 0.55) * (halfW + 0.55)) {
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const nextIdx = (i + 1) % n;
    const s1 = stations[nextIdx];
    if (s0.isBridge || s1.isBridge || s0.isOverpass || s1.isOverpass) continue;

    const arc0 = s0.arcM;
    const arc1 = i + 1 < n ? s1.arcM : compiled.totalLengthM;
    const midY = (s0.y + s1.y) * 0.5;

    for (const side of [-1, 1] as const) {
      const rw0 = side < 0 ? s0.runoffLeftM : s0.runoffRightM;
      const rw1 = side < 0 ? s1.runoffLeftM : s1.runoffRightM;
      if (rw0 <= 0.2 && rw1 <= 0.2) continue;

      const p0i = side < 0 ? leftIn[i] : rightIn[i];
      const p0o = side < 0 ? leftOut[i] : rightOut[i];
      const p1i = side < 0 ? leftIn[nextIdx] : rightIn[nextIdx];
      const p1o = side < 0 ? leftOut[nextIdx] : rightOut[nextIdx];

      const mx = (p0i.x + p0o.x + p1i.x + p1o.x) * 0.25;
      const mz = (p0i.z + p0o.z + p1i.z + p1o.z) * 0.25;
      if (
        isRunoffInsideOtherRoad(i, midY, mx, mz) ||
        isRunoffInsideOtherRoad(i, midY, p0i.x, p0i.z) ||
        isRunoffInsideOtherRoad(i, midY, p1i.x, p1i.z) ||
        isRunoffInsideOtherRoad(i, midY, (p0o.x + p1o.x) * 0.5, (p0o.z + p1o.z) * 0.5)
      ) {
        continue;
      }

      const y0 = s0.y - 0.002;
      const y1 = s1.y - 0.002;
      if (side < 0) {
        positions.push(p0o.x, y0, p0o.z, p0i.x, y0, p0i.z, p1o.x, y1, p1o.z, p1i.x, y1, p1i.z);
      } else {
        positions.push(p0i.x, y0, p0i.z, p0o.x, y0, p0o.z, p1i.x, y1, p1i.z, p1o.x, y1, p1o.z);
      }
      uvs.push(0, arc0 / 12, 1, arc0 / 12, 0, arc1 / 12, 1, arc1 / 12);
      indices.push(
        vertBase,
        vertBase + 1,
        vertBase + 2,
        vertBase + 1,
        vertBase + 3,
        vertBase + 2
      );
      vertBase += 4;
    }
  }

  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds concrete walls (circuit/track) and metallic highway guardrails (rally) directly from compiled barrierSegments.
 */
function buildBarriersMeshes(
  compiled: CompiledRealWorldTrack,
  isSoftwareGl: boolean
): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const segs = compiled.barrierSegments;
  if (segs.length === 0) return out;

  const cPos: number[] = [];
  const cCol: number[] = [];
  const cIdx: number[] = [];
  let cVert = 0;

  const gPos: number[] = [];
  const gIdx: number[] = [];
  let gVert = 0;

  const guardrailPosts: Array<{ x: number; y: number; z: number }> = [];

  const pushBoxWall = (
    posArr: number[],
    idxArr: number[],
    colArr: number[] | null,
    baseVert: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    nx: number,
    nz: number,
    halfThick: number,
    yLowOffset: number,
    yHighOffset: number,
    r: number,
    g: number,
    b: number
  ): number => {
    const iax = ax + nx * halfThick;
    const iaz = az + nz * halfThick;
    const oax = ax - nx * halfThick;
    const oaz = az - nz * halfThick;
    const ibx = bx + nx * halfThick;
    const ibz = bz + nz * halfThick;
    const obx = bx - nx * halfThick;
    const obz = bz - nz * halfThick;

    const ayL = ay + yLowOffset;
    const ayH = ay + yHighOffset;
    const byL = by + yLowOffset;
    const byH = by + yHighOffset;

    // 8 vertices of extruded wall segment
    posArr.push(
      iax, ayL, iaz, // 0
      iax, ayH, iaz, // 1
      ibx, byL, ibz, // 2
      ibx, byH, ibz, // 3
      oax, ayL, oaz, // 4
      oax, ayH, oaz, // 5
      obx, byL, obz, // 6
      obx, byH, obz  // 7
    );
    if (colArr) {
      for (let k = 0; k < 8; k++) colArr.push(r, g, b);
    }

    // Inner face, outer face, top face
    idxArr.push(
      baseVert + 0, baseVert + 2, baseVert + 1,
      baseVert + 1, baseVert + 2, baseVert + 3,
      baseVert + 4, baseVert + 5, baseVert + 6,
      baseVert + 5, baseVert + 7, baseVert + 6,
      baseVert + 1, baseVert + 3, baseVert + 5,
      baseVert + 3, baseVert + 7, baseVert + 5
    );
    return baseVert + 8;
  };

  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.style === 'concrete') {
      const isTecpro = compiled.scenario === 'circuit' && i % 4 < 2;
      const r = isTecpro ? 0.86 : 0.82;
      const g = isTecpro ? 0.2 : 0.84;
      const b = isTecpro ? 0.2 : 0.86;
      cVert = pushBoxWall(
        cPos,
        cIdx,
        cCol,
        cVert,
        s.ax,
        s.ay,
        s.az,
        s.bx,
        s.by,
        s.bz,
        s.nx,
        s.nz,
        0.22,
        -0.1,
        1.02,
        r,
        g,
        b
      );
    } else {
      gVert = pushBoxWall(
        gPos,
        gIdx,
        null,
        gVert,
        s.ax,
        s.ay,
        s.az,
        s.bx,
        s.by,
        s.bz,
        s.nx,
        s.nz,
        0.09,
        0.44,
        0.82,
        0.78,
        0.82,
        0.87
      );
      if (i % 4 === 0 && guardrailPosts.length < (isSoftwareGl ? 600 : 1400)) {
        guardrailPosts.push({ x: s.ax, y: s.ay, z: s.az });
      }
    }
  }

  if (cPos.length > 0) {
    const cGeom = new THREE.BufferGeometry();
    cGeom.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    cGeom.setAttribute('color', new THREE.Float32BufferAttribute(cCol, 3));
    cGeom.setIndex(cIdx);
    cGeom.computeVertexNormals();
    const cMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.08,
    });
    const cMesh = new THREE.Mesh(cGeom, cMat);
    cMesh.castShadow = !isSoftwareGl;
    cMesh.receiveShadow = true;
    out.push(cMesh);
  }

  if (gPos.length > 0) {
    const gGeom = new THREE.BufferGeometry();
    gGeom.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gGeom.setIndex(gIdx);
    gGeom.computeVertexNormals();
    const gMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.36,
      metalness: 0.78,
    });
    const gMesh = new THREE.Mesh(gGeom, gMat);
    gMesh.castShadow = !isSoftwareGl;
    gMesh.receiveShadow = true;
    out.push(gMesh);

    if (guardrailPosts.length > 0) {
      const postGeom = new THREE.BoxGeometry(0.12, 0.9, 0.12);
      const postMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.52,
        metalness: 0.7,
      });
      const postInst = new THREE.InstancedMesh(postGeom, postMat, guardrailPosts.length);
      postInst.castShadow = !isSoftwareGl;
      postInst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < guardrailPosts.length; i++) {
        const p = guardrailPosts[i];
        dummy.position.set(p.x, p.y + 0.35, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(i, dummy.matrix);
      }
      postInst.instanceMatrix.needsUpdate = true;
      postInst.computeBoundingSphere();
      out.push(postInst);
    }
  }

  return out;
}

/**
 * Builds bridge deck slabs/undersides, bridge piers, and non-bridge retaining cut/fill embankments.
 */
function buildBridgesAndEmbankments(compiled: CompiledRealWorldTrack): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const stations = compiled.stations;
  const segCount = compiled.closedLoop ? stations.length : stations.length - 1;

  // 1. Bridge decks (concrete underside slab)
  const bPos: number[] = [];
  const bIdx: number[] = [];
  let bVert = 0;

  // 2. Side slope retaining embankments (where non-bridge road sits noticeably above natural ground)
  const ePos: number[] = [];
  const eIdx: number[] = [];
  let eVert = 0;

  for (let i = 0; i < segCount; i++) {
    const s0 = stations[i];
    const s1 = stations[(i + 1) % stations.length];

    if (s0.isBridge || s0.isOverpass || s1.isBridge || s1.isOverpass) {
      const hw0 = (s0.halfW + 0.95) * s0.miterScale;
      const hw1 = (s1.halfW + 0.95) * s1.miterScale;
      const lx0 = s0.x - s0.miterDirX * hw0;
      const lz0 = s0.z - s0.miterDirZ * hw0;
      const rx0 = s0.x + s0.miterDirX * hw0;
      const rz0 = s0.z + s0.miterDirZ * hw0;
      const lx1 = s1.x - s1.miterDirX * hw1;
      const lz1 = s1.z - s1.miterDirZ * hw1;
      const rx1 = s1.x + s1.miterDirX * hw1;
      const rz1 = s1.z + s1.miterDirZ * hw1;

      const top0 = s0.y - 0.02;
      const bot0 = s0.y - 0.72;
      const top1 = s1.y - 0.02;
      const bot1 = s1.y - 0.72;

      bPos.push(
        lx0, top0, lz0,
        rx0, top0, rz0,
        lx0, bot0, lz0,
        rx0, bot0, rz0,
        lx1, top1, lz1,
        rx1, top1, rz1,
        lx1, bot1, lz1,
        rx1, bot1, rz1
      );
      bIdx.push(
        // Bottom soffit (facing down)
        bVert + 2, bVert + 3, bVert + 6,
        bVert + 3, bVert + 7, bVert + 6,
        // Left fascia
        bVert + 0, bVert + 2, bVert + 4,
        bVert + 2, bVert + 6, bVert + 4,
        // Right fascia
        bVert + 1, bVert + 5, bVert + 3,
        bVert + 3, bVert + 5, bVert + 7
      );
      bVert += 8;
    } else if (!s0.isUnderpass && !s1.isUnderpass) {
      // Road shoulder earthen/retaining skirt from curb/runoff edge out to terrain mesh below (skipped on underpasses)
      for (const side of [-1, 1] as const) {
        const runoff0 = side < 0 ? s0.runoffLeftM : s0.runoffRightM;
        const runoff1 = side < 0 ? s1.runoffLeftM : s1.runoffRightM;
        const curbExtra0 = s0.hasCurbs ? 1.05 : 0.25;
        const curbExtra1 = s1.hasCurbs ? 1.05 : 0.25;
        const inOff0 = (s0.halfW + runoff0 + curbExtra0) * s0.miterScale;
        const outOff0 = (s0.halfW + runoff0 + curbExtra0 + 14.0) * s0.miterScale;
        const inOff1 = (s1.halfW + runoff1 + curbExtra1) * s1.miterScale;
        const outOff1 = (s1.halfW + runoff1 + curbExtra1 + 14.0) * s1.miterScale;

        const ix0 = s0.x + s0.miterDirX * side * inOff0;
        const iz0 = s0.z + s0.miterDirZ * side * inOff0;
        const ox0 = s0.x + s0.miterDirX * side * outOff0;
        const oz0 = s0.z + s0.miterDirZ * side * outOff0;

        const ix1 = s1.x + s1.miterDirX * side * inOff1;
        const iz1 = s1.z + s1.miterDirZ * side * inOff1;
        const ox1 = s1.x + s1.miterDirX * side * outOff1;
        const oz1 = s1.z + s1.miterDirZ * side * outOff1;

        const floorIn0 = getNearestGroundRoadFloorAt(compiled.splineClearance, ix0, iz0, 4.5);
        const floorOut0 = getNearestGroundRoadFloorAt(compiled.splineClearance, ox0, oz0, 4.5);
        const floorIn1 = getNearestGroundRoadFloorAt(compiled.splineClearance, ix1, iz1, 4.5);
        const floorOut1 = getNearestGroundRoadFloorAt(compiled.splineClearance, ox1, oz1, 4.5);

        const iy0 = Math.min(s0.y - 0.14, floorIn0 ? floorIn0.minRoadY - 0.14 : s0.y - 0.14);
        let oy0 = Math.min(
          s0.y - 0.16,
          evaluateNaturalTerrainHeightOnly(compiled, ox0, oz0, s0.y) - 0.16
        );
        if (floorOut0) oy0 = Math.min(oy0, floorOut0.minRoadY - 0.18);

        const iy1 = Math.min(s1.y - 0.14, floorIn1 ? floorIn1.minRoadY - 0.14 : s1.y - 0.14);
        let oy1 = Math.min(
          s1.y - 0.16,
          evaluateNaturalTerrainHeightOnly(compiled, ox1, oz1, s1.y) - 0.16
        );
        if (floorOut1) oy1 = Math.min(oy1, floorOut1.minRoadY - 0.18);

        if (side < 0) {
          ePos.push(ox0, oy0, oz0, ix0, iy0, iz0, ox1, oy1, oz1, ix1, iy1, iz1);
        } else {
          ePos.push(ix0, iy0, iz0, ox0, oy0, oz0, ix1, iy1, iz1, ox1, oy1, oz1);
        }
        eIdx.push(eVert, eVert + 1, eVert + 2, eVert + 1, eVert + 3, eVert + 2);
        eVert += 4;
      }
    }
  }

  if (bPos.length > 0) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    geom.setIndex(bIdx);
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.84,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    out.push(mesh);
  }

  if (ePos.length > 0) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(ePos, 3));
    geom.setIndex(eIdx);
    geom.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4b6e39,
      roughness: 0.94,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    out.push(mesh);
  }

  // 3. Bridge piers (InstancedMesh)
  if (compiled.bridgePiers.length > 0) {
    const pierGeom = new THREE.CylinderGeometry(0.58, 0.68, 1.0, 10);
    const pierMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.85,
      metalness: 0.05,
    });
    const inst = new THREE.InstancedMesh(pierGeom, pierMat, compiled.bridgePiers.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < compiled.bridgePiers.length; i++) {
      const p = compiled.bridgePiers[i];
      const h = Math.max(1.5, p.topY - p.bottomY);
      dummy.position.set(p.x, p.bottomY + h * 0.5, p.z);
      dummy.scale.set(1, h, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.receiveShadow = true;
    out.push(inst);
  }

  return out;
}

/**
 * Computes visual terrain vertex elevation clamped strictly <= nearestRoadY - 0.12m
 * everywhere within halfW + 4.5m (+ cell diagonal cushion) of ground-level road ribbons.
 */
export function computeVisualTerrainVertexY(
  compiled: CompiledRealWorldTrack,
  wx: number,
  wz: number,
  cellDiagM: number = 12
): { rawH: number; meshH: number } {
  const rawH = evaluateNaturalTerrainHeightOnly(compiled, wx, wz);
  let meshH = rawH - 0.14;
  const margin = Math.max(4.5, cellDiagM * 1.15);

  const corridorFloor = evaluateRoadCorridorFloorAt(compiled, wx, wz, margin);
  const splineFloor = getNearestGroundRoadFloorAt(compiled.splineClearance, wx, wz, margin);

  const minRoadY = Math.min(
    corridorFloor ? corridorFloor.minRoadY : Infinity,
    splineFloor ? splineFloor.minRoadY : Infinity
  );
  if (minRoadY < Infinity) {
    const insideRoad =
      Boolean(corridorFloor?.insideRoad) ||
      (splineFloor !== null && splineFloor.minEdgeDistM <= 1.5);
    meshH = insideRoad
      ? Math.min(meshH, minRoadY - 0.55)
      : Math.min(meshH, minRoadY - 0.16);
  }
  return { rawH, meshH };
}

/**
 * Builds the terrain grid mesh strictly below nearby ground road edges (leaving underpasses open).
 */
function buildTerrainAndWaterMeshes(
  compiled: CompiledRealWorldTrack,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): { terrainMesh: THREE.Mesh; waterMeshes: THREE.Object3D[] } {
  const pad = isSoftwareGl ? 170 : 240;
  const xMin = compiled.minX - pad;
  const xMax = compiled.maxX + pad;
  const zMin = compiled.minZ - pad;
  const zMax = compiled.maxZ + pad;

  const segsX = isSoftwareGl ? 96 : 136;
  const segsZ = isSoftwareGl ? 96 : 136;
  const cellDiagM = Math.hypot((xMax - xMin) / segsX, (zMax - zMin) / segsZ);

  const geom = new THREE.BufferGeometry();
  const cols = segsX + 1;
  const rows = segsZ + 1;
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array(segsX * segsZ * 6);

  const grassLow = new THREE.Color(PASTELLO_PALETTE.grassSageHex);
  const grassAlpine = new THREE.Color(PASTELLO_PALETTE.grassAlpineHex);
  const rockHigh = new THREE.Color(PASTELLO_PALETTE.rockWarmHex);
  const snowPeak = new THREE.Color(PASTELLO_PALETTE.snowSoftHex);
  const sandShore = new THREE.Color(PASTELLO_PALETTE.sandWarmHex);
  const tmpColor = new THREE.Color();

  let ptr = 0;
  let uvPtr = 0;
  for (let iz = 0; iz <= segsZ; iz++) {
    const vz = iz / segsZ;
    const wz = zMin + vz * (zMax - zMin);
    for (let ix = 0; ix <= segsX; ix++) {
      const vx = ix / segsX;
      const wx = xMin + vx * (xMax - xMin);
      const { rawH, meshH } = computeVisualTerrainVertexY(compiled, wx, wz, cellDiagM);
      positions[ptr] = wx;
      positions[ptr + 1] = meshH;
      positions[ptr + 2] = wz;

      const altASL = rawH + compiled.baseElevationM;
      if (compiled.hasCoastalSea && altASL < 4) {
        tmpColor.copy(sandShore);
      } else if (altASL < 950) {
        tmpColor.copy(grassLow);
      } else if (altASL < 1850) {
        const t = Math.min(1, (altASL - 950) / 900);
        tmpColor.copy(grassAlpine).lerp(rockHigh, t);
      } else {
        const t = Math.min(1, (altASL - 1850) / 700);
        tmpColor.copy(rockHigh).lerp(snowPeak, t);
      }
      const shade = 0.92 + hash2D(Math.round(wx * 0.05), Math.round(wz * 0.05)) * 0.14;
      colors[ptr] = tmpColor.r * shade;
      colors[ptr + 1] = tmpColor.g * shade;
      colors[ptr + 2] = tmpColor.b * shade;

      uvs[uvPtr] = wx * 0.045;
      uvs[uvPtr + 1] = wz * 0.045;
      ptr += 3;
      uvPtr += 2;
    }
  }

  let idxPtr = 0;
  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[idxPtr++] = a;
      indices[idxPtr++] = c;
      indices[idxPtr++] = b;
      indices[idxPtr++] = b;
      indices[idxPtr++] = c;
      indices[idxPtr++] = d;
    }
  }

  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.computeVertexNormals();

  const terrainMat = createRealTerrainMaterial(maxAnisotropy);
  const terrainMesh = new THREE.Mesh(geom, terrainMat);
  terrainMesh.receiveShadow = true;

  const waterMeshes: THREE.Object3D[] = [];
  if (compiled.hasCoastalSea || compiled.waterRegions.length > 0) {
    const seaMat = createRealSeaMaterial();
    const coastalWaterRegex = /ocean|sea|bay|harbour|dock|coast/i;

    if (compiled.hasCoastalSea) {
      const wSpanX = xMax - xMin + 900;
      const wSpanZ = zMax - zMin + 900;
      const seaGeo = new THREE.PlaneGeometry(wSpanX, wSpanZ);
      seaGeo.rotateX(-Math.PI / 2);
      const seaMesh = new THREE.Mesh(seaGeo, seaMat);
      // 0 m ASL (compiled.seaLevelLocalY), safely capped only if road descends below sea level
      const visualSeaY = Math.min(compiled.seaLevelLocalY, compiled.minY - 0.35);
      seaMesh.position.set((xMin + xMax) * 0.5, visualSeaY, (zMin + zMax) * 0.5);
      waterMeshes.push(seaMesh);
    }

    // Inland rivers, lakes & canals rendered directly over carved -8m basins
    const inlandGeoms: THREE.BufferGeometry[] = [];
    for (let i = 0; i < compiled.waterRegions.length; i++) {
      const w = compiled.waterRegions[i];
      if (w.polygon.length < 3) continue;
      if (compiled.hasCoastalSea && coastalWaterRegex.test(w.waterClass)) continue;
      const shape = new THREE.Shape();
      shape.moveTo(w.polygon[0].x, -w.polygon[0].z);
      for (let k = 1; k < w.polygon.length; k++) {
        shape.lineTo(w.polygon[k].x, -w.polygon[k].z);
      }
      shape.closePath();
      const sg = new THREE.ShapeGeometry(shape);
      sg.rotateX(-Math.PI / 2);
      const cz = (w.minZ + w.maxZ) * 0.5;
      const edgeH = evaluateNaturalTerrainHeightOnly(compiled, w.minX - 4, cz);
      sg.translate(0, edgeH - 0.55, 0);
      inlandGeoms.push(sg);
    }
    const mergedWater = mergeSimpleBufferGeometries(inlandGeoms);
    for (const g of inlandGeoms) g.dispose();
    if (mergedWater) {
      waterMeshes.push(new THREE.Mesh(mergedWater, seaMat));
    }
  }

  return { terrainMesh, waterMeshes };
}

export function classifyBuildingFacadeStyle(heightM: number): 'masonry' | 'glass_tower' {
  return heightM > 24 ? 'glass_tower' : 'masonry';
}

/**
 * Builds all real OSM buildings in a sculpted, harmonious Art of Rally style
 * with 6 distinct architectural types merged into at most 6 batched meshes.
 */
function buildBuildingsBatchMeshes(
  compiled: CompiledRealWorldTrack,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  onDisposableTexture?: (tex: THREE.Texture) => void,
  onAnimatedUpdate?: (fn: (elapsedSec: number) => void) => void
): THREE.Object3D[] {
  return buildArtOfRallyBuildingMeshes({
    buildings: compiled.buildings,
    maxAnisotropy,
    isSoftwareGl,
    mergeGeometries: mergeSimpleBufferGeometries,
    onDisposableTexture,
    onAnimatedUpdate,
  });
}

function findNearestTrackStation(
  compiled: CompiledRealWorldTrack,
  x: number,
  z: number
): { stationIdx: number; dist: number } {
  const stations = compiled.stations;
  let bestIdx = -1;
  let bestDistSq = Infinity;
  for (let i = 0; i < stations.length; i++) {
    const s = stations[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return { stationIdx: bestIdx, dist: Math.sqrt(bestDistSq) };
}

/**
 * Builds Art of Rally aged brick & travertine historic city walls (e.g. Mura di Siena)
 * and sculpted ancient arched city gates (e.g. Porta Pispini) strictly clearing the road.
 * Wall segments automatically split open wherever they cross the road and spawn an arched
 * gate opening even if OSM omitted a city_gate node.
 */
function buildCityWallsAndGatesMeshes(
  compiled: CompiledRealWorldTrack,
  isSoftwareGl: boolean
): THREE.Object3D[] {
  if (compiled.scenario === 'track') return [];
  const rawWalls = compiled.source.cityWalls ?? [];
  const rawGates = compiled.source.cityGates ?? [];
  if (rawWalls.length === 0 && rawGates.length === 0) return [];

  const out: THREE.Object3D[] = [];
  const brickColor = new THREE.Color(0xb86d4e);
  const brickDarkColor = new THREE.Color(0x9e593e);
  const stoneTrimColor = new THREE.Color(0xded4c3);

  const brickMat = new THREE.MeshStandardMaterial({
    color: brickColor,
    roughness: 0.9,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: stoneTrimColor,
    roughness: 0.85,
    metalness: 0.04,
  });
  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: brickDarkColor,
    roughness: 0.92,
    metalness: 0.02,
  });

  const wallGeoms: THREE.BufferGeometry[] = [];
  const trimGeoms: THREE.BufferGeometry[] = [];
  const recessGeoms: THREE.BufferGeometry[] = [];

  const gatesToBuild: Array<{
    x: number;
    y: number;
    z: number;
    yawRad: number; // local +X spans across the road, local +Z aligns with road travel direction
    spanM: number;
    heightM: number;
  }> = [];

  const isNearExistingGate = (x: number, z: number, radiusM: number): boolean => {
    const rSq = radiusM * radiusM;
    for (let i = 0; i < gatesToBuild.length; i++) {
      const g = gatesToBuild[i];
      const dx = g.x - x;
      const dz = g.z - z;
      if (dx * dx + dz * dz <= rSq) return true;
    }
    return false;
  };

  // 1. Resolve explicit OSM city_gate portals first
  for (let i = 0; i < rawGates.length; i++) {
    const g = rawGates[i];
    const nearest = findNearestTrackStation(compiled, g.x, g.z);
    if (nearest.stationIdx >= 0 && nearest.dist <= 26) {
      const s = compiled.stations[nearest.stationIdx];
      const roadYaw = Math.atan2(s.tanX, s.tanZ);
      gatesToBuild.push({
        x: s.x,
        y: s.y,
        z: s.z,
        yawRad: roadYaw,
        spanM: Math.max(g.widthM, s.halfW * 2 + 2.4),
        heightM: Math.max(10.5, g.heightM),
      });
    } else if (nearest.stationIdx >= 0 && nearest.dist <= 165) {
      const gy = evaluateNaturalTerrainHeightOnly(compiled, g.x, g.z);
      gatesToBuild.push({
        x: g.x,
        y: gy,
        z: g.z,
        yawRad: g.yawRad ?? 0,
        spanM: Math.max(6.5, g.widthM),
        heightM: Math.max(10.0, g.heightM),
      });
    }
  }

  // 2. Build city walls split cleanly around the road + auto-spawn arched gates at road crossings
  const pushOrientedBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    cx: number,
    cy: number,
    cz: number,
    yawY: number
  ) => {
    const g = new THREE.BoxGeometry(Math.max(0.1, w), Math.max(0.1, h), Math.max(0.1, d));
    g.rotateY(yawY);
    g.translate(cx, cy, cz);
    target.push(g.index ? g.toNonIndexed() : g);
    if (g.index) g.dispose();
  };

  for (let wi = 0; wi < rawWalls.length; wi++) {
    const wall = rawWalls[wi];
    const pts = wall.pointsXZ;
    const h = Math.max(6.5, wall.heightM);
    const t = Math.max(1.8, wall.thicknessM);

    for (let si = 0; si < pts.length - 1; si++) {
      const a = pts[si];
      const b = pts[si + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.8) continue;

      const steps = Math.max(1, Math.ceil(segLen / 3.5));
      const subLen = segLen / steps;
      const wallYawY = Math.atan2(-dz, dx);

      for (let k = 0; k < steps; k++) {
        const fMid = (k + 0.5) / steps;
        const mx = a.x + dx * fMid;
        const mz = a.z + dz * fMid;

        // Check clearance against compiled road spline so walls NEVER block the asphalt
        const nearest = findNearestTrackStation(compiled, mx, mz);
        if (nearest.stationIdx >= 0) {
          const s = compiled.stations[nearest.stationIdx];
          if (nearest.dist < s.halfW + 2.4) {
            if (!isNearExistingGate(s.x, s.z, 18)) {
              gatesToBuild.push({
                x: s.x,
                y: s.y,
                z: s.z,
                yawRad: Math.atan2(s.tanX, s.tanZ),
                spanM: s.halfW * 2 + 2.4,
                heightM: Math.max(11.0, h + 1.8),
              });
            }
            continue;
          }
        }

        // Also skip right inside an already placed gate tower opening
        if (isNearExistingGate(mx, mz, 5.2)) continue;

        const gy = evaluateNaturalTerrainHeightOnly(compiled, mx, mz);
        const underground = 12;
        const totalH = h + underground;
        pushOrientedBox(
          wallGeoms,
          subLen + 0.35,
          totalH,
          t,
          mx,
          gy + h * 0.5 - underground * 0.5,
          mz,
          wallYawY
        );
        // Pale travertine stone coping stringcourse
        pushOrientedBox(trimGeoms, subLen + 0.4, 0.42, t + 0.42, mx, gy + h + 0.14, mz, wallYawY);

        // Subtle medieval merlon crenellation
        if (k % 2 === 0) {
          pushOrientedBox(wallGeoms, Math.min(1.8, subLen * 0.55), 0.95, t * 0.42, mx, gy + h + 0.72, mz, wallYawY);
        }
      }
    }
  }

  // 3. Sculpt each ancient arched city gate portal (Porta Pispini style!)
  for (let gi = 0; gi < gatesToBuild.length; gi++) {
    const gate = gatesToBuild[gi];
    const halfSpan = gate.spanM * 0.5;
    const archR = Math.min(halfSpan, Math.max(3.6, gate.spanM * 0.5));
    const pierW = 3.2;
    const portalDepth = 4.6;
    const springY = Math.max(2.6, 5.8 - archR * 0.42);
    const totalH = Math.max(springY + archR + 2.6, gate.heightM);
    const outerHalfW = halfSpan + pierW;
    const underground = 12;

    // Extruded solid arch portal profile in local XY (centered at X=0, bottom at Y=0, arch opening wide & tall!)
    const shape = new THREE.Shape();
    shape.moveTo(-outerHalfW, -underground);
    shape.lineTo(-halfSpan, -underground);
    shape.lineTo(-halfSpan, springY);
    shape.absarc(0, springY, archR, Math.PI, 0, true);
    shape.lineTo(halfSpan, -underground);
    shape.lineTo(outerHalfW, -underground);
    shape.lineTo(outerHalfW, totalH);
    shape.lineTo(-outerHalfW, totalH);
    shape.closePath();

    const portalGeo = new THREE.ExtrudeGeometry(shape, {
      depth: portalDepth,
      bevelEnabled: false,
      curveSegments: 14,
    });
    portalGeo.translate(0, 0, -portalDepth * 0.5);
    portalGeo.rotateY(gate.yawRad);
    portalGeo.translate(gate.x, gate.y, gate.z);
    wallGeoms.push(portalGeo.index ? portalGeo.toNonIndexed() : portalGeo);
    if (portalGeo.index) portalGeo.dispose();

    // Travertine stone voussoir ring framing the semicircular arch on both front & back faces
    const archTrimOuterR = archR + 0.65;
    const archTrimShape = new THREE.Shape();
    archTrimShape.absarc(0, springY, archTrimOuterR, Math.PI, 0, true);
    archTrimShape.lineTo(archR - 0.05, springY);
    archTrimShape.absarc(0, springY, Math.max(1.0, archR - 0.05), 0, Math.PI, false);
    archTrimShape.closePath();

    const archTrimGeo = new THREE.ExtrudeGeometry(archTrimShape, {
      depth: portalDepth + 0.36,
      bevelEnabled: false,
      curveSegments: 14,
    });
    archTrimGeo.translate(0, 0, -(portalDepth + 0.36) * 0.5);
    archTrimGeo.rotateY(gate.yawRad);
    archTrimGeo.translate(gate.x, gate.y, gate.z);
    trimGeoms.push(archTrimGeo.index ? archTrimGeo.toNonIndexed() : archTrimGeo);
    if (archTrimGeo.index) archTrimGeo.dispose();

    // Projecting top travertine cornice slab
    const cosY = Math.cos(gate.yawRad);
    const sinY = Math.sin(gate.yawRad);
    const addLocal = (
      target: THREE.BufferGeometry[],
      w: number,
      h: number,
      d: number,
      lx: number,
      ly: number,
      lz: number
    ) => {
      const wx = gate.x + lx * cosY + lz * sinY;
      const wz = gate.z - lx * sinY + lz * cosY;
      pushOrientedBox(target, w, h, d, wx, gate.y + ly, wz, gate.yawRad);
    };

    addLocal(trimGeoms, outerHalfW * 2 + 0.85, 0.55, portalDepth + 0.78, 0, totalH + 0.22, 0);

    // Subtle dark recessed coat-of-arms plaque centered above the archway on both faces
    for (const faceSign of [-1, 1]) {
      addLocal(recessGeoms, 1.5, 1.8, 0.22, 0, Math.min(totalH - 1.4, springY + archR + 1.25), faceSign * (portalDepth * 0.5 + 0.06));
    }

    // Medieval battlement merlons along the gate parapet (both front and back edges)
    const merlonCount = Math.max(5, Math.min(9, Math.round((outerHalfW * 2) / 2.6)));
    for (let mi = 0; mi < merlonCount; mi++) {
      const mx = -outerHalfW + 1.0 + (merlonCount === 1 ? 0 : (mi / (merlonCount - 1)) * (outerHalfW * 2 - 2.0));
      addLocal(wallGeoms, 1.35, 1.15, 0.62, mx, totalH + 1.02, portalDepth * 0.5 - 0.31);
      addLocal(wallGeoms, 1.35, 1.15, 0.62, mx, totalH + 1.02, -portalDepth * 0.5 + 0.31);
    }
  }

  const pushMerged = (geoms: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (geoms.length === 0) return;
    const merged = mergeSimpleBufferGeometries(geoms);
    for (let i = 0; i < geoms.length; i++) geoms[i].dispose();
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    out.push(mesh);
  };

  pushMerged(wallGeoms, brickMat);
  pushMerged(trimGeoms, trimMat);
  pushMerged(recessGeoms, darkRecessMat);
  return out;
}

/**
 * Scenario-specific trackside props:
 * - 'circuit': urban streetlamps near buildings (<35m) with dynamic night glow pools
 * - 'track': racing grandstands outside runoff
 */
function buildScenarioProps(
  compiled: CompiledRealWorldTrack,
  isSoftwareGl: boolean,
  onStreetLampRefs?: (refs: StreetLampRigRefs) => void,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const stations = compiled.stations;

  if (compiled.scenario === 'circuit') {
    const lampSpots: Array<{ x: number; y: number; z: number; yaw: number; poolX: number; poolZ: number }> = [];
    const maxLamps = isSoftwareGl ? 140 : 320;
    for (let i = 0; i < stations.length && lampSpots.length < maxLamps; i += 12) {
      const s = stations[i];
      if (!s.isUrbanZone) continue;
      const side = (i / 12) % 2 === 0 ? 1 : -1;
      const off = (s.halfW + 2.05) * s.miterScale;
      const lx = s.x + s.miterDirX * side * off;
      const lz = s.z + s.miterDirZ * side * off;
      if (!isPointClearOfSplineCorridor(compiled.splineClearance, lx, lz, 1.4, true)) {
        continue;
      }
      const yaw = Math.atan2(-s.miterDirX * side, -s.miterDirZ * side);
      const poolX = lx - s.miterDirX * side * 2.1;
      const poolZ = lz - s.miterDirZ * side * 2.1;
      lampSpots.push({ x: lx, y: s.y, z: lz, yaw, poolX, poolZ });
    }

    if (lampSpots.length > 0) {
      out.push(
        ...buildStreetLampsFromSpots(
          lampSpots,
          isSoftwareGl,
          onStreetLampRefs,
          onDisposableTexture
        )
      );
    }
  } else if (compiled.scenario === 'track') {
    const stands: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    const step = Math.max(18, Math.floor(stations.length / (isSoftwareGl ? 10 : 18)));
    for (let i = 6; i < stations.length - 6 && stands.length < 18; i += step) {
      const s = stations[i];
      if (s.isBridge || s.isOverpass) continue;
      const side = stands.length % 2 === 0 ? 1 : -1;
      const runoff = side < 0 ? s.runoffLeftM : s.runoffRightM;
      const distOut = s.halfW + runoff + 8.5;
      const sx = s.x + s.miterDirX * side * distOut;
      const sz = s.z + s.miterDirZ * side * distOut;
      const yaw = Math.atan2(s.tanX, s.tanZ);
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const checkOffsets: ReadonlyArray<[number, number]> = [
        [0, 0],
        [-4.5, -10.5],
        [4.5, -10.5],
        [-4.5, 10.5],
        [4.5, 10.5],
      ];
      let standClear = true;
      for (let c = 0; c < checkOffsets.length; c++) {
        const [lx, lz] = checkOffsets[c];
        const wx = sx + lx * cosY + lz * sinY;
        const wz = sz - lx * sinY + lz * cosY;
        if (!isPointClearOfSplineCorridor(compiled.splineClearance, wx, wz, 4.5, true)) {
          standClear = false;
          break;
        }
      }
      if (!standClear) continue;
      const gy = evaluateNaturalTerrainHeightOnly(compiled, sx, sz, s.y);
      stands.push({ x: sx, y: gy, z: sz, yaw });
    }

    if (stands.length > 0) {
      const baseGeo = new THREE.BoxGeometry(8.5, 4.6, 22);
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.8,
        metalness: 0.15,
      });
      const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, stands.length);

      const roofGeo = new THREE.BoxGeometry(9.6, 0.35, 22.8);
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.48,
        metalness: 0.3,
      });
      const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, stands.length);

      const dummy = new THREE.Object3D();
      for (let i = 0; i < stands.length; i++) {
        const st = stands[i];
        dummy.position.set(st.x, st.y + 2.2, st.z);
        dummy.rotation.set(0, st.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        baseInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(st.x, st.y + 5.8, st.z);
        dummy.updateMatrix();
        roofInst.setMatrixAt(i, dummy.matrix);
      }
      baseInst.instanceMatrix.needsUpdate = true;
      roofInst.instanceMatrix.needsUpdate = true;
      baseInst.computeBoundingSphere();
      roofInst.computeBoundingSphere();
      out.push(baseInst, roofInst);
    }

    // Pit-box buildings along start straight (outside runoff & spline clearance)
    const pitSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    const maxPitStations = Math.min(stations.length, 32);
    for (let i = 3; i < maxPitStations && pitSpots.length < 5; i += 7) {
      const s = stations[i];
      if (s.isBridge || s.isOverpass) continue;
      const side = 1;
      const runoff = s.runoffRightM;
      const distOut = s.halfW + runoff + 9.6;
      const px = s.x + s.miterDirX * side * distOut;
      const pz = s.z + s.miterDirZ * side * distOut;
      if (!isPointClearOfSplineCorridor(compiled.splineClearance, px, pz, 7.6, true)) continue;
      const py = evaluateNaturalTerrainHeightOnly(compiled, px, pz, s.y);
      pitSpots.push({ x: px, y: py, z: pz, yaw: Math.atan2(s.tanX, s.tanZ) });
    }
    if (pitSpots.length > 0) {
      const boxGeo = new THREE.BoxGeometry(6.8, 4.2, 11.5);
      const boxMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.65,
        metalness: 0.14,
      });
      const bayGeo = new THREE.BoxGeometry(0.4, 2.8, 9.2);
      const bayMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.45,
        metalness: 0.3,
      });
      const roofTrimGeo = new THREE.BoxGeometry(7.6, 0.45, 11.8);
      const roofTrimMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.55,
        metalness: 0.2,
      });

      const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, pitSpots.length);
      const bayInst = new THREE.InstancedMesh(bayGeo, bayMat, pitSpots.length);
      const trimInst = new THREE.InstancedMesh(roofTrimGeo, roofTrimMat, pitSpots.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < pitSpots.length; i++) {
        const p = pitSpots[i];
        dummy.position.set(p.x, p.y + 2.0, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        boxInst.setMatrixAt(i, dummy.matrix);

        const sinY = Math.sin(p.yaw);
        const cosY = Math.cos(p.yaw);
        dummy.position.set(p.x - cosY * 3.35, p.y + 1.4, p.z + sinY * 3.35);
        dummy.updateMatrix();
        bayInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, p.y + 4.25, p.z);
        dummy.updateMatrix();
        trimInst.setMatrixAt(i, dummy.matrix);
      }
      boxInst.instanceMatrix.needsUpdate = true;
      bayInst.instanceMatrix.needsUpdate = true;
      trimInst.instanceMatrix.needsUpdate = true;
      boxInst.computeBoundingSphere();
      bayInst.computeBoundingSphere();
      trimInst.computeBoundingSphere();
      out.push(boxInst, bayInst, trimInst);
    }
  }

  return out;
}

/**
 * Classifies vegetation archetype from real elevation ASL & climate:

/**
 * Generates roadside tree placements strictly >= getRoadWidthAt(t) * 0.5 + 4.5m away
 * from the entire compiled 3m spline (never inside road, curbs, barriers, water, or buildings).
 */
export function generateAltitudeTreePlacements(
  compiled: CompiledRealWorldTrack,
  isSoftwareGl: boolean,
  isWinterWeather = false
): AltitudeTreePlacement[] {
  const placements: AltitudeTreePlacement[] = [];
  const stations = compiled.stations;
  if (stations.length === 0) return placements;

  const targetCount = isSoftwareGl ? 240 : 620;
  const stationStep = Math.max(1, Math.floor((stations.length * 2) / targetCount));
  for (let i = 0; i < stations.length; i += stationStep) {
    const s = stations[i];
    const roadW = getRoadWidthAt(compiled, s.t);
    const baseHalfW = roadW * 0.5;
    for (const side of [-1, 1] as const) {
      const seed = hash2D(s.x + side * 37, s.z - side * 53);
      if (seed < 0.25) continue;

      const runoff = side < 0 ? s.runoffLeftM : s.runoffRightM;
      const distOut = baseHalfW + runoff + 8.5 + seed * 36;
      const tx = s.x + s.miterDirX * side * distOut;
      const tz = s.z + s.miterDirZ * side * distOut;

      // Reject ANY tree within getRoadWidthAt(t)*0.5 + 4.5m of ANY point along the entire 3m spline
      if (!isPointClearOfSplineCorridor(compiled.splineClearance, tx, tz, 4.5, true)) {
        continue;
      }

      // Skip inside water polygons or below coastal sea level
      const ty = evaluateNaturalTerrainHeightOnly(compiled, tx, tz);
      if (compiled.hasCoastalSea && ty <= compiled.seaLevelLocalY + 0.6) continue;
      let inWater = false;
      for (let wi = 0; wi < compiled.waterRegions.length; wi++) {
        const w = compiled.waterRegions[wi];
        if (
          tx >= w.minX - 2 &&
          tx <= w.maxX + 2 &&
          tz >= w.minZ - 2 &&
          tz <= w.maxZ + 2 &&
          pointInPolygonXZ(tx, tz, w.polygon)
        ) {
          inWater = true;
          break;
        }
      }
      if (inWater) continue;

      let insideBuilding = false;
      for (let bi = 0; bi < compiled.buildings.length; bi++) {
        const b = compiled.buildings[bi];
        if (tx >= b.minX - 2 && tx <= b.maxX + 2 && tz >= b.minZ - 2 && tz <= b.maxZ + 2) {
          insideBuilding = true;
          break;
        }
      }
      if (insideBuilding) continue;

      const altASL = ty + compiled.baseElevationM;
      const archetype = selectAltitudeTreeArchetype(altASL, hash2D(tx, tz), isWinterWeather);
      placements.push({
        archetype,
        x: tx,
        y: ty,
        z: tz,
        scale: 0.78 + seed * 0.62,
        yaw: seed * Math.PI * 2,
        shade: 0.85 + seed * 0.25,
      });
    }
  }
  return placements;
}

function buildAltitudeVegetation(
  compiled: CompiledRealWorldTrack,
  isSoftwareGl: boolean,
  isWinterWeather: boolean
): THREE.Object3D[] {
  const placements = generateAltitudeTreePlacements(compiled, isSoftwareGl, isWinterWeather);
  if (placements.length === 0) return [];

  const conifers = placements.filter((item) => item.archetype === 'conifer');
  const rockSpots: AlpineRockSpot[] = [];
  if (conifers.length > 0) {
    const maxRocks = isSoftwareGl ? 60 : 140;
    for (let i = 0; i < conifers.length && rockSpots.length < maxRocks; i += 2) {
      const t = conifers[i];
      const rx = t.x + Math.cos(t.yaw * 1.7) * 5.2;
      const rz = t.z + Math.sin(t.yaw * 1.7) * 5.2;
      if (!isPointClearOfSplineCorridor(compiled.splineClearance, rx, rz, 4.5, true)) continue;
      const ry = evaluateNaturalTerrainHeightOnly(compiled, rx, rz);
      rockSpots.push({
        x: rx,
        y: ry,
        z: rz,
        sx: 1.1 + t.scale * 1.2,
        sy: 0.7 + t.scale * 0.75,
        sz: 1.0 + t.scale * 1.0,
        yaw: t.yaw * 1.3,
        shade: t.shade,
      });
    }
  }

  return buildAltitudeVegetationFromPlacements(placements, isWinterWeather, rockSpots);
}

/**
 * Builds Start/Finish checkered line + overhead portal perpendicular to curve.getTangentAt(0)
 * with gantry pillars planted strictly outside the asphalt and curbs.
 */
function buildStartPortalGroup(
  compiled: CompiledRealWorldTrack,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Group {
  const portal = new THREE.Group();
  const s0 = compiled.stations[0];
  const halfW = s0 ? s0.halfW : 5;
  const yawRad = compiled.spawnPose.yawRad;

  portal.position.set(
    compiled.spawnPose.x,
    compiled.spawnPose.y,
    compiled.spawnPose.z
  );
  portal.rotation.y = yawRad;

  // Checkered start line strictly perpendicular to tangent(0)
  const checkTex = getCachedStartCheckeredTexture();
  const lineMat = new THREE.MeshStandardMaterial({
    map: checkTex,
    transparent: true,
    roughness: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lineGeo = new THREE.PlaneGeometry(halfW * 2, 3.2);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.set(0, ROAD_DECK_Y_OFFSET + 0.004, 0);
  lineMesh.renderOrder = 1;
  portal.add(lineMesh);

  // Outer gantry pillars planted well clear of asphalt, curbs, and continuous barriers
  const pillarOffset = halfW + (compiled.scenario === 'track' ? 3.2 : 2.15);
  const pillarGeo = new THREE.BoxGeometry(0.45, 8.2, 0.45);
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.72,
  });

  const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
  leftPillar.position.set(-pillarOffset, 2.0, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
  rightPillar.position.set(pillarOffset, 2.0, 0);
  portal.add(leftPillar, rightPillar);

  // Overhead horizontal banner beam
  const bannerTex = createPortalBannerTexture(compiled.source.config.name);
  onDisposableTexture?.(bannerTex);
  const bannerGeo = new THREE.BoxGeometry(pillarOffset * 2 + 0.5, 1.35, 0.55);
  const bannerSideMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.5,
    metalness: 0.4,
  });
  const bannerFaceMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 0.45,
    metalness: 0.12,
  });
  const bannerMesh = new THREE.Mesh(bannerGeo, [
    bannerSideMat,
    bannerSideMat,
    bannerSideMat,
    bannerSideMat,
    bannerFaceMat,
    bannerFaceMat,
  ]);
  bannerMesh.position.set(0, 5.85, 0);
  portal.add(bannerMesh);

  return portal;
}

function createRallyBarricadeChevronTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 128);

  // Diagonal red/white Rally warning stripes
  ctx.fillStyle = '#dc2626';
  const stripeW = 48;
  for (let x = -128; x < 640; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - 64, 128);
    ctx.lineTo(x - 64, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp black outer framing trim
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createRallyNoEntrySignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Clean white symmetric square-panel background with crisp dark frame (zero directional arrows)
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 184);

  // Neutral symmetric red no-entry ("DIVIETO") circle with centered white horizontal bar
  const cx = 128;
  const cy = 96;
  ctx.beginPath();
  ctx.arc(cx, cy, 66, 0, Math.PI * 2);
  ctx.fillStyle = '#dc2626';
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 44, cy - 13, 88, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds diverging real side-street ribbons for BOTH 'rally' and 'circuit' modes (so street circuits
 * show continuing city cross-streets past the concrete walls), plus Rally-only red/white barricades
 * with caution tape and a neutral symmetric no-entry sign (zero directional arrows).
 */
function buildRallySideStreetsAndBarricades(
  compiled: CompiledRealWorldTrack,
  maxAnisotropy: number,
  style: GraphicStyle,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Object3D[] {
  if ((compiled.scenario !== 'rally' && compiled.scenario !== 'circuit') || compiled.sideStreets.length === 0) {
    return [];
  }

  const root = new THREE.Group();
  root.name =
    compiled.scenario === 'circuit'
      ? 'circuit_side_streets'
      : 'rally_side_streets_and_barricades';

  const buildSurfaceRibbon = (surface: 'dry_asphalt' | 'dirt_mud' | 'gravel') => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (const s of compiled.sideStreets) {
      if (s.surface !== surface || s.points.length < 2) continue;
      // Prepend junctionAnchor right at the main road centerline (slightly below main road deck)
      // so the side-street asphalt runs seamlessly straight under the edge up to the barricade with ZERO grass strip!
      const drawPts = s.junctionAnchor ? [s.junctionAnchor, ...s.points] : s.points;
      let arc = 0;
      const baseV = positions.length / 3;
      let prevRx = 1;
      let prevRz = 0;

      for (let i = 0; i < drawPts.length; i++) {
        const p = drawPts[i];
        const pPrev = drawPts[Math.max(0, i - 1)];
        const pNext = drawPts[Math.min(drawPts.length - 1, i + 1)];
        if (i > 0) arc += Math.hypot(p.x - pPrev.x, p.z - pPrev.z);

        const dx = pNext.x - pPrev.x;
        const dz = pNext.z - pPrev.z;
        const len = Math.hypot(dx, dz) || 1;
        let rx = -dz / len;
        let rz = dx / len;
        if (i > 0 && rx * prevRx + rz * prevRz < 0) {
          rx = -rx;
          rz = -rz;
        }
        prevRx = rx;
        prevRz = rz;

        const hw = s.halfW;
        positions.push(p.x - rx * hw, p.y, p.z - rz * hw);
        positions.push(p.x + rx * hw, p.y, p.z + rz * hw);
        normals.push(0, 1, 0, 0, 1, 0);
        const vCoord = arc / 14.0;
        const uRepeat = Math.max(0.5, s.widthM / 14.0);
        uvs.push(0, vCoord, uRepeat, vCoord);
      }

      for (let i = 0; i < drawPts.length - 1; i++) {
        const v0 = baseV + i * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        indices.push(v0, v1, v2, v1, v3, v2);
      }
    }

    if (indices.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const tex = getCachedSurfaceTextureSet(surface, maxAnisotropy, style, 1, 1);
    const mat =
      surface === 'dry_asphalt'
        ? new THREE.MeshStandardMaterial({
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: style === 'hot_wheels' ? 0.032 : style === 'motorsport_pro' ? 0.025 : 0.04,
            color:
              style === 'hot_wheels'
                ? HOT_WHEELS_PALETTE.asphaltDryHex
                : style === 'motorsport_pro'
                ? PASTELLO_PALETTE.asphaltDryHex
                : 0x454c57,
            roughness: style === 'hot_wheels' ? 0.62 : style === 'motorsport_pro' ? 0.90 : 0.84,
            metalness: style === 'hot_wheels' ? 0.06 : style === 'motorsport_pro' ? 0.03 : 0.04,
            polygonOffset: true,
            polygonOffsetFactor: -0.5,
            polygonOffsetUnits: -0.5,
          })
        : surface === 'gravel'
        ? new THREE.MeshStandardMaterial({
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: 0.088,
            color: style === 'hot_wheels' ? 0xb5a78c : 0xc4b79c,
            roughness: 0.96,
            metalness: 0.0,
            polygonOffset: true,
            polygonOffsetFactor: -0.5,
            polygonOffsetUnits: -0.5,
          })
        : new THREE.MeshStandardMaterial({
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: 0.082,
            color: style === 'hot_wheels' ? 0x4b331f : 0x563b25,
            roughness: style === 'hot_wheels' ? 0.94 : 0.96,
            metalness: 0.0,
            polygonOffset: true,
            polygonOffsetFactor: -0.5,
            polygonOffsetUnits: -0.5,
          });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  };

  const asphaltMesh = buildSurfaceRibbon('dry_asphalt');
  if (asphaltMesh) root.add(asphaltMesh);
  const dirtMesh = buildSurfaceRibbon('dirt_mud');
  if (dirtMesh) root.add(dirtMesh);
  const gravelMesh = buildSurfaceRibbon('gravel');
  if (gravelMesh) root.add(gravelMesh);

  // In 'circuit' mode, keep concrete perimeter barriers clean and show continuing side-street asphalt only
  if (compiled.scenario !== 'rally') {
    return [root];
  }

  // Shared materials & textures for Rally chevron barricades & caution tape
  const chevronTex = createRallyBarricadeChevronTexture();
  onDisposableTexture?.(chevronTex);
  const boardMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    roughness: 0.45,
    metalness: 0.1,
  });

  const noEntryTex = createRallyNoEntrySignTexture();
  onDisposableTexture?.(noEntryTex);
  const noEntryMat = new THREE.MeshStandardMaterial({
    map: noEntryTex,
    roughness: 0.42,
    metalness: 0.12,
  });

  const legMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.48,
    metalness: 0.72,
  });

  const stakeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.65,
    metalness: 0.08,
  });

  const tapeMat = new THREE.MeshStandardMaterial({
    map: chevronTex,
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  for (const s of compiled.sideStreets) {
    const bar = s.barricade;
    const g = new THREE.Group();
    g.position.set(bar.cx, bar.cy, bar.cz);
    // Align local +Z facing inward normal (toward the driver on the main stage road), local +X along barrier face
    const yaw = Math.atan2(bar.nx, bar.nz);
    g.rotation.y = yaw;

    const w = bar.widthM;

    // Main low red-and-white Rally barricade plank (clearly visible at driver eye height)
    const plankGeo = new THREE.BoxGeometry(w, 0.42, 0.14);
    const plankTop = new THREE.Mesh(plankGeo, boardMat);
    plankTop.position.set(0, 0.86, 0);
    plankTop.castShadow = true;
    plankTop.receiveShadow = true;
    g.add(plankTop);

    // Lower secondary rail for solidity & visibility
    const railGeo = new THREE.BoxGeometry(w * 0.96, 0.18, 0.1);
    const railLow = new THREE.Mesh(railGeo, boardMat);
    railLow.position.set(0, 0.36, 0);
    railLow.castShadow = true;
    g.add(railLow);

    // Steel A-frame legs planted slightly below ground so hills never leave them floating
    const legGeo = new THREE.BoxGeometry(0.11, 1.32, 0.11);
    const legCount = Math.max(2, Math.min(4, Math.round(w / 2.6)));
    for (let li = 0; li < legCount; li++) {
      const lx = legCount === 1 ? 0 : -w * 0.44 + (li / (legCount - 1)) * (w * 0.88);
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 0.5, 0);
      g.add(leg);
    }

    // Flanking taller rally stakes + sagging red/white caution tape (fettuccia) across the mouth
    const stakeGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.55, 6);
    const leftStake = new THREE.Mesh(stakeGeo, stakeMat);
    leftStake.position.set(-w * 0.52, 0.62, 0.02);
    const rightStake = new THREE.Mesh(stakeGeo, stakeMat);
    rightStake.position.set(w * 0.52, 0.62, 0.02);
    g.add(leftStake, rightStake);

    const tapeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.52, 1.28, 0.06),
      new THREE.Vector3(0, 1.15, 0.12),
      new THREE.Vector3(w * 0.52, 1.28, 0.06),
    ]);
    const tapeGeo = new THREE.TubeGeometry(tapeCurve, 10, 0.045, 4, false);
    tapeGeo.scale(1, 1.0, 0.25);
    const tapeMesh = new THREE.Mesh(tapeGeo, tapeMat);
    g.add(tapeMesh);

    // Symmetric neutral non-directional "DIVIETO" sign mounted centered on top of the barrier
    // (never shows misleading left/right arrows regardless of curve direction)
    const signGeo = new THREE.BoxGeometry(0.92, 0.69, 0.08);
    const sign = new THREE.Mesh(signGeo, noEntryMat);
    sign.position.set(0, 1.44, 0.08);
    g.add(sign);

    root.add(g);
  }

  return [root];
}

function createManholeCoverTexture(shape: 'round' | 'square'): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4e5662';
  ctx.fillRect(0, 0, size, size);

  if (shape === 'round') {
    const cx = size / 2;
    const cy = size / 2;
    // Outer cast-iron rim
    ctx.beginPath();
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.fillStyle = '#3b424d';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#6f7988';
    ctx.stroke();

    // Inner ribbed disc
    ctx.beginPath();
    ctx.arc(cx, cy, 50, 0, Math.PI * 2);
    ctx.fillStyle = '#5a6370';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#313740';
    ctx.stroke();

    // Waffle cast-iron grip ribs
    ctx.strokeStyle = '#3e4551';
    ctx.lineWidth = 2;
    for (let i = -38; i <= 38; i += 10) {
      ctx.beginPath();
      ctx.moveTo(cx + i, cy - 42);
      ctx.lineTo(cx + i, cy + 42);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy + i);
      ctx.lineTo(cx + 42, cy + i);
      ctx.stroke();
    }
    // Center medallion ring
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#4b525e';
    ctx.fill();
    ctx.strokeStyle = '#808b9c';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Pick holes
    ctx.fillStyle = '#1f242c';
    ctx.fillRect(cx - 32, cy - 4, 8, 8);
    ctx.fillRect(cx + 24, cy - 4, 8, 8);
  } else {
    // Square metallic street grate
    ctx.fillStyle = '#434b56';
    ctx.fillRect(4, 4, size - 8, size - 8);
    ctx.strokeStyle = '#737e8f';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    ctx.fillStyle = '#202630';
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillRect(20 + col * 48, 18 + row * 19, 38, 10);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RoadImperfectionController {
  group: THREE.Group;
  applySettings: (settings: RoadImperfectionSettings) => void;
  applyWetness: (wetness: number, style: GraphicStyle) => void;
}

function buildAsphaltPatchBucketGeometry(
  compiled: CompiledRealWorldTrack,
  patches: ReadonlyArray<CompiledAsphaltPatch>
): THREE.BufferGeometry | null {
  if (patches.length === 0) return null;
  const stations = compiled.stations;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertBase = 0;

  const detRand = (seed: number): number => {
    const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return v - Math.floor(v);
  };

  for (let pIdx = 0; pIdx < patches.length; pIdx++) {
    const p = patches[pIdx];
    const sStart = Math.max(0, Math.min(stations.length - 1, p.startStationIdx));
    const sEnd = Math.max(sStart, Math.min(stations.length - 1, p.endStationIdx));
    const span = sEnd - sStart;
    if (span < 1) continue;

    // Darken shade relative to the road's live dry_asphalt material color
    const darkFactor = Math.max(0.42, Math.min(0.76, p.shade));
    const phaseA = detRand(p.seed * 1.13) * Math.PI * 2;
    const phaseB = detRand(p.seed * 2.47) * Math.PI * 2;
    const skewStart = (detRand(p.seed * 3.71) - 0.5) * 0.45;
    const skewEnd = (detRand(p.seed * 4.39) - 0.5) * 0.45;

    let addedCount = 0;
    for (let k = 0; k <= span; k++) {
      const idx = sStart + k;
      const st = stations[idx];
      const u = k / span; // 0..1 along patch length
      const latCenter = p.latOffsetStartM + (p.latOffsetEndM - p.latOffsetStartM) * u;

      // Shape-specific left/right half-width modulation for authentic organic tar repairs
      let halfWLeft = p.widthM * 0.5;
      let halfWRight = p.widthM * 0.5;
      if (p.shapeKind === 'chamfer') {
        const endTaper = Math.min(1, Math.min(u, 1 - u) * 4.5);
        const taper = 0.52 + 0.48 * endTaper;
        halfWLeft *= taper * (1 + skewStart * (1 - u));
        halfWRight *= taper * (1 + skewEnd * u);
      } else if (p.shapeKind === 'wavy') {
        const waveL = 0.18 * Math.sin(u * Math.PI * 2.6 + phaseA) + 0.1 * Math.cos(u * Math.PI * 5.2 + phaseB);
        const waveR = 0.18 * Math.cos(u * Math.PI * 2.4 + phaseB) + 0.1 * Math.sin(u * Math.PI * 4.9 + phaseA);
        halfWLeft *= Math.max(0.45, 1 + waveL);
        halfWRight *= Math.max(0.45, 1 + waveR);
      } else if (p.shapeKind === 'rect') {
        const wobL = 0.08 * Math.sin(u * Math.PI * 2 + phaseA);
        const wobR = 0.08 * Math.cos(u * Math.PI * 2 + phaseB);
        halfWLeft *= 1 + wobL;
        halfWRight *= 1 + wobR;
      } else if (p.shapeKind === 'trench') {
        const wob = 0.06 * Math.sin(u * Math.PI * 4 + phaseA);
        halfWLeft *= 1 + wob;
        halfWRight *= 1 - wob * 0.5;
      } else {
        // lane_strip: slight organic wobble along 14..50m strip edges + soft lead-in/out chamfer
        const edgeFade = Math.min(1, Math.min(u, 1 - u) * 8);
        const wFactor = 0.85 + 0.15 * edgeFade;
        const wobL = 0.05 * Math.sin(u * Math.PI * 5 + phaseA);
        const wobR = 0.05 * Math.cos(u * Math.PI * 4 + phaseB);
        halfWLeft *= wFactor * (1 + wobL);
        halfWRight *= wFactor * (1 + wobR);
      }

      // Clamp strictly inside road asphalt edges AND inside the local non-folding inner bend radius
      // so asphalt repair patches NEVER fold backwards into dark shards on tight curves!
      const prevSt = stations[compiled.closedLoop ? (idx - 1 + stations.length) % stations.length : Math.max(0, idx - 1)];
      const nextSt = stations[compiled.closedLoop ? (idx + 1) % stations.length : Math.min(stations.length - 1, idx + 1)];
      const crossTurn = prevSt.tanX * nextSt.tanZ - prevSt.tanZ * nextSt.tanX;
      let maxLeft = Math.max(0.4, st.halfW - 0.28);
      let maxRight = Math.max(0.4, st.halfW - 0.28);
      const dotTurn = Math.max(-1, Math.min(1, prevSt.tanX * nextSt.tanX + prevSt.tanZ * nextSt.tanZ));
      const dAngle = Math.acos(dotTurn);
      const dsLocal =
        Math.hypot(st.x - prevSt.x, st.z - prevSt.z) + Math.hypot(nextSt.x - st.x, nextSt.z - st.z);
      if (dAngle > 1e-4 && dsLocal > 1e-4) {
        const radiusLocal = dsLocal / dAngle;
        const innerCap = Math.max(0.15, radiusLocal * 0.68);
        if (crossTurn > 1e-4) maxRight = Math.min(maxRight, innerCap);
        else if (crossTurn < -1e-4) maxLeft = Math.min(maxLeft, innerCap);
      }

      const latL = Math.max(-maxLeft, Math.min(maxRight, latCenter - halfWLeft));
      const latR = Math.max(-maxLeft, Math.min(maxRight, latCenter + halfWRight));
      if (latR - latL < 0.25) continue;

      const py = st.y + ROAD_DECK_Y_OFFSET + 0.011;
      const lx = st.x + st.rightX * latL;
      const lz = st.z + st.rightZ * latL;
      const rx = st.x + st.rightX * latR;
      const rz = st.z + st.rightZ * latR;

      positions.push(lx, py, lz, rx, py, rz);

      // Exact world-meter UV tiling matching buildRoadRibbonGeometry (/14m) so asphalt grain matches identically!
      const uL = (st.halfW + latL) / 14;
      const uR = (st.halfW + latR) / 14;
      const vC = st.arcM / 14;
      uvs.push(uL, vC, uR, vC);

      // Dark neutral multiplier tinted slightly cooler/darker like fresher bitumen
      colors.push(
        darkFactor * 0.96,
        darkFactor * 0.98,
        darkFactor * 1.03,
        darkFactor * 0.96,
        darkFactor * 0.98,
        darkFactor * 1.03
      );

      if (addedCount > 0) {
        const a0 = vertBase;
        const a1 = vertBase + 1;
        const b0 = vertBase + 2;
        const b1 = vertBase + 3;
        const areaUp = (ia: number, ib: number, ic: number): boolean => {
          const ax = positions[ia * 3];
          const az = positions[ia * 3 + 2];
          const bx = positions[ib * 3];
          const bz = positions[ib * 3 + 2];
          const cx = positions[ic * 3];
          const cz = positions[ic * 3 + 2];
          return (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 1e-4;
        };
        if (areaUp(a0, a1, b0)) indices.push(a0, a1, b0);
        if (areaUp(a1, b1, b0)) indices.push(a1, b1, b0);
        vertBase += 2;
      }
      addedCount++;
    }
    if (addedCount > 0) vertBase += 2;
  }

  if (positions.length === 0 || indices.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildRoadImperfectionsRig(
  compiled: CompiledRealWorldTrack,
  initialSettings: RoadImperfectionSettings,
  maxAnisotropy: number,
  currentStyle: GraphicStyle,
  onDisposableTexture: (tex: THREE.Texture) => void
): RoadImperfectionController | null {
  if (compiled.scenario !== 'circuit' && compiled.scenario !== 'rally') return null;
  if (compiled.manholes.length === 0 && compiled.asphaltPatches.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'real_road_imperfections';

  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const qSlope = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const qFinal = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();
  const dummyMat = new THREE.Matrix4();

  const roundList = compiled.manholes.filter((m) => m.shape === 'round');
  const squareList = compiled.manholes.filter((m) => m.shape === 'square');

  let roundMesh: THREE.InstancedMesh | null = null;
  if (roundList.length > 0) {
    const tex = createManholeCoverTexture('round');
    onDisposableTexture(tex);
    const geo = new THREE.CylinderGeometry(1, 1, 0.012, 16);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.36,
      metalness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    roundMesh = new THREE.InstancedMesh(geo, mat, roundList.length);
    roundMesh.receiveShadow = true;
    roundMesh.frustumCulled = false;
    for (let i = 0; i < roundList.length; i++) {
      const m = roundList[i];
      normalVec.set(m.nx, m.ny, m.nz).normalize();
      qSlope.setFromUnitVectors(upVec, normalVec);
      qYaw.setFromAxisAngle(upVec, m.yaw);
      qFinal.copy(qSlope).multiply(qYaw);
      pos.set(m.x, m.y + ROAD_DECK_Y_OFFSET + 0.008, m.z);
      scaleVec.set(m.radiusM, 1, m.radiusM);
      dummyMat.compose(pos, qFinal, scaleVec);
      roundMesh.setMatrixAt(i, dummyMat);
    }
    roundMesh.instanceMatrix.needsUpdate = true;
    group.add(roundMesh);
  }

  let squareMesh: THREE.InstancedMesh | null = null;
  if (squareList.length > 0) {
    const tex = createManholeCoverTexture('square');
    onDisposableTexture(tex);
    const geo = new THREE.BoxGeometry(2, 0.012, 2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.38,
      metalness: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    squareMesh = new THREE.InstancedMesh(geo, mat, squareList.length);
    squareMesh.receiveShadow = true;
    squareMesh.frustumCulled = false;
    for (let i = 0; i < squareList.length; i++) {
      const m = squareList[i];
      normalVec.set(m.nx, m.ny, m.nz).normalize();
      qSlope.setFromUnitVectors(upVec, normalVec);
      qYaw.setFromAxisAngle(upVec, m.yaw);
      qFinal.copy(qSlope).multiply(qYaw);
      pos.set(m.x, m.y + ROAD_DECK_Y_OFFSET + 0.008, m.z);
      scaleVec.set(m.radiusM, 1, m.radiusM);
      dummyMat.compose(pos, qFinal, scaleVec);
      squareMesh.setMatrixAt(i, dummyMat);
    }
    squareMesh.instanceMatrix.needsUpdate = true;
    group.add(squareMesh);
  }

  // 10 severity-bucketed contoured ribbon meshes reusing the road's dry_asphalt texture (darker + wetness-synced)
  const BUCKET_COUNT = 10;
  const patchBuckets: Array<{ threshold: number; mesh: THREE.Mesh }> = [];
  let patchMat: THREE.MeshStandardMaterial | null = null;
  if (compiled.asphaltPatches.length > 0) {
    const tex = getCachedSurfaceTextureSet('dry_asphalt', maxAnisotropy, currentStyle, 1, 1);
    patchMat = new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: currentStyle === 'hot_wheels' ? 0.032 : currentStyle === 'motorsport_pro' ? 0.025 : 0.045,
      color:
        currentStyle === 'hot_wheels'
          ? HOT_WHEELS_PALETTE.asphaltDryHex
          : currentStyle === 'motorsport_pro'
          ? PASTELLO_PALETTE.asphaltDryHex
          : 0x454c57,
      vertexColors: true,
      roughness: currentStyle === 'hot_wheels' ? 0.62 : currentStyle === 'motorsport_pro' ? 0.88 : 0.80,
      metalness: currentStyle === 'hot_wheels' ? 0.06 : currentStyle === 'motorsport_pro' ? 0.03 : 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let b = 0; b < BUCKET_COUNT; b++) {
      const lo = b / BUCKET_COUNT;
      const hi = (b + 1) / BUCKET_COUNT;
      const items = compiled.asphaltPatches.filter(
        (p) => p.severity > lo && (b === BUCKET_COUNT - 1 ? p.severity <= hi : p.severity <= hi)
      );
      if (items.length === 0) continue;
      const geo = buildAsphaltPatchBucketGeometry(compiled, items);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, patchMat);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
      patchBuckets.push({ threshold: lo, mesh });
    }
  }

  const countActiveSorted = (list: ReadonlyArray<{ severity: number }>, k: number): number => {
    let cnt = 0;
    while (cnt < list.length && list[cnt].severity <= k) cnt++;
    return cnt;
  };

  const applyWetness = (wetness: number, style: GraphicStyle) => {
    if (!patchMat) return;
    const isPro = style === 'motorsport_pro';
    const isHotWheels = style === 'hot_wheels';
    const dryCol = isHotWheels
      ? HOT_WHEELS_PALETTE.asphaltDryHex
      : isPro
      ? PASTELLO_PALETTE.asphaltDryHex
      : 0x454c57;
    const wetCol = isHotWheels
      ? HOT_WHEELS_PALETTE.asphaltWetHex
      : isPro
      ? PASTELLO_PALETTE.asphaltWetHex
      : 0x1e2b3c;
    patchMat.color.setHex(dryCol).lerp(new THREE.Color(wetCol), wetness * 0.85);
    patchMat.roughness = THREE.MathUtils.lerp(
      isHotWheels ? 0.62 : isPro ? 0.88 : 0.80,
      isHotWheels ? 0.14 : 0.16,
      wetness
    );
    patchMat.metalness = THREE.MathUtils.lerp(
      isHotWheels ? 0.06 : isPro ? 0.03 : 0.05,
      isHotWheels ? 0.24 : 0.24,
      wetness
    );
  };

  const applySettings = (settings: RoadImperfectionSettings) => {
    const pct = Math.max(0, Math.min(100, settings.roughnessPct));
    const active = settings.enabled && pct > 0;
    const k = active ? pct / 100 : 0;
    group.visible = active;
    if (roundMesh) roundMesh.count = active ? countActiveSorted(roundList, k) : 0;
    if (squareMesh) squareMesh.count = active ? countActiveSorted(squareList, k) : 0;
    for (let b = 0; b < patchBuckets.length; b++) {
      patchBuckets[b].mesh.visible = active && patchBuckets[b].threshold < k;
    }
  };

  applySettings(initialSettings);
  return { group, applySettings, applyWetness };
}

/**
 * Creates a self-contained Three.js scene rig for RealWorldTrackData inside src/realMaps/.
 */
export function buildRealTrackSceneRig(
  maxAnisotropy: number,
  isSoftwareGl = false
): RealTrackSceneRig {
  const root = new THREE.Group();
  const contentGroup = new THREE.Group();
  root.add(contentGroup);

  let currentCompiled: CompiledRealWorldTrack | null = null;
  let currentStyle: GraphicStyle = 'motorsport_pro';
  let currentEnv: EnvironmentConfig = DEFAULT_ENVIRONMENT_CONFIG;
  let currentWetness = 0;
  let currentLampsOnFactor = 0;
  let currentImperfections: RoadImperfectionSettings = { ...DEFAULT_ROAD_IMPERFECTION_SETTINGS };
  let currentShowPoiSigns = true;
  let poiSignsGroup: THREE.Group | null = null;
  let imperfectionController: RoadImperfectionController | null = null;
  let streetLampRefs: StreetLampRigRefs | null = null;
  const animatedUpdateCallbacks: Array<(elapsedSec: number) => void> = [];

  let asphaltMat: THREE.MeshStandardMaterial | null = null;
  let dirtMat: THREE.MeshStandardMaterial | null = null;
  let gravelMat: THREE.MeshStandardMaterial | null = null;
  let curbMatRef: THREE.MeshStandardMaterial | null = null;
  let edgeLineMatRef: THREE.MeshStandardMaterial | null = null;
  let terrainMatRef: THREE.MeshStandardMaterial | null = null;
  const disposableObjects: Array<{ geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] }> = [];
  const disposableTextures: THREE.Texture[] = [];

  const clearCurrentMeshes = () => {
    while (contentGroup.children.length > 0) {
      const child = contentGroup.children[0];
      contentGroup.remove(child);
    }
    for (let i = 0; i < disposableObjects.length; i++) {
      const obj = disposableObjects[i];
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material?.dispose();
      }
    }
    disposableObjects.length = 0;
    for (let i = 0; i < disposableTextures.length; i++) {
      disposableTextures[i].dispose();
    }
    disposableTextures.length = 0;
    asphaltMat = null;
    dirtMat = null;
    gravelMat = null;
    curbMatRef = null;
    edgeLineMatRef = null;
    terrainMatRef = null;
    imperfectionController = null;
    streetLampRefs = null;
    poiSignsGroup = null;
    animatedUpdateCallbacks.length = 0;
  };

  const trackAndRegister = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
        const m = child as THREE.Mesh;
        disposableObjects.push({
          geometry: m.geometry,
          material: m.material,
        });
      }
    });
    contentGroup.add(obj);
  };

  const vegGroup = new THREE.Group();
  root.add(vegGroup);
  const vegDisposables: Array<{ geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] }> = [];

  const clearVegetationMeshes = () => {
    while (vegGroup.children.length > 0) {
      vegGroup.remove(vegGroup.children[0]);
    }
    for (let i = 0; i < vegDisposables.length; i++) {
      const obj = vegDisposables[i];
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material?.dispose();
      }
    }
    vegDisposables.length = 0;
  };

  const rebuildVegetation = (compiled: CompiledRealWorldTrack, env: EnvironmentConfig) => {
    clearVegetationMeshes();
    const isWinter = env.weather === 'snow' || env.temperatureC < 2;
    for (const veg of buildAltitudeVegetation(compiled, isSoftwareGl, isWinter)) {
      veg.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          vegDisposables.push({ geometry: m.geometry, material: m.material });
        }
      });
      vegGroup.add(veg);
    }
  };

  const applyWetnessMaterials = (wetness: number) => {
    applyRealRoadWetnessMaterials(asphaltMat, dirtMat, wetness, currentStyle, gravelMat);
    imperfectionController?.applyWetness(wetness, currentStyle);
  };

  const applyLampLighting = (lampsOnFactor: number) => {
    applyStreetLampLighting(streetLampRefs, lampsOnFactor);
  };

  const rebuildScene = (data: RealWorldTrackData | null): CompiledRealWorldTrack | null => {
    clearCurrentMeshes();
    clearVegetationMeshes();
    if (!data || data.points.length < 2) {
      currentCompiled = null;
      return null;
    }

    const compiled = compileRealWorldTrack(data);
    currentCompiled = compiled;

    // 1. Road ribbons (asphalt & dirt)
    const asphaltGeo = buildRoadRibbonGeometry(compiled, 'dry_asphalt');
    if (asphaltGeo) {
      asphaltMat = createRealAsphaltMaterial(maxAnisotropy, currentStyle);
      const mesh = new THREE.Mesh(asphaltGeo, asphaltMat);
      mesh.receiveShadow = true;
      trackAndRegister(mesh);
    }

    // 1b. Dashed white centerline strictly on road modes ('circuit' / 'rally') & wide asphalt (>= 6.4m)
    if (compiled.scenario !== 'track' && compiled.stations.length >= 2) {
      const clPos: number[] = [];
      const clNorm: number[] = [];
      const clIdx: number[] = [];
      appendDashedCenterLineQuads(
        compiled.stations.map((s) => ({
          x: s.x,
          y: s.y + ROAD_DECK_Y_OFFSET,
          z: s.z,
          widthM: s.widthM,
          surface: s.surface,
        })),
        compiled.scenario,
        clPos,
        clNorm,
        clIdx,
        { closedLoop: compiled.closedLoop, yOffsetM: 0.022 }
      );
      if (clIdx.length > 0) {
        const clGeo = new THREE.BufferGeometry();
        clGeo.setAttribute('position', new THREE.Float32BufferAttribute(clPos, 3));
        clGeo.setAttribute('normal', new THREE.Float32BufferAttribute(clNorm, 3));
        clGeo.setIndex(clIdx);
        const clMat = createRoadCenterLineMaterial(-3);
        const clMesh = new THREE.Mesh(clGeo, clMat);
        clMesh.name = 'real_track_center_line';
        clMesh.receiveShadow = true;
        trackAndRegister(clMesh);
      }
    }

    const dirtGeo = buildRoadRibbonGeometry(compiled, 'dirt_mud');
    if (dirtGeo) {
      dirtMat = createRealDirtMaterial(maxAnisotropy, currentStyle);
      const mesh = new THREE.Mesh(dirtGeo, dirtMat);
      mesh.receiveShadow = true;
      trackAndRegister(mesh);
    }

    const gravelGeo = buildRoadRibbonGeometry(compiled, 'gravel');
    if (gravelGeo) {
      gravelMat = createRealGravelMaterial(maxAnisotropy, currentStyle);
      const mesh = new THREE.Mesh(gravelGeo, gravelMat);
      mesh.receiveShadow = true;
      trackAndRegister(mesh);
    }

    // 2. Curbs strictly outer to asphalt (with clamped miter)
    const curbsGeo = buildCurbsGeometry(compiled);
    if (curbsGeo) {
      const curbTex =
        currentStyle === 'hot_wheels'
          ? getCachedHotWheelsCurbTexture(maxAnisotropy, 1, 1)
          : currentStyle === 'motorsport_pro' || compiled.scenario === 'track'
          ? getCachedRacingCurbTexture(maxAnisotropy, 1, 1)
          : getCachedCurbStripeTexture(1, 1);
      const curbMat = new THREE.MeshStandardMaterial({
        map: curbTex,
        roughness: currentStyle === 'hot_wheels' ? 0.56 : currentStyle === 'motorsport_pro' ? 0.78 : 0.72,
        metalness: currentStyle === 'hot_wheels' ? 0.04 : currentStyle === 'motorsport_pro' ? 0.02 : 0.05,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      curbMatRef = curbMat;
      const curbMesh = new THREE.Mesh(curbsGeo, curbMat);
      curbMesh.receiveShadow = true;
      trackAndRegister(curbMesh);
    }

    // 2b. Crisp white edge lines separating asphalt from off-road whenever a side has NO curb
    const edgeLinesGeo = buildRoadEdgeLinesGeometry(compiled);
    if (edgeLinesGeo) {
      const edgeLineMat = new THREE.MeshStandardMaterial({
        color:
          currentStyle === 'hot_wheels'
            ? HOT_WHEELS_PALETTE.roadLineHex
            : currentStyle === 'motorsport_pro'
            ? PASTELLO_PALETTE.roadLineHex
            : 0xeef2f6,
        roughness: 0.82,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        depthWrite: false,
      });
      edgeLineMatRef = edgeLineMat;
      const edgeLinesMesh = new THREE.Mesh(edgeLinesGeo, edgeLineMat);
      edgeLinesMesh.name = 'real_track_edge_lines';
      edgeLinesMesh.receiveShadow = true;
      trackAndRegister(edgeLinesMesh);
    }

    // 2c. Braking marker boards (200 / 150 / 100 / 50m) before curves preceded by >= 200m straight
    const brakeMarkersGroup = buildRealTrackBrakeMarkersGroup(
      compiled,
      maxAnisotropy,
      (tex) => disposableTextures.push(tex)
    );
    if (brakeMarkersGroup) {
      trackAndRegister(brakeMarkersGroup);
    }

    // 3. Gravel runoff beds ('track' scenario)
    const runoffGeo = buildTrackRunoffGeometry(compiled);
    if (runoffGeo) {
      const gravelTex = getCachedSurfaceTextureSet('gravel', maxAnisotropy, currentStyle, 1, 1);
      const runoffMat = new THREE.MeshStandardMaterial({
        map: gravelTex.map,
        bumpMap: gravelTex.bumpMap,
        bumpScale: 0.08,
        color: 0xcabca0,
        roughness: 0.96,
      });
      const runoffMesh = new THREE.Mesh(runoffGeo, runoffMat);
      runoffMesh.receiveShadow = true;
      trackAndRegister(runoffMesh);
    }

    // 4. Outer concrete barriers & rally highway guardrails
    for (const obj of buildBarriersMeshes(compiled, isSoftwareGl)) {
      trackAndRegister(obj);
    }

    // 5. Bridges, piers & cut/fill retaining embankments
    for (const obj of buildBridgesAndEmbankments(compiled)) {
      trackAndRegister(obj);
    }

    // 6. Blended flush terrain + carved -8m water basins + coastal sea plane
    const { terrainMesh, waterMeshes } = buildTerrainAndWaterMeshes(
      compiled,
      maxAnisotropy,
      isSoftwareGl
    );
    if (terrainMesh.material instanceof THREE.MeshStandardMaterial) {
      terrainMatRef = terrainMesh.material;
      terrainMatRef.flatShading = false;
      terrainMatRef.roughness = currentStyle === 'hot_wheels' ? 0.90 : 0.92;
      terrainMatRef.needsUpdate = true;
    }
    trackAndRegister(terrainMesh);
    for (const wm of waterMeshes) {
      trackAndRegister(wm);
    }

    // 7. Real OSM buildings ('circuit' and 'rally'; removed in 'track')
    for (const bMesh of buildBuildingsBatchMeshes(
      compiled,
      maxAnisotropy,
      isSoftwareGl,
      (tex) => disposableTextures.push(tex),
      (fn) => animatedUpdateCallbacks.push(fn)
    )) {
      trackAndRegister(bMesh);
    }

    // 7b. Historic city walls (barrier=city_wall) & ancient arched city gates (historic=city_gate)
    for (const wObj of buildCityWallsAndGatesMeshes(compiled, isSoftwareGl)) {
      trackAndRegister(wObj);
    }

    // 7c. Ultra-lightweight real POI name signs (1 single 1024×1536 atlas mesh, 'circuit'/'rally' only)
    poiSignsGroup = buildPoiSignsGroup(compiled, maxAnisotropy, (tex) =>
      disposableTextures.push(tex)
    );
    if (poiSignsGroup) {
      poiSignsGroup.visible = currentShowPoiSigns && compiled.scenario !== 'track';
      trackAndRegister(poiSignsGroup);
    }

    // 8. Scenario-specific props (urban streetlamps in 'circuit', grandstands & pit boxes in 'track')
    for (const prop of buildScenarioProps(
      compiled,
      isSoftwareGl,
      (refs) => {
        streetLampRefs = refs;
      },
      (tex) => disposableTextures.push(tex)
    )) {
      trackAndRegister(prop);
    }

    // 9. Altitude- & climate-based instanced vegetation
    rebuildVegetation(compiled, currentEnv);

    // 10. Rally-only real diverging side streets + junction chevron barricades & tape
    for (const sideObj of buildRallySideStreetsAndBarricades(
      compiled,
      maxAnisotropy,
      currentStyle,
      (tex) => disposableTextures.push(tex)
    )) {
      trackAndRegister(sideObj);
    }

    // 10b. Instanced manholes & road-hugging asphalt repair patches ('circuit' and 'rally' ONLY, NEVER 'track')
    imperfectionController = buildRoadImperfectionsRig(
      compiled,
      currentImperfections,
      maxAnisotropy,
      currentStyle,
      (tex) => disposableTextures.push(tex)
    );
    if (imperfectionController) {
      trackAndRegister(imperfectionController.group);
    }

    // 11. Start/finish checkered line + perpendicular overhead gantry portal
    trackAndRegister(
      buildStartPortalGroup(compiled, (tex) => disposableTextures.push(tex))
    );

    const glassFacade = root.getObjectByName('buildings_glass_facade');
    if (glassFacade instanceof THREE.Mesh && glassFacade.material instanceof THREE.MeshStandardMaterial) {
      const isHW = currentStyle === 'hot_wheels';
      const isPro = currentStyle === 'motorsport_pro';
      glassFacade.material.roughness = isHW ? 0.12 : isPro ? 0.62 : 0.34;
      glassFacade.material.metalness = isHW ? 0.55 : isPro ? 0.08 : 0.30;
      glassFacade.material.envMapIntensity = isHW ? 1.45 : isPro ? 0.25 : 1.0;
      glassFacade.material.needsUpdate = true;
    }

    applyWetnessMaterials(currentWetness);
    applyLampLighting(currentLampsOnFactor);
    return compiled;
  };

  return {
    group: root,
    setRealWorldTrack(data: RealWorldTrackData | null) {
      return rebuildScene(data);
    },
    getCompiledTrack() {
      return currentCompiled;
    },
    setGraphicStyle(style: GraphicStyle) {
      currentStyle = style;
      const isHotWheels = style === 'hot_wheels';
      const isPro = style === 'motorsport_pro';
      if (curbMatRef) {
        curbMatRef.map = isHotWheels
          ? getCachedHotWheelsCurbTexture(maxAnisotropy, 1, 1)
          : isPro || currentCompiled?.scenario === 'track'
          ? getCachedRacingCurbTexture(maxAnisotropy, 1, 1)
          : getCachedCurbStripeTexture(1, 1);
        curbMatRef.roughness = isHotWheels ? 0.56 : isPro ? 0.78 : 0.72;
        curbMatRef.metalness = isHotWheels ? 0.04 : isPro ? 0.02 : 0.05;
        curbMatRef.flatShading = false;
        curbMatRef.needsUpdate = true;
      }
      if (edgeLineMatRef) {
        edgeLineMatRef.color.setHex(
          isHotWheels
            ? HOT_WHEELS_PALETTE.roadLineHex
            : isPro
            ? PASTELLO_PALETTE.roadLineHex
            : 0xeef2f6
        );
      }
      if (terrainMatRef) {
        terrainMatRef.flatShading = false;
        terrainMatRef.roughness = isHotWheels ? 0.90 : 0.92;
        terrainMatRef.needsUpdate = true;
      }
      const glassFacade = root.getObjectByName('buildings_glass_facade');
      if (glassFacade instanceof THREE.Mesh && glassFacade.material instanceof THREE.MeshStandardMaterial) {
        glassFacade.material.roughness = isHotWheels ? 0.12 : isPro ? 0.62 : 0.34;
        glassFacade.material.metalness = isHotWheels ? 0.55 : isPro ? 0.08 : 0.30;
        glassFacade.material.envMapIntensity = isHotWheels ? 1.45 : isPro ? 0.25 : 1.0;
        glassFacade.material.needsUpdate = true;
      }
      applyWetnessMaterials(currentWetness);
    },
    setRoadImperfectionSettings(settings: RoadImperfectionSettings) {
      currentImperfections = {
        enabled: Boolean(settings.enabled),
        roughnessPct: Math.max(0, Math.min(100, Number(settings.roughnessPct) || 0)),
      };
      imperfectionController?.applySettings(currentImperfections);
    },
    setShowPoiSigns(show: boolean) {
      currentShowPoiSigns = Boolean(show);
      if (poiSignsGroup) {
        poiSignsGroup.visible =
          currentShowPoiSigns && Boolean(currentCompiled && currentCompiled.scenario !== 'track');
      }
    },
    updateEnvironmentVisuals(
      env: EnvironmentConfig,
      surfaceWetness: number,
      lampsOnFactor?: number
    ) {
      const wasWinter = currentEnv.weather === 'snow' || currentEnv.temperatureC < 2;
      const isWinter = env.weather === 'snow' || env.temperatureC < 2;
      currentEnv = env;
      currentWetness = surfaceWetness;
      if (lampsOnFactor !== undefined) {
        currentLampsOnFactor = lampsOnFactor;
      }
      if (currentCompiled && wasWinter !== isWinter) {
        rebuildVegetation(currentCompiled, env);
      }
      applyWetnessMaterials(surfaceWetness);
      applyLampLighting(currentLampsOnFactor);
    },
    updateAnimation(elapsedSec: number) {
      for (let i = 0; i < animatedUpdateCallbacks.length; i++) {
        animatedUpdateCallbacks[i](elapsedSec);
      }
    },
    dispose() {
      clearCurrentMeshes();
      clearVegetationMeshes();
    },
  };
}
