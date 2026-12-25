import {
  PROVING_GROUND_HALF_SIZE,
  SURFACE_CATALOG,
  getTerrainSampleAt,
  type ProvingGroundConfig,
  type TerrainSample,
} from '../physics/surfaces';
import type { CustomHorizontalCollider } from '../physics/vehiclePhysics';
import {
  convertSplineToTrackBlocks,
  sampleCatmullRomCurve,
  type FreeDrawNode,
} from './freeDrawSpline';
import {
  evaluateTrackBarrierHullCollision,
  getTrackTerrainSampleAt,
  localPointToWorld,
  type CustomTrack,
  type TrackBlock,
  type TrackSceneryItem,
} from './trackModel';

export const CONNECTED_TEST_TRACK_ID = 'preset_connected_test_track';
export const TOP_GEAR_TRACK_ID = 'preset_top_gear_dunsfold';

/**
 * Shared geometry describing the asphalt feeder road linking the Proving Ground
 * dry-asphalt lane directly to the Connected Test Track's 900m main straight.
 */
export const TEST_TRACK_FEEDER = {
  /** Center Z of the feeder corridor (m) */
  centerZ: 14,
  /** Half-width of the asphalt feeder corridor (m) -> 16m wide road */
  halfWidthM: 8,
  /** Starts right inside the central dry-asphalt zone */
  startX: 16,
  /** East boundary of the 360x360m Proving Ground (overhead entry portal sits here) */
  portalX: PROVING_GROUND_HALF_SIZE,
  /** Joins cleanly onto the 900m straight at x = 240 */
  endX: 248,
  /** Doorway opening half-width along Z through the east perimeter cones */
  doorwayHalfSpanM: 12,
  /** Hysteresis threshold for activating the lap timer after entering through the portal */
  enterLapTimerX: PROVING_GROUND_HALF_SIZE + 8,
  /** Hysteresis threshold for discretely hiding the lap timer when returning onto the Piazzale */
  exitLapTimerX: PROVING_GROUND_HALF_SIZE - 10,
} as const;

interface NamedWaypoint {
  u: number;
  v: number;
  y?: number;
  sectorName: string;
}

/**
 * Assigns each block in a spline-generated track the nearest sector/corner name
 * based on normalized lap fraction, so HUD streetName readouts stay crisp and accurate.
 */
function assignSectorNamesByWaypoints(
  blocks: TrackBlock[],
  waypoints: Array<{ x: number; z: number; sectorName: string }>
): TrackBlock[] {
  if (blocks.length === 0 || waypoints.length === 0) return blocks;
  return blocks.map((b) => {
    const mid = localPointToWorld(b, 0, 0, 0);
    let bestName = waypoints[0].sectorName;
    let bestDistSq = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      const dx = mid.wx - wp.x;
      const dz = mid.wz - wp.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestName = wp.sectorName;
      }
    }
    return {
      ...b,
      streetName: bestName,
    };
  });
}

// ============================================================================
// 1. PISTA TEST COMPLETA (Connessa al Piazzale di Prova + Preset)
// ============================================================================

