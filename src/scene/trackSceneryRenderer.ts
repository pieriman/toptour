import * as THREE from 'three';
import type { EnvironmentConfig } from '../physics/environment';
import {
  BIOME_RIVER_CENTER_X,
  COASTAL_ISLAND_SHORE_M,
  PINE_GROVE_OFFSETS,
  evalPlacedReliefAt,
  evaluateConformedTrackTerrainAt,
  getBiomeRiverCenterXAtZ,
  getNaturalTrackTerrainHeightAt,
  getReliefDimensions,
  sanitizeTerrainProfile,
  sanitizeTerrainSeed,
  type CustomTrack,
  type SceneryItemType,
  type TrackBiome,
  type TrackSceneryItem,
} from '../tracks/trackModel';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from './graphicStyle';
import {
  createDioramaTreeCrownGeometry,
  getCachedWaterTileTexture,
  type SurfaceTextureSet,
} from './textures';

export interface TrackSceneryRig {
  group: THREE.Group;
  setTrack: (track: CustomTrack) => void;
  setGraphicStyle: (style: GraphicStyle, grassTexSet: SurfaceTextureSet) => void;
  updateEnvironmentVisuals: (
    env: EnvironmentConfig,
    surfaceWetness: number,
    lampsOnFactor?: number
  ) => void;
  updateAnimation: (dt: number, env: EnvironmentConfig, surfaceWetness: number) => void;
  getPickableMeshes: () => THREE.Object3D[];
  dispose: () => void;
}

/** Deterministic faceted boulder geometry */
function createFacetedBoulderGeo(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.75, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 0.86 + 0.24 * Math.sin(vx * 3.1 + vz * 2.7 + vy * 1.9);
    pos.setXYZ(i, vx * n, Math.max(-0.2, vy * 0.72 * n + 0.55), vz * n);
  }
  const flat = geo.index ? geo.toNonIndexed() : geo;
  if (flat !== geo) geo.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** Pitched gable roof geometry for cottages (base y=0, ridge y=1.7) */
function createGableRoofGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hd = d * 0.5;
  // Ridge along X axis
  const positions = [
    // Front slope (-Z)
    -hw, 0, -hd,  hw, 0, -hd,  hw, h, 0,
    -hw, 0, -hd,  hw, h, 0,   -hw, h, 0,
    // Back slope (+Z)
    hw, 0, hd,   -hw, 0, hd,  -hw, h, 0,
    hw, 0, hd,   -hw, h, 0,    hw, h, 0,
    // Left gable (-X)
    -hw, 0, hd,  -hw, 0, -hd, -hw, h, 0,
    // Right gable (+X)
    hw, 0, -hd,   hw, 0, hd,   hw, h, 0,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Faceted low-poly radial hill/mountain geometry whose height matches evalPlacedReliefAt
 * exactly at every ring vertex, with optional snow vertex coloring for mountains.
 */
function createReliefMeshGeometry(type: 'hill_gentle' | 'mountain_rock'): THREE.BufferGeometry {
  const isMtn = type === 'mountain_rock';
  const { rx, rz } = getReliefDimensions(type, 1);
  const rings = isMtn ? 9 : 8;
  const sectors = isMtn ? 14 : 14;

  const ringPts: Array<Array<{ x: number; y: number; z: number }>> = [];
  for (let rIdx = 1; rIdx <= rings; rIdx++) {
    const frac = rIdx / rings;
    const row: Array<{ x: number; y: number; z: number }> = [];
    for (let s = 0; s < sectors; s++) {
      const ang = (s / sectors) * Math.PI * 2 + (rIdx % 2 === 1 ? Math.PI / sectors : 0);
      // Slight low-poly faceted organic asymmetry along perimeter (inside safe footprint)
      const jitter = rIdx < rings ? 0.94 + 0.08 * Math.sin(s * 2.3 + rIdx * 1.7) : 1.0;
      const lx = Math.cos(ang) * frac * rx * jitter;
      const lz = Math.sin(ang) * frac * rz * jitter;
      const evalRes = evalPlacedReliefAt({ type, x: 0, z: 0, yawRad: 0, scale: 1 }, lx, lz);
      row.push({ x: lx, y: Math.max(-0.08, evalRes.height), z: lz });
    }
    ringPts.push(row);
  }

  const apex = evalPlacedReliefAt({ type, x: 0, z: 0, yawRad: 0, scale: 1 }, 0, 0);
  const maxH = Math.max(1, apex.height);

  const positions: number[] = [];
  const colors: number[] = [];

  const cSnow = new THREE.Color('#ebeff3');
  const cRock = new THREE.Color('#86827a');
  const cMoss = new THREE.Color('#6f875e');
  const cHillBase = new THREE.Color('#6f875e');
  const cHillTop = new THREE.Color('#7b8f64');
  const cTmp = new THREE.Color();

  const pushTri = (
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
    c: { x: number; y: number; z: number }
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const avgH = (a.y + b.y + c.y) / (3 * maxH);
    if (isMtn) {
      if (avgH > 0.60) {
        cTmp.copy(cSnow);
      } else if (avgH > 0.22) {
        cTmp.copy(cRock);
      } else {
        cTmp.copy(cMoss);
      }
    } else {
      cTmp.copy(cHillBase).lerp(cHillTop, Math.min(1, Math.max(0, avgH)));
    }
    colors.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
  };

  // Apex fan
  const topPt = { x: 0, y: apex.height, z: 0 };
  const firstRing = ringPts[0];
  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    // CCW when viewed from +Y
    pushTri(topPt, firstRing[next], firstRing[s]);
  }

  // Side quads between rings
  for (let rIdx = 0; rIdx < rings - 1; rIdx++) {
    const rA = ringPts[rIdx];
    const rB = ringPts[rIdx + 1];
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      pushTri(rA[s], rA[next], rB[next]);
      pushTri(rA[s], rB[next], rB[s]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}



/** Builds biomechanical river ribbon mesh for the 'lake_river' biome */
function createBiomeRiverGeometry(widthM: number, yPos: number): THREE.BufferGeometry {
  const segs = 160;
  const zMin = -490;
  const zMax = 490;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = widthM * 0.5;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = zMin + (zMax - zMin) * t;
    const cx = getBiomeRiverCenterXAtZ(z);
    positions.push(cx - halfW, yPos, z, cx + halfW, yPos, z);
    uvs.push(0, t * 36, 1, t * 36);
    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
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
 * Creates a lightweight translucent hologram preview mesh for Scenery placement in the editor.
 */
export function createGhostSceneryGroup(
  type: SceneryItemType,
  scale: number,
  mat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const s = Math.max(0.5, scale);

  switch (type) {
    case 'tree_single': {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1 * s, 6.8 * s, 6), mat);
      cone.position.y = 4.2 * s;
      g.add(cone);
      break;
    }
    case 'pine_grove': {
      for (const off of PINE_GROVE_OFFSETS) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.9 * off.scale * s, 6.2 * off.scale * s, 6),
          mat
        );
        cone.position.set(off.lx * s, 3.8 * off.scale * s, off.lz * s);
        g.add(cone);
      }
      break;
    }
    case 'rock_boulder': {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75 * s, 0), mat);
      rock.scale.set(1, 0.72, 1);
      rock.position.y = 0.8 * s;
      g.add(rock);
      break;
    }
    case 'cottage': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(6.2 * s, 3.8 * s, 5.0 * s), mat);
      box.position.y = 1.9 * s;
      g.add(box);
      break;
    }
    case 'pit_garage': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(10.6 * s, 3.8 * s, 6.6 * s), mat);
      box.position.y = 1.9 * s;
      g.add(box);
      break;
    }
    case 'grandstand': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(12.0 * s, 4.8 * s, 6.2 * s), mat);
      box.position.y = 2.4 * s;
      g.add(box);
      break;
    }
    case 'streetlamp': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.24 * s, 6.2 * s, 6), mat);
      pole.position.y = 3.1 * s;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.4 * s, 0.25 * s, 0.45 * s), mat);
      head.position.set(0.55 * s, 6.1 * s, 0);
      g.add(pole, head);
      break;
    }
    case 'hill_gentle':
    case 'mountain_rock': {
      const geo = createReliefMeshGeometry(type);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(s);
      g.add(mesh);
      break;
    }
    case 'lake_pond': {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(14.5 * s, 14.5 * s, 0.2, 20), mat);
      disc.scale.set(1.03, 1, 0.84);
      disc.position.y = 0.12;
      g.add(disc);
      break;
    }
    case 'river_segment': {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(13.6 * s, 0.18, 32 * s), mat);
      strip.position.y = 0.12;
      g.add(strip);
      break;
    }
    case 'city_building': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(14 * s, 12 * s, 14 * s), mat);
      box.position.y = 6 * s;
      g.add(box);
      break;
    }
  }

  return g;
}

