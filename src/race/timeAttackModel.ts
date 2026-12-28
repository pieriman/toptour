import {
  ENGINE_SPECS,
  TIRE_COMPOUND_PROFILES,
  VEHICLE_BODY_TEMPLATES,
  computeStaticSuspensionGeometry,
  type AeroLevel,
  type AxleCount,
  type BodyVariant,
  type VehicleBodyType,
  type VehicleSetup,
} from '../physics/vehicleConfig';
import { isSetupModifiedFromPreset } from './setupSignature';
import {
  computeTrackLayoutHash,
  evalLocalCenterline,
  getBlockPorts,
  getBlockTotalLengthM,
  getTrackSpawnPoint,
  localPointToWorld,
  normalizeYawRad,
  orderTrackBlocks,
  type CustomTrack,
  type TrackBlock,
} from '../tracks/trackModel';
import {
  TOP_GEAR_NAMED_CHECKPOINTS,
  TOP_GEAR_TRACK_ID,
  TOP_GEAR_TRANSFORM,
} from '../tracks/specialTestTracks';

export const GHOST_SAMPLE_INTERVAL_SEC = 0.05; // 20 Hz

export interface TrackCheckpointGate {
  index: number;
  blockId: string;
  x: number;
  y: number;
  z: number;
  /** Unit forward vector in XZ plane */
  fx: number;
  fz: number;
  /** Unit right vector in XZ plane */
  rx: number;
  rz: number;
  halfWidthM: number;
  /** Cumulative centerline distance from start grid (m) */
  distanceM: number;
  isFinish: boolean;
  /** Which edge is the inside of the curve: -1 left, +1 right, 0/undefined straight */
  insideSide?: -1 | 1 | 0;
  /** Optional named corner/sector label (e.g. Top Gear 8 checkpoints) */
  label?: string;
}

export interface TrackProgressNode {
  x: number;
  y: number;
  z: number;
  distanceM: number;
}

export interface TrackCheckpointsPlan {
  trackId: string;
  trackName: string;
  trackLayoutHash: string;
  isClosedCircuit: boolean;
  totalLengthM: number;
  startGridPos: {
    x: number;
    y: number;
    z: number;
    yawRad: number;
  };
  gates: TrackCheckpointGate[];
  progressNodes: TrackProgressNode[];
}

export interface GhostVehicleDimensionsSnapshot {
  bodyType: VehicleBodyType;
  bodyVariant?: BodyVariant;
  aeroLevel?: AeroLevel;
  axleCount: AxleCount;
  trackWidthM: number;
  wheelbaseM: number;
  bodyHeightScale: number;
  groundClearanceM: number;
  wheelDiameterM: number;
  tireSectionWidthMm: number;
  hoodLengthM: number;
  hoodHeightM: number;
  hoodWidthRatio: number;
  cabinLengthM: number;
  cabinHeightM: number;
  cabinWidthRatio: number;
  rearLengthM: number;
  rearHeightM: number;
  rearWidthRatio: number;
  windshieldRake: number;
  wheelHubLocalY?: number;
}

export interface GhostSample {
  t: number; // elapsed seconds
  d: number; // cumulative track progress distance (m)
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  steer: number;
}

export type GhostSelectionMode = 'off' | 'absolute' | 'setup' | 'ab';

export interface GhostRecording {
  id: string;
  trackId: string;
  trackName: string;
  trackLayoutHash?: string;
  setupSignature?: string;
  createdAt: number;
  durationSec: number;
  totalDistanceM: number;
  setupLabel: string;
  vehicleDims: GhostVehicleDimensionsSnapshot;
  samples: GhostSample[];
}

export interface InterpolatedGhostPose {
  t: number;
  d: number;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  steer: number;
  finished: boolean;
}

export interface TimeAttackRecord {
  storageKey?: string;
  trackId: string;
  trackName: string;
  trackLayoutHash?: string;
  setupSignature?: string;
  bestLapSec: number;
  bestSetupLabel: string;
  lapsCompleted: number;
  updatedAt: number;
}

export type RacePhase = 'idle' | 'staging' | 'countdown' | 'running' | 'finished';

