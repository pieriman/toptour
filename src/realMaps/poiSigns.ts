import * as THREE from 'three';
import { pointToSegmentDistSqXZ } from './realMapMath';
import {
  evaluateNaturalTerrainHeightOnly,
  type CompiledRealWorldTrack,
} from './realTrackPhysics';
import type { RealWorldPoiCategory, RealWorldRoadPoi } from './types';

export const MAX_ROAD_POIS = 48;
export const POI_ATLAS_WIDTH = 1024;
export const POI_ATLAS_HEIGHT = 1536;
export const POI_ATLAS_COLS = 2;
export const POI_ATLAS_ROWS = 24;
export const POI_CELL_WIDTH = POI_ATLAS_WIDTH / POI_ATLAS_COLS; // 512
export const POI_CELL_HEIGHT = POI_ATLAS_HEIGHT / POI_ATLAS_ROWS; // 64
export const POI_MAX_ROAD_EDGE_DIST_M = 35;
export const POI_SIGN_HEIGHT_M = 3.65;

export const POI_CATEGORY_ACCENT_HEX: Record<RealWorldPoiCategory, string> = {
  food: '#f59e0b', // Amber: Bar / Ristorante / Caffè
  pharmacy: '#10b981', // Green: Farmacia / Sanità
  fuel: '#ef4444', // Red: Benzinaio
  hotel: '#3b82f6', // Blue: Hotel / Alloggio
  shop: '#22d3ee', // Cyan: Negozio / Attività
  monument: '#fbbf24', // Gold-Fluo: Monumento / Chiesa / Castello / Torre
};

export interface RawPoiCandidate {
  id: string;
  name: string;
  className?: string;
  subclass?: string;
  historic?: string;
  tourism?: string;
  amenity?: string;
  manMade?: string;
  shop?: string;
  x: number;
  z: number;
}

export interface PoiSignPlacement {
  poi: RealWorldRoadPoi;
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  groundY: number;
  yawRad: number;
  mountedOnBuilding: boolean;
  wallAnchorX?: number;
  wallAnchorZ?: number;
  widthM: number;
  heightM: number;
}

export interface MonumentPlaqueInput {
  name: string;
  x: number;
  y: number;
  z: number;
  isTower: boolean;
}

const FOOD_CLASSES = new Set([
  'cafe',
  'restaurant',
  'bar',
  'pub',
  'fast_food',
  'bakery',
  'pastry',
  'ice_cream',
  'biergarten',
  'food_court',
]);

const PHARMACY_CLASSES = new Set(['pharmacy', 'chemist', 'hospital', 'doctors', 'clinic']);

const FUEL_CLASSES = new Set(['fuel', 'charging_station', 'gas_station']);

const HOTEL_CLASSES = new Set([
  'hotel',
  'hostel',
  'motel',
  'guest_house',
  'alpine_hut',
  'chalet',
  'lodging',
]);

const MONUMENT_CLASSES = new Set([
  'monument',
  'memorial',
  'castle',
  'fort',
  'ruins',
  'museum',
  'theatre',
  'theater',
  'place_of_worship',
  'church',
  'cathedral',
  'chapel',
  'basilica',
  'abbey',
  'monastery',
  'duomo',
  'tower',
  'bell_tower',
  'campanile',
  'attraction',
  'town_hall',
  'townhall',
  'artwork',
  'archaeological_site',
  'historic',
  'heritage',
  'viewpoint',
]);

const SHOP_CLASSES = new Set([
  'shop',
  'supermarket',
  'convenience',
  'grocery',
  'clothes',
  'books',
  'butcher',
  'florist',
  'hairdresser',
  'beauty',
  'electronics',
  'jewelry',
  'shoes',
  'gift',
  'department_store',
  'mall',
  'marketplace',
  'greengrocer',
  'hardware',
  'furniture',
  'optician',
  'bicycle',
  'car',
  'kiosk',
  'tobacco',
  'wine',
  'alcohol',
  'deli',
  'confectionery',
]);

