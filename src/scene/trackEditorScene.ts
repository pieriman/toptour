import * as THREE from 'three';
import {
  MAX_TRACK_ELEVATION_M,
  MIN_TRACK_ELEVATION_M,
  SCENERY_CATALOG,
  TRACK_WORLD_LIMIT_M,
  clampTrackElevationM,
  computeSnappedPlacement,
  evalLocalCenterline,
  evaluateConformedTrackTerrainAt,
  evaluateTrackBlockAtWorld,
  getBlockNominalSlopeRatio,
  getBlockPorts,
  getNaturalTrackTerrainHeightAt,
  getOpenTrackPorts,
  getTrackExtentM,
  localPointToWorld,
  type BlockBarrierOverride,
  type BlockType,
  type CustomTrack,
  type EditorTab,
  type EditorTool,
  type RoadWidthOption,
  type SceneryItemType,
  type TrackBarrierMode,
  type TrackBlock,
  type TrackPort,
  type TrackSceneryItem,
} from '../tracks/trackModel';
import {
  sampleCatmullRomCurve,
  type FollowTerrainSplineOptions,
  type FreeDrawNode,
  type FreeDrawSubTool,
} from '../tracks/freeDrawSpline';
import type { ConnectorSpec } from '../tracks/trackModel';
import { conformBlockToTerrain } from '../tracks/trackRoadFeatures';
import { createGhostBlockGeometryGroup } from './trackRenderer';
import { createGhostSceneryGroup } from './trackSceneryRenderer';

export interface FreeDrawOverlayState {
  subTool: FreeDrawSubTool;
  nodes: FreeDrawNode[];
  closed: boolean;
  selectedNodeId: string | null;
  hoveredNodeId?: string | null;
  rawStroke: Array<{ x: number; y: number; z: number }>;
  previewWidthM: RoadWidthOption;
  defaultNodeY: number;
}

export interface ResolvedPlacement {
  entryX: number;
  entryY: number;
  entryZ: number;
  entryYawRad: number;
  entryWidthM: RoadWidthOption;
  snappedPort: TrackPort | null;
  isValid: boolean;
}

export interface EditorPointerResolution {
  worldXZ: { x: number; z: number } | null;
  worldGroundY: number;
  hoveredBlockId: string | null;
  hoveredSceneryId: string | null;
  hoveredFreeDrawNodeId: string | null;
  placement: ResolvedPlacement | null;
}

export interface TrackEditorVisualState {
  track: CustomTrack;
  editorTab: EditorTab;
  tool: EditorTool;
  blockType: BlockType;
  sceneryType: SceneryItemType;
  sceneryScale: number;
  mirror: boolean;
  freeYawRad: number;
  freeElevationM: number;
  followTerrain: boolean;
  blockWidthM: RoadWidthOption;
  hasCurbs: boolean;
  barrierOverride: BlockBarrierOverride;
  continueFromLast: boolean;
  freeDraw: FreeDrawOverlayState;
  resolution: EditorPointerResolution;
}

export interface TrackEditorOverlayRig {
  group: THREE.Group;
  resolvePointer: (
    raycaster: THREE.Raycaster,
    pickableMeshes: THREE.Object3D[],
    state: Omit<TrackEditorVisualState, 'resolution'>
  ) => EditorPointerResolution;
  updatePreview: (state: TrackEditorVisualState) => void;
  dispose: () => void;
}

function makePortMarkerGeometry(): THREE.BufferGeometry {
  // Ring + forward arrow pointing -Z (yaw = 0)
  const pts: number[] = [];
  const segs = 16;
  const r = 1.65;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    pts.push(
      Math.cos(a0) * r,
      0.14,
      Math.sin(a0) * r,
      Math.cos(a1) * r,
      0.14,
      Math.sin(a1) * r
    );
  }
  // Forward chevron along -Z
  pts.push(0, 0.16, -2.9, -1.05, 0.16, -1.55);
  pts.push(0, 0.16, -2.9, 1.05, 0.16, -1.55);
  pts.push(0, 0.16, -2.9, 0, 0.16, 0.6);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