export interface RaceLiveState {
  phase: RacePhase;
  /** 3, 2, 1, or 0 for "VIA!" */
  countdownNumber: number;
  /** Remaining banner time for "VIA!" */
  goBannerRemainingSec: number;
  lapNumber: number;
  currentLapSec: number;
  lastLapSec: number | null;
  bestLapSec: number | null;
  lastLapWasRecord: boolean;
  nextCheckpointIdx: number;
  totalCheckpoints: number;
  trackProgressM: number;
  totalTrackLengthM: number;
  ghostDeltaSec: number | null;
  absoluteGhostDeltaSec: number | null;
  setupGhostDeltaSec: number | null;
  activeGhostLabel: string | null;
  canSaveGhost: boolean;
  lapInvalidated?: boolean;
  missedCheckpoints?: number;
  awaitingFlyingStart?: boolean;
  ghostWorldPos?: { x: number; z: number } | null;
}

export function formatLapTimeSec(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) {
    return '--:--.--';
  }
  const totalCentis = Math.round(sec * 100);
  const mins = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function formatGhostDeltaSec(deltaSec: number | null | undefined): {
  text: string;
  status: 'ahead' | 'behind' | 'even' | 'none';
  label: string;
} {
  if (typeof deltaSec !== 'number' || !Number.isFinite(deltaSec)) {
    return { text: '--.--s', status: 'none', label: 'In attesa' };
  }
  if (Math.abs(deltaSec) < 0.015) {
    return { text: '0.00s', status: 'even', label: 'Alla pari' };
  }
  if (deltaSec < 0) {
    return {
      text: `-${Math.abs(deltaSec).toFixed(2)}s`,
      status: 'ahead',
      label: 'Vantaggio',
    };
  }
  return {
    text: `+${deltaSec.toFixed(2)}s`,
    status: 'behind',
    label: 'Ritardo',
  };
}

export function formatSetupGhostLabel(setup: VehicleSetup): string {
  const bodyLabel = VEHICLE_BODY_TEMPLATES[setup.bodyType]?.shortLabel ?? setup.bodyType;
  const tireLabel = TIRE_COMPOUND_PROFILES[setup.tireCompound]?.shortLabel ?? setup.tireCompound;
  const engineLabel = ENGINE_SPECS[setup.engineType]?.shortLabel ?? setup.engineType;
  const baseName = setup.customName?.trim()
    ? `${setup.customName.trim()} (${setup.drivetrain})`
    : `${bodyLabel} ${setup.drivetrain}`;
  const modSuffix = isSetupModifiedFromPreset(setup) ? ' [Modificata]' : '';
  const hpTag = Number.isFinite(setup.powerHp) ? ` · ${Math.round(setup.powerHp)} CV` : '';
  return `${baseName}${hpTag} · Gomme ${tireLabel} · ${engineLabel}${modSuffix}`;
}

export function extractGhostVehicleDims(
  setup: VehicleSetup
): GhostVehicleDimensionsSnapshot {
  const staticSusp = computeStaticSuspensionGeometry(setup);
  const wheelHubLocalY = Number(staticSusp.wheelHubLocalY.toFixed(3));

  return {
    bodyType: setup.bodyType,
    bodyVariant: setup.bodyShape.bodyVariant ?? 'standard',
    aeroLevel: setup.aeroLevel,
    axleCount: setup.axleCount,
    trackWidthM: setup.dimensions.trackWidthM,
    wheelbaseM: setup.dimensions.wheelbaseM,
    bodyHeightScale: setup.dimensions.bodyHeightScale,
    groundClearanceM: setup.dimensions.groundClearanceM,
    wheelDiameterM: setup.dimensions.wheelDiameterM,
    tireSectionWidthMm: setup.dimensions.tireSectionWidthMm,
    hoodLengthM: setup.bodyShape.hoodLengthM,
    hoodHeightM: setup.bodyShape.hoodHeightM,
    hoodWidthRatio: setup.bodyShape.hoodWidthRatio,
    cabinLengthM: setup.bodyShape.cabinLengthM,
    cabinHeightM: setup.bodyShape.cabinHeightM,
    cabinWidthRatio: setup.bodyShape.cabinWidthRatio,
    rearLengthM: setup.bodyShape.rearLengthM,
    rearHeightM: setup.bodyShape.rearHeightM,
    rearWidthRatio: setup.bodyShape.rearWidthRatio,
    windshieldRake: setup.bodyShape.windshieldRake,
    wheelHubLocalY,
  };
}