const CONNECTED_TEST_RAW_NODES: Array<{
  x: number;
  z: number;
  y?: number;
  sectorName: string;
}> = [
  // Start / Finish placed beside the East asphalt feeder entrance (x = 240, heading North -Z)
  { x: 240, z: 14, sectorName: 'Rettilineo 900m · Start' },
  { x: 240, z: -140, sectorName: 'Rettilineo 900m' },
  { x: 240, z: -300, sectorName: 'Rettilineo 900m' },
  { x: 240, z: -460, sectorName: 'Staccata Rettilineo 900m' },

  // Curvone veloce in appoggio (high-speed sweeping right-hander, R ~ 105m)
  { x: 262, z: -535, sectorName: 'Curvone Veloce' },
  { x: 332, z: -582, sectorName: 'Curvone Veloce' },
  { x: 422, z: -574, sectorName: 'Curvone Veloce' },
  { x: 496, z: -522, sectorName: 'Curvone Veloce' },

  // Breve rettilineo nord -> Curva secca a 90° (hard braking right-angle corner)
  { x: 565, z: -480, sectorName: 'Staccata Curva 90°' },
  { x: 642, z: -475, sectorName: 'Curva 90°' },
  { x: 668, z: -440, sectorName: 'Curva 90°' },
  { x: 668, z: -365, sectorName: 'Uscita Curva 90°' },

  // Doppia chicane veloce sinistra-destra
  { x: 665, z: -292, sectorName: 'Doppia Chicane' },
  { x: 618, z: -242, sectorName: 'Doppia Chicane' },
  { x: 672, z: -186, sectorName: 'Doppia Chicane' },
  { x: 622, z: -130, sectorName: 'Doppia Chicane' },
  { x: 664, z: -68, sectorName: 'Doppia Chicane' },

  // Tornante lento a 180° (tight slow hairpin pushing east then looping back west)
  { x: 672, z: 10, sectorName: 'Staccata Tornante' },
  { x: 716, z: 54, sectorName: 'Tornante 180°' },
  { x: 696, z: 98, sectorName: 'Tornante 180°' },
  { x: 646, z: 92, sectorName: 'Tornante 180°' },
  { x: 586, z: 78, sectorName: 'Uscita Tornante' },

  // Curva a raggio variabile che stringe (wide entry tightening steadily toward exit)
  { x: 530, z: 112, sectorName: 'Curva a Stringere' },
  { x: 506, z: 185, sectorName: 'Curva a Stringere' },
  { x: 528, z: 274, sectorName: 'Curva a Stringere' },
  { x: 508, z: 356, sectorName: 'Curva a Stringere' },
  { x: 454, z: 404, sectorName: 'Curva a Stringere' },
  { x: 392, z: 422, sectorName: 'Curva a Stringere' },

  // Tratto dossi dolci per le sospensioni (smooth analytical undulations <= 0.26m)
  { x: 352, z: 432, y: 0.0, sectorName: 'Dossi Sospensioni' },
  { x: 320, z: 444, y: 0.22, sectorName: 'Dossi Sospensioni' },
  { x: 294, z: 452, y: 0.0, sectorName: 'Dossi Sospensioni' },
  { x: 272, z: 458, y: 0.24, sectorName: 'Dossi Sospensioni' },
  { x: 254, z: 454, y: 0.0, sectorName: 'Dossi Sospensioni' },

  // Ritorno pulito sul rettilineo principale da 900m (z = +440 -> -460 = 900m!)
  { x: 240, z: 435, sectorName: 'Rettilineo 900m' },
  { x: 240, z: 320, sectorName: 'Rettilineo 900m' },
  { x: 240, z: 170, sectorName: 'Rettilineo 900m' },
];

function buildConnectedTestTrack(): CustomTrack {
  const nodes: FreeDrawNode[] = CONNECTED_TEST_RAW_NODES.map((n, idx) => ({
    id: `ct_n_${idx}`,
    x: n.x,
    y: n.y ?? 0,
    z: n.z,
  }));

  const rawBlocks = convertSplineToTrackBlocks({
    nodes,
    closed: true,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    roadWidthM: 18,
    barrierOverride: 'circuit',
    targetSegmentLenM: 28,
  });

  // Ensure exact Start block at index 0 sits at y=0 and carries streetName per sector
  const blocks = assignSectorNamesByWaypoints(
    rawBlocks.map((b, idx) => ({
      ...b,
      id: `ct_seg_${idx}`,
      hasCurbs: true,
      ...(idx === 0 ? { isStart: true } : {}),
    })),
    CONNECTED_TEST_RAW_NODES
  );

  // Give the suspension bumps section a gentle visual height without adding elevated viaduct walls
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.streetName === 'Dossi Sospensioni') {
      b.barrierOverride = 'off';
      b.hasCurbs = true;
    }
    // Keep the feeder merge window on the west edge of the 900m straight completely open
    const mid = localPointToWorld(b, 0, 0, 0);
    if (
      Math.abs(mid.wx - 240) < 12 &&
      mid.wz >= TEST_TRACK_FEEDER.centerZ - TEST_TRACK_FEEDER.doorwayHalfSpanM &&
      mid.wz <= TEST_TRACK_FEEDER.centerZ + TEST_TRACK_FEEDER.doorwayHalfSpanM
    ) {
      b.barrierOverride = 'off';
    }
  }

  const scenery: TrackSceneryItem[] = [
    { id: 'ct_pit', type: 'pit_garage', x: 266, z: -22, yawRad: Math.PI * 0.5, scale: 1.1 },
    { id: 'ct_stand', type: 'grandstand', x: 268, z: -56, yawRad: Math.PI * 0.5, scale: 1.05 },
    { id: 'ct_lamp1', type: 'streetlamp', x: 256, z: -120, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'ct_lamp2', type: 'streetlamp', x: 256, z: -260, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'ct_lamp3', type: 'streetlamp', x: 256, z: -400, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'ct_grove1', type: 'pine_grove', x: 420, z: -220, yawRad: 0.4, scale: 1.25 },
    { id: 'ct_grove2', type: 'pine_grove', x: 380, z: 180, yawRad: 1.1, scale: 1.2 },
    { id: 'ct_pond1', type: 'lake_pond', x: 410, z: -30, yawRad: 0.2, scale: 1.3 },
  ];

  return {
    id: CONNECTED_TEST_TRACK_ID,
    name: 'Pista Test Completa',
    updatedAt: 1730000004000,
    roadWidthM: 18,
    biome: 'green_plains',
    barrierMode: 'circuit',
    blocks,
    scenery,
  };
}

