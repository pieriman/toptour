import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  TIRE_THERMAL_WINDOWS,
  getTireThermalHex,
  type TireThermalState,
  type WeatherCondition,
  type WiperMode,
} from '../physics/environment';
import {
  BRAKE_TYPE_SPECS,
  DEFAULT_VEHICLE_SETUP,
  ENGINE_SPECS,
  computeStaticSuspensionGeometry,
  computeVehicleEngineeringEstimate,
  getAxleWheelLayoutForSetup,
  type AllWheelId,
  type EngineType,
  type TireCompound,
  type VehicleSetup,
  formatAidLevelShort,
  type AidLevel,
} from '../physics/vehicleConfig';
import { ALL_WHEEL_IDS, type VehicleTelemetry } from '../physics/vehiclePhysics';
import type { GraphicStyle } from './graphicStyle';
import {
  buildSculptedCar,
  resolveCarArchetype,
} from './sculptedCarBuilder';
import { createContactShadowTexture } from './textures';
import {
  XBOX_DROPS_UPLOAD_INTERVAL_SEC,
  XBOX_GAUGE_UPLOAD_INTERVAL_MS,
} from './xboxRenderProfile';

export interface VehicleVisualRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  cockpitCameraAnchor: THREE.Object3D;
  steeringWheelGroup: THREE.Group;
  rpmNeedlePivot: THREE.Group;
  wheelAssemblies: Record<
    AllWheelId,
    {
      steerGroup: THREE.Group;
      spinGroup: THREE.Group;
      caliperMesh: THREE.Mesh;
      strutMesh: THREE.Mesh;
    }
  >;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  contactShadowMesh: THREE.Mesh;
  setCockpitView: (isCockpit: boolean) => void;
  setGraphicStyle: (style: GraphicStyle) => void;
  applySetup: (setup: VehicleSetup) => void;
  updateFromTelemetry: (
    telemetry: VehicleTelemetry,
    isBraking: boolean,
    avgConsumptionPer100Km?: number | null
  ) => void;
  updateEnvironmentVisuals: (
    dt: number,
    weather: WeatherCondition,
    wiperMode: WiperMode,
    headlightsOn: boolean,
    nightFactor?: number
  ) => void;
  dispose: () => void;
}

const GAUGE_W = 1024;
const GAUGE_H = 264;
const TACH_CX = 178;
const TACH_CY = 112;
const TACH_R = 76;

function drawStaticGaugeBase(
  canvas: HTMLCanvasElement,
  engineType: EngineType
): void {
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, GAUGE_W, GAUGE_H);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, GAUGE_W - 12, GAUGE_H - 12);

  // Dividers between Tachometer/kW | Speed+Gear+Aids | 4-Wheel Grip
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(354, 18);
  ctx.lineTo(354, GAUGE_H - 18);
  ctx.moveTo(690, 18);
  ctx.lineTo(690, GAUGE_H - 18);
  ctx.stroke();

  const startAng = Math.PI * 0.78;
  const endAng = Math.PI * 2.22;

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(TACH_CX, TACH_CY, TACH_R, startAng, endAng);
  ctx.stroke();

  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (engineType === 'electric') {
    const zeroFrac = 0.25;
    const zeroAng = startAng + zeroFrac * (endAng - startAng);

    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(TACH_CX, TACH_CY, TACH_R, startAng, zeroAng);
    ctx.stroke();

    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(TACH_CX, TACH_CY, TACH_R, zeroAng, endAng);
    ctx.stroke();

    const evTicks: Array<{ frac: number; label: string; color: string }> = [
      { frac: 0.0, label: '-30', color: '#34d399' },
      { frac: 0.25, label: '0', color: '#f8fafc' },
      { frac: 0.50, label: '33', color: '#cbd5e1' },
      { frac: 0.75, label: '66', color: '#cbd5e1' },
      { frac: 1.0, label: '100', color: '#38bdf8' },
    ];

    for (const tk of evTicks) {
      const a = startAng + tk.frac * (endAng - startAng);
      const tx1 = TACH_CX + Math.cos(a) * (TACH_R - 12);
      const ty1 = TACH_CY + Math.sin(a) * (TACH_R - 12);
      const tx2 = TACH_CX + Math.cos(a) * (TACH_R + 7);
      const ty2 = TACH_CY + Math.sin(a) * (TACH_R + 7);
      ctx.strokeStyle = tk.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(tx1, ty1);
      ctx.lineTo(tx2, ty2);
      ctx.stroke();

      const lx = TACH_CX + Math.cos(a) * (TACH_R - 27);
      const ly = TACH_CY + Math.sin(a) * (TACH_R - 27);
      ctx.fillStyle = tk.color;
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(tk.label, lx, ly);
    }

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 13px "Chakra Petch", sans-serif';
    ctx.fillText('POTENZA kW / %', TACH_CX, TACH_CY + 44);
  } else {
    const isDiesel = engineType === 'diesel' || engineType === 'diesel_na';
    const maxUnits = isDiesel ? 5 : engineType === 'petrol' ? 9 : 8;
    const redlineUnits = isDiesel ? 4.0 : engineType === 'petrol' ? 7.8 : 6.8;
    const redStart = startAng + (redlineUnits / maxUnits) * (endAng - startAng);

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(TACH_CX, TACH_CY, TACH_R, redStart, endAng);
    ctx.stroke();

    for (let i = 0; i <= maxUnits; i++) {
      const a = startAng + (i / maxUnits) * (endAng - startAng);
      const tx1 = TACH_CX + Math.cos(a) * (TACH_R - 11);
      const ty1 = TACH_CY + Math.sin(a) * (TACH_R - 11);
      const tx2 = TACH_CX + Math.cos(a) * (TACH_R + 6);
      const ty2 = TACH_CY + Math.sin(a) * (TACH_R + 6);
      const isRed = i >= redlineUnits;
      ctx.strokeStyle = isRed ? '#ef4444' : '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tx1, ty1);
      ctx.lineTo(tx2, ty2);
      ctx.stroke();

      const lx = TACH_CX + Math.cos(a) * (TACH_R - 27);
      const ly = TACH_CY + Math.sin(a) * (TACH_R - 27);
      ctx.fillStyle = isRed ? '#f87171' : '#f1f5f9';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.fillText(String(i), lx, ly);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "Chakra Petch", sans-serif';
    ctx.fillText('GIRI x1000', TACH_CX, TACH_CY + 44);
  }

  // Divider above bottom-left Fuel & Consumption strip
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(20, 190);
  ctx.lineTo(340, 190);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 14px "Chakra Petch", sans-serif';
  ctx.fillText('VELOCITÀ (KM/H)', 522, 24);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px "Chakra Petch", sans-serif';
  ctx.fillText('TEMP. & GRIP GOMME', 852, 26);
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);

  // Smooth soft feathered headlight cone guaranteed to reach alpha=0 inside all 4 borders
  const vert = ctx.createLinearGradient(0, 252, 0, 8);
  vert.addColorStop(0.0, 'rgba(255, 248, 224, 0.0)');
  vert.addColorStop(0.06, 'rgba(255, 248, 224, 0.92)');
  vert.addColorStop(0.28, 'rgba(255, 245, 210, 0.62)');
  vert.addColorStop(0.62, 'rgba(255, 238, 190, 0.28)');
  vert.addColorStop(0.88, 'rgba(255, 230, 170, 0.08)');
  vert.addColorStop(1.0, 'rgba(255, 224, 150, 0.0)');

  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, 128, 256);

  // Horizontal Gaussian-like soft cone mask (broad coverage near bumper and downrange)
  ctx.globalCompositeOperation = 'destination-in';
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = 128;
  maskCanvas.height = 256;
  const mctx = maskCanvas.getContext('2d')!;
  for (let y = 0; y < 256; y++) {
    const t = 1 - y / 255; // 0 at bottom (car nose), 1 at top (far)
    const halfWidth = 10 + t * 52;
    const g = mctx.createLinearGradient(64 - halfWidth, y, 64 + halfWidth, y);
    g.addColorStop(0.0, 'rgba(255,255,255,0)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.5, 'rgba(255,255,255,1)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.85)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    mctx.fillStyle = g;
    mctx.fillRect(0, y, 128, 1);
  }
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function computeBodyGeometryKey(setup: VehicleSetup, graphicStyle: GraphicStyle): string {
  const d = setup.dimensions;
  const s = setup.bodyShape;
  const exhaustTier =
    setup.engineType === 'electric'
      ? 0
      : setup.cylinders >= 8 || setup.powerHp >= 280
        ? 4
        : setup.cylinders >= 6 || setup.powerHp >= 150
          ? 2
          : 1;
  const hasScoop =
    setup.enginePosition === 'front' &&
    s.hoodLengthM >= 0.04 &&
    s.hoodHeightM >= 0.04 &&
    (setup.engineType === 'petrol_turbo' ||
      setup.engineType === 'diesel' ||
      setup.cylinders >= 6 ||
      setup.powerHp >= 240)
      ? 1
      : 0;

  return [
    graphicStyle,
    setup.garagePresetId ?? '',
    resolveCarArchetype(setup) ?? 'legacy',
    setup.bodyType,
    s.bodyVariant ?? 'standard',
    setup.axleCount,
    setup.aeroLevel,
    setup.enginePosition,
    exhaustTier,
    hasScoop,
    setup.brakes.brakeType,
    setup.brakes.discDiameterMm,
    d.trackWidthM.toFixed(2),
    d.bodyHeightScale.toFixed(2),
    d.wheelbaseM.toFixed(2),
    d.groundClearanceM.toFixed(2),
    d.wheelDiameterM.toFixed(2),
    d.tireProfilePct.toFixed(0),
    d.tireSectionWidthMm.toFixed(0),
    s.hoodWidthRatio.toFixed(2),
    s.hoodHeightM.toFixed(2),
    s.hoodLengthM.toFixed(2),
    s.cabinWidthRatio.toFixed(2),
    s.cabinHeightM.toFixed(2),
    s.cabinLengthM.toFixed(2),
    s.rearWidthRatio.toFixed(2),
    s.rearHeightM.toFixed(2),
    s.rearLengthM.toFixed(2),
    s.windshieldRake.toFixed(2),
  ].join('|');
}

