import * as THREE from 'three';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from '../scene/graphicStyle';
import {
  createDioramaTreeCrownGeometry,
  getCachedSurfaceTextureSet,
  getCachedTerrainDetailTextureSet,
} from '../scene/textures';

// Re-export modularized Art of Rally buildings, Maquette Solare monuments & POI signs
// so both realTrack3D.ts and freeRoamEngine.ts consume one single source of truth.
export {
  ART_OF_RALLY_PALETTES,
  MONUMENT_DIAMOND_CORAL_HEX,
  MONUMENT_EDGE_HEX,
  MONUMENT_LIMESTONE_HEX,
  MONUMENT_PLINTH_HEX,
  buildArtOfRallyBuildingMeshes,
  isBoxStrictlyInsidePolygonXZ,
  shrinkPolygonInwardXZ,
} from './realBuildings3D';

export {
  MAX_ROAD_POIS,
  POI_CATEGORY_ACCENT_HEX,
  POI_MAX_ROAD_EDGE_DIST_M,
  POI_SIGN_HEIGHT_M,
  buildMonumentNamePlaquesMesh,
  buildPoiSignsFromPlacements,
  buildPoiSignsGroup,
  classifyRoadPoiCategory,
  computePoiSignPlacements,
  createPoiSignsAtlasTexture,
  selectRoadPoisForSigns,
  type MonumentPlaqueInput,
  type PoiSignPlacement,
  type RawPoiCandidate,
} from './poiSigns';

/**
 * Merges simple indexed/non-indexed BufferGeometries sharing position/normal/color/uv layout
 * into one single draw-call BufferGeometry.
 */
