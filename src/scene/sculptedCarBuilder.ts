import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BodyArchetypeId, VehicleSetup } from '../physics/vehicleConfig';
import { BODY_ARCHETYPE_OPTIONS } from '../physics/vehicleConfig';
import type { GraphicStyle } from './graphicStyle';

/** Step 1 sculpted road archetypes */
export type SculptedRoadArchetypeId =
  | 'bubble_classic'
  | 'hatchback'
  | 'sedan_fastback'
  | 'suv_crossover'
  | 'multipla_mpv'
  | 'coupe_gt';

/** Step 2 special sculpted archetypes */
export type SculptedSpecialArchetypeId =
  | 'micro_pod'
  | 'van_camper'
  | 'truck_cab'
  | 'formula_cigar'
  | 'formula_wing'
  | 'lemans_prototype';

export type CarArchetypeId = BodyArchetypeId;

export interface SculptedCarMaterials {
  paintMat: THREE.MeshPhysicalMaterial;
  roofContrastMat: THREE.MeshPhysicalMaterial;
  liveryAccentMat: THREE.MeshStandardMaterial;
  darkCarbonMat: THREE.MeshStandardMaterial;
  claddingMat: THREE.MeshStandardMaterial;
  alloyMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  sideGlassMat: THREE.MeshPhysicalMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  amberMarkerMat: THREE.MeshStandardMaterial;
  exhaustMat: THREE.MeshStandardMaterial;
}

export interface AxleSlotRef {
  id: string;
  isFront: boolean;
  isLeft: boolean;
  z: number;
}

export interface SculptedCarBuildContext {
  setup: VehicleSetup;
  archetype: CarArchetypeId;
  graphicStyle: GraphicStyle;
  isSoftwareGl: boolean;
  targetGroup: THREE.Group;
  trackGeo: <T extends THREE.BufferGeometry>(geo: T) => T;
  mats: SculptedCarMaterials;
  wheelR: number;
  wheelW: number;
  widthOffset: number;
  trackW: number;
  wb: number;
  frontAxleZ: number;
  rearAxleZ: number;
  axleSlots: AxleSlotRef[];
  wheelHubLocalY: number;
  groundLocalY: number;
  heightRel: number;
}

export interface SculptedCarMetrics {
  cowlZ: number;
  roofFrontZ: number;
  roofRearZ: number;
  cabinRearZ: number;
  baseWindshieldY: number;
  cabinTopY: number;
  windshieldWidth: number;
  windshieldHeight: number;
  cabinW: number;
  sillW: number;
  totalBodyLen: number;
  frontEndZ: number;
  rearEndZ: number;
  hasHood: boolean;
  hlLeftPos: THREE.Vector3;
  hlRightPos: THREE.Vector3;
  tlLeftPos: THREE.Vector3;
  tlRightPos: THREE.Vector3;
  /** True for single-seaters & endurance prototypes with central cockpit camera */
  isCenterSeat?: boolean;
  /** False for open-wheel formula cars without windshield wipers */
  hasWindshieldWipers?: boolean;
  /** Optional explicit cockpit camera Z/Y override for open-cockpit / cab-over trucks */
  cockpitAnchorZOverride?: number;
  cockpitEyeYOverride?: number;
  /** Optional flag indicating exposed open wheels (hide vertical strutMesh) */
  isOpenWheel?: boolean;
}

/**
 * Resolve which sculpted archetype to render for a vehicle setup.
 * Priority: explicit setup.bodyShape.bodyArchetype -> exact Garage preset ID -> parametric fallback.
 */
export function resolveCarArchetype(setup: VehicleSetup): CarArchetypeId {
  const explicit = setup.bodyShape.bodyArchetype;
  if (explicit && (BODY_ARCHETYPE_OPTIONS as readonly string[]).includes(explicit)) {
    return explicit;
  }

  const gid = setup.garagePresetId ?? '';
  const variant = setup.bodyShape.bodyVariant ?? 'standard';

  // Exact Garage preset mappings — Step 2 special archetypes
  if (gid === 'microcar_ev_ami' || gid === 'exp_minicar_v8_drift') {
    return 'micro_pod';
  }
  if (gid === 'furgone_lavoro_ducato' || gid === 'furgone_camper' || gid === 'exp_camper_circuito') {
    return 'van_camper';
  }
  if (gid === 'camion_autocarro' || gid === 'exp_camion_dakar') {
    return 'truck_cab';
  }
  if (gid === 'f1_1950' || gid === 'f1_1960') {
    return 'formula_cigar';
  }
  if (
    gid === 'f1_1970' ||
    gid === 'f1_1980_turbo' ||
    gid === 'f1_1990_v10' ||
    gid === 'f1_2000_v10' ||
    gid === 'f1_2010_hybrid' ||
    gid === 'formula_uno_gp' ||
    gid === 'formula_e_gen1' ||
    gid === 'formula_e_gen2' ||
    gid === 'formula_e_gen3_evo'
  ) {
    return 'formula_wing';
  }
  if (gid === 'lemans_hypercar_lmh') {
    return 'lemans_prototype';
  }

  // Exact Garage preset mappings — Step 1 road archetypes
  if (
    gid === 'fiat_500_epoca_70' ||
    gid === 'seg_a_city_car' ||
    gid === 'city_car_ev_500e'
  ) {
    return 'bubble_classic';
  }
  if (
    gid === 'fiat_grande_punto_2009' ||
    gid === 'utilitaria_fwd' ||
    gid === 'seg_c_compatta_diesel'
  ) {
    return 'hatchback';
  }
  if (
    gid === 'seg_d_berlina_sportiva' ||
    gid === 'seg_e_berlina_executive' ||
    gid === 'seg_f_ammiraglia' ||
    gid === 'elettrica_std'
  ) {
    return 'sedan_fastback';
  }
  if (gid === 'fuoristrada_4x4' || gid === 'suv_elettrico_modely') {
    return 'suv_crossover';
  }
  if (
    gid === 'monovolume_multipla' ||
    gid === 'exp_multipla_time_attack' ||
    gid === 'seg_m_monovolume'
  ) {
    return 'multipla_mpv';
  }
  if (gid === 'sportiva_rwd' || gid === 'auto_gt3') {
    return 'coupe_gt';
  }

  // Parametric fallback rules for custom user vehicles built in the Workshop
  if (variant === 'formula') {
    return setup.aeroLevel === 'none' ? 'formula_cigar' : 'formula_wing';
  }
  if (variant === 'prototype') return 'lemans_prototype';
  if (variant === 'camper_van' || setup.bodyType === 'furgone') return 'van_camper';
  if (setup.bodyType === 'camion') return 'truck_cab';
  if (variant === 'monovolume') return 'multipla_mpv';
  if (setup.bodyType === 'suv') return 'suv_crossover';
  if (setup.bodyType === 'sportiva') {
    if (setup.dimensions.wheelbaseM >= 2.78 && setup.dimensions.bodyHeightScale >= 0.94) {
      return 'sedan_fastback';
    }
    return 'coupe_gt';
  }
  if (setup.bodyType === 'utilitaria') {
    if (setup.dimensions.wheelbaseM <= 1.90 && setup.bodyShape.hoodLengthM <= 0.65) {
      return 'micro_pod';
    }
    if (setup.dimensions.wheelbaseM <= 2.34 && setup.bodyShape.hoodLengthM <= 0.85) {
      return 'bubble_classic';
    }
    return 'hatchback';
  }
  return 'hatchback';
}

// ---------------------------------------------------------------------------
// Parametric geometry utilities (crisp lofted hulls, flat-crescent arches, sails)
// ---------------------------------------------------------------------------

interface ProfileKnot {
  u: number; // normalized [0..1] along length (0 = front nose, 1 = rear tail)
  y: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Smooth cosine-eased piecewise interpolation across sorted profile knots */
function sampleSmoothProfile(knots: ProfileKnot[], u: number): number {
  if (u <= knots[0].u) return knots[0].y;
  const last = knots[knots.length - 1];
  if (u >= last.u) return last.y;
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    if (u >= a.u && u <= b.u) {
      const t = (u - a.u) / Math.max(1e-5, b.u - a.u);
      const s = t * t * (3 - 2 * t);
      return a.y + (b.y - a.y) * s;
    }
  }
  return last.y;
}

/** Signed power helper for crisp rounded-rectangle superellipse cross-sections */
function spow(v: number, exp: number): number {
  return Math.sign(v) * Math.pow(Math.abs(v), exp);
}

function computePlanWidthFactor(
  u: number,
  noseTaperLen: number,
  noseMinFrac: number,
  tailTaperLen: number,
  tailMinFrac: number
): number {
  let f = 1.0;
  if (u < noseTaperLen) {
    const t = clamp01(u / Math.max(0.01, noseTaperLen));
    // Gentle rounded corner near the nose, keeping solid flat width for headlights/grille
    f = noseMinFrac + (1 - noseMinFrac) * Math.pow(Math.sin(t * Math.PI * 0.5), 0.52);
  } else if (u > 1 - tailTaperLen) {
    const t = clamp01((1 - u) / Math.max(0.01, tailTaperLen));
    f = tailMinFrac + (1 - tailMinFrac) * Math.pow(Math.sin(t * Math.PI * 0.5), 0.50);
  }
  return f;
}

interface HullStation {
  z: number;
  yBot: number;
  yBelt: number;
  halfWidthBot: number;
  halfWidthMid: number;
  halfWidthBelt: number;
  crownY: number;
}

/**
 * Generates a watertight, outward-wound lofted automotive lower-hull BufferGeometry
 * with crisp flat-ish body panels and refined rounded bevel edges (never puffy balloons!).
 *
 * Winding verified: ring moves top-center -> +X -> bottom -> -X -> top-center;
 * stations move -Z (front) -> +Z (rear), so (dZ x dRing) points strictly OUTWARD.
 */