export const PRESET_CONNECTED_TEST_TRACK: CustomTrack = buildConnectedTestTrack();

// ============================================================================
// 2. TOP GEAR TEST TRACK — DUNSFOLD AERODROME (2,820 m reali, 100% piatta)
// Tracciato ricavato proporzionalmente dalle due immagini allegate (800×485)
// ============================================================================

const TOP_GEAR_IMAGE_ASPECT = 800 / 485;

/**
 * Exact normalized (u, v) coordinates traced from the Dunsfold Aerodrome map
 * (u: 0=West .. 1=East, v: 0=North .. 1=South).
 * Order matches the yellow direction arrows:
 * Start/Finish -> Crooner Curve -> Wilson -> (cross) -> Chicago -> Hammerhead
 * -> Follow-Through -> (cross) -> Bentley -> Bacharach -> Gambon.
 */
const TOP_GEAR_RAW_WAYPOINTS: NamedWaypoint[] = [
  // Start / Finish on north perimeter heading West-South-West
  { u: 0.855, v: 0.075, sectorName: 'Start / Finish' },
  { u: 0.785, v: 0.112, sectorName: 'Start / Finish' },

  // Crooner Curve (gentle left-then-right S-bend past the northern hangars)
  { u: 0.715, v: 0.150, sectorName: 'Crooner Curve' },
  { u: 0.618, v: 0.194, sectorName: 'Crooner Curve' },
  { u: 0.515, v: 0.190, sectorName: 'Crooner Curve' },

  // Wilson (left turn sweeping onto the NW-SE diagonal runway)
  { u: 0.435, v: 0.205, sectorName: 'Wilson' },
  { u: 0.382, v: 0.244, sectorName: 'Wilson' },
  { u: 0.342, v: 0.308, sectorName: 'Wilson' },
  { u: 0.342, v: 0.372, sectorName: 'Wilson' },
  { u: 0.388, v: 0.448, sectorName: 'Wilson' },

  // Diagonal runway SE toward the central X intersection
  { u: 0.445, v: 0.496, sectorName: 'Chicago' },
  { u: 0.502, v: 0.498, sectorName: 'Chicago' },

  // Chicago (sweeping right-hand bend onto the main SW-NE runway)
  { u: 0.556, v: 0.524, sectorName: 'Chicago' },
  { u: 0.562, v: 0.572, sectorName: 'Chicago' },
  { u: 0.524, v: 0.628, sectorName: 'Chicago' },
  { u: 0.448, v: 0.678, sectorName: 'Chicago' },

  // Main Runway 07/25 heading WSW toward Hammerhead
  { u: 0.340, v: 0.738, sectorName: 'Chicago' },
  { u: 0.230, v: 0.794, sectorName: 'Hammerhead' },

  // Hammerhead (tight left flick -> right hairpin loop around SW apron)
  { u: 0.156, v: 0.828, sectorName: 'Hammerhead' },
  { u: 0.125, v: 0.858, sectorName: 'Hammerhead' },
  { u: 0.122, v: 0.902, sectorName: 'Hammerhead' },
  { u: 0.088, v: 0.942, sectorName: 'Hammerhead' },
  { u: 0.044, v: 0.916, sectorName: 'Hammerhead' },
  { u: 0.036, v: 0.848, sectorName: 'Hammerhead' },
  { u: 0.068, v: 0.774, sectorName: 'Hammerhead' },

  // Back straight NE along NW perimeter road
  { u: 0.150, v: 0.654, sectorName: 'Hammerhead' },
  { u: 0.252, v: 0.482, sectorName: 'Follow-Through' },

  // The Follow-Through (fast right bend crossing over Wilson onto the diagonal)
  { u: 0.312, v: 0.398, sectorName: 'Follow-Through' },
  { u: 0.358, v: 0.372, sectorName: 'Follow-Through' },
  { u: 0.408, v: 0.394, sectorName: 'Follow-Through' },
  { u: 0.456, v: 0.436, sectorName: 'Follow-Through' },

  // Diagonal runway SE crossing the central X intersection again
  { u: 0.515, v: 0.484, sectorName: 'Bentley' },
  { u: 0.568, v: 0.516, sectorName: 'Bentley' },

  // Bentley (fast slight left bend onto return main runway heading ENE)
  { u: 0.625, v: 0.530, sectorName: 'Bentley' },
  { u: 0.688, v: 0.514, sectorName: 'Bentley' },
  { u: 0.768, v: 0.472, sectorName: 'Bentley' },
  { u: 0.865, v: 0.418, sectorName: 'Bacharach' },

  // Bacharach (wide sweeping left curve turning NNW)
  { u: 0.942, v: 0.362, sectorName: 'Bacharach' },
  { u: 0.968, v: 0.298, sectorName: 'Bacharach' },
  { u: 0.955, v: 0.228, sectorName: 'Bacharach' },

  // Short East north-bound connector
  { u: 0.935, v: 0.145, sectorName: 'Gambon' },

  // Gambon (tight final left bend back onto Start/Finish straight)
  { u: 0.922, v: 0.088, sectorName: 'Gambon' },
  { u: 0.892, v: 0.056, sectorName: 'Gambon' },
];

