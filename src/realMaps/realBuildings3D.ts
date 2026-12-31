import * as THREE from 'three';
import {
  ensureBuildingClassification,
  isPointInPolygonXZ,
  type BuildingFootprintMetrics,
} from './buildingClassification';
import type { CompiledBuildingCollider } from './realTrackPhysics';
import { buildMonumentNamePlaquesMesh, type MonumentPlaqueInput } from './poiSigns';
import type { RealWorldBuildingCategory } from './types';
import { PASTELLO_PALETTE } from '../scene/graphicStyle';

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Clean Art of Rally material palette per category.
 * Warm natural masonry/plaster tones dominate; satin slate-blue glass is ONLY for modern skyscrapers.
 */
export const ART_OF_RALLY_PALETTES: Record<RealWorldBuildingCategory, number[]> = {
  house: [...PASTELLO_PALETTE.buildingWallHouse],
  apartment: [...PASTELLO_PALETTE.buildingWallApartment],
  historic_monument: [
    0xdfd0b4, // warm travertine
    0xd7b992, // golden sandstone
    0xc98b6c, // aged Siena brick
    0xd8cfc0, // pale limestone
    0xcfa884, // medieval ochre stone
  ],
  historic_tower: [
    0xb3553b, // Tuscan red-ochre brick (Torre del Mangia!)
    0xa24a33, // deep Siena terracotta
    0xc4986a, // warm ancient sandstone
    0xbda98e, // aged medieval stone
  ],
  skyscraper: [
    0x7c93a6, // muted Scandinavian slate-blue
    0x71899c, // calm Nordic steel-blue
    0x889fae, // soft overcast glass
    0x6b8294, // restrained matte slate
  ],
  factory: [
    0x8d959a, // soft architectural concrete
    0x7f8990, // calm steel-gray
    0x989d9b, // warm industrial linen-gray
    0x79848b, // muted slate panel
  ],
};

const TERRACOTTA_ROOF_PALETTE = [...PASTELLO_PALETTE.roofTerracotta];

function resolveWallColor(
  category: RealWorldBuildingCategory,
  rawColor: string | undefined,
  seed: number
): THREE.Color {
  const palette = ART_OF_RALLY_PALETTES[category];
  // Never let a raw OSM colour override iconic historic tower brick/stone into dark gray/blue glass
  if (rawColor && category !== 'skyscraper' && category !== 'factory') {
    try {
      const c = new THREE.Color(rawColor);
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      // Gently warm & soften overly harsh/dark OSM colors into the Art of Rally range
      const maxSat = category === 'historic_tower' ? 0.42 : 0.34;
      const minLum = category === 'historic_tower' ? 0.38 : 0.56;
      const maxLum = category === 'historic_tower' ? 0.64 : 0.80;
      c.setHSL(hsl.h, Math.min(maxSat, hsl.s), Math.max(minLum, Math.min(maxLum, hsl.l)));
      return c;
    } catch {
      // Ignore malformed colour tags
    }
  }
  const idx = Math.floor(seed * palette.length) % palette.length;
  return new THREE.Color(palette[idx]);
}

function makeSolidColoredGeom(
  raw: THREE.BufferGeometry,
  color: THREE.Color,
  bottomAoMul = 1.0
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw;
  if (g !== raw) raw.dispose();
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const cols = new Float32Array(pos.count * 3);
  const uvs = new Float32Array(pos.count * 2);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(0.5, maxY - minY);

  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    // Subtle Art of Rally diorama shading: slight cool-warm top/side separation + gentle base AO
    const hT = Math.max(0, Math.min(1, (vy - minY) / spanY));
    const ao = bottomAoMul + (1 - bottomAoMul) * hT;
    const faceBoost = ny > 0.65 ? 1.05 : ny < -0.5 ? 0.78 : 0.96 + Math.abs(nx) * 0.04;
    const mul = ao * faceBoost;
    cols[i * 3] = Math.min(1, color.r * mul);
    cols[i * 3 + 1] = Math.min(1, color.g * mul);
    cols[i * 3 + 2] = Math.min(1, color.b * mul);

    if (Math.abs(ny) > 0.65) {
      uvs[i * 2] = pos.getX(i) / 6.0;
      uvs[i * 2 + 1] = pos.getZ(i) / 6.0;
    } else {
      const hLen = Math.max(1e-4, Math.hypot(nx, nz));
      const tx = -nz / hLen;
      const tz = nx / hLen;
      uvs[i * 2] = (pos.getX(i) * tx + pos.getZ(i) * tz) / 6.0;
      uvs[i * 2 + 1] = vy / 6.0;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

function addOrientedBox(
  target: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  cx: number,
  cy: number,
  cz: number,
  yawRad: number,
  color: THREE.Color,
  bottomAoMul = 0.92
): void {
  const g = new THREE.BoxGeometry(Math.max(0.08, w), Math.max(0.08, h), Math.max(0.08, d));
  if (Math.abs(yawRad) > 1e-5) {
    // Rotate around Y so local +X aligns with (cos(yaw), 0, sin(yaw)) -> rotateY(-yaw)
    g.rotateY(-yawRad);
  }
  g.translate(cx, cy, cz);
  target.push(makeSolidColoredGeom(g, color, bottomAoMul));
}

/**
 * Builds a clean low-poly hipped (or gabled) pitched roof oriented to the building's OBB.
 * When length >= 1.25 * width, uses a classic Mediterranean hipped ridge roof; otherwise pyramid cap.
 */
function addPitchedRoof(
  target: THREE.BufferGeometry[],
  m: BuildingFootprintMetrics,
  baseY: number,
  roofHeightM: number,
  overhangM: number,
  color: THREE.Color
): void {
  const hl = m.majorLenM * 0.5 + overhangM;
  const hw = m.minorLenM * 0.5 + overhangM;
  const ridgeHalf = Math.max(0, hl - hw * 0.92);
  const topY = roofHeightM;

  // Local frame: +X = major axis, +Z = minor axis, +Y = up
  const pts: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    pts.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };

  if (ridgeHalf > 0.35) {
    // Hipped roof (CCW outward winding)
    // +Z long slope
    pushTri(-hl, 0, hw, hl, 0, hw, ridgeHalf, topY, 0);
    pushTri(-hl, 0, hw, ridgeHalf, topY, 0, -ridgeHalf, topY, 0);
    // -Z long slope
    pushTri(hl, 0, -hw, -hl, 0, -hw, -ridgeHalf, topY, 0);
    pushTri(hl, 0, -hw, -ridgeHalf, topY, 0, ridgeHalf, topY, 0);
    // +X hip end
    pushTri(hl, 0, hw, hl, 0, -hw, ridgeHalf, topY, 0);
    // -X hip end
    pushTri(-hl, 0, -hw, -hl, 0, hw, -ridgeHalf, topY, 0);
  } else {
    // Pyramid cap
    pushTri(-hl, 0, hw, hl, 0, hw, 0, topY, 0);
    pushTri(hl, 0, hw, hl, 0, -hw, 0, topY, 0);
    pushTri(hl, 0, -hw, -hl, 0, -hw, 0, topY, 0);
    pushTri(-hl, 0, -hw, -hl, 0, hw, 0, topY, 0);
  }
  // Underside soffit so overhang never looks hollow from low camera angles
  pushTri(-hl, 0, -hw, hl, 0, -hw, hl, 0, hw);
  pushTri(-hl, 0, -hw, hl, 0, hw, -hl, 0, hw);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.rotateY(-m.yawRad);
  g.translate(m.centerX, baseY, m.centerZ);
  target.push(makeSolidColoredGeom(g, color, 0.90));
}

function cleanPolygonRingXZ(
  poly: ReadonlyArray<{ x: number; z: number }>
): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    if (out.length === 0) {
      out.push({ x: p.x, z: p.z });
      continue;
    }
    const prev = out[out.length - 1];
    if (Math.hypot(p.x - prev.x, p.z - prev.z) > 0.12) {
      out.push({ x: p.x, z: p.z });
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= 0.12) {
      out.pop();
    }
  }
  return out;
}

function signedAreaXZ(poly: ReadonlyArray<{ x: number; z: number }>): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a * 0.5;
}