export function buildTrackSceneryRenderer(isSoftwareGl: boolean): TrackSceneryRig {
  const group = new THREE.Group();
  const baseDisposables: Array<{ dispose: () => void }> = [];
  const trackBase = <T extends { dispose: () => void }>(item: T): T => {
    baseDisposables.push(item);
    return item;
  };

  let dynamicDisposables: Array<{ dispose: () => void }> = [];
  const dynamicGroup = new THREE.Group();
  group.add(dynamicGroup);

  const biomeGroup = new THREE.Group();
  group.add(biomeGroup);

  let pickableMeshes: THREE.Object3D[] = [];
  let lampGlowInst: THREE.InstancedMesh | null = null;
  let lampBulbInst: THREE.InstancedMesh | null = null;
  let currentBiome: TrackBiome = 'green_plains';
  let lastSceneryBuildKey = '';
  let animTime = 0;

  // --- Shared Geometries & Materials (cached textures never disposed per-instance) ---
  const waterTex = getCachedWaterTileTexture(3, 3);

  const waterMat = trackBase(
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      map: waterTex,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    })
  );

  const seaWaterTex = getCachedWaterTileTexture(42, 42);
  const seaMat = trackBase(
    new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      map: seaWaterTex,
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 0.8,
      transparent: true,
      opacity: 0.9,
    })
  );

  const riverBedMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x3f3728,
      roughness: 0.95,
      metalness: 0.0,
    })
  );

  const shoreSandMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0xc2b280,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const islandGrassMat = trackBase(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  // Biome: Lake & River objects
  const biomeRiverGroup = new THREE.Group();
  const riverBedMesh = new THREE.Mesh(
    trackBase(createBiomeRiverGeometry(27, -0.05)),
    riverBedMat
  );
  const riverWaterMesh = new THREE.Mesh(
    trackBase(createBiomeRiverGeometry(23, 0.035)),
    waterMat
  );
  // Subtle scenic side basin widening river near (-165, -145)
  const basinCenterX = BIOME_RIVER_CENTER_X - 10;
  const basinGeo = trackBase(new THREE.CircleGeometry(24, 20));
  basinGeo.rotateX(-Math.PI / 2);
  const basinWaterMesh = new THREE.Mesh(basinGeo, waterMat);
  basinWaterMesh.position.set(basinCenterX, 0.036, -145);
  biomeRiverGroup.add(riverBedMesh, riverWaterMesh, basinWaterMesh);
  biomeGroup.add(biomeRiverGroup);

  // Biome: Coastal Island objects
  const coastalIslandGroup = new THREE.Group();
  const islandSize = COASTAL_ISLAND_SHORE_M * 2;
  const islandTopGeo = trackBase(new THREE.PlaneGeometry(islandSize, islandSize));
  const iUv = islandTopGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < iUv.count; i++) {
    iUv.setXY(i, iUv.getX(i) * 44, iUv.getY(i) * 44);
  }
  islandTopGeo.rotateX(-Math.PI / 2);
  const islandTopMesh = new THREE.Mesh(islandTopGeo, islandGrassMat);
  islandTopMesh.position.y = -0.04;
  islandTopMesh.visible = false;
  islandTopMesh.receiveShadow = !isSoftwareGl;

  // Sandy beach rim slightly below island top & slightly wider
  const beachGeo = trackBase(new THREE.PlaneGeometry(islandSize + 20, islandSize + 20));
  beachGeo.rotateX(-Math.PI / 2);
  const beachMesh = new THREE.Mesh(beachGeo, shoreSandMat);
  beachMesh.position.y = -0.095;

  // Surrounding ocean extending to horizon (3200x3200m at y = -0.15)
  const oceanGeo = trackBase(new THREE.PlaneGeometry(3200, 3200));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMesh = new THREE.Mesh(oceanGeo, seaMat);
  oceanMesh.position.y = -0.15;

  coastalIslandGroup.add(oceanMesh, beachMesh, islandTopMesh);
  biomeGroup.add(coastalIslandGroup);

  // --- Shared Scenery Geometries & Materials ---
  const trunkGeo = trackBase(new THREE.CylinderGeometry(0.28, 0.44, 2.3, 5));
  trunkGeo.translate(0, 1.15, 0);
  const crownLowGeo = trackBase(new THREE.ConeGeometry(2.1, 4.6, 6));
  crownLowGeo.translate(0, 4.0, 0);
  const crownHighGeo = trackBase(new THREE.ConeGeometry(1.5, 3.6, 6));
  crownHighGeo.translate(0, 6.0, 0);
  const dioramaCrownGeo = trackBase(createDioramaTreeCrownGeometry(1.32, 1.35, 1.0));

  const boulderGeo = trackBase(createFacetedBoulderGeo());
  const cottageWallGeo = trackBase(new THREE.BoxGeometry(6.2, 2.8, 5.0));
  cottageWallGeo.translate(0, 1.4, 0);
  const cottageRoofGeo = trackBase(createGableRoofGeo(6.8, 2.0, 5.6));
  cottageRoofGeo.translate(0, 2.8, 0);

  const pitBodyGeo = trackBase(new THREE.BoxGeometry(10.6, 3.6, 6.6));
  pitBodyGeo.translate(0, 1.8, 0);
  const pitRoofTrimGeo = trackBase(new THREE.BoxGeometry(10.8, 0.42, 6.8));
  pitRoofTrimGeo.translate(0, 3.7, 0);
  const pitDoorGeo = trackBase(new THREE.BoxGeometry(9.2, 2.45, 0.25));
  pitDoorGeo.translate(0, 1.25, 3.25);

  const standBaseGeo = trackBase(new THREE.BoxGeometry(12.0, 2.2, 6.2));
  standBaseGeo.translate(0, 1.1, 0);
  const standSeatGeo = trackBase(new THREE.BoxGeometry(11.6, 1.1, 4.2));
  standSeatGeo.translate(0, 2.45, 0.5);
  const standRoofGeo = trackBase(new THREE.BoxGeometry(12.2, 0.28, 5.8));
  standRoofGeo.translate(0, 4.9, 0.2);

  const lampPoleGeo = trackBase(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 6));
  lampPoleGeo.translate(0, 3.1, 0);
  const lampArmGeo = trackBase(new THREE.BoxGeometry(1.35, 0.14, 0.18));
  lampArmGeo.translate(0.55, 6.12, 0);
  const lampBulbGeo = trackBase(new THREE.BoxGeometry(0.52, 0.14, 0.34));
  lampBulbGeo.translate(1.05, 6.02, 0);
  const lampGlowGeo = trackBase(new THREE.CircleGeometry(6.2, 16));
  lampGlowGeo.rotateX(-Math.PI / 2);
  lampGlowGeo.translate(1.05, 0.055, 0);

  const hillGeo = trackBase(createReliefMeshGeometry('hill_gentle'));
  const mountainGeo = trackBase(createReliefMeshGeometry('mountain_rock'));

  const unitCityBoxGeo = trackBase(new THREE.BoxGeometry(1, 1, 1));
  unitCityBoxGeo.translate(0, 0.5, 0);

  const cityWallMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const cityPlinthMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.buildingPlinthHex,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const cityRoofMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0x5c646e,
      roughness: 0.88,
      metalness: 0.04,
    })
  );

  const trunkMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.foliageTrunkHex,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const pineMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: false,
    })
  );
  const rockMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.rockWarmHex,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    })
  );
  const cottageWallMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0xf2e9dc, roughness: 0.92, metalness: 0.0 })
  );
  const cottageRoofMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0xc4674a,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
    })
  );
  const pitBodyMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.86, metalness: 0.02 })
  );
  const pitTrimMat = trackBase(
    new THREE.MeshStandardMaterial({ color: PASTELLO_PALETTE.curbCoralNum, roughness: 0.72, metalness: 0.04 })
  );
  const pitDoorMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.70, metalness: 0.18 })
  );
  const standBaseMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.84, metalness: 0.08 })
  );
  const standSeatMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65, metalness: 0.05 })
  );
  const standRoofMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5, metalness: 0.25 })
  );
  const lampPoleMat = trackBase(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.68 })
  );
  const lampBulbMat = trackBase(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 0.15,
      roughness: 0.25,
    })
  );
  const lampGlowMat = trackBase(
    new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  void mountainGeo;
  void hillGeo;

  const pickMat = trackBase(
    new THREE.MeshBasicMaterial({
      visible: false,
    })
  );

  function clearDynamic(): void {
    while (dynamicGroup.children.length > 0) {
      dynamicGroup.remove(dynamicGroup.children[0]);
    }
    for (const d of dynamicDisposables) {
      d.dispose();
    }
    dynamicDisposables = [];
    pickableMeshes = [];
    lampGlowInst = null;
    lampBulbInst = null;
    pineLowInst = null;
    pineHighInst = null;
  }

  function applyBiomeState(biome: TrackBiome): void {
    currentBiome = biome;
    biomeRiverGroup.visible = biome === 'lake_river';
    coastalIslandGroup.visible = biome === 'coastal_island';
  }

  function setTrack(track: CustomTrack): void {
    const biome = track.biome ?? 'green_plains';
    applyBiomeState(biome);

    const scenery: TrackSceneryItem[] = track.scenery ?? [];
    const profile = sanitizeTerrainProfile(track.terrainProfile);
    const seed = sanitizeTerrainSeed(track.terrainSeed);
    const hasAnchoredObjects = scenery.some(
      (s) =>
        s.type !== 'hill_gentle' &&
        s.type !== 'mountain_rock' &&
        s.type !== 'lake_pond' &&
        s.type !== 'river_segment'
    );
    const blockAnchorKey = hasAnchoredObjects
      ? track.blocks
          .map(
            (b) =>
              `${b.id}:${b.entryX.toFixed(1)},${b.entryY.toFixed(1)},${b.entryZ.toFixed(1)},${b.roadWidthM}`
          )
          .join(';')
      : '';
    const sceneryKey = [
      biome,
      profile,
      seed,
      ...scenery.map(
        (s) =>
          `${s.id}:${s.type}:${s.x.toFixed(1)},${s.z.toFixed(1)},${s.yawRad.toFixed(2)},${s.scale.toFixed(2)}${s.widthM || s.depthM || s.heightM ? `,${(s.widthM ?? 0).toFixed(1)}x${(s.depthM ?? 0).toFixed(1)}x${(s.heightM ?? 0).toFixed(1)}` : ''}`
      ),
      blockAnchorKey,
    ].join('|');

    if (sceneryKey === lastSceneryBuildKey) {
      return;
    }
    lastSceneryBuildKey = sceneryKey;

    clearDynamic();
    if (scenery.length === 0) return;

    const trackTmp = <T extends { dispose: () => void }>(item: T): T => {
      dynamicDisposables.push(item);
      return item;
    };

    const dummy = new THREE.Object3D();

    const getGroundY = (wx: number, wz: number): number =>
      evaluateConformedTrackTerrainAt(track, wx, wz).height;

    // Group items by geometry pool (with exact terrain-anchored Y height)
    const treeTransforms: Array<{ x: number; y: number; z: number; yaw: number; scale: number }> = [];
    const boulders: Array<TrackSceneryItem & { y: number }> = [];
    const cottages: Array<TrackSceneryItem & { y: number }> = [];
    const pits: Array<TrackSceneryItem & { y: number }> = [];
    const stands: Array<TrackSceneryItem & { y: number }> = [];
    const lamps: Array<TrackSceneryItem & { y: number }> = [];
    const cityBuildings: Array<{
      x: number;
      y: number;
      z: number;
      yaw: number;
      w: number;
      h: number;
      d: number;
    }> = [];

    for (const item of scenery) {
      const s = Math.max(0.5, item.scale);
      const cos = Math.cos(item.yawRad);
      const sin = Math.sin(item.yawRad);
      const itemGroundY =
        item.type === 'lake_pond' || item.type === 'river_segment'
          ? 0
          : item.type === 'hill_gentle' || item.type === 'mountain_rock'
            ? getNaturalTrackTerrainHeightAt(track, item.x, item.z)
            : getGroundY(item.x, item.z);

      // Add invisible pickable proxy per SceneryItem for Eraser/Right-Click
      let pickGeo: THREE.BufferGeometry;
      let pickY = itemGroundY + 2.0 * s;
      switch (item.type) {
        case 'tree_single':
          pickGeo = trackTmp(new THREE.CylinderGeometry(2.1 * s, 2.1 * s, 7.6 * s, 6));
          pickY = itemGroundY + 3.8 * s;
          treeTransforms.push({ x: item.x, y: itemGroundY - 0.04, z: item.z, yaw: item.yawRad, scale: s });
          break;
        case 'pine_grove':
          pickGeo = trackTmp(new THREE.CylinderGeometry(6.2 * s, 6.2 * s, 7.6 * s, 8));
          pickY = itemGroundY + 3.8 * s;
          for (const off of PINE_GROVE_OFFSETS) {
            const tx = item.x + (off.lx * cos + off.lz * sin) * s;
            const tz = item.z + (-off.lx * sin + off.lz * cos) * s;
            treeTransforms.push({
              x: tx,
              y: getGroundY(tx, tz) - 0.04,
              z: tz,
              yaw: item.yawRad + off.lx * 0.4,
              scale: s * off.scale,
            });
          }
          break;
        case 'rock_boulder':
          pickGeo = trackTmp(new THREE.CylinderGeometry(2.2 * s, 2.2 * s, 2.8 * s, 6));
          pickY = itemGroundY + 1.4 * s;
          boulders.push({ ...item, y: itemGroundY - 0.05 });
          break;
        case 'cottage':
          pickGeo = trackTmp(new THREE.BoxGeometry(6.8 * s, 4.8 * s, 5.6 * s));
          pickY = itemGroundY + 2.4 * s;
          cottages.push({ ...item, y: itemGroundY - 0.04 });
          break;
        case 'pit_garage':
          pickGeo = trackTmp(new THREE.BoxGeometry(11.0 * s, 4.2 * s, 7.0 * s));
          pickY = itemGroundY + 2.1 * s;
          pits.push({ ...item, y: itemGroundY - 0.04 });
          break;
        case 'grandstand':
          pickGeo = trackTmp(new THREE.BoxGeometry(12.4 * s, 5.2 * s, 6.4 * s));
          pickY = itemGroundY + 2.6 * s;
          stands.push({ ...item, y: itemGroundY - 0.04 });
          break;
        case 'streetlamp':
          pickGeo = trackTmp(new THREE.CylinderGeometry(1.2 * s, 1.2 * s, 6.5 * s, 6));
          pickY = itemGroundY + 3.25 * s;
          lamps.push({ ...item, y: itemGroundY - 0.04 });
          break;
        case 'city_building': {
          const bw = Math.max(2, item.widthM ?? 14 * s);
          const bd = Math.max(2, item.depthM ?? 14 * s);
          const bh = Math.max(2.5, item.heightM ?? 12 * s);
          pickGeo = trackTmp(new THREE.BoxGeometry(bw, bh, bd));
          pickY = itemGroundY + bh * 0.5;
          cityBuildings.push({
            x: item.x,
            y: itemGroundY - 0.05,
            z: item.z,
            yaw: item.yawRad,
            w: bw,
            h: bh,
            d: bd,
          });
          break;
        }
        case 'hill_gentle':
        case 'mountain_rock': {
          // Sculpted directly into terrainMesh with road anti-clipping; add invisible dome collider for Editor Eraser picking
          const dims = getReliefDimensions(item.type, s);
          const domeGeo = trackTmp(
            new THREE.CylinderGeometry(3.0 * s, dims.maxRadiusM * 0.92, dims.maxH, 10)
          );
          const pickDome = new THREE.Mesh(domeGeo, pickMat);
          pickDome.position.set(item.x, itemGroundY + dims.maxH * 0.45, item.z);
          pickDome.rotation.y = item.yawRad;
          pickDome.userData.sceneryItemId = item.id;
          dynamicGroup.add(pickDome);
          pickableMeshes.push(pickDome);
          continue;
        }
        case 'lake_pond': {
          const bedGeo = trackTmp(new THREE.CircleGeometry(15.6 * s, 22));
          bedGeo.rotateX(-Math.PI / 2);
          const bedMesh = new THREE.Mesh(bedGeo, riverBedMat);
          bedMesh.scale.set(1.0, 1, 0.82);
          bedMesh.position.set(item.x, -0.03, item.z);
          bedMesh.rotation.y = item.yawRad;

          const wGeo = trackTmp(new THREE.CircleGeometry(15.0 * s, 22));
          wGeo.rotateX(-Math.PI / 2);
          const wMesh = new THREE.Mesh(wGeo, waterMat);
          wMesh.scale.set(1.0, 1, 0.82);
          wMesh.position.set(item.x, 0.03, item.z);
          wMesh.rotation.y = item.yawRad;
          wMesh.userData.sceneryItemId = item.id;
          dynamicGroup.add(bedMesh, wMesh);
          pickableMeshes.push(wMesh);
          continue;
        }
        case 'river_segment': {
          const bedGeo = trackTmp(new THREE.PlaneGeometry(15.0 * s, 32.5 * s));
          bedGeo.rotateX(-Math.PI / 2);
          const bedMesh = new THREE.Mesh(bedGeo, riverBedMat);
          bedMesh.position.set(item.x, -0.03, item.z);
          bedMesh.rotation.y = item.yawRad;

          const wGeo = trackTmp(new THREE.PlaneGeometry(13.6 * s, 32.0 * s));
          wGeo.rotateX(-Math.PI / 2);
          const wMesh = new THREE.Mesh(wGeo, waterMat);
          wMesh.position.set(item.x, 0.03, item.z);
          wMesh.rotation.y = item.yawRad;
          wMesh.userData.sceneryItemId = item.id;
          dynamicGroup.add(bedMesh, wMesh);
          pickableMeshes.push(wMesh);
          continue;
        }
      }

      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.position.set(item.x, pickY, item.z);
      pickMesh.rotation.y = item.yawRad;
      pickMesh.userData.sceneryItemId = item.id;
      dynamicGroup.add(pickMesh);
      pickableMeshes.push(pickMesh);
    }

    // Helper to build InstancedMesh sets cleanly
    const addInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      items: Array<{ x: number; y: number; z: number; yaw: number; scale: number }>,
      castShadow = false
    ): THREE.InstancedMesh | null => {
      if (items.length === 0) return null;
      const inst = trackTmp(new THREE.InstancedMesh(geo, mat, items.length));
      items.forEach((it, idx) => {
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.yaw, 0);
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = !isSoftwareGl && castShadow;
      inst.receiveShadow = !isSoftwareGl;
      inst.computeBoundingSphere();
      dynamicGroup.add(inst);
      return inst;
    };

    const toTrans = (arr: Array<TrackSceneryItem & { y: number }>) =>
      arr.map((it) => ({
        x: it.x,
        y: it.y,
        z: it.z,
        yaw: it.yawRad,
        scale: Math.max(0.5, it.scale),
      }));

    if (treeTransforms.length > 0) {
      addInstanced(trunkGeo, trunkMat, treeTransforms, true);
      const isMinimal = currentGraphicStyle === 'minimal_classic';
      const lowInst = addInstanced(
        isMinimal ? crownLowGeo : dioramaCrownGeo,
        pineMat,
        treeTransforms,
        true
      );
      const highInst = addInstanced(crownHighGeo, pineMat, treeTransforms, true);
      if (highInst) highInst.visible = isMinimal;
      pineLowInst = lowInst;
      pineHighInst = highInst;
      applyFoliageTonePalette(currentGraphicStyle);
    }
    if (boulders.length > 0) {
      addInstanced(boulderGeo, rockMat, toTrans(boulders), true);
    }
    if (cottages.length > 0) {
      const tr = toTrans(cottages);
      addInstanced(cottageWallGeo, cottageWallMat, tr, true);
      addInstanced(cottageRoofGeo, cottageRoofMat, tr, true);
    }
    if (pits.length > 0) {
      const tr = toTrans(pits);
      addInstanced(pitBodyGeo, pitBodyMat, tr, true);
      addInstanced(pitRoofTrimGeo, pitTrimMat, tr, false);
      addInstanced(pitDoorGeo, pitDoorMat, tr, false);
    }
    if (stands.length > 0) {
      const tr = toTrans(stands);
      addInstanced(standBaseGeo, standBaseMat, tr, true);
      addInstanced(standSeatGeo, standSeatMat, tr, false);
      addInstanced(standRoofGeo, standRoofMat, tr, true);
    }
    if (lamps.length > 0) {
      const tr = toTrans(lamps);
      addInstanced(lampPoleGeo, lampPoleMat, tr, true);
      addInstanced(lampArmGeo, lampPoleMat, tr, false);
      lampBulbInst = addInstanced(lampBulbGeo, lampBulbMat, tr, false);
      lampGlowInst = addInstanced(lampGlowGeo, lampGlowMat, tr, false);
    }
    if (cityBuildings.length > 0) {
      const addScaledBuildings = (
        mat: THREE.Material,
        getBox: (b: (typeof cityBuildings)[number]) => {
          y: number;
          sx: number;
          sy: number;
          sz: number;
        },
        castShadow: boolean
      ) => {
        const inst = trackTmp(new THREE.InstancedMesh(unitCityBoxGeo, mat, cityBuildings.length));
        cityBuildings.forEach((b, idx) => {
          const box = getBox(b);
          dummy.position.set(b.x, box.y, b.z);
          dummy.rotation.set(0, b.yaw, 0);
          dummy.scale.set(box.sx, box.sy, box.sz);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = !isSoftwareGl && castShadow;
        inst.receiveShadow = !isSoftwareGl;
        inst.computeBoundingSphere();
        dynamicGroup.add(inst);
      };

      addScaledBuildings(
        cityPlinthMat,
        (b) => ({
          y: b.y - 2.4,
          sx: b.w + 0.42,
          sy: 2.4 + Math.min(PASTELLO_PALETTE.buildingPlinthHeightM, b.h * 0.25),
          sz: b.d + 0.42,
        }),
        false
      );
      addScaledBuildings(
        cityWallMat,
        (b) => ({
          y: b.y,
          sx: b.w,
          sy: b.h,
          sz: b.d,
        }),
        true
      );
      addScaledBuildings(
        cityRoofMat,
        (b) => ({
          y: b.y + b.h,
          sx: b.w + 0.3,
          sy: 0.48,
          sz: b.d + 0.3,
        }),
        false
      );
    }
  }

  let currentGraphicStyle: GraphicStyle = 'motorsport_pro';
  let pineLowInst: THREE.InstancedMesh | null = null;
  let pineHighInst: THREE.InstancedMesh | null = null;

  function applyFoliageTonePalette(style: GraphicStyle): void {
    if (!pineLowInst || !pineHighInst) return;
    const isMinimal = style === 'minimal_classic';
    pineLowInst.geometry = isMinimal ? crownLowGeo : dioramaCrownGeo;
    pineHighInst.visible = isMinimal;
    pineMat.flatShading = isMinimal;
    pineMat.roughness = style === 'hot_wheels' ? 0.88 : 0.94;
    pineMat.needsUpdate = true;
    const tones =
      style === 'hot_wheels' ? HOT_WHEELS_PALETTE.foliageTonesHex : PASTELLO_PALETTE.foliageTonesHex;
    const toneColor = new THREE.Color();
    for (let i = 0; i < pineLowInst.count; i++) {
      toneColor.setHex(tones[i % tones.length]);
      pineLowInst.setColorAt(i, toneColor);
      pineHighInst.setColorAt(i, toneColor);
    }
    if (pineLowInst.instanceColor) pineLowInst.instanceColor.needsUpdate = true;
    if (pineHighInst.instanceColor) pineHighInst.instanceColor.needsUpdate = true;
  }

  function setGraphicStyle(style: GraphicStyle, grassTexSet: SurfaceTextureSet): void {
    currentGraphicStyle = style;
    const isPro = style === 'motorsport_pro';
    const isHotWheels = style === 'hot_wheels';
    islandGrassMat.map = grassTexSet.map;
    islandGrassMat.bumpMap = grassTexSet.bumpMap;
    islandGrassMat.bumpScale = isHotWheels ? 0.04 : isPro ? 0.035 : 0.05;
    islandGrassMat.flatShading = false;
    islandGrassMat.needsUpdate = true;

    cottageWallMat.color.setHex(isHotWheels ? 0xf5efe4 : 0xf2e9dc);
    cottageWallMat.flatShading = false;
    cottageWallMat.needsUpdate = true;

    pitBodyMat.color.setHex(isHotWheels ? 0xf8fafc : 0xebe6dc);
    pitBodyMat.flatShading = false;
    pitBodyMat.needsUpdate = true;

    pitDoorMat.color.setHex(isHotWheels ? 0x3c4554 : isPro ? 0x55606e : 0x2a313b);
    pitDoorMat.roughness = isHotWheels ? 0.32 : isPro ? 0.80 : 0.70;
    pitDoorMat.metalness = isHotWheels ? 0.45 : isPro ? 0.02 : 0.18;
    pitDoorMat.needsUpdate = true;

    cityWallMat.color.setHex(isHotWheels ? 0xf1ece3 : 0xe6dfd3);
    cityPlinthMat.color.setHex(
      isHotWheels ? HOT_WHEELS_PALETTE.buildingPlinthHex : PASTELLO_PALETTE.buildingPlinthHex
    );
    trunkMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.foliageTrunkHex
        : isPro
        ? PASTELLO_PALETTE.foliageTrunkHex
        : 0x4f3624
    );
    pitTrimMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.curbRedNum
        : isPro
        ? PASTELLO_PALETTE.curbCoralNum
        : 0xdc2626
    );
    cottageRoofMat.color.setHex(isHotWheels ? 0xd9483b : isPro ? 0xc4674a : 0xb84a39);
    applyFoliageTonePalette(style);
  }

  const _grassColor = new THREE.Color('#6f875e');
  const _snowTint = new THREE.Color('#ebeff3');
  const _rainTint = new THREE.Color('#2a3642');

  function updateEnvironmentVisuals(
    env: EnvironmentConfig,
    surfaceWetness: number,
    lampsOnFactor: number = 0
  ): void {
    const isPro = currentGraphicStyle === 'motorsport_pro';
    const isHotWheels = currentGraphicStyle === 'hot_wheels';
    const isSnowing = env.weather === 'snow';
    const isFreezing = env.temperatureC < 0;
    const isRaining = env.weather === 'light_rain' || env.weather === 'storm';

    _grassColor.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.grassLushHex
        : isPro
        ? PASTELLO_PALETTE.grassSageHex
        : 0x557548
    );
    if (isSnowing || (isFreezing && surfaceWetness > 0.15)) {
      _grassColor.lerp(_snowTint, isSnowing ? 0.72 : 0.45);
      pineMat.color.set(isPro || isHotWheels ? '#e2e9ef' : '#355e3d').lerp(_snowTint, 0.35);
    } else if (isRaining || surfaceWetness > 0.08) {
      _grassColor.lerp(_rainTint, Math.min(0.35, surfaceWetness * 0.35));
      pineMat.color.set(isPro || isHotWheels ? '#cfd8cf' : '#224429');
    } else {
      pineMat.color.set(isPro || isHotWheels ? '#ffffff' : '#2a5132');
    }
    islandGrassMat.color.copy(_grassColor);

    // Streetlamps illuminate automatically at dusk/night, fog, rain, or storm (and softly in snow)
    const isLowVis =
      env.weather === 'fog' || env.weather === 'light_rain' || env.weather === 'storm';
    const isSnowGlow = env.weather === 'snow';
    const weatherGlow = isLowVis ? 1.0 : isSnowGlow ? 0.45 : 0.0;
    const lampLevel = Math.max(weatherGlow, Math.max(0, Math.min(1, lampsOnFactor)));
    lampBulbMat.emissiveIntensity = 0.12 + lampLevel * 2.5;
    lampGlowMat.opacity = lampLevel * 0.44;
    if (lampGlowInst) {
      lampGlowInst.visible = lampLevel > 0.05;
    }
    if (lampBulbInst) {
      lampBulbMat.needsUpdate = true;
    }
  }

  function updateAnimation(dt: number, env: EnvironmentConfig, _surfaceWetness: number): void {
    animTime += dt;
    const windFactor = 1 + Math.min(2, (env.windSpeedKmh / 3.6) * 0.08);
    waterTex.offset.x = (animTime * 0.045 * windFactor) % 1;
    waterTex.offset.y = (animTime * 0.075 * windFactor) % 1;

    if (currentBiome === 'coastal_island') {
      seaWaterTex.offset.x = (animTime * 0.025 * windFactor) % 1;
      seaWaterTex.offset.y = (animTime * 0.035 * windFactor) % 1;
      oceanMesh.position.y = -0.15 + Math.sin(animTime * 1.45) * 0.028;
    }
  }

  function dispose(): void {
    clearDynamic();
    for (const d of baseDisposables) {
      d.dispose();
    }
  }

  return {
    group,
    setTrack,
    setGraphicStyle,
    updateEnvironmentVisuals,
    updateAnimation,
    getPickableMeshes: () => pickableMeshes,
    dispose,
  };
}
