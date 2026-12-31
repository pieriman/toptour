import * as THREE from 'three';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  type EnvironmentConfig,
} from '../physics/environment';
import {
  getSurfaceSpec,
  type SurfaceType,
  type TerrainSample,
} from '../physics/surfaces';
import type { CustomHorizontalCollider } from '../physics/vehiclePhysics';
import { PASTELLO_PALETTE, type GraphicStyle } from '../scene/graphicStyle';
import type {
  BarrierHullCollisionResult,
  ObstacleCollisionResult,
} from '../tracks/trackModel';
import {
  ensureBuildingClassification,
  isPointInPolygonXZ,
} from './buildingClassification';
import { resolveOpenFreeMapTileTemplate } from './realMapExtractor';
import {
  latLonToLocalXZ,
  lonLatToTileXY,
  pointToSegmentDistSqXZ,
  tilePixelToLatLon,
} from './realMapMath';
import type { CompiledBuildingCollider } from './realTrackPhysics';
import type {
  RealWorldBuildingPolygon,
  RealWorldRoadPoi,
} from './types';
import {
  POI_MAX_ROAD_EDGE_DIST_M,
  POI_SIGN_HEIGHT_M,
  appendDashedCenterLineQuads,
  applyRealRoadWetnessMaterials,
  applyStreetLampLighting,
  buildAltitudeVegetationFromPlacements,
  buildArtOfRallyBuildingMeshes,
  buildPoiSignsFromPlacements,
  buildStreetLampsFromSpots,
  classifyRoadPoiCategory,
  createRealAsphaltMaterial,
  createRealDirtMaterial,
  createRealGravelMaterial,
  createRealSeaMaterial,
  createRealTerrainMaterial,
  createRoadCenterLineMaterial,
  mergeSimpleBufferGeometries,
  selectAltitudeTreeArchetype,
  type AltitudeTreePlacement,
  type PoiSignPlacement,
  type RawPoiCandidate,
  type StreetLampRigRefs,
  type StreetLampSpot,
} from './realWorldVisuals';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const FREE_ROAM_ZOOM = 14;
export const FREE_ROAM_PRELOAD_RADIUS = 1; // 3x3 ring around current tile
export const FREE_ROAM_MAX_KEEP_CHEBYSHEV = 2; // Evict & dispose beyond |dx|>2 or |dy|>2
export const FREE_ROAM_TERRAIN_GRID_SIZE = 97; // 96x96 quads per z=14 tile (~18m spacing)
export const FREE_ROAM_ARCH_CLEARANCE_M = 4.8; // Lift arch/building minHeightM to >=4.8m over roads
export const FREE_ROAM_SOLID_BUILDING_MAX_MIN_HEIGHT_M = 3.6; // Drive freely under raised arches
export const FREE_ROAM_SEA_LEVEL_ASL_M = 0;
export const FREE_ROAM_EDGE_PRELOAD_MARGIN = 0.25; // Trigger ring preload near 25% of tile edge
export const FREE_ROAM_ROAD_CARVE_PAD_M = 6.0; // Lower terrain vertices within halfW + 6m
export const FREE_ROAM_ROAD_CARVE_DEPTH_M = 0.38; // Strictly >= 0.35m below road surface
export const FREE_ROAM_BRIDGE_CLEARANCE_M = 5.0; // Target vertical clearance over crossed lower road
export const FREE_ROAM_BRIDGE_RAMP_LEN_M = 45.0; // Smooth approach ramp length per side

const TERRARIUM_TILE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const TILE_DB_NAME = 'vdl_free_roam_tiles_db_v2';
const TILE_DB_VERSION = 2;
const STORE_VECTOR = 'vector_tiles';
const STORE_TERRAIN = 'terrain_tiles';

const DRIVABLE_ROAD_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'minor',
  'residential',
  'unclassified',
  'living_street',
  'service',
  'track',
]);

const GPS_EXCLUDED_PATH_CLASSES = new Set([
  'rail',
  'transit',
  'ferry',
  'via_ferrata',
  'aerialway',
]);

const GRAVEL_SURFACE_TAGS = new Set([
  'gravel',
  'fine_gravel',
  'compacted',
  'pebblestone',
]);

const UNPAVED_SURFACE_TAGS = new Set([
  'unpaved',
  'dirt',
  'earth',
  'ground',
  'mud',
  'sand',
  'grass',
  'woodchips',
]);

// ---------------------------------------------------------------------------
// Data Structures
// ---------------------------------------------------------------------------

export interface FreeRoamChunkCoord {
  z: number;
  x: number;
  y: number;
}

export interface FreeRoamRoadSegment {
  id: string;
  roadClass: string;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
  widthM: number;
  isBridge: boolean;
  hasBridgeCrossing?: boolean;
  pointsXZ: Array<{ x: number; z: number }>;
  elevationsY: number[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface FreeRoamGpsMinorPath {
  pointsXZ: Array<{ x: number; z: number }>;
  roadClass: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface FreeRoamElevationGrid {
  size: number;
  /** Multi-pass 5x5 Gaussian smoothed terrain ASL (used by road centers, buildings, piers, POIs) */
  rawSmoothedAslM: Float32Array;
  /** Road-corridor carved terrain ASL (used identically by visual terrain mesh, off-road physics & trees) */
  heightsAslM: Float32Array;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface FreeRoamPreset {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
}

export const FREE_ROAM_PRESETS: FreeRoamPreset[] = [
  {
    id: 'fr_siena',
    name: 'Siena',
    subtitle: 'Centro storico · Piazza del Campo & colline',
    lat: 43.3188,
    lon: 11.3308,
  },
  {
    id: 'fr_stelvio',
    name: 'Passo dello Stelvio',
    subtitle: 'Tornanti alpini · 2.757 m s.l.m.',
    lat: 46.5286,
    lon: 10.4530,
  },
  {
    id: 'fr_milano',
    name: 'Milano Viali',
    subtitle: 'Viali cittadini · Porta Nuova & Parco Sempione',
    lat: 45.4722,
    lon: 9.1808,
  },
  {
    id: 'fr_amalfi',
    name: 'Costiera Amalfitana',
    subtitle: 'Litoranea panoramica · Amalfi & Positano',
    lat: 40.6340,
    lon: 14.6027,
  },
];

export interface FreeRoamGpsPolygon {
  pointsXZ: Array<{ x: number; z: number }>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: 'water' | 'park';
}

export interface FreeRoamStreetLabel {
  name: string;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  roadClass: string;
}

export interface FreeRoamRoadPose {
  x: number;
  y: number;
  z: number;
  yawRad: number;
  roadName: string | null;
  widthM: number;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
}

export interface FreeRoamGpsSnapshot {
  carX: number;
  carZ: number;
  yawRad: number;
  currentStreetName: string | null;
  roads: Array<{
    pointsXZ: Array<{ x: number; z: number }>;
    widthM: number;
    surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
    roadClass: string;
  }>;
  minorPaths: Array<{
    pointsXZ: Array<{ x: number; z: number }>;
    roadClass: string;
  }>;
  parks: FreeRoamGpsPolygon[];
  water: FreeRoamGpsPolygon[];
  buildings: Array<Array<{ x: number; z: number }>>;
  streetLabels: FreeRoamStreetLabel[];
}

export interface FreeRoamStatus {
  phase: 'idle' | 'loading' | 'ready' | 'error';
  loadedChunks: number;
  loadingChunks: number;
  errorMessage?: string;
}

export interface FreeRoamChunkData {
  key: string;
  coord: FreeRoamChunkCoord;
  elevation: FreeRoamElevationGrid;
  roads: FreeRoamRoadSegment[];
  minorPaths: FreeRoamGpsMinorPath[];
  buildings: CompiledBuildingCollider[];
  parks: FreeRoamGpsPolygon[];
  waterPolygons: FreeRoamGpsPolygon[];
  streetLabels: FreeRoamStreetLabel[];
  hasWater: boolean;
  hasSea: boolean;
  rawPois: RawPoiCandidate[];
}

export interface FreeRoamEngineStats {
  loadedChunks: number;
  loadingChunks: number;
  cachedVectorTiles: number;
  cachedTerrainTiles: number;
  centerTile: FreeRoamChunkCoord | null;
  totalBuildings: number;
  totalRoadSegments: number;
}

export interface FreeRoamEngineOptions {
  maxAnisotropy?: number;
  isSoftwareGl?: boolean;
  showPoiSigns?: boolean;
  fetchImpl?: typeof fetch;
}

const PARK_LANDUSE_CLASSES = new Set([
  'park',
  'grass',
  'forest',
  'wood',
  'meadow',
  'recreation_ground',
  'village_green',
  'garden',
  'cemetery',
]);

// ---------------------------------------------------------------------------
// Pure Helpers (Exported for unit testing)
// ---------------------------------------------------------------------------

export function tileKey(z: number, x: number, y: number): string {
  return `${z}/${x}/${y}`;
}

/**
 * Pure helper locating the nearest drivable road point & lane-aligned yaw
 * (VehiclePhysicsEngine convention: forward = (-sin(yaw), 0, -cos(yaw))).
 */
export function findNearestDrivableRoadPose(
  chunks: ReadonlyArray<Pick<FreeRoamChunkData, 'roads' | 'streetLabels'>>,
  targetX: number,
  targetZ: number
): FreeRoamRoadPose | null {
  let bestDistSq = Infinity;
  let bestPose: FreeRoamRoadPose | null = null;

  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    for (let ri = 0; ri < chunk.roads.length; ri++) {
      const road = chunk.roads[ri];
      const pts = road.pointsXZ;
      if (pts.length < 2) continue;
      for (let si = 0; si < pts.length - 1; si++) {
        const a = pts[si];
        const b = pts[si + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const lenSq = abx * abx + abz * abz;
        if (lenSq < 1e-4) continue;
        const t = Math.max(
          0,
          Math.min(1, ((targetX - a.x) * abx + (targetZ - a.z) * abz) / lenSq)
        );
        const px = a.x + abx * t;
        const pz = a.z + abz * t;
        const dSq = (targetX - px) * (targetX - px) + (targetZ - pz) * (targetZ - pz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          const len = Math.sqrt(lenSq);
          const tx = abx / len;
          const tz = abz / len;
          const py = road.elevationsY[si] + (road.elevationsY[si + 1] - road.elevationsY[si]) * t;
          // Find closest street name label within 90m if available
          let roadName: string | null = null;
          let bestLabelSq = 90 * 90;
          for (let li = 0; li < chunk.streetLabels.length; li++) {
            const lbl = chunk.streetLabels[li];
            const ldSq = (px - lbl.x) * (px - lbl.x) + (pz - lbl.z) * (pz - lbl.z);
            if (ldSq < bestLabelSq) {
              bestLabelSq = ldSq;
              roadName = lbl.name;
            }
          }
          bestPose = {
            x: px,
            y: py,
            z: pz,
            yawRad: Math.atan2(-tx, -tz),
            roadName,
            widthM: road.widthM,
            surface: road.surface,
          };
        }
      }
    }
  }
  return bestPose;
}

export function listDesiredChunkCoords(
  centerX: number,
  centerY: number,
  radius = FREE_ROAM_PRELOAD_RADIUS,
  z = FREE_ROAM_ZOOM
): FreeRoamChunkCoord[] {
  const maxIndex = (1 << z) - 1;
  const coords: FreeRoamChunkCoord[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = ((centerX + dx) % (1 << z) + (1 << z)) % (1 << z);
      const ty = centerY + dy;
      if (ty < 0 || ty > maxIndex) continue;
      coords.push({ z, x: tx, y: ty });
    }
  }
  // Sort closest first (Chebyshev distance, then Manhattan)
  coords.sort((a, b) => {
    const da = Math.max(Math.abs(a.x - centerX), Math.abs(a.y - centerY));
    const db = Math.max(Math.abs(b.x - centerX), Math.abs(b.y - centerY));
    if (da !== db) return da - db;
    return (
      Math.abs(a.x - centerX) +
      Math.abs(a.y - centerY) -
      (Math.abs(b.x - centerX) + Math.abs(b.y - centerY))
    );
  });
  return coords;
}

export function shouldUnloadChunk(
  centerX: number,
  centerY: number,
  tileX: number,
  tileY: number,
  maxKeepChebyshev = FREE_ROAM_MAX_KEEP_CHEBYSHEV
): boolean {
  const dx = Math.abs(tileX - centerX);
  const dy = Math.abs(tileY - centerY);
  return Math.max(dx, dy) > maxKeepChebyshev;
}

/**
 * Decodes AWS Terrarium PNG RGB pixel into elevation in meters ASL.
 * Formula: R * 256 + G + B / 256 - 32768
 */
export function decodeTerrariumHeightM(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Applies a 3x3 weighted box smoothing pass over an elevation grid to remove spikes
 * while preserving broad terrain relief and continuous tile slopes.
 */
export function smoothElevationGrid3x3(grid: Float32Array, size: number): Float32Array {
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      let weightSum = 0;
      for (let ky = -1; ky <= 1; ky++) {
        const ny = Math.max(0, Math.min(size - 1, y + ky));
        for (let kx = -1; kx <= 1; kx++) {
          const nx = Math.max(0, Math.min(size - 1, x + kx));
          const w = kx === 0 && ky === 0 ? 4 : kx === 0 || ky === 0 ? 2 : 1;
          sum += grid[ny * size + nx] * w;
          weightSum += w;
        }
      }
      out[y * size + x] = sum / weightSum;
    }
  }
  return out;
}

const GAUSS_5X5_1D = [1, 4, 6, 4, 1];

/**
 * Strong multi-pass 5x5 Gaussian smoothing (separable 1D kernel [1,4,6,4,1]/16)
 * eliminating Terrarium quantization ripples on flat urban streets before generating
 * both the visual terrain mesh and the physics elevation sampler.
 */
export function smoothElevationGridGaussian5x5(
  grid: Float32Array,
  size: number,
  passes = 3
): Float32Array {
  if (size <= 2 || grid.length !== size * size) return new Float32Array(grid);
  let src = new Float32Array(grid);
  const tmp = new Float32Array(size * size);
  let dst = new Float32Array(size * size);

  const safePasses = Math.max(1, Math.floor(passes));
  for (let pass = 0; pass < safePasses; pass++) {
    // Horizontal pass
    for (let y = 0; y < size; y++) {
      const rowOff = y * size;
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let wSum = 0;
        for (let k = -2; k <= 2; k++) {
          const nx = Math.max(0, Math.min(size - 1, x + k));
          const w = GAUSS_5X5_1D[k + 2];
          sum += src[rowOff + nx] * w;
          wSum += w;
        }
        tmp[rowOff + x] = sum / wSum;
      }
    }
    // Vertical pass
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let wSum = 0;
        for (let k = -2; k <= 2; k++) {
          const ny = Math.max(0, Math.min(size - 1, y + k));
          const w = GAUSS_5X5_1D[k + 2];
          sum += tmp[ny * size + x] * w;
          wSum += w;
        }
        dst[y * size + x] = sum / wSum;
      }
    }
    const prev = src;
    src = dst;
    dst = prev;
  }
  return src;
}

