import * as THREE from 'three';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  type EnvironmentConfig,
} from '../physics/environment';
import {
  PROVING_GROUND_HALF_SIZE,
  PROVING_GROUND_ZONES,
  SURFACE_CATALOG,
  SURFACE_ORDER,
  SUSPENSION_RAMPS,
  getRampHeightAt,
  getSurfaceSpec,
  type ProvingGroundConfig,
  type SurfaceType,
} from '../physics/surfaces';
import {
  getCachedHotWheelsCurbTexture,
  getCachedRacingCurbTexture,
  getCachedSurfaceTextureSet,
  createRampStripeTexture,
  createZoneSignTexture,
  type SurfaceTextureSet,
} from './textures';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from './graphicStyle';
import { buildHorizonLandscape } from './horizonLandscape';
import { TEST_TRACK_FEEDER } from '../tracks/specialTestTracks';

export interface ProvingGroundRig {
  group: THREE.Group;
  setGraphicStyle: (style: GraphicStyle) => void;
  updateConfig: (config: ProvingGroundConfig) => void;
  updateEnvironmentVisuals: (
    config: ProvingGroundConfig,
    env: EnvironmentConfig,
    surfaceWetness: number
  ) => void;
  dispose: () => void;
}

export function buildProvingGround(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): ProvingGroundRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  let currentStyle: GraphicStyle = 'motorsport_pro';

  // Pre-generate procedural texture sets for all 5 surface types (both styles)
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
      9,
      44
    );
    minimalTextureSets[type] = getCachedSurfaceTextureSet(
      type,
      maxAnisotropy,
      'minimal_classic',
      9,
      44
    );
  }

  // Outer surrounding apron (extends beyond playable 360x360 arena + connected East Test Track to horizon fog)
  const apronGeo = track(new THREE.PlaneGeometry(2600, 2600));
  const apronMat = track(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.grassApronHex,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.y = -0.04;
  apronMesh.receiveShadow = !isSoftwareGl;
  group.add(apronMesh);

  // 6 Zone Floor Strips spanning [-180, +180] x 360m
  const zoneMaterials: Record<SurfaceType, THREE.MeshPhysicalMaterial> = {} as Record<
    SurfaceType,
    THREE.MeshPhysicalMaterial
  >;

  for (const zone of PROVING_GROUND_ZONES) {
    const zoneWidth = zone.xMax - zone.xMin;
    const zoneGeo = track(new THREE.PlaneGeometry(zoneWidth, PROVING_GROUND_HALF_SIZE * 2, 1, 1));
    const texSet = proTextureSets[zone.type];
    const mat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: texSet.map,
        bumpMap: texSet.bumpMap,
        bumpScale: 0.055,
        roughness: 0.85,
        metalness: 0.05,
        clearcoat: 0.0,
        clearcoatRoughness: 0.15,
      })
    );
    zoneMaterials[zone.type] = mat;

    const mesh = new THREE.Mesh(zoneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(zone.centerX, 0, 0);
    mesh.receiveShadow = !isSoftwareGl;
    group.add(mesh);
  }

  // Zone Divider Lines (offset +0.025m on Y with polygonOffset to avoid Z-fighting)
  const dividerMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const dividerGeo = track(new THREE.PlaneGeometry(0.42, PROVING_GROUND_HALF_SIZE * 2));
  for (const boundaryX of [-130, -80, -30, 30, 105]) {
    const line = new THREE.Mesh(dividerGeo, dividerMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(boundaryX, 0.025, 0);
    group.add(line);
  }

  // Motorsport Pro Red/White Racing Curbs flanking main runway & zone borders
  const proCurbsGroup = new THREE.Group();
  const proCurbTex = getCachedRacingCurbTexture(maxAnisotropy, 1, 78);
  const hotWheelsCurbTex = getCachedHotWheelsCurbTexture(maxAnisotropy, 1, 78);
  const proCurbMat = track(
    new THREE.MeshStandardMaterial({
      map: proCurbTex,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const laneCurbGeo = track(new THREE.PlaneGeometry(0.72, PROVING_GROUND_HALF_SIZE * 2 - 4));
  for (const curbX of [-17.4, 17.4, -29.6, 29.6]) {
    const cMesh = new THREE.Mesh(laneCurbGeo, proCurbMat);
    cMesh.rotation.x = -Math.PI / 2;
    cMesh.position.set(curbX, 0.03, 0);
    cMesh.receiveShadow = !isSoftwareGl;
    proCurbsGroup.add(cMesh);
  }
  group.add(proCurbsGroup);

  // Starting Grid Box & Brake Reference Markers on central runway
  const markerMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const startLine = new THREE.Mesh(track(new THREE.PlaneGeometry(14, 0.45)), markerMat);
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.028, 39.5);
  group.add(startLine);

  // Distance tick markers every 25m along the central strip edges
  const distMarkerGeo = track(new THREE.PlaneGeometry(2.2, 0.35));
  for (let z = -150; z <= 150; z += 25) {
    const mL = new THREE.Mesh(distMarkerGeo, dividerMat);
    mL.rotation.x = -Math.PI / 2;
    mL.position.set(-16, 0.026, z);
    group.add(mL);
    const mR = new THREE.Mesh(distMarkerGeo, dividerMat);
    mR.rotation.x = -Math.PI / 2;
    mR.position.set(16, 0.026, z);
    group.add(mR);
  }

  // 2 Gentle Suspension Test Ramps (exact analytical match with getRampHeightAt)
  const rampTex = track(createRampStripeTexture(maxAnisotropy));
  const rampMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rampTex,
      roughness: 0.78,
      metalness: 0.05,
    })
  );

  for (const ramp of SUSPENSION_RAMPS) {
    const segX = 28;
    const segZ = 48;
    const rGeo = track(
      new THREE.PlaneGeometry(ramp.halfWidth * 2, ramp.halfLength * 2, segX, segZ)
    );
    rGeo.rotateX(-Math.PI / 2);
    const posAttr = rGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = ramp.xCenter + lx;
      const wz = ramp.zCenter + lz;
      const { height } = getRampHeightAt(wx, wz);
      posAttr.setY(i, height + 0.008);
    }
    rGeo.computeVertexNormals();
    const rampMesh = new THREE.Mesh(rGeo, rampMat);
    rampMesh.position.set(ramp.xCenter, 0, ramp.zCenter);
    rampMesh.receiveShadow = !isSoftwareGl;
    rampMesh.castShadow = !isSoftwareGl;
    group.add(rampMesh);
  }

  // Overhead / Roadside Gantry Signs for all 5 Zones (visible right from Cockpit!)
  const poleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.75,
      roughness: 0.35,
    })
  );
  const signBackMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.3,
      roughness: 0.6,
    })
  );

  const poleGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 6.2, 10));
  const signBoardGeo = track(new THREE.PlaneGeometry(13.5, 3.35));

  for (const zone of PROVING_GROUND_ZONES) {
    const cat = SURFACE_CATALOG[zone.type];
    const signTex = track(
      createZoneSignTexture(cat.zoneTag, cat.levels[2].shortLabel.toUpperCase(), cat.accentHex, maxAnisotropy)
    );
    const signFaceMat = track(
      new THREE.MeshBasicMaterial({
        map: signTex,
      })
    );

    // Place clear tall pylon signboards along the side/head of each zone (outside driving line)
    for (const signZ of [-18, -110]) {
      const gantry = new THREE.Group();
      const signX = zone.type === 'dry_asphalt' ? -22 : zone.centerX;
      gantry.position.set(signX, 0, signZ);

      const postL = new THREE.Mesh(poleGeo, poleMat);
      postL.position.set(-5.8, 3.1, 0);
      gantry.add(postL);

      const postR = new THREE.Mesh(poleGeo, poleMat);
      postR.position.set(5.8, 3.1, 0);
      gantry.add(postR);

      const backing = new THREE.Mesh(
        track(new THREE.BoxGeometry(13.8, 3.55, 0.2)),
        signBackMat
      );
      backing.position.set(0, 5.1, 0);
      gantry.add(backing);

      const frontFace = new THREE.Mesh(signBoardGeo, signFaceMat);
      frontFace.position.set(0, 5.1, 0.12);
      gantry.add(frontFace);

      const backFace = new THREE.Mesh(signBoardGeo, signFaceMat);
      backFace.position.set(0, 5.1, -0.12);
      backFace.rotation.y = Math.PI;
      gantry.add(backFace);

      group.add(gantry);
    }
  }

  // Instanced Perimeter Cones / Bollards around the 360x360m proving ground
  const coneGeo = track(new THREE.ConeGeometry(0.32, 0.85, 10));
  coneGeo.translate(0, 0.425, 0);
  const coneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.45,
      metalness: 0.05,
    })
  );

  const perimeterCoords: Array<[number, number]> = [];
  const step = 18;
  const edge = PROVING_GROUND_HALF_SIZE - 1.5;
  const eastDoorMinZ = TEST_TRACK_FEEDER.centerZ - TEST_TRACK_FEEDER.doorwayHalfSpanM;
  const eastDoorMaxZ = TEST_TRACK_FEEDER.centerZ + TEST_TRACK_FEEDER.doorwayHalfSpanM;
  for (let p = -edge; p <= edge; p += step) {
    perimeterCoords.push([p, -edge]);
    perimeterCoords.push([p, edge]);
    perimeterCoords.push([-edge, p]);
    if (p < eastDoorMinZ || p > eastDoorMaxZ) {
      perimeterCoords.push([edge, p]);
    }
  }

  const cones = new THREE.InstancedMesh(coneGeo, coneMat, perimeterCoords.length);
  const dummy = new THREE.Object3D();
  perimeterCoords.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 0, cz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    cones.setMatrixAt(idx, dummy.matrix);
  });
  cones.instanceMatrix.needsUpdate = true;
  cones.computeBoundingSphere();
  group.add(cones);

  // Asphalt feeder road connecting Dry Asphalt lane directly east into Pista Test Completa
  const feederLen = TEST_TRACK_FEEDER.endX - TEST_TRACK_FEEDER.startX;
  const feederWidth = TEST_TRACK_FEEDER.halfWidthM * 2;
  const feederCenterX = (TEST_TRACK_FEEDER.startX + TEST_TRACK_FEEDER.endX) * 0.5;
  const feederAsphaltMat = track(
    new THREE.MeshStandardMaterial({
      color: PASTELLO_PALETTE.asphaltDryHex,
      roughness: 0.90,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const feederGeo = track(new THREE.PlaneGeometry(feederLen, feederWidth));
  feederGeo.rotateX(-Math.PI / 2);
  const feederMesh = new THREE.Mesh(feederGeo, feederAsphaltMat);
  feederMesh.position.set(feederCenterX, 0.022, TEST_TRACK_FEEDER.centerZ);
  feederMesh.receiveShadow = !isSoftwareGl;
  group.add(feederMesh);

  // White edge stripes flanking the asphalt feeder corridor
  const feederEdgeGeo = track(new THREE.PlaneGeometry(feederLen, 0.36));
  feederEdgeGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const line = new THREE.Mesh(feederEdgeGeo, dividerMat);
    line.position.set(
      feederCenterX,
      0.036,
      TEST_TRACK_FEEDER.centerZ + side * (TEST_TRACK_FEEDER.halfWidthM - 0.35)
    );
    group.add(line);
  }

  // Painted directional dashes guiding drivers from the Piazzale straight to the East portal
  const feederDashGeo = track(new THREE.PlaneGeometry(7.0, 0.48));
  feederDashGeo.rotateX(-Math.PI / 2);
  for (let x = TEST_TRACK_FEEDER.startX + 18; x < TEST_TRACK_FEEDER.endX - 18; x += 22) {
    const dash = new THREE.Mesh(feederDashGeo, markerMat);
    dash.position.set(x, 0.038, TEST_TRACK_FEEDER.centerZ);
    group.add(dash);
  }

  // High-contrast overhead entry portal gantry at East border (x = 180)
  const portalGroup = new THREE.Group();
  portalGroup.position.set(TEST_TRACK_FEEDER.portalX, 0, TEST_TRACK_FEEDER.centerZ);
  const portalPostGeo = track(new THREE.CylinderGeometry(0.24, 0.28, 6.8, 10));
  const portalSpanHalf = TEST_TRACK_FEEDER.halfWidthM + 1.4;
  for (const side of [-1, 1] as const) {
    const post = new THREE.Mesh(portalPostGeo, poleMat);
    post.position.set(0, 3.4, side * portalSpanHalf);
    portalGroup.add(post);
  }
  const portalSignTex = track(
    createZoneSignTexture('PISTA TEST COMPLETA  →', 'RETTILINEO 900M · CRONOMETRO AUTO', '#10b981', maxAnisotropy)
  );
  const portalSignMat = track(new THREE.MeshBasicMaterial({ map: portalSignTex }));
  const portalBeamGeo = track(new THREE.BoxGeometry(0.45, 2.8, portalSpanHalf * 2 + 0.6));
  const portalBeam = new THREE.Mesh(portalBeamGeo, signBackMat);
  portalBeam.position.set(0, 5.8, 0);
  portalGroup.add(portalBeam);
  const portalFaceGeo = track(new THREE.PlaneGeometry(portalSpanHalf * 1.85, 2.55));
  const faceWest = new THREE.Mesh(portalFaceGeo, portalSignMat);
  faceWest.position.set(-0.24, 5.8, 0);
  faceWest.rotation.y = -Math.PI * 0.5;
  portalGroup.add(faceWest);
  const faceEast = new THREE.Mesh(
    portalFaceGeo,
    track(
      new THREE.MeshBasicMaterial({
        map: track(
          createZoneSignTexture('←  PIAZZALE DI PROVA', '6 SUPERFICI · DOSSI SOSPENSIONI', '#f59e0b', maxAnisotropy)
        ),
      })
    )
  );
  faceEast.position.set(0.24, 5.8, 0);
  faceEast.rotation.y = Math.PI * 0.5;
  portalGroup.add(faceEast);
  group.add(portalGroup);

  // Stylized Perimeter Foothills, Alpine Peaks & Conifer Woods expanded to frame both Piazzale + Test Track
  const horizonLandscape = track(buildHorizonLandscape(isSoftwareGl));
  horizonLandscape.setTrackExtent(920);
  group.add(horizonLandscape.group);

  const _baseColor = new THREE.Color();
  const _iceColor = new THREE.Color('#6f96b8');
  const _snowColor = new THREE.Color('#dce7f2');
  const _wetAsphaltColor = new THREE.Color('#131c28');

  function setGraphicStyle(style: GraphicStyle): void {
    currentStyle = style;
    const isPro = style === 'motorsport_pro';
    const isHotWheels = style === 'hot_wheels';
    proCurbsGroup.visible = isPro || isHotWheels;
    proCurbMat.map = isHotWheels ? hotWheelsCurbTex : proCurbTex;
    proCurbMat.roughness = isHotWheels ? 0.56 : 0.78;
    proCurbMat.flatShading = false;
    proCurbMat.needsUpdate = true;
    apronMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.grassLushHex
        : isPro
        ? PASTELLO_PALETTE.grassApronHex
        : 0x3b4436
    );
    apronMat.flatShading = false;
    apronMat.needsUpdate = true;
    feederAsphaltMat.color.setHex(
      isHotWheels
        ? HOT_WHEELS_PALETTE.asphaltDryHex
        : isPro
        ? PASTELLO_PALETTE.asphaltDryHex
        : 0x2a313b
    );
    feederAsphaltMat.roughness = isHotWheels ? 0.62 : isPro ? 0.92 : 0.84;
    horizonLandscape.setGraphicStyle(style);
    for (const zone of PROVING_GROUND_ZONES) {
      const texSet = (isPro || isHotWheels ? proTextureSets : minimalTextureSets)[zone.type];
      const mat = zoneMaterials[zone.type];
      if (mat.map !== texSet.map) {
        mat.map = texSet.map;
        mat.bumpMap = texSet.bumpMap;
        mat.needsUpdate = true;
      }
    }
  }

  function updateConfig(config: ProvingGroundConfig): void {
    updateEnvironmentVisuals(config, DEFAULT_ENVIRONMENT_CONFIG, 0);
  }

  function updateEnvironmentVisuals(
    config: ProvingGroundConfig,
    env: EnvironmentConfig,
    surfaceWetness: number
  ): void {
    const isFreezing = env.temperatureC < 0;
    const isRaining = env.weather === 'light_rain' || env.weather === 'storm';
    const isSnowing = env.weather === 'snow';
    const isPro = currentStyle === 'motorsport_pro';
    const isHotWheels = currentStyle === 'hot_wheels';
    const activeSets = isPro || isHotWheels ? proTextureSets : minimalTextureSets;

    for (const zone of PROVING_GROUND_ZONES) {
      const activeType = config.globalOverride ?? zone.type;
      const activeLevel = config.levels[activeType];
      const spec = getSurfaceSpec(activeType, activeLevel);
      const texSet = activeSets[activeType];
      const mat = zoneMaterials[zone.type];

      if (mat.map !== texSet.map) {
        mat.map = texSet.map;
        mat.bumpMap = texSet.bumpMap;
        mat.needsUpdate = true;
      }

      _baseColor.set(spec.visual.baseColor);
      let roughness = spec.visual.roughness;
      let metalness = spec.visual.metalness;
      let clearcoat = spec.visual.clearcoat;

      if (isHotWheels) {
        // Hot Wheels die-cast track: dark velvety satin asphalt, vivid turf, pure snow
        if (activeType === 'dry_asphalt') {
          _baseColor.setHex(HOT_WHEELS_PALETTE.asphaltDryHex);
          roughness = 0.62;
          metalness = 0.06;
          clearcoat = 0.16;
        } else if (activeType === 'wet_asphalt') {
          _baseColor.setHex(HOT_WHEELS_PALETTE.asphaltWetHex);
          roughness = 0.14;
          metalness = 0.22;
          clearcoat = 0.88;
        } else if (activeType === 'grass') {
          _baseColor.setHex(
            activeLevel >= 2 ? HOT_WHEELS_PALETTE.grassDeepHex : HOT_WHEELS_PALETTE.grassLushHex
          );
          roughness = 0.92;
          metalness = 0.0;
          clearcoat = 0.0;
        } else if (activeType === 'dirt_mud') {
          // Keep dirt_mud matte & progressively darker by level (never plastic/glossy!)
          _baseColor.set(spec.visual.baseColor);
          roughness = Math.max(0.84, spec.visual.roughness);
          metalness = 0.0;
          clearcoat = Math.min(0.05, spec.visual.clearcoat);
        } else if (activeType === 'gravel') {
          _baseColor.set(spec.visual.baseColor);
          roughness = 0.96;
          metalness = 0.0;
          clearcoat = 0.0;
        } else if (activeType === 'snow_ice') {
          _baseColor.setHex(HOT_WHEELS_PALETTE.snowCrispHex);
          roughness = 0.72;
          metalness = 0.04;
          clearcoat = 0.12;
        }
      } else if (isPro) {
        // Pastello Scandinavian matte tones (physics coefficients untouched)
        if (activeType === 'dry_asphalt') {
          _baseColor.setHex(PASTELLO_PALETTE.asphaltDryHex);
          roughness = 0.90;
          metalness = 0.03;
          clearcoat = 0.0;
        } else if (activeType === 'wet_asphalt') {
          _baseColor.setHex(PASTELLO_PALETTE.asphaltWetHex);
          roughness = 0.18;
          metalness = 0.16;
          clearcoat = 0.72;
        } else if (activeType === 'grass') {
          _baseColor.setHex(activeLevel >= 2 ? PASTELLO_PALETTE.grassApronHex : PASTELLO_PALETTE.grassSageHex);
          roughness = 0.96;
          metalness = 0.0;
        } else if (activeType === 'dirt_mud') {
          // Matte earthy browns darkening from Lv.1 to Lv.3
          _baseColor.set(spec.visual.baseColor);
          roughness = Math.max(0.86, spec.visual.roughness);
          metalness = 0.0;
          clearcoat = Math.min(0.04, spec.visual.clearcoat);
        } else if (activeType === 'gravel') {
          _baseColor.set(spec.visual.baseColor);
          roughness = 0.97;
          metalness = 0.0;
          clearcoat = 0.0;
        } else if (activeType === 'snow_ice') {
          _baseColor.setHex(PASTELLO_PALETTE.snowSoftHex);
          roughness = 0.80;
          metalness = 0.02;
        }
      }

      const isNaturallyWet =
        activeType === 'wet_asphalt' ||
        (activeType === 'grass' && activeLevel >= 2) ||
        (activeType === 'dirt_mud' && activeLevel === 3);

      if (isFreezing && (isNaturallyWet || ((isRaining || surfaceWetness > 0.22) && (activeType === 'dry_asphalt' || activeType === 'grass' || activeType === 'gravel')))) {
        // Freezing black ice glaze
        _baseColor.lerp(_iceColor, activeType === 'wet_asphalt' ? 0.65 : 0.45);
        roughness = 0.08;
        metalness = 0.20;
        clearcoat = 0.96;
      } else if (isSnowing && surfaceWetness > 0.08 && activeType !== 'snow_ice') {
        // Light snow dusting across lanes
        const snowAmt = Math.min(0.82, surfaceWetness * 0.85);
        _baseColor.lerp(_snowColor, snowAmt);
        roughness = 0.86;
        clearcoat = 0.08;
      } else if (surfaceWetness > 0.05) {
        if (activeType === 'dry_asphalt') {
          _baseColor.lerp(_wetAsphaltColor, surfaceWetness * 0.85);
          roughness = THREE.MathUtils.lerp(roughness, 0.16, surfaceWetness);
          metalness = THREE.MathUtils.lerp(metalness, 0.20, surfaceWetness);
          clearcoat = Math.max(clearcoat, surfaceWetness * 0.88);
        } else if (activeType === 'dirt_mud') {
          // Darken richly while staying genuinely matte earth/mud (zero plastic shine)
          _baseColor.multiplyScalar(1 - surfaceWetness * 0.36);
          roughness = THREE.MathUtils.lerp(roughness, 0.80, surfaceWetness);
          clearcoat = Math.min(0.06, Math.max(clearcoat, surfaceWetness * 0.05));
        } else if (activeType === 'gravel') {
          // Rain darkens & compacts gravel slightly without making it shiny
          _baseColor.multiplyScalar(1 - surfaceWetness * 0.24);
          roughness = THREE.MathUtils.lerp(roughness, 0.88, surfaceWetness);
          clearcoat = 0.0;
        } else if (activeType === 'grass') {
          _baseColor.multiplyScalar(1 - surfaceWetness * 0.28);
          roughness = THREE.MathUtils.lerp(roughness, 0.62, surfaceWetness);
          clearcoat = Math.max(clearcoat, surfaceWetness * 0.18);
        }
      }

      mat.color.copy(_baseColor);
      mat.roughness = roughness;
      mat.metalness = metalness;
      mat.clearcoat = clearcoat;
      mat.bumpScale =
        activeType === 'dry_asphalt' && activeLevel === 3
          ? isPro
            ? 0.11
            : 0.09
          : activeType === 'gravel'
          ? 0.075 + activeLevel * 0.025
          : isPro
          ? 0.06
          : 0.04;
    }

    horizonLandscape.updateEnvironmentVisuals(env, surfaceWetness);
  }

  function dispose(): void {
    for (const d of disposables) {
      d.dispose();
    }
  }

  return { group, setGraphicStyle, updateConfig, updateEnvironmentVisuals, dispose };
}