function buildLoftedHullGeometry(
  stations: HullStation[],
  ringSegs = 32,
  cornerExpX = 0.34,
  cornerExpY = 0.32
): THREE.BufferGeometry {
  const nS = stations.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < nS; i++) {
    const s = stations[i];
    const h = Math.max(0.08, s.yBelt - s.yBot);
    const midY = s.yBot + h * 0.5;
    const uCoord = i / Math.max(1, nS - 1);

    for (let j = 0; j < ringSegs; j++) {
      // theta = 0 at top center (0, yBelt+crown), PI/2 at right (+X), PI at bottom, 3PI/2 at left (-X)
      const theta = (j / ringSegs) * Math.PI * 2;
      const sx = Math.sin(theta);
      const cy = Math.cos(theta);

      // Crisp automotive rounded-trapezoid superellipse (flat doors, flat hood/deck, tight clean bevels!)
      const rX = spow(sx, cornerExpX);
      const rY = spow(cy, cornerExpY);

      let w: number;
      if (cy >= 0.25) {
        const t = (cy - 0.25) / 0.75;
        w = s.halfWidthMid + (s.halfWidthBelt - s.halfWidthMid) * t;
      } else if (cy >= -0.35) {
        w = s.halfWidthMid;
      } else {
        const t = (-cy - 0.35) / 0.65;
        w = s.halfWidthMid + (s.halfWidthBot - s.halfWidthMid) * t;
      }

      const x = rX * w;
      let y = midY + rY * (h * 0.5);
      // Gentle convex crown only along the upper deck/hood center
      if (cy > 0.35) {
        const cAmt = (cy - 0.35) / 0.65;
        y += Math.pow(cAmt, 1.45) * s.crownY * (1 - Math.abs(sx) * 0.45);
      }

      positions.push(x, y, s.z);
      uvs.push(uCoord, j / ringSegs);
    }
  }

  // Side surface quads
  for (let i = 0; i < nS - 1; i++) {
    const rowA = i * ringSegs;
    const rowB = (i + 1) * ringSegs;
    for (let j = 0; j < ringSegs; j++) {
      const jNext = (j + 1) % ringSegs;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowA + jNext;
      const d = rowB + jNext;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Front cap (-Z outward) — nearly flat fascia with subtle 1.5cm stamp crown
  const front = stations[0];
  const frontCenterIdx = positions.length / 3;
  positions.push(0, (front.yBot + front.yBelt) * 0.5 + front.crownY * 0.22, front.z - 0.015);
  uvs.push(0.5, 0.5);
  for (let j = 0; j < ringSegs; j++) {
    const jNext = (j + 1) % ringSegs;
    indices.push(frontCenterIdx, j, jNext);
  }

  // Rear cap (+Z outward) — crisp vertical-ish tailgate/bumper end
  const rear = stations[nS - 1];
  const rearBase = (nS - 1) * ringSegs;
  const rearCenterIdx = positions.length / 3;
  positions.push(0, (rear.yBot + rear.yBelt) * 0.5 + rear.crownY * 0.20, rear.z + 0.012);
  uvs.push(0.5, 0.5);
  for (let j = 0; j < ringSegs; j++) {
    const jNext = (j + 1) % ringSegs;
    indices.push(rearCenterIdx, rearBase + jNext, rearBase + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a smooth crowned roof shell with real tumblehome side rails & crisp rounded edges.
 */
function buildSculptedRoofShell(
  roofFrontZ: number,
  roofRearZ: number,
  roofHalfWFront: number,
  roofHalfWRear: number,
  roofFrontY: number,
  roofPeakY: number,
  roofRearY: number,
  thickness: number,
  crownSide: number,
  segZ = 14,
  segX = 20
): THREE.BufferGeometry {
  const stations: HullStation[] = [];
  for (let i = 0; i <= segZ; i++) {
    const t = i / segZ;
    const z = THREE.MathUtils.lerp(roofFrontZ, roofRearZ, t);
    const halfWBase = THREE.MathUtils.lerp(roofHalfWFront, roofHalfWRear, t);
    const edgeRound =
      t < 0.06
        ? 0.96 + 0.04 * smoothstep(0, 0.06, t)
        : t > 0.94
          ? 0.96 + 0.04 * smoothstep(1, 0.94, t)
          : 1.0;
    const halfW = halfWBase * edgeRound;

    let yTop: number;
    if (t < 0.42) {
      const k = t / 0.42;
      yTop = roofFrontY + (roofPeakY - roofFrontY) * Math.sin(k * Math.PI * 0.5);
    } else {
      const k = (t - 0.42) / 0.58;
      yTop = roofPeakY - (roofPeakY - roofRearY) * (k * k * (2.2 - 1.2 * k));
    }
    stations.push({
      z,
      yBot: yTop - thickness,
      yBelt: yTop,
      halfWidthBot: halfW * 1.015,
      halfWidthMid: halfW,
      halfWidthBelt: halfW * 0.955,
      crownY: crownSide * (0.78 + 0.22 * Math.sin(t * Math.PI)),
    });
  }
  return buildLoftedHullGeometry(stations, Math.max(20, segX), 0.36, 0.42);
}

/**
 * Adds a crisp chamfered automotive pillar beam between two 3D points (no cylindrical sausage rounding).
 */
function addBeamBetween(
  group: THREE.Group,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  width: number,
  depth: number,
  mat: THREE.Material,
  castShadow: boolean
): void {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = Math.max(0.03, dir.length());
  dir.normalize();
  const bevel = Math.min(width, depth) * 0.11;
  const geo = trackGeo(new RoundedBoxGeometry(width, len, depth, 1, bevel));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.addVectors(p1, p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  mesh.castShadow = castShadow;
  group.add(mesh);
}

/**
 * Builds a crisp flat-faceted trapezoidal C-pillar sail bridging beltline to roof with real tumblehome.
 * Uses split (non-indexed) face normals so flat sheet-metal edges never shade like a round sausage tube.
 */
function buildSideSailPanel(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  sideSign: -1 | 1,
  botFront: [number, number, number],
  botRear: [number, number, number],
  topRear: [number, number, number],
  topFront: [number, number, number],
  thick: number
): THREE.BufferGeometry {
  const inset = sideSign * -thick;
  const p = [
    botFront,
    botRear,
    topRear,
    topFront,
    [botFront[0] + inset, botFront[1], botFront[2]],
    [botRear[0] + inset, botRear[1], botRear[2]],
    [topRear[0] + inset, topRear[1], topRear[2]],
    [topFront[0] + inset, topFront[1], topFront[2]],
  ];
  const verts = new Float32Array(p.flat());
  const idx =
    sideSign === 1
      ? [
          0, 2, 1, 0, 3, 2, // outer (+X)
          4, 5, 6, 4, 6, 7, // inner (-X)
          0, 4, 7, 0, 7, 3, // front edge
          1, 2, 6, 1, 6, 5, // rear edge
          3, 7, 6, 3, 6, 2, // top edge
          0, 1, 5, 0, 5, 4, // bottom edge
        ]
      : [
          0, 1, 2, 0, 2, 3, // outer (-X)
          4, 6, 5, 4, 7, 6, // inner (+X)
          0, 7, 4, 0, 3, 7, // front edge
          1, 6, 2, 1, 5, 6, // rear edge
          3, 6, 7, 3, 2, 6, // top edge
          0, 5, 1, 0, 4, 5, // bottom edge
        ];
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  indexed.setIndex(idx);
  const flatGeo = indexed.toNonIndexed();
  indexed.dispose();
  flatGeo.computeVertexNormals();
  return trackGeo(flatGeo);
}

/**
 * Adds a smooth planar/slightly curved quad with outward normals and DoubleSide glass friendliness.
 */
function buildQuadGeo(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number]
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3)
  );
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return trackGeo(geo);
}

/**
 * Generates an extruded flat crescent fender eyebrow lip (replaces puffy torus tubes!).
 * Lies in the Y-Z plane centered at (0,0,0), extruding along +X by `extrudeDepth`.
 */
function buildArchFlareGeo(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  innerR: number,
  outerR: number,
  extrudeDepth: number,
  bevelSize = 0.012
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const segs = 22;
  const startA = 0.02;
  const endA = Math.PI - 0.02;
  for (let i = 0; i <= segs; i++) {
    const a = startA + ((endA - startA) * i) / segs;
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startA + ((endA - startA) * i) / segs;
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: bevelSize * 0.7,
    bevelSize: bevelSize * 0.65,
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Rotate so shape (X,Y) maps into vehicle (Z,Y) and extrusion depth goes along X
  geo.rotateY(Math.PI / 2);
  geo.translate(-extrudeDepth * 0.5, 0, 0);
  geo.computeVertexNormals();
  return trackGeo(geo);
}

/** Shared ultra-matte rubberized dark wheel-well liner material (zero plastic glare!). */
const WHEEL_WELL_LINER_MAT = new THREE.MeshStandardMaterial({
  color: 0x0e1116,
  metalness: 0.0,
  roughness: 0.98,
  envMapIntensity: 0.05,
});

/**
 * Adds cleanly oriented upper semicircle wheel-well arch drums + flat-stamped eyebrow flares.
 * Guarantees crisp tire clearance, matte inner liners, and seamless flank bridging even on wide-track customs.
 */
function addWheelArches(
  ctx: SculptedCarBuildContext,
  sillBottomY: number,
  bodyHalfW: number,
  archMat: THREE.Material,
  flareHeight: number,
  flareDepth: number,
  useRuggedCladding: boolean,
  maxArchTopY?: number
): void {
  const { targetGroup, trackGeo, mats, wheelR, wheelW, widthOffset, trackW, axleSlots, wheelHubLocalY } = ctx;
  const rawWellRadius = wheelR * (useRuggedCladding ? 1.21 : 1.17);
  const archCenterY = Math.max(sillBottomY + 0.004, wheelHubLocalY);
  const clampedMaxRadius =
    maxArchTopY !== undefined
      ? Math.max(wheelR * 1.07, maxArchTopY - archCenterY - flareHeight * 0.4)
      : rawWellRadius;
  const wellRadius = Math.min(rawWellRadius, clampedMaxRadius);

  // Build dark upper-half wheel-well arch liner with unit X depth [-0.5 .. +0.5] so we scale it exact per slot
  const archSegs = 24;
  const wellPos: number[] = [];
  const wellIdx: number[] = [];
  for (let i = 0; i <= archSegs; i++) {
    const a = (i / archSegs) * Math.PI;
    const y = Math.sin(a) * wellRadius;
    const z = Math.cos(a) * wellRadius;
    wellPos.push(-0.5, y, z, 0.5, y, z);
    if (i < archSegs) {
      const k = i * 2;
      wellIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      wellIdx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const wellGeo = new THREE.BufferGeometry();
  wellGeo.setAttribute('position', new THREE.Float32BufferAttribute(wellPos, 3));
  wellGeo.setIndex(wellIdx);
  wellGeo.computeVertexNormals();
  trackGeo(wellGeo);

  // Dark upper-semicircle inner backing disc (faces outward inside wheel arch)
  const backPos: number[] = [0, 0, 0];
  const backIdx: number[] = [];
  for (let i = 0; i <= archSegs; i++) {
    const a = (i / archSegs) * Math.PI;
    backPos.push(0, Math.sin(a) * wellRadius, Math.cos(a) * wellRadius);
    if (i > 0) {
      backIdx.push(0, i, i + 1, 0, i + 1, i);
    }
  }
  const backDiscGeo = new THREE.BufferGeometry();
  backDiscGeo.setAttribute('position', new THREE.Float32BufferAttribute(backPos, 3));
  backDiscGeo.setIndex(backIdx);
  backDiscGeo.computeVertexNormals();
  trackGeo(backDiscGeo);

  // Determine exact outer fender edge & effective depth so flare ALWAYS bridges cleanly into the body flank
  const absWheelCenterX = trackW * 0.5 + widthOffset;
  const absWheelOuterX = absWheelCenterX + wheelW * 0.5;
  const targetOuterX = Math.max(bodyHalfW + 0.020, absWheelOuterX + 0.016);
  const bodyAnchorX = Math.min(bodyHalfW * 0.90, absWheelOuterX - wheelW * 0.65);
  const effectiveFlareDepth = Math.max(
    flareDepth,
    Math.min(0.16, targetOuterX - bodyAnchorX + 0.012)
  );
  const innerBackingX = Math.max(
    0.20,
    Math.min(bodyHalfW * 0.64, absWheelCenterX - wheelW * 0.52 - 0.025)
  );
  const linerOuterX = targetOuterX - 0.008;
  const linerSpanX = Math.max(wheelW + 0.02, linerOuterX - innerBackingX);
  const linerCenterX = (innerBackingX + linerOuterX) * 0.5;

  // Sleek flat-extruded crescent eyebrow flare with generous visible gap around the tire tread
  const flareGeo = buildArchFlareGeo(
    trackGeo,
    wellRadius - 0.004,
    wellRadius + flareHeight,
    effectiveFlareDepth,
    useRuggedCladding ? 0.008 : 0.005
  );

  for (const slot of axleSlots) {
    const sideSign = slot.isLeft ? -1 : 1;

    const wellMesh = new THREE.Mesh(wellGeo, WHEEL_WELL_LINER_MAT);
    wellMesh.position.set(sideSign * linerCenterX, archCenterY, slot.z);
    wellMesh.scale.x = linerSpanX;
    targetGroup.add(wellMesh);

    const backMesh = new THREE.Mesh(backDiscGeo, WHEEL_WELL_LINER_MAT);
    backMesh.position.set(sideSign * innerBackingX, archCenterY, slot.z);
    targetGroup.add(backMesh);

    // Seat the flare's OUTER face cleanly at targetOuterX, overlapping into the flank with zero gap
    const flareX = targetOuterX - effectiveFlareDepth * 0.5;
    const lipMesh = new THREE.Mesh(flareGeo, useRuggedCladding ? mats.claddingMat : archMat);
    lipMesh.position.set(sideSign * flareX, archCenterY, slot.z);
    lipMesh.castShadow = !ctx.isSoftwareGl;
    targetGroup.add(lipMesh);
  }
}

/**
 * Adds sculpted aerodynamic side mirrors mounted neatly on the front A-pillar shoulder.
 */
function addSculptedMirrors(
  ctx: SculptedCarBuildContext,
  mirrorX: number,
  mirrorY: number,
  mirrorZ: number,
  classicChrome: boolean
): void {
  const { targetGroup, trackGeo, mats } = ctx;
  const capGeo = trackGeo(new RoundedBoxGeometry(0.165, 0.088, 0.11, 3, 0.032));
  const stalkGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.030, 0.040));
  const lensGeo = trackGeo(new THREE.PlaneGeometry(0.115, 0.060));

  for (const s of [-1, 1] as const) {
    const g = new THREE.Group();
    g.position.set(s * mirrorX, mirrorY, mirrorZ);

    const stalk = new THREE.Mesh(stalkGeo, mats.darkCarbonMat);
    stalk.position.set(-s * 0.045, -0.020, 0);
    stalk.rotation.z = s * 0.34;
    g.add(stalk);

    const cap = new THREE.Mesh(capGeo, classicChrome ? mats.alloyMat : mats.paintMat);
    cap.rotation.y = s * -0.14;
    cap.castShadow = !ctx.isSoftwareGl;
    g.add(cap);

    const lens = new THREE.Mesh(lensGeo, mats.glassMat);
    lens.position.set(0, 0, 0.056);
    lens.rotation.y = s * -0.14;
    g.add(lens);

    targetGroup.add(g);
  }
}

/**
 * Adds subtle recessed door handles along both flanks.
 */
function addDoorHandles(
  ctx: SculptedCarBuildContext,
  halfBodyW: number,
  yHandle: number,
  zPositions: number[],
  chromeHandles: boolean
): void {
  const { targetGroup, trackGeo, mats } = ctx;
  const hGeo = trackGeo(new RoundedBoxGeometry(0.030, 0.028, 0.16, 2, 0.009));
  const mat = chromeHandles ? mats.alloyMat : mats.paintMat;
  for (const hz of zPositions) {
    for (const s of [-1, 1] as const) {
      const m = new THREE.Mesh(hGeo, mat);
      m.position.set(s * (halfBodyW + 0.014), yHandle, hz);
      targetGroup.add(m);
    }
  }
}

// ---------------------------------------------------------------------------
// Archetype specification table (crisp proportions per car icon)
// ---------------------------------------------------------------------------

interface ArchetypeSpec {
  tumblehome: number; // fraction inward from beltline to roof [0.11 .. 0.175]
  cornerExpX: number; // superellipse sharpness (0.28 crisp, 0.50 rounder)
  cornerExpY: number;
  frontOverhangScale: number;
  rearOverhangScale: number;
  noseTaperLen: number;
  noseMinFrac: number;
  tailTaperLen: number;
  tailMinFrac: number;
  fenderFlare: number; // subtle muscular haunch over axles
  beltlineBaseOffset: number; // relative to wheel top
  roofCrown: number;
  hoodSlopeDrop: number; // height drop from cowl to nose
  noseLipHeight: number;
  rearSlopeDrop: number; // height drop from rear belt to rear tail edge
  rearDeckRatio: number; // 0 = hatch, 0.3..0.44 = coupe/sedan trunk
  roofRearRatio: number; // fraction of cabin top extending back to C-pillar
  isClassicRound: boolean;
  isMultiplaStep: boolean;
  isSuvCladding: boolean;
  isGtAero: boolean;
  useFloatingRoof: boolean;
  hasRoofRails: boolean;
}

function getArchetypeSpec(
  archetype: CarArchetypeId,
  setup: VehicleSetup
): ArchetypeSpec {
  const gid = setup.garagePresetId ?? '';
  switch (archetype) {
    case 'bubble_classic':
      return {
        tumblehome: 0.165,
        cornerExpX: 0.50,
        cornerExpY: 0.46,
        frontOverhangScale: 0.72,
        rearOverhangScale: 0.72,
        noseTaperLen: 0.22,
        noseMinFrac: 0.80,
        tailTaperLen: 0.20,
        tailMinFrac: 0.82,
        fenderFlare: 0.036,
        beltlineBaseOffset: 0.13,
        roofCrown: 0.105,
        hoodSlopeDrop: 0.12,
        noseLipHeight: 0.24,
        rearSlopeDrop: 0.09,
        rearDeckRatio: 0.14,
        roofRearRatio: 0.68,
        isClassicRound: true,
        isMultiplaStep: false,
        isSuvCladding: false,
        isGtAero: false,
        useFloatingRoof: false,
        hasRoofRails: false,
      };
    case 'hatchback':
      return {
        tumblehome: 0.135,
        cornerExpX: 0.32,
        cornerExpY: 0.30,
        frontOverhangScale: 0.86,
        rearOverhangScale: 0.78,
        noseTaperLen: 0.19,
        noseMinFrac: 0.84,
        tailTaperLen: 0.14,
        tailMinFrac: 0.88,
        fenderFlare: 0.042,
        beltlineBaseOffset: 0.16,
        roofCrown: 0.056,
        hoodSlopeDrop: 0.18,
        noseLipHeight: 0.26,
        rearSlopeDrop: 0.03,
        rearDeckRatio: 0.05,
        roofRearRatio: 0.85,
        isClassicRound: false,
        isMultiplaStep: false,
        isSuvCladding: false,
        isGtAero: false,
        useFloatingRoof: false,
        hasRoofRails: false,
      };
    case 'sedan_fastback':
      return {
        tumblehome: 0.15,
        cornerExpX: 0.30,
        cornerExpY: 0.28,
        frontOverhangScale: 0.94,
        rearOverhangScale: 0.94,
        noseTaperLen: 0.20,
        noseMinFrac: 0.84,
        tailTaperLen: 0.17,
        tailMinFrac: 0.86,
        fenderFlare: 0.048,
        beltlineBaseOffset: 0.15,
        roofCrown: 0.048,
        hoodSlopeDrop: 0.16,
        noseLipHeight: 0.23,
        rearSlopeDrop: 0.04,
        rearDeckRatio: gid === 'elettrica_std' ? 0.28 : 0.38,
        roofRearRatio: gid === 'elettrica_std' ? 0.62 : 0.66,
        isClassicRound: false,
        isMultiplaStep: false,
        isSuvCladding: false,
        isGtAero: false,
        useFloatingRoof: false,
        hasRoofRails: false,
      };
    case 'suv_crossover':
      return {
        tumblehome: 0.12,
        cornerExpX: 0.26,
        cornerExpY: 0.26,
        frontOverhangScale: 0.88,
        rearOverhangScale: 0.86,
        noseTaperLen: 0.15,
        noseMinFrac: 0.88,
        tailTaperLen: 0.12,
        tailMinFrac: 0.91,
        fenderFlare: 0.058,
        beltlineBaseOffset: 0.22,
        roofCrown: 0.046,
        hoodSlopeDrop: 0.10,
        noseLipHeight: 0.34,
        rearSlopeDrop: 0.02,
        rearDeckRatio: 0.06,
        roofRearRatio: 0.90,
        isClassicRound: false,
        isMultiplaStep: false,
        isSuvCladding: true,
        isGtAero: false,
        useFloatingRoof: false,
        hasRoofRails: true,
      };
    case 'multipla_mpv': {
      const isMultipla =
        gid === 'monovolume_multipla' || gid === 'exp_multipla_time_attack';
      return {
        tumblehome: 0.115,
        cornerExpX: 0.30,
        cornerExpY: 0.28,
        frontOverhangScale: 0.78,
        rearOverhangScale: 0.72,
        noseTaperLen: 0.16,
        noseMinFrac: 0.88,
        tailTaperLen: 0.11,
        tailMinFrac: 0.92,
        fenderFlare: gid === 'exp_multipla_time_attack' ? 0.088 : 0.036,
        beltlineBaseOffset: 0.18,
        roofCrown: 0.058,
        hoodSlopeDrop: isMultipla ? 0.20 : 0.17,
        noseLipHeight: 0.26,
        rearSlopeDrop: 0.02,
        rearDeckRatio: 0.03,
        roofRearRatio: 0.93,
        isClassicRound: false,
        isMultiplaStep: isMultipla,
        isSuvCladding: false,
        isGtAero: gid === 'exp_multipla_time_attack',
        useFloatingRoof: true,
        hasRoofRails: false,
      };
    }
    case 'coupe_gt':
      return {
        tumblehome: 0.17,
        cornerExpX: 0.34,
        cornerExpY: 0.32,
        frontOverhangScale: 0.94,
        rearOverhangScale: 0.88,
        noseTaperLen: 0.22,
        noseMinFrac: 0.80,
        tailTaperLen: 0.16,
        tailMinFrac: 0.86,
        fenderFlare: gid === 'auto_gt3' ? 0.082 : 0.064,
        beltlineBaseOffset: 0.11,
        roofCrown: 0.044,
        hoodSlopeDrop: 0.19,
        noseLipHeight: 0.20,
        rearSlopeDrop: 0.03,
        rearDeckRatio: 0.28,
        roofRearRatio: 0.56,
        isClassicRound: false,
        isMultiplaStep: false,
        isSuvCladding: false,
        isGtAero: true,
        useFloatingRoof: false,
        hasRoofRails: false,
      };
    default:
      return getArchetypeSpec('hatchback', setup);
  }
}

// ---------------------------------------------------------------------------
// Unified sculpted road-car builder driven by ArchetypeSpec
// ---------------------------------------------------------------------------

function buildSculptedRoadCar(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    archetype,
    graphicStyle,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    wheelW,
    widthOffset,
    trackW,
    wb,
    frontAxleZ,
    rearAxleZ,
    axleSlots,
    wheelHubLocalY,
    groundLocalY,
    heightRel,
  } = ctx;

  const dim = setup.dimensions;
  const shape = setup.bodyShape;
  const spec = getArchetypeSpec(archetype, setup);
  const gid = setup.garagePresetId ?? '';
  const isVintage500 = gid === 'fiat_500_epoca_70';
  const isEv = setup.engineType === 'electric';
  const isGt3 = gid === 'auto_gt3' || gid === 'exp_multipla_time_attack';
  const isHotWheels = graphicStyle === 'hot_wheels';
  const castShad = !isSoftwareGl;

  // Parametric outer dimensions tied directly to Workshop sliders
  const bodyHalfW = trackW * 0.5 + widthOffset + (spec.isGtAero ? 0.085 : 0.048);
  const bodyW = bodyHalfW * 2;

  const sillBottomY =
    groundLocalY +
    Math.max(0.055, Math.min(0.46, dim.groundClearanceM * (spec.isSuvCladding ? 0.96 : 0.90)));
  const wheelTopY = wheelHubLocalY + wheelR;

  const frontOverhang = Math.max(
    wheelR + 0.24,
    Math.min(1.06, shape.hoodLengthM * 0.72 * spec.frontOverhangScale + wheelR * 0.34)
  );
  const rearOverhang = Math.max(
    wheelR + 0.22,
    Math.min(1.10, shape.rearLengthM * 0.76 * spec.rearOverhangScale + wheelR * 0.30)
  );
  const frontEndZ = frontAxleZ - frontOverhang;
  const rearEndZ = rearAxleZ + rearOverhang;
  const totalBodyLen = rearEndZ - frontEndZ;

  // Key longitudinal landmarks (parametric via hoodLengthM / rearLengthM / windshieldRake)
  const rawHoodLen = Math.max(0.48, Math.min(wb * 0.62, shape.hoodLengthM * 0.92));
  const cowlZ = Math.min(
    frontAxleZ + wb * 0.38,
    Math.max(frontEndZ + rawHoodLen, frontEndZ + 0.52)
  );

  const beltY = Math.max(
    sillBottomY + 0.34,
    wheelTopY + spec.beltlineBaseOffset * heightRel
  );
  const cabinHeight = Math.max(
    0.40,
    Math.min(1.08, shape.cabinHeightM * (archetype === 'coupe_gt' ? 0.88 : 0.94))
  );
  const cabinTopY = beltY + cabinHeight;

  const noseY = Math.max(
    sillBottomY + spec.noseLipHeight,
    beltY - spec.hoodSlopeDrop * heightRel
  );
  const rearBeltY = Math.max(
    sillBottomY + 0.38,
    beltY -
      spec.rearSlopeDrop * 0.3 +
      (archetype === 'hatchback' || archetype === 'suv_crossover' || archetype === 'multipla_mpv'
        ? 0.03
        : 0)
  );
  const tailEdgeY = Math.max(
    sillBottomY + 0.34,
    rearBeltY - spec.rearSlopeDrop * heightRel
  );

  const rake = Math.max(0.18, Math.min(1.0, shape.windshieldRake));
  const wsRunZ = Math.max(
    0.26,
    Math.min(0.95, cabinHeight * (0.42 + rake * 0.72) * (spec.isMultiplaStep ? 0.64 : 1.0))
  );
  const roofFrontZ = Math.min(rearAxleZ + 0.12, cowlZ + wsRunZ);

  const cabinRearZ = Math.min(
    rearEndZ - (spec.rearDeckRatio > 0.22 ? 0.30 : 0.05),
    Math.max(roofFrontZ + 0.45, rearEndZ - shape.rearLengthM * spec.rearDeckRatio * 0.72)
  );
  const rearGlassRunZ = Math.max(
    0.16,
    (cabinRearZ - roofFrontZ) * (1 - spec.roofRearRatio)
  );
  const roofRearZ = Math.max(roofFrontZ + 0.36, cabinRearZ - rearGlassRunZ);

  // Tumblehome widths (11.5%–17% inward taper from shoulder beltline to roof)
  const roofHalfWFront = bodyHalfW * (1 - spec.tumblehome);
  const roofHalfWRear = bodyHalfW * (1 - spec.tumblehome * 0.94);

  // Smooth lower-body side profile knots along normalized u [0..1]
  // IMPORTANT: keep nose/tail high until very close to u=0 / u=1 so bumpers & lights sit FLUSH!
  const uCowl = clamp01((cowlZ - frontEndZ) / totalBodyLen);
  const uRearCab = clamp01((cabinRearZ - frontEndZ) / totalBodyLen);

  const beltKnots: ProfileKnot[] = spec.isMultiplaStep
    ? [
        { u: 0.0, y: noseY - 0.03 },
        { u: 0.03, y: noseY },
        { u: Math.max(0.08, uCowl - 0.10), y: noseY + 0.06 },
        // Iconic Multipla steep shelf step rising sharply right before the windshield!
        { u: Math.max(0.11, uCowl - 0.045), y: beltY - 0.12 },
        { u: uCowl, y: beltY },
        { u: 0.55, y: beltY + 0.02 },
        { u: uRearCab, y: rearBeltY },
        { u: 0.985, y: rearBeltY - 0.02 },
        { u: 1.0, y: rearBeltY - 0.05 },
      ]
    : spec.isClassicRound
      ? [
          { u: 0.0, y: noseY - 0.04 },
          { u: 0.05, y: noseY },
          { u: uCowl, y: beltY - 0.01 },
          { u: 0.5, y: beltY + 0.01 },
          { u: uRearCab, y: rearBeltY - 0.01 },
          { u: 0.96, y: tailEdgeY },
          { u: 1.0, y: tailEdgeY - 0.05 },
        ]
      : [
          { u: 0.0, y: noseY - 0.03 },
          { u: 0.035, y: noseY },
          { u: Math.max(0.08, uCowl * 0.65), y: noseY + (beltY - noseY) * 0.64 },
          { u: uCowl, y: beltY },
          { u: (uCowl + uRearCab) * 0.5, y: (beltY + rearBeltY) * 0.5 + 0.015 },
          { u: uRearCab, y: rearBeltY },
          { u: 0.985, y: tailEdgeY },
          { u: 1.0, y: tailEdgeY - 0.03 },
        ];

  const stations: HullStation[] = [];
  const numStations = 52;
  const archCutR = wheelR * (spec.isSuvCladding ? 1.23 : 1.19);

  for (let i = 0; i <= numStations; i++) {
    const u = i / numStations;
    const z = THREE.MathUtils.lerp(frontEndZ, rearEndZ, u);
    const planF = computePlanWidthFactor(
      u,
      spec.noseTaperLen,
      spec.noseMinFrac,
      spec.tailTaperLen,
      spec.tailMinFrac
    );

    // Muscular fender haunch widening near front & rear axle stations
    let flare = 0;
    for (const slot of axleSlots) {
      const dist = Math.abs(z - slot.z);
      if (dist < archCutR * 1.50) {
        const k = Math.cos((dist / (archCutR * 1.50)) * Math.PI * 0.5);
        flare = Math.max(flare, spec.fenderFlare * k * k);
      }
    }

    // Wheel-arch lower-sill cutout raised clearly above tire tread so arches show real clearance
    let archLift = 0;
    for (const slot of axleSlots) {
      const dist = Math.abs(z - slot.z);
      if (dist < archCutR) {
        const arc = Math.sqrt(Math.max(0, 1 - (dist / archCutR) ** 2));
        const rawTargetArchY =
          wheelHubLocalY + wheelR * (spec.isSuvCladding ? 1.18 : 1.14) * arc;
        const maxSafeArchY = beltY - 0.048;
        const targetArchY = Math.max(sillBottomY, Math.min(maxSafeArchY, rawTargetArchY));
        archLift = Math.max(archLift, targetArchY - sillBottomY);
      }
    }

    // Slight crisp bumper overhang bevel at very front/rear bottom edge
    const endLift =
      u < 0.025 ? (1 - u / 0.025) * 0.035 : u > 0.97 ? ((u - 0.97) / 0.03) * 0.045 : 0;

    const yBot = sillBottomY + endLift + archLift * 0.96;
    const yBelt = sampleSmoothProfile(beltKnots, u);
    const wBelt = (bodyHalfW + flare * 0.85) * planF;
    const wMid = (bodyHalfW + flare * 1.02 + 0.012) * planF;
    // Slight clean tuck around axles without caving deeply inward away from the flare
    const wBot = (bodyHalfW * 0.92 + flare * 0.20 - archLift * 0.08) * planF;
    const hoodCrown =
      u < uCowl
        ? (spec.isClassicRound ? 0.068 : 0.034)
        : u > uRearCab
          ? (spec.isClassicRound ? 0.056 : 0.024)
          : 0.016;

    stations.push({
      z,
      yBot,
      yBelt: Math.max(yBot + 0.14, yBelt),
      halfWidthBot: Math.max(0.28, wBot),
      halfWidthMid: Math.max(0.32, wMid),
      halfWidthBelt: Math.max(0.30, wBelt),
      crownY: hoodCrown * planF,
    });
  }

  // Helper to sample exact hull flank half-width at any Z
  const hullMidHalfWAtZ = (z: number) => {
    const u = clamp01((z - frontEndZ) / totalBodyLen);
    return (
      bodyHalfW *
      computePlanWidthFactor(
        u,
        spec.noseTaperLen,
        spec.noseMinFrac,
        spec.tailTaperLen,
        spec.tailMinFrac
      )
    );
  };

  // 1. Primary sculpted lower body shell
  const hullGeo = trackGeo(
    buildLoftedHullGeometry(stations, 32, spec.cornerExpX, spec.cornerExpY)
  );
  const hullMesh = new THREE.Mesh(hullGeo, mats.paintMat);
  hullMesh.castShadow = castShad;
  hullMesh.receiveShadow = true;
  targetGroup.add(hullMesh);

  // Dark solid underbody floor pan so car never reads hollow from low angles
  const floorPanGeo = trackGeo(
    new RoundedBoxGeometry(bodyW * 0.72, 0.055, totalBodyLen * 0.88, 1, 0.02)
  );
  const floorPan = new THREE.Mesh(floorPanGeo, mats.darkCarbonMat);
  floorPan.position.set(0, sillBottomY + 0.028, (frontEndZ + rearEndZ) * 0.5);
  targetGroup.add(floorPan);

  // Rugged SUV matte-black lower rocker cladding strips between wheel arches
  if (spec.isSuvCladding) {
    const rockerLen = Math.max(0.4, wb - wheelR * 2.18);
    const rockerGeo = trackGeo(new RoundedBoxGeometry(0.085, 0.17, rockerLen, 2, 0.028));
    for (const s of [-1, 1] as const) {
      const rock = new THREE.Mesh(rockerGeo, mats.claddingMat);
      rock.position.set(
        s * (bodyHalfW + 0.008),
        sillBottomY + 0.092,
        (frontAxleZ + rearAxleZ) * 0.5
      );
      rock.castShadow = castShad;
      targetGroup.add(rock);
    }
  }

  // 2. Cleanly oriented wheel-well arch drums + slim flat-stamped eyebrow flares
  addWheelArches(
    ctx,
    sillBottomY,
    bodyHalfW,
    mats.paintMat,
    spec.isSuvCladding ? 0.038 : spec.isGtAero ? 0.032 : 0.024,
    spec.isSuvCladding ? 0.046 : spec.isGtAero ? 0.042 : 0.032,
    spec.isSuvCladding,
    beltY - 0.032
  );

  // 3. Sculpted roof cap with tumblehome + crowned dome (overlaps pillar tops seamlessly!)
  const roofMat =
    archetype === 'bubble_classic' || graphicStyle === 'motorsport_pro'
      ? mats.paintMat
      : spec.useFloatingRoof
        ? mats.darkCarbonMat
        : mats.roofContrastMat;

  const roofGeo = trackGeo(
    buildSculptedRoofShell(
      roofFrontZ - 0.025,
      roofRearZ + 0.025,
      roofHalfWFront + 0.020,
      roofHalfWRear + 0.020,
      cabinTopY - (spec.isClassicRound ? 0.048 : 0.022),
      cabinTopY + (spec.isClassicRound ? 0.042 : 0.015),
      cabinTopY - (spec.isClassicRound ? 0.068 : 0.028),
      0.060,
      spec.roofCrown
    )
  );
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.castShadow = castShad;
  roofMesh.receiveShadow = true;
  targetGroup.add(roofMesh);

  // 4. Crisp flush pillars (A, B, flat-faceted C-pillar sails, optional D) tucked neatly under the roof edge
  const pillarMat = spec.useFloatingRoof ? mats.darkCarbonMat : mats.paintMat;
  const cowlHalfW = Math.min(bodyHalfW * 0.91, hullMidHalfWAtZ(cowlZ) * 0.96);
  const rearCabHalfW = Math.min(bodyHalfW * 0.90, hullMidHalfWAtZ(cabinRearZ) * 0.95);
  const baseWsY = beltY - 0.02;
  const pillarTopY = cabinTopY - 0.028;
  const aWidth = spec.isMultiplaStep ? 0.042 : 0.048;

  const sailLenBot =
    archetype === 'coupe_gt'
      ? 0.34
      : archetype === 'sedan_fastback'
        ? 0.28
        : archetype === 'bubble_classic'
          ? 0.20
          : 0.22;
  const sailLenTop =
    archetype === 'coupe_gt'
      ? 0.22
      : archetype === 'sedan_fastback'
        ? 0.20
        : 0.16;
  const beltEndZ = Math.max(cowlZ + 0.18, cabinRearZ - sailLenBot + 0.02);
  const beltEndFrac = clamp01((beltEndZ - cowlZ) / Math.max(0.1, cabinRearZ - cowlZ));
  const beltEndY = THREE.MathUtils.lerp(beltY, rearBeltY, beltEndFrac);
  const beltStartHalfW = Math.min(cowlHalfW, hullMidHalfWAtZ(cowlZ + 0.04) * 0.955);
  const beltEndHalfW = Math.min(rearCabHalfW, hullMidHalfWAtZ(beltEndZ) * 0.955);

  for (const s of [-1, 1] as const) {
    // A-pillar (tucked cleanly into roof shell underside & cowl)
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * (cowlHalfW - 0.008), baseWsY - 0.01, cowlZ + 0.03),
      new THREE.Vector3(s * (roofHalfWFront - 0.008), pillarTopY - 0.008, roofFrontZ + 0.024),
      aWidth,
      0.056,
      pillarMat,
      castShad
    );
    // Slim flush black lower window-sill rubber weatherstrip ending neatly at the C-pillar sail
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * beltStartHalfW, beltY - 0.002, cowlZ + 0.04),
      new THREE.Vector3(s * beltEndHalfW, beltEndY - 0.002, beltEndZ),
      0.020,
      0.020,
      mats.darkCarbonMat,
      false
    );
    // B-pillar (thin flush blacked-out trim tucked strictly underneath the roof shell)
    const bZ = THREE.MathUtils.lerp(cowlZ, beltEndZ, 0.54);
    const bTopFrac = clamp01((bZ - cowlZ) / Math.max(0.1, cabinRearZ - cowlZ));
    const bTopZ = THREE.MathUtils.lerp(roofFrontZ, roofRearZ, bTopFrac);
    const bBotHalfW = THREE.MathUtils.lerp(beltStartHalfW, beltEndHalfW, 0.54) - 0.006;
    const bTopHalfW = THREE.MathUtils.lerp(roofHalfWFront, roofHalfWRear, bTopFrac) - 0.012;
    const bBotY = THREE.MathUtils.lerp(beltY, rearBeltY, bTopFrac) - 0.010;
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * bBotHalfW, bBotY, bZ),
      new THREE.Vector3(s * bTopHalfW, pillarTopY - 0.014, bTopZ),
      0.024,
      0.054,
      mats.darkCarbonMat,
      castShad
    );
    // Flat-faceted C-pillar sail panel tucked flush under the roof edge and into the quarter shoulder
    const sailTopY = cabinTopY - (spec.isClassicRound ? 0.052 : 0.030);
    const sailFrontBotX = Math.min(rearCabHalfW - 0.004, hullMidHalfWAtZ(cabinRearZ - sailLenBot) * 0.955);
    const sailGeo = buildSideSailPanel(
      trackGeo,
      s,
      [s * sailFrontBotX, rearBeltY - 0.026, cabinRearZ - sailLenBot],
      [s * (rearCabHalfW - 0.004), rearBeltY - 0.026, cabinRearZ + 0.004],
      [s * (roofHalfWRear - 0.004), sailTopY, roofRearZ + 0.018],
      [s * (roofHalfWRear - 0.004), pillarTopY - 0.006, roofRearZ - sailLenTop],
      0.052
    );
    const sailMesh = new THREE.Mesh(sailGeo, pillarMat);
    sailMesh.castShadow = castShad;
    targetGroup.add(sailMesh);

    // Optional D-pillar divider on SUV/MPV (thin flush trim tucked under roof)
    if (archetype === 'suv_crossover' || archetype === 'multipla_mpv') {
      const dZ = THREE.MathUtils.lerp(bZ, beltEndZ, 0.56);
      const dFrac = clamp01((dZ - cowlZ) / Math.max(0.1, cabinRearZ - cowlZ));
      const dTopZ = THREE.MathUtils.lerp(bTopZ, roofRearZ - sailLenTop, 0.56);
      const dBotHalfW = THREE.MathUtils.lerp(bBotHalfW, sailFrontBotX - 0.006, 0.56);
      const dTopHalfW = THREE.MathUtils.lerp(bTopHalfW, roofHalfWRear - 0.012, 0.56);
      addBeamBetween(
        targetGroup,
        trackGeo,
        new THREE.Vector3(s * dBotHalfW, THREE.MathUtils.lerp(beltY, rearBeltY, dFrac) - 0.006, dZ),
        new THREE.Vector3(s * dTopHalfW, pillarTopY - 0.014, dTopZ),
        0.022,
        0.040,
        mats.darkCarbonMat,
        false
      );
    }
  }

  // 5. Recessed wraparound glazing (windshield uses glassMat so cockpit view stays crystal clear!)
  const wsLen = Math.hypot(roofFrontZ - cowlZ, cabinTopY - baseWsY);
  const wsMidY = (baseWsY + cabinTopY) * 0.5 - 0.01;
  const wsMidZ = (cowlZ + roofFrontZ) * 0.5 + 0.01;
  const wsSlopeAngle = Math.atan2(roofFrontZ - cowlZ, Math.max(0.08, cabinTopY - baseWsY));
  const wsWidth = Math.max(0.88, (cowlHalfW + roofHalfWFront) * 0.92);

  const windshieldMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(wsWidth, wsLen * 0.97)),
    mats.glassMat
  );
  windshieldMesh.position.set(0, wsMidY, wsMidZ);
  windshieldMesh.rotation.x = wsSlopeAngle;
  windshieldMesh.renderOrder = 5;
  targetGroup.add(windshieldMesh);

  // Subtle recessed dark interior seat silhouettes behind front cabin — HIDDEN in cockpit view!
  const seatsGroup = new THREE.Group();
  seatsGroup.userData.hideInCockpit = true;
  const seatBackGeo = trackGeo(
    new RoundedBoxGeometry(0.40, Math.max(0.30, cabinHeight * 0.58), 0.13, 2, 0.036)
  );
  for (const sx of [-1, 1] as const) {
    const seat = new THREE.Mesh(seatBackGeo, mats.darkCarbonMat);
    seat.position.set(sx * bodyHalfW * 0.36, beltY + cabinHeight * 0.21, cowlZ + 0.78);
    seat.rotation.x = 0.16;
    seatsGroup.add(seat);
  }
  targetGroup.add(seatsGroup);

  // Side windows inset neatly inside the beltline/roof/C-pillar sail planes
  const leftSideGlass = new THREE.Mesh(
    buildQuadGeo(
      trackGeo,
      [-beltStartHalfW + 0.022, baseWsY + 0.02, cowlZ + 0.06],
      [-beltEndHalfW + 0.022, beltEndY + 0.012, beltEndZ + 0.02],
      [-roofHalfWRear + 0.032, pillarTopY - 0.012, roofRearZ - sailLenTop + 0.02],
      [-roofHalfWFront + 0.028, pillarTopY - 0.012, roofFrontZ + 0.04]
    ),
    mats.sideGlassMat
  );
  leftSideGlass.renderOrder = 4;
  targetGroup.add(leftSideGlass);

  const rightSideGlass = new THREE.Mesh(
    buildQuadGeo(
      trackGeo,
      [beltEndHalfW - 0.022, beltEndY + 0.012, beltEndZ + 0.02],
      [beltStartHalfW - 0.022, baseWsY + 0.02, cowlZ + 0.06],
      [roofHalfWFront - 0.028, pillarTopY - 0.012, roofFrontZ + 0.04],
      [roofHalfWRear - 0.032, pillarTopY - 0.012, roofRearZ - sailLenTop + 0.02]
    ),
    mats.sideGlassMat
  );
  rightSideGlass.renderOrder = 4;
  targetGroup.add(rightSideGlass);

  // Rear window / fastback glass tucked flush inside the C-pillar sails with zero overhang
  const rearGlassTopY = cabinTopY - (spec.isClassicRound ? 0.064 : 0.038);
  const rearGlass = new THREE.Mesh(
    buildQuadGeo(
      trackGeo,
      [-roofHalfWRear + 0.048, rearGlassTopY, roofRearZ + 0.010],
      [-rearCabHalfW + 0.056, rearBeltY + 0.004, cabinRearZ - 0.012],
      [rearCabHalfW - 0.056, rearBeltY + 0.004, cabinRearZ - 0.012],
      [roofHalfWRear - 0.048, rearGlassTopY, roofRearZ + 0.010]
    ),
    mats.sideGlassMat
  );
  rearGlass.renderOrder = 4;
  targetGroup.add(rearGlass);

  // 6. Sculpted mirrors & door handles
  addSculptedMirrors(
    ctx,
    cowlHalfW + 0.082,
    beltY + 0.08,
    cowlZ + 0.14,
    isVintage500
  );
  const handleZs =
    archetype === 'coupe_gt' || archetype === 'bubble_classic'
      ? [cowlZ + (cabinRearZ - cowlZ) * 0.56]
      : [cowlZ + (cabinRearZ - cowlZ) * 0.34, cowlZ + (cabinRearZ - cowlZ) * 0.68];
  addDoorHandles(
    ctx,
    bodyHalfW,
    beltY - 0.09,
    handleZs,
    isVintage500 || archetype === 'sedan_fastback'
  );

  // 7. Signature Front Fascia (Flush Headlights, Grille, Splitters, Multipla Pods!)
  const frontW = hullMidHalfWAtZ(frontEndZ + 0.02) * 2;
  const hlY = spec.isClassicRound
    ? noseY - 0.04
    : spec.isSuvCladding
      ? noseY - 0.08
      : noseY - 0.07;
  const hlSpread = frontW * 0.35;
  const hlZ = frontEndZ + 0.02;

  const hlLeftPos = new THREE.Vector3(-hlSpread, hlY, hlZ - 0.08);
  const hlRightPos = new THREE.Vector3(hlSpread, hlY, hlZ - 0.08);

  if (spec.isClassicRound) {
    // Classic Fiat 500 / 500e / City Car round chrome-ringed headlamps + flush bumper
    const podGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.11, 20));
    podGeo.rotateX(Math.PI / 2);
    const lensGeo = trackGeo(new THREE.CircleGeometry(0.090, 20));
    const ringGeo = trackGeo(new THREE.TorusGeometry(0.095, 0.014, 8, 20));

    for (const s of [-1, 1] as const) {
      const pod = new THREE.Mesh(podGeo, mats.paintMat);
      pod.position.set(s * hlSpread, hlY + 0.02, hlZ + 0.03);
      targetGroup.add(pod);

      const ring = new THREE.Mesh(ringGeo, mats.alloyMat);
      ring.position.set(s * hlSpread, hlY + 0.02, hlZ - 0.025);
      targetGroup.add(ring);

      const lens = new THREE.Mesh(lensGeo, mats.headlightMat);
      lens.position.set(s * hlSpread, hlY + 0.02, hlZ - 0.028);
      lens.rotation.y = Math.PI;
      targetGroup.add(lens);

      const ind = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.04, 12)).rotateX(Math.PI / 2),
        mats.amberMarkerMat
      );
      ind.position.set(s * (hlSpread * 0.94), hlY - 0.11, hlZ + 0.002);
      targetGroup.add(ind);
    }

    const frontBumper = new THREE.Mesh(
      trackGeo(
        new RoundedBoxGeometry(frontW * 0.96, isVintage500 ? 0.068 : 0.115, 0.10, 3, 0.030)
      ),
      isVintage500 ? mats.alloyMat : mats.paintMat
    );
    frontBumper.position.set(0, sillBottomY + 0.12, frontEndZ - 0.01);
    targetGroup.add(frontBumper);

    if (!isVintage500) {
      const smileGrille = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(frontW * 0.44, 0.078, 0.045, 2, 0.022)),
        mats.darkCarbonMat
      );
      smileGrille.position.set(0, sillBottomY + 0.21, frontEndZ - 0.006);
      targetGroup.add(smileGrille);
    }
  } else {
    // Flush sculpted headlights seated snugly into the front corner bevel
    const hlW = spec.isGtAero ? 0.34 : 0.28;
    const hlH = spec.isSuvCladding ? 0.10 : 0.078;
    const hlGeo = trackGeo(new RoundedBoxGeometry(hlW, hlH, 0.11, 2, 0.022));
    for (const s of [-1, 1] as const) {
      const lamp = new THREE.Mesh(hlGeo, mats.headlightMat);
      lamp.position.set(s * hlSpread, hlY, hlZ + 0.004);
      lamp.rotation.y = s * -0.04;
      lamp.rotation.z = s * (spec.isGtAero ? 0.05 : 0.025);
      targetGroup.add(lamp);
    }

    // Front grille treatment
    const grilleW =
      archetype === 'sedan_fastback'
        ? frontW * 0.38
        : archetype === 'suv_crossover'
          ? frontW * 0.50
          : frontW * 0.46;
    const grilleH = archetype === 'suv_crossover' ? 0.175 : 0.125;
    if (!isEv) {
      const grille = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(grilleW, grilleH, 0.06, 2, 0.020)),
        mats.darkCarbonMat
      );
      grille.position.set(0, sillBottomY + grilleH * 0.5 + 0.13, frontEndZ + 0.005);
      targetGroup.add(grille);

      if (archetype === 'sedan_fastback' || archetype === 'suv_crossover') {
        const trim = new THREE.Mesh(
          trackGeo(new RoundedBoxGeometry(grilleW + 0.036, grilleH + 0.032, 0.044, 2, 0.018)),
          mats.alloyMat
        );
        trim.position.set(0, sillBottomY + grilleH * 0.5 + 0.13, frontEndZ + 0.016);
        targetGroup.add(trim);
      }
    }

    // Iconic Fiat Multipla stepped hood shelf with TWIN ROUND HIGH-BEAM PODS under the windshield!
    if (spec.isMultiplaStep) {
      const podGeo = trackGeo(
        new THREE.CylinderGeometry(0.082, 0.095, 0.14, 18)
      ).rotateX(Math.PI / 2);
      const podLensGeo = trackGeo(new THREE.CircleGeometry(0.068, 18));
      const podY = beltY - 0.085;
      const podZ = cowlZ - 0.15;
      const podX = bodyHalfW * 0.62;
      for (const s of [-1, 1] as const) {
        const pod = new THREE.Mesh(podGeo, mats.paintMat);
        pod.position.set(s * podX, podY, podZ);
        targetGroup.add(pod);

        const lens = new THREE.Mesh(podLensGeo, mats.headlightMat);
        lens.position.set(s * podX, podY, podZ - 0.072);
        lens.rotation.y = Math.PI;
        targetGroup.add(lens);
      }
    }

    // Lower front intake / splitter / SUV skid plate
    if (spec.isGtAero) {
      const splitter = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(frontW * 1.02, 0.038, 0.22, 2, 0.014)),
        mats.darkCarbonMat
      );
      splitter.position.set(0, sillBottomY + 0.028, frontEndZ - 0.04);
      targetGroup.add(splitter);
    } else if (spec.isSuvCladding) {
      const skid = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(frontW * 0.56, 0.105, 0.08, 2, 0.022)),
        mats.alloyMat
      );
      skid.position.set(0, sillBottomY + 0.075, frontEndZ + 0.004);
      targetGroup.add(skid);
    } else {
      const lowerIntake = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(frontW * 0.56, 0.078, 0.05, 2, 0.018)),
        mats.darkCarbonMat
      );
      lowerIntake.position.set(0, sillBottomY + 0.095, frontEndZ + 0.01);
      targetGroup.add(lowerIntake);
    }
  }

  // 8. Signature Rear Fascia (Flush Taillights, License Pocket, Bumper/Diffuser, Exhausts, Spoilers!)
  const rearW = hullMidHalfWAtZ(rearEndZ - 0.02) * 2;
  const tlY = spec.isClassicRound
    ? tailEdgeY - 0.16
    : archetype === 'coupe_gt'
      ? rearBeltY - 0.135
      : rearBeltY - 0.15;
  const tlSpread = rearW * 0.34;
  const tlZ = rearEndZ + 0.008;

  const tlLeftPos = new THREE.Vector3(-tlSpread, tlY, tlZ + 0.06);
  const tlRightPos = new THREE.Vector3(tlSpread, tlY, tlZ + 0.06);

  // Flush sculpted lower license plate recess on every rear bumper/tailgate
  const platePocket = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.46, 0.115, 0.032, 2, 0.010)),
    mats.darkCarbonMat
  );
  platePocket.position.set(
    0,
    spec.isClassicRound ? sillBottomY + 0.25 : tlY - 0.05,
    rearEndZ + 0.008
  );
  targetGroup.add(platePocket);

  if (spec.isClassicRound) {
    const tlGeo = trackGeo(new RoundedBoxGeometry(0.105, 0.18, 0.068, 3, 0.032));
    for (const s of [-1, 1] as const) {
      const tl = new THREE.Mesh(tlGeo, mats.brakeLightMaterial);
      tl.position.set(s * tlSpread, tlY, tlZ + 0.012);
      targetGroup.add(tl);
    }
    const rearBumper = new THREE.Mesh(
      trackGeo(
        new RoundedBoxGeometry(rearW * 0.96, isVintage500 ? 0.068 : 0.115, 0.10, 3, 0.030)
      ),
      isVintage500 ? mats.alloyMat : mats.paintMat
    );
    rearBumper.position.set(0, sillBottomY + 0.12, rearEndZ + 0.018);
    targetGroup.add(rearBumper);

    // Classic rear engine cooling louvers on vintage Fiat 500
    if (isVintage500) {
      const louverGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.014, 0.022));
      for (let i = 0; i < 4; i++) {
        const l = new THREE.Mesh(louverGeo, mats.darkCarbonMat);
        l.position.set(0, tailEdgeY - 0.06 - i * 0.032, rearEndZ + 0.015);
        targetGroup.add(l);
      }
    }
  } else {
    const tlW = archetype === 'sedan_fastback' || archetype === 'coupe_gt' ? 0.38 : 0.30;
    const tlH = archetype === 'hatchback' ? 0.125 : archetype === 'coupe_gt' ? 0.095 : 0.088;
    const tlGeo = trackGeo(new RoundedBoxGeometry(tlW, tlH, 0.095, 2, 0.022));
    for (const s of [-1, 1] as const) {
      const tl = new THREE.Mesh(tlGeo, mats.brakeLightMaterial);
      tl.position.set(s * tlSpread, tlY, tlZ);
      tl.rotation.y = s * -0.02;
      targetGroup.add(tl);
    }
    // Center high-mounted stop bar on hatchbacks/SUVs/MPVs
    if (
      archetype === 'hatchback' ||
      archetype === 'suv_crossover' ||
      archetype === 'multipla_mpv'
    ) {
      const chmsl = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.38, 0.026, 0.04)),
        mats.brakeLightMaterial
      );
      chmsl.position.set(0, cabinTopY - 0.03, roofRearZ + 0.03);
      targetGroup.add(chmsl);
    }
  }

  // Rear diffuser / SUV skid plate + exhaust pipes seated flush on rear bumper
  if (spec.isGtAero) {
    const diff = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(rearW * 0.88, 0.15, 0.14, 2, 0.024)),
      mats.darkCarbonMat
    );
    diff.position.set(0, sillBottomY + 0.082, rearEndZ - 0.01);
    targetGroup.add(diff);

    const strakeGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.105, 0.12));
    for (const sx of [-0.28, -0.09, 0.09, 0.28]) {
      const st = new THREE.Mesh(strakeGeo, mats.darkCarbonMat);
      st.position.set(sx * rearW, sillBottomY + 0.072, rearEndZ + 0.025);
      targetGroup.add(st);
    }
  } else if (spec.isSuvCladding) {
    const rearSkid = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(rearW * 0.60, 0.115, 0.075, 2, 0.022)),
      mats.alloyMat
    );
    rearSkid.position.set(0, sillBottomY + 0.082, rearEndZ + 0.002);
    targetGroup.add(rearSkid);
  }

  if (!isEv) {
    const exGeo = trackGeo(
      new THREE.CylinderGeometry(0.036, 0.040, 0.15, 12)
    ).rotateX(Math.PI / 2);
    const exXs = spec.isGtAero || archetype === 'sedan_fastback' ? [-0.29, 0.29] : [-0.27];
    for (const ex of exXs) {
      const pipe = new THREE.Mesh(exGeo, mats.exhaustMat);
      pipe.position.set(ex * rearW, sillBottomY + 0.082, rearEndZ + 0.02);
      targetGroup.add(pipe);
    }
  }

  // 9. Class-Specific Sculpted Accessories (SUV Roof Rails, GT Wing / Ducktail, Hatch Spoiler)
  if (spec.hasRoofRails) {
    const railLen = Math.max(0.7, (roofRearZ - roofFrontZ) * 0.86);
    const railGeo = trackGeo(new RoundedBoxGeometry(0.044, 0.048, railLen, 2, 0.016));
    for (const s of [-1, 1] as const) {
      const rail = new THREE.Mesh(railGeo, mats.alloyMat);
      rail.position.set(
        s * (THREE.MathUtils.lerp(roofHalfWFront, roofHalfWRear, 0.5) * 0.80),
        cabinTopY + 0.036,
        (roofFrontZ + roofRearZ) * 0.5
      );
      targetGroup.add(rail);
    }
  }

  if (archetype === 'hatchback') {
    const hatchSpoiler = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(roofHalfWRear * 1.92, 0.044, 0.17, 2, 0.016)),
      isHotWheels ? mats.roofContrastMat : mats.paintMat
    );
    hatchSpoiler.position.set(0, cabinTopY - 0.015, roofRearZ + 0.04);
    hatchSpoiler.rotation.x = 0.08;
    hatchSpoiler.castShadow = castShad;
    targetGroup.add(hatchSpoiler);
  }

  if (spec.isGtAero) {
    if (isGt3) {
      // Full GT3 airfoil rear wing on twin swan-neck pylons
      const wingY = cabinTopY + 0.04;
      const wingZ = rearEndZ - 0.08;
      const wingW = bodyW * 0.96;
      const wingShape = new THREE.Shape();
      wingShape.moveTo(-0.15, 0.01);
      wingShape.quadraticCurveTo(0.0, 0.055, 0.16, 0.008);
      wingShape.quadraticCurveTo(0.0, -0.006, -0.15, 0.01);
      const wingGeo = trackGeo(
        new THREE.ExtrudeGeometry(wingShape, {
          depth: wingW,
          bevelEnabled: true,
          bevelThickness: 0.012,
          bevelSize: 0.01,
          bevelSegments: 2,
        })
      );
      wingGeo.center();
      wingGeo.rotateY(Math.PI / 2);
      const wing = new THREE.Mesh(wingGeo, mats.darkCarbonMat);
      wing.position.set(0, wingY, wingZ);
      wing.rotation.x = 0.14;
      wing.castShadow = castShad;
      targetGroup.add(wing);

      const epGeo = trackGeo(new RoundedBoxGeometry(0.025, 0.19, 0.34, 2, 0.01));
      for (const s of [-1, 1] as const) {
        const ep = new THREE.Mesh(epGeo, mats.liveryAccentMat);
        ep.position.set(s * (wingW * 0.5 + 0.01), wingY, wingZ);
        targetGroup.add(ep);

        addBeamBetween(
          targetGroup,
          trackGeo,
          new THREE.Vector3(s * bodyHalfW * 0.36, rearBeltY - 0.02, rearEndZ - 0.22),
          new THREE.Vector3(s * bodyHalfW * 0.36, wingY - 0.01, wingZ),
          0.036,
          0.09,
          mats.darkCarbonMat,
          castShad
        );
      }
    } else {
      // Elegant sculpted coupe ducktail lip spoiler seated flush on the deck edge
      const ducktail = new THREE.Mesh(
        trackGeo(new RoundedBoxGeometry(rearW * 0.88, 0.052, 0.15, 2, 0.020)),
        mats.paintMat
      );
      ducktail.position.set(0, rearBeltY - 0.004, rearEndZ - 0.08);
      ducktail.rotation.x = -0.26;
      ducktail.castShadow = castShad;
      targetGroup.add(ducktail);
    }
  }

  return {
    cowlZ,
    roofFrontZ,
    roofRearZ,
    cabinRearZ,
    baseWindshieldY: baseWsY,
    cabinTopY,
    windshieldWidth: wsWidth,
    windshieldHeight: Math.max(0.32, cabinTopY - baseWsY),
    cabinW: bodyW * 0.90,
    sillW: bodyW,
    totalBodyLen,
    frontEndZ,
    rearEndZ,
    hasHood: true,
    hlLeftPos,
    hlRightPos,
    tlLeftPos,
    tlRightPos,
  };
}

