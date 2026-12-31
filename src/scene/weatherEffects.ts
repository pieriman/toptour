import * as THREE from 'three';
import {
  WEATHER_CATALOG,
  getWindVelocityWorldXZ,
  type EnvironmentConfig,
} from '../physics/environment';
import {
  DEFAULT_SOLAR_LAT_DEG,
  DEFAULT_SOLAR_LON_DEG,
  resolveEffectiveSolarLightState,
  type EffectiveSolarLightState,
} from '../physics/solarLighting';
import type { GraphicStyle } from './graphicStyle';

export interface WeatherEffectsRig {
  group: THREE.Group;
  setGraphicStyle: (style: GraphicStyle) => void;
  attachEnvMapSupport: (
    pmrem: THREE.PMREMGenerator | null,
    fallbackEnvTex: THREE.Texture | null
  ) => void;
  update: (
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    env: EnvironmentConfig,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    latDeg?: number,
    lonDeg?: number
  ) => EffectiveSolarLightState;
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
  // 1. Dynamic Solar + Weather Gradient Sky Dome with Procedural Stars & Moon
  // ---------------------------------------------------------------------------
  const skyDomeGeo = new THREE.SphereGeometry(1550, 28, 18);
  const skyDomeUniforms = {
    uZenithColor: { value: new THREE.Color('#1f6fd1') },
    uHorizonColor: { value: new THREE.Color('#c4e3ff') },
    uGroundColor: { value: new THREE.Color('#475569') },
    uSunGlowColor: { value: new THREE.Color('#fffdf5') },
    uSunDir: { value: new THREE.Vector3(0.49, 0.76, 0.42).normalize() },
    uSunStrength: { value: 0.72 },
    uMoonDir: { value: new THREE.Vector3(-0.49, 0.55, -0.42).normalize() },
    uMoonStrength: { value: 0.0 },
    uStarsOpacity: { value: 0.0 },
    uTime: { value: 0.0 },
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
      uniform vec3 uMoonDir;
      uniform float uMoonStrength;
      uniform float uStarsOpacity;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 skyCol = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, pow(max(0.0001, clamp(h, 0.0, 1.0)), 0.54))
          : mix(uHorizonColor, uGroundColor, clamp(-h * 3.0, 0.0, 1.0));

        // Sun halo + crisp solar disc (guard pow() bases against NaN on strict D3D11/Xbox ANGLE)
        float sunDot = max(0.0001, dot(d, normalize(uSunDir)));
        float halo = pow(sunDot, 7.0) * 0.36 * uSunStrength;
        float corona = pow(sunDot, 90.0) * 0.85 * uSunStrength;
        float disc = smoothstep(0.9985, 0.9994, sunDot) * 1.45 * uSunStrength;
        vec3 col = skyCol + uSunGlowColor * (halo + corona + disc);

        // Soft moon halo + disc at night
        if (uMoonStrength > 0.01 && h > -0.05) {
          float moonDot = max(0.0001, dot(d, normalize(uMoonDir)));
          float moonHalo = pow(moonDot, 16.0) * 0.22 * uMoonStrength;
          float moonDisc = smoothstep(0.9982, 0.9991, moonDot) * 1.15 * uMoonStrength;
          col += vec3(0.76, 0.85, 1.0) * (moonHalo + moonDisc);
        }