export interface TopGearWorldTransform {
  scaleM: number;
  aspect: number;
  uvToWorld: (u: number, v: number) => { x: number; z: number };
}

function computeTopGearTransform(): TopGearWorldTransform {
  // Base normalized coords centered at (0.5, 0.5) preserving exact 800x485 aspect
  const rawNodes: FreeDrawNode[] = TOP_GEAR_RAW_WAYPOINTS.map((wp, idx) => ({
    id: `tg_raw_${idx}`,
    x: (wp.u - 0.5) * TOP_GEAR_IMAGE_ASPECT,
    y: 0,
    z: wp.v - 0.5,
  }));

  const sampled = sampleCatmullRomCurve(rawNodes, true, 16);
  const rawArcLen = sampled[sampled.length - 1]?.arcM ?? 1;
  // Scale uniformly so total lap length matches real Dunsfold Aerodrome = 2,820 m
  const scaleM = 2820 / Math.max(0.001, rawArcLen);

  return {
    scaleM,
    aspect: TOP_GEAR_IMAGE_ASPECT,
    uvToWorld: (u: number, v: number) => ({
      x: (u - 0.5) * TOP_GEAR_IMAGE_ASPECT * scaleM,
      z: (v - 0.5) * scaleM,
    }),
  };
}

export const TOP_GEAR_TRANSFORM: TopGearWorldTransform = computeTopGearTransform();

/**
 * The 8 iconic named corners/sectors in exact sequential driving order for anti-cut
 * figure-8 lap timing on the Top Gear Test Track.
 */
export const TOP_GEAR_NAMED_CHECKPOINTS: ReadonlyArray<{
  order: number;
  label: string;
  u: number;
  v: number;
}> = [
  { order: 1, label: 'Crooner Curve', u: 0.618, v: 0.194 },
  { order: 2, label: 'Wilson', u: 0.342, v: 0.308 },
  { order: 3, label: 'Chicago', u: 0.562, v: 0.572 },
  { order: 4, label: 'Hammerhead', u: 0.088, v: 0.942 },
  { order: 5, label: 'Follow-Through', u: 0.358, v: 0.372 },
  { order: 6, label: 'Bentley', u: 0.688, v: 0.514 },
  { order: 7, label: 'Bacharach', u: 0.968, v: 0.298 },
  { order: 8, label: 'Gambon', u: 0.892, v: 0.056 },
];