// ---------------------------------------------------------------------------
// Step 2 Shared Helpers (Open-wheel wishbones & stylized visible driver)
// ---------------------------------------------------------------------------

/**
 * Adds sleek double-wishbone suspension arms connecting the monocoque/gearbox
 * directly to each exposed wheel hub (front and rear).
 */
function addOpenWheelWishbones(
  ctx: SculptedCarBuildContext,
  chassisHalfWFront: number,
  chassisHalfWRear: number,
  chassisYFront: number,
  chassisYRear: number,
  armRadius: number
): void {
  const { targetGroup, trackGeo, mats, trackW, widthOffset, axleSlots, wheelHubLocalY, isSoftwareGl } = ctx;
  const castShad = !isSoftwareGl;

  for (const slot of axleSlots) {
    const s = slot.isLeft ? -1 : 1;
    const hubX = s * (trackW * 0.5 + widthOffset);
    const inX = s * (slot.isFront ? chassisHalfWFront : chassisHalfWRear);
    const baseY = slot.isFront ? chassisYFront : chassisYRear;
    const spreadZ = slot.isFront ? 0.19 : 0.16;

    // Upper A-arm (front & rear legs)
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(inX, baseY + 0.11, slot.z - spreadZ),
      new THREE.Vector3(hubX - s * 0.04, wheelHubLocalY + 0.085, slot.z),
      armRadius,
      armRadius * 1.45,
      mats.darkCarbonMat,
      castShad
    );
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(inX, baseY + 0.11, slot.z + spreadZ * 0.85),
      new THREE.Vector3(hubX - s * 0.04, wheelHubLocalY + 0.085, slot.z),
      armRadius,
      armRadius * 1.45,
      mats.darkCarbonMat,
      castShad
    );
    // Lower A-arm (front & rear legs)
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(inX, baseY - 0.06, slot.z - spreadZ * 0.9),
      new THREE.Vector3(hubX - s * 0.04, wheelHubLocalY - 0.085, slot.z),
      armRadius * 1.15,
      armRadius * 1.6,
      mats.darkCarbonMat,
      castShad
    );
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(inX, baseY - 0.06, slot.z + spreadZ * 1.05),
      new THREE.Vector3(hubX - s * 0.04, wheelHubLocalY - 0.085, slot.z),
      armRadius * 1.15,
      armRadius * 1.6,
      mats.darkCarbonMat,
      castShad
    );
    // Pushrod diagonal strut
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(inX, baseY + 0.13, slot.z + 0.03),
      new THREE.Vector3(hubX - s * 0.06, wheelHubLocalY - 0.075, slot.z),
      armRadius * 0.82,
      armRadius * 0.82,
      mats.alloyMat,
      false
    );
  }
}