/**
 * Pure helper converting a click inside the Heading-Up GPS canvas back to world (x, z).
 * Exact mathematical inverse of GpsNavigator2D's toScreen rotation (-yawRad).
 */
export function gpsScreenClickToWorldXZ(
  clickX: number,
  clickY: number,
  cx: number,
  cy: number,
  pxPerM: number,
  carX: number,
  carZ: number,
  yawRad: number
): { x: number; z: number } {
  const safeScale = Math.max(1e-6, pxPerM);
  const rx = (clickX - cx) / safeScale;
  const rz = (clickY - cy) / safeScale;
  const cosInv = Math.cos(yawRad);
  const sinInv = Math.sin(yawRad);
  return {
    x: carX + (rx * cosInv - rz * sinInv),
    z: carZ + (rx * sinInv + rz * cosInv),
  };
}

/**
 * Continuously samples a square elevation grid using bilinear interpolation.
 * u, v in [0, 1] correspond to left->right (west->east) and top->bottom (north->south).
 */
export function sampleBilinearElevationGrid(
  grid: Float32Array,
  size: number,
  u: number,
  v: number
): number {
  if (size <= 1 || grid.length === 0) return 0;
  const cu = Math.max(0, Math.min(1, u));
  const cv = Math.max(0, Math.min(1, v));
  const gx = cu * (size - 1);
  const gy = cv * (size - 1);
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;

  const h00 = grid[y0 * size + x0];
  const h10 = grid[y0 * size + x1];
  const h01 = grid[y1 * size + x0];
  const h11 = grid[y1 * size + x1];

  const top = h00 + (h10 - h00) * fx;
  const bot = h01 + (h11 - h01) * fx;
  return top + (bot - top) * fy;
}

/**
 * Strict Free Roam road filter:
 * Excludes footway, steps, path, pedestrian, cycleway, bridleway, corridor,
 * via_ferrata, ferry, rail, transit, raceway, underground tunnels, parking aisles & driveways.
 */
export function isDrivableFreeRoamRoad(props: Record<string, unknown>): boolean {
  const cls = typeof props.class === 'string' ? props.class.toLowerCase() : '';
  if (!DRIVABLE_ROAD_CLASSES.has(cls)) return false;

  const brunnel = typeof props.brunnel === 'string' ? props.brunnel.toLowerCase() : '';
  if (brunnel === 'tunnel') return false;

  const service = typeof props.service === 'string' ? props.service.toLowerCase() : '';
  if (service === 'parking_aisle' || service === 'driveway') return false;

  return true;
}

export function estimateFreeRoamRoadWidthM(roadClass: string): number {
  switch (roadClass.toLowerCase()) {
    case 'motorway':
    case 'trunk':
      return 12.5;
    case 'primary':
      return 9.5;
    case 'secondary':
      return 8.2;
    case 'tertiary':
      return 7.2;
    case 'minor':
    case 'residential':
    case 'unclassified':
      return 6.0;
    case 'living_street':
      return 5.0;
    case 'service':
      return 4.6;
    case 'track':
      return 4.2;
    default:
      return 6.0;
  }
}

export function classifyFreeRoamRoadSurface(
  props: Record<string, unknown>
): 'dry_asphalt' | 'dirt_mud' | 'gravel' {
  const surface = typeof props.surface === 'string' ? props.surface.toLowerCase() : '';
  if (GRAVEL_SURFACE_TAGS.has(surface)) return 'gravel';
  if (UNPAVED_SURFACE_TAGS.has(surface)) return 'dirt_mud';
  const cls = typeof props.class === 'string' ? props.class.toLowerCase() : '';
  if (cls === 'track') return 'dirt_mud';
  return 'dry_asphalt';
}

/**
 * Returns true if a transportation feature represents an elevated bridge/overpass
 * (either explicit brunnel === 'bridge' or OSM layer > 0).
 */
export function isBridgeRoadFeature(props: Record<string, unknown>): boolean {
  const brunnel = typeof props.brunnel === 'string' ? props.brunnel.toLowerCase() : '';
  if (brunnel === 'bridge') return true;
  const layer = Number(props.layer ?? 0);
  return Number.isFinite(layer) && layer > 0;
}

/**
 * Interpolates bridge deck heights strictly linearly by arc-length from startY to endY.
 */
export function computeBridgeLinearElevations(
  pointsXZ: Array<{ x: number; z: number }>,
  startY: number,
  endY: number
): number[] {
  const n = pointsXZ.length;
  if (n === 0) return [];
  if (n === 1) return [startY];

  const cumLen = new Float64Array(n);
  let total = 0;
  for (let i = 1; i < n; i++) {
    total += Math.hypot(
      pointsXZ[i].x - pointsXZ[i - 1].x,
      pointsXZ[i].z - pointsXZ[i - 1].z
    );
    cumLen[i] = total;
  }

  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = total > 1e-4 ? cumLen[i] / total : i / Math.max(1, n - 1);
    out[i] = startY + (endY - startY) * t;
  }
  return out;
}

function segmentIntersectionXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): { t: number; u: number; x: number; z: number } | null {
  const rx = bx - ax;
  const rz = bz - az;
  const sx = dx - cx;
  const sz = dz - cz;
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sz - qpz * sx) / denom;
  const u = (qpx * rz - qpz * rx) / denom;
  if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
    return { t, u, x: ax + rx * t, z: az + rz * t };
  }
  return null;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Detects bridges/overpasses crossing lower non-bridge roads and raises the bridge deck
 * smoothly up to >= lowerRoadY + clearanceM (default +5.0m) with smoothstep approach ramps
 * (~45m each side) so overpasses clear lower streets cleanly instead of flat intersections.
 */
export function applyBridgeOverpassRamps(
  roads: FreeRoamRoadSegment[],
  clearanceM = FREE_ROAM_BRIDGE_CLEARANCE_M,
  rampLenM = FREE_ROAM_BRIDGE_RAMP_LEN_M
): void {
  const lowerRoads: FreeRoamRoadSegment[] = [];
  for (let i = 0; i < roads.length; i++) {
    if (!roads[i].isBridge && roads[i].pointsXZ.length >= 2) {
      lowerRoads.push(roads[i]);
    }
  }
  if (lowerRoads.length === 0) return;

  for (let bi = 0; bi < roads.length; bi++) {
    const br = roads[bi];
    if (!br.isBridge || br.pointsXZ.length < 2) continue;

    // Precompute arc-length along bridge
    const n = br.pointsXZ.length;
    const cumLen = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      cumLen[i] =
        cumLen[i - 1] +
        Math.hypot(br.pointsXZ[i].x - br.pointsXZ[i - 1].x, br.pointsXZ[i].z - br.pointsXZ[i - 1].z);
    }
    const totalLen = cumLen[n - 1];
    if (totalLen < 4) continue;

    const crossings: Array<{ sM: number; targetY: number; halfSpanM: number }> = [];
    for (let li = 0; li < lowerRoads.length; li++) {
      const lr = lowerRoads[li];
      const pad = lr.widthM * 0.5 + br.widthM * 0.5 + 2.0;
      if (
        br.maxX + pad < lr.minX ||
        br.minX - pad > lr.maxX ||
        br.maxZ + pad < lr.minZ ||
        br.minZ - pad > lr.maxZ
      ) {
        continue;
      }
      for (let bs = 0; bs < n - 1; bs++) {
        const a = br.pointsXZ[bs];
        const b = br.pointsXZ[bs + 1];
        const segLen = cumLen[bs + 1] - cumLen[bs];
        for (let ls = 0; ls < lr.pointsXZ.length - 1; ls++) {
          const c = lr.pointsXZ[ls];
          const d = lr.pointsXZ[ls + 1];
          const hit = segmentIntersectionXZ(a.x, a.z, b.x, b.z, c.x, c.z, d.x, d.z);
          if (!hit) continue;
          const lowerY = lr.elevationsY[ls] + (lr.elevationsY[ls + 1] - lr.elevationsY[ls]) * hit.u;
          const sCross = cumLen[bs] + segLen * hit.t;
          crossings.push({
            sM: sCross,
            targetY: lowerY + clearanceM,
            halfSpanM: Math.max(8, lr.widthM * 0.5 + 5.0),
          });
        }
      }
    }

    if (crossings.length === 0) continue;
    br.hasBridgeCrossing = true;

    // Resample bridge smoothly if it has too few vertices for a curved ramp profile
    if (totalLen >= 16 && n < Math.min(24, Math.ceil(totalLen / 8) + 1)) {
      const targetSteps = Math.min(32, Math.max(8, Math.ceil(totalLen / 8)));
      const newPts: Array<{ x: number; z: number }> = [];
      const newElevs: number[] = [];
      let segIdx = 0;
      for (let k = 0; k <= targetSteps; k++) {
        const sTarget = (k / targetSteps) * totalLen;
        while (segIdx < n - 2 && cumLen[segIdx + 1] < sTarget) segIdx++;
        const s0 = cumLen[segIdx];
        const s1 = cumLen[segIdx + 1];
        const f = s1 - s0 > 1e-4 ? (sTarget - s0) / (s1 - s0) : 0;
        newPts.push({
          x: br.pointsXZ[segIdx].x + (br.pointsXZ[segIdx + 1].x - br.pointsXZ[segIdx].x) * f,
          z: br.pointsXZ[segIdx].z + (br.pointsXZ[segIdx + 1].z - br.pointsXZ[segIdx].z) * f,
        });
        newElevs.push(
          br.elevationsY[segIdx] + (br.elevationsY[segIdx + 1] - br.elevationsY[segIdx]) * f
        );
      }
      br.pointsXZ = newPts;
      br.elevationsY = newElevs;
    }

    // Recompute cumulative arc-length on resampled vertices and apply smoothstep lift
    const rn = br.pointsXZ.length;
    const rCum = new Float64Array(rn);
    for (let i = 1; i < rn; i++) {
      rCum[i] =
        rCum[i - 1] +
        Math.hypot(br.pointsXZ[i].x - br.pointsXZ[i - 1].x, br.pointsXZ[i].z - br.pointsXZ[i - 1].z);
    }

    for (let i = 0; i < rn; i++) {
      const s = rCum[i];
      const baseDeckY = br.elevationsY[i];
      let liftedY = baseDeckY;
      for (let ci = 0; ci < crossings.length; ci++) {
        const cr = crossings[ci];
        const liftNeeded = cr.targetY - baseDeckY;
        if (liftNeeded <= 0) continue;
        const dist = Math.abs(s - cr.sM);
        if (dist <= cr.halfSpanM) {
          liftedY = Math.max(liftedY, cr.targetY);
        } else {
          // Adapt ramp length cleanly if crossing is close to bridge end
          const sideMax = Math.max(
            12,
            Math.min(rampLenM, cr.sM, totalLen - cr.sM)
          );
          const rampDist = dist - cr.halfSpanM;
          if (rampDist < sideMax) {
            const w = smoothstep01(1 - rampDist / sideMax);
            liftedY = Math.max(liftedY, baseDeckY + liftNeeded * w);
          }
        }
      }
      br.elevationsY[i] = liftedY;
    }
  }
}

/**
 * Lowers every terrain vertex beneath & around every non-bridge road
 * (within halfW + padM, guaranteeing at least depthM below road surface)
 * so grass/hillside chords NEVER poke through or bury the asphalt ribbon.
 * Returns a new Float32Array (leaves rawSmoothedAslM untouched for buildings/POIs).
 */
export function carveTerrainGridForRoads(
  rawSmoothedAslM: Float32Array,
  size: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  roads: ReadonlyArray<FreeRoamRoadSegment>,
  baseElevationM: number,
  padM = FREE_ROAM_ROAD_CARVE_PAD_M,
  depthM = FREE_ROAM_ROAD_CARVE_DEPTH_M
): Float32Array {
  const carved = new Float32Array(rawSmoothedAslM);
  if (roads.length === 0 || size <= 1) return carved;

  const spanX = Math.max(1e-3, maxX - minX);
  const spanZ = Math.max(1e-3, maxZ - minZ);
  const cellX = spanX / (size - 1);
  const cellZ = spanZ / (size - 1);
  // Keep carving tightly around halfW + 6m (only small cell-step safeguard, never a bloated 15m trench)
  const chordClearExtra = Math.min(2.2, Math.hypot(cellX, cellZ) * 0.12);
  const blendOuterExtra = 10.0;

  for (let ri = 0; ri < roads.length; ri++) {
    const r = roads[ri];
    if (r.isBridge || r.pointsXZ.length < 2) continue;

    const halfW = r.widthM * 0.5;
    const innerR = Math.max(halfW + padM, halfW + chordClearExtra);
    const outerR = innerR + blendOuterExtra;

    const pts = r.pointsXZ;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      const elevA = r.elevationsY[s] + baseElevationM;
      const elevB = r.elevationsY[s + 1] + baseElevationM;

      const sMinX = Math.min(a.x, b.x) - outerR;
      const sMaxX = Math.max(a.x, b.x) + outerR;
      const sMinZ = Math.min(a.z, b.z) - outerR;
      const sMaxZ = Math.max(a.z, b.z) + outerR;

      const ix0 = Math.max(0, Math.floor(((sMinX - minX) / spanX) * (size - 1)));
      const ix1 = Math.min(size - 1, Math.ceil(((sMaxX - minX) / spanX) * (size - 1)));
      const iz0 = Math.max(0, Math.floor(((sMinZ - minZ) / spanZ) * (size - 1)));
      const iz1 = Math.min(size - 1, Math.ceil(((sMaxZ - minZ) / spanZ) * (size - 1)));

      for (let iz = iz0; iz <= iz1; iz++) {
        const vz = minZ + (iz / (size - 1)) * spanZ;
        const rowOff = iz * size;
        for (let ix = ix0; ix <= ix1; ix++) {
          const vx = minX + (ix / (size - 1)) * spanX;
          const t =
            lenSq > 1e-6
              ? Math.max(0, Math.min(1, ((vx - a.x) * abx + (vz - a.z) * abz) / lenSq))
              : 0;
          const cx = a.x + abx * t;
          const cz = a.z + abz * t;
          const dist = Math.hypot(vx - cx, vz - cz);
          if (dist >= outerR) continue;

          const roadAsl = elevA + (elevB - elevA) * t;
          const targetMaxAsl = roadAsl - depthM;
          const idx = rowOff + ix;
          const rawH = rawSmoothedAslM[idx];
          if (dist <= innerR) {
            if (carved[idx] > targetMaxAsl) {
              carved[idx] = targetMaxAsl;
            }
          } else {
            const blend = smoothstep01(1 - (dist - innerR) / (outerR - innerR));
            const desired = Math.min(rawH, rawH + (targetMaxAsl - rawH) * blend);
            if (carved[idx] > desired) {
              carved[idx] = desired;
            }
          }
        }
      }
    }
  }

  return carved;
}

function segmentsIntersectXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const orient = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) =>
    (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = orient(ax, az, bx, bz, cx, cz);
  const d2 = orient(ax, az, bx, bz, dx, dz);
  const d3 = orient(cx, cz, dx, dz, ax, az);
  const d4 = orient(cx, cz, dx, dz, bx, bz);
  return (d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0);
}

/**
 * Checks if any drivable road passes through a building/arch footprint and lifts
 * its minHeightM to >= clearanceM (default +4.8m) so vehicles pass cleanly underneath.
 */
export function adjustArchBuildingMinHeight(
  building: CompiledBuildingCollider,
  roads: Array<{ pointsXZ: Array<{ x: number; z: number }>; widthM: number; elevationsY?: number[] }>,
  clearanceM = FREE_ROAM_ARCH_CLEARANCE_M
): CompiledBuildingCollider {
  const poly = building.polygon;
  if (poly.length < 3 || roads.length === 0) return building;

  let crossesRoad = false;
  let maxRoadY = -Infinity;

  for (let ri = 0; ri < roads.length; ri++) {
    const road = roads[ri];
    const pts = road.pointsXZ;
    const elevs = road.elevationsY;
    const pad = Math.max(1.5, road.widthM * 0.5);
    for (let si = 0; si < pts.length - 1; si++) {
      const a = pts[si];
      const b = pts[si + 1];
      // Fast AABB reject
      if (
        Math.max(a.x, b.x) + pad < building.minX ||
        Math.min(a.x, b.x) - pad > building.maxX ||
        Math.max(a.z, b.z) + pad < building.minZ ||
        Math.min(a.z, b.z) - pad > building.maxZ
      ) {
        continue;
      }

      let hit =
        isPointInPolygonXZ(a.x, a.z, poly) ||
        isPointInPolygonXZ(b.x, b.z, poly) ||
        isPointInPolygonXZ((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, poly);

      if (!hit) {
        for (let pi = 0; pi < poly.length; pi++) {
          const p0 = poly[pi];
          const p1 = poly[(pi + 1) % poly.length];
          if (segmentsIntersectXZ(a.x, a.z, b.x, b.z, p0.x, p0.z, p1.x, p1.z)) {
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        crossesRoad = true;
        if (elevs && elevs.length > si + 1) {
          maxRoadY = Math.max(maxRoadY, elevs[si], elevs[si + 1]);
        }
      }
    }
  }

  if (!crossesRoad) return building;

  const requiredMinY = Number.isFinite(maxRoadY)
    ? Math.max(building.groundY + clearanceM, maxRoadY + clearanceM)
    : building.groundY + clearanceM;
  const newMinH = Math.max(building.minHeightM, requiredMinY - building.groundY);
  const newHeightM = Math.max(building.heightM, newMinH + 2.0);
  return {
    ...building,
    minHeightM: newMinH,
    heightM: newHeightM,
    minY: building.groundY + newMinH,
    maxY: building.groundY + newHeightM,
  };
}

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Evaluates closest distance from point (x, z) to a building polygon boundary
 * and returns outward push vector if inside or closer than radiusM.
 */
function collideCircleWithPolygonXZ(
  px: number,
  pz: number,
  radiusM: number,
  poly: Array<{ x: number; z: number }>
): { pushX: number; pushZ: number; normalX: number; normalZ: number; pen: number; cx: number; cz: number } | null {
  if (poly.length < 3) return null;
  let bestDistSq = Infinity;
  let bestCx = poly[0].x;
  let bestCz = poly[0].z;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    const t =
      lenSq > 1e-6
        ? Math.max(0, Math.min(1, ((px - a.x) * abx + (pz - a.z) * abz) / lenSq))
        : 0;
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const dSq = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestCx = cx;
      bestCz = cz;
    }
  }

  const inside = isPointInPolygonXZ(px, pz, poly);
  const dist = Math.sqrt(bestDistSq);
  if (!inside && dist >= radiusM) return null;

  let nx = px - bestCx;
  let nz = pz - bestCz;
  const nLen = Math.hypot(nx, nz);
  if (nLen > 1e-5) {
    nx /= nLen;
    nz /= nLen;
    if (inside) {
      nx = -nx;
      nz = -nz;
    }
  } else {
    nx = 1;
    nz = 0;
  }

  const pen = inside ? dist + radiusM : radiusM - dist;
  return {
    pushX: nx * pen,
    pushZ: nz * pen,
    normalX: nx,
    normalZ: nz,
    pen,
    cx: bestCx,
    cz: bestCz,
  };
}

/**
 * Resolves solid horizontal collision against buildings with minHeightM < 3.6m
 * (leaving raised +4.8m arches drivable underneath!).
 */
export function resolveFreeRoamBuildingCollision(
  carX: number,
  carY: number,
  carZ: number,
  radiusM: number,
  buildings: CompiledBuildingCollider[]
): ObstacleCollisionResult | null {
  let best: ObstacleCollisionResult | null = null;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    // Raised arches (minHeightM >= 3.6m) are drivable underneath!
    if (b.minHeightM >= FREE_ROAM_SOLID_BUILDING_MAX_MIN_HEIGHT_M) continue;
    if (carY > b.maxY + 0.5 || carY + 2.2 < b.minY) continue;
    if (
      carX + radiusM < b.minX ||
      carX - radiusM > b.maxX ||
      carZ + radiusM < b.minZ ||
      carZ - radiusM > b.maxZ
    ) {
      continue;
    }

    const hit = collideCircleWithPolygonXZ(carX, carZ, radiusM, b.polygon);
    if (!hit) continue;
    if (!best || hit.pen > best.penetrationM) {
      best = {
        pushX: hit.pushX,
        pushZ: hit.pushZ,
        normalX: hit.normalX,
        normalZ: hit.normalZ,
        penetrationM: hit.pen,
        tag: 'building',
        contactX: hit.cx,
        contactZ: hit.cz,
      };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// IndexedDB Tile Cache (with in-memory fallback when IndexedDB unavailable)
// ---------------------------------------------------------------------------

class FreeRoamTileCache {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memVector = new Map<string, ArrayBuffer>();
  private memTerrain = new Map<string, Float32Array>();

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(TILE_DB_NAME, TILE_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_VECTOR)) {
            db.createObjectStore(STORE_VECTOR);
          }
          if (!db.objectStoreNames.contains(STORE_TERRAIN)) {
            db.createObjectStore(STORE_TERRAIN);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  public async getVector(key: string): Promise<ArrayBuffer | null> {
    const mem = this.memVector.get(key);
    if (mem) return mem;
    const db = await this.openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_VECTOR, 'readonly');
        const req = tx.objectStore(STORE_VECTOR).get(key);
        req.onsuccess = () => {
          const val = req.result as ArrayBuffer | undefined;
          if (val) this.memVector.set(key, val);
          resolve(val ?? null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async putVector(key: string, data: ArrayBuffer): Promise<void> {
    this.memVector.set(key, data);
    const db = await this.openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_VECTOR, 'readwrite');
      tx.objectStore(STORE_VECTOR).put(data, key);
    } catch {
      // Ignore quota / transient IDB write errors
    }
  }

  public async getTerrain(key: string): Promise<Float32Array | null> {
    const mem = this.memTerrain.get(key);
    if (mem) return mem;
    const db = await this.openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_TERRAIN, 'readonly');
        const req = tx.objectStore(STORE_TERRAIN).get(key);
        req.onsuccess = () => {
          const val = req.result as Float32Array | undefined;
          if (val && val instanceof Float32Array) {
            this.memTerrain.set(key, val);
            resolve(val);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async putTerrain(key: string, grid: Float32Array): Promise<void> {
    this.memTerrain.set(key, grid);
    const db = await this.openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_TERRAIN, 'readwrite');
      tx.objectStore(STORE_TERRAIN).put(grid, key);
    } catch {
      // Ignore quota / transient IDB write errors
    }
  }

  public getCounts(): { vector: number; terrain: number } {
    return {
      vector: this.memVector.size,
      terrain: this.memTerrain.size,
    };
  }
}

// ---------------------------------------------------------------------------
// Ribbon Mesh Builder for Free Roam Roads (joins smoothly along elevation grid)
// ---------------------------------------------------------------------------

/**
 * Subdivides long straight road segments (> maxStepM) so roads hug rolling hills smoothly
 * instead of bridging across valleys as floating gray bars.
 */
function subdividePolylineXZ(
  pts: Array<{ x: number; z: number }>,
  maxStepM = 12.0
): Array<{ x: number; z: number }> {
  if (pts.length < 2) return pts;
  const out: Array<{ x: number; z: number }> = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    if (dist > maxStepM) {
      const steps = Math.min(24, Math.ceil(dist / maxStepM));
      for (let k = 1; k < steps; k++) {
        const f = k / steps;
        out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
      }
    }
    out.push(b);
  }
  return out;
}

/**
 * Builds Free Roam road ribbons with EXACT 0.000m vertical match to physics elevationsY[i]
 * across the drivable width [-halfW, +halfW], plus a separate tight retaining curb/skirt
 * geometry (0.42m out, -1.35m down) that seals neatly into the carved terrain trench without
 * stretching lane UVs or creating wide floating asphalt wings!
 */
function buildFreeRoamRoadRibbonGeometry(
  roads: FreeRoamRoadSegment[],
  targetSurface: 'dry_asphalt' | 'dirt_mud' | 'gravel'
): { deck: THREE.BufferGeometry | null; skirts: THREE.BufferGeometry | null } {
  const deckParts: THREE.BufferGeometry[] = [];
  const skirtParts: THREE.BufferGeometry[] = [];
  const skirtOutM = 0.85;
  const skirtDropM = 1.35;

  for (let ri = 0; ri < roads.length; ri++) {
    const road = roads[ri];
    if (road.surface !== targetSurface || road.pointsXZ.length < 2) continue;

    const pts = road.pointsXZ;
    const elevs = road.elevationsY;
    const halfW = road.widthM * 0.5;
    const count = pts.length;

    // 1. Exact drivable top surface [-halfW, +halfW] matching physics sampleGround 0.000m
    const positions = new Float32Array(count * 2 * 3);
    const normals = new Float32Array(count * 2 * 3);
    const uvs = new Float32Array(count * 2 * 2);
    const indices = new Uint32Array((count - 1) * 6);

    // 2. Downward retaining skirts + start/end caps on non-bridge roads
    const withSkirts = !road.isBridge;
    const sPos = withSkirts ? new Float32Array(count * 4 * 3) : null;
    const sNorm = withSkirts ? new Float32Array(count * 4 * 3) : null;
    const sIdx = withSkirts ? new Uint32Array((count - 1) * 12 + 12) : null;

    let dist = 0;
    for (let i = 0; i < count; i++) {
      if (i > 0) {
        dist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      }
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(count - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const nx = -tz;
      const nz = tx;

      const deckY = elevs[i];
      const lx = pts[i].x - nx * halfW;
      const lz = pts[i].z - nz * halfW;
      const rx = pts[i].x + nx * halfW;
      const rz = pts[i].z + nz * halfW;
      const vDist = dist / 10;

      const vIdx = i * 2;
      positions[vIdx * 3] = lx;
      positions[vIdx * 3 + 1] = deckY;
      positions[vIdx * 3 + 2] = lz;
      positions[(vIdx + 1) * 3] = rx;
      positions[(vIdx + 1) * 3 + 1] = deckY;
      positions[(vIdx + 1) * 3 + 2] = rz;

      normals[vIdx * 3] = 0;
      normals[vIdx * 3 + 1] = 1;
      normals[vIdx * 3 + 2] = 0;
      normals[(vIdx + 1) * 3] = 0;
      normals[(vIdx + 1) * 3 + 1] = 1;
      normals[(vIdx + 1) * 3 + 2] = 0;

      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = vDist;
      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = vDist;

      if (i < count - 1) {
        const idx = i * 6;
        indices[idx] = vIdx;
        indices[idx + 1] = vIdx + 1;
        indices[idx + 2] = vIdx + 2;
        indices[idx + 3] = vIdx + 1;
        indices[idx + 4] = vIdx + 3;
        indices[idx + 5] = vIdx + 2;
      }

      if (withSkirts && sPos && sNorm && sIdx) {
        const sb = i * 4;
        // Left outer bottom
        sPos[sb * 3] = pts[i].x - nx * (halfW + skirtOutM);
        sPos[sb * 3 + 1] = deckY - skirtDropM;
        sPos[sb * 3 + 2] = pts[i].z - nz * (halfW + skirtOutM);
        sNorm[sb * 3] = -nx * 0.9;
        sNorm[sb * 3 + 1] = 0.42;
        sNorm[sb * 3 + 2] = -nz * 0.9;

        // Left top edge
        sPos[(sb + 1) * 3] = lx;
        sPos[(sb + 1) * 3 + 1] = deckY - 0.01;
        sPos[(sb + 1) * 3 + 2] = lz;
        sNorm[(sb + 1) * 3] = -nx * 0.9;
        sNorm[(sb + 1) * 3 + 1] = 0.42;
        sNorm[(sb + 1) * 3 + 2] = -nz * 0.9;

        // Right top edge
        sPos[(sb + 2) * 3] = rx;
        sPos[(sb + 2) * 3 + 1] = deckY - 0.01;
        sPos[(sb + 2) * 3 + 2] = rz;
        sNorm[(sb + 2) * 3] = nx * 0.9;
        sNorm[(sb + 2) * 3 + 1] = 0.42;
        sNorm[(sb + 2) * 3 + 2] = nz * 0.9;

        // Right outer bottom
        sPos[(sb + 3) * 3] = pts[i].x + nx * (halfW + skirtOutM);
        sPos[(sb + 3) * 3 + 1] = deckY - skirtDropM;
        sPos[(sb + 3) * 3 + 2] = pts[i].z + nz * (halfW + skirtOutM);
        sNorm[(sb + 3) * 3] = nx * 0.9;
        sNorm[(sb + 3) * 3 + 1] = 0.42;
        sNorm[(sb + 3) * 3 + 2] = nz * 0.9;

        if (i < count - 1) {
          const si = i * 12;
          // Left skirt face
          sIdx[si] = sb;
          sIdx[si + 1] = sb + 1;
          sIdx[si + 2] = sb + 4;
          sIdx[si + 3] = sb + 1;
          sIdx[si + 4] = sb + 5;
          sIdx[si + 5] = sb + 4;
          // Right skirt face
          sIdx[si + 6] = sb + 2;
          sIdx[si + 7] = sb + 3;
          sIdx[si + 8] = sb + 6;
          sIdx[si + 9] = sb + 3;
          sIdx[si + 10] = sb + 7;
          sIdx[si + 11] = sb + 6;
        }
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(new THREE.BufferAttribute(indices, 1));
    deckParts.push(g);

    if (withSkirts && sPos && sNorm && sIdx) {
      // Seal start & end cross-sections so exposed road ends never look paper-thin
      const capBase = (count - 1) * 12;
      sIdx[capBase] = 0;
      sIdx[capBase + 1] = 1;
      sIdx[capBase + 2] = 2;
      sIdx[capBase + 3] = 0;
      sIdx[capBase + 4] = 2;
      sIdx[capBase + 5] = 3;
      const eb = (count - 1) * 4;
      sIdx[capBase + 6] = eb;
      sIdx[capBase + 7] = eb + 1;
      sIdx[capBase + 8] = eb + 2;
      sIdx[capBase + 9] = eb;
      sIdx[capBase + 10] = eb + 2;
      sIdx[capBase + 11] = eb + 3;

      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sg.setAttribute('normal', new THREE.BufferAttribute(sNorm, 3));
      sg.setIndex(new THREE.BufferAttribute(sIdx, 1));
      skirtParts.push(sg);
    }
  }

  const deck = mergeSimpleBufferGeometries(deckParts);
  for (const p of deckParts) p.dispose();
  const skirts = mergeSimpleBufferGeometries(skirtParts);
  for (const p of skirtParts) p.dispose();
  return { deck, skirts };
}

/**
 * Builds true 3D bridge structures: concrete underside deck slab (-0.58m),
 * left/right concrete parapets/guardrails (+0.92m), and vertical piers reaching
 * deep into the terrain wherever deck height clears ground by >= 1.8m.
 */
function buildFreeRoamBridgeStructures(
  roads: FreeRoamRoadSegment[],
  sampleRawLocalY: (x: number, z: number) => number,
  isSoftwareGl: boolean
): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  const lowerRoads = roads.filter((r) => !r.isBridge && r.pointsXZ.length >= 2);
  const deckMatColor = 0xc5c0b6;
  const parapetH = 0.92;
  const parapetW = 0.34;
  const slabThick = 0.58;

  for (let ri = 0; ri < roads.length; ri++) {
    const br = roads[ri];
    if (!br.isBridge || br.pointsXZ.length < 2) continue;

    const pts = br.pointsXZ;
    const elevs = br.elevationsY;
    const halfW = br.widthM * 0.5;
    let distSincePier = 12;

    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const ya = elevs[s];
      const yb = elevs[s + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.4) continue;
      const dy = yb - ya;
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.atan2(dy, segLen);
      const len3d = Math.hypot(segLen, dy);
      const midX = (a.x + b.x) * 0.5;
      const midY = (ya + yb) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const nx = -dz / segLen;
      const nz = dx / segLen;

      // Underside concrete deck slab (slightly wider than asphalt edge)
      const slab = new THREE.BoxGeometry(br.widthM + 0.55, slabThick, len3d + 0.25);
      slab.rotateX(pitch);
      slab.rotateY(yaw);
      slab.translate(midX, midY - slabThick * 0.5 - 0.04, midZ);
      parts.push(slab.index ? slab.toNonIndexed() : slab);

      // Left & right guardrails/parapets
      for (const side of [-1, 1]) {
        const px = midX + nx * side * (halfW + parapetW * 0.5 - 0.02);
        const pz = midZ + nz * side * (halfW + parapetW * 0.5 - 0.02);
        const rail = new THREE.BoxGeometry(parapetW, parapetH, len3d + 0.15);
        rail.rotateX(pitch);
        rail.rotateY(yaw);
        rail.translate(px, midY + parapetH * 0.5 - 0.06, pz);
        parts.push(rail.index ? rail.toNonIndexed() : rail);
      }

      // Vertical piers every ~24m where deck clears ground by >= 1.8m
      distSincePier += segLen;
      if (distSincePier >= 24) {
        const groundY = sampleRawLocalY(midX, midZ);
        const clearance = midY - groundY;
        if (clearance >= 1.8) {
          // Skip piers that would stand directly on top of a crossed lower road
          let onLowerRoad = false;
          for (let li = 0; li < lowerRoads.length; li++) {
            const lr = lowerRoads[li];
            const pad = lr.widthM * 0.5 + 1.8;
            if (midX < lr.minX - pad || midX > lr.maxX + pad || midZ < lr.minZ - pad || midZ > lr.maxZ + pad) {
              continue;
            }
            for (let ls = 0; ls < lr.pointsXZ.length - 1; ls++) {
              if (
                pointToSegmentDistSqXZ(
                  midX,
                  midZ,
                  lr.pointsXZ[ls].x,
                  lr.pointsXZ[ls].z,
                  lr.pointsXZ[ls + 1].x,
                  lr.pointsXZ[ls + 1].z
                ) <
                pad * pad
              ) {
                onLowerRoad = true;
                break;
              }
            }
            if (onLowerRoad) break;
          }

          if (!onLowerRoad) {
            distSincePier = 0;
            const pierH = clearance + 12.0; // Anchor deep into hillsides
            const pierOffset = br.widthM >= 7.5 ? Math.max(1.8, halfW - 1.2) : 0;
            const offsets = pierOffset > 0 ? [-pierOffset, pierOffset] : [0];
            for (let oi = 0; oi < offsets.length; oi++) {
              const p = new THREE.BoxGeometry(1.15, pierH, 1.15);
              p.rotateY(yaw);
              p.translate(
                midX + nx * offsets[oi],
                midY - slabThick - pierH * 0.5 + 0.15,
                midZ + nz * offsets[oi]
              );
              parts.push(p.index ? p.toNonIndexed() : p);
            }
          }
        }
      }
    }
  }

  if (parts.length === 0) return null;
  const merged = mergeSimpleBufferGeometries(parts);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (!merged) return null;

  const mat = new THREE.MeshStandardMaterial({
    color: deckMatColor,
    roughness: 0.88,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = !isSoftwareGl;
  mesh.receiveShadow = true;
  mesh.name = 'free_roam_bridge_structures';
  return mesh;
}

function buildFreeRoamTerrainMesh(
  chunk: FreeRoamChunkData,
  baseElevationM: number,
  maxAnisotropy: number
): THREE.Mesh {
  const { size, heightsAslM, minX, maxX, minZ, maxZ } = chunk.elevation;
  const geom = new THREE.BufferGeometry();
  const vertCount = size * size;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array((size - 1) * (size - 1) * 6);

  // Pastello Scandinavian palette matching realTrack3D.ts
  const grassLow = new THREE.Color(PASTELLO_PALETTE.grassSageHex);
  const grassAlpine = new THREE.Color(PASTELLO_PALETTE.grassAlpineHex);
  const rockHigh = new THREE.Color(PASTELLO_PALETTE.rockWarmHex);
  const snowPeak = new THREE.Color(PASTELLO_PALETTE.snowSoftHex);
  const sandShore = new THREE.Color(PASTELLO_PALETTE.sandWarmHex);
  const tmpColor = new THREE.Color();

  for (let iy = 0; iy < size; iy++) {
    const v = iy / (size - 1);
    const z = minZ + (maxZ - minZ) * v;
    for (let ix = 0; ix < size; ix++) {
      const u = ix / (size - 1);
      const x = minX + (maxX - minX) * u;
      const hAsl = heightsAslM[iy * size + ix];
      const y = hAsl - baseElevationM;
      const p = iy * size + ix;

      positions[p * 3] = x;
      positions[p * 3 + 1] = y;
      positions[p * 3 + 2] = z;

      uvs[p * 2] = x * 0.045;
      uvs[p * 2 + 1] = z * 0.045;

      if (chunk.hasSea && hAsl < 4) {
        tmpColor.copy(sandShore);
      } else if (hAsl < 950) {
        tmpColor.copy(grassLow);
      } else if (hAsl < 1850) {
        const t = Math.min(1, (hAsl - 950) / 900);
        tmpColor.copy(grassAlpine).lerp(rockHigh, t);
      } else {
        const t = Math.min(1, (hAsl - 1850) / 700);
        tmpColor.copy(rockHigh).lerp(snowPeak, t);
      }
      const shade = 0.92 + hash2D(Math.round(x * 0.05), Math.round(z * 0.05)) * 0.14;
      colors[p * 3] = tmpColor.r * shade;
      colors[p * 3 + 1] = tmpColor.g * shade;
      colors[p * 3 + 2] = tmpColor.b * shade;
    }
  }

  let idxPtr = 0;
  for (let iy = 0; iy < size - 1; iy++) {
    for (let ix = 0; ix < size - 1; ix++) {
      const a = iy * size + ix;
      const b = a + 1;
      const c = a + size;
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

  const mat = createRealTerrainMaterial(maxAnisotropy);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  mesh.name = `free_roam_terrain_${chunk.key}`;
  return mesh;
}

// ---------------------------------------------------------------------------
// Loaded Chunk Runtime Container
// ---------------------------------------------------------------------------

interface LoadedFreeRoamChunk {
  data: FreeRoamChunkData;
  group: THREE.Group;
  asphaltMat: THREE.MeshStandardMaterial | null;
  dirtMat: THREE.MeshStandardMaterial | null;
  gravelMat: THREE.MeshStandardMaterial | null;
  streetLampRefs: StreetLampRigRefs | null;
  poiSignsGroup: THREE.Group | null;
  animatedCallbacks: Array<(elapsedSec: number) => void>;
  disposableTextures: THREE.Texture[];
}

function disposeChunkResources(chunk: LoadedFreeRoamChunk): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  chunk.group.traverse((obj) => {
    const anyObj = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry) geometries.add(anyObj.geometry);
    if (anyObj.material) {
      if (Array.isArray(anyObj.material)) {
        anyObj.material.forEach((m) => materials.add(m));
      } else {
        materials.add(anyObj.material);
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  for (let i = 0; i < chunk.disposableTextures.length; i++) {
    chunk.disposableTextures[i].dispose();
  }
  chunk.disposableTextures.length = 0;
  chunk.animatedCallbacks.length = 0;
}

// ---------------------------------------------------------------------------
// Free Roam Streaming World Engine
// ---------------------------------------------------------------------------

export class FreeRoamWorldEngine {
  public readonly group: THREE.Group;

  private readonly maxAnisotropy: number;
  private readonly isSoftwareGl: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly cache = new FreeRoamTileCache();

  private originLat = 0;
  private originLon = 0;
  private baseElevationM = 0;
  private initialized = false;
  private disposed = false;

  private currentStyle: GraphicStyle = 'motorsport_pro';
  private currentEnv: EnvironmentConfig = DEFAULT_ENVIRONMENT_CONFIG;
  private currentWetness = 0;
  private currentLampsOnFactor = 0;
  private showPoiSigns: boolean;

  private currentCenterTile: FreeRoamChunkCoord | null = null;
  private loadedChunks = new Map<string, LoadedFreeRoamChunk>();
  private loadingKeys = new Set<string>();
  private seaPlaneMesh: THREE.Mesh | null = null;
  private tileTemplatePromise: Promise<string> | null = null;

  constructor(options: FreeRoamEngineOptions = {}) {
    this.group = new THREE.Group();
    this.group.name = 'free_roam_world_root';
    this.maxAnisotropy = options.maxAnisotropy ?? 4;
    this.isSoftwareGl = options.isSoftwareGl ?? false;
    this.showPoiSigns = options.showPoiSigns ?? true;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  public getOrigin(): { lat: number; lon: number; baseElevationM: number } {
    return {
      lat: this.originLat,
      lon: this.originLon,
      baseElevationM: this.baseElevationM,
    };
  }

  public getStats(): FreeRoamEngineStats {
    const counts = this.cache.getCounts();
    let totalBuildings = 0;
    let totalRoadSegments = 0;
    this.loadedChunks.forEach((c) => {
      totalBuildings += c.data.buildings.length;
      totalRoadSegments += c.data.roads.length;
    });
    return {
      loadedChunks: this.loadedChunks.size,
      loadingChunks: this.loadingKeys.size,
      cachedVectorTiles: counts.vector,
      cachedTerrainTiles: counts.terrain,
      centerTile: this.currentCenterTile,
      totalBuildings,
      totalRoadSegments,
    };
  }

  private getTileTemplate(): Promise<string> {
    if (!this.tileTemplatePromise) {
      this.tileTemplatePromise = resolveOpenFreeMapTileTemplate(this.fetchImpl);
    }
    return this.tileTemplatePromise;
  }

  /**
   * Initializes Free Roam at (lat, lon): loads the center tile immediately,
   * anchors baseElevationM and world origin, then prefetches the 3x3 ring in background.
   */
  public async initAtLatLon(lat: number, lon: number): Promise<void> {
    this.clearAllChunks();
    this.originLat = lat;
    this.originLon = lon;
    this.disposed = false;

    const xy = lonLatToTileXY(lon, lat, FREE_ROAM_ZOOM);
    const center: FreeRoamChunkCoord = { z: FREE_ROAM_ZOOM, x: xy.x, y: xy.y };
    this.currentCenterTile = center;

    // Fetch center terrain first to lock exact spawn elevation
    const centerGrid = await this.fetchAndDecodeTerrainGrid(center);
    if (this.disposed) return;

    const localSpawn = this.computeTileBoundsXZ(center);
    const u = (0 - localSpawn.minX) / Math.max(1e-3, localSpawn.maxX - localSpawn.minX);
    const v = (0 - localSpawn.minZ) / Math.max(1e-3, localSpawn.maxZ - localSpawn.minZ);
    this.baseElevationM = sampleBilinearElevationGrid(
      centerGrid,
      FREE_ROAM_TERRAIN_GRID_SIZE,
      u,
      v
    );

    // Load center chunk synchronously
    await this.loadChunk(center, centerGrid);
    this.initialized = true;

    // Ensure flat sea plane sits at 0 m ASL (-baseElevationM in local Y)
    this.ensureSeaPlane();

    // Background-preload surrounding 3x3 ring
    this.schedulePrefetchRing(center);
  }

  /**
   * Per-frame update: animates coral monument diamonds, detects tile transitions / edge
   * proximity for background 3x3 prefetch, and evicts + disposes chunks beyond distance 2.
   */
  public update(carX: number, carZ: number, elapsedSec: number): void {
    if (!this.initialized || this.disposed) return;

    // Tick monument diamond animations on loaded chunks
    this.loadedChunks.forEach((chunk) => {
      for (let i = 0; i < chunk.animatedCallbacks.length; i++) {
        chunk.animatedCallbacks[i](elapsedSec);
      }
    });

    // Keep sea plane centered near camera/car XZ so ocean stays continuous
    if (this.seaPlaneMesh) {
      this.seaPlaneMesh.position.x = carX;
      this.seaPlaneMesh.position.z = carZ;
    }

    const ll = this.localXZToLatLon(carX, carZ);
    const xy = lonLatToTileXY(ll.lon, ll.lat, FREE_ROAM_ZOOM);
    const prev = this.currentCenterTile;

    if (!prev || prev.x !== xy.x || prev.y !== xy.y) {
      this.currentCenterTile = { z: FREE_ROAM_ZOOM, x: xy.x, y: xy.y };
      this.evictFarChunks(xy.x, xy.y);
      this.schedulePrefetchRing(this.currentCenterTile);
      return;
    }

    // Check if nearing tile edge (within margin) to keep prefetch warm
    const bounds = this.computeTileBoundsXZ(prev);
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
    const u = (carX - bounds.minX) / spanX;
    const v = (carZ - bounds.minZ) / spanZ;
    const nearEdge =
      u < FREE_ROAM_EDGE_PRELOAD_MARGIN ||
      u > 1 - FREE_ROAM_EDGE_PRELOAD_MARGIN ||
      v < FREE_ROAM_EDGE_PRELOAD_MARGIN ||
      v > 1 - FREE_ROAM_EDGE_PRELOAD_MARGIN;
    if (nearEdge) {
      this.schedulePrefetchRing(prev);
    }
  }

  /**
   * Ground sampler compatible with VehiclePhysicsEngine.setCustomGroundSampler().
   * Exact 0.000m vertical sync with 3D road ribbons and carved smoothed terrain mesh.
   * Uses yHint to disambiguate elevated bridges/overpasses from roads running beneath.
   * Never returns 0 when slightly outside loaded tile borders (clamps to nearest chunk edge).
   */
  public sampleGround(
    x: number,
    z: number,
    yHint: number,
    speedMs: number
  ): TerrainSample {
    const chunk = this.findChunkAtXZ(x, z) ?? this.findNearestLoadedChunk(x, z);
    if (!chunk) {
      return {
        height: 0,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        surface: getSurfaceSpec('grass', 2),
        onRamp: false,
      };
    }

    const baseY = this.sampleChunkTerrainLocalY(chunk.data.elevation, x, z);

    // Search roads across ALL loaded chunks whose padded AABB covers (x, z)
    // so roads spanning tile seams stay continuous in physics, and collect
    // multi-level candidates for yHint disambiguation on bridges/overpasses.
    let bestHit: {
      segY: number;
      distSq: number;
      surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
      normX: number;
      normY: number;
      normZ: number;
      isBridge: boolean;
    } | null = null;
    const candidates: Array<{
      segY: number;
      distSq: number;
      surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
      normX: number;
      normY: number;
      normZ: number;
      isBridge: boolean;
    }> = [];

    this.loadedChunks.forEach((c) => {
      const roads = c.data.roads;
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        const pad = r.widthM * 0.5 + 0.35;
        if (x < r.minX - pad || x > r.maxX + pad || z < r.minZ - pad || z > r.maxZ + pad) {
          continue;
        }
        const pts = r.pointsXZ;
        for (let s = 0; s < pts.length - 1; s++) {
          const a = pts[s];
          const b = pts[s + 1];
          const dSq = pointToSegmentDistSqXZ(x, z, a.x, a.z, b.x, b.z);
          if (dSq > pad * pad) continue;
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const lenSq = abx * abx + abz * abz;
          const len = Math.sqrt(Math.max(1e-6, lenSq));
          const t =
            lenSq > 1e-6
              ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq))
              : 0;
          const segY = r.elevationsY[s] + (r.elevationsY[s + 1] - r.elevationsY[s]) * t;
          // Exact longitudinal road slope normal (flat laterally across deck matching visual ribbon)
          const slope = (r.elevationsY[s + 1] - r.elevationsY[s]) / len;
          const tx = abx / len;
          const tz = abz / len;
          const inv = 1 / Math.sqrt(slope * slope + 1);
          candidates.push({
            segY,
            distSq: dSq,
            surface: r.surface,
            normX: -tx * slope * inv,
            normY: inv,
            normZ: -tz * slope * inv,
            isBridge: r.isBridge,
          });
        }
      }
    });

    if (candidates.length === 1) {
      bestHit = candidates[0];
    } else if (candidates.length > 1) {
      // Check if candidates occupy vertically distinct layers (e.g. overpass >= 2.2m above street)
      let minH = Infinity;
      let maxH = -Infinity;
      for (let i = 0; i < candidates.length; i++) {
        if (candidates[i].segY < minH) minH = candidates[i].segY;
        if (candidates[i].segY > maxH) maxH = candidates[i].segY;
      }
      if (maxH - minH >= 2.2) {
        let bestScore = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          const dy = Math.abs(cand.segY - yHint);
          const score = dy + Math.sqrt(cand.distSq) * 0.08;
          if (score < bestScore) {
            bestScore = score;
            bestHit = cand;
          }
        }
      } else {
        for (let i = 0; i < candidates.length; i++) {
          if (!bestHit || candidates[i].distSq < bestHit.distSq) {
            bestHit = candidates[i];
          }
        }
      }
    }

    if (bestHit) {
      const spec = getSurfaceSpec(bestHit.surface, bestHit.surface === 'dry_asphalt' ? 2 : 1);
      const absSpeed = Math.abs(speedMs);
      const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
      const microBump =
        bestHit.surface === 'dry_asphalt'
          ? 0
          : speedBlend *
            spec.roughnessAmplitude *
            Math.sin(x * spec.roughnessFrequency) *
            Math.cos(z * spec.roughnessFrequency * 1.13);
      return {
        height: bestHit.segY + microBump,
        normalX: bestHit.normX,
        normalY: bestHit.normY,
        normalZ: bestHit.normZ,
        surface: spec,
        onRamp: false,
      };
    }

    // Off-road: sample exact same carved terrain mesh + finite-difference normal
    const eps = 1.0;
    const hx =
      this.sampleChunkTerrainLocalY(chunk.data.elevation, x + eps, z) -
      this.sampleChunkTerrainLocalY(chunk.data.elevation, x - eps, z);
    const hz =
      this.sampleChunkTerrainLocalY(chunk.data.elevation, x, z + eps) -
      this.sampleChunkTerrainLocalY(chunk.data.elevation, x, z - eps);
    const sx = -hx / (2 * eps);
    const sz = -hz / (2 * eps);
    const invLen = 1 / Math.sqrt(sx * sx + 1 + sz * sz);

    const spec = getSurfaceSpec('grass', 1);
    const absSpeed = Math.abs(speedMs);
    const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
    const microBump =
      speedBlend *
      spec.roughnessAmplitude *
      Math.sin(x * spec.roughnessFrequency) *
      Math.cos(z * spec.roughnessFrequency * 1.13);

    return {
      height: baseY + microBump,
      normalX: sx * invLen,
      normalY: invLen,
      normalZ: sz * invLen,
      surface: spec,
      onRamp: false,
    };
  }

  /**
   * Teleports smoothly to world (targetX, targetZ): ensures the target tile (and ring)
   * are downloaded before snapping squarely onto the nearest drivable road tangent.
   */
  public async teleportToWorldXZ(targetX: number, targetZ: number): Promise<FreeRoamRoadPose> {
    const ll = this.localXZToLatLon(targetX, targetZ);
    const xy = lonLatToTileXY(ll.lon, ll.lat, FREE_ROAM_ZOOM);
    const coord: FreeRoamChunkCoord = { z: FREE_ROAM_ZOOM, x: xy.x, y: xy.y };
    this.currentCenterTile = coord;
    this.evictFarChunks(coord.x, coord.y);
    await this.loadChunk(coord);
    this.schedulePrefetchRing(coord);
    const pose = this.getNearestDrivableRoadPose(targetX, targetZ);
    if (pose) return pose;
    return {
      x: targetX,
      y: this.sampleGround(targetX, targetZ, 0, 0).height,
      z: targetZ,
      yawRad: 0,
      roadName: null,
      widthM: 6,
      surface: 'dry_asphalt',
    };
  }

  /**
   * Finds the nearest drivable road position & heading across currently loaded chunks.
   */
  public getNearestDrivableRoadPose(targetX: number, targetZ: number): FreeRoamRoadPose | null {
    const chunkList: FreeRoamChunkData[] = [];
    this.loadedChunks.forEach((c) => chunkList.push(c.data));
    const pose = findNearestDrivableRoadPose(chunkList, targetX, targetZ);
    if (pose) return pose;
    // Fallback right at current terrain height if tile has no roads (e.g. open sea/peak)
    const fallbackY = this.sampleGround(targetX, targetZ, 0, 0).height;
    return {
      x: targetX,
      y: fallbackY,
      z: targetZ,
      yawRad: 0,
      roadName: null,
      widthM: 6,
      surface: 'dirt_mud',
    };
  }

  /**
   * Collects live 2D vector geometry around the vehicle for the Heading-Up GPS navigator.
   */
  public getGpsSnapshot(
    carX: number,
    carZ: number,
    yawRad: number,
    radiusM = 960
  ): FreeRoamGpsSnapshot {
    const effRadius = Math.max(radiusM, 780);
    const minX = carX - effRadius;
    const maxX = carX + effRadius;
    const minZ = carZ - effRadius;
    const maxZ = carZ + effRadius;
    const roads: FreeRoamGpsSnapshot['roads'] = [];
    const minorPaths: FreeRoamGpsSnapshot['minorPaths'] = [];
    const parks: FreeRoamGpsPolygon[] = [];
    const water: FreeRoamGpsPolygon[] = [];
    const buildings: Array<Array<{ x: number; z: number }>> = [];
    const streetLabels: FreeRoamStreetLabel[] = [];
    const seenLabels = new Set<string>();
    let currentStreetName: string | null = null;
    let bestStreetSq = 45 * 45;

    this.loadedChunks.forEach((c) => {
      const e = c.data.elevation;
      if (e.maxX < minX || e.minX > maxX || e.maxZ < minZ || e.minZ > maxZ) return;

      for (let i = 0; i < c.data.parks.length; i++) {
        const p = c.data.parks[i];
        if (p.maxX < minX || p.minX > maxX || p.maxZ < minZ || p.minZ > maxZ) continue;
        parks.push(p);
      }
      for (let i = 0; i < c.data.waterPolygons.length; i++) {
        const w = c.data.waterPolygons[i];
        if (w.maxX < minX || w.minX > maxX || w.maxZ < minZ || w.minZ > maxZ) continue;
        water.push(w);
      }
      for (let i = 0; i < c.data.minorPaths.length; i++) {
        const mp = c.data.minorPaths[i];
        if (mp.maxX < minX || mp.minX > maxX || mp.maxZ < minZ || mp.minZ > maxZ) continue;
        minorPaths.push({
          pointsXZ: mp.pointsXZ,
          roadClass: mp.roadClass,
        });
      }
      for (let i = 0; i < c.data.roads.length; i++) {
        const r = c.data.roads[i];
        if (r.maxX < minX || r.minX > maxX || r.maxZ < minZ || r.minZ > maxZ) continue;
        roads.push({
          pointsXZ: r.pointsXZ,
          widthM: r.widthM,
          surface: r.surface,
          roadClass: r.roadClass,
        });
      }
      for (let i = 0; i < c.data.buildings.length && buildings.length < 900; i++) {
        const b = c.data.buildings[i];
        if (b.isPart) continue;
        if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
        buildings.push(b.polygon);
      }
      for (let i = 0; i < c.data.streetLabels.length; i++) {
        const lbl = c.data.streetLabels[i];
        if (lbl.x < minX || lbl.x > maxX || lbl.z < minZ || lbl.z > maxZ) continue;
        const dSq = (lbl.x - carX) * (lbl.x - carX) + (lbl.z - carZ) * (lbl.z - carZ);
        if (dSq < bestStreetSq) {
          bestStreetSq = dSq;
          currentStreetName = lbl.name;
        }
        const key = `${lbl.name.toLowerCase()}_${Math.round(lbl.x / 120)}_${Math.round(lbl.z / 120)}`;
        if (seenLabels.has(key)) continue;
        seenLabels.add(key);
        streetLabels.push(lbl);
      }
    });

    return {
      carX,
      carZ,
      yawRad,
      currentStreetName,
      roads,
      minorPaths,
      parks,
      water,
      buildings,
      streetLabels,
    };
  }

  /**
   * Returns a CustomHorizontalCollider compatible with VehiclePhysicsEngine.setCustomGroundSampler().
   * Solid push-out against buildings (minHeightM < 3.6m, arches >= +4.8m are drivable underneath)
   * and virtual guardrails on extreme cliff slopes (> 65%) or coastal sea edges.
   */
  public getHorizontalCollider(): CustomHorizontalCollider {
    return {
      evaluateObstacle: (carX, carY, carZ, halfW, halfL) => {
        const chunk = this.findChunkAtXZ(carX, carZ);
        if (!chunk) return null;
        const radius = Math.max(halfW, halfL * 0.72);
        return resolveFreeRoamBuildingCollision(
          carX,
          carY,
          carZ,
          radius,
          chunk.data.buildings
        );
      },
      evaluateBarrierHull: (carX, _carY, carZ, hullHalfW, frontDist, rearDist, fwdX, fwdZ) => {
        const chunk = this.findChunkAtXZ(carX, carZ);
        if (!chunk) return null;

        // Guardrail protection against driving into sea (0 m ASL) or off steep cliffs
        const curY = this.sampleChunkTerrainLocalY(chunk.data.elevation, carX, carZ);
        const curAsl = curY + this.baseElevationM;
        const probeDist = Math.max(hullHalfW, frontDist, rearDist) + 2.2;
        const checkDirs: Array<[number, number]> = [
          [fwdX, fwdZ],
          [-fwdX, -fwdZ],
          [-fwdZ, fwdX],
          [fwdZ, -fwdX],
        ];
        for (let i = 0; i < checkDirs.length; i++) {
          const [dx, dz] = checkDirs[i];
          const px = carX + dx * probeDist;
          const pz = carZ + dz * probeDist;
          const pAsl =
            this.sampleChunkTerrainLocalY(chunk.data.elevation, px, pz) + this.baseElevationM;
          const dropM = curAsl - pAsl;
          const hitsSeaEdge = chunk.data.hasSea && curAsl >= 0.3 && pAsl < -0.3;
          const hitsCliff = dropM > probeDist * 0.7; // > ~70% vertical drop
          if (hitsSeaEdge || hitsCliff) {
            const nx = -dx;
            const nz = -dz;
            const pen = 0.25;
            const res: BarrierHullCollisionResult = {
              pushX: nx * pen,
              pushZ: nz * pen,
              normalX: nx,
              normalZ: nz,
              penetrationM: pen,
              contactWorldX: px,
              contactWorldZ: pz,
              sideSign: i >= 2 ? (i === 2 ? 1 : -1) : 0,
              sameSideMultiPoint: false,
            };
            return res;
          }
        }
        return null;
      },
    };
  }

  public setGraphicStyle(style: GraphicStyle): void {
    this.currentStyle = style;
    this.loadedChunks.forEach((chunk) => {
      applyRealRoadWetnessMaterials(
        chunk.asphaltMat,
        chunk.dirtMat,
        this.currentWetness,
        style,
        chunk.gravelMat
      );
    });
  }

  public setShowPoiSigns(show: boolean): void {
    this.showPoiSigns = Boolean(show);
    this.loadedChunks.forEach((chunk) => {
      if (chunk.poiSignsGroup) chunk.poiSignsGroup.visible = this.showPoiSigns;
    });
  }

  public updateEnvironmentVisuals(
    env: EnvironmentConfig,
    surfaceWetness: number,
    lampsOnFactor?: number
  ): void {
    this.currentEnv = env;
    this.currentWetness = surfaceWetness;
    if (lampsOnFactor !== undefined) {
      this.currentLampsOnFactor = lampsOnFactor;
    }
    this.loadedChunks.forEach((chunk) => {
      applyRealRoadWetnessMaterials(
        chunk.asphaltMat,
        chunk.dirtMat,
        surfaceWetness,
        this.currentStyle,
        chunk.gravelMat
      );
      applyStreetLampLighting(chunk.streetLampRefs, this.currentLampsOnFactor);
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.initialized = false;
    this.clearAllChunks();
    if (this.seaPlaneMesh) {
      this.group.remove(this.seaPlaneMesh);
      this.seaPlaneMesh.geometry.dispose();
      (this.seaPlaneMesh.material as THREE.Material).dispose();
      this.seaPlaneMesh = null;
    }
  }

  // -------------------------------------------------------------------------
  // Internal Streaming & Tile Parsing
  // -------------------------------------------------------------------------

  private clearAllChunks(): void {
    this.loadedChunks.forEach((chunk) => {
      this.group.remove(chunk.group);
      disposeChunkResources(chunk);
    });
    this.loadedChunks.clear();
    this.loadingKeys.clear();
  }

  private evictFarChunks(centerX: number, centerY: number): void {
    const toRemove: string[] = [];
    this.loadedChunks.forEach((chunk, key) => {
      if (shouldUnloadChunk(centerX, centerY, chunk.data.coord.x, chunk.data.coord.y)) {
        toRemove.push(key);
      }
    });
    for (let i = 0; i < toRemove.length; i++) {
      const key = toRemove[i];
      const chunk = this.loadedChunks.get(key);
      if (!chunk) continue;
      this.group.remove(chunk.group);
      disposeChunkResources(chunk);
      this.loadedChunks.delete(key);
    }
  }

  private schedulePrefetchRing(center: FreeRoamChunkCoord): void {
    const desired = listDesiredChunkCoords(
      center.x,
      center.y,
      FREE_ROAM_PRELOAD_RADIUS,
      center.z
    );
    for (let i = 0; i < desired.length; i++) {
      const coord = desired[i];
      const key = tileKey(coord.z, coord.x, coord.y);
      if (this.loadedChunks.has(key) || this.loadingKeys.has(key)) continue;
      void this.loadChunk(coord);
    }
  }

  private ensureSeaPlane(): void {
    if (this.seaPlaneMesh) return;
    const seaGeo = new THREE.PlaneGeometry(14000, 14000);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = createRealSeaMaterial();
    const mesh = new THREE.Mesh(seaGeo, seaMat);
    mesh.position.y = FREE_ROAM_SEA_LEVEL_ASL_M - this.baseElevationM;
    mesh.name = 'free_roam_sea_plane';
    this.seaPlaneMesh = mesh;
    this.group.add(mesh);
  }

  private computeTileBoundsXZ(coord: FreeRoamChunkCoord): {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  } {
    const nw = tilePixelToLatLon(coord.x, coord.y, coord.z, 1, 0, 0);
    const se = tilePixelToLatLon(coord.x, coord.y, coord.z, 1, 1, 1);
    const pNW = latLonToLocalXZ(nw.lat, nw.lon, this.originLat, this.originLon);
    const pSE = latLonToLocalXZ(se.lat, se.lon, this.originLat, this.originLon);
    return {
      minX: Math.min(pNW.x, pSE.x),
      maxX: Math.max(pNW.x, pSE.x),
      minZ: Math.min(pNW.z, pSE.z),
      maxZ: Math.max(pNW.z, pSE.z),
    };
  }

  private localXZToLatLon(x: number, z: number): { lat: number; lon: number } {
    const metersPerDegLat = 111320;
    const metersPerDegLon = 111320 * Math.cos((this.originLat * Math.PI) / 180);
    return {
      lat: this.originLat - z / metersPerDegLat,
      lon: this.originLon + x / Math.max(1e-3, metersPerDegLon),
    };
  }

  private sampleChunkTerrainLocalY(
    elev: FreeRoamElevationGrid,
    x: number,
    z: number
  ): number {
    const u = (x - elev.minX) / Math.max(1e-3, elev.maxX - elev.minX);
    const v = (z - elev.minZ) / Math.max(1e-3, elev.maxZ - elev.minZ);
    return sampleBilinearElevationGrid(elev.heightsAslM, elev.size, u, v) - this.baseElevationM;
  }

  private sampleChunkRawLocalY(
    elev: FreeRoamElevationGrid,
    x: number,
    z: number
  ): number {
    const u = (x - elev.minX) / Math.max(1e-3, elev.maxX - elev.minX);
    const v = (z - elev.minZ) / Math.max(1e-3, elev.maxZ - elev.minZ);
    return sampleBilinearElevationGrid(elev.rawSmoothedAslM, elev.size, u, v) - this.baseElevationM;
  }

  private findChunkAtXZ(x: number, z: number): LoadedFreeRoamChunk | null {
    const iter = this.loadedChunks.values();
    let step = iter.next();
    while (!step.done) {
      const c = step.value;
      const e = c.data.elevation;
      if (x >= e.minX && x <= e.maxX && z >= e.minZ && z <= e.maxZ) {
        return c;
      }
      step = iter.next();
    }
    return null;
  }

  private findNearestLoadedChunk(x: number, z: number): LoadedFreeRoamChunk | null {
    let best: LoadedFreeRoamChunk | null = null;
    let bestDistSq = Infinity;
    this.loadedChunks.forEach((c) => {
      const e = c.data.elevation;
      const cx = Math.max(e.minX, Math.min(e.maxX, x));
      const cz = Math.max(e.minZ, Math.min(e.maxZ, z));
      const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    });
    return best;
  }

  private async fetchAndDecodeTerrainGrid(coord: FreeRoamChunkCoord): Promise<Float32Array> {
    const key = tileKey(coord.z, coord.x, coord.y);
    const size = FREE_ROAM_TERRAIN_GRID_SIZE;
    const cached = await this.cache.getTerrain(key);
    if (cached && cached.length === size * size) return cached;

    const url = TERRARIUM_TILE_URL.replace('{z}', String(coord.z))
      .replace('{x}', String(coord.x))
      .replace('{y}', String(coord.y));

    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      return new Float32Array(size * size);
    }

    const rawGrid = await new Promise<Float32Array>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(new Float32Array(size * size));
            return;
          }
          ctx.drawImage(img, 0, 0, size, size);
          const pixels = ctx.getImageData(0, 0, size, size).data;
          const out = new Float32Array(size * size);
          for (let i = 0; i < size * size; i++) {
            const p = i * 4;
            out[i] = decodeTerrariumHeightM(pixels[p], pixels[p + 1], pixels[p + 2]);
          }
          resolve(out);
        } catch {
          resolve(new Float32Array(size * size));
        }
      };
      img.onerror = () => resolve(new Float32Array(size * size));
      img.src = url;
    });

    // Strong multi-pass 5x5 Gaussian smoothing (3 passes) eliminates false city ripples
    const smoothed = smoothElevationGridGaussian5x5(rawGrid, size, 3);
    await this.cache.putTerrain(key, smoothed);
    return smoothed;
  }

  private async fetchVectorTileBuffer(coord: FreeRoamChunkCoord): Promise<ArrayBuffer | null> {
    const key = tileKey(coord.z, coord.x, coord.y);
    const cached = await this.cache.getVector(key);
    if (cached) return cached;

    try {
      const template = await this.getTileTemplate();
      const url = template
        .replace('{z}', String(coord.z))
        .replace('{x}', String(coord.x))
        .replace('{y}', String(coord.y));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await this.fetchImpl(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      await this.cache.putVector(key, buf);
      return buf;
    } catch {
      return null;
    }
  }

  private async loadChunk(
    coord: FreeRoamChunkCoord,
    preloadedGrid?: Float32Array
  ): Promise<void> {
    const key = tileKey(coord.z, coord.x, coord.y);
    if (this.loadedChunks.has(key) || this.loadingKeys.has(key)) return;
    this.loadingKeys.add(key);

    try {
      const [grid, vecBuf] = await Promise.all([
        preloadedGrid ? Promise.resolve(preloadedGrid) : this.fetchAndDecodeTerrainGrid(coord),
        this.fetchVectorTileBuffer(coord),
      ]);
      if (this.disposed) return;

      // Skip mounting if player already moved far away while loading
      if (
        this.currentCenterTile &&
        shouldUnloadChunk(
          this.currentCenterTile.x,
          this.currentCenterTile.y,
          coord.x,
          coord.y
        )
      ) {
        return;
      }

      const bounds = this.computeTileBoundsXZ(coord);
      const elev: FreeRoamElevationGrid = {
        size: FREE_ROAM_TERRAIN_GRID_SIZE,
        rawSmoothedAslM: grid,
        heightsAslM: grid,
        ...bounds,
      };

      const data = this.parseChunkData(key, coord, elev, vecBuf);
      const loaded = this.buildChunkSceneObjects(data);
      this.loadedChunks.set(key, loaded);
      this.group.add(loaded.group);
    } finally {
      this.loadingKeys.delete(key);
    }
  }

  private parseChunkData(
    key: string,
    coord: FreeRoamChunkCoord,
    elev: FreeRoamElevationGrid,
    vecBuf: ArrayBuffer | null
  ): FreeRoamChunkData {
    const roads: FreeRoamRoadSegment[] = [];
    const minorPaths: FreeRoamGpsMinorPath[] = [];
    const rawBuildings: RealWorldBuildingPolygon[] = [];
    const parks: FreeRoamGpsPolygon[] = [];
    const waterPolygons: FreeRoamGpsPolygon[] = [];
    const streetLabels: FreeRoamStreetLabel[] = [];
    const rawPois: RawPoiCandidate[] = [];
    let hasWater = false;
    let hasSea = false;

    if (vecBuf) {
      const vt = new VectorTile(new PbfReader(new Uint8Array(vecBuf)));

      // 1. Water polygons & sea check
      const waterLayer = vt.layers.water;
      if (waterLayer) {
        const extent = waterLayer.extent || 4096;
        for (let i = 0; i < waterLayer.length; i++) {
          const feat = waterLayer.feature(i);
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const wCls = typeof props.class === 'string' ? props.class.toLowerCase() : '';
          hasWater = true;
          if (/ocean|sea|bay|harbour|dock|coast/.test(wCls)) {
            hasSea = true;
          }
          if (feat.type === 3 && waterPolygons.length < 180) {
            const rings = feat.loadGeometry();
            for (let ri = 0; ri < rings.length; ri++) {
              const ring = rings[ri];
              if (!ring || ring.length < 3) continue;
              const pointsXZ: Array<{ x: number; z: number }> = [];
              let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
              for (let pi = 0; pi < ring.length; pi++) {
                const ll = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, ring[pi].x, ring[pi].y);
                const xz = latLonToLocalXZ(ll.lat, ll.lon, this.originLat, this.originLon);
                pointsXZ.push(xz);
                if (xz.x < pMinX) pMinX = xz.x;
                if (xz.x > pMaxX) pMaxX = xz.x;
                if (xz.z < pMinZ) pMinZ = xz.z;
                if (xz.z > pMaxZ) pMaxZ = xz.z;
              }
              waterPolygons.push({
                pointsXZ,
                minX: pMinX,
                maxX: pMaxX,
                minZ: pMinZ,
                maxZ: pMaxZ,
                kind: 'water',
              });
            }
          }
        }
      }

      // 1b. Parks & green spaces for GPS 2D navigator
      for (const layerName of ['park', 'landcover', 'landuse']) {
        const layer = vt.layers[layerName];
        if (!layer) continue;
        const extent = layer.extent || 4096;
        for (let i = 0; i < layer.length && parks.length < 220; i++) {
          const feat = layer.feature(i);
          if (feat.type !== 3) continue;
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const cls = typeof props.class === 'string' ? props.class.toLowerCase() : '';
          if (layerName !== 'park' && !PARK_LANDUSE_CLASSES.has(cls)) continue;
          const rings = feat.loadGeometry();
          for (let ri = 0; ri < rings.length && parks.length < 220; ri++) {
            const ring = rings[ri];
            if (!ring || ring.length < 3) continue;
            const pointsXZ: Array<{ x: number; z: number }> = [];
            let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
            for (let pi = 0; pi < ring.length; pi++) {
              const ll = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, ring[pi].x, ring[pi].y);
              const xz = latLonToLocalXZ(ll.lat, ll.lon, this.originLat, this.originLon);
              pointsXZ.push(xz);
              if (xz.x < pMinX) pMinX = xz.x;
              if (xz.x > pMaxX) pMaxX = xz.x;
              if (xz.z < pMinZ) pMinZ = xz.z;
              if (xz.z > pMaxZ) pMaxZ = xz.z;
            }
            parks.push({
              pointsXZ,
              minX: pMinX,
              maxX: pMaxX,
              minZ: pMinZ,
              maxZ: pMaxZ,
              kind: 'park',
            });
          }
        }
      }

      // 1c. Street names from transportation_name layer for GPS 2D navigator
      const tnLayer = vt.layers.transportation_name;
      if (tnLayer) {
        const extent = tnLayer.extent || 4096;
        for (let i = 0; i < tnLayer.length && streetLabels.length < 180; i++) {
          const feat = tnLayer.feature(i);
          if (feat.type !== 2) continue;
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const name =
            typeof props.name === 'string' && props.name.trim()
              ? props.name.trim()
              : typeof props['name:latin'] === 'string' && props['name:latin'].trim()
                ? props['name:latin'].trim()
                : '';
          if (name.length < 2) continue;
          const roadClass = typeof props.class === 'string' ? props.class.toLowerCase() : 'minor';
          if (
            roadClass === 'footway' ||
            roadClass === 'path' ||
            roadClass === 'steps' ||
            roadClass === 'cycleway' ||
            roadClass === 'rail'
          ) {
            continue;
          }
          const lines = feat.loadGeometry();
          const line = lines[0];
          if (!line || line.length < 2) continue;
          const midIdx = Math.floor(line.length * 0.5);
          const p0 = line[Math.max(0, midIdx - 1)];
          const p1 = line[Math.min(line.length - 1, midIdx)];
          const ll0 = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, p0.x, p0.y);
          const ll1 = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, p1.x, p1.y);
          const xz0 = latLonToLocalXZ(ll0.lat, ll0.lon, this.originLat, this.originLon);
          const xz1 = latLonToLocalXZ(ll1.lat, ll1.lon, this.originLat, this.originLon);
          const dx = xz1.x - xz0.x;
          const dz = xz1.z - xz0.z;
          const len = Math.hypot(dx, dz) || 1;
          streetLabels.push({
            name,
            x: (xz0.x + xz1.x) * 0.5,
            z: (xz0.z + xz1.z) * 0.5,
            dirX: dx / len,
            dirZ: dz / len,
            roadClass,
          });
        }
      }

      // 2. Drivable roads + minor non-drivable streets/alleys/plazas for GPS map completeness
      const transLayer = vt.layers.transportation;
      if (transLayer) {
        const extent = transLayer.extent || 4096;
        for (let i = 0; i < transLayer.length; i++) {
          const feat = transLayer.feature(i);
          if (feat.type !== 2) continue;
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const roadClass = typeof props.class === 'string' ? props.class.toLowerCase() : 'minor';
          const drivable = isDrivableFreeRoamRoad(props);
          const brunnel = typeof props.brunnel === 'string' ? props.brunnel.toLowerCase() : '';

          if (!drivable) {
            if (brunnel === 'tunnel' || GPS_EXCLUDED_PATH_CLASSES.has(roadClass)) continue;
            const minorLines = feat.loadGeometry();
            for (let li = 0; li < minorLines.length; li++) {
              const rawLine = minorLines[li];
              if (!rawLine || rawLine.length < 2) continue;
              const pointsXZ: Array<{ x: number; z: number }> = [];
              let minX = Infinity;
              let maxX = -Infinity;
              let minZ = Infinity;
              let maxZ = -Infinity;
              for (let pi = 0; pi < rawLine.length; pi++) {
                const p = rawLine[pi];
                const ll = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, p.x, p.y);
                const xz = latLonToLocalXZ(ll.lat, ll.lon, this.originLat, this.originLon);
                pointsXZ.push(xz);
                if (xz.x < minX) minX = xz.x;
                if (xz.x > maxX) maxX = xz.x;
                if (xz.z < minZ) minZ = xz.z;
                if (xz.z > maxZ) maxZ = xz.z;
              }
              minorPaths.push({ pointsXZ, roadClass, minX, maxX, minZ, maxZ });
            }
            continue;
          }

          const isBridge = isBridgeRoadFeature(props);
          const widthM = estimateFreeRoamRoadWidthM(roadClass);
          const surface = classifyFreeRoamRoadSurface(props);

          const lines = feat.loadGeometry();
          for (let li = 0; li < lines.length; li++) {
            const rawLine = lines[li];
            if (!rawLine || rawLine.length < 2) continue;
            const pointsXZ: Array<{ x: number; z: number }> = [];
            let minX = Infinity;
            let maxX = -Infinity;
            let minZ = Infinity;
            let maxZ = -Infinity;
            for (let pi = 0; pi < rawLine.length; pi++) {
              const p = rawLine[pi];
              const ll = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, p.x, p.y);
              const xz = latLonToLocalXZ(ll.lat, ll.lon, this.originLat, this.originLon);
              pointsXZ.push(xz);
              if (xz.x < minX) minX = xz.x;
              if (xz.x > maxX) maxX = xz.x;
              if (xz.z < minZ) minZ = xz.z;
              if (xz.z > maxZ) maxZ = xz.z;
            }
            // Subdivide long non-bridge segments every ~12m so roads hug rolling hills smoothly
            const densePts = isBridge ? pointsXZ : subdividePolylineXZ(pointsXZ, 12.0);
            // Anchor roads on raw multi-pass smoothed terrain BEFORE carving
            const elevationsY = isBridge
              ? computeBridgeLinearElevations(
                  densePts,
                  this.sampleChunkRawLocalY(elev, densePts[0].x, densePts[0].z),
                  this.sampleChunkRawLocalY(
                    elev,
                    densePts[densePts.length - 1].x,
                    densePts[densePts.length - 1].z
                  )
                )
              : densePts.map((pt) => this.sampleChunkRawLocalY(elev, pt.x, pt.z));

            roads.push({
              id: `fr_r_${coord.x}_${coord.y}_${i}_${li}`,
              roadClass,
              surface,
              widthM,
              isBridge,
              pointsXZ: densePts,
              elevationsY,
              minX,
              maxX,
              minZ,
              maxZ,
            });
          }
        }
      }

      // 2b. Raise bridges/overpasses smoothly (+5.0m clearance, ~45m approach ramps) over crossed roads
      applyBridgeOverpassRamps(roads);

      // 2c. Carve terrain vertices beneath & around every non-bridge road (halfW + 6m, >= 0.42m below)
      //     so grass/hillside chords NEVER bury the asphalt, while keeping rawSmoothedAslM untouched
      //     for buildings, POIs, and bridge piers!
      elev.heightsAslM = carveTerrainGridForRoads(
        elev.rawSmoothedAslM,
        elev.size,
        elev.minX,
        elev.maxX,
        elev.minZ,
        elev.maxZ,
        roads,
        this.baseElevationM
      );

      // 3. Buildings (with shared Art of Rally classification, tags, & arch clearance)
      for (const layerName of ['building', 'building:part']) {
        const layer = vt.layers[layerName];
        if (!layer) continue;
        const extent = layer.extent || 4096;
        for (let i = 0; i < layer.length; i++) {
          const feat = layer.feature(i);
          if (feat.type !== 3) continue;
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const hide3d = props.hide_3d === true || props.hide_3d === 1 || props.hide_3d === 'true';
          const isPart =
            layerName === 'building:part' ||
            Boolean(props['building:part']) ||
            Boolean(props.part) ||
            Number(props.render_min_height ?? props.min_height ?? 0) > 0;
          if (hide3d && !isPart) continue;

          const rings = feat.loadGeometry();
          if (!rings || rings.length === 0) continue;

          const rawHeight = Number(props.render_height ?? props.height ?? 9);
          const rawMinHeight = Number(props.render_min_height ?? props.min_height ?? 0);
          // Skip malformed building parts whose base lies at or above their top (prevents floating stubs)
          if (
            isPart &&
            Number.isFinite(rawHeight) &&
            Number.isFinite(rawMinHeight) &&
            rawMinHeight >= rawHeight - 0.5
          ) {
            continue;
          }
          const heightM = Math.max(3, Math.min(180, Number.isFinite(rawHeight) ? rawHeight : 9));
          const minHeightM = Math.max(
            0,
            Math.min(heightM - 1, Number.isFinite(rawMinHeight) ? rawMinHeight : 0)
          );
          const color =
            typeof props.colour === 'string' && props.colour.trim()
              ? props.colour.trim()
              : typeof props.color === 'string' && props.color.trim()
                ? props.color.trim()
                : undefined;
          const bName =
            typeof props.name === 'string' && props.name.trim() ? props.name.trim() : undefined;
          const osmKindParts: string[] = [];
          for (const k of ['class', 'subclass', 'building', 'historic', 'amenity']) {
            const v = props[k];
            if (typeof v === 'string' && v.trim()) osmKindParts.push(v.trim());
          }
          const osmKind = osmKindParts.length > 0 ? osmKindParts.join(' ') : undefined;

          for (let rIdx = 0; rIdx < rings.length; rIdx++) {
            const outerRing = rings[rIdx];
            if (!outerRing || outerRing.length < 3) continue;
            if (rings.length > 1) {
              let area2 = 0;
              for (let a = 0; a < outerRing.length; a++) {
                const p0 = outerRing[a];
                const p1 = outerRing[(a + 1) % outerRing.length];
                area2 += p0.x * p1.y - p1.x * p0.y;
              }
              if (area2 <= 0) continue;
            }
            const pointsXZ: Array<{ x: number; z: number }> = [];
            const pointsLatLon: Array<{ lat: number; lon: number }> = [];
            let sumX = 0;
            let sumZ = 0;
            for (let pIdx = 0; pIdx < outerRing.length; pIdx++) {
              const pt = outerRing[pIdx];
              const ll = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, pt.x, pt.y);
              const xz = latLonToLocalXZ(ll.lat, ll.lon, this.originLat, this.originLon);
              pointsLatLon.push(ll);
              pointsXZ.push(xz);
              sumX += xz.x;
              sumZ += xz.z;
            }
            rawBuildings.push({
              id: `fr_b_${coord.x}_${coord.y}_${i}_${rIdx}`,
              pointsXZ,
              pointsLatLon,
              centroidX: sumX / pointsXZ.length,
              centroidZ: sumZ / pointsXZ.length,
              heightM,
              minHeightM,
              color,
              isPart,
              name: bName,
              osmKind,
            });
          }
        }
      }

      // 4. POIs for shared ultra-lightweight atlas signs
      const poiLayer = vt.layers.poi;
      if (poiLayer) {
        const extent = poiLayer.extent || 4096;
        for (let i = 0; i < poiLayer.length; i++) {
          const feat = poiLayer.feature(i);
          if (feat.type !== 1) continue;
          const props = (feat.properties ?? {}) as Record<string, unknown>;
          const poiName = typeof props.name === 'string' ? props.name.trim() : '';
          if (poiName.length < 2) continue;
          const pts = feat.loadGeometry();
          if (!pts || pts.length === 0 || pts[0].length === 0) continue;
          const p = pts[0][0];
          const ll = tilePixelToLatLon(coord.x, coord.y, coord.z, extent, p.x, p.y);
          const xz = latLonToLocalXZ(ll.lat, ll.lon, this.originLat, this.originLon);
          rawPois.push({
            id: `fr_poi_${coord.x}_${coord.y}_${i}`,
            name: poiName,
            className: typeof props.class === 'string' ? props.class : undefined,
            subclass: typeof props.subclass === 'string' ? props.subclass : undefined,
            x: xz.x,
            z: xz.z,
          });
        }
      }
    }

    // Compile buildings anchored on rawSmoothedAslM (zero sinking into road trenches!),
    // shared Art of Rally classification, and +4.8m arch clearance over roads
    const buildings: CompiledBuildingCollider[] = [];
    for (let i = 0; i < rawBuildings.length; i++) {
      const rb = rawBuildings[i];
      if (rb.pointsXZ.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let sumX = 0;
      let sumZ = 0;
      for (let k = 0; k < rb.pointsXZ.length; k++) {
        const p = rb.pointsXZ[k];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
        sumX += p.x;
        sumZ += p.z;
      }
      const cx = sumX / rb.pointsXZ.length;
      const cz = sumZ / rb.pointsXZ.length;
      const groundY = this.sampleChunkRawLocalY(elev, cx, cz);
      const baseCollider: CompiledBuildingCollider = {
        id: rb.id,
        polygon: rb.pointsXZ,
        centroidX: cx,
        centroidZ: cz,
        minX,
        maxX,
        minZ,
        maxZ,
        groundY,
        minY: groundY + rb.minHeightM,
        maxY: groundY + rb.heightM,
        heightM: rb.heightM,
        minHeightM: rb.minHeightM,
        color: rb.color,
        isPart: rb.isPart,
        name: rb.name,
        osmKind: rb.osmKind,
      };
      const cls = ensureBuildingClassification(baseCollider);
      baseCollider.buildingCategory = cls.buildingCategory;
      baseCollider.roofStyle = cls.roofStyle;
      baseCollider.isChurchLike = cls.isChurchLike;
      baseCollider.isTrueMonument = cls.isTrueMonument;
      baseCollider.chimneyCount = cls.chimneyCount;
      buildings.push(adjustArchBuildingMinHeight(baseCollider, roads, FREE_ROAM_ARCH_CLEARANCE_M));
    }

    return {
      key,
      coord,
      elevation: elev,
      roads,
      minorPaths,
      buildings,
      parks,
      waterPolygons,
      streetLabels,
      hasWater,
      hasSea,
      rawPois,
    };
  }

  private buildChunkSceneObjects(data: FreeRoamChunkData): LoadedFreeRoamChunk {
    const group = new THREE.Group();
    group.name = `free_roam_chunk_${data.key}`;
    const disposableTextures: THREE.Texture[] = [];
    const animatedCallbacks: Array<(elapsedSec: number) => void> = [];

    // 1. Continuous terrain mesh
    group.add(buildFreeRoamTerrainMesh(data, this.baseElevationM, this.maxAnisotropy));

    // 2. Shared asphalt & dirt road decks (exact 0.000m match) + tight stone embankment skirts
    let asphaltMat: THREE.MeshStandardMaterial | null = null;
    let dirtMat: THREE.MeshStandardMaterial | null = null;
    let gravelMat: THREE.MeshStandardMaterial | null = null;
    const asphaltRes = buildFreeRoamRoadRibbonGeometry(data.roads, 'dry_asphalt');
    if (asphaltRes.deck) {
      asphaltMat = createRealAsphaltMaterial(this.maxAnisotropy, this.currentStyle);
      asphaltMat.polygonOffset = true;
      asphaltMat.polygonOffsetFactor = -2;
      asphaltMat.polygonOffsetUnits = -2;
      const mesh = new THREE.Mesh(asphaltRes.deck, asphaltMat);
      mesh.receiveShadow = true;
      group.add(mesh);

      // 2a. Dashed white centerline strictly on wide asphalt roads (>= 6.4m), never dirt/alleys
      const clPos: number[] = [];
      const clNorm: number[] = [];
      const clIdx: number[] = [];
      for (let ri = 0; ri < data.roads.length; ri++) {
        const road = data.roads[ri];
        if (road.surface !== 'dry_asphalt' || road.widthM < 6.4 || road.pointsXZ.length < 2) {
          continue;
        }
        appendDashedCenterLineQuads(
          road.pointsXZ.map((pt, idx) => ({
            x: pt.x,
            y: road.elevationsY[idx] ?? 0,
            z: pt.z,
            widthM: road.widthM,
            surface: road.surface,
          })),
          'free_roam',
          clPos,
          clNorm,
          clIdx,
          { yOffsetM: 0.024, endpointMarginM: 2.5 }
        );
      }
      if (clIdx.length > 0) {
        const clGeo = new THREE.BufferGeometry();
        clGeo.setAttribute('position', new THREE.Float32BufferAttribute(clPos, 3));
        clGeo.setAttribute('normal', new THREE.Float32BufferAttribute(clNorm, 3));
        clGeo.setIndex(clIdx);
        const clMesh = new THREE.Mesh(clGeo, createRoadCenterLineMaterial(-4));
        clMesh.name = 'free_roam_center_line';
        clMesh.receiveShadow = true;
        group.add(clMesh);
      }
    }
    const dirtRes = buildFreeRoamRoadRibbonGeometry(data.roads, 'dirt_mud');
    if (dirtRes.deck) {
      dirtMat = createRealDirtMaterial(this.maxAnisotropy, this.currentStyle);
      dirtMat.polygonOffset = true;
      dirtMat.polygonOffsetFactor = -2;
      dirtMat.polygonOffsetUnits = -2;
      const mesh = new THREE.Mesh(dirtRes.deck, dirtMat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const gravelRes = buildFreeRoamRoadRibbonGeometry(data.roads, 'gravel');
    if (gravelRes.deck) {
      gravelMat = createRealGravelMaterial(this.maxAnisotropy, this.currentStyle);
      gravelMat.polygonOffset = true;
      gravelMat.polygonOffsetFactor = -2;
      gravelMat.polygonOffsetUnits = -2;
      const mesh = new THREE.Mesh(gravelRes.deck, gravelMat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (asphaltRes.skirts || dirtRes.skirts || gravelRes.skirts) {
      const skirtParts: THREE.BufferGeometry[] = [];
      if (asphaltRes.skirts) skirtParts.push(asphaltRes.skirts);
      if (dirtRes.skirts) skirtParts.push(dirtRes.skirts);
      if (gravelRes.skirts) skirtParts.push(gravelRes.skirts);
      const mergedSkirts = mergeSimpleBufferGeometries(skirtParts);
      for (const s of skirtParts) s.dispose();
      if (mergedSkirts) {
        const skirtMat = new THREE.MeshStandardMaterial({
          color: 0x595f56, // neutral stone-earth road base blending across grass and alpine snow
          roughness: 0.94,
          metalness: 0.02,
          side: THREE.DoubleSide,
        });
        const skirtMesh = new THREE.Mesh(mergedSkirts, skirtMat);
        skirtMesh.receiveShadow = true;
        group.add(skirtMesh);
      }
    }

    // 2b. True 3D concrete bridge underside slabs, guardrails/parapets & deep piers
    const bridgeMesh = buildFreeRoamBridgeStructures(
      data.roads,
      (x, z) => this.sampleChunkRawLocalY(data.elevation, x, z),
      this.isSoftwareGl
    );
    if (bridgeMesh) {
      group.add(bridgeMesh);
    }

    // 3. Shared Art of Rally buildings + Maquette Solare monuments + coral diamonds
    const buildingObjs = buildArtOfRallyBuildingMeshes({
      buildings: data.buildings,
      maxAnisotropy: this.maxAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
      mergeGeometries: mergeSimpleBufferGeometries,
      onDisposableTexture: (tex) => disposableTextures.push(tex),
      onAnimatedUpdate: (fn) => animatedCallbacks.push(fn),
    });
    for (let i = 0; i < buildingObjs.length; i++) {
      group.add(buildingObjs[i]);
    }

    // 4. Shared ultra-lightweight POI signs atlas (filtered strictly against chunk road segments)
    let poiSignsGroup: THREE.Group | null = null;
    if (data.rawPois.length > 0 && data.roads.length > 0) {
      const selected: RealWorldRoadPoi[] = [];
      const seenNames = new Set<string>();
      const minSpacingSq = 12 * 12;
      const maxEdgeSq = POI_MAX_ROAD_EDGE_DIST_M * POI_MAX_ROAD_EDGE_DIST_M;
      for (let i = 0; i < data.rawPois.length && selected.length < 48; i++) {
        const cand = data.rawPois[i];
        const category = classifyRoadPoiCategory(cand);
        if (!category) continue;
        const normName = cand.name.toLowerCase().trim();
        if (seenNames.has(normName)) continue;

        let bestEdgeDist = Infinity;
        for (let ri = 0; ri < data.roads.length; ri++) {
          const r = data.roads[ri];
          const maxPad = POI_MAX_ROAD_EDGE_DIST_M + r.widthM * 0.5;
          if (
            cand.x < r.minX - maxPad ||
            cand.x > r.maxX + maxPad ||
            cand.z < r.minZ - maxPad ||
            cand.z > r.maxZ + maxPad
          ) {
            continue;
          }
          for (let si = 0; si < r.pointsXZ.length - 1; si++) {
            const dSq = pointToSegmentDistSqXZ(
              cand.x,
              cand.z,
              r.pointsXZ[si].x,
              r.pointsXZ[si].z,
              r.pointsXZ[si + 1].x,
              r.pointsXZ[si + 1].z
            );
            const effEdge = Math.max(0, Math.sqrt(dSq) - r.widthM * 0.5);
            if (effEdge < bestEdgeDist) {
              bestEdgeDist = effEdge;
            }
          }
        }
        if (bestEdgeDist * bestEdgeDist > maxEdgeSq) continue;

        let tooClose = false;
        for (let si = 0; si < selected.length; si++) {
          const dx = selected[si].x - cand.x;
          const dz = selected[si].z - cand.z;
          if (dx * dx + dz * dz < minSpacingSq) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        seenNames.add(normName);
        selected.push({
          id: cand.id,
          name: cand.name,
          category,
          x: cand.x,
          z: cand.z,
          distanceToRoadM: bestEdgeDist,
        });
      }

      if (selected.length > 0) {
        const placements: PoiSignPlacement[] = selected.map((poi, idx) => {
          const gy = this.sampleChunkRawLocalY(data.elevation, poi.x, poi.z);
          // Orient POI sign cleanly toward the nearest road segment
          let yawRad = 0;
          let bestSq = Infinity;
          for (let ri = 0; ri < data.roads.length; ri++) {
            const r = data.roads[ri];
            const pts = r.pointsXZ;
            for (let si = 0; si < pts.length - 1; si++) {
              const a = pts[si];
              const b = pts[si + 1];
              const abx = b.x - a.x;
              const abz = b.z - a.z;
              const lenSq = abx * abx + abz * abz;
              const t =
                lenSq > 1e-6
                  ? Math.max(0, Math.min(1, ((poi.x - a.x) * abx + (poi.z - a.z) * abz) / lenSq))
                  : 0;
              const cx = a.x + abx * t;
              const cz = a.z + abz * t;
              const dSq = (poi.x - cx) * (poi.x - cx) + (poi.z - cz) * (poi.z - cz);
              if (dSq < bestSq) {
                bestSq = dSq;
                yawRad = Math.atan2(cx - poi.x, cz - poi.z);
              }
            }
          }
          return {
            poi,
            slotIndex: idx,
            x: poi.x,
            y: gy + POI_SIGN_HEIGHT_M,
            z: poi.z,
            groundY: gy,
            yawRad,
            mountedOnBuilding: false,
            widthM: 3.1,
            heightM: 0.56,
          };
        });
        poiSignsGroup = buildPoiSignsFromPlacements(placements, this.maxAnisotropy, (tex) =>
          disposableTextures.push(tex)
        );
        if (poiSignsGroup) {
          poiSignsGroup.visible = this.showPoiSigns;
          group.add(poiSignsGroup);
        }
      }
    }

    // 5. Shared roadside urban streetlamps
    let streetLampRefs: StreetLampRigRefs | null = null;
    const lampSpots: StreetLampSpot[] = [];
    const maxLamps = this.isSoftwareGl ? 60 : 120;
    for (let i = 0; i < data.roads.length && lampSpots.length < maxLamps; i++) {
      const r = data.roads[i];
      if (r.surface !== 'dry_asphalt' || r.roadClass === 'motorway' || r.roadClass === 'track') {
        continue;
      }
      for (let s = 0; s < r.pointsXZ.length - 1 && lampSpots.length < maxLamps; s += 2) {
        const a = r.pointsXZ[s];
        const b = r.pointsXZ[s + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 12) continue;
        const nx = -dz / len;
        const nz = dx / len;
        const side = (s + i) % 2 === 0 ? 1 : -1;
        const off = r.widthM * 0.5 + 1.6;
        const lx = a.x + nx * side * off;
        const lz = a.z + nz * side * off;
        const ly = r.elevationsY[s];
        lampSpots.push({
          x: lx,
          y: ly,
          z: lz,
          yaw: Math.atan2(-nx * side, -nz * side),
          poolX: a.x,
          poolZ: a.z,
        });
      }
    }
    if (lampSpots.length > 0) {
      const lampObjs = buildStreetLampsFromSpots(
        lampSpots,
        this.isSoftwareGl,
        (refs) => {
          streetLampRefs = refs;
        },
        (tex) => disposableTextures.push(tex)
      );
      for (let i = 0; i < lampObjs.length; i++) {
        group.add(lampObjs[i]);
      }
    }

    // 6. Shared altitude- & climate-based vegetation (InstancedMesh)
    const isWinter = this.currentEnv.weather === 'snow' || this.currentEnv.temperatureC < 2;
    const vegPlacements: AltitudeTreePlacement[] = [];
    const maxTrees = this.isSoftwareGl ? 90 : 180;
    const { minX, maxX, minZ, maxZ } = data.elevation;
    for (let i = 0; i < maxTrees; i++) {
      const rx = minX + hash2D(i * 1.37 + data.coord.x, data.coord.y * 3.11) * (maxX - minX);
      const rz = minZ + hash2D(data.coord.x * 2.71, i * 1.91 + data.coord.y) * (maxZ - minZ);
      const y = this.sampleChunkTerrainLocalY(data.elevation, rx, rz);
      const asl = y + this.baseElevationM;
      if (data.hasSea && asl <= 0.8) continue;

      // Reject inside buildings
      let blocked = false;
      for (let bi = 0; bi < data.buildings.length; bi++) {
        const b = data.buildings[bi];
        if (rx >= b.minX - 2 && rx <= b.maxX + 2 && rz >= b.minZ - 2 && rz <= b.maxZ + 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Reject inside road corridors & carved skirts
      for (let ri = 0; ri < data.roads.length; ri++) {
        const r = data.roads[ri];
        const pad = r.widthM * 0.5 + FREE_ROAM_ROAD_CARVE_PAD_M + 0.5;
        if (rx < r.minX - pad || rx > r.maxX + pad || rz < r.minZ - pad || rz > r.maxZ + pad) {
          continue;
        }
        for (let si = 0; si < r.pointsXZ.length - 1; si++) {
          if (
            pointToSegmentDistSqXZ(
              rx,
              rz,
              r.pointsXZ[si].x,
              r.pointsXZ[si].z,
              r.pointsXZ[si + 1].x,
              r.pointsXZ[si + 1].z
            ) <
            pad * pad
          ) {
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (blocked) continue;

      const seed = hash2D(rx, rz);
      vegPlacements.push({
        archetype: selectAltitudeTreeArchetype(asl, seed, isWinter),
        x: rx,
        y,
        z: rz,
        scale: 0.78 + seed * 0.62,
        yaw: seed * Math.PI * 2,
        shade: 0.85 + seed * 0.25,
      });
    }
    const vegObjs = buildAltitudeVegetationFromPlacements(vegPlacements, isWinter);
    for (let i = 0; i < vegObjs.length; i++) {
      group.add(vegObjs[i]);
    }

    // Apply current weather/lighting state
    applyRealRoadWetnessMaterials(asphaltMat, dirtMat, this.currentWetness, this.currentStyle, gravelMat);
    applyStreetLampLighting(streetLampRefs, this.currentLampsOnFactor);

    return {
      data,
      group,
      asphaltMat,
      dirtMat,
      gravelMat,
      streetLampRefs,
      poiSignsGroup,
      animatedCallbacks,
      disposableTextures,
    };
  }
}