function orderBlocksAlongChain(blocks: TrackBlock[]): TrackBlock[] {
  return orderTrackBlocks(blocks);
}

function blockWorldForward(
  block: TrackBlock,
  tx: number,
  tz: number
): { fx: number; fz: number; rx: number; rz: number } {
  const cos = Math.cos(block.entryYawRad);
  const sin = Math.sin(block.entryYawRad);
  const fx = tx * cos + tz * sin;
  const fz = -tx * sin + tz * cos;
  const len = Math.hypot(fx, fz) || 1;
  const nfx = fx / len;
  const nfz = fz / len;
  return {
    fx: nfx,
    fz: nfz,
    rx: -nfz,
    rz: nfx,
  };
}

/**
 * Generates sequential anti-cut checkpoints and a finish line along a CustomTrack
 * (supporting both closed loops and open point-to-point tracks).
 */
export function buildTrackCheckpoints(track: CustomTrack): TrackCheckpointsPlan {
  const startGridPos = getTrackSpawnPoint(track);
  const trackLayoutHash = computeTrackLayoutHash(track);
  if (track.blocks.length === 0) {
    return {
      trackId: track.id,
      trackName: track.name,
      trackLayoutHash,
      isClosedCircuit: false,
      totalLengthM: 0,
      startGridPos,
      gates: [],
      progressNodes: [],
    };
  }

  const ordered = orderBlocksAlongChain(track.blocks);
  const firstPorts = getBlockPorts(ordered[0]);
  const lastPorts = getBlockPorts(ordered[ordered.length - 1]);
  const closureDistXZ = Math.hypot(
    lastPorts.exit.x - firstPorts.entry.x,
    lastPorts.exit.z - firstPorts.entry.z
  );
  const closureDistY = Math.abs(lastPorts.exit.y - firstPorts.entry.y);
  const closureYawDiff = Math.abs(
    normalizeYawRad(lastPorts.exit.yawRad - firstPorts.entry.yawRad)
  );
  const isClosedCircuit =
    ordered.length >= 3 &&
    closureDistXZ <= 2.2 &&
    closureDistY <= 0.65 &&
    closureYawDiff <= 0.5;

  const progressNodes: TrackProgressNode[] = [];
  const rawGates: Array<Omit<TrackCheckpointGate, 'index'>> = [];

  let cumDistM = 0;
  let lastGateDistM = 0;
  const CHECKPOINT_SPACING_M = 28;

  const pushSampleSegment = (
    block: TrackBlock,
    uStart: number,
    uEnd: number,
    allowIntermediateGates: boolean
  ) => {
    const steps = 16;
    let prevW = (() => {
      const s0 = evalLocalCenterline(block, uStart);
      return localPointToWorld(block, s0.x, s0.y, s0.z);
    })();

    if (progressNodes.length === 0) {
      progressNodes.push({
        x: prevW.wx,
        y: prevW.wy,
        z: prevW.wz,
        distanceM: 0,
      });
    }

    for (let st = 1; st <= steps; st++) {
      const u = uStart + ((uEnd - uStart) * st) / steps;
      const s = evalLocalCenterline(block, u);
      const w = localPointToWorld(block, s.x, s.y, s.z);
      const segDist = Math.hypot(w.wx - prevW.wx, w.wz - prevW.wz);
      cumDistM += segDist;
      prevW = w;

      const lastNode = progressNodes[progressNodes.length - 1];
      if (!lastNode || cumDistM - lastNode.distanceM >= 4.5) {
        progressNodes.push({
          x: w.wx,
          y: w.wy,
          z: w.wz,
          distanceM: cumDistM,
        });
      }

      if (allowIntermediateGates && cumDistM - lastGateDistM >= CHECKPOINT_SPACING_M) {
        const dir = blockWorldForward(block, s.tx, s.tz);
        rawGates.push({
          blockId: block.id,
          x: w.wx,
          y: w.wy,
          z: w.wz,
          fx: dir.fx,
          fz: dir.fz,
          rx: dir.rx,
          rz: dir.rz,
          halfWidthM: s.halfW,
          distanceM: cumDistM,
          isFinish: false,
        });
        lastGateDistM = cumDistM;
      }
    }
  };

  for (let bi = 0; bi < ordered.length; bi++) {
    const b = ordered[bi];
    const uStart = bi === 0 ? 0.5 : 0;
    const uEnd = !isClosedCircuit && bi === ordered.length - 1 ? 0.92 : 1.0;
    pushSampleSegment(b, uStart, uEnd, true);

    // Guarantee corners/hairpins/chicanes are not skipped on shorter circuits
    if (
      (b.type === 'hairpin' || b.type === 'chicane_s' || b.type === 'curve_tight') &&
      cumDistM - lastGateDistM >= 14 &&
      !(bi === ordered.length - 1 && !isClosedCircuit)
    ) {
      const sMid = evalLocalCenterline(b, 0.55);
      const wMid = localPointToWorld(b, sMid.x, sMid.y, sMid.z);
      const dir = blockWorldForward(b, sMid.tx, sMid.tz);
      const approxDist = Math.max(lastGateDistM + 10, cumDistM - getBlockTotalLengthM(b) * 0.45);
      if (approxDist > lastGateDistM + 8 && approxDist < cumDistM - 6) {
        // Insert just before end if needed; simpler: emit at current end if >= 14m since last
        rawGates.push({
          blockId: b.id,
          x: wMid.wx,
          y: wMid.wy,
          z: wMid.wz,
          fx: dir.fx,
          fz: dir.fz,
          rx: dir.rx,
          rz: dir.rz,
          halfWidthM: sMid.halfW,
          distanceM: cumDistM,
          isFinish: false,
        });
        lastGateDistM = cumDistM;
      }
    }
  }

  if (isClosedCircuit) {
    // Finish the first half of the start block (u = 0 -> 0.5) back to the Start/Finish line
    pushSampleSegment(ordered[0], 0, 0.5, false);
  }

  // Prune any intermediate gate too close (< 12m) to the final Finish line
  const totalLengthM = Math.max(1, cumDistM);
  let filteredIntermediates = rawGates.filter(
    (g) => g.distanceM >= 12 && totalLengthM - g.distanceM >= 12
  );

  // For Top Gear Dunsfold figure-8, use the exact 8 ordered named corner checkpoints
  // (Crooner -> Wilson -> Chicago -> Hammerhead -> Follow-Through -> Bentley -> Bacharach -> Gambon)
  if (track.id === TOP_GEAR_TRACK_ID && ordered.length > 0) {
    const namedGates: Array<Omit<TrackCheckpointGate, 'index'>> = [];
    let searchFromNode = 0;
    for (const cp of TOP_GEAR_NAMED_CHECKPOINTS) {
      const targetPt = TOP_GEAR_TRANSFORM.uvToWorld(cp.u, cp.v);
      let bestIdx = searchFromNode;
      let bestDistSq = Infinity;
      for (let ni = searchFromNode; ni < progressNodes.length; ni++) {
        const pn = progressNodes[ni];
        const dSq = (pn.x - targetPt.x) ** 2 + (pn.z - targetPt.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = ni;
        }
      }
      searchFromNode = Math.min(progressNodes.length - 1, bestIdx + 1);
      const pn = progressNodes[bestIdx];
      const nextPn = progressNodes[Math.min(progressNodes.length - 1, bestIdx + 1)];
      const prevPn = progressNodes[Math.max(0, bestIdx - 1)];
      const dx = nextPn.x - prevPn.x;
      const dz = nextPn.z - prevPn.z;
      const len = Math.hypot(dx, dz) || 1;
      const nfx = dx / len;
      const nfz = dz / len;
      namedGates.push({
        blockId: `tg_cp_${cp.order}`,
        x: pn.x,
        y: pn.y,
        z: pn.z,
        fx: nfx,
        fz: nfz,
        rx: -nfz,
        rz: nfx,
        halfWidthM: 12,
        distanceM: pn.distanceM,
        isFinish: false,
        label: `${cp.order}. ${cp.label}`,
      });
    }
    filteredIntermediates = namedGates;
  }

  // Add final Finish / Lap gate
  const finishBlock = isClosedCircuit ? ordered[0] : ordered[ordered.length - 1];
  const finishU = isClosedCircuit ? 0.5 : 0.92;
  const finishSample = evalLocalCenterline(finishBlock, finishU);
  const finishWorld = localPointToWorld(
    finishBlock,
    finishSample.x,
    finishSample.y,
    finishSample.z
  );
  const finishDir = blockWorldForward(finishBlock, finishSample.tx, finishSample.tz);

  const gates: TrackCheckpointGate[] = [
    ...filteredIntermediates.map((g, idx) => {
      let insideSide: -1 | 1 | 0 = 0;
      if (progressNodes.length >= 3) {
        let closestIdx = 0;
        let bestDist = Infinity;
        for (let ni = 0; ni < progressNodes.length; ni++) {
          const d = Math.abs(progressNodes[ni].distanceM - g.distanceM);
          if (d < bestDist) {
            bestDist = d;
            closestIdx = ni;
          }
        }
        const nCount = progressNodes.length;
        const spanNodes = 3;
        const prevIdx = isClosedCircuit
          ? (closestIdx - spanNodes + nCount) % nCount
          : Math.max(0, closestIdx - spanNodes);
        const nextIdx = isClosedCircuit
          ? (closestIdx + spanNodes) % nCount
          : Math.min(nCount - 1, closestIdx + spanNodes);
        const pPrev = progressNodes[prevIdx];
        const pCurr = progressNodes[closestIdx];
        const pNext = progressNodes[nextIdx];
        const inDx = pCurr.x - pPrev.x;
        const inDz = pCurr.z - pPrev.z;
        const outDx = pNext.x - pCurr.x;
        const outDz = pNext.z - pCurr.z;
        const inLen = Math.hypot(inDx, inDz);
        const outLen = Math.hypot(outDx, outDz);
        if (inLen > 1e-3 && outLen > 1e-3) {
          const cross = (inDx / inLen) * (outDz / outLen) - (inDz / inLen) * (outDx / outLen);
          if (cross > 0.06) insideSide = 1;
          else if (cross < -0.06) insideSide = -1;
        }
      }
      return { ...g, index: idx, insideSide };
    }),
    {
      index: filteredIntermediates.length,
      blockId: finishBlock.id,
      x: finishWorld.wx,
      y: finishWorld.wy,
      z: finishWorld.wz,
      fx: finishDir.fx,
      fz: finishDir.fz,
      rx: finishDir.rx,
      rz: finishDir.rz,
      halfWidthM: finishSample.halfW,
      distanceM: totalLengthM,
      isFinish: true,
    },
  ];

  return {
    trackId: track.id,
    trackName: track.name,
    trackLayoutHash,
    isClosedCircuit,
    totalLengthM,
    startGridPos,
    gates,
    progressNodes,
  };
}