/**
 * Adds a stylized racing driver torso + helmet + dark visor inside open-cockpit cars.
 * Tagged with userData.hideInCockpit = true so cockpit camera view stays 100% clear.
 */
function addStylizedDriver(
  ctx: SculptedCarBuildContext,
  seatX: number,
  seatBaseY: number,
  seatZ: number,
  helmetScale: number,
  isVintage: boolean
): void {
  const { targetGroup, trackGeo, mats } = ctx;
  const driverGroup = new THREE.Group();
  driverGroup.userData.hideInCockpit = true;

  // Shoulders / racing suit torso
  const torso = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.36 * helmetScale, 0.24 * helmetScale, 0.22 * helmetScale, 2, 0.06)),
    isVintage ? mats.claddingMat : mats.darkCarbonMat
  );
  torso.position.set(seatX, seatBaseY + 0.09 * helmetScale, seatZ + 0.02);
  torso.rotation.x = 0.22;
  driverGroup.add(torso);

  // Helmet shell
  const helmetMat = isVintage ? mats.alloyMat : mats.liveryAccentMat;
  const helmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.115 * helmetScale, 18, 14)),
    helmetMat
  );
  helmet.scale.set(0.95, 1.02, 1.12);
  helmet.position.set(seatX, seatBaseY + 0.26 * helmetScale, seatZ + 0.02);
  driverGroup.add(helmet);

  // Dark tinted visor band facing forward (-Z)
  const visor = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.117 * helmetScale,
        14,
        10,
        Math.PI * 1.22,
        Math.PI * 0.56,
        Math.PI * 0.34,
        Math.PI * 0.26
      )
    ),
    mats.darkCarbonMat
  );
  visor.scale.set(0.96, 1.02, 1.13);
  visor.position.copy(helmet.position);
  driverGroup.add(visor);

  targetGroup.add(driverGroup);
}

// ---------------------------------------------------------------------------
// 7. micro_pod — Minicar Elettrica 2 posti (tipo Citroën Ami)
// ---------------------------------------------------------------------------