function buildTopGearTrack(): CustomTrack {
  const worldWaypoints = TOP_GEAR_RAW_WAYPOINTS.map((wp) => {
    const pt = TOP_GEAR_TRANSFORM.uvToWorld(wp.u, wp.v);
    return { x: pt.x, z: pt.z, sectorName: wp.sectorName };
  });

  const nodes: FreeDrawNode[] = worldWaypoints.map((pt, idx) => ({
    id: `tg_n_${idx}`,
    x: pt.x,
    y: 0,
    z: pt.z,
  }));

  // 100% flat airfield: zero walls/barriers anywhere so the figure-8 crossing is never blocked!
  const rawBlocks = convertSplineToTrackBlocks({
    nodes,
    closed: true,
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    roadWidthM: 13,
    barrierOverride: 'off',
    targetSegmentLenM: 24,
  });

  const blocks = assignSectorNamesByWaypoints(
    rawBlocks.map((b, idx) => ({
      ...b,
      id: `tg_seg_${idx}`,
      entryY: 0,
      hasCurbs: false,
      barrierOverride: 'off',
      ...(idx === 0 ? { isStart: true } : {}),
      connector: b.connector
        ? {
            ...b.connector,
            endLocalY: 0,
            entrySlopeRatio: undefined,
            exitSlopeRatio: undefined,
          }
        : undefined,
    })),
    worldWaypoints
  );

  // Classic airfield trees tucked in SE grass field matching the attached map
  const treeCoords: Array<[number, number, number]> = [
    [0.58, 0.78, 1.1],
    [0.64, 0.82, 1.2],
    [0.72, 0.86, 1.15],
    [0.79, 0.90, 1.05],
    [0.69, 0.74, 0.95],
  ];
  const scenery: TrackSceneryItem[] = treeCoords.map(([u, v, scale], i) => {
    const pt = TOP_GEAR_TRANSFORM.uvToWorld(u, v);
    return {
      id: `tg_grove_${i}`,
      type: 'pine_grove',
      x: pt.x,
      z: pt.z,
      yawRad: i * 0.8,
      scale,
    };
  });

  return {
    id: TOP_GEAR_TRACK_ID,
    name: 'Top Gear Test Track (Dunsfold)',
    updatedAt: 1730000005000,
    roadWidthM: 13,
    biome: 'green_plains',
    terrainProfile: 'flat',
    barrierMode: 'road',
    blocks,
    scenery,
  };
}

export const PRESET_TOP_GEAR_DUNSFOLD: CustomTrack = buildTopGearTrack();

// ============================================================================
// 3. CONNECTED PROVING GROUND + PISTA TEST SAMPLER & COLLIDER
// ============================================================================

export function isOnTestTrackFeeder(x: number, z: number): boolean {
  return (
    x >= TEST_TRACK_FEEDER.startX &&
    x <= TEST_TRACK_FEEDER.endX &&
    Math.abs(z - TEST_TRACK_FEEDER.centerZ) <= TEST_TRACK_FEEDER.halfWidthM
  );
}

/**
 * Unified ground sampler for Proving Ground mode allowing seamless driving
 * from the 360x360m Piazzale through the East asphalt portal directly onto
 * the full Pista Test Completa (with 0.000m vertical seam).
 */
