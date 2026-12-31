import * as THREE from 'three';
import type { EnvironmentConfig } from '../physics/environment';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from './graphicStyle';
import { createDioramaTreeCrownGeometry } from './textures';
import { TRACK_WORLD_LIMIT_M, type TrackBiome } from '../tracks/trackModel';

export interface HorizonLandscapeRig {
  group: THREE.Group;
  setBiome: (biome: TrackBiome) => void;
  setTrackExtent: (extentM: number) => void;
  setGraphicStyle: (style: GraphicStyle) => void;
  updateEnvironmentVisuals: (env: EnvironmentConfig, surfaceWetness: number) => void;
  dispose: () => void;
}

/** Deterministic PRNG so hills, peaks, and pines frame the circuit consistently every session */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a faceted low-poly ridge/peak geometry with optional upper snow-cap cutoff.
 * Uses non-indexed flat-shaded triangles for crisp Art of Rally / Motorsport Pro lighting.
 */
function createFacetedRidgeGeometry(
  radialSegments: number,
  heightSegments: number,
  seed: number,
  asymmetry: number
): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const geo = new THREE.ConeGeometry(1.0, 1.0, radialSegments, heightSegments, true);
  // Shift base to y = 0 and tip to y = 1
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringNoise: number[] = [];
  for (let s = 0; s < radialSegments; s++) {
    ringNoise.push(0.76 + rng() * 0.48);
  }

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) {
      // Slightly offset summit ridge so peaks aren't needle-symmetric
      pos.setX(i, (rng() - 0.5) * 0.14 * asymmetry);
      pos.setZ(i, (rng() - 0.5) * 0.14 * asymmetry);
      continue;
    }
    const ang = Math.atan2(z, x);
    const normAng = ((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
    const idx = Math.floor(normAng * radialSegments) % radialSegments;
    const radialJitter = ringNoise[idx] * (0.92 + (rng() - 0.5) * 0.14);
    const slopeCurve = Math.pow(Math.max(0, 1 - y), 0.85);
    const scale = r > 1e-3 ? (slopeCurve * radialJitter) / Math.max(0.08, 1 - y) : 1;

    pos.setX(i, x * scale + y * 0.12 * asymmetry);
    pos.setZ(i, z * scale - y * 0.08 * asymmetry);
    if (y > 0.05 && y < 0.96) {
      pos.setY(i, y + (rng() - 0.5) * 0.06);
    }
  }

  const flatGeo = geo.toNonIndexed();
  geo.dispose();
  flatGeo.computeVertexNormals();
  return flatGeo;
}

/**
 * Builds the outer perimeter hills, alpine peaks, snow caps, and tree clusters
 * cleanly outside the playable 360x360m area (center coords outside [-202..+202]).
 */