function buildMicroPod(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    graphicStyle,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    wheelW,
    widthOffset,
    trackW,
    frontAxleZ,
    rearAxleZ,
    axleSlots,
    wheelHubLocalY,
    groundLocalY,
    heightRel,
  } = ctx;

  const dim = setup.dimensions;
  const shape = setup.bodyShape;
  const gid = setup.garagePresetId ?? '';
  const isV8Drift = gid === 'exp_minicar_v8_drift';
  const castShad = !isSoftwareGl;

  // Wheels pushed right to the 4 extreme corners!
  const bodyHalfW = trackW * 0.5 + widthOffset + 0.068;
  const bodyW = bodyHalfW * 2;
  const sillBottomY = groundLocalY + Math.max(0.06, Math.min(0.28, dim.groundClearanceM * 0.88));
  const overhang = Math.max(wheelR * 0.58, wheelR + 0.06);
  const frontEndZ = frontAxleZ - overhang;
  const rearEndZ = rearAxleZ + overhang;
  const totalBodyLen = rearEndZ - frontEndZ;

  // Symmetrical rounded capsule hull with mirrored nose & tail
  const wheelTopY = wheelHubLocalY + wheelR;
  const beltY = Math.max(sillBottomY + 0.42, wheelTopY + 0.24 * heightRel);
  const cabinHeight = Math.max(0.56, Math.min(1.05, shape.cabinHeightM * 0.96));
  const cabinTopY = beltY + cabinHeight;

  const numStations = 42;
  const archCutR = wheelR * 1.21;
  const stations: HullStation[] = [];
  for (let i = 0; i <= numStations; i++) {
    const u = i / numStations;
    const z = THREE.MathUtils.lerp(frontEndZ, rearEndZ, u);
    const planF = computePlanWidthFactor(u, 0.16, 0.84, 0.16, 0.84);

    // Symmetrical rounded pill-nose & tail drop
    const endSym = Math.min(u, 1 - u);
    const endDrop = endSym < 0.12 ? (1 - smoothstep(0, 0.12, endSym)) * 0.08 : 0;

    let archLift = 0;
    for (const slot of axleSlots) {
      const dist = Math.abs(z - slot.z);
      if (dist < archCutR) {
        const arc = Math.sqrt(Math.max(0, 1 - (dist / archCutR) ** 2));
        const targetY = Math.max(sillBottomY, Math.min(beltY - 0.05, wheelHubLocalY + wheelR * 1.15 * arc));
        archLift = Math.max(archLift, targetY - sillBottomY);
      }
    }

    const yBot = sillBottomY + endDrop * 0.35 + archLift * 0.96;
    const yBelt = beltY - endDrop * 0.45;
    stations.push({
      z,
      yBot,
      yBelt: Math.max(yBot + 0.12, yBelt),
      halfWidthBot: (bodyHalfW * 0.93 - archLift * 0.08) * planF,
      halfWidthMid: (bodyHalfW + 0.015) * planF,
      halfWidthBelt: (bodyHalfW * 0.95) * planF,
      crownY: 0.036 * planF,
    });
  }

  const hullMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(stations, 28, 0.44, 0.40)),
    mats.paintMat
  );
  hullMesh.castShadow = castShad;
  hullMesh.receiveShadow = true;
  targetGroup.add(hullMesh);

  // Dark underbody floor pan
  const floorPan = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.72, 0.05, totalBodyLen * 0.84, 1, 0.018)),
    mats.darkCarbonMat
  );
  floorPan.position.set(0, sillBottomY + 0.025, 0);
  targetGroup.add(floorPan);

  // Cute upward-only wheel arches with real clearance
  addWheelArches(ctx, sillBottomY, bodyHalfW, mats.claddingMat, 0.026, 0.034, true, beltY - 0.032);

  // Symmetrical almost-vertical wraparound greenhouse
  const cowlZ = frontEndZ + totalBodyLen * 0.14;
  const cabinRearZ = rearEndZ - totalBodyLen * 0.14;
  const roofFrontZ = cowlZ + 0.19;
  const roofRearZ = cabinRearZ - 0.19;
  const roofHalfW = bodyHalfW * 0.86;
  const baseWsY = beltY - 0.03;
  const pillarTopY = cabinTopY - 0.028;

  // Contrasting smooth curved capsule roof cap (overlaps pillars cleanly — no protruding cantrail sticks!)
  const roofMat = graphicStyle === 'motorsport_pro' ? mats.paintMat : mats.roofContrastMat;
  const roofMesh = new THREE.Mesh(
    trackGeo(
      buildSculptedRoofShell(
        roofFrontZ - 0.028,
        roofRearZ + 0.028,
        roofHalfW + 0.022,
        roofHalfW + 0.022,
        cabinTopY - 0.032,
        cabinTopY + 0.030,
        cabinTopY - 0.032,
        0.068,
        0.058,
        12,
        20
      )
    ),
    roofMat
  );
  roofMesh.castShadow = castShad;
  targetGroup.add(roofMesh);

  // Slim symmetric corner pillars + flush vertical B-pillar tucked underneath roof edge
  for (const s of [-1, 1] as const) {
    // Front A-pillar
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * bodyHalfW * 0.90, baseWsY - 0.008, cowlZ + 0.01),
      new THREE.Vector3(s * (roofHalfW - 0.008), pillarTopY - 0.008, roofFrontZ + 0.01),
      0.044,
      0.050,
      mats.darkCarbonMat,
      castShad
    );
    // Mirrored rear pillar
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * bodyHalfW * 0.90, baseWsY - 0.008, cabinRearZ - 0.01),
      new THREE.Vector3(s * (roofHalfW - 0.008), pillarTopY - 0.008, roofRearZ - 0.01),
      0.044,
      0.050,
      mats.darkCarbonMat,
      castShad
    );
    // Side center B-pillar (thin in X, flat wide along glass in Z)
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * (bodyHalfW * 0.90 - 0.006), beltY - 0.008, 0),
      new THREE.Vector3(s * (roofHalfW - 0.012), pillarTopY - 0.012, 0),
      0.024,
      0.048,
      mats.darkCarbonMat,
      false
    );
  }

  // Front & mirrored rear panoramic windshields
  const wsLen = Math.hypot(roofFrontZ - cowlZ, cabinTopY - baseWsY);
  const wsSlope = Math.atan2(roofFrontZ - cowlZ, Math.max(0.1, cabinTopY - baseWsY));
  const wsWidth = bodyW * 0.84;

  const frontWs = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wsWidth, wsLen * 0.98)), mats.glassMat);
  frontWs.position.set(0, (baseWsY + cabinTopY) * 0.5 - 0.01, (cowlZ + roofFrontZ) * 0.5);
  frontWs.rotation.x = wsSlope;
  frontWs.renderOrder = 5;
  targetGroup.add(frontWs);

  const rearWs = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wsWidth, wsLen * 0.98)), mats.sideGlassMat);
  rearWs.position.set(0, (baseWsY + cabinTopY) * 0.5 - 0.01, (cabinRearZ + roofRearZ) * 0.5);
  rearWs.rotation.x = -wsSlope;
  rearWs.rotation.y = Math.PI;
  rearWs.renderOrder = 4;
  targetGroup.add(rearWs);

  // Side tall wraparound windows
  const sideYMid = (beltY + pillarTopY) * 0.5;
  for (const s of [-1, 1] as const) {
    const sg = buildQuadGeo(
      trackGeo,
      s === -1
        ? [s * (bodyHalfW * 0.89), beltY + 0.01, cowlZ + 0.04]
        : [s * (bodyHalfW * 0.89), beltY + 0.01, cabinRearZ - 0.04],
      s === -1
        ? [s * (bodyHalfW * 0.89), beltY + 0.01, cabinRearZ - 0.04]
        : [s * (bodyHalfW * 0.89), beltY + 0.01, cowlZ + 0.04],
      s === -1
        ? [s * (roofHalfW - 0.015), pillarTopY - 0.01, roofRearZ - 0.02]
        : [s * (roofHalfW - 0.015), pillarTopY - 0.01, roofFrontZ + 0.02],
      s === -1
        ? [s * (roofHalfW - 0.015), pillarTopY - 0.01, roofFrontZ + 0.02]
        : [s * (roofHalfW - 0.015), pillarTopY - 0.01, roofRearZ - 0.02]
    );
    const sm = new THREE.Mesh(sg, mats.sideGlassMat);
    sm.renderOrder = 4;
    targetGroup.add(sm);
  }
  void sideYMid;

  // Interior 2 tiny seat silhouettes (hidden in cockpit!)
  const seatsGroup = new THREE.Group();
  seatsGroup.userData.hideInCockpit = true;
  const seatGeo = trackGeo(new RoundedBoxGeometry(0.32, cabinHeight * 0.48, 0.11, 2, 0.03));
  for (const sx of [-1, 1] as const) {
    const seat = new THREE.Mesh(seatGeo, mats.darkCarbonMat);
    seat.position.set(sx * bodyHalfW * 0.34, beltY + cabinHeight * 0.22, 0.18);
    seatsGroup.add(seat);
  }
  targetGroup.add(seatsGroup);

  // Cute round mirrors & mirrored pill bumpers + round LED lamps
  addSculptedMirrors(ctx, bodyHalfW + 0.072, beltY + 0.09, cowlZ + 0.18, false);

  const bumperGeo = trackGeo(new RoundedBoxGeometry(bodyW * 0.82, 0.125, 0.075, 3, 0.038));
  const fBump = new THREE.Mesh(bumperGeo, mats.claddingMat);
  fBump.position.set(0, sillBottomY + 0.15, frontEndZ - 0.004);
  targetGroup.add(fBump);
  const rBump = new THREE.Mesh(bumperGeo, mats.claddingMat);
  rBump.position.set(0, sillBottomY + 0.15, rearEndZ + 0.004);
  targetGroup.add(rBump);

  const lampR = 0.068;
  const lampRingGeo = trackGeo(new THREE.TorusGeometry(lampR, 0.012, 8, 18));
  const lampLensGeo = trackGeo(new THREE.CircleGeometry(lampR - 0.006, 18));
  const lampSpread = bodyHalfW * 0.56;
  const lampY = beltY - 0.14;
  const hlLeftPos = new THREE.Vector3(-lampSpread, lampY, frontEndZ - 0.07);
  const hlRightPos = new THREE.Vector3(lampSpread, lampY, frontEndZ - 0.07);
  const tlLeftPos = new THREE.Vector3(-lampSpread, lampY, rearEndZ + 0.07);
  const tlRightPos = new THREE.Vector3(lampSpread, lampY, rearEndZ + 0.07);

  for (const s of [-1, 1] as const) {
    // Front minimalist round LED headlights
    const fRing = new THREE.Mesh(lampRingGeo, mats.darkCarbonMat);
    fRing.position.set(s * lampSpread, lampY, frontEndZ - 0.010);
    targetGroup.add(fRing);
    const fLens = new THREE.Mesh(lampLensGeo, mats.headlightMat);
    fLens.position.set(s * lampSpread, lampY, frontEndZ - 0.013);
    fLens.rotation.y = Math.PI;
    targetGroup.add(fLens);

    // Rear minimalist round LED taillights
    const rRing = new THREE.Mesh(lampRingGeo, mats.darkCarbonMat);
    rRing.position.set(s * lampSpread, lampY, rearEndZ + 0.010);
    targetGroup.add(rRing);
    const rLens = new THREE.Mesh(lampLensGeo, mats.brakeLightMaterial);
    rLens.position.set(s * lampSpread, lampY, rearEndZ + 0.013);
    targetGroup.add(rLens);
  }

  // Experimental V8 drift Ami extra exhausts + cheeky rear wing
  if (isV8Drift) {
    const exGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.038, 0.16, 12)).rotateX(Math.PI / 2);
    for (const sx of [-0.22, 0.22]) {
      const p = new THREE.Mesh(exGeo, mats.exhaustMat);
      p.position.set(sx, sillBottomY + 0.09, rearEndZ + 0.03);
      targetGroup.add(p);
    }
    const lip = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(roofHalfW * 1.85, 0.045, 0.18, 2, 0.015)),
      mats.darkCarbonMat
    );
    lip.position.set(0, cabinTopY + 0.01, roofRearZ + 0.08);
    lip.rotation.x = 0.22;
    targetGroup.add(lip);
  }

  // Small central front/rear recess bar for Ami charm
  const badgeBar = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.44, 0.042, 0.03, 2, 0.012)),
    mats.darkCarbonMat
  );
  badgeBar.position.set(0, lampY + 0.02, frontEndZ - 0.008);
  targetGroup.add(badgeBar);
  const badgeBarR = badgeBar.clone();
  badgeBarR.position.z = rearEndZ + 0.008;
  targetGroup.add(badgeBarR);

  return {
    cowlZ,
    roofFrontZ,
    roofRearZ,
    cabinRearZ,
    baseWindshieldY: baseWsY,
    cabinTopY,
    windshieldWidth: wsWidth,
    windshieldHeight: Math.max(0.38, cabinTopY - baseWsY),
    cabinW: bodyW * 0.88,
    sillW: bodyW,
    totalBodyLen,
    frontEndZ,
    rearEndZ,
    hasHood: false,
    hlLeftPos,
    hlRightPos,
    tlLeftPos,
    tlRightPos,
  };
}

// ---------------------------------------------------------------------------
// 8. van_camper — Furgone Lavoro (tipo Ducato) & Camper Mansardato (< 6m)
// ---------------------------------------------------------------------------

function buildVanCamper(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    wheelW,
    widthOffset,
    trackW,
    wb,
    frontAxleZ,
    rearAxleZ,
    axleSlots,
    wheelHubLocalY,
    groundLocalY,
    heightRel,
  } = ctx;

  const dim = setup.dimensions;
  const shape = setup.bodyShape;
  const gid = setup.garagePresetId ?? '';
  const isCamper =
    shape.bodyVariant === 'camper_van' ||
    gid === 'furgone_camper' ||
    gid === 'exp_camper_circuito';
  const castShad = !isSoftwareGl;

  const bodyHalfW = trackW * 0.5 + widthOffset + (isCamper ? 0.095 : 0.075);
  const bodyW = bodyHalfW * 2;
  const sillBottomY = groundLocalY + Math.max(0.10, Math.min(0.42, dim.groundClearanceM * 0.94));
  const wheelTopY = wheelHubLocalY + wheelR;

  const frontOverhang = Math.max(wheelR + 0.24, Math.min(0.95, 0.42 + wheelR * 0.86));
  const rearOverhang = Math.max(wheelR + 0.45, Math.min(1.65, shape.rearLengthM * 0.36 + wheelR * 0.9));
  const frontEndZ = frontAxleZ - frontOverhang;
  const rearEndZ = rearAxleZ + rearOverhang;
  const totalBodyLen = rearEndZ - frontEndZ;

  // Cab front coordinates (short sloping Ducato nose -> tall cab!)
  const noseLen = Math.max(0.32, Math.min(0.68, shape.hoodLengthM * 0.85 + 0.24));
  const cowlZ = frontEndZ + noseLen;
  const beltY = Math.max(sillBottomY + 0.58, wheelTopY + 0.30 * heightRel);
  const noseY = Math.max(sillBottomY + 0.34, beltY - 0.14 * heightRel);
  const cabHeight = Math.max(0.76, Math.min(1.38, shape.cabinHeightM * 0.90 + 0.14));
  const cabTopY = beltY + cabHeight;
  const roofFrontZ = cowlZ + Math.max(0.32, cabHeight * 0.38);
  const cabRearZ = Math.min(rearAxleZ - 0.18, cowlZ + Math.max(1.05, Math.min(1.55, wb * 0.42)));

  // Lower hull loft spanning the full van/camper chassis (short nose -> side skirts -> rear overhang)
  const stations: HullStation[] = [];
  const numStations = 48;
  const archCutR = wheelR * 1.21;
  const uCowl = clamp01((cowlZ - frontEndZ) / totalBodyLen);

  for (let i = 0; i <= numStations; i++) {
    const u = i / numStations;
    const z = THREE.MathUtils.lerp(frontEndZ, rearEndZ, u);
    const planF = computePlanWidthFactor(u, 0.10, 0.86, 0.04, 0.98);

    let archLift = 0;
    for (const slot of axleSlots) {
      const dist = Math.abs(z - slot.z);
      if (dist < archCutR) {
        const arc = Math.sqrt(Math.max(0, 1 - (dist / archCutR) ** 2));
        const targetY = Math.max(sillBottomY, Math.min(beltY - 0.05, wheelHubLocalY + wheelR * 1.16 * arc));
        archLift = Math.max(archLift, targetY - sillBottomY);
      }
    }

    const yBot = sillBottomY + archLift * 0.96;
    const yBelt = u < uCowl ? THREE.MathUtils.lerp(noseY, beltY, smoothstep(0, uCowl, u)) : beltY;
    stations.push({
      z,
      yBot,
      yBelt: Math.max(yBot + 0.14, yBelt),
      halfWidthBot: (bodyHalfW * 0.93 - archLift * 0.08) * planF,
      halfWidthMid: (bodyHalfW + 0.01) * planF,
      halfWidthBelt: (bodyHalfW * 0.96) * planF,
      crownY: u < uCowl ? 0.04 : 0.015,
    });
  }

  const hullMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(stations, 30, 0.28, 0.28)),
    mats.paintMat
  );
  hullMesh.castShadow = castShad;
  hullMesh.receiveShadow = true;
  targetGroup.add(hullMesh);

  // Dark underbody floor pan
  const floorPan = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.72, 0.06, totalBodyLen * 0.88, 1, 0.02)),
    mats.darkCarbonMat
  );
  floorPan.position.set(0, sillBottomY + 0.03, (frontEndZ + rearEndZ) * 0.5);
  targetGroup.add(floorPan);

  addWheelArches(ctx, sillBottomY, bodyHalfW, mats.claddingMat, 0.044, 0.056, true, beltY - 0.032);

  // Cab upper pillars, panoramic windshield, doors, and roof
  const cabHalfW = bodyHalfW * 0.94;
  const roofHalfW = bodyHalfW * 0.89;
  const baseWsY = beltY - 0.02;
  const wsLen = Math.hypot(roofFrontZ - cowlZ, cabTopY - baseWsY);
  const wsSlope = Math.atan2(roofFrontZ - cowlZ, Math.max(0.1, cabTopY - baseWsY));
  const wsWidth = cabHalfW * 1.84;

  const cabRoof = new THREE.Mesh(
    trackGeo(
      buildSculptedRoofShell(
        roofFrontZ - 0.025,
        cabRearZ + 0.04,
        roofHalfW + 0.022,
        roofHalfW + 0.022,
        cabTopY - 0.03,
        cabTopY + 0.02,
        cabTopY - 0.01,
        0.068,
        0.035,
        8,
        18
      )
    ),
    mats.paintMat
  );
  cabRoof.castShadow = castShad;
  targetGroup.add(cabRoof);

  for (const s of [-1, 1] as const) {
    // Stout flush A-pillar tucked neatly under roof edge
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * (cabHalfW - 0.008), baseWsY - 0.01, cowlZ + 0.01),
      new THREE.Vector3(s * (roofHalfW - 0.008), cabTopY - 0.032, roofFrontZ + 0.01),
      0.060,
      0.072,
      mats.paintMat,
      castShad
    );
    // Cab rear bulkhead B-pillar
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * (cabHalfW - 0.006), beltY - 0.008, cabRearZ),
      new THREE.Vector3(s * (roofHalfW - 0.008), cabTopY - 0.032, cabRearZ),
      0.062,
      0.086,
      mats.paintMat,
      castShad
    );
    // Cab side door window
    const sideGlass = new THREE.Mesh(
      buildQuadGeo(
        trackGeo,
        s === -1
          ? [s * (cabHalfW - 0.02), beltY + 0.02, cowlZ + 0.06]
          : [s * (cabHalfW - 0.02), beltY + 0.02, cabRearZ - 0.06],
        s === -1
          ? [s * (cabHalfW - 0.02), beltY + 0.02, cabRearZ - 0.06]
          : [s * (cabHalfW - 0.02), beltY + 0.02, cowlZ + 0.06],
        s === -1
          ? [s * (roofHalfW - 0.01), cabTopY - 0.04, cabRearZ - 0.06]
          : [s * (roofHalfW - 0.01), cabTopY - 0.04, roofFrontZ + 0.04],
        s === -1
          ? [s * (roofHalfW - 0.01), cabTopY - 0.04, roofFrontZ + 0.04]
          : [s * (roofHalfW - 0.01), cabTopY - 0.04, cabRearZ - 0.06]
      ),
      mats.sideGlassMat
    );
    sideGlass.renderOrder = 4;
    targetGroup.add(sideGlass);
  }

  const frontWs = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wsWidth, wsLen * 0.96)), mats.glassMat);
  frontWs.position.set(0, (baseWsY + cabTopY) * 0.5 - 0.01, (cowlZ + roofFrontZ) * 0.5 + 0.01);
  frontWs.rotation.x = wsSlope;
  frontWs.renderOrder = 5;
  targetGroup.add(frontWs);

  // Seats hidden in cockpit
  const seatsGroup = new THREE.Group();
  seatsGroup.userData.hideInCockpit = true;
  const seatGeo = trackGeo(new RoundedBoxGeometry(0.42, cabHeight * 0.52, 0.14, 2, 0.04));
  for (const sx of [-1, 1] as const) {
    const seat = new THREE.Mesh(seatGeo, mats.darkCarbonMat);
    seat.position.set(sx * bodyHalfW * 0.36, beltY + cabHeight * 0.24, cowlZ + 0.72);
    seatsGroup.add(seat);
  }
  targetGroup.add(seatsGroup);

  // Rear Cargo Box (Van) OR Living Module + Iconic Mansarda Alcove (Camper)!
  const rearBoxLen = Math.max(1.2, rearEndZ - (cabRearZ - 0.04));
  const rearBoxCenterZ = (cabRearZ - 0.04 + rearEndZ) * 0.5;
  const rearBoxH = isCamper
    ? cabHeight + 0.38
    : Math.max(cabHeight + 0.02, Math.min(1.48, shape.rearHeightM * 0.96));
  const rearBoxW = isCamper ? bodyW + 0.10 : bodyW * 0.96;

  if (isCamper) {
    // Camper insulated habitation box (slightly wider, crisp cream/white body with painted accent stripe!)
    const camperWallMat = mats.roofContrastMat.clone();
    camperWallMat.color.set('#f3f1ea');
    camperWallMat.roughness = 0.42;
    camperWallMat.metalness = 0.04;
    const habBox = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(rearBoxW, rearBoxH, rearBoxLen, 3, 0.09)),
      camperWallMat
    );
    habBox.position.set(0, beltY + rearBoxH * 0.5 - 0.03, rearBoxCenterZ);
    habBox.castShadow = castShad;
    habBox.receiveShadow = true;
    targetGroup.add(habBox);

    // Painted accent livery stripes wrapping both sides
    const stripeGeo = trackGeo(new RoundedBoxGeometry(rearBoxW + 0.02, 0.14, rearBoxLen * 0.92, 2, 0.015));
    const stripe = new THREE.Mesh(stripeGeo, mats.paintMat);
    stripe.position.set(0, beltY + rearBoxH * 0.30, rearBoxCenterZ);
    targetGroup.add(stripe);

    // Iconic protruding MANSARDA / Over-cab Alcove bed overhanging ABOVE the windshield!
    const alcoveLen = Math.max(0.85, (cabRearZ - cowlZ) * 0.92);
    const alcoveH = 0.56;
    const alcove = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(rearBoxW * 0.98, alcoveH, alcoveLen, 4, 0.14)),
      camperWallMat
    );
    alcove.position.set(0, cabTopY + alcoveH * 0.42 - 0.04, cabRearZ - alcoveLen * 0.46 + 0.06);
    alcove.castShadow = castShad;
    targetGroup.add(alcove);

    // Small dark framed habitation windows on both sides of the camper + skylight vents on roof
    const winFrameGeo = trackGeo(new RoundedBoxGeometry(0.03, 0.42, 0.68, 2, 0.02));
    const winPaneGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.34, 0.58));
    for (const wz of [cabRearZ + rearBoxLen * 0.32, cabRearZ + rearBoxLen * 0.72]) {
      for (const s of [-1, 1] as const) {
        const fr = new THREE.Mesh(winFrameGeo, mats.darkCarbonMat);
        fr.position.set(s * (rearBoxW * 0.5 + 0.005), beltY + rearBoxH * 0.54, wz);
        targetGroup.add(fr);
        const pn = new THREE.Mesh(winPaneGeo, mats.sideGlassMat);
        pn.position.set(s * (rearBoxW * 0.5 + 0.010), beltY + rearBoxH * 0.54, wz);
        targetGroup.add(pn);
      }
    }
    // Roof skylight vents
    const ventGeo = trackGeo(new RoundedBoxGeometry(0.46, 0.09, 0.46, 2, 0.02));
    for (const vz of [cabRearZ + rearBoxLen * 0.28, cabRearZ + rearBoxLen * 0.72]) {
      const vent = new THREE.Mesh(ventGeo, mats.glassMat);
      vent.position.set(0, beltY + rearBoxH + 0.01, vz);
      targetGroup.add(vent);
    }
  } else {
    // Commercial Panel Van rounded cargo box
    const cargoBox = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(rearBoxW, rearBoxH, rearBoxLen, 3, 0.095)),
      mats.paintMat
    );
    cargoBox.position.set(0, beltY + rearBoxH * 0.5 - 0.03, rearBoxCenterZ);
    cargoBox.castShadow = castShad;
    cargoBox.receiveShadow = true;
    targetGroup.add(cargoBox);

    // Subtle side sliding-door rail & vertical body crease line
    const railGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.038, rearBoxLen * 0.52));
    const sRail = new THREE.Mesh(railGeo, mats.darkCarbonMat);
    sRail.position.set(rearBoxW * 0.5 + 0.006, beltY + 0.06, cabRearZ + rearBoxLen * 0.28);
    targetGroup.add(sRail);

    // Rear twin barn-door vertical center seam + handles
    const seam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, rearBoxH * 0.88, 0.03)),
      mats.darkCarbonMat
    );
    seam.position.set(0, beltY + rearBoxH * 0.47, rearEndZ + 0.012);
    targetGroup.add(seam);

    const doorHGeo = trackGeo(new RoundedBoxGeometry(0.035, 0.14, 0.035, 1, 0.01));
    for (const hx of [-0.14, 0.14]) {
      const dh = new THREE.Mesh(doorHGeo, mats.darkCarbonMat);
      dh.position.set(hx, beltY + 0.22, rearEndZ + 0.016);
      targetGroup.add(dh);
    }
  }

  // Commercial large side mirrors + door handles
  addSculptedMirrors(ctx, cabHalfW + 0.12, beltY + 0.22, cowlZ + 0.14, false);
  addDoorHandles(ctx, bodyHalfW, beltY - 0.10, [cowlZ + 0.58], false);

  // Bold commercial front bumper, wide dark grille, horizontal lamps
  const fBump = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.96, 0.20, 0.12, 2, 0.032)),
    mats.claddingMat
  );
  fBump.position.set(0, sillBottomY + 0.15, frontEndZ + 0.01);
  targetGroup.add(fBump);

  const grille = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.54, 0.19, 0.06, 2, 0.02)),
    mats.darkCarbonMat
  );
  grille.position.set(0, sillBottomY + 0.36, frontEndZ + 0.01);
  targetGroup.add(grille);

  const hlSpread = bodyHalfW * 0.72;
  const hlY = sillBottomY + 0.40;
  const hlGeo = trackGeo(new RoundedBoxGeometry(0.28, 0.115, 0.09, 2, 0.022));
  for (const s of [-1, 1] as const) {
    const hl = new THREE.Mesh(hlGeo, mats.headlightMat);
    hl.position.set(s * hlSpread, hlY, frontEndZ + 0.012);
    targetGroup.add(hl);
  }

  // Vertical commercial rear taillights + rear step bumper + plate pocket
  const tlSpread = bodyHalfW * 0.84;
  const tlY = beltY - 0.02;
  const tlGeo = trackGeo(new RoundedBoxGeometry(0.11, 0.36, 0.075, 2, 0.022));
  for (const s of [-1, 1] as const) {
    const tl = new THREE.Mesh(tlGeo, mats.brakeLightMaterial);
    tl.position.set(s * tlSpread, tlY, rearEndZ + 0.012);
    targetGroup.add(tl);
  }

  const rBump = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.96, 0.15, 0.12, 2, 0.025)),
    mats.claddingMat
  );
  rBump.position.set(0, sillBottomY + 0.14, rearEndZ + 0.018);
  targetGroup.add(rBump);

  const platePocket = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.46, 0.12, 0.03, 2, 0.01)),
    mats.darkCarbonMat
  );
  platePocket.position.set(0, sillBottomY + 0.36, rearEndZ + 0.012);
  targetGroup.add(platePocket);

  return {
    cowlZ,
    roofFrontZ,
    roofRearZ: cabRearZ,
    cabinRearZ: cabRearZ,
    baseWindshieldY: baseWsY,
    cabinTopY: cabTopY,
    windshieldWidth: wsWidth,
    windshieldHeight: Math.max(0.42, cabTopY - baseWsY),
    cabinW: cabHalfW * 2,
    sillW: bodyW,
    totalBodyLen,
    frontEndZ,
    rearEndZ,
    hasHood: false,
    hlLeftPos: new THREE.Vector3(-hlSpread, hlY, frontEndZ - 0.08),
    hlRightPos: new THREE.Vector3(hlSpread, hlY, frontEndZ - 0.08),
    tlLeftPos: new THREE.Vector3(-tlSpread, tlY, rearEndZ + 0.08),
    tlRightPos: new THREE.Vector3(tlSpread, tlY, rearEndZ + 0.08),
  };
}