/**
 * Classifies an OSM / OpenFreeMap POI into one of 6 ultra-light signage categories.
 * Returns null for non-signage noise (benches, trash cans, bus stops, crossings, etc.).
 */
export function classifyRoadPoiCategory(raw: {
  className?: string;
  subclass?: string;
  historic?: string;
  tourism?: string;
  amenity?: string;
  manMade?: string;
  shop?: string;
}): RealWorldPoiCategory | null {
  const tokens = [
    raw.historic,
    raw.tourism,
    raw.amenity,
    raw.manMade,
    raw.shop ? 'shop' : '',
    raw.subclass,
    raw.className,
  ]
    .map((s) => (s ?? '').toLowerCase().trim())
    .filter(Boolean);

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (MONUMENT_CLASSES.has(t)) return 'monument';
  }
  if (raw.historic && raw.historic.trim()) return 'monument';
  if (raw.manMade && (raw.manMade.toLowerCase() === 'tower' || raw.manMade.toLowerCase() === 'bell_tower')) {
    return 'monument';
  }

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (PHARMACY_CLASSES.has(t)) return 'pharmacy';
    if (FUEL_CLASSES.has(t)) return 'fuel';
    if (HOTEL_CLASSES.has(t)) return 'hotel';
    if (FOOD_CLASSES.has(t)) return 'food';
  }

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (SHOP_CLASSES.has(t)) return 'shop';
  }

  return null;
}

function cleanPoiName(rawName: string): string {
  return rawName.replace(/\s+/g, ' ').trim();
}

