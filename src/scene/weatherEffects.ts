import * as THREE from 'three';
import {
  WEATHER_CATALOG,
  getWindVelocityWorldXZ,
  type EnvironmentConfig,
} from '../physics/environment';
import type { GraphicStyle } from './graphicStyle';

export interface WeatherEffectsRig {
  group: THREE.Group;
  setGraphicStyle: (style: GraphicStyle) => void;
  update: (
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    env: EnvironmentConfig,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight
  ) => void;
  dispose: () => void;
}

function createPrecipitationTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 32, 64);
  const grad = ctx.createLinearGradient(16, 4, 16, 60);
  grad.addColorStop(0, 'rgba(226, 238, 255, 0.0)');
  grad.addColorStop(0.25, 'rgba(226, 238, 255, 0.72)');
  grad.addColorStop(0.75, 'rgba(226, 238, 255, 0.85)');
  grad.addColorStop(1, 'rgba(226, 238, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(13, 4, 6, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildWeatherEffectsRig(isSoftwareGl: boolean): WeatherEffectsRig {
  const group = new THREE.Group();
  let currentStyle: GraphicStyle = 'motorsport_pro';

  // ---------------------------------------------------------------------------
  // 1. Dynamic Weather-Reactive Gradient Sky Dome (Motorsport Pro)
  // ---------------------------------------------------------------------------
  const skyDomeGeo = new THREE.SphereGeometry(1550, 28, 18);
  const skyDomeUniforms = {
    uZenithColor: { value: new THREE.Color('#2563eb') },
    uHorizonColor: { value: new THREE.Color('#dbeafe') },
    uGroundColor: { value: new THREE.Color('#475569') },
    uSunGlowColor: { value: new THREE.Color('#fffdf5') },
    uSunDir: { value: new THREE.Vector3(0.54, 0.56, 0.45).normalize() },
    uSunStrength: { value: 0.68 },
  };

  const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: skyDomeUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uSunDir;
      uniform float uSunStrength;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 skyCol = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, pow(clamp(h, 0.0, 1.0), 0.52))
          : mix(uHorizonColor, uGroundColor, clamp(-h * 3.0, 0.0, 1.0));
        float sunDot = max(0.0, dot(d, uSunDir));
        float halo = pow(sunDot, 7.0) * 0.34 * uSunStrength;
        float corona = pow(sunDot, 90.0) * 0.85 * uSunStrength;
        vec3 col = skyCol + uSunGlowColor * (halo + corona);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  skyDome.visible = true;
  group.add(skyDome);

  // ---------------------------------------------------------------------------
  // 2. Precipitation Particles (Rain / Snow)
  // ---------------------------------------------------------------------------
  const count = isSoftwareGl ? 620 : 1400;

  const boxSpanXZ = 54;
  const boxHeightY = 22;

  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * boxSpanXZ;
    positions[i * 3 + 1] = Math.random() * boxHeightY;
    positions[i * 3 + 2] = (Math.random() - 0.5) * boxSpanXZ;
    seeds[i] = 0.7 + Math.random() * 0.6;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);

  const tex = createPrecipitationTexture();
  const mat = new THREE.PointsMaterial({
    map: tex,
    color: 0xdbeafe,
    size: 0.42,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  group.add(points);

  const targetSkyColor = new THREE.Color();
  const currentSkyColor = new THREE.Color(WEATHER_CATALOG.sunny.skyHex);
  const targetZenith = new THREE.Color('#1f6fd1');
  const targetHorizon = new THREE.Color('#c4e3ff');
  const targetSunTint = new THREE.Color('#fff8eb');
  let simClock = 0;

  function setGraphicStyle(style: GraphicStyle): void {
    currentStyle = style;
    skyDome.visible = style === 'motorsport_pro';
  }

  function update(
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    env: EnvironmentConfig,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight
  ): void {
    simClock += dt;
    const spec = WEATHER_CATALOG[env.weather];
    const damp = 1 - Math.exp(-2.8 * dt);
    const isPro = currentStyle === 'motorsport_pro';

    // Center sky dome around active focus point
    skyDome.position.set(carX, 0, carZ);
    skyDome.visible = isPro;

    // 1. Dynamic Sky, Fog & Warm Motorsport Lighting
    if (isPro) {
      if (env.weather === 'sunny') {
        targetZenith.set('#1f6fd1');
        targetHorizon.set('#c4e3ff');
        targetSunTint.set('#fff8eb');
        skyDomeUniforms.uSunStrength.value += (0.72 - skyDomeUniforms.uSunStrength.value) * damp;
      } else if (env.weather === 'light_rain') {
        targetZenith.set('#4c5f76');
        targetHorizon.set('#9eb0c4');
        targetSunTint.set('#cbd5e1');
        skyDomeUniforms.uSunStrength.value += (0.22 - skyDomeUniforms.uSunStrength.value) * damp;
      } else if (env.weather === 'storm') {
        targetZenith.set('#263244');
        targetHorizon.set('#5e6e82');
        targetSunTint.set('#94a3b8');
        skyDomeUniforms.uSunStrength.value += (0.08 - skyDomeUniforms.uSunStrength.value) * damp;
      } else if (env.weather === 'snow') {
        targetZenith.set('#7a8fa6');
        targetHorizon.set('#dce5ee');
        targetSunTint.set('#e2e8f0');
        skyDomeUniforms.uSunStrength.value += (0.30 - skyDomeUniforms.uSunStrength.value) * damp;
      } else {
        // Fog
        targetZenith.set('#8494a8');
        targetHorizon.set('#d2dbe4');
        targetSunTint.set('#f1e6d2');
        skyDomeUniforms.uSunStrength.value += (0.35 - skyDomeUniforms.uSunStrength.value) * damp;
      }

      skyDomeUniforms.uZenithColor.value.lerp(targetZenith, damp);
      skyDomeUniforms.uHorizonColor.value.lerp(targetHorizon, damp);
      targetSkyColor.copy(targetHorizon);
      currentSkyColor.lerp(targetSkyColor, damp);
      sunLight.color.lerp(targetSunTint, damp);
    } else {
      targetSkyColor.set(spec.skyHex);
      currentSkyColor.lerp(targetSkyColor, damp);
      targetSunTint.set(0xfff4e0);
      sunLight.color.lerp(targetSunTint, damp);
    }

    if (scene.background instanceof THREE.Color) {
      scene.background.copy(currentSkyColor);
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(currentSkyColor);
      scene.fog.near += (spec.fogNear - scene.fog.near) * damp;
      scene.fog.far += (spec.fogFar - scene.fog.far) * damp;
    }

    const sunBoost = isPro && env.weather === 'sunny' ? 1.15 : 1.0;
    sunLight.intensity += (spec.sunIntensity * sunBoost - sunLight.intensity) * damp;
    hemiLight.intensity += (spec.hemiIntensity - hemiLight.intensity) * damp;

    // 2. Precipitation Particles (Rain / Snow)
    const isSnow = env.weather === 'snow';
    const isRain = env.weather === 'light_rain' || env.weather === 'storm';

    if (!isSnow && !isRain) {
      points.visible = false;
      return;
    }

    points.visible = true;
    mat.opacity = isSnow ? 0.85 : env.weather === 'storm' ? 0.72 : 0.48;
    mat.size = isSnow ? 0.34 : env.weather === 'storm' ? 0.56 : 0.44;
    mat.color.setHex(isSnow ? 0xf8fafc : 0xcbd5e1);

    const wind = getWindVelocityWorldXZ(env.windSpeedKmh, env.windDirectionDeg);
    const fallSpeed = isSnow ? 3.2 : env.weather === 'storm' ? 22.0 : 15.5;
    const activeCount = Math.floor(count * spec.precipitationDensity);
    geo.setDrawRange(0, activeCount);

    const halfXZ = boxSpanXZ * 0.5;
    const minY = Math.max(-0.5, carY - 1.0);
    const maxY = minY + boxHeightY;

    for (let i = 0; i < activeCount; i++) {
      const idx = i * 3;
      const spd = seeds[i];

      let px = positions[idx] + wind.vx * dt * (isSnow ? 0.85 : 0.45);
      let py = positions[idx + 1] - fallSpeed * spd * dt;
      let pz = positions[idx + 2] + wind.vz * dt * (isSnow ? 0.85 : 0.45);

      if (isSnow) {
        px += Math.sin(simClock * 2.1 + i) * 0.9 * dt;
        pz += Math.cos(simClock * 1.7 + i * 0.5) * 0.9 * dt;
      }

      // Wrap smoothly inside sliding bounding volume around car
      if (py < minY) {
        py = maxY - ((minY - py) % boxHeightY);
      } else if (py > maxY) {
        py = minY + ((py - maxY) % boxHeightY);
      }

      const dx = px - carX;
      if (dx > halfXZ) px -= boxSpanXZ;
      else if (dx < -halfXZ) px += boxSpanXZ;

      const dz = pz - carZ;
      if (dz > halfXZ) pz -= boxSpanXZ;
      else if (dz < -halfXZ) pz += boxSpanXZ;

      positions[idx] = px;
      positions[idx + 1] = py;
      positions[idx + 2] = pz;
    }

    posAttr.needsUpdate = true;
  }

  function dispose(): void {
    skyDomeGeo.dispose();
    skyDomeMat.dispose();
    geo.dispose();
    mat.dispose();
    tex.dispose();
  }

  return { group, setGraphicStyle, update, dispose };
}