export function isBoxStrictlyInsidePolygonXZ(
  cx: number,
  cz: number,
  w: number,
  d: number,
  yawRad: number,
  poly: ReadonlyArray<{ x: number; z: number }>,
  padM = 0.2
): boolean {
  if (!isPointInPolygonXZ(cx, cz, poly)) return false;
  const hw = w * 0.5 + padM;
  const hd = d * 0.5 + padM;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lx = sx * hw;
      const lz = sz * hd;
      const wx = cx + lx * cosY - lz * sinY;
      const wz = cz + lx * sinY + lz * cosY;
      if (!isPointInPolygonXZ(wx, wz, poly)) return false;
    }
  }
  return true;
}

function extrudePolygonCap(
  target: THREE.BufferGeometry[],
  poly: ReadonlyArray<{ x: number; z: number }>,
  baseY: number,
  heightM: number,
  color: THREE.Color,
  bottomAoMul = 0.94
): boolean {
  const ring = cleanPolygonRingXZ(poly);
  if (ring.length < 3) return false;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0].x, -ring[0].z);
  for (let i = 1; i < ring.length; i++) {
    shape.lineTo(ring[i].x, -ring[i].z);
  }
  shape.closePath();
  let eg: THREE.ExtrudeGeometry;
  try {
    eg = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.08, heightM),
      bevelEnabled: false,
      steps: 1,
    });
  } catch {
    return false;
  }
  eg.rotateX(-Math.PI / 2);
  eg.translate(0, baseY, 0);
  target.push(makeSolidColoredGeom(eg, color, bottomAoMul));
  return true;
}

function addPolygonParapet(
  target: THREE.BufferGeometry[],
  poly: ReadonlyArray<{ x: number; z: number }>,
  topY: number,
  parapetH: number,
  thicknessM: number,
  color: THREE.Color
): void {
  const ring = cleanPolygonRingXZ(poly);
  if (ring.length < 3) return;
  const area = signedAreaXZ(ring);
  const inwardSign = area >= 0 ? 1 : -1;
  const cy = topY + parapetH * 0.44;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) continue;
    const nx = (-dz / len) * inwardSign;
    const nz = (dx / len) * inwardSign;
    const mx = (a.x + b.x) * 0.5 + nx * thicknessM * 0.48;
    const mz = (a.z + b.z) * 0.5 + nz * thicknessM * 0.48;
    const yaw = Math.atan2(dz, dx);
    addOrientedBox(target, len, parapetH, thicknessM, mx, cy, mz, yaw, color, 0.94);
  }
}

/**
 * Safely insets a polygon ring inward along its true inward edge normals.
 * Returns null if the inset collapses, flips winding, jumps wildly on acute spikes,
 * or leaves any vertex outside the original polygon.
 */
export function shrinkPolygonInwardXZ(
  poly: ReadonlyArray<{ x: number; z: number }>,
  insetM: number
): Array<{ x: number; z: number }> | null {
  const ring = cleanPolygonRingXZ(poly);
  if (ring.length < 3) return null;
  const area = signedAreaXZ(ring);
  if (Math.abs(area) < 16) return null;
  const inwardSign = area >= 0 ? 1 : -1;

  const shrunk: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i - 1 + ring.length) % ring.length];
    const curr = ring[i];
    const next = ring[(i + 1) % ring.length];

    const d1x = curr.x - prev.x;
    const d1z = curr.z - prev.z;
    const l1 = Math.hypot(d1x, d1z);
    const d2x = next.x - curr.x;
    const d2z = next.z - curr.z;
    const l2 = Math.hypot(d2x, d2z);
    if (l1 < 0.1 || l2 < 0.1) return null;

    const n1x = (-d1z / l1) * inwardSign;
    const n1z = (d1x / l1) * inwardSign;
    const n2x = (-d2z / l2) * inwardSign;
    const n2z = (d2x / l2) * inwardSign;

    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bLen = Math.hypot(bx, bz);
    if (bLen < 0.2) {
      shrunk.push({ x: curr.x + n2x * insetM, z: curr.z + n2z * insetM });
      continue;
    }
    bx /= bLen;
    bz /= bLen;
    const cosHalf = bx * n1x + bz * n1z;
    const miter = Math.min(2.0, insetM / Math.max(0.45, Math.abs(cosHalf)));
    const px = curr.x + bx * miter;
    const pz = curr.z + bz * miter;
    if (!isPointInPolygonXZ(px, pz, ring)) return null;
    shrunk.push({ x: px, z: pz });
  }

  const newArea = signedAreaXZ(shrunk);
  if (newArea * area <= 0 || Math.abs(newArea) < Math.abs(area) * 0.12) {
    return null;
  }
  // Ensure no shrunk edge flipped opposite to its original edge
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const sa = shrunk[i];
    const sb = shrunk[(i + 1) % shrunk.length];
    const dot = (b.x - a.x) * (sb.x - sa.x) + (b.z - a.z) * (sb.z - sa.z);
    if (dot <= 0) return null;
  }
  return shrunk;
}

/**
 * Polygon-conforming pitched/hipped roof:
 * - Genuinely rectangular buildings (rectangularity >= 0.80): classic ridge/hipped roof with tight eaves (<= 0.22m).
 * - Irregular / L-shaped / curved / terraced buildings: flush exact-polygon base cap + inward-sloped hipped skirt
 *   that stays 100% strictly inside the wall silhouette (zero floating umbrella overhang!).
 */
function addPolygonHippedRoof(
  target: THREE.BufferGeometry[],
  poly: ReadonlyArray<{ x: number; z: number }>,
  m: BuildingFootprintMetrics,
  baseY: number,
  roofHeightM: number,
  overhangM: number,
  color: THREE.Color
): void {
  const rectangularity = m.areaM2 / Math.max(1, m.majorLenM * m.minorLenM);
  if (rectangularity >= 0.80) {
    addPitchedRoof(target, m, baseY - 0.12, roofHeightM, Math.min(0.22, overhangM), color);
    return;
  }

  const ring = cleanPolygonRingXZ(poly);
  if (ring.length < 3) return;
  // Flush base terracotta eaves cap matching exact wall footprint
  extrudePolygonCap(target, ring, baseY - 0.12, 0.28, color, 0.90);

  const inset = Math.min(2.8, Math.max(0.95, m.minorLenM * 0.24));
  const inner = shrinkPolygonInwardXZ(ring, inset);
  if (inner && inner.length === ring.length) {
    const area = signedAreaXZ(ring);
    const pts: number[] = [];
    const y0 = baseY + 0.14;
    const y1 = baseY + Math.max(0.9, roofHeightM * 0.82);
    for (let i = 0; i < ring.length; i++) {
      const a0 = ring[i];
      const b0 = ring[(i + 1) % ring.length];
      const a1 = inner[i];
      const b1 = inner[(i + 1) % inner.length];
      if (area >= 0) {
        pts.push(
          a0.x, y0, a0.z, a1.x, y1, a1.z, b0.x, y0, b0.z,
          b0.x, y0, b0.z, a1.x, y1, a1.z, b1.x, y1, b1.z
        );
      } else {
        pts.push(
          a0.x, y0, a0.z, b0.x, y0, b0.z, a1.x, y1, a1.z,
          b0.x, y0, b0.z, b1.x, y1, b1.z, a1.x, y1, a1.z
        );
      }
    }
    const skirt = new THREE.BufferGeometry();
    skirt.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    target.push(makeSolidColoredGeom(skirt, color, 0.90));
    extrudePolygonCap(target, inner, y1 - 0.08, 0.18, color.clone().multiplyScalar(0.96), 0.94);
  } else {
    // Fallback for very thin/spiky concave polygons: subtle flush terracotta roof parapet
    addPolygonParapet(target, ring, baseY + 0.12, 0.42, 0.36, color);
  }
}

/**
 * Adds a sculpted Art of Rally church dome + octagonal drum + small lantern + finial.
 */
