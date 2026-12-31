import * as THREE from 'three';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  type EnvironmentConfig,
} from '../physics/environment';
import {
  SURFACE_ORDER,
  getSurfaceSpec,
  type SurfaceLevel,
  type SurfaceType,
} from '../physics/surfaces';
import {
  BLOCK_CATALOG,
  COASTAL_ISLAND_SHORE_M,
  ROAD_WIDTH_M,
  computeRoadCarvedTerrainHeightAt,
  evalLocalCenterline,
  getBlockBarrierSpec,
  getBlockTotalLengthM,
  getNaturalTrackTerrainHeightAt,
  getTrackExtentM,
  isTrackClosedLoop,
  localPointToWorld,
  orderTrackBlocks,
  sanitizeTerrainProfile,
  sanitizeTerrainSeed,
  type BlockBarrierOverride,
  type BlockType,
  type ConnectorSpec,
  type CustomTrack,
  type RoadWidthOption,
  type TrackBarrierMode,
  type TrackBlock,
} from '../tracks/trackModel';
import {
  computeBrakeMarkerPlacements,
  getBlockCurbCoverage,
  hasNonFlatTrackTerrain,
  type BlockCurbCoverage,
} from '../tracks/trackRoadFeatures';
import {
  getCachedHotWheelsCurbTexture,
  getCachedCurbStripeTexture,
  getCachedRacingCurbTexture,
  getCachedStartCheckeredTexture,
  getCachedSurfaceTextureSet,
  getCachedTerrainDetailTextureSet,
  type SurfaceTextureSet,
} from './textures';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from './graphicStyle';
import { buildHorizonLandscape } from './horizonLandscape';
import { buildTrackSceneryRenderer } from './trackSceneryRenderer';
import {
  buildTopGearAerodromeRig,
  type TopGearAerodromeRig,
} from './topGearAerodrome';
import { TOP_GEAR_TRACK_ID } from '../tracks/specialTestTracks';

export const DECK_Y_OFFSET = 0.035;

export interface TrackRendererRig {
  group: THREE.Group;
  setTrack: (track: CustomTrack) => void;
  getPickableMeshes: () => THREE.Object3D[];
  setGraphicStyle: (style: GraphicStyle) => void;
  updateEnvironmentVisuals: (
    env: EnvironmentConfig,
    surfaceWetness: number,
    lampsOnFactor?: number
  ) => void;
  updateAnimation: (
    dt: number,
    env: EnvironmentConfig,
    surfaceWetness: number
  ) => void;
  dispose: () => void;
}

export interface GhostBlockSpec {
  type: BlockType;
  mirror: boolean;
  roadWidthM: RoadWidthOption;
  entryWidthM?: RoadWidthOption;
  entrySlopeRatio?: number;
  exitSlopeRatio?: number;
  hasCurbs: boolean;
  barrierMode?: TrackBarrierMode;
  barrierOverride?: BlockBarrierOverride;
  entryY?: number;
  connector?: ConnectorSpec;
}

type LocalTrackShape = Pick<
  TrackBlock,
  'type' | 'mirror' | 'roadWidthM' | 'entryWidthM' | 'entrySlopeRatio' | 'exitSlopeRatio' | 'connector'
>;

function getSegmentCountForBlock(block: LocalTrackShape): number {
  const hasWidthTaper =
    block.entryWidthM !== undefined && block.entryWidthM !== block.roadWidthM;
  switch (block.type) {
    case 'connector':
      return 32;
    case 'chicane_s':
      return 24;
    case 'curve_mega':
      return 32;
    case 'curve_wide':
    case 'curve_banked':
    case 'hairpin':
      return 24;
    case 'curve_30':
    case 'curve_45':
    case 'curve_tight':
      return 16;
    case 'bump':
    case 'ramp_long':
    case 'ramp_down_long':
      return 20;
    case 'ramp_gentle':
    case 'ramp_steep':
    case 'ramp_down_gentle':
    case 'ramp_down_steep':
      return 14;
    default:
      return hasWidthTaper ? 10 : 4;
  }
}



/**
 * Builds a unified parametric ribbon mesh from evalLocalCenterline(block, u),
 * supporting straight blocks, arcs, chicanes, C1 slopes, 12-deg banking,
 * Hermite loop connectors, and smooth trapezoidal width transitions.
 */