function computeGatePlaneCrossing(
  prevPos: { x: number; y: number; z: number },
  currPos: { x: number; y: number; z: number },
  gate: TrackCheckpointGate
): { latOffset: number; crossY: number } | null {
  const prevFwd = (prevPos.x - gate.x) * gate.fx + (prevPos.z - gate.z) * gate.fz;
  const currFwd = (currPos.x - gate.x) * gate.fx + (currPos.z - gate.z) * gate.fz;

  // Must cross from behind/on plane to strictly in front along forward direction
  if (prevFwd > 0.25 || currFwd <= 0) return null;
  if (currFwd - prevFwd <= 1e-4) return null;

  const tCross = Math.max(0, Math.min(1, -prevFwd / (currFwd - prevFwd)));
  const crossX = prevPos.x + (currPos.x - prevPos.x) * tCross;
  const crossY = prevPos.y + (currPos.y - prevPos.y) * tCross;
  const crossZ = prevPos.z + (currPos.z - prevPos.z) * tCross;

  if (Math.abs(crossY - gate.y) > 3.8) return null;

  const latOffset = (crossX - gate.x) * gate.rx + (crossZ - gate.z) * gate.rz;
  return { latOffset, crossY };
}

export function evaluateGateCrossing(
  prevPos: { x: number; y: number; z: number },
  currPos: { x: number; y: number; z: number },
  gate: TrackCheckpointGate
): boolean {
  const hit = computeGatePlaneCrossing(prevPos, currPos, gate);
  if (!hit) return false;

  const { latOffset } = hit;
  // Asymmetric tolerance on corners: going wide on the OUTSIDE costs time and stays valid;
  // allow generous curb riding on the inside (+1.8m) before flagging a cut.
  if (!gate.isFinish && gate.insideSide === -1) {
    return latOffset >= -(gate.halfWidthM + 1.8) && latOffset <= gate.halfWidthM + 14.0;
  }
  if (!gate.isFinish && gate.insideSide === 1) {
    return latOffset <= gate.halfWidthM + 1.8 && latOffset >= -(gate.halfWidthM + 14.0);
  }
  return Math.abs(latOffset) <= gate.halfWidthM + 2.4;
}