// ---------------------------------------------------------------------------
// 9. truck_cab — Camion 6×2 / 8×4 & Camion Dakar 4×4 (2-body structure!)
// ---------------------------------------------------------------------------

function buildTruckCab(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    wheelW,
    widthOffset,
    trackW,
    frontAxleZ,
    rearAxleZ,
    axleSlots,
    wheelHubLocalY,
    groundLocalY,
    heightRel,
  } = ctx;

  const dim = setup.dimensions;
  const shape = setup.bodyShape;
  const gid = setup.garagePresetId ?? '';
  const isDakar = gid === 'exp_camion_dakar';
  const castShad = !isSoftwareGl;

  const bodyHalfW = trackW * 0.5 + widthOffset + wheelW * 0.5 + 0.04;
  const bodyW = bodyHalfW * 2;
  const railTopY = Math.max(groundLocalY + dim.groundClearanceM + 0.14, wheelHubLocalY + wheelR * 0.35);

  // Locate front-most & rear-most axles dynamically (works cleanly for 2, 3, or 4 axles!)
  const frontSlots = axleSlots.filter((s) => s.isFront);
  const maxFrontAxleZ = frontSlots.length > 0 ? Math.max(...frontSlots.map((s) => s.z)) : frontAxleZ;

  const frontEndZ = frontAxleZ - wheelR - 0.56;
  const cabRearZ = Math.min(rearAxleZ - wheelR - 0.45, Math.max(frontAxleZ + 1.05, maxFrontAxleZ + 0.85));
  const cabLen = cabRearZ - frontEndZ;
  const cabGap = isDakar ? 0.18 : 0.28; // unmistakable 2-body separation!
  const rearBoxFrontZ = cabRearZ + cabGap;
  const rearEndZ = rearAxleZ + wheelR + (isDakar ? 0.62 : 0.96);
  const totalBodyLen = rearEndZ - frontEndZ;

  const cabFloorY = railTopY + 0.16;
  const beltY = cabFloorY + 0.72 * Math.max(0.82, heightRel * 0.58);
  const cabHeight = Math.max(0.88, Math.min(1.48, shape.cabinHeightM * 0.82 + 0.18));
  const cabTopY = beltY + cabHeight;

  // 1. Twin heavy dark steel ladder-frame chassis rails running full length
  const railLen = totalBodyLen - 0.30;
  const railGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.24, railLen));
  for (const s of [-1, 1] as const) {
    const rail = new THREE.Mesh(railGeo, mats.darkCarbonMat);
    rail.position.set(s * Math.min(0.46, bodyHalfW * 0.42), railTopY - 0.08, (frontEndZ + rearEndZ) * 0.5);
    rail.castShadow = castShad;
    targetGroup.add(rail);
  }

  // Side fuel tanks / equipment boxes tucked neatly between front & rear axles
  const midGapFront = maxFrontAxleZ + wheelR + 0.24;
  const rearSlots = axleSlots.filter((s) => !s.isFront);
  const minRearAxleZ = rearSlots.length > 0 ? Math.min(...rearSlots.map((s) => s.z)) : rearAxleZ;
  const tankLen = minRearAxleZ - wheelR - 0.24 - midGapFront;
  if (tankLen > 0.45) {
    const tankGeo = trackGeo(new RoundedBoxGeometry(0.38, 0.42, tankLen, 2, 0.05));
    for (const s of [-1, 1] as const) {
      const tank = new THREE.Mesh(tankGeo, mats.claddingMat);
      tank.position.set(s * (bodyHalfW * 0.68), railTopY - 0.04, (midGapFront + minRearAxleZ - wheelR - 0.24) * 0.5);
      targetGroup.add(tank);
    }
  }

  // Upward-only heavy mudguards around EVERY axle (automatically supports 2, 3, or 4 axles!)
  addWheelArches(ctx, Math.min(railTopY, wheelHubLocalY), bodyHalfW, mats.claddingMat, 0.036, 0.045, true);

  // 2. FRONT BODY — Flat-face cab-over-engine rounded cab
  const cabCenterZ = (frontEndZ + cabRearZ) * 0.5;
  const cabLowerH = beltY - cabFloorY;
  const cabLower = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.96, cabLowerH + 0.08, cabLen, 3, 0.11)),
    mats.paintMat
  );
  cabLower.position.set(0, cabFloorY + cabLowerH * 0.5, cabCenterZ);
  cabLower.castShadow = castShad;
  cabLower.receiveShadow = true;
  targetGroup.add(cabLower);

  const cabUpper = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.93, cabHeight + 0.06, cabLen * 0.96, 3, 0.13)),
    mats.paintMat
  );
  cabUpper.position.set(0, beltY + cabHeight * 0.5, cabCenterZ + 0.03);
  cabUpper.castShadow = castShad;
  cabUpper.receiveShadow = true;
  targetGroup.add(cabUpper);

  // Tall panoramic upright truck windshield
  const wsW = bodyW * 0.84;
  const wsH = cabHeight * 0.64;
  const wsY = beltY + cabHeight * 0.44;
  const wsZ = frontEndZ + 0.048;
  const wsMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wsW, wsH)), mats.glassMat);
  wsMesh.position.set(0, wsY, wsZ);
  wsMesh.rotation.y = Math.PI;
  wsMesh.rotation.x = -0.06;
  wsMesh.renderOrder = 5;
  targetGroup.add(wsMesh);

  // Cab side door windows
  const sideWinGeo = trackGeo(new THREE.PlaneGeometry(cabLen * 0.62, wsH * 0.94));
  for (const s of [-1, 1] as const) {
    const sw = new THREE.Mesh(sideWinGeo, mats.sideGlassMat);
    sw.position.set(s * (bodyW * 0.466), wsY, cabCenterZ - 0.04);
    sw.rotation.y = s * Math.PI * 0.5;
    sw.renderOrder = 4;
    targetGroup.add(sw);
  }

  // Sun visor brow above windshield + amber roof marker lamps
  const visor = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.92, 0.11, 0.24, 2, 0.025)),
    mats.darkCarbonMat
  );
  visor.position.set(0, cabTopY - 0.08, frontEndZ - 0.03);
  visor.rotation.x = 0.28;
  targetGroup.add(visor);

  const markerGeo = trackGeo(new RoundedBoxGeometry(0.09, 0.045, 0.055, 1, 0.01));
  for (const mx of [-0.62, -0.22, 0.22, 0.62]) {
    const mk = new THREE.Mesh(markerGeo, mats.amberMarkerMat);
    mk.position.set(mx * (bodyW / 2.2), cabTopY + 0.035, frontEndZ + 0.12);
    targetGroup.add(mk);
  }

  // Large dual-arm commercial truck mirrors
  const mirGeo = trackGeo(new RoundedBoxGeometry(0.11, 0.34, 0.14, 2, 0.03));
  for (const s of [-1, 1] as const) {
    const m = new THREE.Mesh(mirGeo, mats.darkCarbonMat);
    m.position.set(s * (bodyHalfW + 0.16), wsY + 0.04, frontEndZ + 0.26);
    targetGroup.add(m);
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * bodyHalfW * 0.92, wsY + 0.16, frontEndZ + 0.22),
      new THREE.Vector3(s * (bodyHalfW + 0.14), wsY + 0.16, frontEndZ + 0.26),
      0.03,
      0.03,
      mats.darkCarbonMat,
      false
    );
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * bodyHalfW * 0.92, wsY - 0.10, frontEndZ + 0.22),
      new THREE.Vector3(s * (bodyHalfW + 0.14), wsY - 0.10, frontEndZ + 0.26),
      0.03,
      0.03,
      mats.darkCarbonMat,
      false
    );
  }

  // Prominent multi-slat heavy grille + chrome bar + steel bumper with lamps
  const grille = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.62, cabLowerH * 0.66, 0.08, 2, 0.025)),
    mats.darkCarbonMat
  );
  grille.position.set(0, cabFloorY + cabLowerH * 0.56, frontEndZ - 0.005);
  targetGroup.add(grille);

  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bodyW * 0.54, 0.042, 0.04)),
      mats.alloyMat
    );
    slat.position.set(0, cabFloorY + cabLowerH * (0.34 + i * 0.20), frontEndZ - 0.036);
    targetGroup.add(slat);
  }

  const fBump = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 1.00, 0.28, 0.18, 2, 0.04)),
    isDakar ? mats.darkCarbonMat : mats.claddingMat
  );
  fBump.position.set(0, cabFloorY - 0.06, frontEndZ - 0.02);
  targetGroup.add(fBump);

  if (isDakar) {
    // Heavy bash skid plate & rally roof spotlights
    const skid = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(bodyW * 0.72, 0.22, 0.20, 2, 0.03)),
      mats.alloyMat
    );
    skid.position.set(0, cabFloorY - 0.20, frontEndZ + 0.02);
    skid.rotation.x = 0.45;
    targetGroup.add(skid);

    const podGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 14)).rotateX(Math.PI / 2);
    for (const sx of [-0.46, -0.16, 0.16, 0.46]) {
      const sp = new THREE.Mesh(podGeo, mats.headlightMat);
      sp.position.set(sx, cabTopY + 0.10, frontEndZ + 0.22);
      targetGroup.add(sp);
    }
  }

  const hlSpread = bodyHalfW * 0.72;
  const hlY = cabFloorY - 0.04;
  const hlGeo = trackGeo(new RoundedBoxGeometry(0.28, 0.12, 0.08, 2, 0.02));
  for (const s of [-1, 1] as const) {
    const hl = new THREE.Mesh(hlGeo, mats.headlightMat);
    hl.position.set(s * hlSpread, hlY, frontEndZ - 0.09);
    targetGroup.add(hl);
  }

  // Twin vertical exhaust stacks tucked neatly in the 2-body gap behind the cab!
  const stackGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, cabHeight + 0.78, 12));
  for (const s of [-1, 1] as const) {
    const st = new THREE.Mesh(stackGeo, mats.exhaustMat);
    st.position.set(s * (bodyHalfW * 0.78), beltY + cabHeight * 0.45, cabRearZ + cabGap * 0.46);
    targetGroup.add(st);
  }

  // 3. REAR BODY — Cargo Box (standard) OR Sloped Rally-Raid Body (Dakar)!
  const boxLen = Math.max(1.8, rearEndZ - rearBoxFrontZ);
  const boxCenterZ = (rearBoxFrontZ + rearEndZ) * 0.5;
  const boxH = isDakar ? cabHeight + 0.68 : cabHeight + 0.92;
  const boxBottomY = railTopY + 0.06;

  if (isDakar) {
    // Iconic sloped Dakar rally-raid rear silhouette via ExtrudeGeometry!
    const dShape = new THREE.Shape();
    const halfL = boxLen * 0.5;
    dShape.moveTo(-halfL, 0);
    dShape.lineTo(halfL, 0);
    dShape.lineTo(halfL, boxH * 0.38);
    dShape.lineTo(halfL * 0.08, boxH);
    dShape.lineTo(-halfL, boxH);
    dShape.closePath();

    const dGeo = trackGeo(
      new THREE.ExtrudeGeometry(dShape, {
        depth: bodyW * 0.96,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 2,
      })
    );
    dGeo.center();
    // Shape X -> vehicle Z (note flip so vertical wall faces front cabRearZ)
    dGeo.rotateY(-Math.PI / 2);
    const dMesh = new THREE.Mesh(dGeo, mats.paintMat);
    dMesh.position.set(0, boxBottomY + boxH * 0.5, boxCenterZ);
    dMesh.castShadow = castShad;
    dMesh.receiveShadow = true;
    targetGroup.add(dMesh);

    // Bold livery racing stripe across rally-raid flank
    const dStripe = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(bodyW * 0.99, 0.24, boxLen * 0.92, 2, 0.02)),
      mats.liveryAccentMat
    );
    dStripe.position.set(0, boxBottomY + boxH * 0.26, boxCenterZ);
    targetGroup.add(dStripe);
  } else {
    // Standard multi-axle commercial cargo box with crisp side reinforcement ribs
    const boxMat = mats.roofContrastMat.clone();
    boxMat.color.set('#eef0f3');
    boxMat.roughness = 0.50;
    boxMat.metalness = 0.04;
    const cargo = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(bodyW * 0.98, boxH, boxLen, 3, 0.08)),
      boxMat
    );
    cargo.position.set(0, boxBottomY + boxH * 0.5, boxCenterZ);
    cargo.castShadow = castShad;
    cargo.receiveShadow = true;
    targetGroup.add(cargo);

    // Painted accent stripe along the cargo box
    const stripe = new THREE.Mesh(
      trackGeo(new RoundedBoxGeometry(bodyW * 1.00, 0.16, boxLen * 0.94, 2, 0.02)),
      mats.paintMat
    );
    stripe.position.set(0, boxBottomY + 0.34, boxCenterZ);
    targetGroup.add(stripe);

    // Side structural vertical ribs
    const ribCount = Math.max(4, Math.round(boxLen / 0.85));
    const ribGeo = trackGeo(new THREE.BoxGeometry(0.032, boxH * 0.92, 0.065));
    for (let i = 1; i < ribCount; i++) {
      const rz = rearBoxFrontZ + (boxLen * i) / ribCount;
      for (const s of [-1, 1] as const) {
        const rib = new THREE.Mesh(ribGeo, mats.claddingMat);
        rib.position.set(s * (bodyHalfW * 0.99), boxBottomY + boxH * 0.5, rz);
        targetGroup.add(rib);
      }
    }

    // Rear cargo door center seam & chrome lock bars
    const seam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, boxH * 0.92, 0.04)),
      mats.darkCarbonMat
    );
    seam.position.set(0, boxBottomY + boxH * 0.5, rearEndZ + 0.015);
    targetGroup.add(seam);
    const barGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, boxH * 0.82, 8));
    for (const bx of [-0.18, 0.18]) {
      const bar = new THREE.Mesh(barGeo, mats.alloyMat);
      bar.position.set(bx, boxBottomY + boxH * 0.5, rearEndZ + 0.028);
      targetGroup.add(bar);
    }
  }

  // Heavy rear underrun bumper bar + wide commercial taillights
  const rBump = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.94, 0.16, 0.14, 2, 0.03)),
    mats.darkCarbonMat
  );
  rBump.position.set(0, railTopY - 0.10, rearEndZ - 0.02);
  targetGroup.add(rBump);

  const tlSpread = bodyHalfW * 0.72;
  const tlY = railTopY - 0.08;
  const tlGeo = trackGeo(new RoundedBoxGeometry(0.32, 0.11, 0.08, 2, 0.02));
  for (const s of [-1, 1] as const) {
    const tl = new THREE.Mesh(tlGeo, mats.brakeLightMaterial);
    tl.position.set(s * tlSpread, tlY, rearEndZ + 0.045);
    targetGroup.add(tl);
  }

  return {
    cowlZ: frontEndZ + 0.04,
    roofFrontZ: frontEndZ + 0.12,
    roofRearZ: cabRearZ,
    cabinRearZ: cabRearZ,
    baseWindshieldY: wsY - wsH * 0.5,
    cabinTopY: cabTopY,
    windshieldWidth: wsW,
    windshieldHeight: wsH,
    cabinW: bodyW * 0.92,
    sillW: bodyW,
    totalBodyLen,
    frontEndZ,
    rearEndZ,
    hasHood: false,
    hlLeftPos: new THREE.Vector3(-hlSpread, hlY, frontEndZ - 0.14),
    hlRightPos: new THREE.Vector3(hlSpread, hlY, frontEndZ - 0.14),
    tlLeftPos: new THREE.Vector3(-tlSpread, tlY, rearEndZ + 0.09),
    tlRightPos: new THREE.Vector3(tlSpread, tlY, rearEndZ + 0.09),
    cockpitAnchorZOverride: frontEndZ + 0.62,
    cockpitEyeYOverride: wsY + 0.04,
  };
}