        // Crisp procedural night starfield (zero extra textures/draw calls)
        if (uStarsOpacity > 0.01 && h > 0.04) {
          vec3 starCell = floor(d * 185.0);
          float starSeed = hash31(starCell);
          if (starSeed > 0.991) {
            float twinkle = 0.72 + 0.28 * sin(uTime * 1.8 + starSeed * 628.0);
            float horizonFade = smoothstep(0.04, 0.28, h);
            float bright = smoothstep(0.991, 0.9995, starSeed);
            vec3 starTint = mix(vec3(0.82, 0.89, 1.0), vec3(1.0, 0.94, 0.84), fract(starSeed * 17.3));
            col += starTint * (0.35 + bright * 0.85) * twinkle * horizonFade * uStarsOpacity;
          }
        }

        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.5)), 1.0);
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
  const targetGround = new THREE.Color('#475569');
  const targetSunGlow = new THREE.Color('#fffdf5');
  const targetSunTint = new THREE.Color('#fff8eb');
  const targetHemiSky = new THREE.Color('#dbeafe');
  const targetHemiGround = new THREE.Color('#475569');
  const targetSunDir = new THREE.Vector3(0.49, 0.76, 0.42).normalize();
  const targetMoonDir = new THREE.Vector3(-0.49, 0.55, -0.42).normalize();
  const _tmpColA = new THREE.Color();
  const _tmpColB = new THREE.Color();
  const _tmpColC = new THREE.Color();
  let simClock = 0;
  let lastWallTimeMs = 0;
  let cachedNow = new Date();

  // Miniature sky-only scene baked via PMREM for live 24h Hot Wheels die-cast & glass reflections
  const envSkyScene = new THREE.Scene();
  const envSkyGeo = new THREE.SphereGeometry(20, 16, 12);
  const envSkyMat = skyDomeMat.clone();
  const envSkyMesh = new THREE.Mesh(envSkyGeo, envSkyMat);
  envSkyScene.add(envSkyMesh);
  // Subtle lower ground bounce card so metallic rims & bumpers catch crisp horizon contrast
  const envFloorGeo = new THREE.CircleGeometry(18, 16);
  envFloorGeo.rotateX(-Math.PI / 2);
  const envFloorMat = new THREE.MeshBasicMaterial({ color: 0x3b424d });
  const envFloorMesh = new THREE.Mesh(envFloorGeo, envFloorMat);
  envFloorMesh.position.y = -2.2;
  envSkyScene.add(envFloorMesh);

  let pmremRef: THREE.PMREMGenerator | null = null;
  let fallbackEnvRef: THREE.Texture | null = null;
  let dynamicEnvTarget: THREE.WebGLRenderTarget | null = null;
  let envDirty = true;
  let envLastZenith = new THREE.Color(0x000000);
  let envLastHorizon = new THREE.Color(0x000000);
  let envLastSunDir = new THREE.Vector3(0, 1, 0);
  let envTimeSinceBake = 999;

  function attachEnvMapSupport(
    pmrem: THREE.PMREMGenerator | null,
    fallbackEnvTex: THREE.Texture | null
  ): void {
    pmremRef = pmrem;
    fallbackEnvRef = fallbackEnvTex;
    envDirty = true;
  }

  function setGraphicStyle(style: GraphicStyle): void {
    if (currentStyle !== style) {
      envDirty = true;
    }
    currentStyle = style;
    skyDome.visible = style !== 'minimal_classic';
  }

  function update(
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    env: EnvironmentConfig,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    latDeg: number = DEFAULT_SOLAR_LAT_DEG,
    lonDeg: number = DEFAULT_SOLAR_LON_DEG
  ): EffectiveSolarLightState {
    simClock += dt;
    skyDomeUniforms.uTime.value = simClock;

    const nowMs = Date.now();
    if (nowMs - lastWallTimeMs > 1000) {
      cachedNow = new Date(nowMs);
      lastWallTimeMs = nowMs;
    }

    const solar = resolveEffectiveSolarLightState(env, cachedNow, latDeg, lonDeg);
    const spec = WEATHER_CATALOG[env.weather];
    const damp = 1 - Math.exp(-(solar.mode === 'manual' ? 10.0 : 3.4) * dt);
    const isPro = currentStyle === 'motorsport_pro';
    const isHotWheels = currentStyle === 'hot_wheels';

    // Center sky dome around active focus point
    skyDome.position.set(carX, 0, carZ);
    skyDome.visible = isPro || isHotWheels;

    // 1. Dynamic Sky, Fog, Stars, Moon & Sun Lighting
    targetSunDir.set(solar.sunDiscDir.x, solar.sunDiscDir.y, solar.sunDiscDir.z).normalize();
    targetMoonDir.set(solar.moonDiscDir.x, solar.moonDiscDir.y, solar.moonDiscDir.z).normalize();
    skyDomeUniforms.uSunDir.value.lerp(targetSunDir, damp).normalize();
    skyDomeUniforms.uMoonDir.value.lerp(targetMoonDir, damp).normalize();

    if (isHotWheels) {
      // Hot Wheels die-cast photographic sky: vivid azure noon, dramatic gold sunset, rich indigo night
      const gf = solar.goldenFactor;
      const nf = solar.nightFactor;
      const isOvercast = env.weather === 'fog' || env.weather === 'storm' || env.weather === 'light_rain';

      targetZenith.set(solar.zenithHex);
      targetHorizon.set(solar.horizonHex);
      targetGround.set(solar.groundHex);
      targetSunGlow.set(solar.sunGlowHex);
      targetSunTint.set(solar.sunTintHex);

      if (!isOvercast) {
        const noonZenith = _tmpColA.set('#1f76d8');
        const noonHorizon = _tmpColB.set('#c9e4ff');
        const noonSun = _tmpColC.set('#fff7e8');
        targetZenith.lerp(noonZenith, (1 - nf) * (1 - gf) * 0.80);
        targetHorizon.lerp(noonHorizon, (1 - nf) * (1 - gf) * 0.72);
        targetSunTint.lerp(noonSun, (1 - nf) * (1 - gf) * 0.80);

        if (gf > 0.01) {
          targetHorizon.lerp(_tmpColB.set('#ffaa5b'), gf * 0.78);
          targetZenith.lerp(_tmpColA.set('#3b5998'), gf * 0.56);
          targetSunTint.lerp(_tmpColC.set('#ffa955'), gf * 0.78);
        }
      }

      if (nf > 0.01) {
        targetZenith.lerp(_tmpColA.set('#050d20'), nf * 0.84);
        targetHorizon.lerp(_tmpColB.set('#132544'), nf * 0.80);
        targetSunTint.lerp(_tmpColC.set('#9ec2f2'), nf * 0.68);
      }

      skyDomeUniforms.uZenithColor.value.lerp(targetZenith, damp);
      skyDomeUniforms.uHorizonColor.value.lerp(targetHorizon, damp);
      skyDomeUniforms.uGroundColor.value.lerp(targetGround, damp);
      skyDomeUniforms.uSunGlowColor.value.lerp(targetSunGlow, damp);
      skyDomeUniforms.uSunStrength.value += (solar.sunStrength - skyDomeUniforms.uSunStrength.value) * damp;
      skyDomeUniforms.uMoonStrength.value += (solar.moonStrength - skyDomeUniforms.uMoonStrength.value) * damp;
      skyDomeUniforms.uStarsOpacity.value += (solar.starsOpacity - skyDomeUniforms.uStarsOpacity.value) * damp;

      targetSkyColor.copy(targetHorizon);
      currentSkyColor.lerp(targetSkyColor, damp);
      sunLight.color.lerp(targetSunTint, damp);

      // Punchier directional-vs-fill contrast so die-cast curves pop sharply
      targetHemiSky.set(solar.hemiSkyHex);
      targetHemiSky.lerp(_tmpColA.set('#bed9f5'), (1 - nf) * (1 - gf) * 0.70);
      if (gf > 0.01) targetHemiSky.lerp(_tmpColB.set('#cfa68e'), gf * 0.60);
      if (nf > 0.01) targetHemiSky.lerp(_tmpColC.set('#2c4673'), nf * 0.80);
      targetHemiGround.set('#555f6a').lerp(_tmpColC.set('#222a35'), nf * 0.82);
    } else if (isPro) {
      // Plastica Opaca 24h sky & directional contrast (keeps real astronomical sun/moon positions intact)
      const gf = solar.goldenFactor;
      const nf = solar.nightFactor;
      const isOvercast = env.weather === 'fog' || env.weather === 'storm' || env.weather === 'light_rain';

      targetZenith.set(solar.zenithHex);
      targetHorizon.set(solar.horizonHex);
      targetGround.set(solar.groundHex);
      targetSunGlow.set(solar.sunGlowHex);
      targetSunTint.set(solar.sunTintHex);

      if (!isOvercast) {
        // Noon: fresh airy Scandinavian cerulean sky
        const noonZenith = _tmpColA.set('#4490d8');
        const noonHorizon = _tmpColB.set('#dcebf7');
        const noonSun = _tmpColC.set('#fff6e5');
        targetZenith.lerp(noonZenith, (1 - nf) * (1 - gf) * 0.72);
        targetHorizon.lerp(noonHorizon, (1 - nf) * (1 - gf) * 0.65);
        targetSunTint.lerp(noonSun, (1 - nf) * (1 - gf) * 0.75);

        // Alba / Tramonto: soft golden-peach horizon & warm amber sun
        if (gf > 0.01) {
          targetHorizon.lerp(_tmpColB.set('#f6c496'), gf * 0.62);
          targetZenith.lerp(_tmpColA.set('#5574a8'), gf * 0.48);
          targetSunTint.lerp(_tmpColC.set('#ffbe78'), gf * 0.68);
        }
      }

      // Notte: velvety readable midnight blue sky + cool moonlight
      if (nf > 0.01) {
        targetZenith.lerp(_tmpColA.set('#08152b'), nf * 0.80);
        targetHorizon.lerp(_tmpColB.set('#142542'), nf * 0.78);
        targetSunTint.lerp(_tmpColC.set('#8ab0e3'), nf * 0.65);
      }

      skyDomeUniforms.uZenithColor.value.lerp(targetZenith, damp);
      skyDomeUniforms.uHorizonColor.value.lerp(targetHorizon, damp);
      skyDomeUniforms.uGroundColor.value.lerp(targetGround, damp);
      skyDomeUniforms.uSunGlowColor.value.lerp(targetSunGlow, damp);
      skyDomeUniforms.uSunStrength.value += (solar.sunStrength - skyDomeUniforms.uSunStrength.value) * damp;
      skyDomeUniforms.uMoonStrength.value += (solar.moonStrength - skyDomeUniforms.uMoonStrength.value) * damp;
      skyDomeUniforms.uStarsOpacity.value += (solar.starsOpacity - skyDomeUniforms.uStarsOpacity.value) * damp;

      targetSkyColor.copy(targetHorizon);
      currentSkyColor.lerp(targetSkyColor, damp);
      sunLight.color.lerp(targetSunTint, damp);

      // Airy blue-cream sky bounce by day; deeper indigo bounce at night so headlights & lamps shine clearly
      targetHemiSky.set(solar.hemiSkyHex);
      targetHemiSky.lerp(_tmpColA.set('#cfe4f5'), (1 - nf) * (1 - gf) * 0.72);
      if (gf > 0.01) targetHemiSky.lerp(_tmpColB.set('#adb8d4'), gf * 0.60);
      if (nf > 0.01) targetHemiSky.lerp(_tmpColC.set('#34507d'), nf * 0.76);
      targetHemiGround.set('#737e79').lerp(_tmpColC.set('#2c3846'), nf * 0.82);
    } else {
      // Minimal Classic backup (preserved untouched)
      targetSkyColor.set(solar.mode === 'standard' ? spec.skyHex : solar.horizonHex);
      currentSkyColor.lerp(targetSkyColor, damp);
      targetSunTint.set(solar.sunTintHex);
      sunLight.color.lerp(targetSunTint, damp);
      targetHemiSky.set(solar.hemiSkyHex);
      targetHemiGround.set(solar.hemiGroundHex);
    }

    hemiLight.color.lerp(targetHemiSky, damp);
    hemiLight.groundColor.lerp(targetHemiGround, damp);

    if (scene.background instanceof THREE.Color) {
      scene.background.copy(currentSkyColor);
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(currentSkyColor);
      scene.fog.near += (spec.fogNear - scene.fog.near) * damp;
      scene.fog.far += (spec.fogFar - scene.fog.far) * damp;
    }

    // Update live 24h procedural sky PMREM map for glossy Hot Wheels reflections
    envTimeSinceBake += dt;
    if (isHotWheels && pmremRef) {
      const zDiff =
        Math.abs(skyDomeUniforms.uZenithColor.value.r - envLastZenith.r) +
        Math.abs(skyDomeUniforms.uZenithColor.value.g - envLastZenith.g) +
        Math.abs(skyDomeUniforms.uZenithColor.value.b - envLastZenith.b);
      const hDiff =
        Math.abs(skyDomeUniforms.uHorizonColor.value.r - envLastHorizon.r) +
        Math.abs(skyDomeUniforms.uHorizonColor.value.g - envLastHorizon.g) +
        Math.abs(skyDomeUniforms.uHorizonColor.value.b - envLastHorizon.b);
      const sDiff = skyDomeUniforms.uSunDir.value.distanceTo(envLastSunDir);
      if (envDirty || (envTimeSinceBake > 0.65 && (zDiff + hDiff > 0.05 || sDiff > 0.06))) {
        envDirty = false;
        envTimeSinceBake = 0;
        envLastZenith.copy(skyDomeUniforms.uZenithColor.value);
        envLastHorizon.copy(skyDomeUniforms.uHorizonColor.value);
        envLastSunDir.copy(skyDomeUniforms.uSunDir.value);
        envSkyMat.uniforms.uZenithColor.value.copy(envLastZenith);
        envSkyMat.uniforms.uHorizonColor.value.copy(envLastHorizon);
        envSkyMat.uniforms.uGroundColor.value.copy(skyDomeUniforms.uGroundColor.value);
        envSkyMat.uniforms.uSunGlowColor.value.copy(skyDomeUniforms.uSunGlowColor.value);
        envSkyMat.uniforms.uSunDir.value.copy(envLastSunDir);
        envSkyMat.uniforms.uSunStrength.value = Math.max(0.55, skyDomeUniforms.uSunStrength.value * 1.15);
        envSkyMat.uniforms.uMoonDir.value.copy(skyDomeUniforms.uMoonDir.value);
        envSkyMat.uniforms.uMoonStrength.value = skyDomeUniforms.uMoonStrength.value;
        envSkyMat.uniforms.uStarsOpacity.value = 0.0;
        envFloorMat.color
          .setHex(0x3b434e)
          .lerp(_tmpColC.setHex(0x141820), solar.nightFactor * 0.85);
        const nextTarget = pmremRef.fromScene(envSkyScene, 0.025);
        scene.environment = nextTarget.texture;
        dynamicEnvTarget?.dispose();
        dynamicEnvTarget = nextTarget;
      }
    } else if (envDirty) {
      envDirty = false;
      if (scene.environment !== fallbackEnvRef) {
        scene.environment = fallbackEnvRef;
      }
    }

    if (isHotWheels) {
      // Glossy metallic die-cast: strong dynamic sky PMREM + crisp directional sun vs punchier shadows
      const hwEnvBase =
        env.weather === 'storm'
          ? 0.56
          : env.weather === 'light_rain'
            ? 0.76
            : env.weather === 'fog'
              ? 0.85
              : 1.12;
      const targetEnvInt =
        THREE.MathUtils.lerp(hwEnvBase, 0.38, solar.nightFactor) *
        (1 - solar.goldenFactor * 0.06);
      scene.environmentIntensity += (targetEnvInt - scene.environmentIntensity) * damp;

      const daySunBoost = env.weather === 'sunny' ? 1.30 : env.weather === 'snow' ? 1.18 : 1.08;
      const dayHemiScale = env.weather === 'sunny' ? 0.94 : env.weather === 'fog' ? 1.06 : 0.96;
      const hwSunBoost = THREE.MathUtils.lerp(daySunBoost, 0.68, solar.nightFactor);
      const hwHemiScale = THREE.MathUtils.lerp(dayHemiScale, 0.40, solar.nightFactor);
      const targetSunInt = spec.sunIntensity * hwSunBoost * solar.sunIntensityMult;
      const targetHemiInt = spec.hemiIntensity * hwHemiScale * solar.hemiIntensityMult;
      sunLight.intensity += (targetSunInt - sunLight.intensity) * damp;
      hemiLight.intensity += (targetHemiInt - hemiLight.intensity) * damp;
    } else if (isPro) {
      // Plastica Opaca: ultra-low PMREM (zero mirror glare!), generous bright hemi bounce, soft readable shadows
      const plasticaEnvBase =
        env.weather === 'storm'
          ? 0.10
          : env.weather === 'light_rain'
            ? 0.13
            : env.weather === 'fog'
              ? 0.15
              : 0.17;
      const targetEnvInt =
        THREE.MathUtils.lerp(plasticaEnvBase, 0.06, solar.nightFactor) *
        (1 - solar.goldenFactor * 0.12);
      scene.environmentIntensity += (targetEnvInt - scene.environmentIntensity) * damp;

      const daySunBoost = env.weather === 'sunny' ? 1.12 : env.weather === 'snow' ? 1.06 : 1.0;
      const dayHemiScale = env.weather === 'sunny' ? 1.08 : env.weather === 'fog' ? 1.14 : 1.02;
      const pastelloSunBoost = THREE.MathUtils.lerp(daySunBoost, 0.58, solar.nightFactor);
      const pastelloHemiScale = THREE.MathUtils.lerp(dayHemiScale, 0.44, solar.nightFactor);
      const targetSunInt = spec.sunIntensity * pastelloSunBoost * solar.sunIntensityMult;
      const targetHemiInt = spec.hemiIntensity * pastelloHemiScale * solar.hemiIntensityMult;
      sunLight.intensity += (targetSunInt - sunLight.intensity) * damp;
      hemiLight.intensity += (targetHemiInt - hemiLight.intensity) * damp;
    } else {
      const baseWeatherEnvInt =
        env.weather === 'storm'
          ? 0.45
          : env.weather === 'light_rain'
            ? 0.68
            : env.weather === 'fog'
              ? 0.72
              : 1.0;
      const targetEnvInt =
        THREE.MathUtils.lerp(baseWeatherEnvInt, 0.11, solar.nightFactor) *
        (1 - solar.goldenFactor * 0.24);
      scene.environmentIntensity += (targetEnvInt - scene.environmentIntensity) * damp;

      const targetSunInt = spec.sunIntensity * solar.sunIntensityMult;
      const targetHemiInt = spec.hemiIntensity * solar.hemiIntensityMult;
      sunLight.intensity += (targetSunInt - sunLight.intensity) * damp;
      hemiLight.intensity += (targetHemiInt - hemiLight.intensity) * damp;
    }

    // Position DirectionalLight physically along the sun (or moon at night) vector so 3D shadows rotate & stretch!
    const dist = 105;
    sunLight.position.set(
      carX + solar.keyLightDir.x * dist,
      carY + solar.keyLightDir.y * dist,
      carZ + solar.keyLightDir.z * dist
    );
    sunLight.target.position.set(carX, carY, carZ);
    sunLight.target.updateMatrixWorld();

    // 2. Precipitation Particles (Rain / Snow)
    const isSnow = env.weather === 'snow';
    const isRain = env.weather === 'light_rain' || env.weather === 'storm';

    if (!isSnow && !isRain) {
      points.visible = false;
      return solar;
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
    return solar;
  }

  function dispose(): void {
    dynamicEnvTarget?.dispose();
    dynamicEnvTarget = null;
    envSkyGeo.dispose();
    envSkyMat.dispose();
    envFloorGeo.dispose();
    envFloorMat.dispose();
    skyDomeGeo.dispose();
    skyDomeMat.dispose();
    geo.dispose();
    mat.dispose();
    tex.dispose();
  }

  return { group, setGraphicStyle, attachEnvMapSupport, update, dispose };
}
