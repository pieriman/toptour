import {
  BLOCK_CATALOG,
  MAX_TRACK_ELEVATION_M,
  clampTrackElevationM,
  evalLocalCenterline,
  getBlockBarrierSpec,
  getBlockPorts,
  getBlockTotalLengthM,
  getNaturalTrackTerrainHeightAt,
  isTrackClosedLoop,
  localPointToWorld,
  orderTrackBlocks,
  sanitizeTerrainProfile,
  type CustomTrack,
  type TrackBarrierMode,
  type TrackBlock,
} from './trackModel';

export function hasNonFlatTrackTerrain(
  track: Pick<CustomTrack, 'terrainProfile' | 'scenery'>
): boolean {
  if (sanitizeTerrainProfile(track.terrainProfile) !== 'flat') return true;
  return Boolean(
    track.scenery?.some(
      (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
    )
  );
}

/**
 * Lifts a track upward when switching to flat terrain so no road section
 * that dipped into a valley (Y < 0) disappears below the y=0 ground plane.
 * Relative elevation differences are preserved as clean overpasses.
 */
export function liftTrackAboveFlatGround(track: CustomTrack): {
  track: CustomTrack;
  shiftedY: number;
} {
  if (!track.blocks || track.blocks.length === 0) {
    return { track, shiftedY: 0 };
  }

  let minDeckY = Infinity;
  let maxDeckY = -Infinity;
  for (const block of track.blocks) {
    const samples = block.type === 'connector' || block.type === 'curve_mega' ? 12 : 6;
    for (let i = 0; i <= samples; i++) {
      const c = evalLocalCenterline(block, i / samples);
      const bankDrop = Math.abs(Math.sin(c.bankRad)) * c.halfW;
      const yLow = block.entryY + c.y - bankDrop;
      const yHigh = block.entryY + c.y + bankDrop;
      if (yLow < minDeckY) minDeckY = yLow;
      if (yHigh > maxDeckY) maxDeckY = yHigh;
    }
  }

  if (!Number.isFinite(minDeckY) || minDeckY >= 0) {
    return { track, shiftedY: 0 };
  }

  // Lift just enough so the lowest road deck rests cleanly on y = 0 (without clipping MAX_TRACK_ELEVATION_M)
  const rawShift = Math.ceil((-minDeckY) * 10) / 10;
  const maxAllowedShift = Math.max(0, MAX_TRACK_ELEVATION_M - maxDeckY);
  const shiftedY = Math.min(rawShift, maxAllowedShift);
  if (shiftedY <= 1e-4) {
    return { track, shiftedY: 0 };
  }

  const nextBlocks = track.blocks.map((b) => ({
    ...b,
    entryY: clampTrackElevationM(b.entryY + shiftedY),
  }));

  return {
    track: {
      ...track,
      blocks: nextBlocks,
    },
    shiftedY,
  };
}

/**
 * Estimates the local natural terrain slope (dy/ds) along a unit XZ direction (dx, dz).
 */
function sampleTerrainSlopeAlong(
  track: Pick<CustomTrack, 'terrainProfile' | 'terrainSeed' | 'biome' | 'scenery'>,
  wx: number,
  wz: number,
  dirX: number,
  dirZ: number
): number {
  const step = 3.0;
  const yPlus = getNaturalTrackTerrainHeightAt(track, wx + dirX * step, wz + dirZ * step);
  const yMinus = getNaturalTrackTerrainHeightAt(track, wx - dirX * step, wz - dirZ * step);
  const slope = (yPlus - yMinus) / (2 * step);
  return Math.max(-0.32, Math.min(0.32, slope));
}

/**
 * Conforms a newly placed ground-level block (straight/start/curve <= 105 deg)
 * to the undulating natural terrain heightfield as a smooth C1 connector block,
 * keeping its exact XZ footprint, yaw, width, surface, and entryY intact.
 */
export function conformBlockToTerrain(
  track: Pick<CustomTrack, 'terrainProfile' | 'terrainSeed' | 'biome' | 'scenery'>,
  block: TrackBlock,
  options?: { preserveEntryY?: boolean }
): TrackBlock {
  if (!hasNonFlatTrackTerrain(track)) return block;
  if (block.type === 'connector') return block;

  const entrySpec = BLOCK_CATALOG[block.type];
  // Never override explicit ramps, drops, bumps, banked curves, chicanes, or tight hairpins
  if (
    entrySpec.elevationGainM !== 0 ||
    block.type === 'bump' ||
    block.type === 'curve_banked' ||
    block.type === 'chicane_s' ||
    entrySpec.curveAngleDeg > 105
  ) {
    return block;
  }

  const exitLocal = evalLocalCenterline(block, 1);
  const entryGroundY = getNaturalTrackTerrainHeightAt(track, block.entryX, block.entryZ);
  const entryY = options?.preserveEntryY
    ? clampTrackElevationM(block.entryY)
    : clampTrackElevationM(Math.round(entryGroundY * 10) / 10);

  const exitWorld = localPointToWorld(
    { ...block, entryY },
    exitLocal.x,
    0,
    exitLocal.z
  );
  const exitGroundY = getNaturalTrackTerrainHeightAt(track, exitWorld.wx, exitWorld.wz);
  const clampedExitY = clampTrackElevationM(Math.round(exitGroundY * 10) / 10);
  const endLocalY = Math.round((clampedExitY - entryY) * 100) / 100;

  let handleInM: number;
  let handleOutM: number;
  if (entrySpec.curveAngleDeg > 0 && entrySpec.radiusM > 0) {
    const alpha = (entrySpec.curveAngleDeg * Math.PI) / 180;
    const h = entrySpec.radiusM * (4 / 3) * Math.tan(alpha / 4);
    handleInM = Math.max(4, h);
    handleOutM = Math.max(4, h);
  } else {
    const len = Math.max(8, entrySpec.lengthM);
    handleInM = len;
    handleOutM = len;
  }

  const entryDirW = localPointToWorld(
    { entryX: 0, entryY: 0, entryZ: 0, entryYawRad: block.entryYawRad },
    0,
    0,
    -1
  );
  const exitDirLocal = evalLocalCenterline(block, 1);
  const exitDirW = localPointToWorld(
    { entryX: 0, entryY: 0, entryZ: 0, entryYawRad: block.entryYawRad },
    exitDirLocal.tx,
    0,
    exitDirLocal.tz
  );

  // Use natural ground slope at ends so chained terrain-hugging blocks form smooth rolling hills
  const entrySlope = options?.preserveEntryY
    ? Math.max(-0.32, Math.min(0.32, block.entrySlopeRatio ?? sampleTerrainSlopeAlong(track, block.entryX, block.entryZ, entryDirW.wx, entryDirW.wz)))
    : sampleTerrainSlopeAlong(track, block.entryX, block.entryZ, entryDirW.wx, entryDirW.wz);
  const exitSlope = sampleTerrainSlopeAlong(
    track,
    exitWorld.wx,
    exitWorld.wz,
    exitDirW.wx,
    exitDirW.wz
  );

  return {
    ...block,
    type: 'connector',
    isStart: block.type === 'start' || block.isStart || undefined,
    entryY,
    connector: {
      endLocalX: exitLocal.x,
      endLocalY,
      endLocalZ: exitLocal.z,
      endYawDeltaRad: exitLocal.yawDeltaRad,
      handleInM,
      handleOutM,
      entrySlopeRatio: Math.round(entrySlope * 1000) / 1000,
      exitSlopeRatio: Math.round(exitSlope * 1000) / 1000,
    },
  };
}

/**
 * Turn direction of a block:
 *   +1 = right turn (outer edge = left = -1)
 *   -1 = left turn  (outer edge = right = +1)
 *    0 = straight
 */
export function getBlockTurnDirection(block: TrackBlock): -1 | 0 | 1 {
  const entry = BLOCK_CATALOG[block.type];
  if (entry.curveAngleDeg > 0) {
    return block.mirror ? -1 : 1;
  }
  if (block.type === 'chicane_s') {
    return block.mirror ? -1 : 1;
  }
  if (block.type === 'connector' && block.connector) {
    const lenM = getBlockTotalLengthM(block);
    const yawDelta = block.connector.endYawDeltaRad;
    const curvature = Math.abs(yawDelta) / Math.max(1, lenM);
    // Distinguish real corners from tiny freehand straight jitter
    if (Math.abs(yawDelta) >= 0.16 || (Math.abs(yawDelta) >= 0.08 && curvature >= 0.008)) {
      // yawDelta < 0 means right turn (+1); yawDelta > 0 means left turn (-1)
      return yawDelta < 0 ? 1 : -1;
    }
    // Check mid-spline lateral bend (S-curve connectors where net yaw delta ~ 0)
    const mid = evalLocalCenterline(block, 0.5);
    if (Math.abs(mid.yawDeltaRad) >= 0.16) {
      return mid.yawDeltaRad < 0 ? 1 : -1;
    }
  }
  return 0;
}

export interface CurbSpan {
  uStart: number;
  uEnd: number;
}

export interface BlockCurbCoverage {
  left: CurbSpan | null;
  right: CurbSpan | null;
}

const EXIT_CURB_RUNOUT_M = 18;

/**
 * Determines where beveled racing curbs replace the white outer edge lines on a block.
 * - In 'road' mode (or when override is 'off'): no curbs, crisp white edge lines run full length.
 * - In 'circuit' ('Pista') mode:
 *     * Curve / chicane blocks: curbs replace white edge lines across the corner.
 *     * Straight blocks immediately exiting a curve: outer-side exit curb runout (~18m),
 *       white edge line resumes cleanly afterward.
 *     * Pure straight sections: white outer edge lines only (no curbs).
 */
export function getBlockCurbCoverage(
  orderedBlocks: TrackBlock[],
  blockIndex: number,
  closedLoop: boolean,
  barrierMode: TrackBarrierMode,
  block: TrackBlock
): BlockCurbCoverage {
  const override = block.barrierOverride;
  if (override === 'off' || override === 'road') {
    return { left: null, right: null };
  }
  const effectiveMode: TrackBarrierMode = override === 'circuit' ? 'circuit' : barrierMode;
  if (effectiveMode !== 'circuit') {
    return { left: null, right: null };
  }

  const turn = getBlockTurnDirection(block);
  if (turn !== 0) {
    if (block.type === 'chicane_s') {
      return {
        left: { uStart: 0, uEnd: 1 },
        right: { uStart: 0, uEnd: 1 },
      };
    }
    // Realistic circuit curbing: full curb on the inside apex, exit-only curb on the outside
    // (the following straight adds the short outside runout curb).
    if (turn > 0) {
      // Right turn (+1): inside apex = RIGHT, outside exit = LEFT
      return {
        left: { uStart: 0.5, uEnd: 1 },
        right: { uStart: 0, uEnd: 1 },
      };
    }
    // Left turn (-1): inside apex = LEFT, outside exit = RIGHT
    return {
      left: { uStart: 0, uEnd: 1 },
      right: { uStart: 0.5, uEnd: 1 },
    };
  }

  // Straight block in circuit mode: check if immediately exiting a curve for loaded outer exit curb
  let prevBlock: TrackBlock | null = null;
  if (blockIndex > 0) {
    prevBlock = orderedBlocks[blockIndex - 1];
  } else if (closedLoop && orderedBlocks.length > 1) {
    prevBlock = orderedBlocks[orderedBlocks.length - 1];
  }

  if (prevBlock) {
    const prevTurn = getBlockTurnDirection(prevBlock);
    if (prevTurn !== 0) {
      const lenM = Math.max(1, getBlockTotalLengthM(block));
      const uEnd = Math.min(1, EXIT_CURB_RUNOUT_M / lenM);
      // Right turn (+1) exits toward LEFT (-1) outer edge; Left turn (-1) exits toward RIGHT (+1) outer edge
      if (prevTurn > 0) {
        return { left: { uStart: 0, uEnd }, right: null };
      }
      return { left: null, right: { uStart: 0, uEnd } };
    }
  }

  return { left: null, right: null };
}

export const BRAKE_MARKER_DISTANCES_M = [200, 150, 100, 50] as const;

export interface BrakeMarkerPlacement {
  x: number;
  y: number;
  z: number;
  /** Yaw in radians so front face (+Z local) looks directly toward oncoming traffic */
  yawRad: number;
  distanceM: (typeof BRAKE_MARKER_DISTANCES_M)[number];
  /** -1 = left side of roadway, +1 = right side of roadway */
  side: -1 | 1;
  /** Vertical drop from board base (y) to terrain underneath for grounded steel posts */
  groundY: number;
}

/**
 * Computes F1-style braking marker boards (200, 150, 100, 50m) before each curve
 * strictly when the uninterrupted preceding straight is longer than 200m.
 */
export function computeBrakeMarkerPlacements(track: CustomTrack): BrakeMarkerPlacement[] {
  if (!track.blocks || track.blocks.length < 2) return [];

  const ordered = orderTrackBlocks(track.blocks);
  const closed = isTrackClosedLoop(track.blocks);
  const n = ordered.length;
  const turns = ordered.map((b) => getBlockTurnDirection(b));
  const lengths = ordered.map((b) => getBlockTotalLengthM(b));

  const placements: BrakeMarkerPlacement[] = [];

  // Precompute whether consecutive blocks are actually port-connected
  const ports = ordered.map((b) => getBlockPorts(b));
  const isConnectedNext = (idx: number): boolean => {
    const nextIdx = (idx + 1) % n;
    if (!closed && idx === n - 1) return false;
    const ex = ports[idx].exit;
    const en = ports[nextIdx].entry;
    return Math.hypot(ex.x - en.x, ex.z - en.z) <= 2.5 && Math.abs(ex.y - en.y) <= 1.2;
  };

  // Start walking right after the last curved block on closed loops so start/finish straights aren't split
  let startOffset = 0;
  if (closed) {
    const lastCurveIdx = turns.lastIndexOf(1) > turns.lastIndexOf(-1)
      ? turns.lastIndexOf(1)
      : turns.lastIndexOf(-1);
    if (lastCurveIdx === -1) return []; // pure loop with zero curves
    startOffset = (lastCurveIdx + 1) % n;
  }

  let runBlocks: Array<{ block: TrackBlock; lengthM: number; startArcM: number; endArcM: number }> = [];
  let runArcM = 0;

  for (let step = 0; step < n; step++) {
    const idx = (startOffset + step) % n;
    const block = ordered[idx];
    const turn = turns[idx];
    const len = lengths[idx];

    if (turn === 0) {
      runBlocks.push({ block, lengthM: len, startArcM: runArcM, endArcM: runArcM + len });
      runArcM += len;
      if (!isConnectedNext(idx)) {
        runBlocks = [];
        runArcM = 0;
      }
      continue;
    }

    // Reached a curve block after a straight run!
    if (runArcM > 200 && runBlocks.length > 0) {
      // Place boards on the outside of the upcoming turn (right turn => left side -1, left turn => right side +1)
      const side: -1 | 1 = turn > 0 ? -1 : 1;

      for (const distM of BRAKE_MARKER_DISTANCES_M) {
        const targetArcM = runArcM - distM;
        if (targetArcM < 0) continue;
        const seg =
          runBlocks.find((r) => targetArcM >= r.startArcM && targetArcM <= r.endArcM) ??
          runBlocks[0];
        const u = Math.max(
          0,
          Math.min(1, (targetArcM - seg.startArcM) / Math.max(1e-4, seg.lengthM))
        );
        const c = evalLocalCenterline(seg.block, u);
        const bSpec = getBlockBarrierSpec(track, seg.block);
        const hasSideBarrier = side === -1 ? bSpec.leftBarrier : bSpec.rightBarrier;
        const lateralMargin = hasSideBarrier
          ? Math.max(bSpec.barrierOffsetM + 1.05, 1.9)
          : 1.85;
        const wOff = side * (c.halfW + lateralMargin);
        const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
        const localY = c.y + side * c.halfW * tanBank;
        const wp = localPointToWorld(
          seg.block,
          c.x + c.rx * wOff,
          localY,
          c.z + c.rz * wOff
        );

        // Local tangent in world space
        const fwdW = localPointToWorld(
          { entryX: 0, entryY: 0, entryZ: 0, entryYawRad: seg.block.entryYawRad },
          c.tx,
          0,
          c.tz
        );
        // Front face of Box/Plane (+Z local) should point opposite to travel direction (-fwdW)
        const yawRad = Math.atan2(-fwdW.wx, -fwdW.wz);
        const groundY = getNaturalTrackTerrainHeightAt(track, wp.wx, wp.wz);
        const deckBaseY = Math.max(wp.wy, groundY);

        placements.push({
          x: wp.wx,
          y: deckBaseY,
          z: wp.wz,
          yawRad,
          distanceM: distM,
          side,
          groundY: Math.min(groundY, deckBaseY - 0.1),
        });
      }
    }

    runBlocks = [];
    runArcM = 0;
  }

  return placements;
}