// ---------------------------------------------------------------------------
// 10. formula_cigar — F1 Storiche Anni '50 & '60 (No wings, cigar tube!)
// ---------------------------------------------------------------------------

function buildFormulaCigar(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    trackW,
    wb,
    frontAxleZ,
    rearAxleZ,
    wheelHubLocalY,
    groundLocalY,
  } = ctx;

  const dim = setup.dimensions;
  const gid = setup.garagePresetId ?? '';
  const is60s = gid === 'f1_1960';
  const castShad = !isSoftwareGl;

  const floorY = groundLocalY + Math.max(0.055, Math.min(0.20, dim.groundClearanceM));
  const noseZ = frontAxleZ - wheelR - (is60s ? 0.54 : 0.48);
  const tailZ = rearAxleZ + wheelR + (is60s ? 0.42 : 0.56);
  const totalBodyLen = tailZ - noseZ;

  // Classic cylindrical-oval cigar fuselage stations (cornerExp ~ 0.92 = true rounded tube!)
  const bodyMaxHalfW = Math.max(0.32, Math.min(0.46, trackW * 0.28));
  const maxTopY = Math.max(floorY + 0.52, wheelHubLocalY + wheelR * 0.72);
  const cockpitZ = frontAxleZ + wb * (is60s ? 0.46 : 0.56);

  const numStations = 34;
  const stations: HullStation[] = [];
  for (let i = 0; i <= numStations; i++) {
    const u = i / numStations;
    const z = THREE.MathUtils.lerp(noseZ, tailZ, u);
    // Cigar taper profile: narrow rounded nose -> fat mid cockpit -> tapering tail cone!
    let wFrac: number;
    let hFrac: number;
    if (u < 0.25) {
      const t = u / 0.25;
      wFrac = 0.48 + 0.52 * Math.sin(t * Math.PI * 0.5);
      hFrac = 0.46 + 0.44 * Math.sin(t * Math.PI * 0.5);
    } else if (u < 0.58) {
      wFrac = 1.0;
      hFrac = 0.90 + 0.10 * Math.sin(((u - 0.25) / 0.33) * Math.PI);
    } else {
      const t = (u - 0.58) / 0.42;
      wFrac = 1.0 - 0.68 * Math.pow(t, 1.35);
      hFrac = 0.90 - 0.52 * Math.pow(t, 1.25);
    }

    const hw = bodyMaxHalfW * wFrac;
    const cyBot = floorY + (u > 0.7 ? (u - 0.7) * 0.22 : 0) + (u < 0.12 ? (0.12 - u) * 0.30 : 0);
    const cyTop = Math.max(cyBot + 0.20, floorY + (maxTopY - floorY) * hFrac);

    stations.push({
      z,
      yBot: cyBot,
      yBelt: cyTop,
      halfWidthBot: hw * 0.88,
      halfWidthMid: hw,
      halfWidthBelt: hw * 0.86,
      crownY: 0.06 * hFrac,
    });
  }

  const cigarMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(stations, 28, 0.90, 0.88)),
    mats.paintMat
  );
  cigarMesh.castShadow = castShad;
  cigarMesh.receiveShadow = true;
  targetGroup.add(cigarMesh);

  // Iconic oval front radiator intake + delicate chrome bezel rim!
  const intakeH = (stations[0].yBelt - stations[0].yBot) * 0.56;
  const intakeW = bodyMaxHalfW * 0.68;
  const intakeRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(intakeW * 0.58, 0.022, 10, 22)),
    mats.alloyMat
  );
  intakeRing.scale.set(1.0, intakeH / Math.max(0.08, intakeW * 0.95), 1.0);
  intakeRing.position.set(0, (stations[0].yBot + stations[0].yBelt) * 0.5, noseZ - 0.012);
  targetGroup.add(intakeRing);

  const intakeHole = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(intakeW * 0.55, 22)),
    mats.darkCarbonMat
  );
  intakeHole.scale.copy(intakeRing.scale);
  intakeHole.position.set(0, intakeRing.position.y, noseZ - 0.015);
  intakeHole.rotation.y = Math.PI;
  targetGroup.add(intakeHole);

  // Vintage white racing roundel on top of the nose hood
  const roundel = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.145, 20)),
    mats.roofContrastMat
  );
  roundel.position.set(0, maxTopY - 0.012, frontAxleZ - 0.08);
  roundel.rotation.x = -Math.PI * 0.45;
  targetGroup.add(roundel);

  // Dark recessed open cockpit opening + leather coaming + headrest hump
  const cockpitWell = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(bodyMaxHalfW * 0.64, bodyMaxHalfW * 0.56, 0.14, 18)),
    mats.darkCarbonMat
  );
  cockpitWell.scale.set(0.95, 1.0, 1.55);
  cockpitWell.position.set(0, maxTopY - 0.02, cockpitZ);
  targetGroup.add(cockpitWell);

  const headrest = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.24, 0.19, 0.52, 3, 0.08)),
    mats.paintMat
  );
  headrest.position.set(0, maxTopY + 0.04, cockpitZ + 0.52);
  headrest.rotation.x = -0.18;
  targetGroup.add(headrest);

  // Vintage roll-hoop arch (classic chrome loop behind driver on 60s)
  if (is60s) {
    const hoop = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.16, 0.022, 8, 16, Math.PI)),
      mats.alloyMat
    );
    hoop.position.set(0, maxTopY + 0.08, cockpitZ + 0.34);
    targetGroup.add(hoop);
  }

  // Tiny curved vintage clear aero windscreen (ahead of driver)
  const screenZ = cockpitZ - 0.38;
  const screenGeo = trackGeo(
    new THREE.CylinderGeometry(0.22, 0.25, 0.15, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76)
  );
  const screen = new THREE.Mesh(screenGeo, mats.glassMat);
  screen.position.set(0, maxTopY + 0.055, screenZ + 0.16);
  screen.rotation.x = -0.35;
  screen.renderOrder = 5;
  targetGroup.add(screen);

  // Stylized visible vintage driver inside open cockpit (hidden in cockpit camera!)
  addStylizedDriver(ctx, 0, maxTopY - 0.03, cockpitZ + 0.06, 0.96, true);

  // Sweeping chrome side exhaust pipe(s)
  const exLen = is60s ? 0.92 : 1.55;
  const exGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.038, exLen, 12)).rotateX(Math.PI / 2);
  const exSide = is60s ? [-1, 1] : [1];
  for (const s of exSide) {
    const pipe = new THREE.Mesh(exGeo, mats.exhaustMat);
    pipe.position.set(
      s * (bodyMaxHalfW * 0.96),
      floorY + (maxTopY - floorY) * 0.42,
      cockpitZ + (is60s ? 0.56 : 0.22)
    );
    targetGroup.add(pipe);
  }

  // Exposed double-wishbone suspension arms connecting cigar tub to all 4 wheels
  addOpenWheelWishbones(
    ctx,
    bodyMaxHalfW * 0.70,
    bodyMaxHalfW * 0.54,
    floorY + 0.20,
    floorY + 0.18,
    0.022
  );

  // Tiny classic round taillights near tail tip (NO wings on cigar cars!)
  const tlY = floorY + 0.22;
  const tlGeo = trackGeo(new THREE.SphereGeometry(0.036, 10, 10));
  for (const s of [-1, 1] as const) {
    const tl = new THREE.Mesh(tlGeo, mats.brakeLightMaterial);
    tl.position.set(s * 0.11, tlY, tailZ - 0.01);
    targetGroup.add(tl);
  }

  return {
    cowlZ: screenZ,
    roofFrontZ: screenZ + 0.08,
    roofRearZ: cockpitZ + 0.32,
    cabinRearZ: cockpitZ + 0.44,
    baseWindshieldY: maxTopY - 0.02,
    cabinTopY: maxTopY + 0.28,
    windshieldWidth: 0.42,
    windshieldHeight: 0.22,
    cabinW: bodyMaxHalfW * 2,
    sillW: bodyMaxHalfW * 2,
    totalBodyLen,
    frontEndZ: noseZ,
    rearEndZ: tailZ,
    hasHood: true,
    hlLeftPos: new THREE.Vector3(-0.14, floorY + 0.22, noseZ - 0.06),
    hlRightPos: new THREE.Vector3(0.14, floorY + 0.22, noseZ - 0.06),
    tlLeftPos: new THREE.Vector3(-0.11, tlY, tailZ + 0.06),
    tlRightPos: new THREE.Vector3(0.11, tlY, tailZ + 0.06),
    isCenterSeat: true,
    hasWindshieldWipers: false,
    isOpenWheel: true,
    cockpitAnchorZOverride: cockpitZ + 0.02,
    cockpitEyeYOverride: maxTopY + 0.24,
  };
}

// ---------------------------------------------------------------------------
// 11. formula_wing — F1 '70→'20 & Formula E Gen1/2/3 (Halo on modern eras!)
// ---------------------------------------------------------------------------