export function mergeSimpleBufferGeometries(
  geometries: THREE.BufferGeometry[]
): THREE.BufferGeometry | null {
  if (geometries.length === 0) return null;
  let totalVerts = 0;
  let totalIndices = 0;
  let hasColor = false;
  let hasUv = false;

  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    const pos = g.getAttribute('position');
    if (!pos) continue;
    totalVerts += pos.count;
    if (g.getAttribute('color')) hasColor = true;
    if (g.getAttribute('uv')) hasUv = true;
    totalIndices += g.index ? g.index.count : pos.count;
  }
  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = hasColor ? new Float32Array(totalVerts * 3) : null;
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let gi = 0; gi < geometries.length; gi++) {
    const g = geometries[gi];
    const pos = g.getAttribute('position');
    if (!pos) continue;
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const norm = g.getAttribute('normal');
    const col = g.getAttribute('color');
    const uv = g.getAttribute('uv');
    const count = pos.count;

    positions.set(pos.array as Float32Array, vOffset * 3);
    if (norm) {
      normals.set(norm.array as Float32Array, vOffset * 3);
    }
    if (colors) {
      if (col) {
        colors.set(col.array as Float32Array, vOffset * 3);
      } else {
        colors.fill(1, vOffset * 3, (vOffset + count) * 3);
      }
    }
    if (uvs) {
      if (uv) {
        uvs.set(uv.array as Float32Array, vOffset * 2);
      } else {
        uvs.fill(0, vOffset * 2, (vOffset + count) * 2);
      }
    }

    if (g.index) {
      const idxArr = g.index.array;
      for (let k = 0; k < idxArr.length; k++) {
        indices[iOffset + k] = idxArr[k] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let k = 0; k < count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += count;
    }

    vOffset += count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) {
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  if (uvs) {
    out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.computeBoundingSphere();
  return out;
}

// ---------------------------------------------------------------------------
// Shared Real-World PBR Materials (Asphalt, Dirt, Terrain, Sea)
// ---------------------------------------------------------------------------

export function createRealAsphaltMaterial(
  maxAnisotropy: number,
  style: GraphicStyle
): THREE.MeshStandardMaterial {
  const isPro = style === 'motorsport_pro';
  const isHotWheels = style === 'hot_wheels';
  const tex = getCachedSurfaceTextureSet('dry_asphalt', maxAnisotropy, style, 1, 1);
  return new THREE.MeshStandardMaterial({
    map: tex.map,
    bumpMap: tex.bumpMap,
    bumpScale: isHotWheels ? 0.032 : isPro ? 0.025 : 0.045,
    color: isHotWheels
      ? HOT_WHEELS_PALETTE.asphaltDryHex
      : isPro
      ? PASTELLO_PALETTE.asphaltDryHex
      : 0x454c57,
    roughness: isHotWheels ? 0.62 : isPro ? 0.90 : 0.84,
    metalness: isHotWheels ? 0.06 : isPro ? 0.03 : 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createRealDirtMaterial(
  maxAnisotropy: number,
  style: GraphicStyle
): THREE.MeshStandardMaterial {
  const isHotWheels = style === 'hot_wheels';
  const tex = getCachedSurfaceTextureSet('dirt_mud', maxAnisotropy, style, 1, 1);
  return new THREE.MeshStandardMaterial({
    map: tex.map,
    bumpMap: tex.bumpMap,
    bumpScale: isHotWheels ? 0.075 : 0.085,
    color: isHotWheels ? 0x4b331f : 0x563b25,
    roughness: isHotWheels ? 0.94 : 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createRealGravelMaterial(
  maxAnisotropy: number,
  style: GraphicStyle
): THREE.MeshStandardMaterial {
  const isHotWheels = style === 'hot_wheels';
  const tex = getCachedSurfaceTextureSet('gravel', maxAnisotropy, style, 1, 1);
  return new THREE.MeshStandardMaterial({
    map: tex.map,
    bumpMap: tex.bumpMap,
    bumpScale: isHotWheels ? 0.085 : 0.095,
    color: isHotWheels ? 0xb5a78c : 0xc4b79c,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createRealTerrainMaterial(maxAnisotropy: number): THREE.MeshStandardMaterial {
  const detailTex = getCachedTerrainDetailTextureSet(maxAnisotropy);
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex.map,
    bumpMap: detailTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
}

export function createRealSeaMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: PASTELLO_PALETTE.seaMutedHex,
    roughness: 0.28,
    metalness: 0.18,
    transparent: true,
    opacity: 0.92,
  });
}

export function applyRealRoadWetnessMaterials(
  asphaltMat: THREE.MeshStandardMaterial | null,
  dirtMat: THREE.MeshStandardMaterial | null,
  wetness: number,
  style: GraphicStyle,
  gravelMat?: THREE.MeshStandardMaterial | null
): void {
  const isPro = style === 'motorsport_pro';
  const isHotWheels = style === 'hot_wheels';
  if (asphaltMat) {
    const dryCol = isHotWheels
      ? HOT_WHEELS_PALETTE.asphaltDryHex
      : isPro
      ? PASTELLO_PALETTE.asphaltDryHex
      : 0x454c57;
    const wetCol = isHotWheels
      ? HOT_WHEELS_PALETTE.asphaltWetHex
      : isPro
      ? PASTELLO_PALETTE.asphaltWetHex
      : 0x1e2b3c;
    asphaltMat.color.setHex(dryCol).lerp(new THREE.Color(wetCol), wetness * 0.85);
    asphaltMat.roughness = THREE.MathUtils.lerp(
      isHotWheels ? 0.62 : isPro ? 0.90 : 0.84,
      isHotWheels ? 0.14 : 0.16,
      wetness
    );
    asphaltMat.metalness = THREE.MathUtils.lerp(
      isHotWheels ? 0.06 : isPro ? 0.03 : 0.04,
      isHotWheels ? 0.24 : 0.22,
      wetness
    );
  }
  if (dirtMat) {
    const dryDirt = isHotWheels ? 0x4b331f : 0x563b25;
    const wetDirt = 0x26170c;
    dirtMat.color.setHex(dryDirt).lerp(new THREE.Color(wetDirt), wetness * 0.72);
    dirtMat.roughness = THREE.MathUtils.lerp(isHotWheels ? 0.94 : 0.96, 0.80, wetness);
  }
  if (gravelMat) {
    const dryGravel = isHotWheels ? 0xb5a78c : 0xc4b79c;
    const wetGravel = 0x6f6454;
    gravelMat.color.setHex(dryGravel).lerp(new THREE.Color(wetGravel), wetness * 0.68);
    gravelMat.roughness = THREE.MathUtils.lerp(0.96, 0.82, wetness);
  }
}

// ---------------------------------------------------------------------------
// Shared Urban Streetlamps (InstancedMesh + Dynamic Night Glow Pools)
// ---------------------------------------------------------------------------

export interface StreetLampSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  poolX: number;
  poolZ: number;
}

export interface StreetLampRigRefs {
  headMat: THREE.MeshStandardMaterial;
  poolMat: THREE.MeshBasicMaterial;
  poolMesh: THREE.InstancedMesh;
}

export function createLampGroundPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 224, 150, 0.95)');
  grad.addColorStop(0.32, 'rgba(255, 198, 108, 0.48)');
  grad.addColorStop(0.68, 'rgba(255, 168, 76, 0.14)');
  grad.addColorStop(1, 'rgba(255, 148, 56, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function applyStreetLampLighting(
  refs: StreetLampRigRefs | null,
  lampsOnFactor: number
): void {
  if (!refs) return;
  const level = Math.max(0, Math.min(1, lampsOnFactor));
  refs.headMat.emissiveIntensity = 0.08 + level * 4.2;
  refs.headMat.color.setHex(0xcbd5e1).lerp(new THREE.Color(0xfffbeb), level);
  refs.poolMat.opacity = level * 0.62;
  refs.poolMesh.visible = level > 0.05;
}

export function buildStreetLampsFromSpots(
  lampSpots: StreetLampSpot[],
  isSoftwareGl: boolean,
  onStreetLampRefs?: (refs: StreetLampRigRefs) => void,
  onDisposableTexture?: (tex: THREE.Texture) => void
): THREE.Object3D[] {
  if (lampSpots.length === 0) return [];

  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.4, 6);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.65,
  });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampSpots.length);
  poles.castShadow = !isSoftwareGl;
  poles.receiveShadow = true;

  const headGeo = new THREE.BoxGeometry(0.85, 0.16, 0.34);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xfde68a,
    emissiveIntensity: 0.12,
    roughness: 0.3,
  });
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampSpots.length);

  const poolTex = createLampGroundPoolTexture();
  onDisposableTexture?.(poolTex);
  const poolGeo = new THREE.PlaneGeometry(11.5, 11.5);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, lampSpots.length);
  poolMesh.visible = false;
  poolMesh.renderOrder = 2;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampSpots.length; i++) {
    const l = lampSpots[i];
    dummy.position.set(l.x, l.y + 2.7, l.z);
    dummy.rotation.set(0, l.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x, l.y + 5.35, l.z);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.poolX, l.y + 0.09, l.poolZ);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    poolMesh.setMatrixAt(i, dummy.matrix);
  }
  poles.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  poolMesh.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  heads.computeBoundingSphere();
  poolMesh.computeBoundingSphere();

  onStreetLampRefs?.({ headMat, poolMat, poolMesh });
  return [poles, heads, poolMesh];
}