function truncatePoiLabel(name: string, maxChars = 30): string {
  if (name.length <= maxChars) return name;
  return `${name.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Selects up to `maxCount` (default 48) named real POIs closest to the road edge (<= 35m),
 * deduplicating duplicate names nearby and enforcing spatial spacing so signs never overlap.
 */
export function selectRoadPoisForSigns(
  candidates: ReadonlyArray<RawPoiCandidate>,
  routePointsXZ: ReadonlyArray<{ x: number; z: number; widthM: number }>,
  opts?: {
    maxRoadEdgeDistM?: number;
    minSpacingM?: number;
    maxCount?: number;
  }
): RealWorldRoadPoi[] {
  if (candidates.length === 0 || routePointsXZ.length < 2) return [];
  const maxEdgeDist = opts?.maxRoadEdgeDistM ?? POI_MAX_ROAD_EDGE_DIST_M;
  const minSpacing = opts?.minSpacingM ?? 11.5;
  const minSpacingSq = minSpacing * minSpacing;
  const maxCount = opts?.maxCount ?? MAX_ROAD_POIS;

  const eligible: Array<RealWorldRoadPoi & { sortScore: number; normName: string }> = [];

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const name = cleanPoiName(c.name ?? '');
    if (name.length < 2) continue;

    const category = classifyRoadPoiCategory(c);
    if (!category) continue;

    let bestEdgeDist = Infinity;
    for (let r = 0; r < routePointsXZ.length - 1; r++) {
      const a = routePointsXZ[r];
      const b = routePointsXZ[r + 1];
      const dSq = pointToSegmentDistSqXZ(c.x, c.z, a.x, a.z, b.x, b.z);
      const halfW = Math.max(2.0, ((a.widthM + b.widthM) * 0.5) * 0.5);
      const edgeDist = Math.max(0, Math.sqrt(dSq) - halfW);
      if (edgeDist < bestEdgeDist) {
        bestEdgeDist = edgeDist;
      }
    }

    if (!Number.isFinite(bestEdgeDist) || bestEdgeDist > maxEdgeDist) continue;

    // Slight priority boost for monuments/landmarks so iconic spots always win a sign slot
    const categoryBonus = category === 'monument' ? -14 : category === 'fuel' || category === 'pharmacy' ? -4 : 0;
    eligible.push({
      id: c.id,
      name,
      category,
      x: Number(c.x.toFixed(2)),
      z: Number(c.z.toFixed(2)),
      distanceToRoadM: Number(bestEdgeDist.toFixed(1)),
      sortScore: bestEdgeDist + categoryBonus,
      normName: name.toLowerCase(),
    });
  }

  eligible.sort((a, b) => a.sortScore - b.sortScore);

  const selected: RealWorldRoadPoi[] = [];
  const selectedNormNames: Array<{ norm: string; x: number; z: number }> = [];

  for (let i = 0; i < eligible.length; i++) {
    const cand = eligible[i];
    let skip = false;

    for (let k = 0; k < selected.length; k++) {
      const s = selected[k];
      const dx = cand.x - s.x;
      const dz = cand.z - s.z;
      const dSq = dx * dx + dz * dz;
      // Avoid crowding two signs right on top of each other
      if (dSq < minSpacingSq) {
        skip = true;
        break;
      }
      // Deduplicate identical name within 28m
      if (selectedNormNames[k].norm === cand.normName && dSq < 28 * 28) {
        skip = true;
        break;
      }
    }
    if (skip) continue;

    selected.push({
      id: cand.id,
      name: cand.name,
      category: cand.category,
      x: cand.x,
      z: cand.z,
      distanceToRoadM: cand.distanceToRoadM,
    });
    selectedNormNames.push({ norm: cand.normName, x: cand.x, z: cand.z });
    if (selected.length >= maxCount) break;
  }

  return selected;
}

/**
 * Pure geometry solver placing each POI sign at ~3.4m height facing the nearest road station,
 * snapped against a nearby building's road-facing side when available or mounted on a thin pole.
 */
export function computePoiSignPlacements(compiled: CompiledRealWorldTrack): PoiSignPlacement[] {
  const pois = compiled.source.roadPois ?? [];
  if (pois.length === 0 || compiled.stations.length === 0) return [];
  if (compiled.scenario === 'track') return [];

  const count = Math.min(pois.length, MAX_ROAD_POIS);
  const placements: PoiSignPlacement[] = [];

  for (let i = 0; i < count; i++) {
    const poi = pois[i];

    // 1. Find nearest track station
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let s = 0; s < compiled.stations.length; s++) {
      const st = compiled.stations[s];
      const dx = poi.x - st.x;
      const dz = poi.z - st.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = s;
      }
    }
    const st = compiled.stations[bestIdx];
    const roadDist = Math.sqrt(bestDistSq);

    // Direction from road centerline toward POI
    let outX = poi.x - st.x;
    let outZ = poi.z - st.z;
    let outLen = Math.hypot(outX, outZ);
    if (outLen < 0.1) {
      outX = st.rightX;
      outZ = st.rightZ;
      outLen = 1;
    }
    outX /= outLen;
    outZ /= outLen;

    // Default placement near POI or clamped safely outside asphalt + barriers
    const minFromCenter = st.halfW + 1.85;
    let sx = poi.x;
    let sz = poi.z;
    if (roadDist < minFromCenter) {
      sx = st.x + outX * minFromCenter;
      sz = st.z + outZ * minFromCenter;
    }

    const heightM = poi.category === 'monument' ? 0.86 : 0.72;
    const widthM = poi.category === 'monument' ? 5.0 : 4.2;

    // 2. Check if there is a nearby building facade to mount a projecting blade sign (insegna a bandiera)
    let mountedOnBuilding = false;
    let bestBldEdgeDist = Infinity;
    let mountX = sx;
    let mountZ = sz;
    let wallAnchorX: number | undefined;
    let wallAnchorZ: number | undefined;

    for (let bi = 0; bi < compiled.buildings.length; bi++) {
      const b = compiled.buildings[bi];
      if (b.heightM < 3.6 || b.polygon.length < 3) continue;
      if (
        poi.x < b.minX - 10 ||
        poi.x > b.maxX + 10 ||
        poi.z < b.minZ - 10 ||
        poi.z > b.maxZ + 10
      ) {
        continue;
      }

      // Check closest building edge point facing the road
      for (let e = 0; e < b.polygon.length; e++) {
        const a = b.polygon[e];
        const c = b.polygon[(e + 1) % b.polygon.length];
        const edx = c.x - a.x;
        const edz = c.z - a.z;
        const lenSq = edx * edx + edz * edz;
        const t =
          lenSq > 1e-6
            ? Math.max(0, Math.min(1, ((poi.x - a.x) * edx + (poi.z - a.z) * edz) / lenSq))
            : 0;
        const px = a.x + edx * t;
        const pz = a.z + edz * t;
        const distToPoi = Math.hypot(px - poi.x, pz - poi.z);
        if (distToPoi > 10.5) continue;

        const distEdgeToRoad = Math.hypot(px - st.x, pz - st.z);
        // Prefer edges that are actually outside the road corridor
        if (distEdgeToRoad < st.halfW + 1.0) continue;

        if (distToPoi < bestBldEdgeDist) {
          bestBldEdgeDist = distToPoi;
          // Project blade sign cleanly outward from the facade toward the road (never inside the wall)
          const toRoadX = st.x - px;
          const toRoadZ = st.z - pz;
          const toRoadLen = Math.max(1e-4, Math.hypot(toRoadX, toRoadZ));
          const maxOffset = Math.max(0.42, distEdgeToRoad - (st.halfW + 0.35));
          const centerOffset = Math.min(widthM * 0.5 + 0.22, maxOffset + widthM * 0.3);
          const safeOffset = Math.min(centerOffset, distEdgeToRoad - Math.max(2.0, st.halfW * 0.72));
          wallAnchorX = px;
          wallAnchorZ = pz;
          mountX = px + (toRoadX / toRoadLen) * Math.max(0.45, safeOffset);
          mountZ = pz + (toRoadZ / toRoadLen) * Math.max(0.45, safeOffset);
          mountedOnBuilding = true;
        }
      }
    }

    if (mountedOnBuilding) {
      sx = mountX;
      sz = mountZ;
    }

    // Orient sign PERPENDICULAR to road tangent so oncoming drivers in both directions
    // read crisp, full-width horizontal text head-on (double-sided quad has non-mirrored back UVs).
    const tanLen = Math.hypot(st.tanX, st.tanZ);
    const yawRad =
      tanLen > 1e-4 ? Math.atan2(-st.tanX / tanLen, -st.tanZ / tanLen) : Math.atan2(outX, outZ);
    const groundY = evaluateNaturalTerrainHeightOnly(compiled, sx, sz);
    const baseY = Math.max(groundY, st.y - 0.15);

    placements.push({
      poi,
      slotIndex: i,
      x: sx,
      y: baseY + POI_SIGN_HEIGHT_M,
      z: sz,
      groundY: baseY,
      yawRad,
      mountedOnBuilding,
      wallAnchorX,
      wallAnchorZ,
      widthM,
      heightM,
    });
  }

  return placements;
}

/**
 * Generates a single 1024×1536 CanvasTexture atlas (2 cols × 24 rows = 48 cells of 512×64px).
 * ~95% of each plate is dedicated to crisp bold white text on dark slate with a thin left category accent bar.
 */
export function createPoiSignsAtlasTexture(
  pois: ReadonlyArray<RealWorldRoadPoi>,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = POI_ATLAS_WIDTH;
  canvas.height = POI_ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, POI_ATLAS_WIDTH, POI_ATLAS_HEIGHT);

  const count = Math.min(pois.length, MAX_ROAD_POIS);
  for (let i = 0; i < count; i++) {
    const poi = pois[i];
    const col = i % POI_ATLAS_COLS;
    const row = Math.floor(i / POI_ATLAS_COLS);
    const x0 = col * POI_CELL_WIDTH;
    const y0 = row * POI_CELL_HEIGHT;
    const accent = POI_CATEGORY_ACCENT_HEX[poi.category] ?? '#22d3ee';

    // Clean high-contrast dark slate signboard background
    ctx.fillStyle = poi.category === 'monument' ? '#131d31' : '#0f172a';
    ctx.fillRect(x0 + 2, y0 + 2, POI_CELL_WIDTH - 4, POI_CELL_HEIGHT - 4);

    // Thin subtle border matching category on monuments, crisp slate-silver on shops
    ctx.strokeStyle = poi.category === 'monument' ? accent : 'rgba(203, 213, 225, 0.55)';
    ctx.lineWidth = poi.category === 'monument' ? 4 : 3;
    ctx.strokeRect(x0 + 2, y0 + 2, POI_CELL_WIDTH - 4, POI_CELL_HEIGHT - 4);

    // Thin vertical colored category bar on left edge (~3% width, ZERO icons/emojis)
    ctx.fillStyle = accent;
    ctx.fillRect(x0 + 2, y0 + 2, 16, POI_CELL_HEIGHT - 4);

    // Big crisp bold white name centered in the dark plate (zero lopsided empty tail, ~95% usable space)
    const label = truncatePoiLabel(cleanPoiName(poi.name), 28);
    const textAreaLeft = x0 + 22;
    const maxTextWidth = POI_CELL_WIDTH - 34;
    let fontSize = 44;
    ctx.font = `800 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
    let measured = ctx.measureText(label).width;
    if (measured > maxTextWidth) {
      fontSize = Math.max(24, Math.floor((fontSize * maxTextWidth) / measured));
      ctx.font = `800 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
    }

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, textAreaLeft + maxTextWidth * 0.5, y0 + POI_CELL_HEIGHT * 0.5 + 1, maxTextWidth);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function appendDoubleSidedAtlasQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  yawRad: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  const tx = (lx: number, lz: number) => cx + lx * cosY + lz * sinY;
  const tz = (lx: number, lz: number) => cz - lx * sinY + lz * cosY;

  // Front (+Z local)
  const fx0 = tx(-hw, 0.04);
  const fz0 = tz(-hw, 0.04);
  const fx1 = tx(hw, 0.04);
  const fz1 = tz(hw, 0.04);
  const fnx = sinY;
  const fnz = cosY;

  positions.push(
    fx0, cy - hh, fz0, fx1, cy - hh, fz1, fx1, cy + hh, fz1,
    fx0, cy - hh, fz0, fx1, cy + hh, fz1, fx0, cy + hh, fz0
  );
  for (let k = 0; k < 6; k++) normals.push(fnx, 0, fnz);
  uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);

  // Back (-Z local) — UVs horizontally reversed relative to local X so text reads LEFT-TO-RIGHT from behind too!
  const bx0 = tx(hw, -0.04);
  const bz0 = tz(hw, -0.04);
  const bx1 = tx(-hw, -0.04);
  const bz1 = tz(-hw, -0.04);
  const bnx = -sinY;
  const bnz = -cosY;

  positions.push(
    bx0, cy - hh, bz0, bx1, cy - hh, bz1, bx1, cy + hh, bz1,
    bx0, cy - hh, bz0, bx1, cy + hh, bz1, bx0, cy + hh, bz0
  );
  for (let k = 0; k < 6; k++) normals.push(bnx, 0, bnz);
  uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

/**
 * Builds all real roadside POI signs (up to 48) as:
 * - 1 single batched THREE.Mesh (using 1 single 1024×1536 atlas CanvasTexture)
 * - 1 single batched thin pole THREE.Mesh (only if there are isolated signs)
 * Shown only in 'circuit' and 'rally' scenarios (hidden in 'track').
 */
export function buildPoiSignsFromPlacements(
  placements: PoiSignPlacement[],
  maxAnisotropy: number,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Group | null {
  if (placements.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'real_world_poi_signs';

  const atlasPois = placements.map((p) => p.poi);
  const tex = createPoiSignsAtlasTexture(atlasPois, maxAnisotropy);
  onDisposableTexture?.(tex);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const polePositions: number[] = [];
  const poleNormals: number[] = [];
  const poleBox = new THREE.BoxGeometry(0.11, 1, 0.11);
  const nonIdxPole = poleBox.toNonIndexed();
  poleBox.dispose();
  const basePolePos = nonIdxPole.getAttribute('position');
  const basePoleNorm = nonIdxPole.getAttribute('normal');

  const epsU = 0.5 / POI_ATLAS_WIDTH;
  const epsV = 0.5 / POI_ATLAS_HEIGHT;

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const col = p.slotIndex % POI_ATLAS_COLS;
    const row = Math.floor(p.slotIndex / POI_ATLAS_COLS);
    const u0 = (col * POI_CELL_WIDTH) / POI_ATLAS_WIDTH + epsU;
    const u1 = ((col + 1) * POI_CELL_WIDTH) / POI_ATLAS_WIDTH - epsU;
    const v1 = 1 - (row * POI_CELL_HEIGHT) / POI_ATLAS_HEIGHT - epsV;
    const v0 = 1 - ((row + 1) * POI_CELL_HEIGHT) / POI_ATLAS_HEIGHT + epsV;

    appendDoubleSidedAtlasQuad(
      positions,
      normals,
      uvs,
      p.x,
      p.y,
      p.z,
      p.widthM,
      p.heightM,
      p.yawRad,
      u0,
      v0,
      u1,
      v1
    );

    if (!p.mountedOnBuilding) {
      const poleBot = p.groundY - 0.6;
      const poleTop = p.y - p.heightM * 0.42;
      const poleH = Math.max(1.2, poleTop - poleBot);
      const poleCy = poleBot + poleH * 0.5;
      for (let v = 0; v < basePolePos.count; v++) {
        polePositions.push(
          basePolePos.getX(v) + p.x,
          basePolePos.getY(v) * poleH + poleCy,
          basePolePos.getZ(v) + p.z
        );
        poleNormals.push(basePoleNorm.getX(v), basePoleNorm.getY(v), basePoleNorm.getZ(v));
      }
    } else if (p.wallAnchorX !== undefined && p.wallAnchorZ !== undefined) {
      // Slim horizontal mounting arm connecting blade sign to the building facade (same batched draw call)
      const dx = p.x - p.wallAnchorX;
      const dz = p.z - p.wallAnchorZ;
      const armLen = Math.hypot(dx, dz);
      if (armLen > 0.25) {
        const armAngle = Math.atan2(dz, dx);
        const cosA = Math.cos(armAngle);
        const sinA = Math.sin(armAngle);
        const armMidX = (p.x + p.wallAnchorX) * 0.5;
        const armMidZ = (p.z + p.wallAnchorZ) * 0.5;
        const armY = p.y + p.heightM * 0.5 + 0.08;
        for (let v = 0; v < basePolePos.count; v++) {
          const lx = basePolePos.getX(v) * (armLen / 0.11);
          const ly = basePolePos.getY(v) * 0.08;
          const lz = basePolePos.getZ(v) * 0.7;
          polePositions.push(
            armMidX + lx * cosA - lz * sinA,
            armY + ly,
            armMidZ + lx * sinA + lz * cosA
          );
          poleNormals.push(
            basePoleNorm.getX(v) * cosA - basePoleNorm.getZ(v) * sinA,
            basePoleNorm.getY(v),
            basePoleNorm.getX(v) * sinA + basePoleNorm.getZ(v) * cosA
          );
        }
      }
    }
  }
  nonIdxPole.dispose();

  const signsGeom = new THREE.BufferGeometry();
  signsGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  signsGeom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  signsGeom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  // Unlit high-contrast MeshBasicMaterial so names remain razor-sharp & readable in day and night
  const signsMat = new THREE.MeshBasicMaterial({
    map: tex,
    toneMapped: false,
  });
  const signsMesh = new THREE.Mesh(signsGeom, signsMat);
  signsMesh.name = 'poi_signs_atlas_mesh';
  group.add(signsMesh);

  if (polePositions.length > 0) {
    const poleGeom = new THREE.BufferGeometry();
    poleGeom.setAttribute('position', new THREE.Float32BufferAttribute(polePositions, 3));
    poleGeom.setAttribute('normal', new THREE.Float32BufferAttribute(poleNormals, 3));
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.62,
      metalness: 0.55,
    });
    const poleMesh = new THREE.Mesh(poleGeom, poleMat);
    poleMesh.name = 'poi_signs_poles_mesh';
    group.add(poleMesh);
  }

  return group;
}

export function buildPoiSignsGroup(
  compiled: CompiledRealWorldTrack,
  maxAnisotropy: number,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Group | null {
  if (compiled.scenario === 'track') return null;
  const placements = computePoiSignPlacements(compiled);
  return buildPoiSignsFromPlacements(placements, maxAnisotropy, onDisposableTexture);
}

/**
 * Builds up to 16 floating luminous name plaques above named monuments/towers in 1 single draw call
 * using a dedicated crisp CanvasTexture atlas.
 */
export function buildMonumentNamePlaquesMesh(
  monuments: ReadonlyArray<MonumentPlaqueInput>,
  maxAnisotropy: number,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Mesh | null {
  if (monuments.length === 0) return null;
  const maxPlaques = 16;
  const list = monuments.slice(0, maxPlaques);

  const cellW = 512;
  const cellH = 76;
  const cols = 2;
  const rows = Math.ceil(list.length / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cellW * cols;
  canvas.height = cellH * rows;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8f4ec';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x0 = col * cellW;
    const y0 = row * cellH;

    // Warm ivory architectural plaque (Art of Rally designer aesthetic, zero neon/dark cyber)
    ctx.fillStyle = '#f8f4ec';
    ctx.fillRect(x0 + 2, y0 + 2, cellW - 4, cellH - 4);
    ctx.strokeStyle = 'rgba(60, 56, 51, 0.30)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + 2, y0 + 2, cellW - 4, cellH - 4);

    // Subtle Coral (#f45d48) architectural accent bar on the left edge
    ctx.fillStyle = '#f45d48';
    ctx.fillRect(x0 + 2, y0 + 2, 16, cellH - 4);

    const label = truncatePoiLabel(cleanPoiName(m.name).toUpperCase(), 28);
    let fontSize = 33;
    const textLeft = x0 + 24;
    const maxW = cellW - 38;
    ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
    const measured = ctx.measureText(label).width;
    if (measured > maxW) {
      fontSize = Math.max(20, Math.floor((fontSize * maxW) / measured));
      ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
    }
    ctx.fillStyle = '#23201d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, textLeft + maxW * 0.5, y0 + cellH * 0.5 + 1, maxW);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  onDisposableTexture?.(tex);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const epsU = 0.5 / canvas.width;
  const epsV = 0.5 / canvas.height;

  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const u0 = (col * cellW) / canvas.width + epsU;
    const u1 = ((col + 1) * cellW) / canvas.width - epsU;
    const v1 = 1 - (row * cellH) / canvas.height - epsV;
    const v0 = 1 - ((row + 1) * cellH) / canvas.height + epsV;
    const widthM = Math.max(6.2, Math.min(11.6, m.name.length * 0.42 + 2.8));
    const heightM = 1.32;
    // Two crossed double-sided orientations (0° and 90°) so landmark names read crisply from every compass direction
    appendDoubleSidedAtlasQuad(positions, normals, uvs, m.x, m.y, m.z, widthM, heightM, 0, u0, v0, u1, v1);
    appendDoubleSidedAtlasQuad(
      positions,
      normals,
      uvs,
      m.x,
      m.y + 0.02,
      m.z,
      widthM,
      heightM,
      Math.PI * 0.5,
      u0,
      v0,
      u1,
      v1
    );
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'monument_name_plaques_mesh';
  return mesh;
}