function buildFormulaWing(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    wheelW,
    widthOffset,
    trackW,
    wb,
    frontAxleZ,
    rearAxleZ,
    wheelHubLocalY,
    groundLocalY,
  } = ctx;

  const dim = setup.dimensions;
  const gid = setup.garagePresetId ?? '';
  const isModernHalo =
    gid === 'f1_2010_hybrid' ||
    gid === 'formula_uno_gp' ||
    gid === 'formula_e_gen2' ||
    gid === 'formula_e_gen3_evo';
  const isFormulaE =
    gid === 'formula_e_gen1' ||
    gid === 'formula_e_gen2' ||
    gid === 'formula_e_gen3_evo';
  const is70s = gid === 'f1_1970';
  const castShad = !isSoftwareGl;

  const floorY = groundLocalY + Math.max(0.022, Math.min(0.16, dim.groundClearanceM));
  const noseZ = frontAxleZ - wheelR - (is70s ? 0.56 : 0.78);
  const tailZ = rearAxleZ + wheelR + 0.34;
  const totalBodyLen = tailZ - noseZ;

  const cockpitZ = frontAxleZ + wb * 0.44;
  const tubHalfW = Math.max(0.24, Math.min(0.35, (trackW - wheelW) * 0.25));
  const podOuterHalfW = Math.max(0.46, Math.min(trackW * 0.46, (trackW - wheelW) * 0.5 - 0.05));
  const tubTopY = Math.max(floorY + 0.40, wheelHubLocalY + wheelR * 0.60);

  // 1. Ground-effect carbon flat floor / Venturi plank between front & rear axles
  const floorLen = Math.max(1.2, rearAxleZ - frontAxleZ - wheelR * 1.12);
  const floorMesh = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(podOuterHalfW * 2.04, 0.042, floorLen, 2, 0.015)),
    mats.darkCarbonMat
  );
  floorMesh.position.set(0, floorY + 0.022, (frontAxleZ + rearAxleZ) * 0.5);
  floorMesh.castShadow = castShad;
  targetGroup.add(floorMesh);

  // 2. Pointed sloping monocoque nose cone + central survival cell + engine cover
  const monoStations: HullStation[] = [];
  const numS = 30;
  for (let i = 0; i <= numS; i++) {
    const u = i / numS;
    const z = THREE.MathUtils.lerp(noseZ, tailZ, u);
    let hw: number;
    let yTop: number;
    let yBot: number;

    if (u < 0.36) {
      const t = u / 0.36;
      hw = THREE.MathUtils.lerp(0.085, tubHalfW, Math.pow(t, 0.72));
      yTop = THREE.MathUtils.lerp(floorY + 0.16, tubTopY, Math.pow(t, 0.80));
      yBot = THREE.MathUtils.lerp(floorY + 0.09, floorY + 0.03, t);
    } else if (u < 0.66) {
      hw = tubHalfW;
      yTop = tubTopY + 0.02;
      yBot = floorY + 0.03;
    } else {
      const t = (u - 0.66) / 0.34;
      hw = THREE.MathUtils.lerp(tubHalfW, 0.11, Math.pow(t, 1.1));
      yTop = THREE.MathUtils.lerp(tubTopY + 0.16, floorY + 0.24, Math.pow(t, 1.05));
      yBot = THREE.MathUtils.lerp(floorY + 0.04, floorY + 0.14, t);
    }
    monoStations.push({
      z,
      yBot,
      yBelt: yTop,
      halfWidthBot: hw * 0.90,
      halfWidthMid: hw,
      halfWidthBelt: hw * 0.80,
      crownY: 0.035,
    });
  }
  const monoMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(monoStations, 24, 0.42, 0.42)),
    mats.paintMat
  );
  monoMesh.castShadow = castShad;
  monoMesh.receiveShadow = true;
  targetGroup.add(monoMesh);

  // 3. Sculpted sidepods tapering toward the rear ("coke-bottle" waist!)
  const podFrontZ = cockpitZ - 0.18;
  const podRearZ = rearAxleZ - wheelR * 0.45;
  const podStations: HullStation[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const z = THREE.MathUtils.lerp(podFrontZ, podRearZ, t);
    const widthCurve = t < 0.28 ? 0.90 + 0.10 * (t / 0.28) : 1.0 - 0.62 * Math.pow((t - 0.28) / 0.72, 1.25);
    const hw = podOuterHalfW * widthCurve;
    const h = (tubTopY - floorY) * (is70s ? 0.68 : 0.76) * (1 - 0.38 * Math.pow(t, 1.4));
    podStations.push({
      z,
      yBot: floorY + 0.04,
      yBelt: floorY + 0.04 + h,
      halfWidthBot: hw * 0.96,
      halfWidthMid: hw,
      halfWidthBelt: hw * 0.82,
      crownY: 0.025,
    });
  }
  const podsMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(podStations, 24, 0.34, 0.34)),
    mats.paintMat
  );
  podsMesh.castShadow = castShad;
  podsMesh.receiveShadow = true;
  targetGroup.add(podsMesh);

  // Forward dark radiator intakes inside both sidepod shoulders
  const intakeGeo = trackGeo(new RoundedBoxGeometry(podOuterHalfW - tubHalfW + 0.06, 0.22, 0.12, 2, 0.02));
  for (const s of [-1, 1] as const) {
    const intake = new THREE.Mesh(intakeGeo, mats.darkCarbonMat);
    intake.position.set(s * (tubHalfW + (podOuterHalfW - tubHalfW) * 0.48), floorY + 0.25, podFrontZ + 0.02);
    targetGroup.add(intake);
  }

  // 4. Overhead airbox / roll-hoop intake + dorsal shark fin!
  const airboxTopY = tubTopY + (is70s ? 0.34 : 0.42);
  const airbox = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.24, airboxTopY - tubTopY + 0.08, 0.48, 3, 0.08)),
    mats.paintMat
  );
  airbox.position.set(0, (tubTopY + airboxTopY) * 0.5, cockpitZ + 0.44);
  airbox.rotation.x = -0.18;
  airbox.castShadow = castShad;
  targetGroup.add(airbox);

  const airIntake = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.082, 14)),
    mats.darkCarbonMat
  );
  airIntake.position.set(0, airboxTopY - 0.06, cockpitZ + 0.20);
  airIntake.rotation.y = Math.PI;
  targetGroup.add(airIntake);

  if (!is70s) {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(rearAxleZ - cockpitZ - 0.48, 0);
    finShape.lineTo(rearAxleZ - cockpitZ - 0.48, 0.14);
    finShape.lineTo(0, 0.30);
    finShape.closePath();
    const finGeo = trackGeo(new THREE.ExtrudeGeometry(finShape, { depth: 0.024, bevelEnabled: false }));
    finGeo.translate(0, 0, -0.012);
    finGeo.rotateY(-Math.PI / 2);
    const fin = new THREE.Mesh(finGeo, mats.liveryAccentMat);
    fin.position.set(0, tubTopY + 0.06, cockpitZ + 0.60);
    targetGroup.add(fin);
  }

  // 5. Recessed open cockpit well + driver helmet + small clear aero screen
  const cockpitWell = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(tubHalfW * 1.48, 0.12, 0.72)),
    mats.darkCarbonMat
  );
  cockpitWell.position.set(0, tubTopY + 0.005, cockpitZ);
  targetGroup.add(cockpitWell);

  addStylizedDriver(ctx, 0, tubTopY - 0.02, cockpitZ + 0.04, 0.94, false);

  // Halo titanium safety hoop on modern F1 ('18+) & Formula E Gen2/Gen3!
  if (isModernHalo) {
    const haloGroup = new THREE.Group();
    haloGroup.userData.hideInCockpit = true;

    const haloRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.24, 0.026, 10, 22, Math.PI * 1.15)),
      mats.darkCarbonMat
    );
    haloRing.rotation.x = Math.PI * 0.5;
    haloRing.rotation.z = -Math.PI * 0.075;
    haloRing.scale.set(1.04, 1.38, 1.0);
    haloRing.position.set(0, tubTopY + 0.24, cockpitZ - 0.08);
    haloGroup.add(haloRing);

    // Central titanium halo pillar curving down to nose tub
    addBeamBetween(
      haloGroup,
      trackGeo,
      new THREE.Vector3(0, tubTopY + 0.02, cockpitZ - 0.44),
      new THREE.Vector3(0, tubTopY + 0.24, cockpitZ - 0.36),
      0.036,
      0.046,
      mats.darkCarbonMat,
      false
    );
    targetGroup.add(haloGroup);
  }

  // 6. Sculpted Multi-Element Front Wing + Endplates
  const fwW = trackW + widthOffset * 2 + wheelW * (isFormulaE ? 0.65 : 0.88);
  const fwZ = noseZ + 0.06;
  const fwMain = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(fwW, 0.032, 0.36, 2, 0.012)),
    mats.darkCarbonMat
  );
  fwMain.position.set(0, floorY + 0.072, fwZ);
  fwMain.rotation.x = 0.08;
  fwMain.castShadow = castShad;
  targetGroup.add(fwMain);

  const fwFlap = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(fwW * 0.96, 0.024, 0.16, 2, 0.009)),
    mats.liveryAccentMat
  );
  fwFlap.position.set(0, floorY + 0.12, fwZ + 0.14);
  fwFlap.rotation.x = 0.26;
  targetGroup.add(fwFlap);

  const fwEpGeo = trackGeo(new RoundedBoxGeometry(0.026, 0.24, 0.44, 2, 0.01));
  for (const s of [-1, 1] as const) {
    const ep = new THREE.Mesh(fwEpGeo, mats.paintMat);
    ep.position.set(s * (fwW * 0.5), floorY + 0.14, fwZ + 0.02);
    targetGroup.add(ep);
  }

  // Formula E Gen2/3 sleek front wheel-arch shrouds
  if (isFormulaE && gid !== 'formula_e_gen1') {
    const shroudGeo = buildArchFlareGeo(trackGeo, wheelR * 1.07, wheelR * 1.15, wheelW * 0.86, 0.01);
    for (const s of [-1, 1] as const) {
      const sh = new THREE.Mesh(shroudGeo, mats.paintMat);
      sh.position.set(s * (trackW * 0.5 + widthOffset), wheelHubLocalY, frontAxleZ);
      targetGroup.add(sh);
    }
  }

  // 7. Large Rear Wing + Tall Endplates + Diffuser + Flashing Rain LED
  const rwW = Math.max(0.88, trackW * 0.62);
  const rwY = is70s ? airboxTopY - 0.04 : tubTopY + 0.34;
  const rwZ = tailZ - 0.04;
  const rwMain = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(rwW, 0.042, 0.28, 2, 0.014)),
    mats.darkCarbonMat
  );
  rwMain.position.set(0, rwY, rwZ);
  rwMain.rotation.x = 0.18;
  rwMain.castShadow = castShad;
  targetGroup.add(rwMain);

  const rwDrs = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(rwW * 0.98, 0.032, 0.15, 2, 0.01)),
    mats.liveryAccentMat
  );
  rwDrs.position.set(0, rwY + 0.11, rwZ + 0.08);
  rwDrs.rotation.x = 0.34;
  targetGroup.add(rwDrs);

  const rwEpGeo = trackGeo(new RoundedBoxGeometry(0.026, 0.42, 0.44, 2, 0.012));
  for (const s of [-1, 1] as const) {
    const ep = new THREE.Mesh(rwEpGeo, mats.paintMat);
    ep.position.set(s * (rwW * 0.5), rwY - 0.04, rwZ + 0.04);
    targetGroup.add(ep);

    // Twin central pylons
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * 0.08, floorY + 0.22, rwZ - 0.14),
      new THREE.Vector3(s * 0.08, rwY, rwZ),
      0.028,
      0.11,
      mats.darkCarbonMat,
      castShad
    );
  }

  // Rear diffuser + central rain/brake LED bar
  const diffuser = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(podOuterHalfW * 1.45, 0.16, 0.28, 2, 0.02)),
    mats.darkCarbonMat
  );
  diffuser.position.set(0, floorY + 0.09, rearAxleZ + wheelR * 0.55);
  targetGroup.add(diffuser);

  const rainLight = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(0.08, 0.12, 0.05, 1, 0.01)),
    mats.brakeLightMaterial
  );
  rainLight.position.set(0, floorY + 0.22, tailZ + 0.01);
  targetGroup.add(rainLight);

  // Double-wishbone suspension arms to all 4 exposed open wheels
  addOpenWheelWishbones(
    ctx,
    tubHalfW * 0.85,
    0.16,
    floorY + 0.20,
    floorY + 0.20,
    0.024
  );

  return {
    cowlZ: cockpitZ - 0.36,
    roofFrontZ: cockpitZ - 0.12,
    roofRearZ: cockpitZ + 0.32,
    cabinRearZ: cockpitZ + 0.44,
    baseWindshieldY: tubTopY - 0.02,
    cabinTopY: airboxTopY,
    windshieldWidth: tubHalfW * 1.6,
    windshieldHeight: 0.26,
    cabinW: tubHalfW * 2,
    sillW: podOuterHalfW * 2,
    totalBodyLen,
    frontEndZ: noseZ,
    rearEndZ: tailZ,
    hasHood: true,
    hlLeftPos: new THREE.Vector3(-0.18, floorY + 0.18, noseZ - 0.04),
    hlRightPos: new THREE.Vector3(0.18, floorY + 0.18, noseZ - 0.04),
    tlLeftPos: new THREE.Vector3(-0.08, floorY + 0.22, tailZ + 0.08),
    tlRightPos: new THREE.Vector3(0.08, floorY + 0.22, tailZ + 0.08),
    isCenterSeat: true,
    hasWindshieldWipers: false,
    isOpenWheel: true,
    cockpitAnchorZOverride: cockpitZ - 0.02,
    cockpitEyeYOverride: tubTopY + 0.20,
  };
}

// ---------------------------------------------------------------------------
// 12. lemans_prototype — Le Mans Hypercar LMH 24h (Low fenders + shark fin!)
// ---------------------------------------------------------------------------

function buildLeMansPrototype(ctx: SculptedCarBuildContext): SculptedCarMetrics {
  const {
    setup,
    isSoftwareGl,
    targetGroup,
    trackGeo,
    mats,
    wheelR,
    wheelW,
    widthOffset,
    trackW,
    wb,
    frontAxleZ,
    rearAxleZ,
    axleSlots,
    wheelHubLocalY,
    groundLocalY,
  } = ctx;

  const dim = setup.dimensions;
  const castShad = !isSoftwareGl;

  const bodyHalfW = trackW * 0.5 + widthOffset + wheelW * 0.5 + 0.06;
  const bodyW = bodyHalfW * 2;
  const floorY = groundLocalY + Math.max(0.032, Math.min(0.18, dim.groundClearanceM));
  const frontEndZ = frontAxleZ - wheelR - 0.62;
  const rearEndZ = rearAxleZ + wheelR + 0.68;
  const totalBodyLen = rearEndZ - frontEndZ;
  const wheelTopY = wheelHubLocalY + wheelR;

  const deckBeltY = Math.max(floorY + 0.42, wheelTopY + 0.05);
  const canopyTopY = Math.max(deckBeltY + 0.34, wheelTopY + 0.40);
  const canopyFrontZ = frontAxleZ + wb * 0.14;
  const canopyRearZ = rearAxleZ - wb * 0.12;

  // 1. Ultra-low wide ground-effect carbon splitter & flat floor
  const splitter = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 1.01, 0.044, totalBodyLen * 0.98, 2, 0.015)),
    mats.darkCarbonMat
  );
  splitter.position.set(0, floorY + 0.022, (frontEndZ + rearEndZ) * 0.5);
  splitter.castShadow = castShad;
  targetGroup.add(splitter);

  // 2. Main ultra-low sculpted LMP/LMH hull body with high muscled fenders over axles
  const stations: HullStation[] = [];
  const numStations = 48;
  const archCutR = wheelR * 1.19;
  for (let i = 0; i <= numStations; i++) {
    const u = i / numStations;
    const z = THREE.MathUtils.lerp(frontEndZ, rearEndZ, u);
    const planF = computePlanWidthFactor(u, 0.16, 0.86, 0.08, 0.94);

    let fenderBump = 0;
    let archLift = 0;
    for (const slot of axleSlots) {
      const dist = Math.abs(z - slot.z);
      if (dist < archCutR * 1.5) {
        const k = Math.cos((dist / (archCutR * 1.5)) * Math.PI * 0.5);
        fenderBump = Math.max(fenderBump, 0.095 * k * k);
      }
      if (dist < archCutR) {
        const arc = Math.sqrt(Math.max(0, 1 - (dist / archCutR) ** 2));
        const targetY = Math.max(floorY, Math.min(deckBeltY - 0.045, wheelHubLocalY + wheelR * 1.13 * arc));
        archLift = Math.max(archLift, targetY - floorY);
      }
    }

    const noseDip = u < 0.18 ? (1 - smoothstep(0, 0.18, u)) * 0.14 : 0;
    const yBot = floorY + 0.02 + archLift * 0.95;
    const yBelt = deckBeltY - noseDip + fenderBump;
    stations.push({
      z,
      yBot,
      yBelt: Math.max(yBot + 0.12, yBelt),
      halfWidthBot: (bodyHalfW * 0.94 - archLift * 0.08) * planF,
      halfWidthMid: (bodyHalfW + 0.02) * planF,
      halfWidthBelt: (bodyHalfW * 0.95) * planF,
      crownY: -0.025, // slightly sunken central nose channel between tall muscular fenders!
    });
  }

  const hullMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(stations, 32, 0.30, 0.32)),
    mats.paintMat
  );
  hullMesh.castShadow = castShad;
  hullMesh.receiveShadow = true;
  targetGroup.add(hullMesh);

  addWheelArches(ctx, floorY, bodyHalfW, mats.paintMat, 0.026, 0.034, false, deckBeltY + 0.06);

  // Dark sculpted front fender top air-extractor louvers
  const louverGeo = trackGeo(new RoundedBoxGeometry(0.24, 0.02, 0.36, 1, 0.008));
  for (const s of [-1, 1] as const) {
    const lv = new THREE.Mesh(louverGeo, mats.darkCarbonMat);
    lv.position.set(s * bodyHalfW * 0.68, deckBeltY + 0.088, frontAxleZ + 0.05);
    lv.rotation.x = 0.08;
    targetGroup.add(lv);
  }

  // 3. Narrow tightly centered teardrop/bubble canopy cockpit!
  const canopyHalfW = Math.max(0.36, bodyHalfW * 0.44);
  const canopyStations: HullStation[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const z = THREE.MathUtils.lerp(canopyFrontZ - 0.14, canopyRearZ + 0.32, t);
    const wArc = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const hw = Math.max(0.14, canopyHalfW * (0.28 + 0.72 * wArc));
    const hCurve = t < 0.42
      ? Math.sin((t / 0.42) * Math.PI * 0.5)
      : 1.0 - 0.76 * Math.pow((t - 0.42) / 0.58, 1.35);
    canopyStations.push({
      z,
      yBot: deckBeltY - 0.04,
      yBelt: deckBeltY + (canopyTopY - deckBeltY) * hCurve,
      halfWidthBot: hw * 1.12,
      halfWidthMid: hw,
      halfWidthBelt: hw * 0.74,
      crownY: 0.045 * hCurve,
    });
  }

  // Main canopy shell in dark tinted glossy glass/carbon look!
  const canopyMesh = new THREE.Mesh(
    trackGeo(buildLoftedHullGeometry(canopyStations, 24, 0.48, 0.46)),
    mats.sideGlassMat
  );
  canopyMesh.renderOrder = 4;
  canopyMesh.castShadow = castShad;
  targetGroup.add(canopyMesh);

  // Roof cap stripe & cockpit side A-pillar frames
  const roofSpine = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(canopyHalfW * 0.88, 0.06, (canopyRearZ - canopyFrontZ) * 0.55, 3, 0.03)),
    mats.paintMat
  );
  roofSpine.position.set(0, canopyTopY - 0.015, (canopyFrontZ + canopyRearZ) * 0.5 - 0.04);
  targetGroup.add(roofSpine);

  // 4. Full-height iconic central DORSAL SHARK FIN running from canopy airbox to rear wing!
  const finLen = rearEndZ - (canopyRearZ - 0.14) - 0.10;
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(finLen, 0);
  finShape.lineTo(finLen, 0.24);
  finShape.lineTo(0, canopyTopY - deckBeltY + 0.02);
  finShape.closePath();
  const finGeo = trackGeo(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  finGeo.translate(0, 0, -0.018);
  finGeo.rotateY(-Math.PI / 2);
  const finMesh = new THREE.Mesh(finGeo, mats.paintMat);
  finMesh.position.set(0, deckBeltY - 0.02, canopyRearZ - 0.10);
  finMesh.castShadow = castShad;
  targetGroup.add(finMesh);

  // Sculpted racing mirrors mounted on the narrow canopy flanks
  addSculptedMirrors(ctx, canopyHalfW + 0.18, deckBeltY + 0.16, canopyFrontZ + 0.26, false);

  // 5. Recessed Endurance LED Blade Headlights inside front fender faces
  const hlSpread = bodyHalfW * 0.68;
  const hlY = floorY + 0.34;
  const hlGeo = trackGeo(new RoundedBoxGeometry(0.18, 0.075, 0.12, 2, 0.018));
  for (const s of [-1, 1] as const) {
    const hl = new THREE.Mesh(hlGeo, mats.headlightMat);
    hl.position.set(s * hlSpread, hlY, frontEndZ + 0.025);
    hl.rotation.z = s * 0.24;
    targetGroup.add(hl);
  }

  // 6. Huge Multi-Element Endurance Rear Wing + Tall Endplates + Full-Width LED Taillight Bar + Diffuser
  const wingW = bodyW * 0.96;
  const wingY = canopyTopY - 0.04;
  const wingZ = rearEndZ - 0.12;
  const wingMain = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(wingW, 0.048, 0.36, 2, 0.015)),
    mats.darkCarbonMat
  );
  wingMain.position.set(0, wingY, wingZ);
  wingMain.rotation.x = 0.14;
  wingMain.castShadow = castShad;
  targetGroup.add(wingMain);

  const epGeo = trackGeo(new RoundedBoxGeometry(0.030, 0.42, 0.56, 2, 0.012));
  for (const s of [-1, 1] as const) {
    const ep = new THREE.Mesh(epGeo, mats.liveryAccentMat);
    ep.position.set(s * (wingW * 0.5), wingY - 0.06, wingZ + 0.04);
    targetGroup.add(ep);

    // Swan-neck wing pylons
    addBeamBetween(
      targetGroup,
      trackGeo,
      new THREE.Vector3(s * 0.28, deckBeltY - 0.02, rearEndZ - 0.36),
      new THREE.Vector3(s * 0.28, wingY + 0.01, wingZ),
      0.034,
      0.11,
      mats.darkCarbonMat,
      castShad
    );
  }

  // Full-width Le Mans signature glowing red LED taillight bar
  const tlY = deckBeltY - 0.14;
  const tlHousing = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.90, 0.088, 0.06, 2, 0.015)),
    mats.darkCarbonMat
  );
  tlHousing.position.set(0, tlY, rearEndZ + 0.018);
  targetGroup.add(tlHousing);

  const tlBar = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.86, 0.056, 0.045, 2, 0.014)),
    mats.brakeLightMaterial
  );
  tlBar.position.set(0, tlY, rearEndZ + 0.036);
  targetGroup.add(tlBar);

  // Aggressive rear diffuser with vertical strakes
  const diff = new THREE.Mesh(
    trackGeo(new RoundedBoxGeometry(bodyW * 0.86, 0.22, 0.26, 2, 0.02)),
    mats.darkCarbonMat
  );
  diff.position.set(0, floorY + 0.11, rearEndZ - 0.08);
  targetGroup.add(diff);

  const strakeGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.18, 0.20));
  for (const sx of [-0.36, -0.18, 0, 0.18, 0.36]) {
    const st = new THREE.Mesh(strakeGeo, mats.darkCarbonMat);
    st.position.set(sx * bodyW, floorY + 0.10, rearEndZ + 0.02);
    targetGroup.add(st);
  }

  return {
    cowlZ: canopyFrontZ,
    roofFrontZ: canopyFrontZ + 0.34,
    roofRearZ: canopyRearZ,
    cabinRearZ: canopyRearZ + 0.18,
    baseWindshieldY: deckBeltY - 0.02,
    cabinTopY: canopyTopY,
    windshieldWidth: canopyHalfW * 1.8,
    windshieldHeight: Math.max(0.28, canopyTopY - deckBeltY),
    cabinW: canopyHalfW * 2,
    sillW: bodyW,
    totalBodyLen,
    frontEndZ,
    rearEndZ,
    hasHood: true,
    hlLeftPos: new THREE.Vector3(-hlSpread, hlY, frontEndZ - 0.08),
    hlRightPos: new THREE.Vector3(hlSpread, hlY, frontEndZ - 0.08),
    tlLeftPos: new THREE.Vector3(-bodyHalfW * 0.64, tlY, rearEndZ + 0.08),
    tlRightPos: new THREE.Vector3(bodyHalfW * 0.64, tlY, rearEndZ + 0.08),
    isCenterSeat: true,
    hasWindshieldWipers: true,
    cockpitAnchorZOverride: canopyFrontZ + 0.56,
    cockpitEyeYOverride: canopyTopY - 0.12,
  };
}

/**
 * Complete registry mapping all 12 sculpted vehicle archetypes to their builder functions.
 */
const ARCHETYPE_BUILDERS: Record<
  CarArchetypeId,
  (ctx: SculptedCarBuildContext) => SculptedCarMetrics
> = {
  bubble_classic: buildSculptedRoadCar,
  hatchback: buildSculptedRoadCar,
  sedan_fastback: buildSculptedRoadCar,
  suv_crossover: buildSculptedRoadCar,
  multipla_mpv: buildSculptedRoadCar,
  coupe_gt: buildSculptedRoadCar,
  micro_pod: buildMicroPod,
  van_camper: buildVanCamper,
  truck_cab: buildTruckCab,
  formula_cigar: buildFormulaCigar,
  formula_wing: buildFormulaWing,
  lemans_prototype: buildLeMansPrototype,
};

export function buildSculptedCar(ctx: SculptedCarBuildContext): SculptedCarMetrics | null {
  const fn = ARCHETYPE_BUILDERS[ctx.archetype];
  return fn ? fn(ctx) : null;
}
