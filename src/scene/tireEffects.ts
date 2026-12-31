import * as THREE from 'three';
import { type EnvironmentConfig } from '../physics/environment';
import { ALL_WHEEL_IDS, type AllWheelId, type VehicleTelemetry } from '../physics/vehiclePhysics';

import type { SurfaceLevel, SurfaceType } from '../physics/surfaces';

export const MAX_SKID_CONNECT_DIST_M = 1.2;
export const MAX_SKID_Y_JUMP_M = 0.35;
export const SKID_GROUND_OFFSET_M = 0.025;
export const MAX_SKID_SEGMENTS = 6400;

export interface WheelTrackMarkStyle {
  emit: boolean;
  r: number;
  g: number;
  b: number;
  alpha: number;
  minStepDistM: number;
  widthScale: number;
}

export function resolveWheelTrackMarkStyle(params: {
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  isBlackIce: boolean;
  surfaceWetness: number;
  isSnowingWeather: boolean;
  isRainingWeather: boolean;
  hasLoad: boolean;
  isMovingOrSpinning: boolean;
  slipExcess: number;
  frictionKw: number;
}): WheelTrackMarkStyle {
  const {
    surfaceType,
    surfaceLevel,
    isBlackIce,
    surfaceWetness,
    isSnowingWeather,
    isRainingWeather,
    hasLoad,
    isMovingOrSpinning,
    slipExcess,
    frictionKw,
  } = params;

  const noMark: WheelTrackMarkStyle = {
    emit: false,
    r: 0.05,
    g: 0.06,
    b: 0.08,
    alpha: 0,
    minStepDistM: 0.22,
    widthScale: 1.0,
  };

  if (!hasLoad || !isMovingOrSpinning || isBlackIce) return noMark;

  // Dry asphalt: black rubber marks ONLY on lockup, wheelspin, or strong drift
  const isDryAsphalt =
    surfaceType === 'dry_asphalt' && surfaceWetness < 0.25 && !isSnowingWeather;
  if (isDryAsphalt) {
    if (slipExcess >= 0.22 && frictionKw >= 3.2) {
      const powerIntensity = Math.min(1, (frictionKw - 3.2) / 18);
      const slipIntensity = Math.min(1, (slipExcess - 0.22) / 0.45);
      const intensity = Math.max(powerIntensity, slipIntensity);
      return {
        emit: true,
        r: 0.05,
        g: 0.06,
        b: 0.08,
        alpha: 0.46 + intensity * 0.42,
        minStepDistM: 0.22,
        widthScale: 1.0,
      };
    }
    return noMark;
  }

  const effectiveWet = Math.max(
    surfaceWetness,
    isRainingWeather ? 0.55 : 0
  );

  // Dirt / Mud: continuous matte dark earth tracks scaled dynamically by wetness/level
  if (surfaceType === 'dirt_mud') {
    const levelWet = surfaceLevel === 1 ? 0.15 : surfaceLevel === 2 ? 0.58 : 0.95;
    const wetness = Math.min(1, Math.max(levelWet, effectiveWet));
    const slipBoost = Math.min(1, slipExcess * 1.4);
    // Dry dusty earth -> wet brown -> deep near-cocoa mud
    const r = 0.30 - wetness * 0.19;
    const g = 0.21 - wetness * 0.14;
    const b = 0.13 - wetness * 0.09;
    const alpha = Math.min(0.84, 0.28 + wetness * 0.40 + slipBoost * 0.16);
    return {
      emit: true,
      r,
      g,
      b,
      alpha,
      minStepDistM: 0.26,
      widthScale: 1.04 + wetness * 0.10,
    };
  }

  // Grass: soil ruts emerging under crushed/torn turf (subtle dry Lv.1, clear brown Lv.2, deep mud Lv.3/rain)
  if (surfaceType === 'grass') {
    const levelWet = surfaceLevel === 1 ? 0.12 : surfaceLevel === 2 ? 0.56 : 0.92;
    const wetness = Math.min(1, Math.max(levelWet, effectiveWet));
    const slipBoost = Math.min(1, slipExcess * 1.3);
    if (wetness < 0.2 && slipExcess < 0.12) {
      // Barely hinted dry grass compression / faint soil trail
      return {
        emit: true,
        r: 0.28,
        g: 0.26,
        b: 0.14,
        alpha: 0.18 + slipBoost * 0.16,
        minStepDistM: 0.32,
        widthScale: 0.98,
      };
    }
    const r = 0.34 - wetness * 0.20;
    const g = 0.24 - wetness * 0.15;
    const b = 0.14 - wetness * 0.09;
    const alpha = Math.min(0.78, 0.24 + wetness * 0.38 + slipBoost * 0.16);
    return {
      emit: true,
      r,
      g,
      b,
      alpha,
      minStepDistM: 0.28,
      widthScale: 1.02 + wetness * 0.08,
    };
  }

  // Gravel: subtle packed/darkened tracks along loose aggregate
  if (surfaceType === 'gravel') {
    const levelLoose = surfaceLevel === 1 ? 0.25 : surfaceLevel === 2 ? 0.55 : 0.85;
    const wetness = Math.min(1, effectiveWet);
    const slipBoost = Math.min(1, slipExcess * 1.35);
    const r = 0.44 - wetness * 0.18 - levelLoose * 0.06;
    const g = 0.40 - wetness * 0.17 - levelLoose * 0.06;
    const b = 0.33 - wetness * 0.15 - levelLoose * 0.05;
    const alpha = Math.min(0.62, 0.16 + levelLoose * 0.18 + wetness * 0.12 + slipBoost * 0.18);
    return {
      emit: true,
      r,
      g,
      b,
      alpha,
      minStepDistM: 0.30,
      widthScale: 1.02,
    };
  }

  return noMark;
}