function buildParametricDeckGeometry(
  block: LocalTrackShape,
  segments: number,
  crossSegs: number,
  yOffset = DECK_Y_OFFSET
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cols = crossSegs + 1;
  let cumLen = 0;
  let prevX = 0;
  let prevZ = 0;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const c = evalLocalCenterline(block, u);
    if (i > 0) {
      cumLen += Math.hypot(c.x - prevX, c.z - prevZ);
    }
    prevX = c.x;
    prevZ = c.z;

    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
    for (let j = 0; j <= crossSegs; j++) {
      const frac = j / crossSegs - 0.5; // -0.5 (left) .. +0.5 (right)
      const w = frac * 2 * c.halfW;
      const px = c.x + c.rx * w;
      const pz = c.z + c.rz * w;
      const py = c.y + w * tanBank + yOffset;
      positions.push(px, py, pz);
      uvs.push((w + c.halfW) / 14, cumLen / 14);
    }

    if (i < segments) {
      for (let j = 0; j < crossSegs; j++) {
        const a = i * cols + j;
        const b = a + 1;
        const cIdx = (i + 1) * cols + j;
        const d = cIdx + 1;
        // +Y upward winding in right-handed Three.js space (+X right, -Z forward)
        indices.push(a, b, cIdx);
        indices.push(b, d, cIdx);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Low beveled racing curb (~6.5 cm peak height, 0.42m outside road edge) used in 'circuit' mode.
 */
function buildCurbStripGeometry(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  yOffset = DECK_Y_OFFSET,
  uStart = 0,
  uEnd = 1
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const u0 = Math.max(0, Math.min(1, uStart));
  const u1 = Math.max(u0, Math.min(1, uEnd));
  const subSegs = Math.max(2, Math.round(segments * (u1 - u0)));

  let cumLen = 0;
  let prevX = 0;
  let prevZ = 0;

  for (let i = 0; i <= subSegs; i++) {
    const u = u0 + (u1 - u0) * (i / subSegs);
    const c = evalLocalCenterline(block, u);
    if (i > 0) {
      cumLen += Math.hypot(c.x - prevX, c.z - prevZ);
    }
    prevX = c.x;
    prevZ = c.z;

    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
    // Order 3 cross vertices strictly from LEFT -> RIGHT so upward winding matches deck
    const wProfile: Array<{ w: number; lift: number; uvU: number }> =
      sideSign < 0
        ? [
            { w: -c.halfW - 0.42, lift: 0.02, uvU: 0 },
            { w: -c.halfW - 0.19, lift: 0.065, uvU: 0.5 },
            { w: -c.halfW + 0.06, lift: 0.004, uvU: 1 },
          ]
        : [
            { w: c.halfW - 0.06, lift: 0.004, uvU: 0 },
            { w: c.halfW + 0.19, lift: 0.065, uvU: 0.5 },
            { w: c.halfW + 0.42, lift: 0.02, uvU: 1 },
          ];

    for (const pt of wProfile) {
      const px = c.x + c.rx * pt.w;
      const pz = c.z + c.rz * pt.w;
      const py = c.y + pt.w * tanBank + yOffset + pt.lift;
      positions.push(px, py, pz);
      uvs.push(pt.uvU, cumLen / 3.2);
    }

    if (i < subSegs) {
      for (let j = 0; j < 2; j++) {
        const a = i * 3 + j;
        const b = a + 1;
        const cIdx = a + 3;
        const d = a + 4;
        indices.push(a, b, cIdx);
        indices.push(b, d, cIdx);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Crisp white outer roadway edge line painted just inside the asphalt boundary.
 */
function buildEdgeLineStripGeometry(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  uStart = 0,
  uEnd = 1,
  yOffset = DECK_Y_OFFSET + 0.011
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  const u0 = Math.max(0, Math.min(1, uStart));
  const u1 = Math.max(u0, Math.min(1, uEnd));
  const subSegs = Math.max(2, Math.round(segments * (u1 - u0)));
  const lineWidthM = 0.2;
  const edgeInsetM = 0.12;

  for (let i = 0; i <= subSegs; i++) {
    const u = u0 + (u1 - u0) * (i / subSegs);
    const c = evalLocalCenterline(block, u);
    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;

    const wA = sideSign < 0 ? -c.halfW + edgeInsetM : c.halfW - edgeInsetM - lineWidthM;
    const wB = sideSign < 0 ? -c.halfW + edgeInsetM + lineWidthM : c.halfW - edgeInsetM;

    positions.push(c.x + c.rx * wA, c.y + wA * tanBank + yOffset, c.z + c.rz * wA);
    positions.push(c.x + c.rx * wB, c.y + wB * tanBank + yOffset, c.z + c.rz * wB);

    if (i < subSegs) {
      const a = i * 2;
      const b = a + 1;
      const cIdx = a + 2;
      const d = a + 3;
      indices.push(a, b, cIdx);
      indices.push(b, d, cIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createBrakeMarkerTexture(distanceM: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 320);

  // Outer motorsport border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 494, 302);

  // Top & bottom thin red FIA accent strips
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(18, 18, 476, 20);
  ctx.fillRect(18, 282, 476, 20);

  // Bold high-contrast distance numeral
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

/**
 * Concrete/paved verge strip filling the gap between road/curb and side barrier face.
 */
function buildShoulderStripGeometry(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  innerOutM: number,
  outerOutM: number,
  yOffset = DECK_Y_OFFSET - 0.005
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const c = evalLocalCenterline(block, u);
    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;

    const wA = sideSign < 0 ? -c.halfW - outerOutM : c.halfW + innerOutM;
    const wB = sideSign < 0 ? -c.halfW - innerOutM : c.halfW + outerOutM;

    positions.push(
      c.x + c.rx * wA,
      c.y + wA * tanBank + yOffset,
      c.z + c.rz * wA,
      c.x + c.rx * wB,
      c.y + wB * tanBank + yOffset,
      c.z + c.rz * wB
    );

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const cIdx = a + 2;
      const d = a + 3;
      indices.push(a, b, cIdx);
      indices.push(b, d, cIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Circuit solid concrete/Armco barrier (1.05m tall): lower Jersey-style wall + top racing stripe band.
 */
function buildCircuitBarrierGeometries(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  offsetM: number,
  totalHeightM: number
): { bodyGeo: THREE.BufferGeometry; topStripeGeo: THREE.BufferGeometry } {
  const stripeH = 0.21;
  const bodyTop = Math.max(0.45, totalHeightM - stripeH);

  // Lower concrete body cross-section (local lateral out-from-face, height above deck)
  const bodyProfile: Array<[number, number]> = [
    [-0.06, -0.04],
    [0.0, 0.22],
    [0.03, bodyTop],
    [0.24, bodyTop],
    [0.26, -0.04],
  ];

  // Top racing red/white stripe cap
  const stripeProfile: Array<[number, number]> = [
    [0.02, bodyTop],
    [0.03, totalHeightM],
    [0.24, totalHeightM],
    [0.24, bodyTop],
  ];

  const extrudeProfile = (
    profile: Array<[number, number]>,
    withUvs: boolean
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const nPts = profile.length;
    let cumLen = 0;
    let prevX = 0;
    let prevZ = 0;

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const c = evalLocalCenterline(block, u);
      if (i > 0) cumLen += Math.hypot(c.x - prevX, c.z - prevZ);
      prevX = c.x;
      prevZ = c.z;
      const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;

      for (let p = 0; p < nPts; p++) {
        const [latOut, hOff] = profile[p];
        const w = sideSign * (c.halfW + offsetM + latOut);
        const px = c.x + c.rx * w;
        const pz = c.z + c.rz * w;
        const py = c.y + w * tanBank + DECK_Y_OFFSET + hOff;
        positions.push(px, py, pz);
        if (withUvs) {
          uvs.push(p / (nPts - 1), cumLen / 3.8);
        }
      }

      if (i < segments) {
        for (let p = 0; p < nPts - 1; p++) {
          const a = i * nPts + p;
          const b = a + 1;
          const cIdx = (i + 1) * nPts + p;
          const d = cIdx + 1;
          if (sideSign > 0) {
            indices.push(a, cIdx, b);
            indices.push(b, cIdx, d);
          } else {
            indices.push(a, b, cIdx);
            indices.push(b, d, cIdx);
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (withUvs) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    }
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  return {
    bodyGeo: extrudeProfile(bodyProfile, false),
    topStripeGeo: extrudeProfile(stripeProfile, true),
  };
}

/**
 * Metallic double-wave W-beam guardrail for 'Strada Normale' curves & bridges.
 */
function buildWBeamGuardrailGeometry(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  offsetM: number,
  railTopY: number
): THREE.BufferGeometry {
  const railBottomY = Math.max(0.32, railTopY - 0.34);
  const railSpan = railTopY - railBottomY;
  // Double-wave W-beam cross section: [latOutFromFace, y]
  const profile: Array<[number, number]> = [
    [0.09, railBottomY],
    [0.0, railBottomY + railSpan * 0.22],
    [0.085, railBottomY + railSpan * 0.5],
    [0.0, railBottomY + railSpan * 0.78],
    [0.09, railTopY],
  ];

  const positions: number[] = [];
  const indices: number[] = [];
  const nPts = profile.length;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const c = evalLocalCenterline(block, u);
    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;

    for (let p = 0; p < nPts; p++) {
      const [latOut, hOff] = profile[p];
      const w = sideSign * (c.halfW + offsetM + latOut);
      const px = c.x + c.rx * w;
      const pz = c.z + c.rz * w;
      const py = c.y + w * tanBank + DECK_Y_OFFSET + hOff;
      positions.push(px, py, pz);
    }

    if (i < segments) {
      for (let p = 0; p < nPts - 1; p++) {
        const a = i * nPts + p;
        const b = a + 1;
        const cIdx = (i + 1) * nPts + p;
        const d = cIdx + 1;
        if (sideSign > 0) {
          indices.push(a, cIdx, b);
          indices.push(b, cIdx, d);
        } else {
          indices.push(a, b, cIdx);
          indices.push(b, d, cIdx);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Low concrete bridge kerb/plinth sitting underneath bridge W-beam guardrails.
 */
function buildBridgeParapetBaseGeometry(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  offsetM: number
): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [
    [-0.02, -0.05],
    [0.0, 0.24],
    [0.24, 0.24],
    [0.26, -0.05],
  ];
  const positions: number[] = [];
  const indices: number[] = [];
  const nPts = profile.length;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const c = evalLocalCenterline(block, u);
    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;

    for (let p = 0; p < nPts; p++) {
      const [latOut, hOff] = profile[p];
      const w = sideSign * (c.halfW + offsetM + latOut);
      const px = c.x + c.rx * w;
      const pz = c.z + c.rz * w;
      const py = c.y + w * tanBank + DECK_Y_OFFSET + hOff;
      positions.push(px, py, pz);
    }

    if (i < segments) {
      for (let p = 0; p < nPts - 1; p++) {
        const a = i * nPts + p;
        const b = a + 1;
        const cIdx = (i + 1) * nPts + p;
        const d = cIdx + 1;
        if (sideSign > 0) {
          indices.push(a, cIdx, b);
          indices.push(b, cIdx, d);
        } else {
          indices.push(a, b, cIdx);
          indices.push(b, d, cIdx);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildStartDecalGeometry(block: LocalTrackShape): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const segs = 4;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const u = 0.1 + 0.8 * t;
    const c = evalLocalCenterline(block, u);
    const decalHalfW = Math.min(c.halfW - 0.35, Math.max(3.1, c.halfW - 0.75));
    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;

    const wL = -decalHalfW;
    const wR = decalHalfW;
    positions.push(
      c.x + c.rx * wL,
      c.y + wL * tanBank + DECK_Y_OFFSET + 0.012,
      c.z + c.rz * wL
    );
    positions.push(
      c.x + c.rx * wR,
      c.y + wR * tanBank + DECK_Y_OFFSET + 0.012,
      c.z + c.rz * wR
    );
    uvs.push(0, t, 1, t);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const cIdx = a + 2;
      const d = a + 3;
      indices.push(a, b, cIdx);
      indices.push(b, d, cIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildEdgeSkirtGeometry(
  block: LocalTrackShape,
  sideSign: -1 | 1,
  segments: number,
  getGroundLocalY: (lx: number, lz: number) => number,
  bottomOffsetFromDeck?: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const c = evalLocalCenterline(block, u);
    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
    const w = sideSign * (c.halfW + 0.08);
    const px = c.x + c.rx * w;
    const pz = c.z + c.rz * w;
    const topY = c.y + w * tanBank + DECK_Y_OFFSET;
    const groundY = getGroundLocalY(px, pz);
    const botY =
      bottomOffsetFromDeck !== undefined
        ? Math.max(groundY, topY - bottomOffsetFromDeck)
        : groundY;

    positions.push(px, Math.min(botY, topY), pz);
    positions.push(px, topY, pz);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const cIdx = a + 2;
      const d = a + 3;
      indices.push(a, b, cIdx);
      indices.push(b, d, cIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createGhostBlockGeometryGroup(
  spec: GhostBlockSpec,
  mat: THREE.Material,
  curbMat: THREE.Material
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const localShape: LocalTrackShape = {
    type: spec.type,
    mirror: spec.mirror,
    roadWidthM: spec.roadWidthM,
    entryWidthM: spec.entryWidthM ?? spec.roadWidthM,
    entrySlopeRatio: spec.entrySlopeRatio ?? 0,
    exitSlopeRatio: spec.exitSlopeRatio ?? 0,
    connector: spec.connector,
  };
  const segs = Math.min(24, Math.max(6, getSegmentCountForBlock(localShape)));
  const deckGeo = buildParametricDeckGeometry(localShape, segs, 4, DECK_Y_OFFSET);
  disposables.push(deckGeo);
  group.add(new THREE.Mesh(deckGeo, mat));

  const dummyBlock: TrackBlock = {
    id: 'ghost',
    type: spec.type,
    entryX: 0,
    entryY: spec.entryY ?? 0,
    entryZ: 0,
    entryYawRad: 0,
    mirror: spec.mirror,
    roadWidthM: spec.roadWidthM,
    entryWidthM: spec.entryWidthM ?? spec.roadWidthM,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    hasCurbs: spec.hasCurbs,
    barrierOverride: spec.barrierOverride,
    connector: spec.connector,
  };
  const bSpec = getBlockBarrierSpec(
    { barrierMode: spec.barrierMode ?? 'circuit' },
    dummyBlock
  );

  for (const side of [-1, 1] as const) {
    const active = side === -1 ? bSpec.leftBarrier : bSpec.rightBarrier;
    if (!active) continue;
    if (bSpec.barrierStyle === 'circuit_wall') {
      const { bodyGeo } = buildCircuitBarrierGeometries(
        localShape,
        side,
        segs,
        bSpec.barrierOffsetM,
        bSpec.barrierHeightM * 0.72
      );
      disposables.push(bodyGeo);
      group.add(new THREE.Mesh(bodyGeo, curbMat));
    } else {
      const railGeo = buildWBeamGuardrailGeometry(
        localShape,
        side,
        segs,
        bSpec.barrierOffsetM,
        bSpec.barrierHeightM
      );
      disposables.push(railGeo);
      group.add(new THREE.Mesh(railGeo, curbMat));
    }
  }

  return { group, disposables };
}

export function buildTrackRenderer(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): TrackRendererRig {
  const group = new THREE.Group();
  const baseDisposables: Array<{ dispose: () => void }> = [];
  const trackBase = <T extends { dispose: () => void }>(item: T): T => {
    baseDisposables.push(item);
    return item;
  };

  // Shared surface textures across all 5 materials (Motorsport Pro & Minimal Classic)
  const proTextureSets: Record<SurfaceType, SurfaceTextureSet> = {} as Record<
    SurfaceType,
    SurfaceTextureSet
  >;
  const minimalTextureSets: Record<SurfaceType, SurfaceTextureSet> = {} as Record<
    SurfaceType,
    SurfaceTextureSet
  >;
  for (const type of SURFACE_ORDER) {
    proTextureSets[type] = getCachedSurfaceTextureSet(
      type,
      maxAnisotropy,
      'motorsport_pro',
      1,
      1
    );
    minimalTextureSets[type] = getCachedSurfaceTextureSet(
      type,
      maxAnisotropy,
      'minimal_classic',
      1,
      1
    );
  }

  // Outer perimeter grass surround outside active +/-500m terrain mesh (never covers deep valleys inside arena)
  const grassSet = proTextureSets.grass;
  const terrainDetailSet = getCachedTerrainDetailTextureSet(maxAnisotropy);
  const fieldMat = trackBase(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: grassSet.map,
      bumpMap: grassSet.bumpMap,
      bumpScale: 0.055,
      roughness: 0.92,
      metalness: 0.0,
      clearcoat: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: 4,
      polygonOffsetUnits: 4,
    })
  );
  const terrainMat = trackBase(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: terrainDetailSet.map,
      bumpMap: terrainDetailSet.bumpMap,
      bumpScale: 0.055,
      roughness: 0.91,
      metalness: 0.0,
      clearcoat: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    })
  );

  const outerFieldGroup = new THREE.Group();
  const OUTER_EXTENT = 1400;
  const INNER_EXTENT = 496;
  const addOuterQuad = (xMin: number, xMax: number, zMin: number, zMax: number) => {
    const w = xMax - xMin;
    const d = zMax - zMin;
    const qGeo = trackBase(new THREE.PlaneGeometry(w, d));
    qGeo.rotateX(-Math.PI / 2);
    const uvAttr = qGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * (w / 20), uvAttr.getY(i) * (d / 20));
    }
    const qMesh = new THREE.Mesh(qGeo, fieldMat);
    qMesh.position.set((xMin + xMax) * 0.5, -0.08, (zMin + zMax) * 0.5);
    qMesh.receiveShadow = !isSoftwareGl;
    outerFieldGroup.add(qMesh);
  };
  addOuterQuad(-OUTER_EXTENT, OUTER_EXTENT, -OUTER_EXTENT, -INNER_EXTENT);
  addOuterQuad(-OUTER_EXTENT, OUTER_EXTENT, INNER_EXTENT, OUTER_EXTENT);
  addOuterQuad(-OUTER_EXTENT, -INNER_EXTENT, -INNER_EXTENT, INNER_EXTENT);
  addOuterQuad(INNER_EXTENT, OUTER_EXTENT, -INNER_EXTENT, INNER_EXTENT);
  group.add(outerFieldGroup);

  const terrainMeshHolder = new THREE.Group();
  group.add(terrainMeshHolder);
  let terrainGeoDisposable: THREE.BufferGeometry | null = null;
  let lastTerrainBuildKey = '';

  // Stylized Perimeter Foothills, Alpine Peaks & Conifers
  const horizonLandscape = trackBase(buildHorizonLandscape(isSoftwareGl));
  group.add(horizonLandscape.group);

  // Biome Water/Island + Placeable Low-Poly Scenery Rig
  const sceneryRig = trackBase(buildTrackSceneryRenderer(isSoftwareGl));
  group.add(sceneryRig.group);

  // Conditional Dunsfold Aerodrome rig (only instantiated when Top Gear Test Track is active)
  const topGearHolder = new THREE.Group();
  group.add(topGearHolder);
  let activeTopGearRig: TopGearAerodromeRig | null = null;
  let lastTopGearTrackId = '';

  // Material pool keyed by `${surfaceType}_${level}`
  const deckMaterials = new Map<string, THREE.MeshPhysicalMaterial>();
  for (const type of SURFACE_ORDER) {
    const texSet = proTextureSets[type];
    for (const lvl of [1, 2, 3] as SurfaceLevel[]) {
      const spec = getSurfaceSpec(type, lvl);
      const mat = trackBase(
        new THREE.MeshPhysicalMaterial({
          color: spec.visual.baseColor,
          map: texSet.map,
          bumpMap: texSet.bumpMap,
          bumpScale: type === 'dry_asphalt' && lvl === 3 ? 0.1 : 0.055,
          roughness: spec.visual.roughness,
          metalness: spec.visual.metalness,
          clearcoat: spec.visual.clearcoat,
          clearcoatRoughness: 0.14,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          side: THREE.DoubleSide,
        })
      );
      deckMaterials.set(`${type}_${lvl}`, mat);
    }
  }

  const startTex = getCachedStartCheckeredTexture();
  const startDecalMat = trackBase(
    new THREE.MeshBasicMaterial({
      map: startTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const proCurbTex = getCachedRacingCurbTexture(maxAnisotropy, 1, 1);
  const hotWheelsCurbTex = getCachedHotWheelsCurbTexture(maxAnisotropy, 1, 1);
  const minCurbTex = getCachedCurbStripeTexture(1, 1);
  const curbMat = trackBase(
    new THREE.MeshStandardMaterial({
      map: proCurbTex,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    })
  );
  const guardrailMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.36,
      metalness: 0.72,
      side: THREE.DoubleSide,
    })
  );
  const guardrailPostMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.52,
      metalness: 0.55,
    })
  );
  const circuitWallMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.barrierWhiteNum,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const shoulderMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.shoulderSlateNum,
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const concreteMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x767d85,
      roughness: 0.90,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const concretePlinthMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x5c636b,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const edgeLineMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.roadLineHex,
      roughness: 0.82,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    })
  );
  const brakeBoardBackMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.35,
    })
  );
  const brakeBoardPostMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.4,
      metalness: 0.72,
    })
  );
  const brakeBoardFrontMats = new Map<number, THREE.MeshStandardMaterial>();
  for (const distM of [200, 150, 100, 50] as const) {
    const tex = trackBase(createBrakeMarkerTexture(distM, maxAnisotropy));
    const mat = trackBase(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.52,
        metalness: 0.04,
      })
    );
    brakeBoardFrontMats.set(distM, mat);
  }
  const brakeBoardGeo = trackBase(new THREE.BoxGeometry(1.45, 0.92, 0.07));
  const postUnitGeo = trackBase(new THREE.BoxGeometry(0.11, 1.0, 0.12));

  interface BlockPostTransform {
    x: number;
    y: number;
    z: number;
    yaw: number;
    height: number;
  }

  interface BlockRenderEntry {
    structuralKey: string;
    materialKey: string;
    group: THREE.Group;
    deckMesh: THREE.Mesh;
    disposables: Array<{ dispose: () => void }>;
    posts: BlockPostTransform[];
  }

  const blocksContainer = new THREE.Group();
  group.add(blocksContainer);
  const brakeMarkersGroup = new THREE.Group();
  group.add(brakeMarkersGroup);
  let lastBrakeMarkersKey = '';
  let brakeMarkersDisposables: Array<{ dispose: () => void }> = [];
  const blockEntries = new Map<string, BlockRenderEntry>();
  let guardrailPostsInst: THREE.InstancedMesh | null = null;
  let lastPostsKey = '';
  let pickableMeshes: THREE.Object3D[] = [];
  let pendingTerrainTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingTerrainTrack: CustomTrack | null = null;
  let lastTerrainTrackId = '';
  let lastTerrainBiome = '';
  let lastTerrainProfile = '';
  let lastTerrainReliefCount = -1;
  let lastTerrainExtent = 0;

  function disposeEntry(entry: BlockRenderEntry) {
    blocksContainer.remove(entry.group);
    for (const d of entry.disposables) {
      d.dispose();
    }
  }

  function clearBlocks() {
    for (const entry of blockEntries.values()) {
      disposeEntry(entry);
    }
    blockEntries.clear();
    if (guardrailPostsInst) {
      blocksContainer.remove(guardrailPostsInst);
      guardrailPostsInst.dispose();
      guardrailPostsInst = null;
    }
    lastPostsKey = '';
    pickableMeshes = [];
  }

  function addBridgeAndBankingSupports(
    blockGroup: THREE.Group,
    block: TrackBlock,
    segs: number,
    track: CustomTrack,
    entryDisposables: Array<{ dispose: () => void }>
  ) {
    const trackTmp = <T extends { dispose: () => void }>(item: T): T => {
      entryDisposables.push(item);
      return item;
    };

    const getGroundLocalY = (lx: number, lz: number): number => {
      const w = localPointToWorld(block, lx, 0, lz);
      return getNaturalTrackTerrainHeightAt(track, w.wx, w.wz) - block.entryY;
    };

    let maxClearanceY = -Infinity;
    for (let i = 0; i <= segs; i++) {
      const c = evalLocalCenterline(block, i / segs);
      const edgeLift = Math.abs(Math.sin(c.bankRad)) * c.halfW;
      const w = localPointToWorld(block, c.x, c.y, c.z);
      const groundWorldY = getNaturalTrackTerrainHeightAt(track, w.wx, w.wz);
      maxClearanceY = Math.max(maxClearanceY, w.wy + edgeLift - groundWorldY);
    }

    if (maxClearanceY <= 0.45) return;

    const entry = BLOCK_CATALOG[block.type];
    const isUndulating = hasNonFlatTrackTerrain(track);
    const entryGroundWorldY = getNaturalTrackTerrainHeightAt(track, block.entryX, block.entryZ);
    const entryClearance = Math.abs(block.entryY - entryGroundWorldY);
    const isGroundBanking = block.type === 'curve_banked' && entryClearance <= 0.6;
    const isGroundUpRamp = entryClearance <= 0.6 && entry.elevationGainM > 0;

    if (isGroundBanking) {
      // Solid concrete outer retaining wedge & underside for 12-deg banked curves on ground
      const outerSide: -1 | 1 = block.mirror ? 1 : -1;
      const skirtGeo = trackTmp(
        buildEdgeSkirtGeometry(block, outerSide, segs, getGroundLocalY)
      );
      blockGroup.add(new THREE.Mesh(skirtGeo, concreteMat));
      const soffitGeo = trackTmp(
        buildParametricDeckGeometry(block, segs, 2, -0.22)
      );
      blockGroup.add(new THREE.Mesh(soffitGeo, concreteMat));
      return;
    }

    if (isGroundUpRamp) {
      // Ground-starting upward ramp: concrete retaining walls anchored at ground underneath
      const wallL = trackTmp(buildEdgeSkirtGeometry(block, -1, segs, getGroundLocalY));
      const wallR = trackTmp(buildEdgeSkirtGeometry(block, 1, segs, getGroundLocalY));
      blockGroup.add(new THREE.Mesh(wallL, concreteMat), new THREE.Mesh(wallR, concreteMat));
      return;
    }

    // Gentle undulating roadbed slightly above carved ground (0.45m..1.35m): solid concrete/embankment skirt, no awkward thin floating bridge slab
    if (isUndulating && entry.elevationGainM === 0 && maxClearanceY <= 1.35) {
      const skirtL = trackTmp(
        buildEdgeSkirtGeometry(block, -1, segs, (lx, lz) => getGroundLocalY(lx, lz) - 0.55)
      );
      const skirtR = trackTmp(
        buildEdgeSkirtGeometry(block, 1, segs, (lx, lz) => getGroundLocalY(lx, lz) - 0.55)
      );
      blockGroup.add(new THREE.Mesh(skirtL, concreteMat), new THREE.Mesh(skirtR, concreteMat));
      return;
    }

    // Elevated viaduct deck: swept concrete soffit + girder edge beams + cylindrical piers anchored into soffit and valley floor
    const soffitGeo = trackTmp(
      buildParametricDeckGeometry(block, segs, 2, -0.24)
    );
    blockGroup.add(new THREE.Mesh(soffitGeo, concreteMat));
    const girderL = trackTmp(
      buildEdgeSkirtGeometry(block, -1, segs, getGroundLocalY, 0.28)
    );
    const girderR = trackTmp(
      buildEdgeSkirtGeometry(block, 1, segs, getGroundLocalY, 0.28)
    );
    blockGroup.add(new THREE.Mesh(girderL, concreteMat), new THREE.Mesh(girderR, concreteMat));

    const placeViaductPierAt = (
      px: number,
      pz: number,
      deckLocalY: number,
      capYawRad: number,
      capWidthM: number
    ) => {
      const worldDeckY = block.entryY + deckLocalY;
      const wPt = localPointToWorld(block, px, 0, pz);
      const pierGroundWorldY = getNaturalTrackTerrainHeightAt(track, wPt.wx, wPt.wz);
      const pierClearance = worldDeckY - pierGroundWorldY;
      if (pierClearance <= 0.75) return;

      const pierGroundLocalY = pierGroundWorldY - block.entryY;
      // Tuck pillar top cleanly inside concrete soffit (-0.18m) and base firmly below sloped ground (-0.45m) so there is never a gap
      const pierTopLocalY = deckLocalY - 0.18;
      const pierBottomLocalY = pierGroundLocalY - 0.45;
      const totalH = Math.max(0.5, pierTopLocalY - pierBottomLocalY);
      const pillar = new THREE.Mesh(
        trackTmp(new THREE.CylinderGeometry(0.56, 0.74, totalH, 10)),
        concreteMat
      );
      pillar.position.set(px, pierBottomLocalY + totalH * 0.5, pz);
      pillar.castShadow = !isSoftwareGl;
      blockGroup.add(pillar);

      // Ground footing plinth embedded cleanly onto valley terrain underneath
      const plinth = new THREE.Mesh(
        trackTmp(new THREE.BoxGeometry(2.2, 0.65, 2.2)),
        concretePlinthMat
      );
      plinth.position.set(px, pierGroundLocalY - 0.05, pz);
      plinth.rotation.y = capYawRad;
      blockGroup.add(plinth);

      // Pier capital / crosshead beam seated flush against underside of soffit
      const cap = new THREE.Mesh(
        trackTmp(new THREE.BoxGeometry(capWidthM, 0.42, 1.35)),
        concretePlinthMat
      );
      cap.position.set(px, deckLocalY - 0.43, pz);
      cap.rotation.y = capYawRad;
      blockGroup.add(cap);
    };

    const totalLenM = getBlockTotalLengthM(block);
    const pierCount = Math.max(1, Math.round(totalLenM / 18));
    for (let k = 0; k < pierCount; k++) {
      const u = (k + 0.5) / pierCount;
      const c = evalLocalCenterline(block, u);
      const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
      const roadW = c.halfW * 2;
      const capYaw = Math.atan2(-c.tx, -c.tz);

      if (roadW >= 13) {
        const halfSpan = Math.min(c.halfW - 1.5, 4.2);
        const capW = Math.min(4.6, roadW * 0.36);
        for (const side of [-1, 1]) {
          const w = side * halfSpan;
          placeViaductPierAt(
            c.x + c.rx * w,
            c.z + c.rz * w,
            c.y + w * tanBank,
            capYaw,
            capW
          );
        }
      } else {
        const capW = Math.min(roadW - 0.4, Math.max(4.0, roadW * 0.72));
        placeViaductPierAt(c.x, c.z, c.y, capYaw, capW);
      }
    }
  }

  function performTerrainMeshBuild(track: CustomTrack, key: string): void {
    lastTerrainBuildKey = key;

    while (terrainMeshHolder.children.length > 0) {
      terrainMeshHolder.remove(terrainMeshHolder.children[0]);
    }
    if (terrainGeoDisposable) {
      terrainGeoDisposable.dispose();
      terrainGeoDisposable = null;
    }

    const biome = track.biome ?? 'green_plains';
    const profile = sanitizeTerrainProfile(track.terrainProfile);
    const reliefs = (track.scenery ?? []).filter(
      (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
    );
    const isIsland = biome === 'coastal_island';
    const trackExtent = getTrackExtentM(track);
    const halfSpan = isIsland
      ? COASTAL_ISLAND_SHORE_M
      : Math.max(500, Math.min(2400, trackExtent + 40));
    const isFlatEmpty = profile === 'flat' && reliefs.length === 0;
    const segs = isFlatEmpty ? 20 : isSoftwareGl ? 128 : 180;

    const geo = new THREE.PlaneGeometry(halfSpan * 2, halfSpan * 2, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const vertCount = pos.count;
    const colors = new Float32Array(vertCount * 3);
    const cGrass = new THREE.Color(PASTELLO_PALETTE.grassSageHex);

    if (isFlatEmpty) {
      const flatY = isIsland ? -0.04 : -0.05;
      for (let i = 0; i < vertCount; i++) {
        const wx = pos.getX(i);
        const wz = pos.getZ(i);
        uv.setXY(i, (wx + halfSpan) / 20, (wz + halfSpan) / 20);
        pos.setY(i, flatY);
        colors[i * 3] = cGrass.r;
        colors[i * 3 + 1] = cGrass.g;
        colors[i * 3 + 2] = cGrass.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      terrainGeoDisposable = geo;
      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.receiveShadow = !isSoftwareGl;
      terrainMeshHolder.add(mesh);
      return;
    }

    // Single pass: compute exact height ONCE per vertex (5x faster than finite-diff normals per vertex!)
    const rawHeights = new Float32Array(vertCount);
    const isMountainFlags = new Uint8Array(vertCount);
    const mountainRelFracs = new Float32Array(vertCount);
    const edgeStart = Math.max(400, halfSpan - 28);

    for (let i = 0; i < vertCount; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      uv.setXY(i, (wx + halfSpan) / 20, (wz + halfSpan) / 20);

      const sample = computeRoadCarvedTerrainHeightAt(track, wx, wz);
      let y = sample.height - 0.03;

      if (!isIsland) {
        const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
        if (edgeDist > edgeStart) {
          const t = Math.max(0, Math.min(1, (edgeDist - edgeStart) / 28));
          const sm = t * t * (3 - 2 * t);
          y = y * (1 - sm) + -0.08 * sm;
        }
      } else {
        const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
        if (edgeDist > COASTAL_ISLAND_SHORE_M - 16) {
          const t = Math.max(0, Math.min(1, (edgeDist - (COASTAL_ISLAND_SHORE_M - 16)) / 16));
          const sm = t * t * (3 - 2 * t);
          y = y * (1 - sm) + -0.06 * sm;
        }
      }

      pos.setY(i, y);
      rawHeights[i] = sample.height;
      isMountainFlags[i] = sample.isMountainRock ? 1 : 0;
      mountainRelFracs[i] = sample.mountainRelFrac;
    }

    // Compute smooth mesh normals once, then derive slope vertex colors from normal.y
    geo.computeVertexNormals();
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;

    const cRock = new THREE.Color(PASTELLO_PALETTE.rockWarmHex);
    const cAlpineRock = new THREE.Color(PASTELLO_PALETTE.mountainMistHex);
    const cSnow = new THREE.Color(PASTELLO_PALETTE.snowSoftHex);
    const cTmp = new THREE.Color();

    for (let i = 0; i < vertCount; i++) {
      const h = rawHeights[i];
      const normalY = normAttr.getY(i);
      const isMtn = isMountainFlags[i] === 1;
      const mtnRel = mountainRelFracs[i];

      cTmp.copy(cGrass);
      if (isMtn || normalY < 0.88) {
        const slopeMix = Math.max(
          isMtn ? Math.min(0.96, Math.max(0.22, (mtnRel - 0.06) * 1.55)) : 0,
          Math.min(1, (0.91 - normalY) / 0.24)
        );
        cTmp.lerp(h > 6 ? cAlpineRock : cRock, slopeMix);
      }
      if (isMtn && mtnRel > 0.66) {
        const snowMix = Math.min(0.98, (mtnRel - 0.66) / 0.18);
        cTmp.lerp(cSnow, snowMix);
      } else if (!isMtn && profile === 'mountainous' && h > 16.5 && normalY < 0.94) {
        const snowMix = Math.min(0.92, (h - 16.5) / 5.5);
        cTmp.lerp(cSnow, snowMix);
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeoDisposable = geo;

    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = !isSoftwareGl;
    terrainMeshHolder.add(mesh);
  }

  function rebuildTerrainMesh(track: CustomTrack): void {
    const biome = track.biome ?? 'green_plains';
    const profile = sanitizeTerrainProfile(track.terrainProfile);
    const seed = sanitizeTerrainSeed(track.terrainSeed);
    const trackExtent = getTrackExtentM(track);
    const reliefs = (track.scenery ?? []).filter(
      (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
    );
    const isFlatEmpty = profile === 'flat' && reliefs.length === 0;

    // On flat tracks without placed hills/mountains, terrain mesh is invariant to block edits unless extent grows
    const key = isFlatEmpty
      ? `flat_empty|${biome}|${trackExtent}`
      : [
          biome,
          profile,
          seed,
          trackExtent,
          ...reliefs.map(
            (r) =>
              `${r.id}:${r.type}:${r.x.toFixed(1)},${r.z.toFixed(1)},${r.yawRad.toFixed(2)},${r.scale.toFixed(2)}`
          ),
          ...track.blocks.map((b) => {
            const cSig = b.connector
              ? `${b.connector.endLocalX.toFixed(1)},${b.connector.endLocalY.toFixed(1)},${b.connector.endLocalZ.toFixed(1)},${b.connector.endYawDeltaRad.toFixed(2)}`
              : '';
            return `${b.id}:${b.type}:${b.entryX.toFixed(1)},${b.entryY.toFixed(1)},${b.entryZ.toFixed(1)},${b.entryYawRad.toFixed(2)},${b.mirror ? 1 : 0},${b.roadWidthM},${b.entryWidthM ?? b.roadWidthM},${cSig}`;
          }),
        ].join('|');

    const immediate =
      isFlatEmpty ||
      terrainMeshHolder.children.length === 0 ||
      lastTerrainTrackId !== track.id ||
      lastTerrainBiome !== biome ||
      lastTerrainProfile !== profile ||
      lastTerrainReliefCount !== reliefs.length ||
      lastTerrainExtent !== trackExtent;

    lastTerrainTrackId = track.id;
    lastTerrainBiome = biome;
    lastTerrainProfile = profile;
    lastTerrainReliefCount = reliefs.length;
    lastTerrainExtent = trackExtent;

    if (key === lastTerrainBuildKey && terrainMeshHolder.children.length > 0 && pendingTerrainTimer === null) {
      return;
    }

    if (pendingTerrainTimer !== null) {
      clearTimeout(pendingTerrainTimer);
      pendingTerrainTimer = null;
    }

    if (immediate) {
      pendingTerrainTrack = null;
      performTerrainMeshBuild(track, key);
      return;
    }

    pendingTerrainTrack = track;
    pendingTerrainTimer = setTimeout(() => {
      pendingTerrainTimer = null;
      const tr = pendingTerrainTrack;
      pendingTerrainTrack = null;
      if (tr) {
        performTerrainMeshBuild(tr, key);
      }
    }, 100);
  }

  function buildBlockStructuralKey(
    track: CustomTrack,
    block: TrackBlock,
    bSpec: ReturnType<typeof getBlockBarrierSpec>,
    terrainSigForSupports: string,
    curbCoverage: BlockCurbCoverage
  ): string {
    const cSig = block.connector
      ? `${block.connector.endLocalX.toFixed(2)},${block.connector.endLocalY.toFixed(2)},${block.connector.endLocalZ.toFixed(2)},${block.connector.endYawDeltaRad.toFixed(3)},${block.connector.handleInM.toFixed(1)},${block.connector.handleOutM.toFixed(1)},${(block.connector.entrySlopeRatio ?? 0).toFixed(3)},${(block.connector.exitSlopeRatio ?? 0).toFixed(3)}`
      : '';
    const entry = BLOCK_CATALOG[block.type];
    const needsTerrainSupportsSig =
      bSpec.isElevated || entry.elevationGainM !== 0 || block.type === 'curve_banked' || Boolean(block.connector);
    const covL = curbCoverage.left
      ? `${curbCoverage.left.uStart.toFixed(2)}-${curbCoverage.left.uEnd.toFixed(2)}`
      : 'n';
    const covR = curbCoverage.right
      ? `${curbCoverage.right.uStart.toFixed(2)}-${curbCoverage.right.uEnd.toFixed(2)}`
      : 'n';
    return [
      block.type,
      block.isStart ? '1' : '0',
      block.entryX.toFixed(2),
      block.entryY.toFixed(2),
      block.entryZ.toFixed(2),
      block.entryYawRad.toFixed(3),
      block.mirror ? '1' : '0',
      block.roadWidthM,
      block.entryWidthM ?? block.roadWidthM,
      (block.entrySlopeRatio ?? 0).toFixed(3),
      (block.exitSlopeRatio ?? 0).toFixed(3),
      cSig,
      bSpec.mode,
      bSpec.hasCurbs ? '1' : '0',
      bSpec.leftBarrier ? '1' : '0',
      bSpec.rightBarrier ? '1' : '0',
      bSpec.isElevated ? '1' : '0',
      bSpec.barrierStyle,
      covL,
      covR,
      needsTerrainSupportsSig ? terrainSigForSupports : 'flat',
    ].join('|');
  }

  function buildSingleBlockEntry(
    track: CustomTrack,
    block: TrackBlock,
    bSpec: ReturnType<typeof getBlockBarrierSpec>,
    structuralKey: string,
    materialKey: string,
    curbCoverage: BlockCurbCoverage
  ): BlockRenderEntry {
    const entryDisposables: Array<{ dispose: () => void }> = [];
    const trackTmp = <T extends { dispose: () => void }>(item: T): T => {
      entryDisposables.push(item);
      return item;
    };

    const bg = new THREE.Group();
    bg.position.set(block.entryX, block.entryY, block.entryZ);
    bg.rotation.y = block.entryYawRad;

    const segs = getSegmentCountForBlock(block);
    const deckGeo = trackTmp(buildParametricDeckGeometry(block, segs, 4, DECK_Y_OFFSET));

    const deckMat = deckMaterials.get(materialKey) ?? deckMaterials.get('dry_asphalt_2')!;
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.receiveShadow = !isSoftwareGl;
    deckMesh.userData.trackBlockId = block.id;
    bg.add(deckMesh);

    if (block.type === 'start' || block.isStart) {
      const decalGeo = trackTmp(buildStartDecalGeometry(block));
      const decalMesh = new THREE.Mesh(decalGeo, startDecalMat);
      bg.add(decalMesh);
    }

    const totalLenM = getBlockTotalLengthM(block);
    const blockPosts: BlockPostTransform[] = [];

    for (const side of [-1, 1] as const) {
      const hasSideBarrier = side === -1 ? bSpec.leftBarrier : bSpec.rightBarrier;
      const curbSpan = side === -1 ? curbCoverage.left : curbCoverage.right;

      if (curbSpan && curbSpan.uEnd - curbSpan.uStart > 0.01) {
        const curbGeo = trackTmp(
          buildCurbStripGeometry(block, side, segs, DECK_Y_OFFSET, curbSpan.uStart, curbSpan.uEnd)
        );
        bg.add(new THREE.Mesh(curbGeo, curbMat));
        // Resume crisp white outer edge line outside any partial exit curb runout
        if (curbSpan.uStart > 0.02) {
          const lineGeo = trackTmp(
            buildEdgeLineStripGeometry(block, side, segs, 0, curbSpan.uStart)
          );
          bg.add(new THREE.Mesh(lineGeo, edgeLineMat));
        }
        if (curbSpan.uEnd < 0.98) {
          const lineGeo = trackTmp(
            buildEdgeLineStripGeometry(block, side, segs, curbSpan.uEnd, 1)
          );
          bg.add(new THREE.Mesh(lineGeo, edgeLineMat));
        }
      } else {
        // White outer roadway edge line delineating the lane boundary
        const lineGeo = trackTmp(buildEdgeLineStripGeometry(block, side, segs, 0, 1));
        bg.add(new THREE.Mesh(lineGeo, edgeLineMat));
      }

      if (hasSideBarrier || bSpec.isElevated) {
        const innerShoulder = curbSpan && curbSpan.uStart === 0 && curbSpan.uEnd === 1 ? 0.36 : -0.04;
        const outerShoulder = hasSideBarrier ? bSpec.barrierOffsetM + 0.16 : 0.18;
        const shoulderGeo = trackTmp(
          buildShoulderStripGeometry(block, side, segs, innerShoulder, outerShoulder)
        );
        bg.add(new THREE.Mesh(shoulderGeo, shoulderMat));
      }

      if (!hasSideBarrier) continue;

      if (bSpec.barrierStyle === 'circuit_wall') {
        const { bodyGeo, topStripeGeo } = buildCircuitBarrierGeometries(
          block,
          side,
          segs,
          bSpec.barrierOffsetM,
          bSpec.barrierHeightM
        );
        trackTmp(bodyGeo);
        trackTmp(topStripeGeo);
        const wallMesh = new THREE.Mesh(bodyGeo, circuitWallMat);
        wallMesh.castShadow = !isSoftwareGl;
        wallMesh.receiveShadow = !isSoftwareGl;
        const stripeMesh = new THREE.Mesh(topStripeGeo, curbMat);
        bg.add(wallMesh, stripeMesh);
      } else {
        const railGeo = trackTmp(
          buildWBeamGuardrailGeometry(
            block,
            side,
            segs,
            bSpec.barrierOffsetM,
            bSpec.barrierHeightM
          )
        );
        const railMesh = new THREE.Mesh(railGeo, guardrailMat);
        railMesh.castShadow = !isSoftwareGl;
        bg.add(railMesh);

        if (bSpec.barrierStyle === 'road_bridge') {
          const kerbGeo = trackTmp(
            buildBridgeParapetBaseGeometry(block, side, segs, bSpec.barrierOffsetM)
          );
          bg.add(new THREE.Mesh(kerbGeo, concreteMat));
        }

        // Collect galvanized steel guardrail I-posts every ~3.5m
        const postCount = Math.max(2, Math.round(totalLenM / 3.5));
        const postH = bSpec.barrierStyle === 'road_bridge' ? 0.94 : 0.84;
        const postBaseOffset = bSpec.barrierStyle === 'road_bridge' ? 0.0 : -0.08;
        for (let pk = 0; pk <= postCount; pk++) {
          const u = pk / postCount;
          const c = evalLocalCenterline(block, u);
          const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
          const w = side * (c.halfW + bSpec.barrierOffsetM + 0.12);
          const lx = c.x + c.rx * w;
          const lz = c.z + c.rz * w;
          const deckLocalY = c.y + w * tanBank + DECK_Y_OFFSET;
          const pt = localPointToWorld(
            block,
            lx,
            deckLocalY + postBaseOffset + postH * 0.5,
            lz
          );
          const localTangentYaw = Math.atan2(-c.tx, -c.tz);
          blockPosts.push({
            x: pt.wx,
            y: pt.wy,
            z: pt.wz,
            yaw: block.entryYawRad + localTangentYaw,
            height: postH,
          });
        }
      }
    }

    addBridgeAndBankingSupports(bg, block, segs, track, entryDisposables);
    blocksContainer.add(bg);

    return {
      structuralKey,
      materialKey,
      group: bg,
      deckMesh,
      disposables: entryDisposables,
      posts: blockPosts,
    };
  }

  function setTrack(track: CustomTrack): void {
    rebuildTerrainMesh(track);

    const profile = sanitizeTerrainProfile(track.terrainProfile);
    const seed = sanitizeTerrainSeed(track.terrainSeed);
    const reliefs = (track.scenery ?? []).filter(
      (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
    );
    const terrainSigForSupports =
      profile === 'flat' && reliefs.length === 0
        ? 'flat'
        : `${profile}|${seed}|${reliefs.map((r) => `${r.id}:${r.x.toFixed(1)},${r.z.toFixed(1)},${r.scale.toFixed(2)}`).join(';')}`;

    const activeIds = new Set<string>();
    for (const b of track.blocks) {
      activeIds.add(b.id);
    }
    for (const [id, entry] of blockEntries.entries()) {
      if (!activeIds.has(id)) {
        disposeEntry(entry);
        blockEntries.delete(id);
      }
    }

    const orderedBlocks = orderTrackBlocks(track.blocks);
    const closedLoop = isTrackClosedLoop(track.blocks);
    const trackBarrierMode: TrackBarrierMode = track.barrierMode ?? 'circuit';
    const curbCoverageById = new Map<string, BlockCurbCoverage>();
    for (let oi = 0; oi < orderedBlocks.length; oi++) {
      const ob = orderedBlocks[oi];
      curbCoverageById.set(
        ob.id,
        getBlockCurbCoverage(orderedBlocks, oi, closedLoop, trackBarrierMode, ob)
      );
    }

    const nextPickable: THREE.Object3D[] = [];
    const postKeyParts: string[] = [];

    for (const block of track.blocks) {
      const bSpec = getBlockBarrierSpec(track, block);
      const curbCoverage = curbCoverageById.get(block.id) ?? { left: null, right: null };
      const structuralKey = buildBlockStructuralKey(
        track,
        block,
        bSpec,
        terrainSigForSupports,
        curbCoverage
      );
      const matKey = `${block.surfaceType}_${block.surfaceLevel}`;

      let entry = blockEntries.get(block.id);
      if (entry && entry.structuralKey === structuralKey) {
        // Structural geometry unchanged: hot-swap deck material in place (e.g. Pennello surface paint)
        if (entry.materialKey !== matKey) {
          entry.deckMesh.material = deckMaterials.get(matKey) ?? deckMaterials.get('dry_asphalt_2')!;
          entry.materialKey = matKey;
        }
      } else {
        if (entry) {
          disposeEntry(entry);
        }
        entry = buildSingleBlockEntry(track, block, bSpec, structuralKey, matKey, curbCoverage);
        blockEntries.set(block.id, entry);
      }

      nextPickable.push(entry.deckMesh);
      if (entry.posts.length > 0) {
        postKeyParts.push(`${block.id}:${structuralKey}`);
      }
    }

    pickableMeshes = nextPickable;

    const nextPostsKey = postKeyParts.join('||');
    if (nextPostsKey !== lastPostsKey) {
      lastPostsKey = nextPostsKey;
      if (guardrailPostsInst) {
        blocksContainer.remove(guardrailPostsInst);
        guardrailPostsInst.dispose();
        guardrailPostsInst = null;
      }

      const postTransforms: BlockPostTransform[] = [];
      for (const entry of blockEntries.values()) {
        for (let i = 0; i < entry.posts.length; i++) {
          postTransforms.push(entry.posts[i]);
        }
      }

      if (postTransforms.length > 0) {
        const instPosts = new THREE.InstancedMesh(
          postUnitGeo,
          guardrailPostMat,
          postTransforms.length
        );
        instPosts.castShadow = !isSoftwareGl;
        const dummy = new THREE.Object3D();
        for (let i = 0; i < postTransforms.length; i++) {
          const pt = postTransforms[i];
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.yaw, 0);
          dummy.scale.set(1, pt.height, 1);
          dummy.updateMatrix();
          instPosts.setMatrixAt(i, dummy.matrix);
        }
        instPosts.instanceMatrix.needsUpdate = true;
        guardrailPostsInst = instPosts;
        blocksContainer.add(instPosts);
      }
    }

    const biome = track.biome ?? 'green_plains';
    const isTopGear = track.id === TOP_GEAR_TRACK_ID;
    const trackExtent = getTrackExtentM(track);
    const outerScale = Math.max(1, (trackExtent + 40) / 500);
    outerFieldGroup.scale.set(outerScale, 1, outerScale);
    outerFieldGroup.visible = biome !== 'coastal_island' && !isTopGear;
    horizonLandscape.setBiome(biome);
    horizonLandscape.setTrackExtent(trackExtent);
    sceneryRig.setTrack(track);

    if (isTopGear) {
      if (!activeTopGearRig || lastTopGearTrackId !== track.id) {
        if (activeTopGearRig) {
          topGearHolder.remove(activeTopGearRig.group);
          activeTopGearRig.dispose();
        }
        activeTopGearRig = buildTopGearAerodromeRig(track, isSoftwareGl);
        topGearHolder.add(activeTopGearRig.group);
        lastTopGearTrackId = track.id;
      }
      topGearHolder.visible = true;
    } else if (activeTopGearRig) {
      topGearHolder.remove(activeTopGearRig.group);
      activeTopGearRig.dispose();
      activeTopGearRig = null;
      lastTopGearTrackId = '';
      topGearHolder.visible = false;
    }

    // F1-style braking distance boards (200, 150, 100, 50m) strictly on straights > 200m
    const brakeMarkers = computeBrakeMarkerPlacements(track);
    const brakeKey = brakeMarkers
      .map((m) => `${m.distanceM}:${m.x.toFixed(1)},${m.y.toFixed(1)},${m.z.toFixed(1)},${m.yawRad.toFixed(2)},${m.groundY.toFixed(1)}`)
      .join('|');
    if (brakeKey !== lastBrakeMarkersKey) {
      lastBrakeMarkersKey = brakeKey;
      while (brakeMarkersGroup.children.length > 0) {
        brakeMarkersGroup.remove(brakeMarkersGroup.children[0]);
      }
      for (const d of brakeMarkersDisposables) {
        d.dispose();
      }
      brakeMarkersDisposables = [];

      for (const m of brakeMarkers) {
        const markerGroup = new THREE.Group();
        markerGroup.position.set(m.x, m.y, m.z);
        markerGroup.rotation.y = m.yawRad;

        const boardBottomY = 1.05;
        const boardCenterY = boardBottomY + 0.46;
        const frontMat = brakeBoardFrontMats.get(m.distanceM) ?? brakeBoardBackMat;
        // BoxGeometry material order: +X, -X, +Y, -Y, +Z (front facing oncoming driver), -Z
        const board = new THREE.Mesh(brakeBoardGeo, [
          brakeBoardBackMat,
          brakeBoardBackMat,
          brakeBoardBackMat,
          brakeBoardBackMat,
          frontMat,
          brakeBoardBackMat,
        ]);
        board.position.set(0, boardCenterY, 0);
        board.castShadow = !isSoftwareGl;
        markerGroup.add(board);

        // Twin galvanized steel posts anchored solidly down into ground/shoulder
        const postBottomLocal = Math.min(-0.35, m.groundY - m.y - 0.35);
        const postTopLocal = boardBottomY + 0.85;
        const postH = Math.max(1.2, postTopLocal - postBottomLocal);
        const postGeo = new THREE.CylinderGeometry(0.045, 0.055, postH, 8);
        brakeMarkersDisposables.push(postGeo);
        for (const px of [-0.52, 0.52]) {
          const post = new THREE.Mesh(postGeo, brakeBoardPostMat);
          post.position.set(px, postBottomLocal + postH * 0.5, -0.04);
          markerGroup.add(post);
        }

        brakeMarkersGroup.add(markerGroup);
      }
    }
  }

  let currentGraphicStyle: GraphicStyle = 'motorsport_pro';
  const _baseColor = new THREE.Color();
  const _iceColor = new THREE.Color('#6f96b8');
  const _snowColor = new THREE.Color('#ebeff3');
  const _wetAsphaltColor = new THREE.Color('#1a2431');

  function applyWeatherToMaterial(
    mat: THREE.MeshPhysicalMaterial,
    type: SurfaceType,
    level: SurfaceLevel,
    env: EnvironmentConfig,
    surfaceWetness: number
  ): void {
    const isPro = currentGraphicStyle === 'motorsport_pro';
    const spec = getSurfaceSpec(type, level);
    const isFreezing = env.temperatureC < 0;
    const isRaining = env.weather === 'light_rain' || env.weather === 'storm';
    const isSnowing = env.weather === 'snow';

    _baseColor.set(spec.visual.baseColor);
    let roughness = spec.visual.roughness;
    let metalness = spec.visual.metalness;
    let clearcoat = spec.visual.clearcoat;

    const isHotWheels = currentGraphicStyle === 'hot_wheels';
    if (isHotWheels) {
      if (type === 'dry_asphalt') {
        _baseColor.setHex(HOT_WHEELS_PALETTE.asphaltDryHex);
        roughness = 0.62;
        metalness = 0.06;
        clearcoat = 0.16;
      } else if (type === 'wet_asphalt') {
        _baseColor.setHex(HOT_WHEELS_PALETTE.asphaltWetHex);
        roughness = 0.14;
        metalness = 0.22;
        clearcoat = 0.88;
      } else if (type === 'grass') {
        _baseColor.setHex(
          level >= 2 ? HOT_WHEELS_PALETTE.grassDeepHex : HOT_WHEELS_PALETTE.grassLushHex
        );
        roughness = 0.92;
        metalness = 0.0;
        clearcoat = 0.0;
      } else if (type === 'dirt_mud') {
        _baseColor.set(spec.visual.baseColor);
        roughness = Math.max(0.84, spec.visual.roughness);
        metalness = 0.0;
        clearcoat = Math.min(0.05, spec.visual.clearcoat);
      } else if (type === 'gravel') {
        _baseColor.set(spec.visual.baseColor);
        roughness = 0.96;
        metalness = 0.0;
        clearcoat = 0.0;
      } else if (type === 'snow_ice') {
        _baseColor.setHex(HOT_WHEELS_PALETTE.snowCrispHex);
        roughness = 0.72;
        metalness = 0.04;
        clearcoat = 0.12;
      }
    } else if (isPro) {
      if (type === 'dry_asphalt') {
        _baseColor.setHex(PASTELLO_PALETTE.asphaltDryHex);
        roughness = 0.90;
        metalness = 0.03;
        clearcoat = 0.0;
      } else if (type === 'wet_asphalt') {
        _baseColor.setHex(PASTELLO_PALETTE.asphaltWetHex);
        roughness = 0.18;
        metalness = 0.16;
        clearcoat = 0.72;
      } else if (type === 'grass') {
        _baseColor.setHex(level >= 2 ? PASTELLO_PALETTE.grassApronHex : PASTELLO_PALETTE.grassSageHex);
        roughness = 0.96;
        metalness = 0.0;
      } else if (type === 'dirt_mud') {
        _baseColor.set(spec.visual.baseColor);
        roughness = Math.max(0.86, spec.visual.roughness);
        metalness = 0.0;
        clearcoat = Math.min(0.04, spec.visual.clearcoat);
      } else if (type === 'gravel') {
        _baseColor.set(spec.visual.baseColor);
        roughness = 0.97;
        metalness = 0.0;
        clearcoat = 0.0;
      } else if (type === 'snow_ice') {
        _baseColor.setHex(PASTELLO_PALETTE.snowSoftHex);
        roughness = 0.80;
        metalness = 0.02;
      }
    }

    const isNaturallyWet =
      type === 'wet_asphalt' ||
      (type === 'grass' && level >= 2) ||
      (type === 'dirt_mud' && level === 3);

    if (
      isFreezing &&
      (isNaturallyWet ||
        ((isRaining || surfaceWetness > 0.22) &&
          (type === 'dry_asphalt' || type === 'grass' || type === 'gravel')))
    ) {
      _baseColor.lerp(_iceColor, type === 'wet_asphalt' ? 0.65 : 0.45);
      roughness = 0.08;
      metalness = 0.2;
      clearcoat = 0.96;
    } else if (isSnowing && surfaceWetness > 0.08 && type !== 'snow_ice') {
      const snowAmt = Math.min(0.82, surfaceWetness * 0.85);
      _baseColor.lerp(_snowColor, snowAmt);
      roughness = 0.86;
      clearcoat = 0.08;
    } else if (surfaceWetness > 0.05) {
      if (type === 'dry_asphalt') {
        _baseColor.lerp(_wetAsphaltColor, surfaceWetness * 0.85);
        roughness = THREE.MathUtils.lerp(roughness, 0.16, surfaceWetness);
        metalness = THREE.MathUtils.lerp(metalness, 0.2, surfaceWetness);
        clearcoat = Math.max(clearcoat, surfaceWetness * 0.88);
      } else if (type === 'dirt_mud') {
        _baseColor.multiplyScalar(1 - surfaceWetness * 0.36);
        roughness = THREE.MathUtils.lerp(roughness, 0.80, surfaceWetness);
        clearcoat = Math.min(0.06, Math.max(clearcoat, surfaceWetness * 0.05));
      } else if (type === 'gravel') {
        _baseColor.multiplyScalar(1 - surfaceWetness * 0.24);
        roughness = THREE.MathUtils.lerp(roughness, 0.88, surfaceWetness);
        clearcoat = 0.0;
      } else if (type === 'grass') {
        _baseColor.multiplyScalar(1 - surfaceWetness * 0.28);
        roughness = THREE.MathUtils.lerp(roughness, 0.62, surfaceWetness);
        clearcoat = Math.max(clearcoat, surfaceWetness * 0.18);
      }
    }

    mat.color.copy(_baseColor);
    mat.roughness = roughness;
    mat.metalness = metalness;
    mat.clearcoat = clearcoat;
  }

  function setGraphicStyle(style: GraphicStyle): void {
    currentGraphicStyle = style;
    const isPro = style === 'motorsport_pro';
    const isHotWheels = style === 'hot_wheels';
    const sets = isPro || isHotWheels ? proTextureSets : minimalTextureSets;

    horizonLandscape.setGraphicStyle(style);
    sceneryRig.setGraphicStyle(style, sets.grass);

    fieldMat.map = sets.grass.map;
    fieldMat.bumpMap = sets.grass.bumpMap;
    fieldMat.bumpScale = isHotWheels ? 0.04 : isPro ? 0.035 : 0.04;
    fieldMat.flatShading = false;
    fieldMat.needsUpdate = true;

    terrainMat.bumpScale = isHotWheels ? 0.04 : isPro ? 0.035 : 0.04;
    terrainMat.flatShading = false;
    terrainMat.needsUpdate = true;

    curbMat.map = isHotWheels ? hotWheelsCurbTex : isPro ? proCurbTex : minCurbTex;
    curbMat.roughness = isHotWheels ? 0.56 : isPro ? 0.78 : 0.65;
    curbMat.flatShading = false;
    curbMat.needsUpdate = true;

    circuitWallMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.barrierWhiteNum
        : isPro
        ? PASTELLO_PALETTE.barrierWhiteNum
        : 0xdbe2ea
    );
    circuitWallMat.flatShading = false;
    circuitWallMat.needsUpdate = true;

    shoulderMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.shoulderDarkNum
        : isPro
        ? PASTELLO_PALETTE.shoulderSlateNum
        : 0x334155
    );
    shoulderMat.flatShading = false;
    shoulderMat.needsUpdate = true;

    edgeLineMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.roadLineHex
        : isPro
        ? PASTELLO_PALETTE.roadLineHex
        : 0xf8fafc
    );

    for (const type of SURFACE_ORDER) {
      const texSet = sets[type];
      for (const lvl of [1, 2, 3] as SurfaceLevel[]) {
        const mat = deckMaterials.get(`${type}_${lvl}`);
        if (mat) {
          mat.map = texSet.map;
          mat.bumpMap = texSet.bumpMap;
          mat.bumpScale =
            type === 'dry_asphalt' && lvl === 3
              ? isHotWheels
                ? 0.045
                : isPro
                ? 0.04
                : 0.08
              : isHotWheels
              ? 0.032
              : isPro
              ? 0.03
              : 0.04;
          mat.needsUpdate = true;
        }
      }
    }
  }

  function updateEnvironmentVisuals(
    env: EnvironmentConfig,
    surfaceWetness: number,
    lampsOnFactor: number = 0
  ): void {
    const isHotWheels = currentGraphicStyle === 'hot_wheels';
    applyWeatherToMaterial(fieldMat, 'grass', 1, env, surfaceWetness);
    if (env.weather === 'snow') {
      terrainMat.color.set('#ffffff').lerp(_snowColor, 0.55);
      terrainMat.roughness = 0.86;
      terrainMat.clearcoat = 0.08;
    } else if (surfaceWetness > 0.05) {
      terrainMat.color.set('#ffffff').multiplyScalar(1 - surfaceWetness * 0.24);
      terrainMat.roughness = THREE.MathUtils.lerp(isHotWheels ? 0.90 : 0.91, 0.48, surfaceWetness);
      terrainMat.clearcoat = surfaceWetness * (isHotWheels ? 0.30 : 0.36);
    } else {
      terrainMat.color.setHex(0xffffff);
      terrainMat.roughness = isHotWheels ? 0.90 : 0.92;
      terrainMat.clearcoat = 0.0;
    }
    for (const type of SURFACE_ORDER) {
      for (const lvl of [1, 2, 3] as SurfaceLevel[]) {
        const mat = deckMaterials.get(`${type}_${lvl}`);
        if (mat) {
          applyWeatherToMaterial(mat, type, lvl, env, surfaceWetness);
        }
      }
    }
    horizonLandscape.updateEnvironmentVisuals(env, surfaceWetness);
    sceneryRig.updateEnvironmentVisuals(env, surfaceWetness, lampsOnFactor);
  }

  updateEnvironmentVisuals(DEFAULT_ENVIRONMENT_CONFIG, 0);

  function dispose(): void {
    if (pendingTerrainTimer !== null) {
      clearTimeout(pendingTerrainTimer);
      pendingTerrainTimer = null;
    }
    pendingTerrainTrack = null;
    clearBlocks();
    while (brakeMarkersGroup.children.length > 0) {
      brakeMarkersGroup.remove(brakeMarkersGroup.children[0]);
    }
    for (const d of brakeMarkersDisposables) {
      d.dispose();
    }
    brakeMarkersDisposables = [];
    if (terrainGeoDisposable) {
      terrainGeoDisposable.dispose();
      terrainGeoDisposable = null;
    }
    if (activeTopGearRig) {
      topGearHolder.remove(activeTopGearRig.group);
      activeTopGearRig.dispose();
      activeTopGearRig = null;
    }
    for (const d of baseDisposables) {
      d.dispose();
    }
  }

  return {
    group,
    setTrack,
    getPickableMeshes: () => [...pickableMeshes, ...sceneryRig.getPickableMeshes()],
    setGraphicStyle,
    updateEnvironmentVisuals,
    updateAnimation: (dt, env, surfaceWetness) =>
      sceneryRig.updateAnimation(dt, env, surfaceWetness),
    dispose,
  };
}