// ---------------------------------------------------------------------------
// Shared Altitude- & Climate-Based Vegetation (InstancedMesh)
// ---------------------------------------------------------------------------

/**
 * Altitude- & climate-based tree archetype selector:
 * - >= 1000m or winter weather (< 2°C / snow): Alpine conifer / fir
 * - 120..1000m: Multi-tone broadleaf or Mediterranean cypress
 * - < 120m: Umbrella maritime pine or stylized coastal palm
 */
export type TreeArchetype =
  | 'conifer'
  | 'broadleaf'
  | 'cypress'
  | 'maritime_pine'
  | 'coastal_palm';

export function selectAltitudeTreeArchetype(
  elevationAslM: number,
  seedVal: number,
  isWinterWeather = false
): TreeArchetype {
  if (isWinterWeather || elevationAslM >= 1000) return 'conifer';
  if (elevationAslM >= 120) {
    return seedVal > 0.68 ? 'cypress' : 'broadleaf';
  }
  return seedVal > 0.54 ? 'coastal_palm' : 'maritime_pine';
}

export interface AltitudeTreePlacement {
  archetype: TreeArchetype;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  shade: number;
}

export interface AlpineRockSpot {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  shade: number;
}

/**
 * Builds instanced vegetation meshes (conifers, alpine rocks, broadleafs, cypresses,
 * maritime pines, coastal palms) from pre-validated placements.
 */