export function buildTrackEditorOverlayRig(): TrackEditorOverlayRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackRes = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Subtle 20m spatial reference grid on ground y = 0 ([-220..+220])
  const limit = TRACK_WORLD_LIMIT_M;
  const step = 20;
  const linePositions: number[] = [];
  for (let v = -limit; v <= limit; v += step) {
    linePositions.push(v, 0.04, -limit, v, 0.04, limit);
    linePositions.push(-limit, 0.04, v, limit, 0.04, v);
  }
  const gridGeo = trackRes(new THREE.BufferGeometry());
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const gridMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
    })
  );
  const baseGridLines = new THREE.LineSegments(gridGeo, gridMat);
  group.add(baseGridLines);

  // Subtle elevated construction frame when freeElevationM > 0
  const elevPlaneGeo = trackRes(new THREE.PlaneGeometry(limit * 2, limit * 2));
  elevPlaneGeo.rotateX(-Math.PI / 2);
  const elevPlaneMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const elevPlane = new THREE.Mesh(elevPlaneGeo, elevPlaneMat);
  elevPlane.visible = false;
  group.add(elevPlane);

  // Ghost block preview
  const ghostMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const ghostCurbMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const ghostHolder = new THREE.Group();
  group.add(ghostHolder);
  let ghostKey = '';
  let ghostDisposables: Array<{ dispose: () => void }> = [];

  // Hover highlight mesh for Paint / Erase tools
  const hoverMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const hoverCurbMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const hoverHolder = new THREE.Group();
  group.add(hoverHolder);
  let hoverKey = '';
  let hoverDisposables: Array<{ dispose: () => void }> = [];

  // Port indicator markers (open Exits / open Entries / active Snap ring)
  const portMarkerGeo = trackRes(makePortMarkerGeometry());
  const exitPortMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.92,
    })
  );
  const entryPortMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
    })
  );
  const activeSnapRingGeo = trackRes(new THREE.RingGeometry(2.1, 2.75, 24));
  activeSnapRingGeo.rotateX(-Math.PI / 2);
  const activeSnapRingMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const activeSnapRing = new THREE.Mesh(activeSnapRingGeo, activeSnapRingMat);
  activeSnapRing.visible = false;
  group.add(activeSnapRing);

  const portMarkersGroup = new THREE.Group();
  group.add(portMarkersGroup);
  let portSignature = '';

  // Free Draw (Vector Pen & Freehand) 3D overlay group
  const freeDrawGroup = new THREE.Group();
  freeDrawGroup.renderOrder = 25;
  group.add(freeDrawGroup);
  const freeDrawSplineHolder = new THREE.Group();
  freeDrawSplineHolder.renderOrder = 25;
  freeDrawGroup.add(freeDrawSplineHolder);
  const freeDrawStrokeHolder = new THREE.Group();
  freeDrawStrokeHolder.renderOrder = 27;
  freeDrawGroup.add(freeDrawStrokeHolder);

  let freeDrawNodeHitMeshes: THREE.Mesh[] = [];
  let freeDrawSplineDisposables: Array<{ dispose: () => void }> = [];
  let freeDrawStrokeDisposables: Array<{ dispose: () => void }> = [];
  let freeDrawSplineSig = '';
  let freeDrawStrokeSig = '';

  const fdNodeGeo = trackRes(new THREE.SphereGeometry(1.75, 14, 10));
  const fdHitSphereGeo = trackRes(new THREE.SphereGeometry(3.8, 10, 8));
  const fdHitMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdNodeRingGeo = trackRes(new THREE.RingGeometry(2.25, 3.0, 22));
  fdNodeRingGeo.rotateX(-Math.PI / 2);
  const fdGroundFootGeo = trackRes(new THREE.RingGeometry(1.2, 1.8, 18));
  fdGroundFootGeo.rotateX(-Math.PI / 2);

  const fdStartNodeMat = trackRes(
    new THREE.MeshBasicMaterial({ color: 0x10b981, depthTest: false, depthWrite: false })
  );
  const fdSelectedNodeMat = trackRes(
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false, depthWrite: false })
  );
  const fdNormalNodeMat = trackRes(
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false, depthWrite: false })
  );
  const fdRingMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdSelectedRingMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdRibbonOpenMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdRibbonClosedMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdLineOpenMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdLineClosedMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdStemMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdStrokeMat = trackRes(
    new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      depthTest: false,
    })
  );
  const fdCursorRing = new THREE.Mesh(fdNodeRingGeo, fdRingMat);
  fdCursorRing.renderOrder = 27;
  fdCursorRing.visible = false;
  freeDrawGroup.add(fdCursorRing);

  const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _hit = new THREE.Vector3();

  function hasNonFlatGround(track: CustomTrack): boolean {
    if (track.terrainProfile && track.terrainProfile !== 'flat') return true;
    return Boolean(
      track.scenery?.some(
        (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
      )
    );
  }

  function intersectTrackGround(
    raycaster: THREE.Raycaster,
    track: CustomTrack
  ): { x: number; y: number; z: number } | null {
    const worldLimit = getTrackExtentM(track);
    if (!hasNonFlatGround(track)) {
      _plane.constant = 0;
      if (raycaster.ray.intersectPlane(_plane, _hit)) {
        if (
          Math.abs(_hit.x) <= worldLimit &&
          Math.abs(_hit.z) <= worldLimit
        ) {
          return { x: _hit.x, y: 0, z: _hit.z };
        }
      }
      return null;
    }

    const ox = raycaster.ray.origin.x;
    const oy = raycaster.ray.origin.y;
    const oz = raycaster.ray.origin.z;
    const dx = raycaster.ray.direction.x;
    const dy = raycaster.ray.direction.y;
    const dz = raycaster.ray.direction.z;

    if (Math.abs(dy) < 1e-4 && dy >= 0) return null;

    const evalDiff = (t: number): number => {
      const px = ox + dx * t;
      const pz = oz + dz * t;
      const py = oy + dy * t;
      return py - getNaturalTrackTerrainHeightAt(track, px, pz);
    };

    const tStart = 4;
    const tEnd = Math.max(1800, worldLimit * 3);
    const step = 12;
    let prevT = tStart;
    let prevDiff = evalDiff(prevT);
    for (let t = tStart + step; t <= tEnd; t += step) {
      const diff = evalDiff(t);
      if (prevDiff >= 0 && diff <= 0) {
        let lo = prevT;
        let hi = t;
        for (let iter = 0; iter < 7; iter++) {
          const mid = 0.5 * (lo + hi);
          if (evalDiff(mid) > 0) lo = mid;
          else hi = mid;
        }
        const tHit = 0.5 * (lo + hi);
        const hx = ox + dx * tHit;
        const hz = oz + dz * tHit;
        if (Math.abs(hx) <= worldLimit && Math.abs(hz) <= worldLimit) {
          return {
            x: hx,
            y: getNaturalTrackTerrainHeightAt(track, hx, hz),
            z: hz,
          };
        }
        return null;
      }
      prevT = t;
      prevDiff = diff;
    }

    _plane.constant = 0;
    if (raycaster.ray.intersectPlane(_plane, _hit)) {
      if (
        Math.abs(_hit.x) <= worldLimit &&
        Math.abs(_hit.z) <= worldLimit
      ) {
        return {
          x: _hit.x,
          y: getNaturalTrackTerrainHeightAt(track, _hit.x, _hit.z),
          z: _hit.z,
        };
      }
    }
    return null;
  }

  function isPlacementInsideBounds(
    entryX: number,
    entryY: number,
    entryZ: number,
    entryYawRad: number,
    blockType: BlockType,
    mirror: boolean,
    roadWidthM: RoadWidthOption,
    worldLimit: number = TRACK_WORLD_LIMIT_M
  ): boolean {
    if (
      Math.abs(entryX) > worldLimit ||
      Math.abs(entryZ) > worldLimit ||
      entryY < MIN_TRACK_ELEVATION_M - 0.5 ||
      entryY > MAX_TRACK_ELEVATION_M + 0.5
    ) {
      return false;
    }
    const exitLocal = evalLocalCenterline(
      { type: blockType, mirror, roadWidthM, entryWidthM: roadWidthM },
      1
    );
    const cos = Math.cos(entryYawRad);
    const sin = Math.sin(entryYawRad);
    const ex = entryX + exitLocal.x * cos + exitLocal.z * sin;
    const ez = entryZ - exitLocal.x * sin + exitLocal.z * cos;
    return (
      Math.abs(ex) <= worldLimit + 15 &&
      Math.abs(ez) <= worldLimit + 15
    );
  }

  function isSceneryPlacementValid(
    track: CustomTrack,
    wx: number,
    wz: number,
    sceneryType: SceneryItemType,
    scale: number
  ): boolean {
    const worldLimit = getTrackExtentM(track);
    if (Math.abs(wx) > worldLimit || Math.abs(wz) > worldLimit) {
      return false;
    }
    const spec = SCENERY_CATALOG[sceneryType];
    const clearanceMargin = spec.isWater
      ? 1.5
      : Math.min(5.0, spec.baseRadiusM * scale * 0.42);

    for (const block of track.blocks) {
      const sample = evaluateTrackBlockAtWorld(block, wx, wz);
      if (!sample.insideCell) continue;
      // Water can sit directly underneath elevated bridges (height >= 1.8m)
      if (spec.isWater && sample.height >= 1.8) continue;
      if (!spec.isWater && sample.height >= 5.5) continue;
      if (sample.onRoad || sample.signedRoadMargin > -clearanceMargin) {
        return false;
      }
    }
    return true;
  }

  function resolvePointer(
    raycaster: THREE.Raycaster,
    pickableMeshes: THREE.Object3D[],
    state: Omit<TrackEditorVisualState, 'resolution'>
  ): EditorPointerResolution {
    const worldLimit = getTrackExtentM(state.track);
    // 0. Free Draw Mode (Vector Pen / Freehand)
    if (state.editorTab === 'freedraw') {
      let hoveredFreeDrawNodeId: string | null = null;
      if (freeDrawNodeHitMeshes.length > 0) {
        const nodeHits = raycaster.intersectObjects(freeDrawNodeHitMeshes, false);
        for (const h of nodeHits) {
          const nId = h.object.userData?.freeDrawNodeId;
          if (typeof nId === 'string') {
            hoveredFreeDrawNodeId = nId;
            break;
          }
        }
      }

      let worldXZ: { x: number; z: number } | null = null;
      let worldGroundY = 0;
      if (state.followTerrain && state.freeDraw.defaultNodeY === 0) {
        const groundHit = intersectTrackGround(raycaster, state.track);
        if (groundHit) {
          worldXZ = { x: groundHit.x, z: groundHit.z };
          worldGroundY = groundHit.y;
        }
      } else {
        _plane.constant = -clampTrackElevationM(state.freeDraw.defaultNodeY);
        if (raycaster.ray.intersectPlane(_plane, _hit)) {
          if (
            Math.abs(_hit.x) <= worldLimit &&
            Math.abs(_hit.z) <= worldLimit
          ) {
            worldXZ = { x: _hit.x, z: _hit.z };
            worldGroundY = getNaturalTrackTerrainHeightAt(state.track, _hit.x, _hit.z);
          }
        }
      }
      return {
        worldXZ,
        worldGroundY,
        hoveredBlockId: null,
        hoveredSceneryId: null,
        hoveredFreeDrawNodeId,
        placement: null,
      };
    }

    // 1. Raycast existing 3D blocks and scenery items for Erase / Paint picking
    let hoveredBlockId: string | null = null;
    let hoveredSceneryId: string | null = null;
    if (pickableMeshes.length > 0) {
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      for (const hit of hits) {
        const bId = hit.object.userData?.trackBlockId;
        const sId = hit.object.userData?.sceneryItemId;
        if (state.editorTab === 'scenery') {
          if (!hoveredSceneryId && typeof sId === 'string') {
            hoveredSceneryId = sId;
          }
          if (!hoveredBlockId && typeof bId === 'string') {
            hoveredBlockId = bId;
          }
        } else {
          if (!hoveredBlockId && typeof bId === 'string') {
            hoveredBlockId = bId;
          }
          if (!hoveredSceneryId && typeof sId === 'string') {
            hoveredSceneryId = sId;
          }
        }
        if (hoveredBlockId && hoveredSceneryId) break;
      }
    }

    // 2. Raycast ground (undulating terrain for Scenery or Terrain-Following Blocks) or flat plane
    let worldXZ: { x: number; z: number } | null = null;
    let worldGroundY = 0;
    if (state.editorTab === 'scenery' || (state.followTerrain && state.freeElevationM === 0)) {
      const groundHit = intersectTrackGround(raycaster, state.track);
      if (groundHit) {
        worldXZ = { x: groundHit.x, z: groundHit.z };
        worldGroundY = groundHit.y;
      }
    } else {
      _plane.constant = -state.freeElevationM;
      if (raycaster.ray.intersectPlane(_plane, _hit)) {
        if (
          Math.abs(_hit.x) <= worldLimit &&
          Math.abs(_hit.z) <= worldLimit
        ) {
          worldXZ = { x: _hit.x, z: _hit.z };
          worldGroundY = getNaturalTrackTerrainHeightAt(state.track, _hit.x, _hit.z);
        }
      }
    }

    if (state.editorTab === 'scenery') {
      let placement: ResolvedPlacement | null = null;
      if (worldXZ) {
        const entryX = Math.round(worldXZ.x);
        const entryZ = Math.round(worldXZ.z);
        const scY =
          state.sceneryType === 'lake_pond' || state.sceneryType === 'river_segment'
            ? 0
            : state.sceneryType === 'hill_gentle' || state.sceneryType === 'mountain_rock'
              ? getNaturalTrackTerrainHeightAt(state.track, entryX, entryZ)
              : evaluateConformedTrackTerrainAt(state.track, entryX, entryZ).height;
        placement = {
          entryX,
          entryY: scY,
          entryZ,
          entryYawRad: state.freeYawRad,
          entryWidthM: state.blockWidthM,
          snappedPort: null,
          isValid: isSceneryPlacementValid(
            state.track,
            entryX,
            entryZ,
            state.sceneryType,
            state.sceneryScale
          ),
        };
      }
      return {
        worldXZ,
        worldGroundY,
        hoveredBlockId,
        hoveredSceneryId,
        hoveredFreeDrawNodeId: null,
        placement,
      };
    }

    // 3. Magnetic Port-to-Port Snapping (Blocks tab)
    const open = getOpenTrackPorts(state.track.blocks);
    const allOpenPorts: TrackPort[] = [...open.openExits, ...open.openEntries];

    let snappedPort: TrackPort | null = null;
    if (worldXZ && allOpenPorts.length > 0) {
      let bestDist = state.continueFromLast ? 10 : 14;
      for (const port of allOpenPorts) {
        const d = Math.hypot(worldXZ.x - port.x, worldXZ.z - port.z);
        if (d <= bestDist) {
          bestDist = d;
          snappedPort = port;
        }
      }
    }

    if (!snappedPort && state.continueFromLast && open.openExits.length > 0) {
      const lastBlock = state.track.blocks[state.track.blocks.length - 1];
      snappedPort =
        (lastBlock && open.openExits.find((p) => p.blockId === lastBlock.id)) ||
        open.openExits[open.openExits.length - 1];
    }

    let placement: ResolvedPlacement | null = null;
    if (snappedPort) {
      const snap = computeSnappedPlacement(snappedPort, {
        type: state.blockType,
        mirror: state.mirror,
        roadWidthM: state.blockWidthM,
      });
      placement = {
        ...snap,
        snappedPort,
        isValid: isPlacementInsideBounds(
          snap.entryX,
          snap.entryY,
          snap.entryZ,
          snap.entryYawRad,
          state.blockType,
          state.mirror,
          state.blockWidthM,
          worldLimit
        ),
      };
    } else if (worldXZ) {
      // Snap free placement to 2m steps; follow underlying terrain elevation when Segui Paesaggio is enabled
      const entryX = Math.round(worldXZ.x / 2) * 2;
      const entryZ = Math.round(worldXZ.z / 2) * 2;
      const baseTerrainY = state.followTerrain
        ? Math.round(getNaturalTrackTerrainHeightAt(state.track, entryX, entryZ) * 10) / 10
        : 0;
      const entryY = clampTrackElevationM(baseTerrainY + state.freeElevationM);
      placement = {
        entryX,
        entryY,
        entryZ,
        entryYawRad: state.freeYawRad,
        entryWidthM: state.blockWidthM,
        snappedPort: null,
        isValid: isPlacementInsideBounds(
          entryX,
          entryY,
          entryZ,
          state.freeYawRad,
          state.blockType,
          state.mirror,
          state.blockWidthM,
          worldLimit
        ),
      };
    }

    return {
      worldXZ,
      worldGroundY,
      hoveredBlockId,
      hoveredSceneryId,
      hoveredFreeDrawNodeId: null,
      placement,
    };
  }

  function rebuildGhost(
    blockType: BlockType,
    mirror: boolean,
    roadWidthM: RoadWidthOption,
    entryWidthM: RoadWidthOption,
    hasCurbs: boolean,
    barrierMode: TrackBarrierMode,
    barrierOverride: BlockBarrierOverride,
    entryY: number,
    entrySlopeRatio = 0,
    exitSlopeRatio = 0,
    connector?: ConnectorSpec
  ) {
    while (ghostHolder.children.length > 0) {
      ghostHolder.remove(ghostHolder.children[0]);
    }
    for (const d of ghostDisposables) {
      d.dispose();
    }
    const res = createGhostBlockGeometryGroup(
      {
        type: connector ? 'connector' : blockType,
        mirror,
        roadWidthM,
        entryWidthM,
        entrySlopeRatio,
        exitSlopeRatio,
        hasCurbs,
        barrierMode,
        barrierOverride,
        entryY,
        connector,
      },
      ghostMat,
      ghostCurbMat
    );
    ghostHolder.add(res.group);
    ghostDisposables = res.disposables;
  }

  function rebuildHoverHighlight(block: TrackBlock) {
    while (hoverHolder.children.length > 0) {
      hoverHolder.remove(hoverHolder.children[0]);
    }
    for (const d of hoverDisposables) {
      d.dispose();
    }
    const res = createGhostBlockGeometryGroup(
      {
        type: block.type,
        mirror: block.mirror,
        roadWidthM: block.roadWidthM,
        entryWidthM: block.entryWidthM ?? block.roadWidthM,
        entrySlopeRatio: block.entrySlopeRatio ?? 0,
        exitSlopeRatio: block.exitSlopeRatio ?? 0,
        hasCurbs: false,
        barrierMode: 'road',
        barrierOverride: 'off',
        connector: block.connector,
      },
      hoverMat,
      hoverCurbMat
    );
    hoverHolder.add(res.group);
    hoverDisposables = res.disposables;
  }

  function syncPortMarkers(blocks: TrackBlock[]) {
    const open = getOpenTrackPorts(blocks);
    const sig = [
      ...open.openExits.map((p) => `x:${p.blockId}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)},${p.yawRad.toFixed(2)}`),
      ...open.openEntries.map((p) => `e:${p.blockId}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)},${p.yawRad.toFixed(2)}`),
    ].join('|');

    if (sig === portSignature) return;
    portSignature = sig;

    while (portMarkersGroup.children.length > 0) {
      portMarkersGroup.remove(portMarkersGroup.children[0]);
    }

    for (const port of open.openExits) {
      const m = new THREE.LineSegments(portMarkerGeo, exitPortMat);
      m.position.set(port.x, port.y + 0.08, port.z);
      m.rotation.y = port.yawRad;
      portMarkersGroup.add(m);
    }

    for (const port of open.openEntries) {
      const m = new THREE.LineSegments(portMarkerGeo, entryPortMat);
      m.position.set(port.x, port.y + 0.08, port.z);
      m.rotation.y = port.yawRad;
      portMarkersGroup.add(m);
    }
  }

  function disposeGhostChildren(holder: THREE.Group, list: Array<{ dispose: () => void }>) {
    while (holder.children.length > 0) {
      holder.remove(holder.children[0]);
    }
    for (const d of list) {
      d.dispose();
    }
    holder.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
  }

  function rebuildSceneryGhost(sceneryType: SceneryItemType, scale: number) {
    disposeGhostChildren(ghostHolder, ghostDisposables);
    const scGroup = createGhostSceneryGroup(sceneryType, scale, ghostMat);
    ghostHolder.add(scGroup);
    ghostDisposables = [];
  }

  function rebuildSceneryHover(item: TrackSceneryItem) {
    disposeGhostChildren(hoverHolder, hoverDisposables);
    const scGroup = createGhostSceneryGroup(item.type, item.scale, hoverMat);
    hoverHolder.add(scGroup);
    hoverDisposables = [];
  }

  function rebuildFreeDrawSpline(
    fd: FreeDrawOverlayState,
    track: CustomTrack,
    followTerrain: boolean
  ) {
    while (freeDrawSplineHolder.children.length > 0) {
      freeDrawSplineHolder.remove(freeDrawSplineHolder.children[0]);
    }
    for (const d of freeDrawSplineDisposables) {
      d.dispose();
    }
    freeDrawSplineDisposables = [];
    freeDrawNodeHitMeshes = [];

    const followOpts: FollowTerrainSplineOptions | undefined = followTerrain
      ? {
          enabled: true,
          sampleNaturalY: (x, z) => getNaturalTrackTerrainHeightAt(track, x, z),
          smoothRadiusM: 10,
        }
      : undefined;

    const { nodes, closed, selectedNodeId, hoveredNodeId, previewWidthM } = fd;
    if (nodes.length >= 2) {
      const samples = sampleCatmullRomCurve(nodes, closed, 18, followOpts);
      if (samples.length >= 2) {
        const halfW = previewWidthM * 0.5;
        const ribbonPositions: number[] = [];
        const ribbonIndices: number[] = [];
        const centerPositions: number[] = [];

        for (let i = 0; i < samples.length; i++) {
          const s = samples[i];
          // Right perpendicular in XZ: (-tz, tx)
          const rx = -s.tz;
          const rz = s.tx;
          const yRibbon = s.y + 0.18;
          ribbonPositions.push(
            s.x - rx * halfW,
            yRibbon,
            s.z - rz * halfW,
            s.x + rx * halfW,
            yRibbon,
            s.z + rz * halfW
          );
          centerPositions.push(s.x, s.y + 0.28, s.z);
          if (i < samples.length - 1) {
            const b = i * 2;
            ribbonIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          }
        }

        const ribbonGeo = new THREE.BufferGeometry();
        ribbonGeo.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(ribbonPositions, 3)
        );
        ribbonGeo.setIndex(ribbonIndices);
        ribbonGeo.computeVertexNormals();
        freeDrawSplineDisposables.push(ribbonGeo);
        const ribbonMesh = new THREE.Mesh(
          ribbonGeo,
          closed && nodes.length >= 3 ? fdRibbonClosedMat : fdRibbonOpenMat
        );
        ribbonMesh.renderOrder = 25;
        freeDrawSplineHolder.add(ribbonMesh);

        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(centerPositions, 3)
        );
        freeDrawSplineDisposables.push(lineGeo);
        const centerLine = new THREE.Line(
          lineGeo,
          closed && nodes.length >= 3 ? fdLineClosedMat : fdLineOpenMat
        );
        centerLine.renderOrder = 26;
        freeDrawSplineHolder.add(centerLine);
      }
    }

    // Elevation stems & draggable node spheres
    const stemPositions: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const isSelected = node.id === selectedNodeId;
      const isHovered = node.id === hoveredNodeId;
      const isStart = i === 0;
      const groundY = getNaturalTrackTerrainHeightAt(track, node.x, node.z);
      const displayY = followTerrain && !node.manualY ? groundY : node.y;

      if (Math.abs(displayY - groundY) > 0.35) {
        stemPositions.push(node.x, groundY + 0.05, node.z, node.x, displayY, node.z);
        const footRing = new THREE.Mesh(fdGroundFootGeo, fdSelectedRingMat);
        footRing.renderOrder = 27;
        footRing.position.set(node.x, groundY + 0.08, node.z);
        freeDrawSplineHolder.add(footRing);
      }

      const sphere = new THREE.Mesh(
        fdNodeGeo,
        isSelected ? fdSelectedNodeMat : isStart ? fdStartNodeMat : fdNormalNodeMat
      );
      sphere.renderOrder = 27;
      const scale = isHovered ? 1.28 : isSelected ? 1.18 : 1.0;
      sphere.scale.setScalar(scale);
      sphere.position.set(node.x, displayY + 0.65, node.z);
      freeDrawSplineHolder.add(sphere);

      const ring = new THREE.Mesh(
        fdNodeRingGeo,
        isSelected ? fdSelectedRingMat : fdRingMat
      );
      ring.renderOrder = 27;
      ring.scale.setScalar(scale);
      ring.position.set(node.x, displayY + 0.28, node.z);
      freeDrawSplineHolder.add(ring);

      const hitSphere = new THREE.Mesh(fdHitSphereGeo, fdHitMat);
      hitSphere.position.set(node.x, displayY + 0.65, node.z);
      hitSphere.userData = { freeDrawNodeId: node.id };
      freeDrawSplineHolder.add(hitSphere);
      freeDrawNodeHitMeshes.push(hitSphere);
    }

    if (stemPositions.length > 0) {
      const stemGeo = new THREE.BufferGeometry();
      stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(stemPositions, 3));
      freeDrawSplineDisposables.push(stemGeo);
      const stemSegs = new THREE.LineSegments(stemGeo, fdStemMat);
      stemSegs.renderOrder = 27;
      freeDrawSplineHolder.add(stemSegs);
    }
  }

  function rebuildFreeDrawStroke(rawStroke: Array<{ x: number; y: number; z: number }>) {
    while (freeDrawStrokeHolder.children.length > 0) {
      freeDrawStrokeHolder.remove(freeDrawStrokeHolder.children[0]);
    }
    for (const d of freeDrawStrokeDisposables) {
      d.dispose();
    }
    freeDrawStrokeDisposables = [];

    if (rawStroke.length < 2) return;
    const positions: number[] = [];
    for (const pt of rawStroke) {
      positions.push(pt.x, pt.y + 0.28, pt.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    freeDrawStrokeDisposables.push(geo);
    const strokeLine = new THREE.Line(geo, fdStrokeMat);
    strokeLine.renderOrder = 28;
    freeDrawStrokeHolder.add(strokeLine);
  }

  function updatePreview(state: TrackEditorVisualState): void {
    elevPlane.position.y =
      state.editorTab === 'freedraw'
        ? state.freeDraw.defaultNodeY + 0.01
        : state.freeElevationM + 0.01;
    elevPlane.visible =
      (state.editorTab === 'blocks' && !state.followTerrain && Math.abs(state.freeElevationM) > 0.1) ||
      (state.editorTab === 'freedraw' && !state.followTerrain && Math.abs(state.freeDraw.defaultNodeY) > 0.1);

    portMarkersGroup.visible = state.editorTab === 'blocks';
    syncPortMarkers(state.track.blocks);

    const { hoveredBlockId, hoveredSceneryId, hoveredFreeDrawNodeId, placement } = state.resolution;

    // Free Draw Tab Preview (Vector Pen + Freehand)
    freeDrawGroup.visible = state.editorTab === 'freedraw';
    if (state.editorTab === 'freedraw') {
      ghostHolder.visible = false;
      hoverHolder.visible = false;
      activeSnapRing.visible = false;

      const effectiveHover = state.freeDraw.hoveredNodeId ?? hoveredFreeDrawNodeId;
      const fdSig = [
        state.followTerrain ? '1' : '0',
        state.track.terrainProfile ?? 'flat',
        state.track.terrainSeed ?? 1,
        state.track.biome ?? 'green_plains',
        (state.track.scenery ?? []).filter(
          (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
        ).length,
        state.freeDraw.closed ? '1' : '0',
        state.freeDraw.selectedNodeId ?? '',
        effectiveHover ?? '',
        state.freeDraw.previewWidthM,
        ...state.freeDraw.nodes.map(
          (n) => `${n.id}:${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)},${n.manualY ? 1 : 0}`
        ),
      ].join('|');
      if (fdSig !== freeDrawSplineSig) {
        freeDrawSplineSig = fdSig;
        rebuildFreeDrawSpline(
          {
            ...state.freeDraw,
            hoveredNodeId: effectiveHover,
          },
          state.track,
          state.followTerrain
        );
      }

      const lastPt =
        state.freeDraw.rawStroke.length > 0
          ? state.freeDraw.rawStroke[state.freeDraw.rawStroke.length - 1]
          : null;
      const strokeSig = `${state.freeDraw.rawStroke.length}|${lastPt ? `${lastPt.x.toFixed(1)},${lastPt.y.toFixed(1)},${lastPt.z.toFixed(1)}` : ''}`;
      if (strokeSig !== freeDrawStrokeSig) {
        freeDrawStrokeSig = strokeSig;
        rebuildFreeDrawStroke(state.freeDraw.rawStroke);
      }

      if (
        state.resolution.worldXZ &&
        !hoveredFreeDrawNodeId &&
        state.freeDraw.rawStroke.length === 0
      ) {
        const cursorY = state.followTerrain
          ? state.resolution.worldGroundY + state.freeDraw.defaultNodeY
          : state.freeDraw.defaultNodeY;
        fdCursorRing.visible = true;
        fdCursorRing.position.set(
          state.resolution.worldXZ.x,
          cursorY + 0.22,
          state.resolution.worldXZ.z
        );
      } else {
        fdCursorRing.visible = false;
      }
      return;
    }

    // Scenery Tab Preview / Erase
    if (state.editorTab === 'scenery') {
      activeSnapRing.visible = false;
      if (state.tool === 'erase') {
        ghostHolder.visible = false;
        const hoveredSc = hoveredSceneryId
          ? (state.track.scenery ?? []).find((s) => s.id === hoveredSceneryId) ?? null
          : null;
        if (!hoveredSc) {
          hoverHolder.visible = false;
          return;
        }
        const hKey = `sc|${hoveredSc.id}|${hoveredSc.type}|${hoveredSc.scale.toFixed(2)}`;
        if (hKey !== hoverKey) {
          hoverKey = hKey;
          rebuildSceneryHover(hoveredSc);
        }
        const hGroundY =
          hoveredSc.type === 'lake_pond' || hoveredSc.type === 'river_segment'
            ? 0
            : hoveredSc.type === 'hill_gentle' || hoveredSc.type === 'mountain_rock'
              ? getNaturalTrackTerrainHeightAt(state.track, hoveredSc.x, hoveredSc.z)
              : evaluateConformedTrackTerrainAt(state.track, hoveredSc.x, hoveredSc.z).height;
        hoverHolder.visible = true;
        hoverHolder.position.set(hoveredSc.x, hGroundY + 0.06, hoveredSc.z);
        hoverHolder.rotation.y = hoveredSc.yawRad;
        hoverMat.color.setHex(0xf43f5e);
        return;
      }

      hoverHolder.visible = false;
      if (!placement) {
        ghostHolder.visible = false;
        return;
      }
      const gKey = `sc|${state.sceneryType}|${state.sceneryScale.toFixed(2)}`;
      if (gKey !== ghostKey) {
        ghostKey = gKey;
        rebuildSceneryGhost(state.sceneryType, state.sceneryScale);
      }
      ghostHolder.visible = true;
      ghostHolder.position.set(placement.entryX, placement.entryY + 0.04, placement.entryZ);
      ghostHolder.rotation.y = state.freeYawRad;
      ghostMat.color.setHex(placement.isValid ? 0x34d399 : 0xf43f5e);
      return;
    }

    // 1. Erase / Paint highlight over picked block
    if (state.tool === 'erase' || state.tool === 'paint') {
      ghostHolder.visible = false;
      activeSnapRing.visible = false;
      const hoveredBlock = hoveredBlockId
        ? state.track.blocks.find((b) => b.id === hoveredBlockId) ?? null
        : null;
      if (!hoveredBlock) {
        hoverHolder.visible = false;
        return;
      }

      const hKey = `${hoveredBlock.id}|${hoveredBlock.type}|${hoveredBlock.mirror ? 1 : 0}|${hoveredBlock.roadWidthM}|${hoveredBlock.entryWidthM ?? hoveredBlock.roadWidthM}`;
      if (hKey !== hoverKey) {
        hoverKey = hKey;
        rebuildHoverHighlight(hoveredBlock);
      }
      hoverHolder.visible = true;
      hoverHolder.position.set(
        hoveredBlock.entryX,
        hoveredBlock.entryY + 0.06,
        hoveredBlock.entryZ
      );
      hoverHolder.rotation.y = hoveredBlock.entryYawRad;
      hoverMat.color.setHex(state.tool === 'erase' ? 0xf43f5e : 0x38bdf8);
      return;
    }

    hoverHolder.visible = false;

    // 2. Place mode Ghost preview (either magnetically snapped or free)
    if (!placement) {
      ghostHolder.visible = false;
      activeSnapRing.visible = false;
      return;
    }

    const candSlope = getBlockNominalSlopeRatio({ type: state.blockType });
    const snappedBlk = placement.snappedPort
      ? state.track.blocks.find((b) => b.id === placement.snappedPort!.blockId) ?? null
      : null;
    const neighborSlope = snappedBlk ? getBlockNominalSlopeRatio(snappedBlk) : 0;
    const ghostEntrySlope =
      placement.snappedPort?.kind === 'exit' && candSlope !== 0 && neighborSlope !== 0
        ? 0.5 * (neighborSlope + candSlope)
        : 0;
    const ghostExitSlope =
      placement.snappedPort?.kind === 'entry' && candSlope !== 0 && neighborSlope !== 0
        ? 0.5 * (neighborSlope + candSlope)
        : 0;

    let ghostConnector: ConnectorSpec | undefined;
    if (state.followTerrain && state.freeElevationM === 0) {
      const previewBlock: TrackBlock = {
        id: '_ghost',
        type: state.blockType,
        entryX: placement.entryX,
        entryY: placement.entryY,
        entryZ: placement.entryZ,
        entryYawRad: placement.entryYawRad,
        mirror: state.mirror,
        roadWidthM: state.blockWidthM,
        entryWidthM: placement.entryWidthM,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: state.hasCurbs,
      };
      const conformed = conformBlockToTerrain(state.track, previewBlock, {
        preserveEntryY: Boolean(placement.snappedPort),
      });
      if (conformed.type === 'connector' && conformed.connector) {
        ghostConnector = conformed.connector;
      }
    }

    const activeBarrierMode: TrackBarrierMode = state.track.barrierMode ?? 'circuit';
    const ghostElevatedFlag = placement.entryY > 0.25 ? 1 : 0;
    const gcSig = ghostConnector
      ? `${ghostConnector.endLocalY.toFixed(1)},${(ghostConnector.entrySlopeRatio ?? 0).toFixed(2)},${(ghostConnector.exitSlopeRatio ?? 0).toFixed(2)}`
      : '';
    const gKey = `${state.blockType}|${state.mirror ? 1 : 0}|${state.blockWidthM}|${placement.entryWidthM}|${activeBarrierMode}|${state.barrierOverride}|${ghostElevatedFlag}|${ghostEntrySlope.toFixed(3)}|${ghostExitSlope.toFixed(3)}|${gcSig}`;
    if (gKey !== ghostKey) {
      ghostKey = gKey;
      rebuildGhost(
        state.blockType,
        state.mirror,
        state.blockWidthM,
        placement.entryWidthM,
        state.hasCurbs,
        activeBarrierMode,
        state.barrierOverride,
        placement.entryY,
        ghostEntrySlope,
        ghostExitSlope,
        ghostConnector
      );
    }

    ghostHolder.visible = true;
    ghostHolder.position.set(
      placement.entryX,
      placement.entryY + 0.03,
      placement.entryZ
    );
    ghostHolder.rotation.y = placement.entryYawRad;
    ghostMat.color.setHex(
      !placement.isValid ? 0xf43f5e : placement.snappedPort ? 0x22d3ee : 0x34d399
    );

    if (placement.snappedPort) {
      activeSnapRing.visible = true;
      activeSnapRing.position.set(
        placement.snappedPort.x,
        placement.snappedPort.y + 0.12,
        placement.snappedPort.z
      );
    } else {
      activeSnapRing.visible = false;
    }

    void getBlockPorts;
    void localPointToWorld;
  }

  function dispose(): void {
    for (const d of ghostDisposables) {
      d.dispose();
    }
    for (const d of hoverDisposables) {
      d.dispose();
    }
    for (const d of freeDrawSplineDisposables) {
      d.dispose();
    }
    for (const d of freeDrawStrokeDisposables) {
      d.dispose();
    }
    for (const d of disposables) {
      d.dispose();
    }
  }

  return {
    group,
    resolvePointer,
    updatePreview,
    dispose,
  };
}