export function buildVehicleVisualRig(
  isSoftwareGl: boolean,
  isXboxBrowser = false
): VehicleVisualRig {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  // Persistent child groups inside chassisGroup
  const dynamicBodyGroup = new THREE.Group();
  chassisGroup.add(dynamicBodyGroup);

  const persistentDisposables: Array<{ dispose: () => void }> = [];
  const dynamicGeos: THREE.BufferGeometry[] = [];
  const trackPersist = <T extends { dispose: () => void }>(item: T): T => {
    persistentDisposables.push(item);
    return item;
  };
  const trackBodyGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    dynamicGeos.push(geo);
    return geo;
  };

  // Materials (Plastica Opaca satin ABS defaults; Hot Wheels die-cast & Minimal backup via setGraphicStyle)
  const paintMat = trackPersist(
    new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      metalness: 0.0,
      roughness: 0.54,
      clearcoat: 0.14,
      clearcoatRoughness: 0.58,
      envMapIntensity: 0.25,
    })
  );
  const darkCarbonMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      metalness: 0.06,
      roughness: 0.86,
      envMapIntensity: 0.28,
    })
  );
  const dashMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0x141922,
      metalness: 0.04,
      roughness: 0.90,
    })
  );
  const alloyMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6de,
      metalness: 0.15,
      roughness: 0.52,
      envMapIntensity: 0.30,
    })
  );
  const tireMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      metalness: 0.0,
      roughness: 0.90,
    })
  );
  const glassMat = trackPersist(
    new THREE.MeshPhysicalMaterial({
      color: 0x26323d,
      metalness: 0.05,
      roughness: 0.42,
      clearcoat: 0.0,
      clearcoatRoughness: 0.5,
      transparent: true,
      opacity: 0.68,
      envMapIntensity: 0.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const sideGlassMat = trackPersist(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e2833,
      metalness: 0.05,
      roughness: 0.42,
      clearcoat: 0.0,
      clearcoatRoughness: 0.5,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 0.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const chromeMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.94,
      roughness: 0.14,
    })
  );
  const headlightMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xfefce8,
      emissive: 0xfef3c7,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    })
  );
  const brakeLightMaterial = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    })
  );
  const caliperMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      metalness: 0.35,
      roughness: 0.32,
    })
  );
  const brakeDiscMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.84,
      roughness: 0.24,
    })
  );
  const roofContrastMat = trackPersist(
    new THREE.MeshPhysicalMaterial({
      color: 0x1f2632,
      metalness: 0.0,
      roughness: 0.58,
      clearcoat: 0.10,
      clearcoatRoughness: 0.62,
      envMapIntensity: 0.22,
    })
  );
  const liveryAccentMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.16,
      roughness: 0.34,
    })
  );
  const claddingMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0x1c212b,
      metalness: 0.08,
      roughness: 0.84,
    })
  );
  const amberMarkerMat = trackPersist(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.28,
    })
  );

  // Dual-beam headlight rig: long-range central beam + wide lateral flood low-beam
  const headlightSpot = new THREE.SpotLight(0xfff7e2, 0, 120, 0.68, 0.62, 1.05);
  headlightSpot.position.set(0, 0.42, -2.18);
  headlightSpot.castShadow = false;
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, -0.15, -48);
  chassisGroup.add(headlightTarget);
  headlightSpot.target = headlightTarget;
  chassisGroup.add(headlightSpot);

  const headlightWideSpot = new THREE.SpotLight(0xffefc9, 0, 58, 1.08, 0.85, 1.12);
  headlightWideSpot.position.set(0, 0.38, -2.12);
  headlightWideSpot.castShadow = false;
  const headlightWideTarget = new THREE.Object3D();
  headlightWideTarget.position.set(0, -0.22, -18);
  chassisGroup.add(headlightWideTarget);
  headlightWideSpot.target = headlightWideTarget;
  chassisGroup.add(headlightWideSpot);

  const beamTex = trackPersist(createHeadlightBeamTexture());
  const beamMat = trackPersist(
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const beamWideMat = trackPersist(
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const beamGeo = trackPersist(new THREE.PlaneGeometry(7.2, 54));
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.rotation.x = -Math.PI / 2;
  beamL.visible = false;
  beamL.renderOrder = 3;
  chassisGroup.add(beamL);

  const beamR = new THREE.Mesh(beamGeo, beamMat);
  beamR.rotation.x = -Math.PI / 2;
  beamR.visible = false;
  beamR.renderOrder = 3;
  chassisGroup.add(beamR);

  const beamWideGeo = trackPersist(new THREE.PlaneGeometry(18.5, 30));
  const beamWide = new THREE.Mesh(beamWideGeo, beamWideMat);
  beamWide.rotation.x = -Math.PI / 2;
  beamWide.visible = false;
  beamWide.renderOrder = 3;
  chassisGroup.add(beamWide);

  // Additive radial glow halo sprites for Hot Wheels headlights & brake lights
  const createGlowSpriteTex = (inner: string, mid: string) => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0.0, inner);
    g.addColorStop(0.32, mid);
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return trackPersist(t);
  };
  const hlGlowTex = createGlowSpriteTex('rgba(255,252,235,1.0)', 'rgba(255,232,175,0.48)');
  const tlGlowTex = createGlowSpriteTex('rgba(255,95,85,1.0)', 'rgba(235,28,36,0.52)');
  const hlGlowMat = trackPersist(
    new THREE.SpriteMaterial({
      map: hlGlowTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const tlGlowMat = trackPersist(
    new THREE.SpriteMaterial({
      map: tlGlowTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const hlGlowL = new THREE.Sprite(hlGlowMat);
  const hlGlowR = new THREE.Sprite(hlGlowMat);
  const tlGlowL = new THREE.Sprite(tlGlowMat);
  const tlGlowR = new THREE.Sprite(tlGlowMat);
  hlGlowL.scale.set(0.68, 0.42, 1);
  hlGlowR.scale.set(0.68, 0.42, 1);
  tlGlowL.scale.set(0.72, 0.42, 1);
  tlGlowR.scale.set(0.72, 0.42, 1);
  hlGlowL.visible = false;
  hlGlowR.visible = false;
  tlGlowL.visible = false;
  tlGlowR.visible = false;
  hlGlowL.renderOrder = 6;
  hlGlowR.renderOrder = 6;
  tlGlowL.renderOrder = 6;
  tlGlowR.renderOrder = 6;
  chassisGroup.add(hlGlowL, hlGlowR, tlGlowL, tlGlowR);

  let lastIsBraking = false;
  let lastHeadlightsOn = false;
  let lastNightFactor = 0;

  const makeBodyBox = (w: number, h: number, d: number, r = 0.055): THREE.BufferGeometry => {
    if (currentGraphicStyle === 'minimal_classic') {
      return trackBodyGeo(new THREE.BoxGeometry(w, h, d));
    }
    const maxR = Math.min(w, h, d) * 0.28;
    const rad = Math.max(0.01, Math.min(r, maxR));
    return trackBodyGeo(new RoundedBoxGeometry(w, h, d, 2, rad));
  };

  // Cockpit Camera Anchor (driver eye) + Camera-locked Interior Dashboard & Steering Wheel
  const cockpitCameraAnchor = new THREE.Object3D();
  cockpitCameraAnchor.position.set(-0.34, 0.84, 0.11);
  chassisGroup.add(cockpitCameraAnchor);

  // Parented directly to cockpitCameraAnchor so the dashboard & top steering rim ALWAYS stay
  // identically framed near the bottom edge regardless of bodyHeightScale, clearance, or wheel size!
  const cockpitInteriorGroup = new THREE.Group();
  cockpitInteriorGroup.position.set(0, -0.235, -0.23);
  cockpitCameraAnchor.add(cockpitInteriorGroup);

  // Subtle interior fill light active ONLY in cockpit view so dashboard, pillars & trim are never black
  const cockpitFillLight = new THREE.PointLight(0xf1f5f9, 0.0, 2.8, 1.3);
  cockpitFillLight.position.set(0, 0.24, -0.05);
  cockpitInteriorGroup.add(cockpitFillLight);

  const dashBase = new THREE.Mesh(
    trackPersist(new THREE.BoxGeometry(1.36, 0.16, 0.24)),
    dashMat
  );
  dashBase.position.set(0, -0.175, -0.22);
  cockpitInteriorGroup.add(dashBase);

  const clusterW = 0.43;
  const clusterH = 0.104;
  const clusterCenterX = 0;
  const clusterCenterY = 0.052;
  const clusterCenterZ = -0.185;

  const binnacle = new THREE.Mesh(
    trackPersist(new THREE.BoxGeometry(0.46, 0.120, 0.12)),
    darkCarbonMat
  );
  binnacle.position.set(clusterCenterX, clusterCenterY, -0.25);
  cockpitInteriorGroup.add(binnacle);

  const staticGaugeBase = document.createElement('canvas');
  staticGaugeBase.width = GAUGE_W;
  staticGaugeBase.height = GAUGE_H;
  let currentFaceEngineType: EngineType = DEFAULT_VEHICLE_SETUP.engineType;
  drawStaticGaugeBase(staticGaugeBase, currentFaceEngineType);

  const gaugeCanvas = document.createElement('canvas');
  gaugeCanvas.width = GAUGE_W;
  gaugeCanvas.height = GAUGE_H;
  const gaugeCtx = gaugeCanvas.getContext('2d')!;
  // On Xbox Edge, upload a 512x128 downscaled copy to cut VRAM & D3D11 staging upload traffic by 4x
  const gaugeUploadCanvas = isXboxBrowser ? document.createElement('canvas') : null;
  if (gaugeUploadCanvas) {
    gaugeUploadCanvas.width = 512;
    gaugeUploadCanvas.height = 128;
  }
  const gaugeUploadCtx = gaugeUploadCanvas ? gaugeUploadCanvas.getContext('2d') : null;
  const gaugeTex = trackPersist(
    new THREE.CanvasTexture(gaugeUploadCanvas ?? gaugeCanvas)
  );
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  gaugeTex.generateMipmaps = false;
  gaugeTex.minFilter = THREE.LinearFilter;
  gaugeTex.magFilter = THREE.LinearFilter;
  gaugeTex.anisotropy = 1;

  const gaugeMat = trackPersist(new THREE.MeshBasicMaterial({ map: gaugeTex }));
  const gaugePlane = new THREE.Mesh(
    trackPersist(new THREE.PlaneGeometry(clusterW, clusterH)),
    gaugeMat
  );
  gaugePlane.position.set(clusterCenterX, clusterCenterY, clusterCenterZ);
  gaugePlane.rotation.x = -0.10;
  cockpitInteriorGroup.add(gaugePlane);

  const needleOffsetX = ((TACH_CX / GAUGE_W) - 0.5) * clusterW;
  const needleOffsetY = (0.5 - (TACH_CY / GAUGE_H)) * clusterH;
  const rpmNeedlePivot = new THREE.Group();
  rpmNeedlePivot.position.set(
    clusterCenterX + needleOffsetX,
    clusterCenterY + needleOffsetY,
    clusterCenterZ + 0.006
  );
  rpmNeedlePivot.rotation.x = -0.10;
  cockpitInteriorGroup.add(rpmNeedlePivot);

  const needleGeo = trackPersist(new THREE.BoxGeometry(0.0045, 0.029, 0.003));
  needleGeo.translate(0, 0.0115, 0);
  const needleMesh = new THREE.Mesh(
    needleGeo,
    trackPersist(new THREE.MeshBasicMaterial({ color: 0xf97316 }))
  );
  rpmNeedlePivot.add(needleMesh);

  const needleCap = new THREE.Mesh(
    trackPersist(new THREE.CylinderGeometry(0.0065, 0.0065, 0.005, 12)),
    alloyMat
  );
  needleCap.rotation.x = Math.PI / 2;
  rpmNeedlePivot.add(needleCap);

  const steeringColumnPivot = new THREE.Group();
  steeringColumnPivot.position.set(0, -0.068, -0.08);
  steeringColumnPivot.rotation.x = 0.20;
  cockpitInteriorGroup.add(steeringColumnPivot);

  const columnShaft = new THREE.Mesh(
    trackPersist(new THREE.CylinderGeometry(0.018, 0.022, 0.10, 12)),
    darkCarbonMat
  );
  columnShaft.rotation.x = Math.PI / 2 - 0.45;
  columnShaft.position.set(0, -0.028, -0.052);
  steeringColumnPivot.add(columnShaft);

  const steeringWheelGroup = new THREE.Group();
  steeringColumnPivot.add(steeringWheelGroup);

  const rimMesh = new THREE.Mesh(
    trackPersist(new THREE.TorusGeometry(0.118, 0.013, 12, 32)),
    darkCarbonMat
  );
  steeringWheelGroup.add(rimMesh);

  const topMarker = new THREE.Mesh(
    trackPersist(new THREE.TorusGeometry(0.118, 0.0145, 8, 8, 0.28)),
    caliperMat
  );
  topMarker.rotation.z = Math.PI / 2 - 0.14;
  steeringWheelGroup.add(topMarker);

  const hubMesh = new THREE.Mesh(
    trackPersist(new THREE.CylinderGeometry(0.034, 0.034, 0.024, 16)),
    darkCarbonMat
  );
  hubMesh.rotation.x = Math.PI / 2;
  steeringWheelGroup.add(hubMesh);

  const spokeSide = new THREE.Mesh(
    trackPersist(new THREE.BoxGeometry(0.224, 0.020, 0.012)),
    alloyMat
  );
  spokeSide.position.y = -0.008;
  steeringWheelGroup.add(spokeSide);

  const spokeBottom = new THREE.Mesh(
    trackPersist(new THREE.BoxGeometry(0.024, 0.112, 0.012)),
    alloyMat
  );
  spokeBottom.position.y = -0.064;
  steeringWheelGroup.add(spokeBottom);

  // Windshield & Wiper Frame (repositioned per setup)
  const wiperFrameGroup = new THREE.Group();
  chassisGroup.add(wiperFrameGroup);

  const DROPS_W = 512;
  const DROPS_H = 320;
  const dropsCanvas = document.createElement('canvas');
  dropsCanvas.width = DROPS_W;
  dropsCanvas.height = DROPS_H;
  const dropsCtx = dropsCanvas.getContext('2d')!;
  const dropsTex = trackPersist(new THREE.CanvasTexture(dropsCanvas));
  dropsTex.colorSpace = THREE.SRGBColorSpace;
  dropsTex.generateMipmaps = false;
  dropsTex.minFilter = THREE.LinearFilter;
  dropsTex.magFilter = THREE.LinearFilter;
  dropsTex.anisotropy = 1;
  const dropsMat = trackPersist(
    new THREE.MeshBasicMaterial({
      map: dropsTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const dropsPlane = new THREE.Mesh(
    trackPersist(new THREE.PlaneGeometry(1.32, 0.82)),
    dropsMat
  );
  dropsPlane.position.set(0, 0, -0.008);
  dropsPlane.renderOrder = 6;
  dropsPlane.visible = false;
  wiperFrameGroup.add(dropsPlane);

  const createWiperArm = (pivotX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(pivotX, -0.385, -0.018);

    const arm = new THREE.Mesh(
      trackPersist(new THREE.BoxGeometry(0.018, 0.30, 0.012)),
      darkCarbonMat
    );
    arm.position.set(0, 0.15, 0);
    pivot.add(arm);

    const blade = new THREE.Mesh(
      trackPersist(new THREE.BoxGeometry(0.016, 0.38, 0.016)),
      dashMat
    );
    blade.position.set(0, 0.36, -0.003);
    pivot.add(blade);

    wiperFrameGroup.add(pivot);
    return pivot;
  };
  const wiperPivotL = createWiperArm(-0.46);
  const wiperPivotR = createWiperArm(0.10);
  const WIPER_REST_ANGLE = -1.52;
  const WIPER_TOP_ANGLE = 0.24;
  wiperPivotL.rotation.z = WIPER_REST_ANGLE;
  wiperPivotR.rotation.z = WIPER_REST_ANGLE;

  // Pool of up to 8 Wheel & Suspension Assemblies (2, 3, or 4 axles)
  const wheelAssemblies = {} as VehicleVisualRig['wheelAssemblies'];
  const wheelGeoDisposables: THREE.BufferGeometry[] = [];

  for (const id of ALL_WHEEL_IDS) {
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    const caliperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.082, 0.044), caliperMat);
    const strutMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.44, 8), alloyMat);
    wheelGeoDisposables.push(caliperMesh.geometry, strutMesh.geometry);

    steerGroup.add(caliperMesh);
    steerGroup.add(strutMesh);
    root.add(steerGroup);

    wheelAssemblies[id] = { steerGroup, spinGroup, caliperMesh, strutMesh };
  }

  // Ground-hugging Contact Shadow Disc (aligned to road slope with polygonOffset so hills never clip it)
  let f1HaloCenterMeshes: THREE.Object3D[] = [];
  let isCockpitMode = false;
  const shadowTex = trackPersist(createContactShadowTexture());
  const shadowMat = trackPersist(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    })
  );
  const shadowGeo = trackPersist(new THREE.PlaneGeometry(2.65, 5.15));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadowMesh.renderOrder = 4;
  root.add(contactShadowMesh);

  let currentWidthOffset = 0;
  let currentWheelRadius = 0.34;
  let currentTireCompound: TireCompound = DEFAULT_VEHICLE_SETUP.tireCompound;
  let currentGraphicStyle: GraphicStyle = 'motorsport_pro';
  let lastAppliedSetup: VehicleSetup = DEFAULT_VEHICLE_SETUP;
  let lastGeometryKey = '';

  const _dir = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  function addDynamicBeamBetween(
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    width: number,
    depth: number,
    mat: THREE.Material
  ) {
    const len = Math.max(0.04, p1.distanceTo(p2));
    const geo = trackBodyGeo(new THREE.BoxGeometry(width, len, depth));
    const mesh = new THREE.Mesh(geo, mat);
    _mid.addVectors(p1, p2).multiplyScalar(0.5);
    _dir.subVectors(p2, p1).normalize();
    mesh.position.copy(_mid);
    mesh.quaternion.setFromUnitVectors(_up, _dir);
    mesh.castShadow = !isSoftwareGl;
    dynamicBodyGroup.add(mesh);
  }

  function rebuildParametricBodyAndWheels(setup: VehicleSetup): void {
    // Clear and dispose old parametric geometries
    while (dynamicBodyGroup.children.length > 0) {
      dynamicBodyGroup.remove(dynamicBodyGroup.children[0]);
    }
    f1HaloCenterMeshes = [];
    while (dynamicGeos.length > 0) {
      dynamicGeos.pop()?.dispose();
    }

    const est = computeVehicleEngineeringEstimate(setup);
    const layout = getAxleWheelLayoutForSetup(setup);
    const activeIds = new Set(layout.slots.map((s) => s.id));
    const dim = setup.dimensions;
    const shape = setup.bodyShape;
    const brakeSpec = BRAKE_TYPE_SPECS[setup.brakes.brakeType];
    const isProStyle = currentGraphicStyle !== 'minimal_classic';
    const isSportCar = setup.bodyType === 'sportiva' || setup.bodyType === 'utilitaria';
    const isCommercial = setup.bodyType === 'furgone' || setup.bodyType === 'camion';
    const baseBodyHeightScale =
      setup.bodyType === 'sportiva'
        ? 0.90
        : setup.bodyType === 'utilitaria'
          ? 1.0
          : setup.bodyType === 'suv'
            ? 1.24
            : setup.bodyType === 'furgone'
              ? 1.56
              : 1.78;
    const heightRel = Math.max(0.72, Math.min(1.85, dim.bodyHeightScale / baseBodyHeightScale));

    caliperMat.color.setHex(brakeSpec.caliperColorHex);
    if (setup.brakes.brakeType === 'carbon_ceramic') {
      brakeDiscMat.color.setHex(0x3f434a);
      brakeDiscMat.metalness = 0.35;
      brakeDiscMat.roughness = 0.52;
    } else {
      brakeDiscMat.color.setHex(0xcbd5e1);
      brakeDiscMat.metalness = 0.86;
      brakeDiscMat.roughness = 0.22;
    }

    const wheelR = est.wheelRadiusM;
    const rimR = est.rimRadiusM;
    const wheelW = est.tireWidthM;
    currentWheelRadius = wheelR;
    currentWidthOffset = Math.max(0, (wheelW - 0.22) * 0.42);

    const discR = Math.min(rimR * 0.88, Math.max(0.11, setup.brakes.discDiameterMm / 2000));

    // Rebuild active wheels (4, 6, or 8 wheels depending on axleCount)
    for (const id of ALL_WHEEL_IDS) {
      const asm = wheelAssemblies[id];
      while (asm.spinGroup.children.length > 0) {
        const child = asm.spinGroup.children[0] as THREE.Mesh;
        asm.spinGroup.remove(child);
        if (child.geometry) child.geometry.dispose();
      }

      const isActive = activeIds.has(id);
      asm.steerGroup.visible = isActive;
      if (!isActive) continue;

      const isLeft = id === 'FL' || id === 'F2L' || id === 'RL' || id === 'R2L';
      const innerSign = isLeft ? 1 : -1;

      // Hollow tire: open-ended tread cylinder + outer & inner annular sidewall rings
      const tireTreadGeo = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24, 1, true);
      tireTreadGeo.rotateZ(Math.PI / 2);
      const tireMesh = new THREE.Mesh(tireTreadGeo, tireMat);
      tireMesh.castShadow = !isSoftwareGl;
      asm.spinGroup.add(tireMesh);

      const sidewallOuterGeo = new THREE.RingGeometry(rimR * 0.94, wheelR, 24);
      sidewallOuterGeo.rotateY(isLeft ? -Math.PI / 2 : Math.PI / 2);
      const sidewallOuter = new THREE.Mesh(sidewallOuterGeo, tireMat);
      sidewallOuter.position.x = -innerSign * (wheelW * 0.495);
      asm.spinGroup.add(sidewallOuter);

      const sidewallInnerGeo = new THREE.RingGeometry(rimR * 0.94, wheelR, 24);
      sidewallInnerGeo.rotateY(isLeft ? Math.PI / 2 : -Math.PI / 2);
      const sidewallInner = new THREE.Mesh(sidewallInnerGeo, tireMat);
      sidewallInner.position.x = innerSign * (wheelW * 0.495);
      asm.spinGroup.add(sidewallInner);

      const rimBarrelGeo = new THREE.CylinderGeometry(rimR, rimR, wheelW * 0.96, 20, 1, true);
      rimBarrelGeo.rotateZ(Math.PI / 2);
      asm.spinGroup.add(new THREE.Mesh(rimBarrelGeo, darkCarbonMat));

      // Dark inner brake-well backing plate (sits behind disc so spokes & disc have crisp depth)
      const backPlateGeo = new THREE.CircleGeometry(rimR * 0.92, 20);
      backPlateGeo.rotateY(isLeft ? -Math.PI / 2 : Math.PI / 2);
      const backPlate = new THREE.Mesh(backPlateGeo, darkCarbonMat);
      backPlate.position.x = innerSign * (wheelW * 0.24);
      asm.spinGroup.add(backPlate);

      // Outer alloy rim lip ring + 5 open spokes so brake disc & colored caliper stand out clearly
      const rimLipGeo = new THREE.TorusGeometry(rimR * 0.95, Math.max(0.014, rimR * 0.06), 8, 24);
      rimLipGeo.rotateY(Math.PI / 2);
      const lipMesh = new THREE.Mesh(rimLipGeo, alloyMat);
      lipMesh.position.x = -innerSign * (wheelW * 0.47);
      asm.spinGroup.add(lipMesh);

      const hubCapGeo = new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.22, 0.032, 12);
      hubCapGeo.rotateZ(Math.PI / 2);
      const hubCap = new THREE.Mesh(hubCapGeo, alloyMat);
      hubCap.position.x = -innerSign * (wheelW * 0.45);
      asm.spinGroup.add(hubCap);

      const spokeLen = rimR * 0.86;
      const spokeThick = Math.max(0.022, rimR * 0.13);
      const spokeGeo = new THREE.BoxGeometry(0.024, spokeLen, spokeThick);
      spokeGeo.translate(0, spokeLen * 0.5, 0);
      for (let s = 0; s < 5; s++) {
        const sp = new THREE.Mesh(spokeGeo, alloyMat);
        sp.position.x = -innerSign * (wheelW * 0.44);
        sp.rotation.x = (s * Math.PI * 2) / 5;
        asm.spinGroup.add(sp);
      }

      const discGeo = new THREE.CylinderGeometry(discR, discR, 0.028, 22);
      discGeo.rotateZ(Math.PI / 2);
      const discMesh = new THREE.Mesh(discGeo, brakeDiscMat);
      discMesh.position.x = -innerSign * (wheelW * 0.10);
      asm.spinGroup.add(discMesh);

      asm.caliperMesh.position.set(-innerSign * (wheelW * 0.115), discR * 0.62, -discR * 0.58);
      asm.caliperMesh.rotation.x = -0.75;
      asm.caliperMesh.scale.setScalar(
        Math.min(1.18, Math.max(0.75, discR / 0.175) * (setup.powerHp >= 280 ? 1.10 : 1.0))
      );
      const proArchetype = isProStyle ? resolveCarArchetype(setup) : null;
      const isOpenWheelSetup =
        (setup.bodyShape.bodyVariant ?? 'standard') === 'formula' ||
        proArchetype === 'formula_cigar' ||
        proArchetype === 'formula_wing';
      asm.strutMesh.visible = !isOpenWheelSetup;
      asm.strutMesh.position.set(innerSign * (wheelW * 0.52 + 0.03), wheelR * 0.62, 0);
      asm.strutMesh.rotation.z = isLeft ? -0.22 : 0.22;
    }

    // --- Parametric Body Geometry (100% aligned to chassisCenterOffsetZ & wheel hubs) ---
    const wb = dim.wheelbaseM;
    const chassisCenterOffsetZ = 0.5 * (layout.frontZ + layout.rearZ);
    const toChassisZ = (mountZ: number) => mountZ - chassisCenterOffsetZ;
    const slotPositions = layout.slots.map((s) => ({
      slot: s,
      z: toChassisZ(s.mountZ),
    }));
    const frontAxleSlots = slotPositions.filter((p) => p.slot.isFront);
    const rearAxleSlots = slotPositions.filter((p) => !p.slot.isFront);

    const frontAxleZ = toChassisZ(layout.frontZ);
    const rearAxleZ = toChassisZ(layout.rearZ);
    const maxFrontAxleZ = Math.max(...frontAxleSlots.map((p) => p.z));
    const minRearAxleZ = Math.min(...rearAxleSlots.map((p) => p.z));
    const trackW = dim.trackWidthM;

    const staticSusp = computeStaticSuspensionGeometry(setup);
    const wheelHubLocalY = staticSusp.wheelHubLocalY;
    const groundLocalY = wheelHubLocalY - wheelR;

    const variant = shape.bodyVariant ?? 'standard';
    const isFormula = variant === 'formula';
    const isPrototype = variant === 'prototype';
    const isMonovolume = variant === 'monovolume';
    const isCamperVan = variant === 'camper_van';

    // New Sculpted 3D Car Builder (all 12 archetypes on Plastica Opaca & Hot Wheels; Minimal keeps legacy builder untouched)
    const resolvedArchetype = isProStyle ? resolveCarArchetype(setup) : null;
    if (resolvedArchetype) {
      const metrics = buildSculptedCar({
        setup,
        archetype: resolvedArchetype,
        graphicStyle: currentGraphicStyle,
        isSoftwareGl,
        targetGroup: dynamicBodyGroup,
        trackGeo: trackBodyGeo,
        mats: {
          paintMat,
          roofContrastMat,
          liveryAccentMat,
          darkCarbonMat,
          claddingMat,
          alloyMat,
          glassMat,
          sideGlassMat,
          headlightMat,
          brakeLightMaterial,
          amberMarkerMat,
          exhaustMat: chromeMat,
        },
        wheelR,
        wheelW,
        widthOffset: currentWidthOffset,
        trackW,
        wb,
        frontAxleZ,
        rearAxleZ,
        axleSlots: slotPositions.map((p) => ({
          id: p.slot.id,
          isFront: p.slot.isFront,
          isLeft: p.slot.isLeft,
          z: p.z,
        })),
        wheelHubLocalY,
        groundLocalY,
        heightRel,
      });

      if (metrics) {
        // Sync windshield wipers (hidden on open-wheel formula cars)
        const showWipers = metrics.hasWindshieldWipers !== false;
        wiperFrameGroup.visible = showWipers;
        if (showWipers) {
          const wsLen = Math.hypot(
            metrics.roofFrontZ - metrics.cowlZ,
            metrics.cabinTopY - metrics.baseWindshieldY
          );
          const wsMidY = (metrics.baseWindshieldY + metrics.cabinTopY) * 0.5 - 0.01;
          const wsMidZ = (metrics.cowlZ + metrics.roofFrontZ) * 0.5 + 0.01;
          const wsSlopeAngle = Math.atan2(
            metrics.roofFrontZ - metrics.cowlZ,
            Math.max(0.08, metrics.cabinTopY - metrics.baseWindshieldY)
          );
          wiperFrameGroup.position.set(0, wsMidY, wsMidZ);
          wiperFrameGroup.rotation.x = wsSlopeAngle;
          wiperFrameGroup.scale.set(metrics.windshieldWidth / 1.34, wsLen / 0.84, 1);
        }

        // Sync headlight spots, ground beams & additive glow sprites
        hlGlowL.position.copy(metrics.hlLeftPos);
        hlGlowR.position.copy(metrics.hlRightPos);
        tlGlowL.position.copy(metrics.tlLeftPos);
        tlGlowR.position.copy(metrics.tlRightPos);

        const hlZ = metrics.hlLeftPos.z + 0.08;
        const hlY = metrics.hlLeftPos.y;
        const hlOffsetX = Math.abs(metrics.hlLeftPos.x);
        headlightSpot.position.set(0, hlY + 0.20, hlZ);
        headlightTarget.position.set(0, groundLocalY + 0.05, hlZ - 48);
        headlightWideSpot.position.set(0, hlY + 0.16, hlZ + 0.05);
        headlightWideTarget.position.set(0, groundLocalY - 0.15, hlZ - 18);
        beamL.position.set(-hlOffsetX * 1.15, groundLocalY + 0.06, hlZ - 26.5);
        beamR.position.set(hlOffsetX * 1.15, groundLocalY + 0.06, hlZ - 26.5);
        beamWide.position.set(0, groundLocalY + 0.055, hlZ - 14);

        // Hide sculpted interior seats, open-cockpit driver helmets & modern Halo inside cockpit view
        dynamicBodyGroup.traverse((obj) => {
          if (obj.userData && obj.userData.hideInCockpit) {
            obj.visible = !isCockpitMode;
            f1HaloCenterMeshes.push(obj);
          }
        });

        // Sync driver eye & dash to exact sculpted cabin metrics (always clears hood, seats & roof header)
        const driverX = metrics.isCenterSeat ? 0 : -Math.min(0.36, metrics.cabinW * 0.20);
        const minAnchorBehindCowl = metrics.hasHood ? 0.50 : 0.64;
        const defaultCockpitZ = Math.min(
          metrics.cowlZ + Math.max(minAnchorBehindCowl, shape.cabinLengthM * 0.48),
          Math.max(metrics.cowlZ + minAnchorBehindCowl, metrics.roofFrontZ + 0.16)
        );
        const cockpitAnchorZ = metrics.cockpitAnchorZOverride ?? defaultCockpitZ;
        const eyeMaxClearY = metrics.cabinTopY - 0.15;
        const eyeIdealY = metrics.baseWindshieldY + metrics.windshieldHeight * 0.56;
        const eyeY =
          metrics.cockpitEyeYOverride ??
          Math.max(metrics.baseWindshieldY + 0.20, Math.min(eyeMaxClearY, eyeIdealY));

        dashBase.scale.set(Math.max(0.70, Math.min(1.35, metrics.cabinW / 1.5)), 1, 1);
        dashBase.position.x = -driverX;
        cockpitCameraAnchor.position.set(driverX, eyeY, cockpitAnchorZ);

        // Scale Ground Contact Shadow footprint to vehicle size
        contactShadowMesh.scale.set(
          Math.max(0.85, metrics.sillW / 1.78),
          Math.max(0.85, metrics.totalBodyLen / 4.25),
          1
        );
        return;
      }
    }
    wiperFrameGroup.visible = true;

    if (isFormula) {
      // --- Dedicated Open-Wheel Formula 1 Silhouette ---
      const floorY = groundLocalY + Math.max(0.018, Math.min(0.18, dim.groundClearanceM));
      const f1FrontOverhang = Math.max(wheelR + 0.52, Math.min(1.22, shape.hoodLengthM * 0.76));
      const f1NoseZ = frontAxleZ - f1FrontOverhang;
      const f1CockpitZ = frontAxleZ + wb * 0.44;
      const f1RearOverhang = Math.max(wheelR + 0.24, Math.min(0.88, shape.rearLengthM * 0.72));
      const f1RearEndZ = rearAxleZ + f1RearOverhang;
      const f1TotalLen = f1RearEndZ - f1NoseZ;
      const tubW = Math.max(0.42, Math.min(trackW * 0.36, trackW - wheelW - 0.32));
      const podMaxW = Math.max(0.74, Math.min(trackW - wheelW - 0.14, trackW * 0.72));
      const tubTopY = Math.max(floorY + 0.38, wheelHubLocalY + wheelR * 0.56);

      // 1. Ground-effect carbon floor & Venturi plank
      const floorLen = Math.max(1.4, f1RearEndZ - (frontAxleZ + wheelR * 1.15));
      const floorMidZ = (frontAxleZ + wheelR * 1.15 + f1RearEndZ) * 0.5;
      const floorMesh = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(podMaxW * 1.04, 0.032, floorLen)),
        darkCarbonMat
      );
      floorMesh.position.set(0, floorY + 0.016, floorMidZ);
      floorMesh.castShadow = !isSoftwareGl;
      floorMesh.receiveShadow = true;
      dynamicBodyGroup.add(floorMesh);

      // 2. Sculpted carbon-painted monocoque & tapered nose cone
      const noseProfile = new THREE.Shape();
      noseProfile.moveTo(f1NoseZ, floorY + 0.075);
      noseProfile.lineTo(frontAxleZ - 0.15, floorY + 0.28);
      noseProfile.lineTo(f1CockpitZ - 0.32, tubTopY);
      noseProfile.lineTo(f1CockpitZ + 0.55, tubTopY);
      noseProfile.lineTo(rearAxleZ + 0.12, floorY + 0.26);
      noseProfile.lineTo(rearAxleZ + 0.12, floorY + 0.04);
      noseProfile.lineTo(frontAxleZ, floorY + 0.04);
      noseProfile.closePath();

      const tubGeo = trackBodyGeo(
        new THREE.ExtrudeGeometry(noseProfile, {
          depth: tubW,
          bevelEnabled: true,
          bevelThickness: 0.028,
          bevelSize: 0.025,
          bevelSegments: 2,
        })
      );
      tubGeo.rotateY(-Math.PI / 2);
      tubGeo.translate(tubW * 0.5, 0, 0);
      const tubMesh = new THREE.Mesh(tubGeo, paintMat);
      tubMesh.castShadow = !isSoftwareGl;
      tubMesh.receiveShadow = true;
      dynamicBodyGroup.add(tubMesh);

      // Tapered Nose Cone Tip
      const noseTipLen = Math.max(0.45, frontAxleZ - f1NoseZ);
      const noseTip = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(tubW * 0.56, 0.11, noseTipLen)),
        paintMat
      );
      noseTip.position.set(0, floorY + 0.12, f1NoseZ + noseTipLen * 0.5);
      noseTip.rotation.x = 0.09;
      noseTip.castShadow = !isSoftwareGl;
      dynamicBodyGroup.add(noseTip);

      // 3. Sculpted Sidepods & Engine Cover + Shark Fin
      const podStartZ = maxFrontAxleZ + wheelR * 1.24;
      const podEndZ = minRearAxleZ - wheelR * 1.16;
      const podLen = Math.max(0.65, podEndZ - podStartZ);
      const podMidZ = (podStartZ + podEndZ) * 0.5;
      const podSideW = Math.max(0.16, (podMaxW - tubW) * 0.5);
      for (const sSign of [-1, 1] as const) {
        const pod = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(podSideW, Math.max(0.24, tubTopY - floorY - 0.10), podLen)),
          paintMat
        );
        pod.position.set(sSign * (tubW * 0.5 + podSideW * 0.45), floorY + 0.18, podMidZ);
        pod.castShadow = !isSoftwareGl;
        pod.receiveShadow = true;
        dynamicBodyGroup.add(pod);

        const intake = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(podSideW * 0.86, 0.18, 0.08)),
          darkCarbonMat
        );
        intake.position.set(sSign * (tubW * 0.5 + podSideW * 0.45), floorY + 0.21, podStartZ - 0.01);
        dynamicBodyGroup.add(intake);
      }

      const hasHalo =
        setup.garagePresetId === 'formula_uno_gp' ||
        setup.garagePresetId === 'formula_e_gen2' ||
        setup.garagePresetId === 'formula_e_gen3_evo' ||
        (!setup.garagePresetId && setup.aeroLevel === 'formula');
      const hasWings = setup.aeroLevel !== 'none';
      const hasSharkFin =
        setup.garagePresetId === 'formula_uno_gp' ||
        setup.garagePresetId === 'f1_2010_hybrid' ||
        setup.garagePresetId === 'formula_e_gen2' ||
        setup.garagePresetId === 'formula_e_gen3_evo';

      // Airbox intake & Engine Cover Shark Fin (modern prototypes/F1)
      const airboxY = tubTopY + (hasWings ? 0.24 : 0.10);
      const airbox = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.24, hasWings ? 0.22 : 0.14, 0.84)),
        paintMat
      );
      airbox.position.set(0, airboxY, f1CockpitZ + 0.62);
      airbox.castShadow = !isSoftwareGl;
      dynamicBodyGroup.add(airbox);

      if (hasSharkFin) {
        const sharkFin = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(0.032, 0.30, Math.max(0.6, rearAxleZ - f1CockpitZ - 0.35))),
          paintMat
        );
        sharkFin.position.set(0, tubTopY + 0.18, (f1CockpitZ + rearAxleZ) * 0.5 + 0.35);
        dynamicBodyGroup.add(sharkFin);
      }

      // 4. Cockpit Protection: Modern Halo (2018+) OR Classic Behind-Head Roll Hoop (vintage F1 '50-'10 & FE Gen1)
      if (hasHalo) {
        const haloRing = new THREE.Mesh(
          trackBodyGeo(new THREE.TorusGeometry(0.24, 0.022, 8, 20, Math.PI * 1.1)),
          darkCarbonMat
        );
        haloRing.rotation.x = Math.PI / 2;
        haloRing.rotation.z = -Math.PI * 0.05;
        haloRing.position.set(0, tubTopY + 0.19, f1CockpitZ + 0.04);
        dynamicBodyGroup.add(haloRing);

        const haloPostVec = new THREE.Vector3(0, tubTopY + 0.19, f1CockpitZ - 0.19);
        const haloBaseVec = new THREE.Vector3(0, tubTopY + 0.02, f1CockpitZ - 0.25);
        const haloPostDir = haloPostVec.clone().sub(haloBaseVec);
        const haloPost = new THREE.Mesh(
          trackBodyGeo(new THREE.CylinderGeometry(0.018, 0.022, haloPostDir.length(), 8)),
          darkCarbonMat
        );
        haloPost.position.copy(haloBaseVec).addScaledVector(haloPostDir, 0.5);
        haloPost.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          haloPostDir.clone().normalize()
        );
        haloPost.visible = !isCockpitMode;
        dynamicBodyGroup.add(haloPost);
        f1HaloCenterMeshes.push(haloPost);
      } else {
        const rollHoop = new THREE.Mesh(
          trackBodyGeo(new THREE.TorusGeometry(0.18, 0.022, 8, 16, Math.PI)),
          alloyMat
        );
        rollHoop.position.set(0, tubTopY + 0.06, f1CockpitZ + 0.28);
        dynamicBodyGroup.add(rollHoop);

        const aeroScreen = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(0.32, 0.08, 0.025)),
          glassMat
        );
        aeroScreen.position.set(0, tubTopY + 0.05, f1CockpitZ - 0.26);
        aeroScreen.rotation.x = 0.55;
        dynamicBodyGroup.add(aeroScreen);
      }

      // 5. Exposed Carbon/Steel Double-Wishbone Suspension Arms to every wheel
      for (const { slot, z: slotZ } of slotPositions) {
        const sideSign = slot.isLeft ? -1 : 1;
        const innerX = sideSign * (tubW * 0.44);
        const outerX = sideSign * (trackW * 0.5 - 0.05);
        addDynamicBeamBetween(
          new THREE.Vector3(innerX, wheelHubLocalY - 0.04, slotZ - 0.16),
          new THREE.Vector3(outerX, wheelHubLocalY - 0.02, slotZ),
          0.022,
          0.038,
          hasWings ? darkCarbonMat : alloyMat
        );
        addDynamicBeamBetween(
          new THREE.Vector3(innerX, wheelHubLocalY + 0.09, slotZ + 0.14),
          new THREE.Vector3(outerX, wheelHubLocalY + 0.05, slotZ),
          0.022,
          0.038,
          hasWings ? darkCarbonMat : alloyMat
        );
      }

      // 6. Multi-Plane Front Wing & Dual-Plane Rear F1 Wing (omitted on wingless '50/'60 cigar racers)
      if (hasWings) {
        const fWingW = Math.min(2.04, trackW + wheelW * 0.65);
        const fWingMain = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(fWingW, 0.032, 0.34)),
          darkCarbonMat
        );
        fWingMain.position.set(0, floorY + 0.065, f1NoseZ + 0.12);
        fWingMain.castShadow = !isSoftwareGl;
        dynamicBodyGroup.add(fWingMain);

        const fWingFlap = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(fWingW * 0.96, 0.028, 0.16)),
          paintMat
        );
        fWingFlap.position.set(0, floorY + 0.11, f1NoseZ + 0.22);
        fWingFlap.rotation.x = 0.24;
        dynamicBodyGroup.add(fWingFlap);

        const fEndplateGeo = trackBodyGeo(new THREE.BoxGeometry(0.026, 0.18, 0.40));
        for (const sSign of [-1, 1] as const) {
          const ep = new THREE.Mesh(fEndplateGeo, paintMat);
          ep.position.set(sSign * (fWingW * 0.5), floorY + 0.13, f1NoseZ + 0.14);
          dynamicBodyGroup.add(ep);
        }

        const rWingW = Math.min(1.42, Math.max(0.95, trackW * 0.56));
        const rWingZ = f1RearEndZ - 0.12;
        const rWingBaseY = tubTopY + 0.36;
        const rPylon = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(0.04, 0.38, 0.20)),
          darkCarbonMat
        );
        rPylon.position.set(0, tubTopY + 0.17, rWingZ - 0.05);
        dynamicBodyGroup.add(rPylon);

        const rWingMain = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(rWingW, 0.036, 0.28)),
          darkCarbonMat
        );
        rWingMain.position.set(0, rWingBaseY, rWingZ);
        rWingMain.rotation.x = -0.18;
        rWingMain.castShadow = !isSoftwareGl;
        dynamicBodyGroup.add(rWingMain);

        const rWingDrs = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(rWingW * 0.96, 0.032, 0.16)),
          paintMat
        );
        rWingDrs.position.set(0, rWingBaseY + 0.09, rWingZ + 0.08);
        rWingDrs.rotation.x = -0.32;
        dynamicBodyGroup.add(rWingDrs);

        const rEndplateGeo = trackBodyGeo(new THREE.BoxGeometry(0.028, 0.32, 0.38));
        for (const sSign of [-1, 1] as const) {
          const rep = new THREE.Mesh(rEndplateGeo, paintMat);
          rep.position.set(sSign * (rWingW * 0.5), rWingBaseY - 0.03, rWingZ + 0.02);
          dynamicBodyGroup.add(rep);
        }
      } else {
        // Classic '50/'60 chrome radiator oval + twin side chrome exhaust headers
        const radMesh = new THREE.Mesh(
          trackBodyGeo(new THREE.CylinderGeometry(tubW * 0.26, tubW * 0.26, 0.05, 16)),
          alloyMat
        );
        radMesh.rotation.x = Math.PI / 2;
        radMesh.position.set(0, floorY + 0.12, f1NoseZ + 0.02);
        dynamicBodyGroup.add(radMesh);
      }

      // Rear FIA rain & brake light + exhaust tailpipe
      const rainLed = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.11, 0.09, 0.06)),
        brakeLightMaterial
      );
      rainLed.position.set(0, floorY + 0.14, f1RearEndZ + 0.02);
      dynamicBodyGroup.add(rainLed);

      hlGlowL.visible = false;
      hlGlowR.visible = false;
      tlGlowL.position.set(0, floorY + 0.14, f1RearEndZ + 0.08);
      tlGlowR.position.set(0, floorY + 0.14, f1RearEndZ + 0.08);

      headlightSpot.position.set(0, floorY + 0.36, f1NoseZ);
      headlightTarget.position.set(0, groundLocalY + 0.05, f1NoseZ - 48);
      headlightWideSpot.position.set(0, floorY + 0.32, f1NoseZ + 0.05);
      headlightWideTarget.position.set(0, groundLocalY - 0.15, f1NoseZ - 18);
      beamL.position.set(-0.55, groundLocalY + 0.06, f1NoseZ - 26.5);
      beamR.position.set(0.55, groundLocalY + 0.06, f1NoseZ - 26.5);
      beamWide.position.set(0, groundLocalY + 0.055, f1NoseZ - 14);

      wiperFrameGroup.position.set(0, -10, 0); // Hide windshield wipers on open-cockpit F1

      dashBase.scale.set(0.68, 0.85, 0.85);
      dashBase.position.x = 0;
      cockpitCameraAnchor.position.set(0, tubTopY + 0.25, f1CockpitZ + 0.08);
      contactShadowMesh.scale.set(Math.max(0.85, trackW / 1.78), Math.max(0.85, f1TotalLen / 4.25), 1);
      return;
    }

    const archInnerR = Math.max(0.21, wheelR + 0.05);
    const archOuterR = archInnerR + (isCommercial || setup.bodyType === 'suv' ? 0.092 : 0.072);

    const hasHood = shape.hoodLengthM >= 0.04 && shape.hoodHeightM >= 0.04;
    const minFrontOverhang = wheelR + 0.20;
    const desiredFrontOverhang = hasHood
      ? Math.max(minFrontOverhang, Math.min(1.12, minFrontOverhang * 0.65 + shape.hoodLengthM * 0.58))
      : Math.max(minFrontOverhang, 0.56);
    const frontMostZ = frontAxleZ - desiredFrontOverhang;

    const hoodLen = hasHood
      ? Math.max(0.18, Math.min(shape.hoodLengthM, desiredFrontOverhang + wb * 0.42))
      : 0;
    const cowlZ = Math.min(frontMostZ + hoodLen, frontAxleZ + wb * 0.42);
    const cabinRearZ = cowlZ + shape.cabinLengthM;
    const minRearBumperZ = rearAxleZ + wheelR + (isCommercial ? 0.34 : 0.26);
    const rearEndZ = Math.max(minRearBumperZ, cabinRearZ + shape.rearLengthM);
    const totalBodyLen = rearEndZ - frontMostZ;
    const bodyMidZ = (frontMostZ + rearEndZ) * 0.5;

    // Widths derived from trackWidthM + parametric ratios (unlocked for narrow Microcars)
    const sillW = Math.max(
      0.92,
      trackW * Math.max(shape.hoodWidthRatio, shape.cabinWidthRatio, shape.rearWidthRatio)
    );
    const innerFrameW = Math.max(0.52, Math.min(sillW * 0.70, trackW - wheelW - 0.12));
    const hoodW = Math.max(0.84, trackW * shape.hoodWidthRatio);
    const cabinW = Math.max(0.90, trackW * shape.cabinWidthRatio);
    const rearW = Math.max(0.88, trackW * shape.rearWidthRatio);

    // Heights anchored cleanly to groundLocalY + groundClearanceM & tire clearance
    const sillBottomY =
      groundLocalY + Math.max(0.05, Math.min(0.54, dim.groundClearanceM + 0.03));
    const sillHeight = (isPrototype ? 0.38 : 0.52) * (0.72 + 0.28 * heightRel);
    const wheelClearTopY = wheelHubLocalY + archInnerR + 0.035;
    const beltY = Math.max(sillBottomY + sillHeight, wheelClearTopY + 0.035);
    const hoodHeight = hasHood ? shape.hoodHeightM * (0.72 + 0.28 * heightRel) : 0.0;
    const hoodTopRearY = beltY + hoodHeight * 0.58;
    const hoodTopFrontY = beltY + hoodHeight * 0.26;
    const baseWindshieldY = hasHood ? hoodTopRearY : beltY + 0.04;
    const rawCabinTopY = beltY + Math.max(0.38, shape.cabinHeightM * heightRel);
    const cabinTopY = Math.max(rawCabinTopY, baseWindshieldY + (isPrototype ? 0.34 : 0.42));
    const rearTopY = Math.max(beltY + 0.14, beltY + shape.rearHeightM * heightRel);

    // 1. Central structural floor tub (narrowed inside tire inner faces so wheels never clip!)
    const centerTubMesh = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(innerFrameW, 0.24, totalBodyLen * 0.94)),
      darkCarbonMat
    );
    centerTubMesh.position.set(0, sillBottomY + 0.12, bodyMidZ);
    centerTubMesh.castShadow = !isSoftwareGl;
    centerTubMesh.receiveShadow = true;
    dynamicBodyGroup.add(centerTubMesh);

    // Split outer lower body around front & rear wheel wells for real open arches
    const frontApronStartZ = frontMostZ + 0.06;
    const frontApronEndZ = frontAxleZ - archInnerR * 0.94;
    const frontApronLen = frontApronEndZ - frontApronStartZ;
    if (frontApronLen > 0.08) {
      const frontApronMesh = new THREE.Mesh(
        makeBodyBox(sillW, Math.max(0.16, beltY - sillBottomY - 0.02), frontApronLen, 0.065),
        paintMat
      );
      frontApronMesh.position.set(
        0,
        (sillBottomY + beltY) * 0.5,
        (frontApronStartZ + frontApronEndZ) * 0.5
      );
      frontApronMesh.castShadow = !isSoftwareGl;
      frontApronMesh.receiveShadow = true;
      dynamicBodyGroup.add(frontApronMesh);
    }

    const centerSillStartZ = maxFrontAxleZ + archInnerR * 0.94;
    const centerSillEndZ = minRearAxleZ - archInnerR * 0.94;
    const centerSillLen = centerSillEndZ - centerSillStartZ;
    if (centerSillLen > 0.14) {
      const centerSillMesh = new THREE.Mesh(
        makeBodyBox(sillW, Math.max(0.18, beltY - sillBottomY - 0.02), centerSillLen, 0.06),
        paintMat
      );
      centerSillMesh.position.set(
        0,
        (sillBottomY + beltY) * 0.5,
        (centerSillStartZ + centerSillEndZ) * 0.5
      );
      centerSillMesh.castShadow = !isSoftwareGl;
      centerSillMesh.receiveShadow = true;
      dynamicBodyGroup.add(centerSillMesh);
    }

    const rearApronStartZ = rearAxleZ + archInnerR * 0.94;
    const rearApronEndZ = rearEndZ - 0.06;
    const rearApronLen = rearApronEndZ - rearApronStartZ;
    if (rearApronLen > 0.08) {
      const rearApronMesh = new THREE.Mesh(
        makeBodyBox(sillW, Math.max(0.16, beltY - sillBottomY - 0.02), rearApronLen, 0.065),
        paintMat
      );
      rearApronMesh.position.set(
        0,
        (sillBottomY + beltY) * 0.5,
        (rearApronStartZ + rearApronEndZ) * 0.5
      );
      rearApronMesh.castShadow = !isSoftwareGl;
      rearApronMesh.receiveShadow = true;
      dynamicBodyGroup.add(rearApronMesh);
    }

    // Upper fender shoulder strip cleanly above wheel-arch clearance
    const shoulderBottomY = Math.min(beltY - 0.08, wheelClearTopY);
    const shoulderH = Math.max(0.08, beltY - shoulderBottomY);
    const shoulderMesh = new THREE.Mesh(
      makeBodyBox(sillW, shoulderH, totalBodyLen * 0.96, 0.055),
      paintMat
    );
    shoulderMesh.position.set(0, shoulderBottomY + shoulderH * 0.5, bodyMidZ);
    shoulderMesh.castShadow = !isSoftwareGl;
    shoulderMesh.receiveShadow = true;
    dynamicBodyGroup.add(shoulderMesh);

    // Front Bumper & Grille Module (strictly aligned with frontMostZ, well clear of front tire)
    const frontFaceW = hasHood ? hoodW : cabinW;
    const bumperH = Math.max(0.18, Math.min(0.28, (beltY - sillBottomY) * 0.55));
    const frontBumperMesh = new THREE.Mesh(
      makeBodyBox(frontFaceW * 1.01, bumperH, 0.24, 0.055),
      paintMat
    );
    frontBumperMesh.position.set(0, sillBottomY + bumperH * 0.5 + 0.06, frontMostZ + 0.11);
    frontBumperMesh.castShadow = !isSoftwareGl;
    dynamicBodyGroup.add(frontBumperMesh);

    const grilleMesh = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(frontFaceW * 0.56, bumperH * 0.68, 0.06)),
      darkCarbonMat
    );
    grilleMesh.position.set(0, sillBottomY + bumperH * 0.5 + 0.07, frontMostZ - 0.01);
    dynamicBodyGroup.add(grilleMesh);

    // 2. Sculpted Sloped Hood (clean paint without white center stripe; vanishes for flat-nose vans/trucks)
    if (hasHood) {
      const hoodShape = new THREE.Shape();
      hoodShape.moveTo(frontMostZ + 0.02, beltY - 0.04);
      hoodShape.lineTo(frontMostZ + 0.08, hoodTopFrontY);
      hoodShape.lineTo(cowlZ, hoodTopRearY);
      hoodShape.lineTo(cowlZ, beltY - 0.04);
      hoodShape.closePath();

      const isRounded = currentGraphicStyle !== 'minimal_classic';
      const hoodGeo = trackBodyGeo(
        new THREE.ExtrudeGeometry(hoodShape, {
          depth: hoodW * 0.92,
          bevelEnabled: true,
          bevelThickness: isRounded ? 0.042 : 0.025,
          bevelSize: isRounded ? 0.042 : 0.025,
          bevelSegments: isRounded ? 3 : 2,
        })
      );
      hoodGeo.rotateY(-Math.PI / 2);
      hoodGeo.translate(hoodW * 0.46, 0, 0);
      const hoodMesh = new THREE.Mesh(hoodGeo, paintMat);
      hoodMesh.castShadow = !isSoftwareGl;
      hoodMesh.receiveShadow = true;
      dynamicBodyGroup.add(hoodMesh);
    }

    // 3. Cabin Greenhouse, Sloped/Flat Windshield & Pillars
    const windshieldHeight = cabinTopY - baseWindshieldY;
    const rakeSetback = Math.min(
      shape.cabinLengthM * 0.52,
      windshieldHeight * (0.04 + shape.windshieldRake * 0.82)
    );
    const roofFrontZ = cowlZ + rakeSetback;
    const roofRearZ = Math.max(roofFrontZ + 0.35, cabinRearZ - shape.windshieldRake * 0.28);
    const roofTaper = 0.88 - shape.windshieldRake * 0.12;
    const roofHalfW = Math.max(0.42, (cabinW * roofTaper) * 0.5);
    const roofLen = Math.max(0.32, roofRearZ - roofFrontZ);
    const roofMidZ = (roofFrontZ + roofRearZ) * 0.5;

    const roofMesh = new THREE.Mesh(
      makeBodyBox(roofHalfW * 2 + 0.08, 0.075, roofLen, 0.032),
      isProStyle ? roofContrastMat : paintMat
    );
    roofMesh.position.set(0, cabinTopY, roofMidZ);
    roofMesh.castShadow = !isSoftwareGl;
    dynamicBodyGroup.add(roofMesh);

    const headerMesh = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(roofHalfW * 2 + 0.06, 0.045, 0.06)),
      darkCarbonMat
    );
    headerMesh.position.set(0, cabinTopY - 0.008, roofFrontZ);
    dynamicBodyGroup.add(headerMesh);

    // Lower door/cabin body waist side panels (hollow interior so dashboard cluster is never occluded)
    const waistBottomY = beltY - 0.02;
    const waistTopY = Math.max(beltY + (hasHood ? 0.10 : Math.max(0.14, windshieldHeight * 0.22)), baseWindshieldY);
    const waistH = Math.max(0.10, waistTopY - waistBottomY);
    const doorWallGeo = makeBodyBox(0.13, waistH, shape.cabinLengthM, 0.038);
    const doorWallL = new THREE.Mesh(doorWallGeo, paintMat);
    doorWallL.position.set(-(cabinW * 0.5 - 0.06), waistBottomY + waistH * 0.5, cowlZ + shape.cabinLengthM * 0.5);
    doorWallL.castShadow = !isSoftwareGl;
    dynamicBodyGroup.add(doorWallL);
    const doorWallR = new THREE.Mesh(doorWallGeo, paintMat);
    doorWallR.position.set(cabinW * 0.5 - 0.06, waistBottomY + waistH * 0.5, cowlZ + shape.cabinLengthM * 0.5);
    doorWallR.castShadow = !isSoftwareGl;
    dynamicBodyGroup.add(doorWallR);
    if (!hasHood) {
      const frontWaistMesh = new THREE.Mesh(
        makeBodyBox(cabinW, waistH, 0.13, 0.042),
        paintMat
      );
      frontWaistMesh.position.set(0, waistBottomY + waistH * 0.5, cowlZ + 0.06);
      dynamicBodyGroup.add(frontWaistMesh);
    }

    // A, B, C Pillars
    const cowlHalfW = cabinW * 0.47;
    addDynamicBeamBetween(
      new THREE.Vector3(-cowlHalfW, baseWindshieldY, cowlZ),
      new THREE.Vector3(-roofHalfW, cabinTopY, roofFrontZ),
      0.052,
      0.052,
      darkCarbonMat
    );
    addDynamicBeamBetween(
      new THREE.Vector3(cowlHalfW, baseWindshieldY, cowlZ),
      new THREE.Vector3(roofHalfW, cabinTopY, roofFrontZ),
      0.052,
      0.052,
      darkCarbonMat
    );

    const midCabinZ = (roofFrontZ + roofRearZ) * 0.5;
    addDynamicBeamBetween(
      new THREE.Vector3(-cabinW * 0.48, beltY, midCabinZ),
      new THREE.Vector3(-roofHalfW, cabinTopY, midCabinZ),
      0.055,
      0.075,
      darkCarbonMat
    );
    addDynamicBeamBetween(
      new THREE.Vector3(cabinW * 0.48, beltY, midCabinZ),
      new THREE.Vector3(roofHalfW, cabinTopY, midCabinZ),
      0.055,
      0.075,
      darkCarbonMat
    );
    addDynamicBeamBetween(
      new THREE.Vector3(-cabinW * 0.47, beltY + 0.1, cabinRearZ),
      new THREE.Vector3(-roofHalfW, cabinTopY, roofRearZ),
      0.08,
      0.10,
      paintMat
    );
    addDynamicBeamBetween(
      new THREE.Vector3(cabinW * 0.47, beltY + 0.1, cabinRearZ),
      new THREE.Vector3(roofHalfW, cabinTopY, roofRearZ),
      0.08,
      0.10,
      paintMat
    );

    // Windshield Glass + Synced Wipers & Drops Plane (tilted cleanly backward from cowlZ -> roofFrontZ)
    const wsLen = Math.hypot(roofFrontZ - cowlZ, cabinTopY - baseWindshieldY);
    const wsMidY = (baseWindshieldY + cabinTopY) * 0.5;
    const wsMidZ = (cowlZ + roofFrontZ) * 0.5;
    const wsSlopeAngle = Math.atan2(roofFrontZ - cowlZ, Math.max(0.08, cabinTopY - baseWindshieldY));
    const wsWidth = Math.max(0.95, (cowlHalfW + roofHalfW) * 0.96);

    const windshieldMesh = new THREE.Mesh(
      trackBodyGeo(new THREE.PlaneGeometry(wsWidth, wsLen)),
      glassMat
    );
    windshieldMesh.position.set(0, wsMidY, wsMidZ);
    windshieldMesh.rotation.x = wsSlopeAngle;
    windshieldMesh.renderOrder = 5;
    dynamicBodyGroup.add(windshieldMesh);

    wiperFrameGroup.position.set(0, wsMidY, wsMidZ);
    wiperFrameGroup.rotation.x = wsSlopeAngle;
    const wiperScaleX = wsWidth / 1.34;
    const wiperScaleY = wsLen / 0.84;
    wiperFrameGroup.scale.set(wiperScaleX, wiperScaleY, 1);

    // Tinted Side Window Panes & Rear Windshield connecting A-Pillar -> C-Pillar -> Roof
    const buildQuadGeo = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number]
    ): THREE.BufferGeometry => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3)
      );
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      return trackBodyGeo(geo);
    };

    const sideBotY = waistTopY - 0.02;
    const sideTopY = cabinTopY - 0.015;
    const leftSideGlass = new THREE.Mesh(
      buildQuadGeo(
        [-cowlHalfW + 0.02, Math.max(sideBotY, baseWindshieldY), cowlZ + 0.02],
        [-cabinW * 0.47, sideBotY, cabinRearZ - 0.02],
        [-roofHalfW, sideTopY, roofRearZ],
        [-roofHalfW, sideTopY, roofFrontZ]
      ),
      sideGlassMat
    );
    leftSideGlass.renderOrder = 4;
    dynamicBodyGroup.add(leftSideGlass);

    const rightSideGlass = new THREE.Mesh(
      buildQuadGeo(
        [cowlHalfW - 0.02, Math.max(sideBotY, baseWindshieldY), cowlZ + 0.02],
        [cabinW * 0.47, sideBotY, cabinRearZ - 0.02],
        [roofHalfW, sideTopY, roofRearZ],
        [roofHalfW, sideTopY, roofFrontZ]
      ),
      sideGlassMat
    );
    rightSideGlass.renderOrder = 4;
    dynamicBodyGroup.add(rightSideGlass);

    const rearGlassBotY = Math.max(beltY + 0.08, rearTopY - 0.04);
    if (rearGlassBotY < sideTopY - 0.06) {
      const rearGlass = new THREE.Mesh(
        buildQuadGeo(
          [-cabinW * 0.45, rearGlassBotY, cabinRearZ],
          [cabinW * 0.45, rearGlassBotY, cabinRearZ],
          [roofHalfW, sideTopY, roofRearZ],
          [-roofHalfW, sideTopY, roofRearZ]
        ),
        sideGlassMat
      );
      rearGlass.renderOrder = 4;
      dynamicBodyGroup.add(rearGlass);
    }

    // Side Mirrors (stalked + body-colored aero caps in Plastica Opaca / Hot Wheels)
    if (isProStyle) {
      const stalkGeo = trackBodyGeo(new THREE.BoxGeometry(0.11, 0.032, 0.04));
      const capGeo = makeBodyBox(0.16, 0.082, 0.11, 0.028);
      const mirrorEdgeGeo = trackBodyGeo(new THREE.BoxGeometry(0.14, 0.068, 0.025));

      for (const sideSign of [-1, 1] as const) {
        const stalk = new THREE.Mesh(stalkGeo, darkCarbonMat);
        stalk.position.set(sideSign * (cabinW * 0.51), baseWindshieldY + 0.04, cowlZ + 0.18);
        stalk.rotation.z = sideSign * 0.16;
        dynamicBodyGroup.add(stalk);

        const cap = new THREE.Mesh(capGeo, paintMat);
        cap.position.set(sideSign * (cabinW * 0.56), baseWindshieldY + 0.075, cowlZ + 0.18);
        cap.castShadow = !isSoftwareGl;
        dynamicBodyGroup.add(cap);

        const mGlass = new THREE.Mesh(mirrorEdgeGeo, darkCarbonMat);
        mGlass.position.set(sideSign * (cabinW * 0.56), baseWindshieldY + 0.075, cowlZ + 0.235);
        dynamicBodyGroup.add(mGlass);
      }
    } else {
      const mirrorMeshL = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.18, 0.09, 0.11)),
        darkCarbonMat
      );
      mirrorMeshL.position.set(-cabinW * 0.54, baseWindshieldY + 0.06, cowlZ + 0.18);
      dynamicBodyGroup.add(mirrorMeshL);

      const mirrorMeshR = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.18, 0.09, 0.11)),
        darkCarbonMat
      );
      mirrorMeshR.position.set(cabinW * 0.54, baseWindshieldY + 0.06, cowlZ + 0.18);
      dynamicBodyGroup.add(mirrorMeshR);
    }

    // 4. Rear Section (Trunk Deck, Hatchback Slope, or Full Van/Truck Cargo Box above wheel-well clearance)
    const rearLenActual = Math.max(0.28, rearEndZ - cabinRearZ);
    const rearDeckStartY = Math.max(sillBottomY + 0.16, wheelClearTopY - 0.04);
    const rearBoxH = Math.max(0.16, rearTopY - rearDeckStartY);
    const rearBoxMesh = new THREE.Mesh(
      makeBodyBox(rearW, rearBoxH, rearLenActual, 0.068),
      paintMat
    );
    rearBoxMesh.position.set(
      0,
      rearDeckStartY + rearBoxH * 0.5,
      cabinRearZ + rearLenActual * 0.5
    );
    rearBoxMesh.castShadow = !isSoftwareGl;
    rearBoxMesh.receiveShadow = true;
    dynamicBodyGroup.add(rearBoxMesh);

    const rearBumperMesh = new THREE.Mesh(
      makeBodyBox(rearW * 0.99, 0.22, 0.24, 0.055),
      darkCarbonMat
    );
    rearBumperMesh.position.set(0, sillBottomY + 0.17, rearEndZ - 0.09);
    dynamicBodyGroup.add(rearBumperMesh);

    // 5. Headlights, Taillights & Ground Light Beams positioned at exact nose & tail
    const hlY = sillBottomY + bumperH * 0.5 + 0.10;
    const hlZ = frontMostZ - 0.02;
    const hlOffsetX = frontFaceW * 0.35;
    const hlW = Math.min(0.34, frontFaceW * 0.20);
    const hlHousingGeo = makeBodyBox(hlW + 0.045, 0.12, 0.06, 0.02);
    const hlBezelL = new THREE.Mesh(hlHousingGeo, darkCarbonMat);
    hlBezelL.position.set(-hlOffsetX, hlY, hlZ + 0.015);
    dynamicBodyGroup.add(hlBezelL);
    const hlBezelR = new THREE.Mesh(hlHousingGeo, darkCarbonMat);
    hlBezelR.position.set(hlOffsetX, hlY, hlZ + 0.015);
    dynamicBodyGroup.add(hlBezelR);

    const hlMeshL = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(hlW, 0.085, 0.07)),
      headlightMat
    );
    hlMeshL.position.set(-hlOffsetX, hlY, hlZ);
    dynamicBodyGroup.add(hlMeshL);

    const hlMeshR = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(hlW, 0.085, 0.07)),
      headlightMat
    );
    hlMeshR.position.set(hlOffsetX, hlY, hlZ);
    dynamicBodyGroup.add(hlMeshR);

    hlGlowL.position.set(-hlOffsetX, hlY, hlZ - 0.08);
    hlGlowR.position.set(hlOffsetX, hlY, hlZ - 0.08);

    headlightSpot.position.set(0, hlY + 0.20, hlZ);
    headlightTarget.position.set(0, groundLocalY + 0.05, hlZ - 48);
    headlightWideSpot.position.set(0, hlY + 0.16, hlZ + 0.05);
    headlightWideTarget.position.set(0, groundLocalY - 0.15, hlZ - 18);
    beamL.position.set(-hlOffsetX * 1.15, groundLocalY + 0.06, hlZ - 26.5);
    beamR.position.set(hlOffsetX * 1.15, groundLocalY + 0.06, hlZ - 26.5);
    beamWide.position.set(0, groundLocalY + 0.055, hlZ - 14);

    const tlY = Math.min(rearTopY - 0.08, sillBottomY + 0.44);
    const tlZ = rearEndZ + 0.02;
    const tlOffsetX = rearW * 0.34;
    const tlW = Math.min(0.42, rearW * 0.24);
    const tlBezelGeo = makeBodyBox(tlW + 0.04, 0.115, 0.05, 0.02);
    const tlBezelL = new THREE.Mesh(tlBezelGeo, darkCarbonMat);
    tlBezelL.position.set(-tlOffsetX, tlY, tlZ - 0.015);
    dynamicBodyGroup.add(tlBezelL);
    const tlBezelR = new THREE.Mesh(tlBezelGeo, darkCarbonMat);
    tlBezelR.position.set(tlOffsetX, tlY, tlZ - 0.015);
    dynamicBodyGroup.add(tlBezelR);

    const tlMeshL = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(tlW, 0.085, 0.06)),
      brakeLightMaterial
    );
    tlMeshL.position.set(-tlOffsetX, tlY, tlZ);
    dynamicBodyGroup.add(tlMeshL);

    const tlMeshR = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(tlW, 0.085, 0.06)),
      brakeLightMaterial
    );
    tlMeshR.position.set(tlOffsetX, tlY, tlZ);
    dynamicBodyGroup.add(tlMeshR);

    tlGlowL.position.set(-tlOffsetX, tlY, tlZ + 0.08);
    tlGlowR.position.set(tlOffsetX, tlY, tlZ + 0.08);

    // Central high-mounted 3rd brake light strip
    const chmsl = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(Math.min(0.42, rearW * 0.28), 0.032, 0.04)),
      brakeLightMaterial
    );
    chmsl.position.set(0, rearTopY - 0.02, rearEndZ + 0.015);
    dynamicBodyGroup.add(chmsl);

    // Rear Exhaust Tailpipes scaled by engine type, cylinders, and power
    const exhaustCount =
      setup.engineType === 'electric'
        ? 0
        : setup.cylinders >= 8 || setup.powerHp >= 280
          ? 4
          : setup.cylinders >= 6 || setup.powerHp >= 150
            ? 2
            : 1;
    if (exhaustCount > 0) {
      const pipePositionsX: number[] =
        exhaustCount === 1
          ? [-rearW * 0.26]
          : exhaustCount === 2
            ? [-rearW * 0.28, rearW * 0.28]
            : [-rearW * 0.34, -rearW * 0.24, rearW * 0.24, rearW * 0.34];
      const pipeOuterR = exhaustCount >= 4 ? 0.044 : 0.048;
      const pipeGeo = trackBodyGeo(new THREE.CylinderGeometry(pipeOuterR, pipeOuterR, 0.14, 14));
      pipeGeo.rotateX(Math.PI / 2);
      const boreGeo = trackBodyGeo(new THREE.CylinderGeometry(pipeOuterR * 0.72, pipeOuterR * 0.72, 0.15, 12));
      boreGeo.rotateX(Math.PI / 2);
      const exhaustY = sillBottomY + 0.10;
      const exhaustZ = rearEndZ + 0.02;

      for (const px of pipePositionsX) {
        const pipe = new THREE.Mesh(pipeGeo, chromeMat);
        pipe.position.set(px, exhaustY, exhaustZ);
        dynamicBodyGroup.add(pipe);
        const bore = new THREE.Mesh(boreGeo, dashMat);
        bore.position.set(px, exhaustY, exhaustZ + 0.005);
        dynamicBodyGroup.add(bore);
      }
    }

    // 6. Dynamic Aerodynamics (Splitter, Medium Lip, High/Extreme/Formula GT Wing & Canards)
    const splitterDepth =
      setup.aeroLevel === 'none'
        ? 0.12
        : setup.aeroLevel === 'medium'
          ? 0.22
          : setup.aeroLevel === 'high'
            ? 0.34
            : 0.44;
    const splitterMesh = new THREE.Mesh(
      trackBodyGeo(new THREE.BoxGeometry(frontFaceW * 1.04, 0.045, splitterDepth)),
      darkCarbonMat
    );
    splitterMesh.position.set(0, sillBottomY + 0.06, frontMostZ - splitterDepth * 0.28);
    dynamicBodyGroup.add(splitterMesh);

    if (setup.aeroLevel === 'extreme' || setup.aeroLevel === 'formula') {
      const canardGeo = trackBodyGeo(new THREE.BoxGeometry(0.14, 0.024, 0.24));
      for (const sSign of [-1, 1] as const) {
        const canard = new THREE.Mesh(canardGeo, darkCarbonMat);
        canard.position.set(sSign * (frontFaceW * 0.52), sillBottomY + 0.17, frontMostZ + 0.16);
        canard.rotation.z = sSign * 0.16;
        dynamicBodyGroup.add(canard);
      }
    }

    if (setup.aeroLevel === 'medium') {
      const lipMesh = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(rearW * 0.94, 0.06, 0.16)),
        darkCarbonMat
      );
      lipMesh.position.set(0, rearTopY + 0.03, rearEndZ - 0.06);
      dynamicBodyGroup.add(lipMesh);
    } else if (
      setup.aeroLevel === 'high' ||
      setup.aeroLevel === 'extreme' ||
      setup.aeroLevel === 'formula'
    ) {
      const wingH = setup.aeroLevel === 'formula' ? 0.38 : setup.aeroLevel === 'extreme' ? 0.34 : 0.26;
      const wingChord = setup.aeroLevel === 'high' ? 0.28 : 0.36;
      const wingSpan = rearW * (setup.aeroLevel === 'high' ? 1.04 : 1.12);
      const wingZ = rearEndZ - 0.08;
      const pylonGeo = trackBodyGeo(new THREE.BoxGeometry(0.035, wingH, 0.18));
      const pylonL = new THREE.Mesh(pylonGeo, alloyMat);
      pylonL.position.set(-rearW * 0.26, rearTopY + wingH * 0.5, wingZ);
      dynamicBodyGroup.add(pylonL);
      const pylonR = new THREE.Mesh(pylonGeo, alloyMat);
      pylonR.position.set(rearW * 0.26, rearTopY + wingH * 0.5, wingZ);
      dynamicBodyGroup.add(pylonR);

      const gtWingMain = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(wingSpan, 0.045, wingChord)),
        darkCarbonMat
      );
      gtWingMain.position.set(0, rearTopY + wingH, wingZ + 0.03);
      gtWingMain.rotation.x = setup.aeroLevel === 'high' ? -0.14 : -0.20;
      gtWingMain.castShadow = !isSoftwareGl;
      dynamicBodyGroup.add(gtWingMain);

      if (setup.aeroLevel === 'extreme' || setup.aeroLevel === 'formula') {
        const upperFlap = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(wingSpan * 0.98, 0.03, 0.16)),
          paintMat
        );
        upperFlap.position.set(0, rearTopY + wingH + 0.075, wingZ + 0.14);
        upperFlap.rotation.x = -0.32;
        dynamicBodyGroup.add(upperFlap);
      }

      const endplateGeo = trackBodyGeo(new THREE.BoxGeometry(0.025, 0.20, wingChord + 0.08));
      const endplateL = new THREE.Mesh(endplateGeo, caliperMat);
      endplateL.position.set(-wingSpan * 0.5, rearTopY + wingH, wingZ + 0.04);
      dynamicBodyGroup.add(endplateL);
      const endplateR = new THREE.Mesh(endplateGeo, caliperMat);
      endplateR.position.set(wingSpan * 0.5, rearTopY + wingH, wingZ + 0.04);
      dynamicBodyGroup.add(endplateR);
    }

    // 6B. Variant-Specific Distinct Silhouettes (Prototype / Monovolume / Camper Mansardato)
    if (isPrototype) {
      // Dorsal endurance shark fin + front sculpted pontoon fenders
      const protoFin = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.032, 0.28, Math.max(0.55, rearEndZ - roofRearZ + 0.1))),
        paintMat
      );
      protoFin.position.set(0, rearTopY + 0.16, (roofRearZ + rearEndZ) * 0.5);
      dynamicBodyGroup.add(protoFin);

      for (const sSign of [-1, 1] as const) {
        const pontoon = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(Math.max(0.24, sillW * 0.22), 0.14, wheelR * 2.1)),
          paintMat
        );
        pontoon.position.set(sSign * (sillW * 0.42), wheelClearTopY + 0.04, frontAxleZ);
        dynamicBodyGroup.add(pontoon);
      }
    } else if (isMonovolume) {
      // Multipla-style stepped twin-tier cowl pod with upper auxiliary lamps below windshield
      const stepPod = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(cabinW * 0.94, 0.20, 0.30)),
        paintMat
      );
      stepPod.position.set(0, baseWindshieldY + 0.08, cowlZ + 0.04);
      stepPod.castShadow = !isSoftwareGl;
      dynamicBodyGroup.add(stepPod);

      const auxLampGeo = trackBodyGeo(new THREE.BoxGeometry(0.16, 0.075, 0.05));
      for (const sSign of [-1, 1] as const) {
        const aux = new THREE.Mesh(auxLampGeo, headlightMat);
        aux.position.set(sSign * (cabinW * 0.34), baseWindshieldY + 0.11, cowlZ - 0.11);
        dynamicBodyGroup.add(aux);
      }
    } else if (isCamperVan) {
      // Over-cab mansarda alcove spanning seamlessly from over the windshield into the main roof
      const mansardaH = 0.44;
      const mansardaRearZ = Math.min(roofRearZ, Math.max(roofFrontZ + 0.36, cowlZ + 0.55));
      const mansardaFrontZ = Math.min(cowlZ - 0.28, frontMostZ + 0.18);
      const mansardaLen = Math.max(0.75, mansardaRearZ - mansardaFrontZ);
      const mansardaMidZ = (mansardaFrontZ + mansardaRearZ) * 0.5;
      const mansarda = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(rearW * 0.98, mansardaH, mansardaLen)),
        paintMat
      );
      mansarda.position.set(0, cabinTopY + mansardaH * 0.44, mansardaMidZ);
      mansarda.castShadow = !isSoftwareGl;
      dynamicBodyGroup.add(mansarda);

      const alcoveStripe = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(rearW * 0.88, 0.10, 0.08)),
        darkCarbonMat
      );
      alcoveStripe.position.set(0, cabinTopY + mansardaH * 0.42, mansardaFrontZ - 0.02);
      dynamicBodyGroup.add(alcoveStripe);

      const roofAc = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.68, 0.12, 0.82)),
        alloyMat
      );
      roofAc.position.set(0, rearTopY + 0.06, cabinRearZ + rearLenActual * 0.48);
      dynamicBodyGroup.add(roofAc);
    }

    // 7. Engine Position Visual Louvers & Turbo / High-HP Hood Intake Scoop (visible externally & in cockpit)
    if (setup.enginePosition === 'front' && hasHood) {
      const hoodSlopeAngle = Math.atan2(hoodTopRearY - hoodTopFrontY, hoodLen);
      const isScoopBuild =
        setup.engineType === 'petrol_turbo' ||
        setup.engineType === 'diesel' ||
        setup.cylinders >= 6 ||
        setup.powerHp >= 240;

      if (isScoopBuild) {
        const scoopZ = frontMostZ + hoodLen * 0.62;
        const scoopY =
          hoodTopFrontY + (hoodTopRearY - hoodTopFrontY) * 0.62 + 0.048;
        const scoopW = Math.min(0.56, hoodW * 0.34);
        const scoopL = Math.min(0.54, hoodLen * 0.48);

        const bulgeMesh = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(scoopW, 0.068, scoopL)),
          paintMat
        );
        bulgeMesh.position.set(0, scoopY, scoopZ);
        bulgeMesh.rotation.x = -hoodSlopeAngle;
        bulgeMesh.castShadow = !isSoftwareGl;
        dynamicBodyGroup.add(bulgeMesh);

        const intakeMouth = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(scoopW * 0.82, 0.044, 0.08)),
          darkCarbonMat
        );
        intakeMouth.position.set(0, scoopY + 0.012, scoopZ - scoopL * 0.46);
        intakeMouth.rotation.x = -hoodSlopeAngle;
        dynamicBodyGroup.add(intakeMouth);
      } else {
        const frontVent = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(Math.min(0.46, hoodW * 0.28), 0.024, Math.min(0.32, hoodLen * 0.32))),
          darkCarbonMat
        );
        frontVent.position.set(0, (hoodTopFrontY + hoodTopRearY) * 0.5 + 0.022, (frontMostZ + cowlZ) * 0.5);
        frontVent.rotation.x = -hoodSlopeAngle;
        dynamicBodyGroup.add(frontVent);
      }
    } else if (setup.enginePosition === 'mid') {
      const midScoop = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(0.40, 0.085, Math.min(0.52, (roofRearZ - roofFrontZ) * 0.55))),
        darkCarbonMat
      );
      midScoop.position.set(0, cabinTopY + 0.045, (roofFrontZ + roofRearZ) * 0.5 + 0.15);
      dynamicBodyGroup.add(midScoop);
    } else if (setup.enginePosition === 'rear') {
      const rearLouver = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(Math.min(0.92, rearW * 0.55), 0.035, Math.min(0.46, rearLenActual * 0.5))),
        darkCarbonMat
      );
      rearLouver.position.set(0, rearTopY + 0.02, cabinRearZ + rearLenActual * 0.5);
      dynamicBodyGroup.add(rearLouver);
    }

    // 7B. 'Art of Rally' Sculpted Body Details in Motorsport Pro Mode (Zero white center stripe)
    if (isProStyle) {
      // A. Contoured Wheel Arch Flares centered EXACTLY on every wheel hub (slot.mountZ - chassisCenterOffsetZ, wheelHubLocalY)
      const archDepth = Math.max(0.11, (trackW + wheelW - sillW) * 0.5 + 0.10);
      const archShape = new THREE.Shape();
      const segs = 10;
      for (let i = 0; i <= segs; i++) {
        const a = Math.PI - (i / segs) * Math.PI;
        const px = Math.cos(a) * archOuterR;
        const py = Math.sin(a) * archOuterR;
        if (i === 0) archShape.moveTo(px, py);
        else archShape.lineTo(px, py);
      }
      for (let i = segs; i >= 0; i--) {
        const a = Math.PI - (i / segs) * Math.PI;
        archShape.lineTo(Math.cos(a) * archInnerR, Math.sin(a) * archInnerR);
      }
      archShape.closePath();

      const archGeo = trackBodyGeo(
        new THREE.ExtrudeGeometry(archShape, {
          depth: archDepth,
          bevelEnabled: true,
          bevelThickness: 0.018,
          bevelSize: 0.016,
          bevelSegments: 2,
        })
      );
      archGeo.rotateY(Math.PI / 2);
      archGeo.translate(-archDepth * 0.5, 0, 0);

      const archMat = isSportCar ? paintMat : claddingMat;
      for (const { slot, z: slotZ } of slotPositions) {
        const sideSign = slot.isLeft ? -1 : 1;
        const archMesh = new THREE.Mesh(archGeo, archMat);
        archMesh.position.set(sideSign * (sillW * 0.5 - archDepth * 0.18), wheelHubLocalY, slotZ);
        archMesh.castShadow = !isSoftwareGl;
        dynamicBodyGroup.add(archMesh);
      }

      // B. Sculpted Side Skirts & Door Rub Strips strictly between wheel arches (never crossing arches!)
      const sideSpanStartZ = maxFrontAxleZ + archOuterR * 1.02;
      const sideSpanEndZ = minRearAxleZ - archOuterR * 1.02;
      const skirtLen = sideSpanEndZ - sideSpanStartZ;
      const skirtMidZ = (sideSpanStartZ + sideSpanEndZ) * 0.5;
      const handleGeo = trackBodyGeo(new THREE.BoxGeometry(0.04, 0.025, 0.13));

      for (const sideSign of [-1, 1] as const) {
        if (skirtLen > 0.25) {
          const skirt = new THREE.Mesh(
            trackBodyGeo(new THREE.BoxGeometry(0.10, 0.075, skirtLen)),
            claddingMat
          );
          skirt.position.set(sideSign * (sillW * 0.5 + 0.015), sillBottomY + 0.045, skirtMidZ);
          dynamicBodyGroup.add(skirt);

          const waistTrim = new THREE.Mesh(
            trackBodyGeo(new THREE.BoxGeometry(0.032, 0.032, skirtLen * 0.96)),
            claddingMat
          );
          waistTrim.position.set(sideSign * (sillW * 0.5 + 0.006), beltY - 0.045, skirtMidZ);
          dynamicBodyGroup.add(waistTrim);
        }

        const handle = new THREE.Mesh(handleGeo, alloyMat);
        handle.position.set(sideSign * (cabinW * 0.5 + 0.008), beltY + 0.02, cowlZ + shape.cabinLengthM * 0.45);
        dynamicBodyGroup.add(handle);
      }

      // C. Clean Two-Tone Contrasting Roof Cap (no center stripe)
      const roofCap = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(roofHalfW * 1.84, 0.024, Math.max(0.24, roofLen * 0.88))),
        roofContrastMat
      );
      roofCap.position.set(0, cabinTopY + 0.036, roofMidZ);
      dynamicBodyGroup.add(roofCap);

      // D. Sculpted Front Valance & Amber Front Indicators
      const valanceMesh = new THREE.Mesh(
        trackBodyGeo(new THREE.BoxGeometry(frontFaceW * 1.01, 0.085, 0.16)),
        claddingMat
      );
      valanceMesh.position.set(0, sillBottomY + 0.065, frontMostZ + 0.03);
      dynamicBodyGroup.add(valanceMesh);

      const amberFrontGeo = trackBodyGeo(new THREE.BoxGeometry(0.08, 0.042, 0.05));
      for (const sideSign of [-1, 1] as const) {
        const ind = new THREE.Mesh(amberFrontGeo, amberMarkerMat);
        ind.position.set(sideSign * (hlOffsetX + hlW * 0.46), hlY, hlZ - 0.005);
        dynamicBodyGroup.add(ind);
      }

      // E. Sculpted Rear Diffuser & Strakes (Cars) or Mudflaps (SUV/Van/Truck) + Amber Rear Corners
      const amberRearGeo = trackBodyGeo(new THREE.BoxGeometry(0.08, 0.045, 0.05));
      for (const sideSign of [-1, 1] as const) {
        const rInd = new THREE.Mesh(amberRearGeo, amberMarkerMat);
        rInd.position.set(sideSign * (tlOffsetX + tlW * 0.45), tlY, tlZ - 0.002);
        dynamicBodyGroup.add(rInd);
      }

      if (isSportCar) {
        const diffuser = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(rearW * 0.72, 0.085, 0.16)),
          claddingMat
        );
        diffuser.position.set(0, sillBottomY + 0.065, rearEndZ - 0.01);
        dynamicBodyGroup.add(diffuser);

        const strakeGeo = trackBodyGeo(new THREE.BoxGeometry(0.024, 0.08, 0.18));
        for (const sx of [-0.26, -0.09, 0.09, 0.26]) {
          const strake = new THREE.Mesh(strakeGeo, darkCarbonMat);
          strake.position.set(sx * rearW, sillBottomY + 0.062, rearEndZ + 0.01);
          dynamicBodyGroup.add(strake);
        }
      } else {
        // Mudflaps behind rear wheels aligned strictly to slotZ & wheelHubLocalY
        const mudflapGeo = trackBodyGeo(new THREE.BoxGeometry(wheelW * 0.94, 0.20, 0.03));
        for (const { slot, z: slotZ } of rearAxleSlots) {
          const sideSign = slot.isLeft ? -1 : 1;
          const flap = new THREE.Mesh(mudflapGeo, claddingMat);
          flap.position.set(
            sideSign * (trackW * 0.5 + currentWidthOffset),
            wheelHubLocalY - wheelR * 0.48,
            slotZ + wheelR + 0.06
          );
          dynamicBodyGroup.add(flap);
        }
      }

      // F. Class-Specific Sculpted Details (SUV roof rails, Camion visor & cab deflector)
      if (setup.bodyType === 'suv') {
        const railGeo = trackBodyGeo(new THREE.BoxGeometry(0.045, 0.055, Math.max(0.6, roofLen * 0.85)));
        for (const sideSign of [-1, 1] as const) {
          const rail = new THREE.Mesh(railGeo, alloyMat);
          rail.position.set(sideSign * (roofHalfW * 0.78), cabinTopY + 0.055, roofMidZ);
          dynamicBodyGroup.add(rail);
        }
      } else if (setup.bodyType === 'camion') {
        // Cab sun-visor brow + upper amber clearance markers + roof wind deflector
        const visor = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(wsWidth * 1.02, 0.05, 0.14)),
          claddingMat
        );
        visor.position.set(0, cabinTopY - 0.02, roofFrontZ - 0.06);
        visor.rotation.x = 0.22;
        dynamicBodyGroup.add(visor);

        const deflector = new THREE.Mesh(
          trackBodyGeo(new THREE.BoxGeometry(roofHalfW * 1.75, 0.18, 0.42)),
          paintMat
        );
        deflector.position.set(0, cabinTopY + 0.10, roofRearZ - 0.18);
        deflector.rotation.x = -0.22;
        dynamicBodyGroup.add(deflector);

        const markerGeo = trackBodyGeo(new THREE.BoxGeometry(0.07, 0.032, 0.04));
        for (const mx of [-0.34, 0, 0.34]) {
          const mk = new THREE.Mesh(markerGeo, amberMarkerMat);
          mk.position.set(mx * roofHalfW * 2, cabinTopY + 0.025, roofFrontZ - 0.02);
          dynamicBodyGroup.add(mk);
        }
      }
    }

    // 8. Position Driver Camera Anchor safely behind cowl & above hood, with Cockpit Interior locked to it!
    const driverX = -Math.min(0.36, cabinW * 0.20);
    const minAnchorBehindCowl = hasHood ? 0.60 : 0.72;
    const cockpitAnchorZ = Math.min(
      cowlZ + Math.max(minAnchorBehindCowl, shape.cabinLengthM * 0.62),
      Math.max(cowlZ + minAnchorBehindCowl, roofFrontZ + 0.26)
    );

    // Driver eye always clears rear edge of hood (+20 cm min) and roof header (-14 cm max)
    const eyeMaxClearY = cabinTopY - 0.14;
    const eyeIdealY = baseWindshieldY + windshieldHeight * 0.56;
    const eyeY = Math.max(baseWindshieldY + 0.20, Math.min(eyeMaxClearY, eyeIdealY));

    dashBase.scale.set(Math.max(0.75, cabinW / 1.5), 1, 1);
    dashBase.position.x = -driverX; // keep main dash centered across cabin width

    cockpitCameraAnchor.position.set(driverX, eyeY, cockpitAnchorZ);

    // Scale Ground Contact Shadow footprint to vehicle size
    contactShadowMesh.scale.set(Math.max(0.85, sillW / 1.78), Math.max(0.85, totalBodyLen / 4.25), 1);
  }

  function applySetup(setup: VehicleSetup): void {
    lastAppliedSetup = setup;
    // Paint color & contrasting Motorsport Pro livery update immediately without geometry rebuild
    const paintHex = setup.bodyShape.paintColor || '#b91c1c';
    paintMat.color.set(paintHex);
    const paintCol = paintMat.color;
    const luminance = 0.2126 * paintCol.r + 0.7152 * paintCol.g + 0.0722 * paintCol.b;
    if (currentGraphicStyle === 'motorsport_pro') {
      roofContrastMat.color.copy(paintCol);
    } else {
      roofContrastMat.color.setHex(luminance < 0.14 ? 0xe2e8f0 : 0x181e29);
    }
    liveryAccentMat.color.setHex(luminance > 0.58 ? 0x0f172a : 0xf8fafc);

    if (setup.engineType !== currentFaceEngineType) {
      currentFaceEngineType = setup.engineType;
      drawStaticGaugeBase(staticGaugeBase, currentFaceEngineType);
      lastDrawnSpeed = -1;
    }
    if (setup.tireCompound !== currentTireCompound) {
      currentTireCompound = setup.tireCompound;
      lastDrawnSpeed = -1;
    }

    // Tire compound visual roughness/sheen
    if (setup.tireCompound === 'slick') {
      tireMat.color.setHex(0x111318);
      tireMat.roughness = 0.58;
    } else if (setup.tireCompound === 'offroad') {
      tireMat.color.setHex(0x211e1a);
      tireMat.roughness = 0.96;
    } else if (setup.tireCompound === 'winter') {
      tireMat.color.setHex(0x191d24);
      tireMat.roughness = 0.90;
    } else {
      tireMat.color.setHex(
        currentGraphicStyle === 'hot_wheels'
          ? 0x15171a
          : currentGraphicStyle === 'motorsport_pro'
          ? 0x1a1c20
          : 0x17191e
      );
      tireMat.roughness =
        currentGraphicStyle === 'hot_wheels'
          ? 0.90
          : currentGraphicStyle === 'motorsport_pro'
          ? 0.90
          : 0.84;
    }

    const key = computeBodyGeometryKey(setup, currentGraphicStyle);
    if (key !== lastGeometryKey) {
      lastGeometryKey = key;
      rebuildParametricBodyAndWheels(setup);
    }
  }

  function refreshGlowSprites(): void {
    const isHotWheels = currentGraphicStyle === 'hot_wheels';
    const nf = lastNightFactor;
    const showHl = (isHotWheels && lastHeadlightsOn) || lastHeadlightsOn || nf > 0.25;
    const hlOpacity = isHotWheels
      ? Math.max(0.55, 0.45 + nf * 0.45)
      : lastHeadlightsOn
      ? 0.14 + nf * 0.36
      : 0.0;
    hlGlowMat.opacity = isHotWheels ? Math.max(0.58, hlOpacity) : showHl ? hlOpacity : 0.0;
    hlGlowL.visible = hlGlowMat.opacity > 0.04;
    hlGlowR.visible = hlGlowMat.opacity > 0.04;

    const tlOpacity = isHotWheels
      ? lastIsBraking
        ? 0.92
        : 0.42 + nf * 0.28
      : lastIsBraking
      ? 0.36 + nf * 0.28
      : nf * 0.24;
    tlGlowMat.opacity = tlOpacity;
    tlGlowL.visible = tlOpacity > 0.04;
    tlGlowR.visible = tlOpacity > 0.04;
  }

  function syncGlassAndCockpitForView(): void {
    const isPlastica = currentGraphicStyle === 'motorsport_pro';
    const isHotWheels = currentGraphicStyle === 'hot_wheels';
    if (isCockpitMode) {
      // Crystal clear interior windshield so cockpit view is bright & crisp across all styles!
      glassMat.color.setHex(0xe8f2ff);
      glassMat.metalness = 0.0;
      glassMat.roughness = 0.04;
      glassMat.clearcoat = 0.0;
      glassMat.clearcoatRoughness = 0.1;
      glassMat.opacity = 0.06;
      glassMat.envMapIntensity = 0.04;

      sideGlassMat.color.setHex(0xa8bdd4);
      sideGlassMat.metalness = 0.02;
      sideGlassMat.roughness = 0.14;
      sideGlassMat.clearcoat = 0.0;
      sideGlassMat.opacity = 0.18;
      sideGlassMat.envMapIntensity = 0.10;

      cockpitFillLight.intensity = 0.85 + lastNightFactor * 0.50;
    } else if (isHotWheels) {
      glassMat.color.setHex(0x182534);
      glassMat.metalness = 0.65;
      glassMat.roughness = 0.04;
      glassMat.clearcoat = 1.0;
      glassMat.clearcoatRoughness = 0.02;
      glassMat.opacity = 0.82;
      glassMat.envMapIntensity = 1.80;

      sideGlassMat.color.setHex(0x14202e);
      sideGlassMat.metalness = 0.65;
      sideGlassMat.roughness = 0.04;
      sideGlassMat.clearcoat = 1.0;
      sideGlassMat.clearcoatRoughness = 0.02;
      sideGlassMat.opacity = 0.86;
      sideGlassMat.envMapIntensity = 1.80;

      cockpitFillLight.intensity = 0.0;
    } else if (isPlastica) {
      glassMat.color.setHex(0x2d3a47);
      glassMat.metalness = 0.05;
      glassMat.roughness = 0.42;
      glassMat.clearcoat = 0.0;
      glassMat.clearcoatRoughness = 0.5;
      glassMat.opacity = 0.64;
      glassMat.envMapIntensity = 0.25;

      sideGlassMat.color.setHex(0x24303c);
      sideGlassMat.metalness = 0.05;
      sideGlassMat.roughness = 0.42;
      sideGlassMat.clearcoat = 0.0;
      sideGlassMat.clearcoatRoughness = 0.5;
      sideGlassMat.opacity = 0.68;
      sideGlassMat.envMapIntensity = 0.25;

      cockpitFillLight.intensity = 0.0;
    } else {
      glassMat.color.setHex(0x94c2e6);
      glassMat.metalness = 0.12;
      glassMat.roughness = 0.06;
      glassMat.clearcoat = 0.0;
      glassMat.opacity = 0.17;
      glassMat.envMapIntensity = 1.0;

      sideGlassMat.color.setHex(0x1e293b);
      sideGlassMat.metalness = 0.18;
      sideGlassMat.roughness = 0.08;
      sideGlassMat.clearcoat = 0.0;
      sideGlassMat.opacity = 0.40;
      sideGlassMat.envMapIntensity = 1.0;

      cockpitFillLight.intensity = 0.0;
    }
    glassMat.needsUpdate = true;
    sideGlassMat.needsUpdate = true;
  }

  function setGraphicStyle(style: GraphicStyle): void {
    if (currentGraphicStyle === style) return;
    currentGraphicStyle = style;
    const isPlastica = style === 'motorsport_pro';
    const isHotWheels = style === 'hot_wheels';
    if (isHotWheels) {
      // Glossy metallic die-cast scale model (Hot Wheels!)
      paintMat.metalness = 0.42;
      paintMat.roughness = 0.12;
      paintMat.clearcoat = 1.0;
      paintMat.clearcoatRoughness = 0.05;
      paintMat.envMapIntensity = 1.65;
      paintMat.flatShading = false;
      paintMat.needsUpdate = true;

      const hwLum =
        0.2126 * paintMat.color.r + 0.7152 * paintMat.color.g + 0.0722 * paintMat.color.b;
      roofContrastMat.color.setHex(hwLum < 0.14 ? 0xe2e8f0 : 0x1d2636);
      roofContrastMat.metalness = 0.35;
      roofContrastMat.roughness = 0.16;
      roofContrastMat.clearcoat = 1.0;
      roofContrastMat.clearcoatRoughness = 0.07;
      roofContrastMat.envMapIntensity = 1.55;
      roofContrastMat.flatShading = false;
      roofContrastMat.needsUpdate = true;

      darkCarbonMat.envMapIntensity = 0.65;

      // Mirror chrome rims
      alloyMat.color.setHex(0xf1f5f9);
      alloyMat.metalness = 0.96;
      alloyMat.roughness = 0.08;
      alloyMat.envMapIntensity = 1.80;
      shadowMat.opacity = 0.62;
    } else if (isPlastica) {
      // Molded satin ABS plastic (zero mirror glare!)
      paintMat.metalness = 0.0;
      paintMat.roughness = 0.54;
      paintMat.clearcoat = 0.14;
      paintMat.clearcoatRoughness = 0.58;
      paintMat.envMapIntensity = 0.25;
      paintMat.flatShading = false;
      paintMat.needsUpdate = true;

      roofContrastMat.color.copy(paintMat.color);
      roofContrastMat.metalness = 0.0;
      roofContrastMat.roughness = 0.54;
      roofContrastMat.clearcoat = 0.14;
      roofContrastMat.clearcoatRoughness = 0.58;
      roofContrastMat.envMapIntensity = 0.25;
      roofContrastMat.flatShading = false;
      roofContrastMat.needsUpdate = true;

      darkCarbonMat.envMapIntensity = 0.28;

      alloyMat.color.setHex(0xd0d6de);
      alloyMat.metalness = 0.15;
      alloyMat.roughness = 0.52;
      alloyMat.envMapIntensity = 0.30;
      shadowMat.opacity = 0.56;
    } else {
      // Minimal Classic backup materials (preserved untouched)
      paintMat.metalness = 0.52;
      paintMat.roughness = 0.25;
      paintMat.clearcoat = isSoftwareGl ? 0.15 : 0.65;
      paintMat.clearcoatRoughness = 0.14;
      paintMat.envMapIntensity = 1.0;
      paintMat.flatShading = false;
      paintMat.needsUpdate = true;

      roofContrastMat.metalness = 0.24;
      roofContrastMat.roughness = 0.42;
      roofContrastMat.clearcoat = isSoftwareGl ? 0.15 : 0.65;
      roofContrastMat.clearcoatRoughness = 0.22;
      roofContrastMat.envMapIntensity = 1.0;
      roofContrastMat.flatShading = false;
      roofContrastMat.needsUpdate = true;

      darkCarbonMat.envMapIntensity = 1.0;

      alloyMat.color.setHex(0xc8cfd8);
      alloyMat.metalness = 0.88;
      alloyMat.roughness = 0.20;
      alloyMat.envMapIntensity = 1.0;
      shadowMat.opacity = 0.58;
    }
    syncGlassAndCockpitForView();
    applySetup(lastAppliedSetup);
    refreshGlowSprites();
  }

  applySetup(DEFAULT_VEHICLE_SETUP);

  let lastDrawnSpeed = -1;
  let lastDrawnGear = '';
  let lastGripKey = '';
  let lastFaceType = '';
  let lastAidsKey = '';

  function gripColor(state: 'grip' | 'limit' | 'slip'): string {
    if (state === 'slip') return '#f43f5e';
    if (state === 'limit') return '#fbbf24';
    return '#10b981';
  }

  function drawAidLamp(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    level: AidLevel,
    active: boolean,
    activeColor: string
  ): void {
    const shortLvl = formatAidLevelShort(level);
    if (level === 'off') {
      gaugeCtx.fillStyle = '#0f172a';
      gaugeCtx.fillRect(x, y, w, h);
      gaugeCtx.strokeStyle = '#475569';
      gaugeCtx.lineWidth = 1.5;
      gaugeCtx.strokeRect(x, y, w, h);
      gaugeCtx.fillStyle = '#64748b';
      gaugeCtx.font = '700 12px "JetBrains Mono", monospace';
      gaugeCtx.fillText(`${label} OFF`, x + w / 2, y + h / 2);
    } else if (active) {
      gaugeCtx.fillStyle = activeColor;
      gaugeCtx.fillRect(x, y, w, h);
      gaugeCtx.strokeStyle = '#ffffff';
      gaugeCtx.lineWidth = 2.5;
      gaugeCtx.strokeRect(x, y, w, h);
      gaugeCtx.fillStyle = '#090d16';
      gaugeCtx.font = '800 13px "JetBrains Mono", monospace';
      gaugeCtx.fillText(`${label} ${shortLvl}`, x + w / 2, y + h / 2);
    } else if (level === 'sport') {
      gaugeCtx.fillStyle = '#261a05';
      gaugeCtx.fillRect(x, y, w, h);
      gaugeCtx.strokeStyle = '#f59e0b';
      gaugeCtx.lineWidth = 1.8;
      gaugeCtx.strokeRect(x, y, w, h);
      gaugeCtx.fillStyle = '#fcd34d';
      gaugeCtx.font = '700 12px "JetBrains Mono", monospace';
      gaugeCtx.fillText(`${label} MED`, x + w / 2, y + h / 2);
    } else {
      gaugeCtx.fillStyle = '#07222b';
      gaugeCtx.fillRect(x, y, w, h);
      gaugeCtx.strokeStyle = '#22d3ee';
      gaugeCtx.lineWidth = 1.6;
      gaugeCtx.strokeRect(x, y, w, h);
      gaugeCtx.fillStyle = '#67e8f9';
      gaugeCtx.font = '700 12px "JetBrains Mono", monospace';
      gaugeCtx.fillText(`${label} TOT`, x + w / 2, y + h / 2);
    }
  }

  function redrawDigitalCluster(
    telemetry: VehicleTelemetry,
    avgConsumptionPer100Km: number | null
  ): void {
    const speedInt = Math.round(telemetry.speedKmh < 0.4 ? 0 : telemetry.speedKmh);
    const gearLabel = telemetry.gearLabel;
    const wFL = telemetry.wheels.FL;
    const wFR = telemetry.wheels.FR;
    const wRL = telemetry.wheels.RL;
    const wRR = telemetry.wheels.RR;
    const fuelPctInt = Math.round(telemetry.fuelLevelPct);
    const instConsBucket =
      telemetry.speedKmh < 3
        ? Math.round(telemetry.instantFuelRatePerHour * 10)
        : Math.round(telemetry.instantConsumptionPer100Km * 10);
    const avgConsBucket =
      avgConsumptionPer100Km !== null ? Math.round(avgConsumptionPer100Km * 10) : -9999;
    const boostBucket = telemetry.hasTurbo ? Math.round(telemetry.boostBar * 20) : -1;
    const dmg = telemetry.damage;
    const dmgBucket = `${dmg.enabled ? 1 : 0}:${dmg.overallHealthPct}:${dmg.enginePowerPct}:${dmg.suspensionHealthPct}:${dmg.puncturedWheels.length}:${Math.round(dmg.frontAlignmentPullDeg * 10)}`;

    const clusterKey = `${wFL.gripState}:${wFL.tireTempC}|${wFR.gripState}:${wFR.tireTempC}|${wRL.gripState}:${wRL.tireTempC}|${wRR.gripState}:${wRR.tireTempC}|${currentTireCompound}|${telemetry.engineStalled ? 1 : 0}|${fuelPctInt}|${instConsBucket}|${avgConsBucket}|${boostBucket}|${dmgBucket}|${telemetry.speedKmh < 3 ? 1 : 0}`;
    const aidsKey = `${telemetry.absLevel}${telemetry.absActive ? 1 : 0}|${telemetry.tcsLevel}${telemetry.tcsActive ? 1 : 0}|${telemetry.espLevel}${telemetry.espActive ? 1 : 0}`;

    if (
      speedInt === lastDrawnSpeed &&
      gearLabel === lastDrawnGear &&
      clusterKey === lastGripKey &&
      aidsKey === lastAidsKey &&
      telemetry.engineType === lastFaceType
    ) {
      return;
    }
    lastDrawnSpeed = speedInt;
    lastDrawnGear = gearLabel;
    lastGripKey = clusterKey;
    lastAidsKey = aidsKey;
    lastFaceType = telemetry.engineType;

    gaugeCtx.clearRect(0, 0, GAUGE_W, GAUGE_H);
    gaugeCtx.drawImage(staticGaugeBase, 0, 0);

    // Bottom-Left: Fuel / Battery % + Real-Time & Average Consumption
    const isElectric = telemetry.engineType === 'electric';
    const fuelPctClamped = Math.max(0, Math.min(100, telemetry.fuelLevelPct));
    const fuelColor =
      fuelPctClamped < 15 ? '#f43f5e' : isElectric ? '#34d399' : '#fbbf24';

    gaugeCtx.textAlign = 'left';
    gaugeCtx.textBaseline = 'middle';
    gaugeCtx.fillStyle = '#94a3b8';
    gaugeCtx.font = '700 12px "Chakra Petch", sans-serif';
    gaugeCtx.fillText(isElectric ? 'BATT' : 'CARB', 20, 208);

    gaugeCtx.fillStyle = fuelColor;
    gaugeCtx.font = '700 15px "JetBrains Mono", monospace';
    gaugeCtx.fillText(`${fuelPctInt}%`, 62, 208);

    gaugeCtx.fillStyle = '#cbd5e1';
    gaugeCtx.font = '600 11px "JetBrains Mono", monospace';
    gaugeCtx.fillText(
      `${telemetry.fuelRemainingUnits.toFixed(1)}${isElectric ? 'kWh' : 'L'}${telemetry.infiniteFuel ? '∞' : ''}`,
      106,
      208
    );

    // Fuel progress bar
    gaugeCtx.fillStyle = '#1e293b';
    gaugeCtx.fillRect(20, 224, 142, 10);
    gaugeCtx.fillStyle = fuelColor;
    gaugeCtx.fillRect(20, 224, Math.round(142 * (fuelPctClamped / 100)), 10);
    gaugeCtx.strokeStyle = '#334155';
    gaugeCtx.lineWidth = 1;
    gaugeCtx.strokeRect(20, 224, 142, 10);

    // Instant & Average consumption
    const instText = telemetry.engineStalled
      ? '0% VUOTO'
      : telemetry.speedKmh < 3
        ? `${telemetry.instantFuelRatePerHour.toFixed(1)} ${isElectric ? 'kW' : 'L/h'}`
        : isElectric && telemetry.instantConsumptionPer100Km < -0.2
          ? `RIG ${telemetry.instantConsumptionPer100Km.toFixed(1)}`
          : `${telemetry.instantConsumptionPer100Km.toFixed(1)} ${isElectric ? 'kWh' : 'L/100'}`;
    const avgText =
      avgConsumptionPer100Km !== null
        ? `${avgConsumptionPer100Km.toFixed(1)} ${isElectric ? 'kWh' : 'L/100'}`
        : `--.- ${isElectric ? 'kWh' : 'L/100'}`;

    gaugeCtx.fillStyle = '#94a3b8';
    gaugeCtx.font = '700 11px "Chakra Petch", sans-serif';
    gaugeCtx.fillText('IST', 176, 208);
    gaugeCtx.fillText('MED', 176, 232);

    gaugeCtx.textAlign = 'right';
    gaugeCtx.fillStyle =
      isElectric && telemetry.instantConsumptionPer100Km < -0.2 ? '#34d399' : '#e2e8f0';
    gaugeCtx.font = '700 13px "JetBrains Mono", monospace';
    gaugeCtx.fillText(instText, 340, 208);

    gaugeCtx.fillStyle = '#7dd3fc';
    gaugeCtx.fillText(avgText, 340, 232);

    // Center-Left: Micro-barra Turbo Boost (or Aspirated/EV compact badge)
    gaugeCtx.textAlign = 'center';
    gaugeCtx.textBaseline = 'middle';
    if (telemetry.hasTurbo) {
      const maxBoost = Math.max(0.5, telemetry.maxBoostBar || 1.4);
      const boostFrac = Math.max(0, Math.min(1, telemetry.boostBar / maxBoost));
      const boostCol =
        telemetry.boostBar > maxBoost * 0.78
          ? '#fbbf24'
          : telemetry.boostBar > 0.05
            ? '#38bdf8'
            : '#475569';

      gaugeCtx.fillStyle = '#94a3b8';
      gaugeCtx.font = '700 11px "Chakra Petch", sans-serif';
      gaugeCtx.fillText('BOOST', 401, 44);

      const barX = 389;
      const barY = 56;
      const barW = 24;
      const barH = 82;
      gaugeCtx.fillStyle = '#0f172a';
      gaugeCtx.fillRect(barX, barY, barW, barH);
      const fillH = Math.round(barH * boostFrac);
      if (fillH > 0) {
        gaugeCtx.fillStyle = boostCol;
        gaugeCtx.fillRect(barX + 2, barY + barH - fillH, barW - 4, fillH);
      }
      gaugeCtx.strokeStyle = '#334155';
      gaugeCtx.lineWidth = 1.5;
      gaugeCtx.strokeRect(barX, barY, barW, barH);

      gaugeCtx.fillStyle = telemetry.boostBar > 0.05 ? '#7dd3fc' : '#94a3b8';
      gaugeCtx.font = '700 12px "JetBrains Mono", monospace';
      gaugeCtx.fillText(
        `${telemetry.boostBar >= 0 ? '+' : ''}${telemetry.boostBar.toFixed(2)}`,
        401,
        152
      );
      gaugeCtx.fillStyle = '#64748b';
      gaugeCtx.font = '600 10px "Chakra Petch", sans-serif';
      gaugeCtx.fillText('BAR', 401, 166);
    } else {
      gaugeCtx.fillStyle = '#64748b';
      gaugeCtx.font = '700 11px "Chakra Petch", sans-serif';
      gaugeCtx.fillText(isElectric ? 'EV DRIVE' : 'ASPIRATO', 401, 92);
      gaugeCtx.fillStyle = isElectric ? '#34d399' : '#94a3b8';
      gaugeCtx.font = '700 13px "JetBrains Mono", monospace';
      gaugeCtx.fillText(
        isElectric ? `${Math.round(telemetry.electricPowerPct)}%` : `${telemetry.cylinders} CIL`,
        401,
        112
      );
    }

    // Center Top: Digital Speed Readout
    gaugeCtx.fillStyle = '#f8fafc';
    gaugeCtx.font = '700 58px "JetBrains Mono", monospace';
    gaugeCtx.textAlign = 'center';
    gaugeCtx.textBaseline = 'middle';
    gaugeCtx.fillText(String(speedInt), 522, 62);

    // Center Middle: Gear Box
    const boxW = 148;
    const boxH = 62;
    const boxX = 522 - boxW / 2;
    const boxY = 102;
    gaugeCtx.fillStyle = '#0f172a';
    gaugeCtx.fillRect(boxX, boxY, boxW, boxH);
    gaugeCtx.strokeStyle = gearLabel === 'R' ? '#fbbf24' : '#38bdf8';
    gaugeCtx.lineWidth = 3;
    gaugeCtx.strokeRect(boxX, boxY, boxW, boxH);

    gaugeCtx.fillStyle = '#94a3b8';
    gaugeCtx.font = '700 11px "Chakra Petch", sans-serif';
    gaugeCtx.fillText('MARCIA', 522, boxY + 13);

    gaugeCtx.fillStyle = gearLabel === 'R' ? '#fbbf24' : '#38bdf8';
    gaugeCtx.font = '700 36px "Chakra Petch", sans-serif';
    gaugeCtx.fillText(gearLabel, 522, boxY + 42);

    // Center-Right: Vehicle Damage / Integrity Mini-Monitor
    const dmgCol =
      dmg.overallHealthPct >= 88
        ? '#34d399'
        : dmg.overallHealthPct >= 65
          ? '#fbbf24'
          : '#f43f5e';
    const motCol =
      dmg.enginePowerPct >= 88
        ? '#34d399'
        : dmg.enginePowerPct >= 68
          ? '#fbbf24'
          : '#f43f5e';
    const suspCol =
      dmg.suspensionHealthPct >= 88
        ? '#34d399'
        : dmg.suspensionHealthPct >= 65
          ? '#fbbf24'
          : '#f43f5e';

    gaugeCtx.fillStyle = '#94a3b8';
    gaugeCtx.font = '700 11px "Chakra Petch", sans-serif';
    gaugeCtx.fillText('DANNI', 643, 44);

    gaugeCtx.fillStyle = dmg.enabled || dmg.overallHealthPct < 100 ? dmgCol : '#94a3b8';
    gaugeCtx.font = '700 18px "JetBrains Mono", monospace';
    gaugeCtx.fillText(`${dmg.overallHealthPct}%`, 643, 66);

    // Mini MOT & SOSP bars
    gaugeCtx.textAlign = 'left';
    gaugeCtx.fillStyle = '#94a3b8';
    gaugeCtx.font = '700 10px "JetBrains Mono", monospace';
    gaugeCtx.fillText('MOT', 609, 90);
    gaugeCtx.fillStyle = '#1e293b';
    gaugeCtx.fillRect(609, 98, 68, 7);
    gaugeCtx.fillStyle = motCol;
    gaugeCtx.fillRect(609, 98, Math.round(68 * (dmg.enginePowerPct / 100)), 7);

    gaugeCtx.fillStyle = '#94a3b8';
    gaugeCtx.fillText('SOSP', 609, 118);
    gaugeCtx.fillStyle = '#1e293b';
    gaugeCtx.fillRect(609, 126, 68, 7);
    gaugeCtx.fillStyle = suspCol;
    gaugeCtx.fillRect(609, 126, Math.round(68 * (dmg.suspensionHealthPct / 100)), 7);

    gaugeCtx.textAlign = 'center';
    if (dmg.puncturedWheels.length > 0) {
      gaugeCtx.fillStyle = '#f43f5e';
      gaugeCtx.font = '800 11px "JetBrains Mono", monospace';
      gaugeCtx.fillText(`FORATA ${dmg.puncturedWheels[0]}`, 643, 154);
    } else if (Math.abs(dmg.frontAlignmentPullDeg) >= 0.4) {
      gaugeCtx.fillStyle = '#fbbf24';
      gaugeCtx.font = '700 11px "JetBrains Mono", monospace';
      gaugeCtx.fillText('DERIVA STERZO', 643, 154);
    } else if (!dmg.enabled) {
      gaugeCtx.fillStyle = '#64748b';
      gaugeCtx.font = '700 11px "JetBrains Mono", monospace';
      gaugeCtx.fillText('DANNI OFF', 643, 154);
    } else {
      gaugeCtx.fillStyle = '#34d399';
      gaugeCtx.font = '700 11px "JetBrains Mono", monospace';
      gaugeCtx.fillText('OK', 643, 154);
    }

    // Center Bottom: 3 Electronic Aid Warning Lamps (ABS / TCS / ESP) above steering wheel arc
    drawAidLamp(370, 180, 96, 30, 'ABS', telemetry.absLevel, telemetry.absActive, '#fb923c');
    drawAidLamp(474, 180, 96, 30, 'TCS', telemetry.tcsLevel, telemetry.tcsActive, '#facc15');
    drawAidLamp(578, 180, 96, 30, 'ESP', telemetry.espLevel, telemetry.espActive, '#fbbf24');

    if (telemetry.engineStalled) {
      gaugeCtx.fillStyle = '#dc2626';
      gaugeCtx.fillRect(390, 220, 264, 24);
      gaugeCtx.fillStyle = '#ffffff';
      gaugeCtx.font = '700 13px "JetBrains Mono", monospace';
      gaugeCtx.fillText(
        telemetry.engineType === 'electric' ? 'BATTERIA 0% · RICARICA' : 'RISERVA 0% · RIFORNISCI',
        522,
        232
      );
    } else if (dmg.enabled && dmg.overallHealthPct < 65) {
      gaugeCtx.fillStyle = '#9f1239';
      gaugeCtx.fillRect(390, 220, 264, 24);
      gaugeCtx.fillStyle = '#fecdd3';
      gaugeCtx.font = '700 12px "JetBrains Mono", monospace';
      gaugeCtx.fillText('DANNI CRITICI · OFFICINA', 522, 232);
    }

    // Right: Dual-Feedback 4-Wheel Indicator
    const cx = 852;
    const cy = 128;

    gaugeCtx.strokeStyle = '#334155';
    gaugeCtx.lineWidth = 4;
    gaugeCtx.beginPath();
    gaugeCtx.moveTo(cx - 58, cy - 38);
    gaugeCtx.lineTo(cx + 58, cy - 38);
    gaugeCtx.moveTo(cx - 58, cy + 38);
    gaugeCtx.lineTo(cx + 58, cy + 38);
    gaugeCtx.moveTo(cx, cy - 38);
    gaugeCtx.lineTo(cx, cy + 38);
    gaugeCtx.stroke();

    const wheelBoxes: Array<{
      x: number;
      y: number;
      tag: string;
      state: 'grip' | 'limit' | 'slip';
      tempC: number;
      thermal: TireThermalState;
    }> = [
      { x: cx - 88, y: cy - 64, tag: 'AS', state: wFL.gripState, tempC: wFL.tireTempC, thermal: wFL.thermalState },
      { x: cx + 36, y: cy - 64, tag: 'AD', state: wFR.gripState, tempC: wFR.tireTempC, thermal: wFR.thermalState },
      { x: cx - 88, y: cy + 16, tag: 'PS', state: wRL.gripState, tempC: wRL.tireTempC, thermal: wRL.thermalState },
      { x: cx + 36, y: cy + 16, tag: 'PD', state: wRR.gripState, tempC: wRR.tireTempC, thermal: wRR.thermalState },
    ];

    for (const wb of wheelBoxes) {
      const thermalCol = getTireThermalHex(wb.thermal);
      const slipBorderCol = gripColor(wb.state);

      gaugeCtx.fillStyle = slipBorderCol;
      gaugeCtx.fillRect(wb.x - 4, wb.y - 4, 60, 56);

      gaugeCtx.fillStyle = '#070b12';
      gaugeCtx.fillRect(wb.x - 1, wb.y - 1, 54, 50);

      gaugeCtx.fillStyle = thermalCol;
      gaugeCtx.fillRect(wb.x + 2, wb.y + 2, 48, 44);

      gaugeCtx.fillStyle = '#060a10';
      gaugeCtx.font = '700 12px "JetBrains Mono", monospace';
      gaugeCtx.fillText(wb.tag, wb.x + 26, wb.y + 15);
      gaugeCtx.font = '700 14px "JetBrains Mono", monospace';
      gaugeCtx.fillText(`${wb.tempC}°`, wb.x + 26, wb.y + 34);
    }

    const rangeLabel = TIRE_THERMAL_WINDOWS[currentTireCompound].rangeLabel;
    gaugeCtx.fillStyle = '#cbd5e1';
    gaugeCtx.font = '600 13px "JetBrains Mono", monospace';
    gaugeCtx.fillText(rangeLabel, cx, 212);

    const fl = wFL.gripState;
    const fr = wFR.gripState;
    const rl = wRL.gripState;
    const rr = wRR.gripState;
    const worstState =
      fl === 'slip' || fr === 'slip' || rl === 'slip' || rr === 'slip'
        ? 'SLITTAMENTO'
        : fl === 'limit' || fr === 'limit' || rl === 'limit' || rr === 'limit'
          ? 'AL LIMITE'
          : 'GRIP OTTIMALE';
    gaugeCtx.fillStyle =
      worstState === 'SLITTAMENTO'
        ? '#f43f5e'
        : worstState === 'AL LIMITE'
          ? '#fbbf24'
          : '#10b981';
    gaugeCtx.font = '700 13px "Chakra Petch", sans-serif';
    gaugeCtx.fillText(worstState, cx, 236);

    if (gaugeUploadCtx && gaugeUploadCanvas) {
      gaugeUploadCtx.clearRect(0, 0, gaugeUploadCanvas.width, gaugeUploadCanvas.height);
      gaugeUploadCtx.drawImage(gaugeCanvas, 0, 0, gaugeUploadCanvas.width, gaugeUploadCanvas.height);
    }
    gaugeTex.needsUpdate = true;
  }

  let lastGaugeRedrawMs = 0;

  gaugeCtx.drawImage(staticGaugeBase, 0, 0);
  if (gaugeUploadCtx && gaugeUploadCanvas) {
    gaugeUploadCtx.clearRect(0, 0, gaugeUploadCanvas.width, gaugeUploadCanvas.height);
    gaugeUploadCtx.drawImage(gaugeCanvas, 0, 0, gaugeUploadCanvas.width, gaugeUploadCanvas.height);
  }
  gaugeTex.needsUpdate = true;

  const _tmpQuat = new THREE.Quaternion();
  const _yawQuat = new THREE.Quaternion();
  const _steerQuat = new THREE.Quaternion();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _chassisEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _chassisOffsetVec = new THREE.Vector3();
  const _shadowSlopeQuat = new THREE.Quaternion();
  const _shadowNormal = new THREE.Vector3();
  const _wheelFL = new THREE.Vector3();
  const _wheelFR = new THREE.Vector3();
  const _wheelRL = new THREE.Vector3();
  const _wheelRR = new THREE.Vector3();
  const _edgeFwd = new THREE.Vector3();
  const _edgeSide = new THREE.Vector3();

  function updateFromTelemetry(
    telemetry: VehicleTelemetry,
    isBraking: boolean,
    avgConsumptionPer100Km: number | null = null
  ): void {
    _chassisEuler.set(telemetry.pitchRad, telemetry.yawRad, telemetry.rollRad);
    _chassisOffsetVec
      .set(0, 0, telemetry.chassisCenterOffsetZ)
      .applyEuler(_chassisEuler);

    chassisGroup.position.set(
      telemetry.posX + _chassisOffsetVec.x,
      telemetry.posY + _chassisOffsetVec.y,
      telemetry.posZ + _chassisOffsetVec.z
    );
    chassisGroup.rotation.order = 'YXZ';
    chassisGroup.rotation.set(telemetry.pitchRad, telemetry.yawRad, telemetry.rollRad);

    steeringWheelGroup.rotation.z = -telemetry.steerWheelAngleRad;

    let gaugeNorm = 0;
    if (telemetry.engineType === 'electric') {
      const clampedPct = Math.max(-30, Math.min(100, telemetry.electricPowerPct));
      gaugeNorm = (clampedPct + 30) / 130;
    } else {
      gaugeNorm = Math.max(0, Math.min(1, telemetry.rpm / telemetry.tachMaxRpm));
    }
    rpmNeedlePivot.rotation.z = 2.26 - gaugeNorm * 4.52;

    if (isCockpitMode) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const minGaugeIntervalMs = isXboxBrowser ? XBOX_GAUGE_UPLOAD_INTERVAL_MS : 85;
      if (lastGaugeRedrawMs === 0 || nowMs - lastGaugeRedrawMs >= minGaugeIntervalMs) {
        lastGaugeRedrawMs = nowMs;
        redrawDigitalCluster(telemetry, avgConsumptionPer100Km);
      }
    }

    lastIsBraking = isBraking;
    brakeLightMaterial.emissiveIntensity =
      currentGraphicStyle === 'hot_wheels'
        ? isBraking
          ? 4.4
          : 1.45
        : isBraking
        ? 3.2
        : 0.35;
    refreshGlowSprites();

    _yawQuat.setFromAxisAngle(_upAxis, telemetry.yawRad);
    const rWheel = telemetry.wheelRadiusM || currentWheelRadius || 0.34;
    let lowestWheelBottomY = telemetry.posY - 0.5;

    const rightX = Math.cos(telemetry.yawRad);
    const rightZ = -Math.sin(telemetry.yawRad);

    for (const id of ALL_WHEEL_IDS) {
      wheelAssemblies[id].steerGroup.visible = false;
    }

    let wheelBottomSum = 0;
    let wheelCount = 0;
    let hasFL = false;
    let hasFR = false;
    let hasRL = false;
    let hasRR = false;

    for (const wt of telemetry.allWheels) {
      const asm = wheelAssemblies[wt.id];
      if (!asm) continue;
      asm.steerGroup.visible = true;

      const sideSign = wt.isLeft ? -1 : 1;
      asm.steerGroup.position.set(
        wt.worldX + rightX * sideSign * currentWidthOffset,
        wt.worldY,
        wt.worldZ + rightZ * sideSign * currentWidthOffset
      );
      _steerQuat.setFromAxisAngle(_upAxis, wt.steerAngleRad);
      _tmpQuat.copy(_yawQuat).multiply(_steerQuat);
      asm.steerGroup.quaternion.copy(_tmpQuat);

      asm.spinGroup.rotation.x = -wt.spinAngleRad;
      asm.strutMesh.scale.y = Math.max(0.55, 1.18 - wt.suspensionCompression * 0.65);

      const bottomY = wt.worldY - rWheel;
      wheelBottomSum += bottomY;
      wheelCount++;
      if (bottomY < lowestWheelBottomY) {
        lowestWheelBottomY = bottomY;
      }

      if (wt.id === 'FL') {
        _wheelFL.set(wt.worldX, bottomY, wt.worldZ);
        hasFL = true;
      } else if (wt.id === 'FR') {
        _wheelFR.set(wt.worldX, bottomY, wt.worldZ);
        hasFR = true;
      } else if (wt.id === 'RL') {
        _wheelRL.set(wt.worldX, bottomY, wt.worldZ);
        hasRL = true;
      } else if (wt.id === 'RR') {
        _wheelRR.set(wt.worldX, bottomY, wt.worldZ);
        hasRR = true;
      }
    }

    // Align contact shadow to the road slope defined by wheel contact patches so it never clips on hills
    const shadowY =
      wheelCount > 0 ? wheelBottomSum / wheelCount + 0.032 : Math.max(0.025, lowestWheelBottomY + 0.032);
    contactShadowMesh.position.set(
      telemetry.posX + _chassisOffsetVec.x,
      shadowY,
      telemetry.posZ + _chassisOffsetVec.z
    );
    if (hasFL && hasFR && hasRL && hasRR) {
      _edgeFwd.subVectors(_wheelFL, _wheelRL).add(_wheelFR).sub(_wheelRR).multiplyScalar(0.5);
      _edgeSide.subVectors(_wheelFR, _wheelFL).add(_wheelRR).sub(_wheelRL).multiplyScalar(0.5);
      _shadowNormal.crossVectors(_edgeSide, _edgeFwd);
      if (_shadowNormal.y < 0) _shadowNormal.negate();
      if (_shadowNormal.lengthSq() > 1e-6) {
        _shadowNormal.normalize();
        _shadowSlopeQuat.setFromUnitVectors(_upAxis, _shadowNormal);
        contactShadowMesh.quaternion.copy(_shadowSlopeQuat).multiply(_yawQuat);
      } else {
        contactShadowMesh.rotation.order = 'YXZ';
        contactShadowMesh.rotation.set(telemetry.pitchRad, telemetry.yawRad, telemetry.rollRad);
      }
    } else {
      contactShadowMesh.rotation.order = 'YXZ';
      contactShadowMesh.rotation.set(telemetry.pitchRad, telemetry.yawRad, telemetry.rollRad);
    }
  }

  let wiperPhase = 0;
  let wiperActive = false;
  let dropsAccumDt = 0;
  let glassWetAmount = 0;

  function updateEnvironmentVisuals(
    dt: number,
    weather: WeatherCondition,
    wiperMode: WiperMode,
    headlightsOn: boolean,
    nightFactor = 0
  ): void {
    const nf = Math.max(0, Math.min(1, nightFactor));
    lastHeadlightsOn = headlightsOn;
    lastNightFactor = nf;
    const isHW = currentGraphicStyle === 'hot_wheels';
    headlightMat.emissiveIntensity = isHW
      ? headlightsOn
        ? 4.2 + nf * 2.2
        : 2.0
      : headlightsOn
      ? 3.4 + nf * 2.2
      : 0.35;
    refreshGlowSprites();
    if (isCockpitMode) {
      cockpitFillLight.intensity = 0.85 + nf * 0.50;
    }
    headlightSpot.intensity = headlightsOn ? 30 + nf * 82 : 0;
    headlightSpot.distance = 105 + nf * 40;
    headlightWideSpot.intensity = headlightsOn ? 20 + nf * 52 : 0;
    headlightWideSpot.distance = 50 + nf * 18;
    beamMat.opacity = 0.09 + nf * 0.36;
    beamWideMat.opacity = 0.06 + nf * 0.26;
    beamL.visible = headlightsOn;
    beamR.visible = headlightsOn;
    beamWide.visible = headlightsOn;

    if (wiperMode !== 'off') {
      wiperActive = true;
      const cyclesPerSec = wiperMode === 'high' ? 1.85 : 0.95;
      wiperPhase = (wiperPhase + dt * cyclesPerSec) % 1;
    } else if (wiperActive) {
      wiperPhase += dt * 1.1;
      if (wiperPhase >= 1) {
        wiperPhase = 0;
        wiperActive = false;
      }
    }

    const sweep = wiperActive ? 0.5 * (1 - Math.cos(wiperPhase * Math.PI * 2)) : 0;
    const currentAngle = THREE.MathUtils.lerp(WIPER_REST_ANGLE, WIPER_TOP_ANGLE, sweep);
    wiperPivotL.rotation.z = currentAngle;
    wiperPivotR.rotation.z = currentAngle;

    const isRain = weather === 'light_rain' || weather === 'storm';
    const isSnow = weather === 'snow';
    const targetGlassWet = isRain ? (weather === 'storm' ? 1 : 0.6) : isSnow ? 0.55 : 0;

    if (targetGlassWet > glassWetAmount) {
      glassWetAmount = Math.min(targetGlassWet, glassWetAmount + dt * 0.45);
    } else {
      glassWetAmount = Math.max(targetGlassWet, glassWetAmount - dt * 0.25);
    }

    if (glassWetAmount <= 0.02 && !wiperActive) {
      dropsPlane.visible = false;
      return;
    }
    dropsPlane.visible = true;

    dropsAccumDt += dt;
    const minDropsInterval = isXboxBrowser ? XBOX_DROPS_UPLOAD_INTERVAL_SEC : 0.075;
    if (dropsAccumDt < minDropsInterval) return;
    const stepDt = dropsAccumDt;
    dropsAccumDt = 0;

    if (!isRain && !isSnow) {
      dropsCtx.save();
      dropsCtx.globalCompositeOperation = 'destination-out';
      dropsCtx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.35, stepDt * 1.5)})`;
      dropsCtx.fillRect(0, 0, DROPS_W, DROPS_H);
      dropsCtx.restore();
    } else {
      const dropsToSpawn = isRain ? (weather === 'storm' ? 28 : 12) : 14;
      for (let i = 0; i < dropsToSpawn; i++) {
        const dx = Math.random() * DROPS_W;
        const dy = Math.random() * DROPS_H;
        const r = isSnow ? 2.2 + Math.random() * 2.8 : 1.6 + Math.random() * 3.2;

        dropsCtx.fillStyle = isSnow
          ? `rgba(241, 245, 249, ${0.28 + Math.random() * 0.28})`
          : `rgba(186, 230, 253, ${0.22 + Math.random() * 0.24})`;
        dropsCtx.beginPath();
        if (isRain) {
          dropsCtx.ellipse(dx, dy, r * 0.72, r * 1.55, 0.08, 0, Math.PI * 2);
        } else {
          dropsCtx.arc(dx, dy, r, 0, Math.PI * 2);
        }
        dropsCtx.fill();
      }
    }

    if (wiperActive || wiperMode !== 'off') {
      dropsCtx.save();
      dropsCtx.globalCompositeOperation = 'destination-out';
      dropsCtx.lineCap = 'round';

      const clearBladeArc = (pivotWorldX: number) => {
        const cx = ((pivotWorldX / 1.32) + 0.5) * DROPS_W;
        const cy = (0.5 - (-0.385 / 0.82)) * DROPS_H;
        const bladeDir = -Math.PI / 2 - currentAngle;
        const innerR = (0.14 / 0.82) * DROPS_H;
        const outerR = (0.56 / 0.82) * DROPS_H;

        dropsCtx.strokeStyle = 'rgba(0, 0, 0, 0.94)';
        dropsCtx.lineWidth = 34;
        dropsCtx.beginPath();
        dropsCtx.moveTo(cx + Math.cos(bladeDir) * innerR, cy + Math.sin(bladeDir) * innerR);
        dropsCtx.lineTo(cx + Math.cos(bladeDir) * outerR, cy + Math.sin(bladeDir) * outerR);
        dropsCtx.stroke();
      };

      clearBladeArc(-0.46);
      clearBladeArc(0.10);
      dropsCtx.restore();
    }

    dropsTex.needsUpdate = true;
  }

  function dispose(): void {
    while (dynamicGeos.length > 0) {
      dynamicGeos.pop()?.dispose();
    }
    for (const g of wheelGeoDisposables) {
      g.dispose();
    }
    for (const id of ALL_WHEEL_IDS) {
      for (const child of wheelAssemblies[id].spinGroup.children) {
        const m = child as THREE.Mesh;
        m.geometry?.dispose();
      }
    }
    for (const item of persistentDisposables) {
      item.dispose();
    }
  }

  return {
    root,
    chassisGroup,
    cockpitCameraAnchor,
    steeringWheelGroup,
    rpmNeedlePivot,
    wheelAssemblies,
    brakeLightMaterial,
    contactShadowMesh,
    setCockpitView: (isCockpit: boolean) => {
      if (isCockpit && !isCockpitMode) {
        lastGaugeRedrawMs = 0;
      }
      isCockpitMode = isCockpit;
      cockpitInteriorGroup.visible = isCockpit;
      for (const m of f1HaloCenterMeshes) {
        m.visible = !isCockpit;
      }
      syncGlassAndCockpitForView();
    },
    setGraphicStyle,
    applySetup,
    updateFromTelemetry,
    updateEnvironmentVisuals,
    dispose,
  };
}