export function buildAltitudeVegetationFromPlacements(
  placements: AltitudeTreePlacement[],
  isWinterWeather: boolean,
  rockSpots: AlpineRockSpot[] = []
): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  if (placements.length === 0) return out;

  const conifers: AltitudeTreePlacement[] = [];
  const broadleafs: AltitudeTreePlacement[] = [];
  const cypresses: AltitudeTreePlacement[] = [];
  const maritimePines: AltitudeTreePlacement[] = [];
  const palms: AltitudeTreePlacement[] = [];
  for (let i = 0; i < placements.length; i++) {
    const item = placements[i];
    if (item.archetype === 'conifer') conifers.push(item);
    else if (item.archetype === 'cypress') cypresses.push(item);
    else if (item.archetype === 'maritime_pine') maritimePines.push(item);
    else if (item.archetype === 'coastal_palm') palms.push(item);
    else broadleafs.push(item);
  }

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // 1. Conifers / Alpine Firs (>=1000m or snow/subzero) + scattered Alpine Rocks
  if (conifers.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.0, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: PASTELLO_PALETTE.foliageTrunkHex, roughness: 0.95 });
    const crownLowGeo = new THREE.ConeGeometry(2.2, 4.6, 7);
    const crownTopGeo = new THREE.ConeGeometry(1.55, 4.2, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.0, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, conifers.length);
    const crownsLow = new THREE.InstancedMesh(crownLowGeo, crownMat, conifers.length);
    const crownsTop = new THREE.InstancedMesh(crownTopGeo, crownMat, conifers.length);
    for (let i = 0; i < conifers.length; i++) {
      const t = conifers[i];
      dummy.position.set(t.x, t.y + 1.5 * t.scale, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 4.0 * t.scale, t.z);
      dummy.updateMatrix();
      crownsLow.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 6.4 * t.scale, t.z);
      dummy.updateMatrix();
      crownsTop.setMatrixAt(i, dummy.matrix);

      tmpColor.setHex(PASTELLO_PALETTE.foliageTonesHex[i % PASTELLO_PALETTE.foliageTonesHex.length]);
      if (isWinterWeather) {
        tmpColor.lerp(new THREE.Color(PASTELLO_PALETTE.snowSoftHex), 0.28);
      } else {
        tmpColor.multiplyScalar(0.92 + (t.shade - 0.85) * 0.35);
      }
      crownsLow.setColorAt(i, tmpColor);
      crownsTop.setColorAt(i, tmpColor);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crownsLow.instanceMatrix.needsUpdate = true;
    crownsTop.instanceMatrix.needsUpdate = true;
    if (crownsLow.instanceColor) crownsLow.instanceColor.needsUpdate = true;
    if (crownsTop.instanceColor) crownsTop.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crownsLow.computeBoundingSphere();
    crownsTop.computeBoundingSphere();
    out.push(trunks, crownsLow, crownsTop);

    if (rockSpots.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
      const rockMat = new THREE.MeshStandardMaterial({
        color: isWinterWeather ? 0xa3b1be : 0x7c8288,
        roughness: 0.92,
        metalness: 0.04,
      });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
      for (let i = 0; i < rockSpots.length; i++) {
        const r = rockSpots[i];
        dummy.position.set(r.x, r.y + r.sy * 0.35, r.z);
        dummy.rotation.set(0.2, r.yaw, 0.15);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
        tmpColor.setRGB(0.85 * r.shade, 0.86 * r.shade, 0.88 * r.shade);
        rocks.setColorAt(i, tmpColor);
      }
      rocks.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      rocks.computeBoundingSphere();
      out.push(rocks);
    }
  }

  // 2. Multi-tone Flocked Diorama Broadleaf (120..1000m) — 4-sphere modeling sponge canopy
  if (broadleafs.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: PASTELLO_PALETTE.foliageTrunkHex, roughness: 0.95 });
    const crownGeo = createDioramaTreeCrownGeometry(1.38, -2.15, 0.96);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.0, flatShading: false });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, broadleafs.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, broadleafs.length);
    for (let i = 0; i < broadleafs.length; i++) {
      const t = broadleafs[i];
      dummy.position.set(t.x, t.y + 1.4 * t.scale, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 4.3 * t.scale, t.z);
      dummy.scale.set(t.scale, t.scale * 1.05, t.scale);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);

      tmpColor
        .setHex(PASTELLO_PALETTE.foliageTonesHex[i % PASTELLO_PALETTE.foliageTonesHex.length])
        .multiplyScalar(0.94 + (t.shade - 0.85) * 0.28);
      crowns.setColorAt(i, tmpColor);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    out.push(trunks, crowns);
  }

  // 3. Slender Mediterranean / Tuscan Cypresses (120..1000m)
  if (cypresses.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.2, 1.8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: PASTELLO_PALETTE.foliageTrunkHex, roughness: 0.95 });
    const crownGeo = new THREE.ConeGeometry(0.95, 7.6, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.0, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, cypresses.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, cypresses.length);
    for (let i = 0; i < cypresses.length; i++) {
      const t = cypresses[i];
      dummy.position.set(t.x, t.y + 0.9 * t.scale, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 5.1 * t.scale, t.z);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);

      tmpColor
        .setHex(PASTELLO_PALETTE.foliageTonesHex[(i + 2) % PASTELLO_PALETTE.foliageTonesHex.length])
        .multiplyScalar(0.90 + (t.shade - 0.85) * 0.25);
      crowns.setColorAt(i, tmpColor);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    out.push(trunks, crowns);
  }

  // 4. Umbrella Maritime Pines (<120m coastal)
  if (maritimePines.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 5.4, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.9 });
    const canopyGeo = new THREE.CylinderGeometry(3.2, 2.3, 1.5, 8);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maritimePines.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, maritimePines.length);
    for (let i = 0; i < maritimePines.length; i++) {
      const t = maritimePines[i];
      dummy.position.set(t.x, t.y + 2.7 * t.scale, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 5.9 * t.scale, t.z);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);

      tmpColor.setRGB(0.17 * t.shade, 0.41 * t.shade, 0.20 * t.shade);
      canopies.setColorAt(i, tmpColor);
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();
    out.push(trunks, canopies);
  }

  // 5. Stylized Coastal Palms (<120m near sea)
  if (palms.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 5.8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5c3e, roughness: 0.9 });
    const frondGeo = new THREE.ConeGeometry(2.9, 1.35, 7);
    const frondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palms.length);
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palms.length);
    for (let i = 0; i < palms.length; i++) {
      const t = palms[i];
      dummy.position.set(t.x, t.y + 2.9 * t.scale, t.z);
      dummy.rotation.set(0.06, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 6.0 * t.scale, t.z);
      dummy.rotation.set(Math.PI, t.yaw, 0);
      dummy.updateMatrix();
      fronds.setMatrixAt(i, dummy.matrix);

      tmpColor.setRGB(0.18 * t.shade, 0.50 * t.shade, 0.24 * t.shade);
      fronds.setColorAt(i, tmpColor);
    }
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    fronds.computeBoundingSphere();
    out.push(trunks, fronds);
  }

  return out;
}