/**
 * Returns true when the car crosses an intermediate corner gate's forward plane
 * strictly past the inside edge (corner cutting), bounded to 22m past the edge
 * so unrelated legs on figure-8 / overlapping tracks never trigger a false cut.
 */
export function evaluateGateInsideCut(
  prevPos: { x: number; y: number; z: number },
  currPos: { x: number; y: number; z: number },
  gate: TrackCheckpointGate
): boolean {
  if (gate.isFinish || !gate.insideSide) return false;
  const hit = computeGatePlaneCrossing(prevPos, currPos, gate);
  if (!hit) return false;

  const { latOffset } = hit;
  if (gate.insideSide === -1) {
    return latOffset < -(gate.halfWidthM + 1.8) && latOffset >= -(gate.halfWidthM + 22.0);
  }
  return latOffset > gate.halfWidthM + 1.8 && latOffset <= gate.halfWidthM + 22.0;
}

/**
 * Computes a flying-lap spawn pose placed `backDistanceM` (default 105m) behind the
 * start/finish line along a closed circuit's centerline, aligned forward toward the line.
 */
export function getFlyingLapStartPose(
  plan: TrackCheckpointsPlan,
  backDistanceM = 105
): { x: number; y: number; z: number; yawRad: number } {
  const nodes = plan.progressNodes;
  if (!plan.isClosedCircuit || nodes.length < 2 || plan.totalLengthM < 120) {
    return { ...plan.startGridPos };
  }

  const effectiveBackM = Math.min(Math.max(100, backDistanceM), plan.totalLengthM * 0.35);
  const targetDistM = Math.max(0, plan.totalLengthM - effectiveBackM);

  // Locate bracketing progress nodes
  let a = nodes[0];
  let b = nodes[1];
  for (let i = 0; i < nodes.length - 1; i++) {
    if (nodes[i].distanceM <= targetDistM && nodes[i + 1].distanceM >= targetDistM) {
      a = nodes[i];
      b = nodes[i + 1];
      break;
    }
    if (i === nodes.length - 2) {
      a = nodes[i];
      b = nodes[i + 1];
    }
  }

  const span = Math.max(1e-4, b.distanceM - a.distanceM);
  const t = Math.max(0, Math.min(1, (targetDistM - a.distanceM) / span));
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const z = a.z + (b.z - a.z) * t;

  let fwdX = b.x - a.x;
  let fwdZ = b.z - a.z;
  let len = Math.hypot(fwdX, fwdZ);
  if (len < 1e-3) {
    fwdX = plan.startGridPos.x - x;
    fwdZ = plan.startGridPos.z - z;
    len = Math.hypot(fwdX, fwdZ) || 1;
  }
  fwdX /= len;
  fwdZ /= len;

  // VehiclePhysicsEngine forward = (-sin(yaw), 0, -cos(yaw))
  const yawRad = Math.atan2(-fwdX, -fwdZ);
  return { x, y, z, yawRad };
}