export function buildHorizonLandscape(isSoftwareGl: boolean): HorizonLandscapeRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  let currentStyle: GraphicStyle = 'motorsport_pro';
  let currentBiome: TrackBiome = 'green_plains';

  const hillMat = track(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.hillSageHex,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
    })
  );

  const mountainMat = track(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.mountainMistHex,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    })
  );

  const snowCapMat = track(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.snowSoftHex,
      roughness: 0.82,
      metalness: 0.02,
      flatShading: true,
    })
  );

  const pineFoliageMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: false,
    })
  );

  const pineTrunkMat = track(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.foliageTrunkHex,
      roughness: 0.96,
      metalness: 0.0,
    })
  );

  const hillGeo = track(createFacetedRidgeGeometry(9, 2, 104729, 0.45));
  const mountainGeo = track(createFacetedRidgeGeometry(8, 3, 224737, 0.85));

  // Build snow cap by taking only upper 42% of mountain geometry scaled down slightly outward
  const capGeoRaw = createFacetedRidgeGeometry(7, 2, 350377, 0.65);
  const capGeo = track(capGeoRaw);

  const rng = mulberry32(99173);

  interface RidgePlacement {
    x: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    yaw: number;
  }

  const hillPlacements: RidgePlacement[] = [];
  const mountainPlacements: RidgePlacement[] = [];
  const pinePlacements: Array<{ x: number; z: number; scale: number; yaw: number }> = [];

  // Grid spans [-460..+460]
  const centerX = 0;
  const centerZ = 0;

  // 1. Inner Foothills Ring (32 ridges hugging perimeter outside [-470..+470])
  const hillCount = 32;
  for (let i = 0; i < hillCount; i++) {
    const theta = (i / hillCount) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    // Square-rounded perimeter projection so diagonal hills don't intrude into grid corners
    const lInf = Math.max(Math.abs(cos), Math.abs(sin));
    const baseDist = (515 + rng() * 65) / Math.max(0.72, lInf);
    const rx = 78 + rng() * 38;
    const rz = 70 + rng() * 36;
    const ry = 24 + rng() * 28;

    const x = centerX + cos * Math.min(680, baseDist);
    const z = centerZ + sin * Math.min(680, baseDist);

    // Guarantee inner skirt never touches [-468..+468] buildable bounds
    const maxRadius = Math.max(rx, rz);
    if (Math.abs(x) < 468 + maxRadius * 0.35 && Math.abs(z) < 468 + maxRadius * 0.35) {
      continue;
    }

    hillPlacements.push({ x, z, rx, ry, rz, yaw: rng() * Math.PI * 2 });
  }

  // Ensure all 4 cardinal sides + corners have continuous rolling hills
  const anchorHills: Array<[number, number, number, number, number]> = [
    [-540, -530, 96, 38, 84],
    [-255, -555, 102, 34, 78],
    [25, -560, 112, 38, 80],
    [300, -545, 98, 34, 78],
    [535, -520, 94, 40, 86],
    [550, -220, 82, 32, 98],
    [550, 75, 82, 36, 104],
    [535, 365, 88, 34, 94],
    [310, 548, 102, 38, 80],
    [-20, 555, 112, 34, 80],
    [-335, 542, 98, 38, 84],
    [-550, 325, 86, 36, 98],
    [-555, 25, 82, 34, 104],
    [-548, -265, 86, 38, 96],
  ];
  for (const [hx, hz, rx, ry, rz] of anchorHills) {
    hillPlacements.push({ x: hx, z: hz, rx, ry, rz, yaw: rng() * Math.PI });
  }

  // 2. Alpine Mountain Peaks framing all outer horizons
  const anchorPeaks: Array<[number, number, number, number, number]> = [
    [-585, -670, 128, 102, 118],
    [-245, -700, 138, 118, 124],
    [95, -710, 146, 128, 130],
    [415, -675, 132, 108, 120],
    [675, -545, 124, 98, 122],
    [705, -205, 120, 112, 132],
    [700, 180, 122, 104, 136],
    [635, 545, 128, 96, 122],
    [300, 690, 138, 110, 122],
    [-75, 705, 142, 122, 126],
    [-440, 670, 132, 102, 120],
    [-685, 470, 122, 96, 130],
    [-710, 95, 122, 116, 136],
    [-695, -290, 124, 108, 132],
  ];
  for (const [px, pz, rx, ry, rz] of anchorPeaks) {
    mountainPlacements.push({ x: px, z: pz, rx, ry, rz, yaw: rng() * Math.PI * 2 });
  }

  // Instanced foothills
  const hillsInst = new THREE.InstancedMesh(hillGeo, hillMat, hillPlacements.length);
  const dummy = new THREE.Object3D();
  hillPlacements.forEach((p, idx) => {
    dummy.position.set(p.x, -0.2, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.set(p.rx, p.ry, p.rz);
    dummy.updateMatrix();
    hillsInst.setMatrixAt(idx, dummy.matrix);
  });
  hillsInst.instanceMatrix.needsUpdate = true;
  hillsInst.receiveShadow = !isSoftwareGl;
  hillsInst.computeBoundingSphere();
  group.add(hillsInst);

  // Instanced mountain peaks + white snow caps resting cleanly atop upper 38% of each peak
  const mountainsInst = new THREE.InstancedMesh(
    mountainGeo,
    mountainMat,
    mountainPlacements.length
  );
  const snowCapsInst = new THREE.InstancedMesh(
    capGeo,
    snowCapMat,
    mountainPlacements.length
  );
  mountainPlacements.forEach((p, idx) => {
    dummy.position.set(p.x, -0.4, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.set(p.rx, p.ry, p.rz);
    dummy.updateMatrix();
    mountainsInst.setMatrixAt(idx, dummy.matrix);

    // Snow cap covers upper 42% of peak cleanly
    dummy.position.set(p.x, p.ry * 0.59, p.z);
    dummy.rotation.set(0, p.yaw + 0.15, 0);
    dummy.scale.set(p.rx * 0.43, p.ry * 0.43, p.rz * 0.43);
    dummy.updateMatrix();
    snowCapsInst.setMatrixAt(idx, dummy.matrix);
  });
  mountainsInst.instanceMatrix.needsUpdate = true;
  mountainsInst.computeBoundingSphere();
  snowCapsInst.instanceMatrix.needsUpdate = true;
  snowCapsInst.computeBoundingSphere();
  group.add(mountainsInst);
  group.add(snowCapsInst);

  // 3. Perimeter Stylized Conifers (128 trees framing outside [-465..+465] buildable area)
  for (let i = 0; i < 128; i++) {
    const theta = (i / 128) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const lInf = Math.max(Math.abs(cos), Math.abs(sin));
    const dist = (474 + rng() * 52) / Math.max(0.75, lInf);
    const x = centerX + cos * Math.min(565, dist);
    const z = centerZ + sin * Math.min(565, dist);
    if (Math.abs(x) < 466 && Math.abs(z) < 466) continue;
    pinePlacements.push({
      x,
      z,
      scale: 0.95 + rng() * 0.85,
      yaw: rng() * Math.PI * 2,
    });
  }

  const pineCount = pinePlacements.length;
  const pineCrownGeo = track(new THREE.ConeGeometry(2.1, 7.2, 6));
  pineCrownGeo.translate(0, 5.2, 0);
  const dioramaCrownGeo = track(createDioramaTreeCrownGeometry(1.45, 1.3, 1.05));
  const pineTrunkGeo = track(new THREE.CylinderGeometry(0.32, 0.44, 2.2, 5));
  pineTrunkGeo.translate(0, 1.1, 0);

  const pineCrownsInst = new THREE.InstancedMesh(dioramaCrownGeo, pineFoliageMat, pineCount);
  const pineTrunksInst = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineCount);
  const _toneColor = new THREE.Color();
  pinePlacements.forEach((t, idx) => {
    dummy.position.set(t.x, -0.05, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    pineCrownsInst.setMatrixAt(idx, dummy.matrix);
    pineTrunksInst.setMatrixAt(idx, dummy.matrix);
    _toneColor.setHex(PASTELLO_PALETTE.foliageTonesHex[idx % PASTELLO_PALETTE.foliageTonesHex.length]);
    pineCrownsInst.setColorAt(idx, _toneColor);
  });
  pineCrownsInst.instanceMatrix.needsUpdate = true;
  if (pineCrownsInst.instanceColor) pineCrownsInst.instanceColor.needsUpdate = true;
  pineTrunksInst.instanceMatrix.needsUpdate = true;
  pineCrownsInst.computeBoundingSphere();
  pineTrunksInst.computeBoundingSphere();
  group.add(pineCrownsInst);
  group.add(pineTrunksInst);

  const _hillBase = new THREE.Color();
  const _mountainBase = new THREE.Color();
  const _pineBase = new THREE.Color();
  const _snowTint = new THREE.Color('#dbe7f3');
  const _rainTint = new THREE.Color('#23303d');

  function applyBiomeVisibility(): void {
    const isIsland = currentBiome === 'coastal_island';
    const isAlpine = currentBiome === 'alpine_valley';
    hillsInst.visible = !isIsland;
    pineCrownsInst.visible = !isIsland;
    pineTrunksInst.visible = !isIsland;
    mountainsInst.visible = isAlpine;
    if (!isAlpine) {
      snowCapsInst.visible = false;
    }
  }

  function setBiome(biome: TrackBiome): void {
    currentBiome = biome;
    applyBiomeVisibility();
  }

  function setTrackExtent(extentM: number): void {
    const scale = Math.max(1, extentM / TRACK_WORLD_LIMIT_M);
    group.scale.set(scale, 1, scale);
  }

  function setGraphicStyle(style: GraphicStyle): void {
    currentStyle = style;
    const isMinimal = style === 'minimal_classic';
    pineCrownsInst.geometry = isMinimal ? pineCrownGeo : dioramaCrownGeo;
    pineFoliageMat.flatShading = isMinimal;
    pineFoliageMat.roughness = style === 'hot_wheels' ? 0.88 : 0.94;
    pineFoliageMat.needsUpdate = true;
  }

  function updateEnvironmentVisuals(
    env: EnvironmentConfig,
    surfaceWetness: number
  ): void {
    const isPro = currentStyle === 'motorsport_pro';
    const isHotWheels = currentStyle === 'hot_wheels';
    const isSnowing = env.weather === 'snow';
    const isFreezing = env.temperatureC <= 0;
    const isRaining = env.weather === 'light_rain' || env.weather === 'storm';
    const isAlpine = currentBiome === 'alpine_valley';

    _hillBase.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.hillLushHex
        : isPro
        ? PASTELLO_PALETTE.hillSageHex
        : 0x384637
    );
    _mountainBase.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.mountainSlateHex
        : isPro
        ? PASTELLO_PALETTE.mountainMistHex
        : 0x4b5563
    );
    // In Plastica Opaca & Hot Wheels, pineCrownsInst carries 3 coordinated matte sponge tones via instanceColor
    _pineBase.setHex(isPro || isHotWheels ? 0xffffff : 0x2c4230);
    pineTrunkMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.foliageTrunkHex
        : isPro
        ? PASTELLO_PALETTE.foliageTrunkHex
        : 0x4a3525
    );
    snowCapMat.color.setHex(
      isHotWheels ? HOT_WHEELS_PALETTE.snowCrispHex : PASTELLO_PALETTE.snowSoftHex
    );

    if (isSnowing || (isFreezing && surfaceWetness > 0.15)) {
      const snowBlend = isSnowing ? Math.max(0.55, Math.min(0.92, surfaceWetness + 0.35)) : 0.48;
      _hillBase.lerp(_snowTint, snowBlend);
      _mountainBase.lerp(_snowTint, snowBlend * 0.72);
      _pineBase.lerp(_snowTint, snowBlend * 0.45);
      snowCapsInst.visible = isAlpine;
    } else if (isRaining || surfaceWetness > 0.12) {
      const wetDarken = Math.min(0.45, surfaceWetness * 0.45);
      _hillBase.lerp(_rainTint, wetDarken);
      _mountainBase.lerp(_rainTint, wetDarken * 0.85);
      _pineBase.lerp(_rainTint, wetDarken * 0.55);
      snowCapsInst.visible = isAlpine && (isPro || isHotWheels || env.temperatureC < 16);
    } else {
      snowCapsInst.visible = isAlpine && (isPro || isHotWheels || env.temperatureC < 18);
    }

    if (!isPro && !isHotWheels) {
      // Flat uniform pine tone for Minimal Classic backup
      for (let i = 0; i < pineCount; i++) {
        _toneColor.setHex(0xffffff);
        pineCrownsInst.setColorAt(i, _toneColor);
      }
      if (pineCrownsInst.instanceColor) pineCrownsInst.instanceColor.needsUpdate = true;
    } else {
      const tones = isHotWheels
        ? HOT_WHEELS_PALETTE.foliageTonesHex
        : PASTELLO_PALETTE.foliageTonesHex;
      for (let i = 0; i < pineCount; i++) {
        _toneColor.setHex(tones[i % tones.length]);
        pineCrownsInst.setColorAt(i, _toneColor);
      }
      if (pineCrownsInst.instanceColor) pineCrownsInst.instanceColor.needsUpdate = true;
    }

    applyBiomeVisibility();
    hillMat.color.copy(_hillBase);
    mountainMat.color.copy(_mountainBase);
    pineFoliageMat.color.copy(_pineBase);
  }

  applyBiomeVisibility();

  function dispose(): void {
    for (const d of disposables) {
      d.dispose();
    }
  }

  return {
    group,
    setBiome,
    setTrackExtent,
    setGraphicStyle,
    updateEnvironmentVisuals,
    dispose,
  };
}