export const ROAD_CENTER_LINE_MIN_WIDTH_M = 6.4;
export const ROAD_CENTER_LINE_DASH_M = 3.2;
export const ROAD_CENTER_LINE_GAP_M = 4.8;
export const ROAD_CENTER_LINE_WIDTH_M = 0.16;
export const ROAD_CENTER_LINE_Y_OFFSET_M = 0.022;

export function shouldDrawRoadCenterLine(
  widthM: number,
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel' | string,
  scenario: 'circuit' | 'rally' | 'track' | 'free_roam'
): boolean {
  if (scenario === 'track') return false;
  if (surface !== 'dry_asphalt') return false;
  return Number.isFinite(widthM) && widthM >= ROAD_CENTER_LINE_MIN_WIDTH_M;
}

export function createRoadCenterLineMaterial(
  polygonOffsetFactor = -3
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: PASTELLO_PALETTE.roadLineHex,
    roughness: 0.82,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor,
    polygonOffsetUnits: polygonOffsetFactor,
  });
}

export interface CenterLineSample {
  x: number;
  y: number;
  z: number;
  widthM: number;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel' | string;
}

/**
 * Emits crisp arc-length-interpolated dashed white centerline quads into `positions` & `indices`
 * strictly where `shouldDrawRoadCenterLine(...)` passes. Skips short margins near polyline endpoints
 * when `endpointMarginM > 0` so Free Roam intersections stay tidy.
 */
