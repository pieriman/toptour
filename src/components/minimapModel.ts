import {
  PROVING_GROUND_HALF_SIZE,
  PROVING_GROUND_ZONES,
  SUSPENSION_RAMPS,
  type SurfaceType,
} from '../physics/surfaces';
import {
  evalLocalCenterline,
  forwardVectorXZ,
  getTrackRoadWidth,
  getTrackSpawnPoint,
  localPointToWorld,
  orderTrackBlocks,
  rightVectorXZ,
  type CustomTrack,
} from '../tracks/trackModel';

export interface MinimapPoint {
  x: number;
  z: number;
}

export interface MinimapProvingZone {
  type: SurfaceType;
  label: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  fillHex: string;
}

export interface MinimapRampRect {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

export interface MinimapStartFinish {
  x: number;
  z: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  halfWidthM: number;
}

export interface MinimapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MinimapTrackGeometry {
  points: MinimapPoint[];
  startFinish: MinimapStartFinish | null;
  roadWidthM: number;
  bounds: MinimapBounds;
}

export interface MinimapProjection {
  centerX: number;
  centerZ: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  canvasWidth: number;
  canvasHeight: number;
}

const ZONE_FILL_HEX: Record<SurfaceType, string> = {
  dirt_mud: '#4c3420',
  gravel: '#a89b84',
  wet_asphalt: '#1e3a5f',
  dry_asphalt: '#334155',
  snow_ice: '#5a8ab0',
  grass: '#2d5227',
};

export function getProvingGroundMinimapData(): {
  bounds: MinimapBounds;
  zones: MinimapProvingZone[];
  ramps: MinimapRampRect[];
} {
  return {
    bounds: {
      minX: -PROVING_GROUND_HALF_SIZE,
      maxX: PROVING_GROUND_HALF_SIZE,
      minZ: -PROVING_GROUND_HALF_SIZE,
      maxZ: PROVING_GROUND_HALF_SIZE,
    },
    zones: PROVING_GROUND_ZONES.map((z) => ({
      type: z.type,
      label: z.label,
      xMin: z.xMin,
      xMax: z.xMax,
      zMin: z.zMin,
      zMax: z.zMax,
      fillHex: ZONE_FILL_HEX[z.type] ?? '#334155',
    })),
    ramps: SUSPENSION_RAMPS.map((r) => ({
      xMin: r.xCenter - r.halfWidth,
      xMax: r.xCenter + r.halfWidth,
      zMin: r.zCenter - r.halfLength,
      zMax: r.zCenter + r.halfLength,
    })),
  };
}

export function buildTrackMinimapGeometry(track: CustomTrack): MinimapTrackGeometry {
  const ordered = orderTrackBlocks(track.blocks);
  const roadWidthM = getTrackRoadWidth(track);
  if (ordered.length === 0) {
    return {
      points: [],
      startFinish: null,
      roadWidthM,
      bounds: { minX: -60, maxX: 60, minZ: -60, maxZ: 60 },
    };
  }

  const samplesPerBlock = ordered.length > 48 ? 6 : 10;
  const points: MinimapPoint[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const pushPoint = (x: number, z: number) => {
    const prev = points[points.length - 1];
    if (prev && Math.hypot(x - prev.x, z - prev.z) < 0.25) return;
    points.push({ x, z });
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  };

  for (let i = 0; i < ordered.length; i += 1) {
    const blk = ordered[i];
    const startStep = i === 0 ? 0 : 1;
    for (let s = startStep; s <= samplesPerBlock; s += 1) {
      const u = s / samplesPerBlock;
      const local = evalLocalCenterline(blk, u);
      const world = localPointToWorld(blk, local.x, local.y, local.z);
      pushPoint(world.wx, world.wz);
    }
  }

  const spawn = getTrackSpawnPoint(track);
  const fwd = forwardVectorXZ(spawn.yawRad);
  const right = rightVectorXZ(spawn.yawRad);
  const pad = Math.max(16, roadWidthM * 0.9);

  if (!Number.isFinite(minX)) {
    minX = spawn.x - 40;
    maxX = spawn.x + 40;
    minZ = spawn.z - 40;
    maxZ = spawn.z + 40;
  }

  return {
    points,
    startFinish: {
      x: spawn.x,
      z: spawn.z,
      fx: fwd.fx,
      fz: fwd.fz,
      rx: right.rx,
      rz: right.rz,
      halfWidthM: roadWidthM * 0.5,
    },
    roadWidthM,
    bounds: {
      minX: minX - pad,
      maxX: maxX + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad,
    },
  };
}

export function computeMinimapProjection(
  bounds: MinimapBounds,
  canvasWidth: number,
  canvasHeight: number,
  paddingPx = 12
): MinimapProjection {
  const spanX = Math.max(40, bounds.maxX - bounds.minX);
  const spanZ = Math.max(40, bounds.maxZ - bounds.minZ);
  const usableW = Math.max(20, canvasWidth - paddingPx * 2);
  const usableH = Math.max(20, canvasHeight - paddingPx * 2);
  const scale = Math.min(usableW / spanX, usableH / spanZ);

  return {
    centerX: (bounds.minX + bounds.maxX) * 0.5,
    centerZ: (bounds.minZ + bounds.maxZ) * 0.5,
    scale,
    offsetX: canvasWidth * 0.5,
    offsetY: canvasHeight * 0.5,
    canvasWidth,
    canvasHeight,
  };
}

export function projectWorldPointToMinimap(
  proj: MinimapProjection,
  worldX: number,
  worldZ: number,
  clampMarginPx = 0
): { x: number; y: number } {
  let x = proj.offsetX + (worldX - proj.centerX) * proj.scale;
  let y = proj.offsetY + (worldZ - proj.centerZ) * proj.scale;
  if (clampMarginPx > 0) {
    x = Math.max(clampMarginPx, Math.min(proj.canvasWidth - clampMarginPx, x));
    y = Math.max(clampMarginPx, Math.min(proj.canvasHeight - clampMarginPx, y));
  }
  return { x, y };
}