function addChurchDomeAndLantern(
  stoneTarget: THREE.BufferGeometry[],
  domeTarget: THREE.BufferGeometry[],
  cx: number,
  topY: number,
  cz: number,
  radiusM: number,
  drumColor: THREE.Color,
  domeColor: THREE.Color
): void {
  const r = Math.max(2.4, Math.min(11.0, radiusM));
  const drumH = Math.max(1.8, r * 0.58);
  const domeH = Math.max(2.2, r * 0.92);

  // Octagonal drum
  const drum = new THREE.CylinderGeometry(r, r * 1.04, drumH, 8, 1);
  drum.translate(cx, topY + drumH * 0.5, cz);
  stoneTarget.push(makeSolidColoredGeom(drum, drumColor, 0.88));

  // Projecting cornice ring around drum top
  const cornice = new THREE.CylinderGeometry(r * 1.12, r * 1.08, 0.42, 8, 1);
  cornice.translate(cx, topY + drumH + 0.16, cz);
  stoneTarget.push(makeSolidColoredGeom(cornice, drumColor.clone().multiplyScalar(1.06), 0.94));

  // Stylized low-poly sculpted dome
  const dome = new THREE.SphereGeometry(r * 0.99, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  dome.scale(1, domeH / (r * 0.99), 1);
  dome.translate(cx, topY + drumH + 0.25, cz);
  domeTarget.push(makeSolidColoredGeom(dome, domeColor, 0.86));

  // Small cupola lantern
  const lanternR = Math.max(0.6, r * 0.22);
  const lanternH = Math.max(1.1, r * 0.38);
  const lantern = new THREE.CylinderGeometry(lanternR, lanternR * 1.08, lanternH, 6, 1);
  lantern.translate(cx, topY + drumH + domeH + lanternH * 0.42, cz);
  stoneTarget.push(makeSolidColoredGeom(lantern, drumColor.clone().multiplyScalar(1.08), 0.94));

  // Tiny pointed lantern cap
  const finial = new THREE.ConeGeometry(lanternR * 1.18, Math.max(0.9, lanternR * 1.5), 6, 1);
  finial.translate(cx, topY + drumH + domeH + lanternH + lanternR * 0.55, cz);
  domeTarget.push(makeSolidColoredGeom(finial, domeColor.clone().multiplyScalar(0.88), 0.94));
}

/**
 * Adds an iconic Italian historic tower crown (like Torre del Mangia / medieval campanile):
 * - projecting corbel bracket ring
 * - crenellated parapet gallery (merlatura)
 * - recessed bell-chamber with 4 corner stone pillars & dark arched opening
 * - pyramidal terracotta or lead-slate spire cap
 */
function addHistoricTowerCrown(
  stoneTarget: THREE.BufferGeometry[],
  roofTarget: THREE.BufferGeometry[],
  m: BuildingFootprintMetrics,
  topY: number,
  groundY: number,
  shaftColor: THREE.Color,
  roofColor: THREE.Color,
  seed: number
): number {
  const w = Math.max(3.6, Math.min(12.0, m.majorLenM));
  const d = Math.max(3.6, Math.min(12.0, m.minorLenM));
  const stoneTrim = new THREE.Color(0xe6dfd2); // pale Siena travertine crown
  const darkRecess = new THREE.Color(0x3a322c);
  const bronzeBell = new THREE.Color(0x9a7a42);
  const cosY = Math.cos(m.yawRad);
  const sinY = Math.sin(m.yawRad);
  const shaftH = Math.max(10, topY - groundY);

  // Subtle medieval stone stringcourses (cornicioni) dividing the brick shaft
  const bandColor = shaftColor.clone().multiplyScalar(1.08);
  for (const frac of [0.38, 0.68]) {
    if (shaftH >= 16) {
      addOrientedBox(
        stoneTarget,
        w + 0.34,
        0.38,
        d + 0.34,
        m.centerX,
        groundY + shaftH * frac,
        m.centerZ,
        m.yawRad,
        bandColor,
        0.92
      );
    }
  }

  // Narrow vertical lancet window slits on all 4 faces at 2 heights
  const slitH = Math.min(3.4, Math.max(1.8, (w + d) * 0.22));
  const slitLevels = shaftH >= 24 ? [topY - shaftH * 0.22, topY - shaftH * 0.48] : [topY - slitH * 1.4 - 1.2];
  for (const slitY of slitLevels) {
    // ±Z faces
    for (const sign of [-1, 1]) {
      const sx = m.centerX - sign * (d * 0.5 + 0.08) * sinY;
      const sz = m.centerZ + sign * (d * 0.5 + 0.08) * cosY;
      addOrientedBox(stoneTarget, 0.56, slitH, 0.22, sx, slitY, sz, m.yawRad, darkRecess, 0.95);
      addOrientedBox(stoneTarget, 0.88, 0.26, 0.30, sx, slitY + slitH * 0.5 + 0.14, sz, m.yawRad, stoneTrim, 0.95);
    }
    // ±X faces
    for (const sign of [-1, 1]) {
      const sx = m.centerX + sign * (w * 0.5 + 0.08) * cosY;
      const sz = m.centerZ + sign * (w * 0.5 + 0.08) * sinY;
      addOrientedBox(stoneTarget, 0.22, slitH, 0.56, sx, slitY, sz, m.yawRad, darkRecess, 0.95);
      addOrientedBox(stoneTarget, 0.30, 0.26, 0.88, sx, slitY + slitH * 0.5 + 0.14, sz, m.yawRad, stoneTrim, 0.95);
    }
  }

  // 1. Projecting stepped corbel base (beccatelli)
  const corbel1H = 0.65;
  addOrientedBox(
    stoneTarget,
    w + 0.85,
    corbel1H,
    d + 0.85,
    m.centerX,
    topY + corbel1H * 0.5 - 0.1,
    m.centerZ,
    m.yawRad,
    shaftColor.clone().multiplyScalar(0.92),
    0.85
  );

  // 2. Projecting travertine gallery slab (Torre del Mangia signature white crown!)
  const galH = 1.65;
  const galW = w + 1.9;
  const galD = d + 1.9;
  const galBaseY = topY + corbel1H - 0.1;
  addOrientedBox(
    stoneTarget,
    galW,
    galH,
    galD,
    m.centerX,
    galBaseY + galH * 0.5,
    m.centerZ,
    m.yawRad,
    stoneTrim,
    0.90
  );

  // 3. Crenellated merlons around the gallery perimeter
  const merlonH = 0.95;
  const merlonThick = 0.42;
  const merlonBaseY = galBaseY + galH + merlonH * 0.5 - 0.05;
  const countX = Math.max(3, Math.min(6, Math.round(galW / 1.85)));
  const countZ = Math.max(3, Math.min(6, Math.round(galD / 1.85)));
  const merlonSizeX = (galW - 0.4) / (countX * 1.55);
  const merlonSizeZ = (galD - 0.4) / (countZ * 1.55);

  const placeLocal = (lx: number, ly: number, lz: number, bw: number, bh: number, bd: number, col: THREE.Color) => {
    const wx = m.centerX + lx * cosY - lz * sinY;
    const wz = m.centerZ + lx * sinY + lz * cosY;
    addOrientedBox(stoneTarget, bw, bh, bd, wx, ly, wz, m.yawRad, col, 0.94);
  };

  for (let i = 0; i < countX; i++) {
    const lx = -galW * 0.43 + (countX === 1 ? 0 : (i / (countX - 1)) * (galW * 0.86));
    placeLocal(lx, merlonBaseY, galD * 0.5 - merlonThick * 0.5, merlonSizeX, merlonH, merlonThick, stoneTrim);
    placeLocal(lx, merlonBaseY, -galD * 0.5 + merlonThick * 0.5, merlonSizeX, merlonH, merlonThick, stoneTrim);
  }
  for (let i = 1; i < countZ - 1; i++) {
    const lz = -galD * 0.43 + (i / (countZ - 1)) * (galD * 0.86);
    placeLocal(galW * 0.5 - merlonThick * 0.5, merlonBaseY, lz, merlonThick, merlonH, merlonSizeZ, stoneTrim);
    placeLocal(-galW * 0.5 + merlonThick * 0.5, merlonBaseY, lz, merlonThick, merlonH, merlonSizeZ, stoneTrim);
  }

  // 4. Open-feeling recessed belfry chamber (4 corner pillars + dark inner core + bell)
  const belfryW = w * 0.72;
  const belfryD = d * 0.72;
  const belfryH = Math.max(2.6, Math.min(5.4, Math.min(w, d) * 0.72));
  const belfryBaseY = galBaseY + galH;
  const belfryMidY = belfryBaseY + belfryH * 0.5;
  const pillarS = Math.max(0.55, Math.min(1.15, Math.min(belfryW, belfryD) * 0.24));

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      placeLocal(
        sx * (belfryW * 0.5 - pillarS * 0.5),
        belfryMidY,
        sz * (belfryD * 0.5 - pillarS * 0.5),
        pillarS,
        belfryH,
        pillarS,
        stoneTrim
      );
    }
  }
  // Inner recessed dark shadow core + tiny bronze bell silhouette
  placeLocal(0, belfryMidY - belfryH * 0.14, 0, belfryW * 0.46, belfryH * 0.56, belfryD * 0.46, darkRecess);
  const bell = new THREE.CylinderGeometry(pillarS * 0.28, pillarS * 0.48, pillarS * 0.72, 6, 1);
  bell.translate(m.centerX, belfryMidY + belfryH * 0.18, m.centerZ);
  stoneTarget.push(makeSolidColoredGeom(bell, bronzeBell, 0.90));

  // Stone belfry cap slab
  const capY = belfryBaseY + belfryH;
  addOrientedBox(
    stoneTarget,
    belfryW + 0.7,
    0.55,
    belfryD + 0.7,
    m.centerX,
    capY + 0.22,
    m.centerZ,
    m.yawRad,
    stoneTrim,
    0.94
  );

  // 5. Pyramidal terracotta or pointed spire roof
  const spireH = seed > 0.45 ? Math.max(3.2, Math.min(7.5, Math.min(w, d) * 0.95)) : Math.max(1.8, Math.min(3.5, Math.min(w, d) * 0.45));
  const spireMetrics: BuildingFootprintMetrics = {
    ...m,
    majorLenM: belfryW + 0.65,
    minorLenM: belfryD + 0.65,
  };
  addPitchedRoof(roofTarget, spireMetrics, capY + 0.46, spireH, 0.15, roofColor);
  return capY + 0.46 + spireH - topY;
}