/**
 * Estimates monotonic centerline progress distance (m) near the active checkpoint bracket.
 */
export function estimateTrackProgressM(
  plan: TrackCheckpointsPlan,
  nextCheckpointIdx: number,
  pos: { x: number; y: number; z: number },
  prevProgressM: number
): number {
  if (plan.progressNodes.length === 0) return prevProgressM;

  const minDistBound =
    nextCheckpointIdx > 0 ? plan.gates[nextCheckpointIdx - 1].distanceM - 6 : 0;
  const maxDistBound =
    nextCheckpointIdx < plan.gates.length
      ? plan.gates[nextCheckpointIdx].distanceM + 6
      : plan.totalLengthM;

  let bestDistM = prevProgressM;
  let bestScoreSq = Infinity;

  for (let i = 0; i < plan.progressNodes.length; i++) {
    const n = plan.progressNodes[i];
    if (n.distanceM < minDistBound || n.distanceM > maxDistBound) continue;
    const dx = pos.x - n.x;
    const dz = pos.z - n.z;
    const dy = pos.y - n.y;
    const dSq = dx * dx + dz * dz + dy * dy * 0.5;
    if (dSq < bestScoreSq) {
      bestScoreSq = dSq;
      bestDistM = n.distanceM;
    }
  }

  return Math.max(prevProgressM, Math.min(plan.totalLengthM, bestDistM));
}