export function createConnectedProvingGroundSampler(
  getSurfaceConfig: () => ProvingGroundConfig
): (x: number, z: number, yHint: number, speedMs: number) => TerrainSample {
  const dryAsphaltSpec = SURFACE_CATALOG.dry_asphalt.levels[2];
  return (x: number, z: number, yHint: number, speedMs: number): TerrainSample => {
    // 1. Inside the Piazzale di Prova
    if (
      Math.abs(x) <= PROVING_GROUND_HALF_SIZE &&
      Math.abs(z) <= PROVING_GROUND_HALF_SIZE
    ) {
      if (isOnTestTrackFeeder(x, z)) {
        return {
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          surface: dryAsphaltSpec,
          onRamp: false,
        };
      }
      return getTerrainSampleAt(x, z, getSurfaceConfig(), speedMs);
    }

    // 2. Smooth asphalt bridge corridor connecting Piazzale (x=180) to the 900m straight (x=240)
    if (isOnTestTrackFeeder(x, z)) {
      return {
        height: 0,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        surface: dryAsphaltSpec,
        onRamp: false,
      };
    }

    // 3. Connected Pista Test Completa area (x > 180)
    if (x > PROVING_GROUND_HALF_SIZE) {
      return getTrackTerrainSampleAt(PRESET_CONNECTED_TEST_TRACK, x, z, yHint, speedMs);
    }

    // Fallback outside west/north/south grass apron
    return getTerrainSampleAt(x, z, getSurfaceConfig(), speedMs);
  };
}

/**
 * Keeps the Proving Ground's North/South/West borders softly enclosed while leaving
 * the East portal doorway wide open for driving straight onto the Pista Test Completa,
 * and enforces circuit barriers once inside the connected Test Track.
 */
export function createConnectedProvingGroundCollider(): CustomHorizontalCollider {
  const pgLimit = PROVING_GROUND_HALF_SIZE - 4.0;
  const eastDoorMinZ = TEST_TRACK_FEEDER.centerZ - TEST_TRACK_FEEDER.doorwayHalfSpanM;
  const eastDoorMaxZ = TEST_TRACK_FEEDER.centerZ + TEST_TRACK_FEEDER.doorwayHalfSpanM;

  return {
    evaluateObstacle: (carX, _carY, carZ, halfW, halfL) => {
      const carRadius = Math.max(halfW, halfL) * 0.7;
      // Only enforce the Piazzale's internal walls when on the Piazzale side
      if (carX < PROVING_GROUND_HALF_SIZE + 2) {
        if (carX < -pgLimit + carRadius) {
          const pen = -pgLimit + carRadius - carX;
          return {
            pushX: pen,
            pushZ: 0,
            normalX: 1,
            normalZ: 0,
            penetrationM: pen,
            tag: 'building',
            contactX: -pgLimit,
            contactZ: carZ,
          };
        }
        if (carZ < -pgLimit + carRadius && carX < PROVING_GROUND_HALF_SIZE - 1) {
          const pen = -pgLimit + carRadius - carZ;
          return {
            pushX: 0,
            pushZ: pen,
            normalX: 0,
            normalZ: 1,
            penetrationM: pen,
            tag: 'building',
            contactX: carX,
            contactZ: -pgLimit,
          };
        }
        if (carZ > pgLimit - carRadius && carX < PROVING_GROUND_HALF_SIZE - 1) {
          const pen = carZ - (pgLimit - carRadius);
          return {
            pushX: 0,
            pushZ: -pen,
            normalX: 0,
            normalZ: -1,
            penetrationM: pen,
            tag: 'building',
            contactX: carX,
            contactZ: pgLimit,
          };
        }
        // East fence has a wide open doorway for the asphalt feeder portal
        const inDoorway = carZ > eastDoorMinZ && carZ < eastDoorMaxZ;
        if (!inDoorway && carX > pgLimit - carRadius && carX < PROVING_GROUND_HALF_SIZE - 0.5) {
          const pen = carX - (pgLimit - carRadius);
          return {
            pushX: -pen,
            pushZ: 0,
            normalX: -1,
            normalZ: 0,
            penetrationM: pen,
            tag: 'building',
            contactX: pgLimit,
            contactZ: carZ,
          };
        }
      }
      return null;
    },
    evaluateBarrierHull: (carX, carY, carZ, hullHalfW, frontDist, rearDist, fwdX, fwdZ) => {
      if (carX <= PROVING_GROUND_HALF_SIZE + 14) return null;
      if (isOnTestTrackFeeder(carX, carZ)) return null;
      return evaluateTrackBarrierHullCollision(
        PRESET_CONNECTED_TEST_TRACK,
        carX,
        carY,
        carZ,
        hullHalfW,
        frontDist,
        rearDist,
        fwdX,
        fwdZ
      );
    },
  };
}