export function appendDashedCenterLineQuads(
  samples: ReadonlyArray<CenterLineSample>,
  scenario: 'circuit' | 'rally' | 'track' | 'free_roam',
  outPositions: number[],
  outNormals: number[],
  outIndices: number[],
  options?: {
    yOffsetM?: number;
    closedLoop?: boolean;
    endpointMarginM?: number;
  }
): void {
  if (scenario === 'track' || samples.length < 2) return;
  const closed = Boolean(options?.closedLoop);
  const yOffset = options?.yOffsetM ?? ROAD_CENTER_LINE_Y_OFFSET_M;
  const halfLineW = ROAD_CENTER_LINE_WIDTH_M * 0.5;
  const cycleM = ROAD_CENTER_LINE_DASH_M + ROAD_CENTER_LINE_GAP_M;
  const n = samples.length;
  const segCount = closed ? n : n - 1;

  // Compute cumulative arc length
  const arc: number[] = new Array(n);
  arc[0] = 0;
  for (let i = 1; i < n; i++) {
    const dx = samples[i].x - samples[i - 1].x;
    const dz = samples[i].z - samples[i - 1].z;
    arc[i] = arc[i - 1] + Math.hypot(dx, dz);
  }
  const closingLen = closed
    ? Math.hypot(samples[0].x - samples[n - 1].x, samples[0].z - samples[n - 1].z)
    : 0;
  const totalLen = arc[n - 1] + closingLen;
  if (totalLen < ROAD_CENTER_LINE_DASH_M * 0.6) return;

  const margin = !closed && totalLen > 14 ? (options?.endpointMarginM ?? 0) : 0;

  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % n;
    const s0 = samples[i];
    const s1 = samples[j];
    const segLen = i === n - 1 && closed ? closingLen : arc[j] - arc[i];
    if (segLen < 0.05) continue;

    if (
      !shouldDrawRoadCenterLine(Math.min(s0.widthM, s1.widthM), s0.surface, scenario) ||
      !shouldDrawRoadCenterLine(s1.widthM, s1.surface, scenario)
    ) {
      continue;
    }

    const segStartArc = arc[i];
    const segEndArc = segStartArc + segLen;
    const allowedStart = Math.max(segStartArc, margin);
    const allowedEnd = Math.min(segEndArc, totalLen - margin);
    if (allowedEnd - allowedStart < 0.12) continue;

    const dx = s1.x - s0.x;
    const dz = s1.z - s0.z;
    const dy = s1.y - s0.y;
    const tx = dx / segLen;
    const tz = dz / segLen;
    const nx = -tz;
    const nz = tx;

    // Step across every dash cycle overlapping [allowedStart, allowedEnd]
    const firstCycle = Math.floor(allowedStart / cycleM);
    const lastCycle = Math.floor(allowedEnd / cycleM);
    for (let c = firstCycle; c <= lastCycle; c++) {
      const dashA = Math.max(allowedStart, c * cycleM);
      const dashB = Math.min(allowedEnd, c * cycleM + ROAD_CENTER_LINE_DASH_M);
      if (dashB - dashA < 0.12) continue;

      const tA = (dashA - segStartArc) / segLen;
      const tB = (dashB - segStartArc) / segLen;

      const ax = s0.x + dx * tA;
      const ay = s0.y + dy * tA + yOffset;
      const az = s0.z + dz * tA;
      const bx = s0.x + dx * tB;
      const by = s0.y + dy * tB + yOffset;
      const bz = s0.z + dz * tB;

      const base = outPositions.length / 3;
      // Right-handed upward CCW quad: A_left, A_right, B_left, B_right
      const p0x = ax - nx * halfLineW;
      const p0z = az - nz * halfLineW;
      const p1x = ax + nx * halfLineW;
      const p1z = az + nz * halfLineW;
      const p2x = bx - nx * halfLineW;
      const p2z = bz - nz * halfLineW;
      const p3x = bx + nx * halfLineW;
      const p3z = bz + nz * halfLineW;

      outPositions.push(p0x, ay, p0z, p1x, ay, p1z, p2x, by, p2z, p3x, by, p3z);
      outNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);

      // Ensure upward normal winding (+Y)
      const areaY = (p1z - p0z) * (p2x - p0x) - (p1x - p0x) * (p2z - p0z);
      if (areaY >= 0) {
        outIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      } else {
        outIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
  }
}