export function eulerYXZToQuat(
  pitchRad: number,
  yawRad: number,
  rollRad: number
): { qx: number; qy: number; qz: number; qw: number } {
  const c1 = Math.cos(pitchRad * 0.5);
  const c2 = Math.cos(yawRad * 0.5);
  const c3 = Math.cos(rollRad * 0.5);
  const s1 = Math.sin(pitchRad * 0.5);
  const s2 = Math.sin(yawRad * 0.5);
  const s3 = Math.sin(rollRad * 0.5);

  return {
    qx: s1 * c2 * c3 + c1 * s2 * s3,
    qy: c1 * s2 * c3 - s1 * c2 * s3,
    qz: c1 * c2 * s3 - s1 * s2 * c3,
    qw: c1 * c2 * c3 + s1 * s2 * s3,
  };
}

function slerpQuat(
  a: { qx: number; qy: number; qz: number; qw: number },
  b: { qx: number; qy: number; qz: number; qw: number },
  t: number
): { qx: number; qy: number; qz: number; qw: number } {
  let bx = b.qx;
  let by = b.qy;
  let bz = b.qz;
  let bw = b.qw;

  let dot = a.qx * bx + a.qy * by + a.qz * bz + a.qw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    const qx = a.qx + (bx - a.qx) * t;
    const qy = a.qy + (by - a.qy) * t;
    const qz = a.qz + (bz - a.qz) * t;
    const qw = a.qw + (bw - a.qw) * t;
    const inv = 1 / (Math.hypot(qx, qy, qz, qw) || 1);
    return { qx: qx * inv, qy: qy * inv, qz: qz * inv, qw: qw * inv };
  }

  const theta0 = Math.acos(Math.max(-1, Math.min(1, dot)));
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;

  return {
    qx: a.qx * s0 + bx * s1,
    qy: a.qy * s0 + by * s1,
    qz: a.qz * s0 + bz * s1,
    qw: a.qw * s0 + bw * s1,
  };
}

export function interpolateGhostPose(
  recording: GhostRecording,
  elapsedSec: number
): InterpolatedGhostPose | null {
  const samples = recording.samples;
  if (!samples || samples.length === 0) return null;

  if (elapsedSec <= samples[0].t) {
    const s = samples[0];
    return { ...s, finished: false };
  }
  const lastIdx = samples.length - 1;
  if (elapsedSec >= samples[lastIdx].t) {
    const s = samples[lastIdx];
    return { ...s, finished: true };
  }

  // Binary search for bracketing interval [lo, lo+1]
  let lo = 0;
  let hi = lastIdx;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= elapsedSec) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(1e-5, b.t - a.t);
  const u = Math.max(0, Math.min(1, (elapsedSec - a.t) / span));
  const q = slerpQuat(a, b, u);

  return {
    t: elapsedSec,
    d: a.d + (b.d - a.d) * u,
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    z: a.z + (b.z - a.z) * u,
    qx: q.qx,
    qy: q.qy,
    qz: q.qz,
    qw: q.qw,
    steer: a.steer + (b.steer - a.steer) * u,
    finished: false,
  };
}

/**
 * Computes live time gap between player's current elapsed time at distance `currentDistM`
 * and the time at which the Ghost passed `currentDistM`.
 * Negative = player is ahead of Ghost (faster); Positive = player is behind Ghost (slower).
 */