/**
 * Adds oriented saw-tooth (shed) factory roof ridges with glazed north-light strips
 * and 1-2 tall tapering industrial chimneys with subtle red-orange warning bands.
 */
function addFactoryRoofAndChimneys(
  metalTarget: THREE.BufferGeometry[],
  glassTarget: THREE.BufferGeometry[],
  m: BuildingFootprintMetrics,
  topY: number,
  wallColor: THREE.Color,
  chimneyCount: number,
  seed: number
): void {
  const bayLen = Math.max(4.5, Math.min(9.5, m.majorLenM / Math.max(2, Math.min(5, Math.round(m.majorLenM / 7.0)))));
  const numBays = Math.max(2, Math.min(5, Math.floor(m.majorLenM / bayLen)));
  const actualBay = m.majorLenM / numBays;
  const ridgeH = Math.max(1.8, Math.min(3.2, actualBay * 0.34));
  const halfW = m.minorLenM * 0.5 - 0.12;
  const startU = -m.majorLenM * 0.5;

  const roofMetalColor = wallColor.clone().multiplyScalar(0.78);
  const skylightColor = new THREE.Color(0xc2d8e6);

  const metalPts: number[] = [];
  const endPts: number[] = [];
  const glassPts: number[] = [];

  const pushTri = (arr: number[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) => {
    arr.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };

  for (let b = 0; b < numBays; b++) {
    const x0 = startU + b * actualBay;
    const x1 = x0 + actualBay;
    const xPeak = x0 + actualBay * 0.14; // steep glazed north-light side facing -X

    // Angled metal slope (from peak down to x1)
    pushTri(metalPts, xPeak, ridgeH, halfW, x1, 0, halfW, x1, 0, -halfW);
    pushTri(metalPts, xPeak, ridgeH, halfW, x1, 0, -halfW, xPeak, ridgeH, -halfW);

    // Glazed skylight strip (steep side x0 -> xPeak)
    pushTri(glassPts, x0, 0, -halfW, x0, 0, halfW, xPeak, ridgeH, halfW);
    pushTri(glassPts, x0, 0, -halfW, xPeak, ridgeH, halfW, xPeak, ridgeH, -halfW);

    // Triangular gable end caps (+Z and -Z)
    pushTri(endPts, x0, 0, halfW, x1, 0, halfW, xPeak, ridgeH, halfW);
    pushTri(endPts, x1, 0, -halfW, x0, 0, -halfW, xPeak, ridgeH, -halfW);
  }

  const mGeom = new THREE.BufferGeometry();
  mGeom.setAttribute('position', new THREE.Float32BufferAttribute([...metalPts, ...endPts], 3));
  mGeom.rotateY(-m.yawRad);
  mGeom.translate(m.centerX, topY, m.centerZ);
  metalTarget.push(makeSolidColoredGeom(mGeom, roofMetalColor, 0.90));

  const gGeom = new THREE.BufferGeometry();
  gGeom.setAttribute('position', new THREE.Float32BufferAttribute(glassPts, 3));
  gGeom.rotateY(-m.yawRad);
  gGeom.translate(m.centerX, topY, m.centerZ);
  glassTarget.push(makeSolidColoredGeom(gGeom, skylightColor, 0.95));

  // Tall tapering chimneys (1 or 2)
  const cosY = Math.cos(m.yawRad);
  const sinY = Math.sin(m.yawRad);
  const chimColor = seed > 0.5 ? new THREE.Color(0xa66348) : new THREE.Color(0x6c747e);
  const warnBandColor = new THREE.Color(0xc8553b);
  const cCount = Math.max(0, Math.min(2, chimneyCount));

  for (let c = 0; c < cCount; c++) {
    const chH = 6.5 + (seed * 4.5) - c * 1.4;
    const rBot = Math.max(0.75, Math.min(1.45, Math.min(m.majorLenM, m.minorLenM) * 0.055));
    const rTop = rBot * 0.62;
    const lx = m.majorLenM * (c === 0 ? -0.34 : -0.18);
    const lz = m.minorLenM * (c === 0 ? -0.28 : 0.24);
    const wx = m.centerX + lx * cosY - lz * sinY;
    const wz = m.centerZ + lx * sinY + lz * cosY;

    const stack = new THREE.CylinderGeometry(rTop, rBot, chH, 8, 1);
    stack.translate(wx, topY + chH * 0.5, wz);
    metalTarget.push(makeSolidColoredGeom(stack, chimColor, 0.85));

    // Classic industrial top warning band
    const band = new THREE.CylinderGeometry(rTop * 1.04, rTop * 1.12, 1.05, 8, 1);
    band.translate(wx, topY + chH - 1.15, wz);
    metalTarget.push(makeSolidColoredGeom(band, warnBandColor, 0.95));
  }
}

function createSubtleWallTexture(
  kind: 'warm_masonry' | 'apartment' | 'skyscraper_glass' | 'terracotta_roof' | 'industrial_metal',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'warm_masonry') {
    // Matte Scandinavian plaster (zero noisy/pixelated 4x4 window grids!)
    ctx.fillStyle = '#f6f3ed';
    ctx.fillRect(0, 0, size, size);

    // Whisper-soft warm plaster tonal variation (painterly, never noisy)
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, 'rgba(255, 253, 248, 0.25)');
    grad.addColorStop(0.5, 'rgba(235, 228, 215, 0.08)');
    grad.addColorStop(1, 'rgba(195, 184, 168, 0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Restrained geometric floor-line reveals & slim architectural slit accents (clean & crisp)
    const floors = 3;
    const fh = size / floors;
    for (let f = 0; f < floors; f++) {
      const fy = f * fh;
      // Subtle cornice/slab shadow line
      ctx.fillStyle = 'rgba(120, 108, 94, 0.09)';
      ctx.fillRect(0, fy, size, 3);
      ctx.fillStyle = 'rgba(255, 252, 246, 0.45)';
      ctx.fillRect(0, fy + 3, size, 2);

      // Subtle architectural recess band (soft muted slate-taupe, low contrast)
      const bandY = fy + fh * 0.36;
      const bays = 3;
      const bw = size / bays;
      for (let c = 0; c < bays; c++) {
        const ww = 28;
        const wh = 44;
        const wx = c * bw + (bw - ww) * 0.5;
        ctx.fillStyle = 'rgba(108, 102, 95, 0.11)';
        ctx.fillRect(wx - 2, bandY - 2, ww + 4, wh + 4);
        ctx.fillStyle = 'rgba(92, 98, 106, 0.28)';
        ctx.fillRect(wx, bandY, ww, wh);
        ctx.fillStyle = 'rgba(244, 241, 234, 0.42)';
        ctx.fillRect(wx - 4, bandY + wh, ww + 8, 4);
      }
    }
    // Solid clean bottom corner patch for windowless plinth/flat faces
    ctx.fillStyle = '#f4f0e8';
    ctx.fillRect(0, size - 24, 24, 24);
  } else if (kind === 'apartment') {
    // Clean Scandinavian horizontal floor reveals & calm architectural recesses (zero pixelated grids)
    ctx.fillStyle = '#f5f1ea';
    ctx.fillRect(0, 0, size, size);

    const floors = 4;
    const fh = size / floors;
    for (let f = 0; f < floors; f++) {
      const fy = f * fh;
      // Clean crisp horizontal balcony/slab rhythm
      ctx.fillStyle = 'rgba(255, 253, 249, 0.72)';
      ctx.fillRect(0, fy, size, 8);
      ctx.fillStyle = 'rgba(108, 98, 86, 0.14)';
      ctx.fillRect(0, fy + 8, size, 4);

      // Soft continuous recessed window band (modern Nordic architectural maquette feel)
      const bandY = fy + 42;
      const bandH = 38;
      ctx.fillStyle = 'rgba(95, 102, 110, 0.20)';
      ctx.fillRect(22, bandY, size - 44, bandH);

      // Clean slender vertical plaster piers separating calm loggia bays
      const bays = 4;
      const bw = size / bays;
      for (let c = 0; c <= bays; c++) {
        ctx.fillStyle = '#f4f0e8';
        ctx.fillRect(c * bw - 14, bandY - 2, 28, bandH + 4);
      }
      // Subtle warm stone sill below band
      ctx.fillStyle = 'rgba(128, 118, 104, 0.16)';
      ctx.fillRect(18, bandY + bandH, size - 36, 4);
    }
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(0, size - 24, 24, 24);
  } else if (kind === 'skyscraper_glass') {
    // Muted matte-satin architectural curtain wall with clean spandrel bands
    ctx.fillStyle = '#dfe7ee';
    ctx.fillRect(0, 0, size, size);

    const floors = 4;
    const cols = 4;
    const fh = size / floors;
    const cw = size / cols;
    for (let f = 0; f < floors; f++) {
      const fy = f * fh;
      const grad = ctx.createLinearGradient(0, fy, 0, fy + fh);
      grad.addColorStop(0, '#cfdbe4');
      grad.addColorStop(0.5, '#e8eff5');
      grad.addColorStop(1, '#bccbd7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, fy + 8, size, fh - 16);

      ctx.fillStyle = 'rgba(66, 82, 98, 0.30)';
      ctx.fillRect(0, fy, size, 8);
      ctx.fillStyle = 'rgba(240, 245, 250, 0.45)';
      ctx.fillRect(0, fy + 8, size, 3);

      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = 'rgba(78, 94, 110, 0.20)';
        ctx.fillRect(c * cw, fy, 3, fh);
      }
    }
    ctx.fillStyle = '#c5d3de';
    ctx.fillRect(0, size - 24, 24, 24);
  } else if (kind === 'terracotta_roof') {
    // Soft matte clay roof bands (no harsh high-frequency striping)
    ctx.fillStyle = '#f4efe9';
    ctx.fillRect(0, 0, size, size);
    const cols = 10;
    const cw = size / cols;
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = c % 2 === 0 ? 'rgba(255,248,242,0.12)' : 'rgba(90,50,36,0.07)';
      ctx.fillRect(c * cw, 0, cw, size);
    }
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = 'rgba(84,46,32,0.06)';
      ctx.fillRect(0, y, size, 3);
    }
  } else {
    // Calm architectural precast concrete / standing-seam panel
    ctx.fillStyle = '#eceee9';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(65,75,85,0.06)';
      ctx.fillRect(x, 0, 16, size);
    }
    for (let y = 0; y < size; y += 128) {
      ctx.fillStyle = 'rgba(65,75,85,0.10)';
      ctx.fillRect(0, y, size, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function extrudeBuildingBody(
  b: CompiledBuildingCollider,
  wallCol: THREE.Color,
  roofCol: THREE.Color,
  uvWidthScaleM: number,
  uvHeightScaleM: number,
  useSolidCornerOnFlat: boolean,
  plinthHeightAboveGroundM = 0
): THREE.BufferGeometry | null {
  if (b.polygon.length < 3) return null;

  const shape = new THREE.Shape();
  shape.moveTo(b.polygon[0].x, -b.polygon[0].z);
  for (let k = 1; k < b.polygon.length; k++) {
    shape.lineTo(b.polygon[k].x, -b.polygon[k].z);
  }
  shape.closePath();

  const baseOffset = b.minHeightM > 0.25 ? b.minHeightM : -20;
  const extrudeDepth = Math.max(2, b.heightM - baseOffset);

  let eg: THREE.ExtrudeGeometry;
  try {
    eg = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: false,
      steps: 1,
    });
  } catch {
    return null;
  }

  // Rotate (-PI/2 around X) maps Shape(x, -z) + Z_depth -> (x, y_height, z)
  eg.rotateX(-Math.PI / 2);
  eg.translate(0, b.groundY + baseOffset, 0);
  const nonIdx = eg.index ? eg.toNonIndexed() : eg;
  if (nonIdx !== eg) eg.dispose();
  nonIdx.computeVertexNormals();

  const posAttr = nonIdx.getAttribute('position');
  const normAttr = nonIdx.getAttribute('normal');
  const colArr = new Float32Array(posAttr.count * 3);
  const uvArr = new Float32Array(posAttr.count * 2);

  const topRefY = b.groundY + b.heightM;
  const baseVisY = b.groundY + Math.max(0, b.minHeightM);
  const visSpan = Math.max(3, topRefY - baseVisY);
  const plinthCutY =
    plinthHeightAboveGroundM > 0 && b.minHeightM < 0.8
      ? Math.min(topRefY - 0.8, b.groundY + plinthHeightAboveGroundM)
      : -Infinity;
  const stonePlinthCol = new THREE.Color(PASTELLO_PALETTE.buildingPlinthHex);

  for (let v = 0; v < posAttr.count; v++) {
    const vx = posAttr.getX(v);
    const vy = posAttr.getY(v);
    const vz = posAttr.getZ(v);
    const nx = normAttr ? normAttr.getX(v) : 0;
    const ny = normAttr ? normAttr.getY(v) : 0;
    const nz = normAttr ? normAttr.getZ(v) : 1;

    const isRoof = ny > 0.7;
    const isFlat = isRoof || ny < -0.7;
    const inPlinthBand = !isFlat && plinthCutY > -Infinity && vy <= plinthCutY + 0.05;

    // Ground contact AO near building base + warm stone plinth tint below ~2.2m
    const hT = Math.max(0, Math.min(1, (vy - baseVisY) / visSpan));
    const ao = isRoof ? 1.0 : 0.78 + 0.22 * Math.min(1, hT * 1.8);
    const c = isRoof ? roofCol : inPlinthBand ? stonePlinthCol : wallCol;
    colArr[v * 3] = Math.min(1, c.r * ao);
    colArr[v * 3 + 1] = Math.min(1, c.g * ao);
    colArr[v * 3 + 2] = Math.min(1, c.b * ao);

    if (isFlat || inPlinthBand) {
      if (useSolidCornerOnFlat || inPlinthBand) {
        // Sample solid windowless corner patch so ZERO windows appear in the base plinth!
        uvArr[v * 2] = 0.02;
        uvArr[v * 2 + 1] = 0.02;
      } else {
        uvArr[v * 2] = vx / uvWidthScaleM;
        uvArr[v * 2 + 1] = vz / uvWidthScaleM;
      }
    } else {
      const hLen = Math.max(1e-4, Math.hypot(nx, nz));
      const tx = -nz / hLen;
      const tz = nx / hLen;
      const uvOriginY = plinthCutY > -Infinity ? plinthCutY : topRefY;
      uvArr[v * 2] = (vx * tx + vz * tz) / uvWidthScaleM;
      uvArr[v * 2 + 1] = (vy - uvOriginY) / uvHeightScaleM;
    }
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  nonIdx.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return nonIdx;
}

export const MONUMENT_LIMESTONE_HEX = 0xf5f0e6; // warm sunlit limestone / matte ivory
export const MONUMENT_PLINTH_HEX = 0xebe4d6; // subtle pale socle plinth
export const MONUMENT_EDGE_HEX = 0x3b3833; // restrained warm charcoal architectural linework
export const MONUMENT_DIAMOND_CORAL_HEX = 0xf45d48; // Art of Rally coral landmark diamond

interface MonumentMarkerAnchor {
  x: number;
  y: number;
  z: number;
  name?: string;
  isTower: boolean;
}

function expandPolygonOutwardXZ(
  poly: ReadonlyArray<{ x: number; z: number }>,
  expandM: number
): Array<{ x: number; z: number }> {
  const ring = cleanPolygonRingXZ(poly);
  if (ring.length < 3) return ring;
  const area = signedAreaXZ(ring);
  if (Math.abs(area) < 4) return ring;
  const outwardSign = area >= 0 ? -1 : 1;

  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i - 1 + ring.length) % ring.length];
    const curr = ring[i];
    const next = ring[(i + 1) % ring.length];

    const d1x = curr.x - prev.x;
    const d1z = curr.z - prev.z;
    const l1 = Math.hypot(d1x, d1z);
    const d2x = next.x - curr.x;
    const d2z = next.z - curr.z;
    const l2 = Math.hypot(d2x, d2z);
    if (l1 < 0.1 || l2 < 0.1) return ring;

    const n1x = (-d1z / l1) * outwardSign;
    const n1z = (d1x / l1) * outwardSign;
    const n2x = (-d2z / l2) * outwardSign;
    const n2z = (d2x / l2) * outwardSign;

    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bLen = Math.hypot(bx, bz);
    if (bLen < 0.2) {
      out.push({ x: curr.x + n2x * expandM, z: curr.z + n2z * expandM });
      continue;
    }
    bx /= bLen;
    bz /= bLen;
    const cosHalf = bx * n1x + bz * n1z;
    const miter = Math.min(2.0 * expandM, expandM / Math.max(0.5, Math.abs(cosHalf)));
    out.push({ x: curr.x + bx * miter, z: curr.z + bz * miter });
  }
  const newArea = signedAreaXZ(out);
  if (newArea * area <= 0) return ring;
  return out;
}