export interface TireEffectsRig {
  group: THREE.Group;
  update: (
    dt: number,
    telemetry: VehicleTelemetry,
    env: EnvironmentConfig,
    isPaused: boolean,
    getGroundHeightAt?: (x: number, z: number, yHint: number) => number
  ) => void;
  clear: () => void;
  dispose: () => void;
}

const MAX_PARTICLES = 260;

export function computeTireSkidGroundY(wheelWorldY: number, wheelRadiusM: number): number {
  return wheelWorldY - wheelRadiusM + SKID_GROUND_OFFSET_M;
}

export function computeTireParticleFloorY(wheelWorldY: number, wheelRadiusM: number): number {
  return wheelWorldY - wheelRadiusM + 0.015;
}

export function shouldConnectSkidPoints(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number
): boolean {
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(y0) ||
    !Number.isFinite(z0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(z1)
  ) {
    return false;
  }
  const distXZ = Math.hypot(x1 - x0, z1 - z0);
  if (distXZ < 0.16 || distXZ > MAX_SKID_CONNECT_DIST_M) return false;
  if (Math.abs(y1 - y0) > MAX_SKID_Y_JUMP_M) return false;
  return true;
}

function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.94)');
  grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.62)');
  grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTireEffectsRig(
  isSoftwareGl: boolean,
  isXboxBrowser = false
): TireEffectsRig {
  const group = new THREE.Group();

  // ---------------------------------------------------------------------------
  // 1. Lightweight Circular Buffer Asphalt Skidmarks (256 segments, 12s fade)
  // ---------------------------------------------------------------------------
  const skidPositions = new Float32Array(MAX_SKID_SEGMENTS * 4 * 3);
  const skidColors = new Float32Array(MAX_SKID_SEGMENTS * 4 * 4);
  const skidIndices = new Uint16Array(MAX_SKID_SEGMENTS * 6);

  for (let s = 0; s < MAX_SKID_SEGMENTS; s++) {
    const vBase = s * 4;
    const iBase = s * 6;
    skidIndices[iBase + 0] = vBase + 0;
    skidIndices[iBase + 1] = vBase + 1;
    skidIndices[iBase + 2] = vBase + 2;
    skidIndices[iBase + 3] = vBase + 1;
    skidIndices[iBase + 4] = vBase + 3;
    skidIndices[iBase + 5] = vBase + 2;
  }

  const skidGeo = new THREE.BufferGeometry();
  const skidPosAttr = new THREE.BufferAttribute(skidPositions, 3);
  skidPosAttr.setUsage(THREE.DynamicDrawUsage);
  const skidColAttr = new THREE.BufferAttribute(skidColors, 4);
  skidColAttr.setUsage(THREE.DynamicDrawUsage);

  skidGeo.setAttribute('position', skidPosAttr);
  skidGeo.setAttribute('color', skidColAttr);
  skidGeo.setIndex(new THREE.BufferAttribute(skidIndices, 1));

  const skidMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
  });

  const skidMesh = new THREE.Mesh(skidGeo, skidMat);
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 3;
  group.add(skidMesh);

  let skidHead = 0;

  const prevWheelTrack: Record<
    AllWheelId,
    { active: boolean; x: number; y: number; z: number; lastStampTime: number }
  > = {
    FL: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    FR: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    F2L: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    F2R: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    RL: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    RR: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    R2L: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
    R2R: { active: false, x: 0, y: 0, z: 0, lastStampTime: -10 },
  };
  const prevCarPos = { init: false, x: 0, y: 0, z: 0 };

  // ---------------------------------------------------------------------------
  // 2. Lightweight Tire Particles (Smoke / Water Spray / Dirt & Mud / Snow / Grass)
  // ---------------------------------------------------------------------------
  const particleCount = isXboxBrowser ? 64 : isSoftwareGl ? 160 : MAX_PARTICLES;
  const pPos = new Float32Array(particleCount * 3);
  const pSize = new Float32Array(particleCount);
  const pColor = new Float32Array(particleCount * 4);
  const pColorRgb = isXboxBrowser ? new Float32Array(particleCount * 3) : null;

  if (isXboxBrowser) {
    for (let i = 0; i < particleCount; i++) {
      pPos[i * 3 + 1] = -1000;
    }
  }

  const pVx = new Float32Array(particleCount);
  const pVy = new Float32Array(particleCount);
  const pVz = new Float32Array(particleCount);
  const pMinY = new Float32Array(particleCount);
  const pGravity = new Float32Array(particleCount);
  const pAge = new Float32Array(particleCount);
  const pLife = new Float32Array(particleCount);
  const pStartSize = new Float32Array(particleCount);
  const pEndSize = new Float32Array(particleCount);
  const pR = new Float32Array(particleCount);
  const pG = new Float32Array(particleCount);
  const pB = new Float32Array(particleCount);
  const pBaseA = new Float32Array(particleCount);
  const pAlive = new Uint8Array(particleCount);
  let particleHead = 0;

  const puffTex = createSmokePuffTexture();

  const particleGeo = new THREE.BufferGeometry();
  const pPosAttr = new THREE.BufferAttribute(pPos, 3);
  pPosAttr.setUsage(THREE.DynamicDrawUsage);
  const pSizeAttr = new THREE.BufferAttribute(pSize, 1);
  pSizeAttr.setUsage(THREE.DynamicDrawUsage);
  const pColAttr = new THREE.BufferAttribute(pColor, 4);
  pColAttr.setUsage(THREE.DynamicDrawUsage);
  const pColRgbAttr = pColorRgb ? new THREE.BufferAttribute(pColorRgb, 3) : null;
  if (pColRgbAttr) {
    pColRgbAttr.setUsage(THREE.DynamicDrawUsage);
  }

  particleGeo.setAttribute('position', pPosAttr);
  let particleMat: THREE.Material;
  if (isXboxBrowser && pColRgbAttr) {
    // Built-in PointsMaterial avoids custom ShaderMaterial gl_PointCoord/discard emulation on Xbox ANGLE/D3D11
    particleGeo.setAttribute('color', pColRgbAttr);
    particleMat = new THREE.PointsMaterial({
      size: 0.9,
      map: puffTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      sizeAttenuation: true,
    });
  } else {
    particleGeo.setAttribute('aSize', pSizeAttr);
    particleGeo.setAttribute('aColor', pColAttr);
    particleMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: puffTex },
        uScale: { value: 420.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec4 aColor;
        varying vec4 vColor;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (uScale / max(1.0, -mvPosition.z)), 1.0, 96.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec4 vColor;
        void main() {
          if (vColor.a <= 0.005) discard;
          vec4 texel = texture2D(uMap, gl_PointCoord);
          float alpha = texel.a * vColor.a;
          if (alpha <= 0.004) discard;
          gl_FragColor = vec4(vColor.rgb * texel.rgb, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  particlePoints.renderOrder = 5;
  group.add(particlePoints);

  let simTime = 0;
  let emitAccum = 0;

  function clear(): void {
    skidPositions.fill(0);
    skidColors.fill(0);
    skidHead = 0;
    skidPosAttr.needsUpdate = true;
    skidColAttr.needsUpdate = true;

    for (const id of ALL_WHEEL_IDS) {
      prevWheelTrack[id].active = false;
      prevWheelTrack[id].lastStampTime = -10;
    }
    prevCarPos.init = false;

    pAlive.fill(0);
    pSize.fill(0);
    pColor.fill(0);
    if (pColorRgb && pColRgbAttr) {
      pColorRgb.fill(0);
      for (let i = 0; i < particleCount; i++) {
        pPos[i * 3 + 1] = -1000;
      }
      pPosAttr.needsUpdate = true;
      pColRgbAttr.needsUpdate = true;
    } else {
      pSizeAttr.needsUpdate = true;
      pColAttr.needsUpdate = true;
    }
    pMinY.fill(0);
    particleHead = 0;
  }

  function spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startSize: number,
    endSize: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
    gravity = 1.15,
    floorY = y - 0.05
  ): void {
    const i = particleHead;
    particleHead = (particleHead + 1) % particleCount;

    pAlive[i] = 1;
    pAge[i] = 0;
    pLife[i] = life;
    pPos[i * 3 + 0] = x;
    pPos[i * 3 + 1] = y;
    pPos[i * 3 + 2] = z;
    pVx[i] = vx;
    pVy[i] = vy;
    pVz[i] = vz;
    pMinY[i] = floorY;
    pGravity[i] = gravity;
    pStartSize[i] = startSize;
    pEndSize[i] = endSize;
    pR[i] = r;
    pG[i] = g;
    pB[i] = b;
    pBaseA[i] = alpha;

    pSize[i] = startSize;
    pColor[i * 4 + 0] = r;
    pColor[i * 4 + 1] = g;
    pColor[i * 4 + 2] = b;
    pColor[i * 4 + 3] = alpha;
    if (pColorRgb) {
      pColorRgb[i * 3 + 0] = r;
      pColorRgb[i * 3 + 1] = g;
      pColorRgb[i * 3 + 2] = b;
    }
  }

  function emitSkidSegment(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    halfWidth: number,
    r: number,
    g: number,
    b: number,
    alpha: number
  ): boolean {
    if (!shouldConnectSkidPoints(x0, y0, z0, x1, y1, z1)) return false;
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.16 || len > MAX_SKID_CONNECT_DIST_M) return false;

    const nx = -dz / len;
    const nz = dx / len;

    const s = skidHead;
    skidHead = (skidHead + 1) % MAX_SKID_SEGMENTS;

    const vBase = s * 12;
    skidPositions[vBase + 0] = x0 - nx * halfWidth;
    skidPositions[vBase + 1] = y0;
    skidPositions[vBase + 2] = z0 - nz * halfWidth;

    skidPositions[vBase + 3] = x0 + nx * halfWidth;
    skidPositions[vBase + 4] = y0;
    skidPositions[vBase + 5] = z0 + nz * halfWidth;

    skidPositions[vBase + 6] = x1 - nx * halfWidth;
    skidPositions[vBase + 7] = y1;
    skidPositions[vBase + 8] = z1 - nz * halfWidth;

    skidPositions[vBase + 9] = x1 + nx * halfWidth;
    skidPositions[vBase + 10] = y1;
    skidPositions[vBase + 11] = z1 + nz * halfWidth;

    const cBase = s * 16;
    for (let k = 0; k < 4; k++) {
      skidColors[cBase + k * 4 + 0] = r;
      skidColors[cBase + k * 4 + 1] = g;
      skidColors[cBase + k * 4 + 2] = b;
      skidColors[cBase + k * 4 + 3] = alpha;
    }

    return true;
  }

  function update(
    dt: number,
    telemetry: VehicleTelemetry,
    env: EnvironmentConfig,
    isPaused: boolean,
    getGroundHeightAt?: (x: number, z: number, yHint: number) => number
  ): void {
    simTime += dt;
    const rWheel = telemetry.wheelRadiusM || 0.34;
    const halfTireW = Math.max(0.08, (telemetry.wheelWidthM || 0.24) * 0.46);
    const speedMs = telemetry.speedMs;

    let skidPosDirty = false;
    let skidColDirty = false;

    // 1. Marks are persistent for the full session (circular buffer overwrites oldest after 6,400 segments)
    // Emit new tire marks & surface-specific particles
    if (!isPaused) {
      const carJumpXZ = prevCarPos.init
        ? Math.hypot(telemetry.posX - prevCarPos.x, telemetry.posZ - prevCarPos.z)
        : 0;
      const carJumpY = prevCarPos.init ? Math.abs(telemetry.posY - prevCarPos.y) : 0;
      if (!prevCarPos.init || carJumpXZ > 2.5 || carJumpY > 1.5) {
        for (const id of ALL_WHEEL_IDS) {
          prevWheelTrack[id].active = false;
        }
      }
      prevCarPos.init = true;
      prevCarPos.x = telemetry.posX;
      prevCarPos.y = telemetry.posY;
      prevCarPos.z = telemetry.posZ;

      const fwdX = -Math.sin(telemetry.yawRad);
      const fwdZ = -Math.cos(telemetry.yawRad);
      const rightX = Math.cos(telemetry.yawRad);
      const rightZ = -Math.sin(telemetry.yawRad);
      emitAccum += dt;
      const shouldEmitParticles = emitAccum >= 0.022;
      if (shouldEmitParticles) {
        emitAccum = 0;
      }

      const isSnowingWeather = env.weather === 'snow';
      const isRainingWeather = env.weather === 'light_rain' || env.weather === 'storm';

      for (const w of telemetry.allWheels) {
        const tracker = prevWheelTrack[w.id];
        const wheelLinearSpeed = Math.abs(w.omegaRadS * rWheel);
        const speedDelta = Math.abs(wheelLinearSpeed - speedMs);
        const isMovingOrSpinning = speedMs > 1.0 || wheelLinearSpeed > 2.5;
        const hasLoad = w.verticalLoadKg > 45;

        const slipAngleRad = Math.min(1.2, (w.slipAngleDeg * Math.PI) / 180);
        const slipExcess = Math.max(w.slipRatio, Math.abs(Math.tan(slipAngleRad)));
        const frictionKw = w.frictionPowerWatts / 1000;

        const isDryAsphalt =
          w.surfaceType === 'dry_asphalt' &&
          !w.isBlackIce &&
          telemetry.surfaceWetness < 0.25 &&
          !isSnowingWeather;
        const isWetAsphalt =
          !w.isBlackIce &&
          (w.surfaceType === 'wet_asphalt' ||
            (w.surfaceType === 'dry_asphalt' &&
              (telemetry.surfaceWetness >= 0.25 || isRainingWeather)));

        const fallbackGroundY = w.worldY - rWheel;
        const sampledGroundY = getGroundHeightAt
          ? getGroundHeightAt(w.worldX, w.worldZ, fallbackGroundY)
          : fallbackGroundY;
        const exactRoadFloorY = Number.isFinite(sampledGroundY) ? sampledGroundY : fallbackGroundY;

        // Tire track mark rules:
        // - Dry asphalt: black rubber marks ONLY on lockup, wheelspin, or strong drift
        // - Dirt/Mud: continuous matte dark earth tracks scaled by wetness/level
        // - Grass: continuous soil ruts emerging beneath crushed turf
        // - Gravel: packed/darkened aggregate tracks
        const markStyle = resolveWheelTrackMarkStyle({
          surfaceType: w.surfaceType,
          surfaceLevel: w.surfaceLevel,
          isBlackIce: w.isBlackIce,
          surfaceWetness: telemetry.surfaceWetness,
          isSnowingWeather,
          isRainingWeather,
          hasLoad,
          isMovingOrSpinning,
          slipExcess,
          frictionKw,
        });

        if (markStyle.emit) {
          const groundY = exactRoadFloorY + SKID_GROUND_OFFSET_M;
          const markHalfW = halfTireW * markStyle.widthScale;

          if (!tracker.active) {
            tracker.active = true;
            tracker.x = w.worldX;
            tracker.y = groundY;
            tracker.z = w.worldZ;
          } else {
            const dist = Math.hypot(w.worldX - tracker.x, w.worldZ - tracker.z);
            const dy = Math.abs(groundY - tracker.y);
            if (dist > MAX_SKID_CONNECT_DIST_M || dy > MAX_SKID_Y_JUMP_M) {
              // Never bridge distant samples or vertical jumps: re-anchor cleanly
              tracker.x = w.worldX;
              tracker.y = groundY;
              tracker.z = w.worldZ;
            } else if (dist >= markStyle.minStepDistM) {
              if (
                emitSkidSegment(
                  tracker.x,
                  tracker.y,
                  tracker.z,
                  w.worldX,
                  groundY,
                  w.worldZ,
                  markHalfW,
                  markStyle.r,
                  markStyle.g,
                  markStyle.b,
                  markStyle.alpha
                )
              ) {
                skidPosDirty = true;
                skidColDirty = true;
                tracker.lastStampTime = simTime;
              }
              tracker.x = w.worldX;
              tracker.y = groundY;
              tracker.z = w.worldZ;
            } else if (wheelLinearSpeed > 3.5 && simTime - tracker.lastStampTime >= 0.14) {
              // Localized standstill burnout/spin patch along tire heading (no cross-gap bridging)
              const stampHalfL = 0.20;
              const sx0 = w.worldX - fwdX * stampHalfL;
              const sz0 = w.worldZ - fwdZ * stampHalfL;
              const sx1 = w.worldX + fwdX * stampHalfL;
              const sz1 = w.worldZ + fwdZ * stampHalfL;
              const sy0 =
                (getGroundHeightAt ? getGroundHeightAt(sx0, sz0, exactRoadFloorY) : exactRoadFloorY) +
                SKID_GROUND_OFFSET_M;
              const sy1 =
                (getGroundHeightAt ? getGroundHeightAt(sx1, sz1, exactRoadFloorY) : exactRoadFloorY) +
                SKID_GROUND_OFFSET_M;
              if (
                emitSkidSegment(
                  sx0,
                  sy0,
                  sz0,
                  sx1,
                  sy1,
                  sz1,
                  markHalfW,
                  markStyle.r,
                  markStyle.g,
                  markStyle.b,
                  markStyle.alpha
                )
              ) {
                skidPosDirty = true;
                skidColDirty = true;
                tracker.lastStampTime = simTime;
              }
            }
          }
        } else {
          tracker.active = false;
        }

        // Particle emission strictly governed by dry asphalt + tread flash temperature (works even when core carcass is 50-60C!)
        const surfaceTempC = w.tireSurfaceTempC ?? w.tireTempC;
        const flashHot = surfaceTempC >= 82 || frictionKw >= 10.0;
        const emitDrySmoke =
          hasLoad &&
          isMovingOrSpinning &&
          isDryAsphalt &&
          !w.isBlackIce &&
          slipExcess >= 0.24 &&
          frictionKw >= 4.0 &&
          flashHot;

        // Wet spray activates even when driving straight (> 2.2 m/s) and scales with level + speed
        const wetLevel =
          w.surfaceType === 'wet_asphalt'
            ? w.surfaceLevel
            : env.weather === 'storm'
              ? 3
              : telemetry.surfaceWetness > 0.65
                ? 3
                : telemetry.surfaceWetness > 0.38
                  ? 2
                  : 1;
        const wetFactor = Math.max(
          w.surfaceType === 'wet_asphalt' ? 0.35 + (wetLevel - 1) * 0.32 : 0,
          telemetry.surfaceWetness
        );
        const emitWetSpray =
          hasLoad &&
          isWetAsphalt &&
          (speedMs > 2.2 || wheelLinearSpeed > 3.5);

        const emitDirtMud =
          hasLoad &&
          w.surfaceType === 'dirt_mud' &&
          (speedMs > 2.0 || wheelLinearSpeed > 2.8);

        const emitGravel =
          hasLoad &&
          w.surfaceType === 'gravel' &&
          (speedMs > 2.0 || wheelLinearSpeed > 2.8);

        const emitGrassFlecks =
          hasLoad &&
          w.surfaceType === 'grass' &&
          (speedMs > 2.2 || wheelLinearSpeed > 3.2);

        const isSnowLayer =
          (w.surfaceType === 'snow_ice' && w.surfaceLevel < 3) ||
          (isSnowingWeather &&
            telemetry.surfaceWetness > 0.12 &&
            w.surfaceType !== 'snow_ice');
        const emitSnowPowder =
          hasLoad &&
          !w.isBlackIce &&
          isSnowLayer &&
          (w.surfaceType === 'snow_ice' && w.surfaceLevel === 2
            ? wheelLinearSpeed > 5.0 && slipExcess >= 0.24
            : speedMs > 3.0 || (wheelLinearSpeed > 4.2 && slipExcess >= 0.14));

        const emitWaterSplash =
          telemetry.waterSplashIntensity > 0.04 &&
          (speedMs > 1.2 || wheelLinearSpeed > 2.2);

        if (
          shouldEmitParticles &&
          (emitWaterSplash ||
            emitDrySmoke ||
            emitWetSpray ||
            emitDirtMud ||
            emitGravel ||
            emitGrassFlecks ||
            emitSnowPowder)
        ) {
          const floorY = exactRoadFloorY + 0.015;
          const contactY = exactRoadFloorY + 0.07;
          const behindDist = rWheel * 0.72;
          const lateralJitter = (Math.random() - 0.5) * 0.16;
          const spawnX = w.worldX - fwdX * behindDist + rightX * lateralJitter;
          const spawnZ = w.worldZ - fwdZ * behindDist + rightZ * lateralJitter;

          const kickBack = Math.max(1.8, Math.min(11.0, speedMs * 0.36 + speedDelta * 0.38));
          const vx = -fwdX * kickBack + (Math.random() - 0.5) * 1.3;
          const vz = -fwdZ * kickBack + (Math.random() - 0.5) * 1.3;

          if (emitWaterSplash) {
            const splashAmt = telemetry.waterSplashIntensity;
            const sideSign = w.isLeft ? -1 : 1;
            const burst = !isSoftwareGl ? 2 : 1;
            for (let b = 0; b < burst; b++) {
              const outVel = (1.6 + splashAmt * 3.4) * sideSign;
              spawnParticle(
                w.worldX + rightX * sideSign * 0.25 + (Math.random() - 0.5) * 0.28,
                contactY + 0.06,
                w.worldZ + rightZ * sideSign * 0.25 + (Math.random() - 0.5) * 0.28,
                rightX * outVel - fwdX * (1.0 + speedMs * 0.18) + (Math.random() - 0.5) * 1.4,
                2.0 + splashAmt * 3.6 + Math.random() * 1.5,
                rightZ * outVel - fwdZ * (1.0 + speedMs * 0.18) + (Math.random() - 0.5) * 1.4,
                0.45 + splashAmt * 0.28,
                0.32 + splashAmt * 0.26,
                1.05 + splashAmt * 0.95,
                0.86,
                0.95,
                1.0,
                Math.min(0.66, 0.28 + splashAmt * 0.38),
                7.2,
                floorY
              );
            }
          } else if (emitWetSpray) {
            // Speed & wetness-scaled water wake behind every tire (tall dense mist > 80 km/h on Lv.3)
            const speedFrac = Math.min(1, Math.max(0, (speedMs - 2.2) / 26.0));
            const highSpeedBoost = speedMs > 22.2 ? Math.min(1, (speedMs - 22.2) / 10.0) : 0;
            const levelScale = wetLevel === 3 ? 1.0 : wetLevel === 2 ? 0.65 : 0.36;
            const burstCount =
              !isSoftwareGl && ((wetLevel === 3 && speedMs > 16) || (wetLevel === 2 && speedMs > 22))
                ? 2
                : 1;

            for (let b = 0; b < burstCount; b++) {
              const jx = spawnX + (Math.random() - 0.5) * 0.14;
              const jz = spawnZ + (Math.random() - 0.5) * 0.14;
              const vy =
                0.55 +
                speedFrac * (1.25 + levelScale * 1.45) +
                highSpeedBoost * levelScale * 0.8 +
                Math.random() * 0.7;
              const startSize = 0.20 + levelScale * 0.14 + speedFrac * 0.12;
              const endSize = 0.58 + speedFrac * (0.65 + levelScale * 0.78) + highSpeedBoost * 0.35;
              const alpha = Math.min(
                0.52,
                (0.11 + speedFrac * 0.24 * wetFactor + w.aquaplaningLoss * 0.16) *
                  (0.65 + levelScale * 0.48)
              );
              spawnParticle(
                jx,
                contactY + 0.04,
                jz,
                vx * (0.9 + b * 0.18) + (Math.random() - 0.5) * 0.9,
                vy,
                vz * (0.9 + b * 0.18) + (Math.random() - 0.5) * 0.9,
                0.34 + speedFrac * 0.26 + levelScale * 0.10,
                startSize,
                endSize,
                0.84,
                0.92,
                0.99,
                alpha,
                wetLevel === 3 ? 2.4 : 3.6,
                floorY
              );
            }
          } else if (emitDrySmoke) {
            // Dense white tire smoke driven by tread flash temperature & dissipated thermal power
            const surfTempBoost = Math.max(0, ((w.tireSurfaceTempC ?? w.tireTempC) - 82) / 55);
            const smokeIntensity = Math.min(1, Math.max((frictionKw - 4.0) / 24, surfTempBoost * 0.9));
            const smokeBursts = !isSoftwareGl && smokeIntensity > 0.45 ? 2 : 1;
            for (let b = 0; b < smokeBursts; b++) {
              const jx = spawnX + (Math.random() - 0.5) * 0.18;
              const jz = spawnZ + (Math.random() - 0.5) * 0.18;
              spawnParticle(
                jx,
                contactY + 0.03,
                jz,
                vx * 0.42 + (Math.random() - 0.5) * 0.6,
                0.72 + Math.random() * 0.85,
                vz * 0.42 + (Math.random() - 0.5) * 0.6,
                0.88 + Math.random() * 0.45,
                0.34 + smokeIntensity * 0.12,
                1.48 + smokeIntensity * 0.72,
                0.94,
                0.95,
                0.97,
                Math.min(0.60, 0.26 + smokeIntensity * 0.32),
                0.14,
                floorY
              );
            }
          } else if (emitDirtMud) {
            const spinFactor = Math.min(1, Math.max(slipExcess * 1.15, speedDelta / 8));
            const speedFactor = Math.min(1, speedMs / 22);
            const intensity = Math.min(1, Math.max(speedFactor * 0.8, spinFactor));

            if (w.surfaceLevel === 1) {
              // Compact dry dirt: pale beige dust cloud hanging behind wheels
              spawnParticle(
                spawnX,
                contactY,
                spawnZ,
                vx * 0.65,
                0.75 + Math.random() * 0.85 + intensity * 0.45,
                vz * 0.65,
                0.56 + Math.random() * 0.30,
                0.28,
                1.05 + intensity * 0.45,
                0.76,
                0.67,
                0.54,
                Math.min(0.38, 0.14 + intensity * 0.22),
                1.0,
                floorY
              );
            } else {
              // Loose dirt (Lv.2) & deep mud (Lv.3): dark ballistic mud clods / splatters
              const isDeepMud = w.surfaceLevel === 3;
              const clodCount = !isSoftwareGl && (spinFactor > 0.28 || speedMs > 10) ? 2 : 1;
              for (let c = 0; c < clodCount; c++) {
                const jx = spawnX + (Math.random() - 0.5) * 0.18;
                const jz = spawnZ + (Math.random() - 0.5) * 0.18;
                spawnParticle(
                  jx,
                  contactY,
                  jz,
                  vx * (0.95 + Math.random() * 0.35) + (Math.random() - 0.5) * 1.8,
                  1.55 + intensity * 2.1 + Math.random() * 1.25,
                  vz * (0.95 + Math.random() * 0.35) + (Math.random() - 0.5) * 1.8,
                  0.36 + Math.random() * 0.22,
                  isDeepMud ? 0.16 : 0.19,
                  isDeepMud ? 0.30 + intensity * 0.12 : 0.44 + intensity * 0.16,
                  isDeepMud ? 0.21 : 0.34,
                  isDeepMud ? 0.14 : 0.24,
                  isDeepMud ? 0.08 : 0.14,
                  Math.min(0.68, 0.36 + intensity * 0.30),
                  9.4,
                  floorY
                );
              }
            }
          } else if (emitGravel) {
            const spinFactor = Math.min(1, Math.max(slipExcess * 1.15, speedDelta / 8));
            const speedFactor = Math.min(1, speedMs / 24);
            const intensity = Math.min(1, Math.max(speedFactor * 0.85, spinFactor));
            const dampFactor = Math.max(0.25, 1 - telemetry.surfaceWetness * 0.65);

            // Pale dust plume scaled by gravel level (Lv.1 light, Lv.2-3 prominent unless soaked)
            const dustAlpha =
              (w.surfaceLevel === 1 ? 0.22 : w.surfaceLevel === 2 ? 0.38 : 0.34) *
              dampFactor *
              (0.45 + intensity * 0.65);
            spawnParticle(
              spawnX,
              contactY,
              spawnZ,
              vx * 0.62 + (Math.random() - 0.5) * 0.9,
              0.55 + Math.random() * 0.72 + intensity * (w.surfaceLevel === 2 ? 0.72 : 0.45),
              vz * 0.62 + (Math.random() - 0.5) * 0.9,
              w.surfaceLevel === 1 ? 0.48 + Math.random() * 0.24 : 0.72 + Math.random() * 0.35,
              0.26,
              (w.surfaceLevel === 1 ? 0.92 : 1.48) + intensity * 0.62,
              0.83,
              0.78,
              0.68,
              Math.min(0.46, dustAlpha),
              0.65,
              floorY
            );

            // Lv.3 coarse loose gravel (or aggressive slip on Lv.2): kicked-up pebbles/stones
            if (w.surfaceLevel === 3 || (w.surfaceLevel === 2 && spinFactor > 0.35)) {
              const pebbleCount = !isSoftwareGl && w.surfaceLevel === 3 && intensity > 0.32 ? 2 : 1;
              for (let p = 0; p < pebbleCount; p++) {
                const isLightStone = Math.random() > 0.45;
                spawnParticle(
                  spawnX + (Math.random() - 0.5) * 0.20,
                  contactY + 0.02,
                  spawnZ + (Math.random() - 0.5) * 0.20,
                  vx * (1.05 + Math.random() * 0.35) + (Math.random() - 0.5) * 2.1,
                  1.45 + intensity * 2.3 + Math.random() * 1.4,
                  vz * (1.05 + Math.random() * 0.35) + (Math.random() - 0.5) * 2.1,
                  0.32 + Math.random() * 0.20,
                  0.10 + Math.random() * 0.05,
                  0.14 + Math.random() * 0.06,
                  isLightStone ? 0.64 : 0.40,
                  isLightStone ? 0.60 : 0.38,
                  isLightStone ? 0.53 : 0.35,
                  Math.min(0.82, 0.52 + intensity * 0.30),
                  9.8,
                  floorY
                );
              }
            }
          } else if (emitGrassFlecks) {
            // Grass blades & soil flecks (darker & muddier when wet Lv.2-3)
            const isWetGrass = w.surfaceLevel >= 2 || telemetry.surfaceWetness > 0.35;
            const intensity = Math.min(1, Math.max(slipExcess, speedMs / 20));
            const isSoilFleck = Math.random() < (isWetGrass ? 0.52 : 0.32);
            const r = isSoilFleck ? (isWetGrass ? 0.24 : 0.42) : (isWetGrass ? 0.20 : 0.32);
            const g = isSoilFleck ? (isWetGrass ? 0.18 : 0.33) : (isWetGrass ? 0.38 : 0.56);
            const b = isSoilFleck ? (isWetGrass ? 0.11 : 0.20) : (isWetGrass ? 0.14 : 0.21);
            spawnParticle(
              spawnX,
              contactY,
              spawnZ,
              vx * 0.9 + (Math.random() - 0.5) * 1.6,
              1.35 + intensity * 1.6 + Math.random() * 0.9,
              vz * 0.9 + (Math.random() - 0.5) * 1.6,
              0.38 + Math.random() * 0.20,
              0.16,
              0.34 + intensity * 0.14,
              r,
              g,
              b,
              Math.min(0.58, 0.26 + intensity * 0.26),
              8.2,
              floorY
            );
          } else if (emitSnowPowder) {
            // Crisp powdery white snow plume on compacted snow & snowfall
            const snowIntensity = Math.min(1, Math.max(slipExcess, speedMs / 22));
            spawnParticle(
              spawnX,
              contactY,
              spawnZ,
              vx * 0.78,
              0.9 + snowIntensity * 1.15 + Math.random() * 0.75,
              vz * 0.78,
              0.42 + Math.random() * 0.24,
              0.22,
              0.78 + snowIntensity * 0.36,
              0.94,
              0.97,
              1.0,
              Math.min(0.45, 0.18 + snowIntensity * 0.24),
              3.1,
              floorY
            );
          }
        }
      }
      // Engine / radiator damage hood smoke (light gray rising plume)
      if (
        shouldEmitParticles &&
        telemetry.damage?.enabled &&
        telemetry.damage.enginePowerPct < 88
      ) {
        const dmgSev = Math.min(1, (88 - telemetry.damage.enginePowerPct) / 36);
        const wFL = telemetry.wheels.FL;
        const wFR = telemetry.wheels.FR;
        const hoodX = 0.5 * (wFL.worldX + wFR.worldX) + fwdX * 0.25 + (Math.random() - 0.5) * 0.28;
        const hoodY = 0.5 * (wFL.worldY + wFR.worldY) + rWheel * 0.72;
        const hoodZ = 0.5 * (wFL.worldZ + wFR.worldZ) + fwdZ * 0.25 + (Math.random() - 0.5) * 0.28;
        spawnParticle(
          hoodX,
          hoodY,
          hoodZ,
          -fwdX * Math.min(3.5, speedMs * 0.22) + (Math.random() - 0.5) * 0.45,
          1.15 + dmgSev * 0.85 + Math.random() * 0.45,
          -fwdZ * Math.min(3.5, speedMs * 0.22) + (Math.random() - 0.5) * 0.45,
          0.95 + Math.random() * 0.45,
          0.22 + dmgSev * 0.08,
          0.92 + dmgSev * 0.55,
          0.74,
          0.76,
          0.79,
          Math.min(0.44, 0.16 + dmgSev * 0.24),
          -0.25,
          hoodY - 0.6
        );
      }
    }

    if (skidPosDirty) skidPosAttr.needsUpdate = true;
    if (skidColDirty) skidColAttr.needsUpdate = true;

    // 3. Step active tire particles
    let anyParticleActive = false;
    for (let i = 0; i < particleCount; i++) {
      if (pAlive[i] === 0) continue;
      anyParticleActive = true;

      pAge[i] += dt;
      const t = pAge[i] / Math.max(0.05, pLife[i]);
      if (t >= 1) {
        pAlive[i] = 0;
        pSize[i] = 0;
        pColor[i * 4 + 3] = 0;
        if (pColorRgb) {
          pPos[i * 3 + 1] = -1000;
        }
        continue;
      }

      const drag = Math.exp(-2.2 * dt);
      pVx[i] *= drag;
      pVz[i] *= drag;
      pVy[i] -= pGravity[i] * dt;

      pPos[i * 3 + 0] += pVx[i] * dt;
      pPos[i * 3 + 1] = Math.max(pMinY[i], pPos[i * 3 + 1] + pVy[i] * dt);
      pPos[i * 3 + 2] += pVz[i] * dt;

      pSize[i] = pStartSize[i] + (pEndSize[i] - pStartSize[i]) * t;
      pColor[i * 4 + 0] = pR[i];
      pColor[i * 4 + 1] = pG[i];
      pColor[i * 4 + 2] = pB[i];
      pColor[i * 4 + 3] = pBaseA[i] * (1 - t) * (1 - t * 0.35);
      if (pColorRgb) {
        const fade = Math.max(0, 1 - t);
        pColorRgb[i * 3 + 0] = pR[i] * fade;
        pColorRgb[i * 3 + 1] = pG[i] * fade;
        pColorRgb[i * 3 + 2] = pB[i] * fade;
      }
    }

    if (anyParticleActive) {
      pPosAttr.needsUpdate = true;
      if (pColRgbAttr) {
        pColRgbAttr.needsUpdate = true;
      } else {
        pSizeAttr.needsUpdate = true;
        pColAttr.needsUpdate = true;
      }
    }
  }

  function dispose(): void {
    skidGeo.dispose();
    skidMat.dispose();
    particleGeo.dispose();
    particleMat.dispose();
    puffTex.dispose();
  }

  return { group, update, clear, dispose };
}