export function computeLiveGhostDeltaSec(
  recording: GhostRecording | null,
  currentDistM: number,
  currentElapsedSec: number
): number | null {
  if (!recording || recording.samples.length < 2) return null;
  const samples = recording.samples;
  const maxD = samples[samples.length - 1].d;
  if (maxD <= 2 || currentDistM < 3) return null;

  const targetD = Math.min(currentDistM, maxD);

  // Find first segment where samples[i+1].d >= targetD
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (b.d >= targetD) {
      const spanD = b.d - a.d;
      const frac = spanD > 1e-4 ? Math.max(0, Math.min(1, (targetD - a.d) / spanD)) : 0;
      const ghostTimeAtDist = a.t + (b.t - a.t) * frac;
      return currentElapsedSec - ghostTimeAtDist;
    }
  }

  return currentElapsedSec - samples[samples.length - 1].t;
}

export interface GhostReferenceDecision {
  shouldUpdateGhost: boolean;
  reason: 'first_ghost' | 'faster_same_setup' | 'pinned' | 'different_setup' | 'slower';
}

/**
 * Determines whether a newly completed lap should overwrite the active Ghost A/B reference.
 * Preserves the reference Ghost whenever the user explicitly pinned it OR is comparing a different setup.
 */
export function shouldAutoUpdateGhostReference(params: {
  previousGhost: GhostRecording | null;
  completedGhost: GhostRecording;
  isNewRecord: boolean;
  ghostPinned: boolean;
}): GhostReferenceDecision {
  const { previousGhost, completedGhost, isNewRecord, ghostPinned } = params;
  if (!previousGhost) {
    return { shouldUpdateGhost: true, reason: 'first_ghost' };
  }
  if (ghostPinned) {
    return { shouldUpdateGhost: false, reason: 'pinned' };
  }
  if (previousGhost.setupLabel !== completedGhost.setupLabel) {
    return { shouldUpdateGhost: false, reason: 'different_setup' };
  }
  if (isNewRecord || completedGhost.durationSec < previousGhost.durationSec) {
    return { shouldUpdateGhost: true, reason: 'faster_same_setup' };
  }
  return { shouldUpdateGhost: false, reason: 'slower' };
}

export function getTrackTimingKey(trackId: string, trackLayoutHash: string): string {
  return `${trackId}::${trackLayoutHash}`;
}

export function findRecordForTrackLayout(
  records: Record<string, TimeAttackRecord>,
  trackId: string,
  trackLayoutHash: string
): TimeAttackRecord | null {
  const key = getTrackTimingKey(trackId, trackLayoutHash);
  const direct = records[key];
  if (direct && direct.trackId === trackId && direct.trackLayoutHash === trackLayoutHash) {
    return direct;
  }
  for (const rec of Object.values(records)) {
    if (rec.trackId === trackId && rec.trackLayoutHash === trackLayoutHash) {
      return rec;
    }
  }
  return null;
}

export function findGhostForTrackLayout(
  ghosts: Record<string, GhostRecording>,
  trackId: string,
  trackLayoutHash: string
): GhostRecording | null {
  const key = getTrackTimingKey(trackId, trackLayoutHash);
  const direct = ghosts[key];
  if (direct && direct.trackId === trackId && direct.trackLayoutHash === trackLayoutHash) {
    return direct;
  }
  for (const g of Object.values(ghosts)) {
    if (g.trackId === trackId && g.trackLayoutHash === trackLayoutHash) {
      return g;
    }
  }
  return null;
}

/**
 * Pure validator checking whether a GhostRecording is structurally playable
 * and strictly belongs to the given track ID and layout hash (works identically
 * for preset, editor, real-world, and exported/re-imported tracks).
 */
export function isGhostMatchingTrack(
  ghost: GhostRecording | null | undefined,
  trackId: string,
  trackLayoutHash: string
): ghost is GhostRecording {
  if (!ghost || !trackId || !trackLayoutHash) return false;
  if (!Array.isArray(ghost.samples) || ghost.samples.length < 2) return false;
  return ghost.trackId === trackId && ghost.trackLayoutHash === trackLayoutHash;
}

export function countArchivedRecordsForTrack(
  records: Record<string, TimeAttackRecord>,
  trackId: string,
  activeLayoutHash: string
): number {
  let count = 0;
  for (const rec of Object.values(records)) {
    if (rec.trackId === trackId && rec.trackLayoutHash !== activeLayoutHash) {
      count++;
    }
  }
  return count;
}