function buildMergedArchitecturalEdges(
  sourceGeoms: ReadonlyArray<THREE.BufferGeometry>,
  thresholdAngleDeg = 22
): THREE.LineSegments | null {
  const posChunks: number[] = [];

  for (let i = 0; i < sourceGeoms.length; i++) {
    const src = sourceGeoms[i];
    let edges: THREE.EdgesGeometry;
    try {
      edges = new THREE.EdgesGeometry(src, thresholdAngleDeg);
    } catch {
      continue;
    }
    const pos = edges.getAttribute('position');
    if (pos && pos.count > 0) {
      for (let v = 0; v < pos.count; v++) {
        posChunks.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      }
    }
    edges.dispose();
  }

  if (posChunks.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(posChunks, 3));
  const mat = new THREE.LineBasicMaterial({
    color: MONUMENT_EDGE_HEX,
    transparent: true,
    opacity: 0.22,
  });
  const lines = new THREE.LineSegments(geom, mat);
  lines.name = 'monuments_maquette_edges';
  return lines;
}

function buildCoralLandmarkDiamonds(
  markers: ReadonlyArray<MonumentMarkerAnchor>
): { mesh: THREE.InstancedMesh; updateAnimation: (elapsedSec: number) => void } | null {
  if (markers.length === 0) return null;
  const geom = new THREE.OctahedronGeometry(1.05, 0);
  geom.scale(0.84, 1.48, 0.84);
  const mat = new THREE.MeshStandardMaterial({
    color: MONUMENT_DIAMOND_CORAL_HEX,
    emissive: MONUMENT_DIAMOND_CORAL_HEX,
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.08,
    flatShading: true,
  });
  const mesh = new THREE.InstancedMesh(geom, mat, markers.length);
  mesh.name = 'monuments_maquette_diamonds';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const updateAnimation = (elapsedSec: number) => {
    for (let i = 0; i < markers.length; i++) {
      const mk = markers[i];
      const phase = i * 1.17;
      dummy.position.set(mk.x, mk.y + Math.sin(elapsedSec * 1.85 + phase) * 0.42, mk.z);
      dummy.rotation.set(0, elapsedSec * 1.15 + phase, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  updateAnimation(0);
  return { mesh, updateAnimation };
}

/**
 * Builds all real-world OSM buildings:
 * - Normal buildings (houses, apartments, skyscrapers, factories) keep the sculpted Art of Rally style.
 * - Verified true monuments & historic towers use the sunlit Art of Rally 'Maquette Architettonica Solare':
 *   matte warm ivory limestone (#f5f0e6, flatShading: true, ZERO fake window/brick textures), delicate
 *   warm-charcoal EdgesGeometry linework (~22% opacity), clean light base plinth socles, gently rotating
 *   Coral (#f45d48) geometric diamond landmark markers, and crisp ivory architectural name plaques.
 */
export function buildArtOfRallyBuildingMeshes(params: {
  buildings: CompiledBuildingCollider[];
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  mergeGeometries: (geometries: THREE.BufferGeometry[]) => THREE.BufferGeometry | null;
  onDisposableTexture?: (tex: THREE.Texture) => void;
  onAnimatedUpdate?: (fn: (elapsedSec: number) => void) => void;
}): THREE.Object3D[] {
  const {
    buildings,
    maxAnisotropy,
    isSoftwareGl,
    mergeGeometries,
    onDisposableTexture,
    onAnimatedUpdate,
  } = params;
  if (buildings.length === 0) return [];

  const limit = isSoftwareGl ? 1500 : 2200;
  const count = Math.min(buildings.length, limit);

  const warmMasonryGeoms: THREE.BufferGeometry[] = [];
  const apartmentGeoms: THREE.BufferGeometry[] = [];
  const glassGeoms: THREE.BufferGeometry[] = [];
  const stoneAccentGeoms: THREE.BufferGeometry[] = [];
  const buildingPlinthGeoms: THREE.BufferGeometry[] = [];
  const buildingShadowBandGeoms: THREE.BufferGeometry[] = [];
  const terracottaRoofGeoms: THREE.BufferGeometry[] = [];
  const industrialMetalGeoms: THREE.BufferGeometry[] = [];
  const monumentMaquetteGeoms: THREE.BufferGeometry[] = [];
  const monumentPlinthGeoms: THREE.BufferGeometry[] = [];
  const monumentMarkers: MonumentMarkerAnchor[] = [];

  const plinthStoneCol = new THREE.Color(PASTELLO_PALETTE.buildingPlinthHex);
  const shadowBandCol = new THREE.Color(PASTELLO_PALETTE.buildingShadowBandHex);
  const addRegularBuildingGrounding = (b: CompiledBuildingCollider, heightM: number) => {
    if (b.minHeightM >= 0.8) return;
    const plinthH = Math.min(Math.max(1.4, heightM * 0.42), PASTELLO_PALETTE.buildingPlinthHeightM);
    const expanded = expandPolygonOutwardXZ(b.polygon, 0.24);
    // Solid windowless warm-stone plinth/basamento extending deep underground so slopes NEVER expose windows
    extrudePolygonCap(
      buildingPlinthGeoms,
      expanded,
      b.groundY - 12.0,
      12.0 + plinthH,
      plinthStoneCol,
      0.78
    );
    // Thin dark ambient-occlusion contact shadow skirt hugging the base of the plinth
    const shadowPoly = expandPolygonOutwardXZ(b.polygon, 0.48);
    extrudePolygonCap(
      buildingShadowBandGeoms,
      shadowPoly,
      b.groundY - 6.0,
      6.28,
      shadowBandCol,
      0.70
    );
  };

  const registerMonumentAnchor = (
    rawName: string | undefined,
    cx: number,
    peakY: number,
    cz: number,
    isTower: boolean
  ) => {
    const cleaned = rawName?.trim() || '';
    const norm = cleaned.toLowerCase();
    // Deduplicate multi-part monuments by matching name OR close horizontal proximity (<= 24m)
    for (let k = 0; k < monumentMarkers.length; k++) {
      const existing = monumentMarkers[k];
      const sameName = norm.length >= 2 && existing.name && existing.name.toLowerCase() === norm;
      const dSq = (existing.x - cx) ** 2 + (existing.z - cz) ** 2;
      if (sameName || dSq <= 24 * 24) {
        if (peakY > existing.y) {
          existing.x = cx;
          existing.y = peakY;
          existing.z = cz;
          existing.isTower = isTower;
        }
        if (!existing.name && cleaned.length >= 2) {
          existing.name = cleaned;
        }
        return;
      }
    }
    monumentMarkers.push({
      x: cx,
      y: peakY,
      z: cz,
      ...(cleaned.length >= 2 ? { name: cleaned } : {}),
      isTower,
    });
  };

  for (let i = 0; i < count; i++) {
    const b = buildings[i];
    if (b.polygon.length < 3) continue;

    const info = ensureBuildingClassification({
      polygon: b.polygon,
      centroidX: b.centroidX,
      centroidZ: b.centroidZ,
      heightM: b.heightM,
      minHeightM: b.minHeightM,
      isPart: b.isPart,
      buildingCategory: b.buildingCategory,
      roofStyle: b.roofStyle,
      isChurchLike: b.isChurchLike,
      isTrueMonument: b.isTrueMonument,
      chimneyCount: b.chimneyCount,
      osmKind: b.osmKind,
      name: b.name,
    });
    const { buildingCategory, roofStyle, chimneyCount, metrics: m } = info;
    const seed = hash2D(b.centroidX, b.centroidZ);
    const wallCol = resolveWallColor(buildingCategory, b.color, seed);
    const topY = b.groundY + b.heightM;
    const roofTileCol = new THREE.Color(
      TERRACOTTA_ROOF_PALETTE[Math.floor(seed * TERRACOTTA_ROOF_PALETTE.length) % TERRACOTTA_ROOF_PALETTE.length]
    );
    const stoneTrimCol = new THREE.Color(0xdcd3c4);

    if (buildingCategory === 'historic_tower') {
      // Maquette Architettonica Solare: pure matte limestone ivory (#f5f0e6), flatShading sculptural tiers
      const tierShade = b.isPart ? Math.min(1.03, 0.96 + b.minHeightM * 0.0025) : 1.0;
      const limeCol = new THREE.Color(MONUMENT_LIMESTONE_HEX).multiplyScalar(tierShade);
      const body = extrudeBuildingBody(
        b,
        limeCol,
        limeCol.clone().multiplyScalar(1.02),
        12.0,
        12.0,
        true
      );
      if (body) monumentMaquetteGeoms.push(body);

      // Subtle architectural base socle / plinth wrapping footprint at ground level
      if (b.minHeightM < 0.8) {
        const plinthPoly = expandPolygonOutwardXZ(b.polygon, 0.40);
        extrudePolygonCap(
          monumentPlinthGeoms,
          plinthPoly,
          b.groundY - 0.8,
          1.22,
          new THREE.Color(MONUMENT_PLINTH_HEX),
          0.95
        );
      }

      let peakTopY = topY;
      // Only top tower volume with meaningful shaft height wears the sculpted gallery, belfry & spire
      if (!b.isPart || (b.heightM >= 22 && b.heightM - b.minHeightM >= 12)) {
        const crownCol = limeCol.clone().multiplyScalar(0.99);
        const capCol = limeCol.clone().multiplyScalar(0.96);
        const crownH = addHistoricTowerCrown(
          monumentMaquetteGeoms,
          monumentMaquetteGeoms,
          m,
          topY,
          b.groundY,
          crownCol,
          capCol,
          seed
        );
        peakTopY = topY + crownH;
      }
      registerMonumentAnchor(b.name, m.centerX, peakTopY + 3.0, m.centerZ, true);
      continue;
    }

    if (buildingCategory === 'historic_monument') {
      // Maquette Architettonica Solare: pure matte limestone ivory (#f5f0e6), zero repetitive textures
      const tierShade = b.isPart ? Math.min(1.03, 0.96 + b.minHeightM * 0.003) : 1.0;
      const limeCol = new THREE.Color(MONUMENT_LIMESTONE_HEX).multiplyScalar(tierShade);
      const body = extrudeBuildingBody(
        b,
        limeCol,
        limeCol.clone().multiplyScalar(1.02),
        14.0,
        14.0,
        true
      );
      if (body) monumentMaquetteGeoms.push(body);

      // Subtle architectural base socle / plinth wrapping footprint at ground level
      if (b.minHeightM < 0.8) {
        const plinthPoly = expandPolygonOutwardXZ(b.polygon, 0.42);
        extrudePolygonCap(
          monumentPlinthGeoms,
          plinthPoly,
          b.groundY - 0.8,
          1.18,
          new THREE.Color(MONUMENT_PLINTH_HEX),
          0.95
        );
      }

      // Clean architectural cornice rim tracing exact polygon silhouette
      if (m.majorLenM >= 5 && m.minorLenM >= 4) {
        extrudePolygonCap(
          monumentMaquetteGeoms,
          b.polygon,
          topY - 0.08,
          0.42,
          limeCol.clone().multiplyScalar(0.98),
          0.98
        );
      }

      let peakTopY = topY + 0.42;
      if (roofStyle === 'dome') {
        const baseRoofH = Math.max(1.2, Math.min(2.6, m.minorLenM * 0.14));
        addPolygonHippedRoof(
          monumentMaquetteGeoms,
          b.polygon,
          m,
          topY + 0.34,
          baseRoofH,
          0.18,
          limeCol.clone().multiplyScalar(0.96)
        );
        const domeRadius = Math.max(2.4, Math.min(9.0, m.minorLenM * 0.34));
        if (isPointInPolygonXZ(m.centerX, m.centerZ, b.polygon)) {
          addChurchDomeAndLantern(
            monumentMaquetteGeoms,
            monumentMaquetteGeoms,
            m.centerX,
            topY + 0.34 + baseRoofH * 0.32,
            m.centerZ,
            domeRadius,
            limeCol.clone().multiplyScalar(1.02),
            limeCol.clone().multiplyScalar(0.97)
          );
          peakTopY = topY + baseRoofH + domeRadius * 1.55;
        }
      } else {
        const roofH = Math.max(1.8, Math.min(3.8, m.minorLenM * 0.22));
        addPolygonHippedRoof(
          monumentMaquetteGeoms,
          b.polygon,
          m,
          topY + 0.34,
          roofH,
          0.18,
          limeCol.clone().multiplyScalar(0.96)
        );
        peakTopY = topY + roofH;
      }
      registerMonumentAnchor(b.name, m.centerX, peakTopY + 3.0, m.centerZ, false);
      continue;
    }

    if (buildingCategory === 'factory') {
      const body = extrudeBuildingBody(
        b,
        wallCol,
        wallCol.clone().multiplyScalar(0.75),
        10.0,
        10.0,
        false,
        PASTELLO_PALETTE.buildingPlinthHeightM
      );
      if (body) industrialMetalGeoms.push(body);
      addRegularBuildingGrounding(b, b.heightM);

      const rectangularity = m.areaM2 / Math.max(1, m.majorLenM * m.minorLenM);
      if (rectangularity >= 0.76 && m.majorLenM >= 9 && m.minorLenM >= 6) {
        const insetMetrics: BuildingFootprintMetrics = {
          ...m,
          majorLenM: Math.max(4, m.majorLenM - 0.3),
          minorLenM: Math.max(4, m.minorLenM - 0.3),
        };
        addFactoryRoofAndChimneys(
          industrialMetalGeoms,
          glassGeoms,
          insetMetrics,
          topY,
          wallCol,
          chimneyCount,
          seed
        );
      } else {
        // Irregular industrial footprint: polygon-exact parapet + flush recessed skylight + safe chimney
        addPolygonParapet(industrialMetalGeoms, b.polygon, topY, 0.75, 0.38, wallCol.clone().multiplyScalar(0.84));
        if (isBoxStrictlyInsidePolygonXZ(m.centerX, m.centerZ, 5.5, 3.2, m.yawRad, b.polygon, 0.4)) {
          addOrientedBox(
            glassGeoms,
            5.5,
            0.55,
            3.2,
            m.centerX,
            topY + 0.28,
            m.centerZ,
            m.yawRad,
            new THREE.Color(0xc2d8e6),
            0.95
          );
        }
        if (chimneyCount > 0 && isPointInPolygonXZ(b.centroidX, b.centroidZ, b.polygon)) {
          const chH = 6.5 + seed * 3.5;
          const rBot = 0.95;
          const stack = new THREE.CylinderGeometry(rBot * 0.62, rBot, chH, 8, 1);
          stack.translate(b.centroidX, topY + chH * 0.5, b.centroidZ);
          industrialMetalGeoms.push(makeSolidColoredGeom(stack, new THREE.Color(0x6c747e), 0.85));
        }
      }
      continue;
    }

    if (buildingCategory === 'house') {
      const body = extrudeBuildingBody(
        b,
        wallCol,
        wallCol.clone().multiplyScalar(0.88),
        12.0,
        11.0,
        true,
        PASTELLO_PALETTE.buildingPlinthHeightM
      );
      if (body) warmMasonryGeoms.push(body);
      addRegularBuildingGrounding(b, b.heightM);

      // Polygon-hugging matte terracotta roof (tight <= 0.22m eaves on rectangles; zero overhang on L/curved blocks!)
      const roofH = Math.max(1.6, Math.min(3.5, m.minorLenM * 0.28));
      addPolygonHippedRoof(terracottaRoofGeoms, b.polygon, m, topY, roofH, 0.22, roofTileCol);
      continue;
    }

    if (buildingCategory === 'skyscraper') {
      // Muted satin blue-gray curtain-wall glass with vertical mullions + solid ground plinth
      const body = extrudeBuildingBody(
        b,
        wallCol,
        new THREE.Color(0x98a5b1),
        14.0,
        13.0,
        true,
        PASTELLO_PALETTE.buildingPlinthHeightM
      );
      if (body) glassGeoms.push(body);
      addRegularBuildingGrounding(b, b.heightM);

      // Exact-polygon architectural crown cornice slab
      const crownCol = new THREE.Color(0xcfd6dc);
      const pentCol = new THREE.Color(0x9ea7af);
      extrudePolygonCap(stoneAccentGeoms, b.polygon, topY - 0.06, 0.48, crownCol, 0.95);
      addPolygonParapet(stoneAccentGeoms, b.polygon, topY + 0.38, 0.52, 0.32, crownCol.clone().multiplyScalar(0.95));

      if (m.majorLenM >= 8 && m.minorLenM >= 7) {
        const pw = Math.max(3.4, m.majorLenM * 0.42);
        const pd = Math.max(3.0, m.minorLenM * 0.40);
        const ph = Math.max(1.8, Math.min(4.4, b.heightM * 0.085));
        if (isBoxStrictlyInsidePolygonXZ(m.centerX, m.centerZ, pw, pd, m.yawRad, b.polygon, 0.5)) {
          addOrientedBox(
            stoneAccentGeoms,
            pw,
            ph,
            pd,
            m.centerX,
            topY + 0.42 + ph * 0.5,
            m.centerZ,
            m.yawRad,
            pentCol,
            0.90
          );
        }
      }
      continue;
    }

    // Default: 'apartment' (matte Scandinavian residential block with solid stone plinth & clean parapet)
    const flatGravelCol = new THREE.Color(0xc4bfb6);
    const body = extrudeBuildingBody(
      b,
      wallCol,
      flatGravelCol,
      14.0,
      13.0,
      true,
      PASTELLO_PALETTE.buildingPlinthHeightM
    );
    if (body) apartmentGeoms.push(body);
    addRegularBuildingGrounding(b, b.heightM);

    // Raised parapet rim tracing the actual polygon edges + safe rooftop stair/elevator block
    if (m.majorLenM >= 6 && m.minorLenM >= 5) {
      const parapetCol = wallCol.clone().multiplyScalar(0.94);
      addPolygonParapet(stoneAccentGeoms, b.polygon, topY, 0.68, 0.40, parapetCol);

      if (b.heightM >= 13 && seed > 0.48) {
        const sw = Math.min(4.0, m.majorLenM * 0.28);
        const sd = Math.min(3.4, m.minorLenM * 0.28);
        if (isBoxStrictlyInsidePolygonXZ(m.centerX, m.centerZ, sw, sd, m.yawRad, b.polygon, 0.4)) {
          addOrientedBox(
            stoneAccentGeoms,
            sw,
            1.65,
            sd,
            m.centerX,
            topY + 0.82,
            m.centerZ,
            m.yawRad,
            new THREE.Color(0xc9c4bc),
            0.92
          );
        }
      }
    }
  }

  const out: THREE.Object3D[] = [];
  const finalizeBatch = (
    geoms: THREE.BufferGeometry[],
    matFactory: () => THREE.Material
  ) => {
    if (geoms.length === 0) return;
    const merged = mergeGeometries(geoms);
    for (let i = 0; i < geoms.length; i++) geoms[i].dispose();
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, matFactory());
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    out.push(mesh);
  };

  // Subtle architectural charcoal EdgesGeometry linework (~22% opacity, zero neon)
  const archEdges = buildMergedArchitecturalEdges(monumentMaquetteGeoms, 22);
  if (archEdges) out.push(archEdges);

  // Pure matte warm limestone/ivory sculpture body (#f5f0e6, flatShading: true, zero repetitive textures)
  if (monumentMaquetteGeoms.length > 0) {
    finalizeBatch(
      monumentMaquetteGeoms,
      () =>
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.90,
          metalness: 0.02,
          flatShading: true,
        })
    );
  }

  // Light stone plinth socle around the base of each monument
  if (monumentPlinthGeoms.length > 0) {
    const mergedPlinths = mergeGeometries(monumentPlinthGeoms);
    for (let i = 0; i < monumentPlinthGeoms.length; i++) monumentPlinthGeoms[i].dispose();
    if (mergedPlinths) {
      const plinthMesh = new THREE.Mesh(
        mergedPlinths,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.01,
          flatShading: true,
        })
      );
      plinthMesh.name = 'monuments_maquette_plinths';
      plinthMesh.castShadow = !isSoftwareGl;
      plinthMesh.receiveShadow = true;
      out.push(plinthMesh);
    }
  }

  // Rotating minimalist Coral (#f45d48) geometric diamond landmark markers (1 InstancedMesh draw call)
  if (monumentMarkers.length > 0) {
    const diamondsRig = buildCoralLandmarkDiamonds(monumentMarkers);
    if (diamondsRig) {
      out.push(diamondsRig.mesh);
      onAnimatedUpdate?.(diamondsRig.updateAnimation);
    }

    // Crisp warm ivory architectural name plaques positioned gracefully above each named diamond
    const plaqueInputs: MonumentPlaqueInput[] = [];
    for (let i = 0; i < monumentMarkers.length; i++) {
      const mk = monumentMarkers[i];
      if (!mk.name) continue;
      plaqueInputs.push({
        name: mk.name,
        x: mk.x,
        y: mk.y + 3.0,
        z: mk.z,
        isTower: mk.isTower,
      });
    }
    if (plaqueInputs.length > 0) {
      const plaqueMesh = buildMonumentNamePlaquesMesh(
        plaqueInputs,
        maxAnisotropy,
        onDisposableTexture
      );
      if (plaqueMesh) out.push(plaqueMesh);
    }
  }

  finalizeBatch(buildingPlinthGeoms, () => {
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.01,
      flatShading: true,
    });
  });

  if (buildingShadowBandGeoms.length > 0) {
    const mergedShadow = mergeGeometries(buildingShadowBandGeoms);
    for (let i = 0; i < buildingShadowBandGeoms.length; i++) buildingShadowBandGeoms[i].dispose();
    if (mergedShadow) {
      const shadowMesh = new THREE.Mesh(
        mergedShadow,
        new THREE.MeshBasicMaterial({
          color: PASTELLO_PALETTE.buildingShadowBandHex,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      shadowMesh.name = 'buildings_contact_ao_skirt';
      shadowMesh.renderOrder = 1;
      out.push(shadowMesh);
    }
  }

  finalizeBatch(warmMasonryGeoms, () => {
    const tex = createSubtleWallTexture('warm_masonry', maxAnisotropy);
    onDisposableTexture?.(tex);
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tex,
      roughness: 0.93,
      metalness: 0.01,
    });
  });

  finalizeBatch(apartmentGeoms, () => {
    const tex = createSubtleWallTexture('apartment', maxAnisotropy);
    onDisposableTexture?.(tex);
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tex,
      roughness: 0.92,
      metalness: 0.01,
    });
  });

  finalizeBatch(stoneAccentGeoms, () => {
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.02,
    });
  });

  finalizeBatch(terracottaRoofGeoms, () => {
    const tex = createSubtleWallTexture('terracotta_roof', maxAnisotropy);
    onDisposableTexture?.(tex);
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tex,
      roughness: 0.88,
      metalness: 0.02,
    });
  });

  finalizeBatch(industrialMetalGeoms, () => {
    const tex = createSubtleWallTexture('industrial_metal', maxAnisotropy);
    onDisposableTexture?.(tex);
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tex,
      roughness: 0.72,
      metalness: 0.20,
    });
  });

  if (glassGeoms.length > 0) {
    const mergedGlass = mergeGeometries(glassGeoms);
    for (let i = 0; i < glassGeoms.length; i++) glassGeoms[i].dispose();
    if (mergedGlass) {
      const tex = createSubtleWallTexture('skyscraper_glass', maxAnisotropy);
      onDisposableTexture?.(tex);
      const glassMesh = new THREE.Mesh(
        mergedGlass,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          map: tex,
          roughness: 0.62,
          metalness: 0.08,
          envMapIntensity: 0.25,
        })
      );
      glassMesh.name = 'buildings_glass_facade';
      glassMesh.castShadow = !isSoftwareGl;
      glassMesh.receiveShadow = true;
      out.push(glassMesh);
    }
  }

  return out;
}
