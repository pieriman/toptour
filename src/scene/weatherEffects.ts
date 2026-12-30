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

  function setGraphicStyle(style: GraphicStyle): void {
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
    const isArgilla = currentStyle === 'argilla';

    // Center sky dome around active focus point
    skyDome.position.set(carX, 0, carZ);
    skyDome.visible = isPro || isArgilla;

    // 1. Dynamic Sky, Fog, Stars, Moon & Sun Lighting
    targetSunDir.set(solar.sunDiscDir.x, solar.sunDiscDir.y, solar.sunDiscDir.z).normalize();
    targetMoonDir.set(solar.moonDiscDir.x, solar.moonDiscDir.y, solar.moonDiscDir.z).normalize();
    skyDomeUniforms.uSunDir.value.lerp(targetSunDir, damp).normalize();
    skyDomeUniforms.uMoonDir.value.lerp(targetMoonDir, damp).normalize();

    if (isArgilla) {
      // Argilla & Painted Wood: bright sunny warmth, crisp yet soft readable shadows, matte clay ambiance
      const gf = solar.goldenFactor;
      const nf = solar.nightFactor;
      const isOvercast = env.weather === 'fog' || env.weather === 'storm' || env.weather === 'light_rain';

      targetZenith.set(solar.zenithHex);
      targetHorizon.set(solar.horizonHex);
      targetGround.set(solar.groundHex);
      targetSunGlow.set(solar.sunGlowHex);
      targetSunTint.set(solar.sunTintHex);

      if (!isOvercast) {
        const noonZenith = _tmpColA.set('#4d96d6');
        const noonHorizon = _tmpColB.set('#f2e5cf');
        const noonSun = _tmpColC.set('#fff3da');
        targetZenith.lerp(noonZenith, (1 - nf) * (1 - gf) * 0.72);
        targetHorizon.lerp(noonHorizon, (1 - nf) * (1 - gf) * 0.70);
        targetSunTint.lerp(noonSun, (1 - nf) * (1 - gf) * 0.78);

        if (gf > 0.01) {
          targetHorizon.lerp(_tmpColB.set('#f5be88'), gf * 0.68);
          targetZenith.lerp(_tmpColA.set('#5e7aa8'), gf * 0.45);
          targetSunTint.lerp(_tmpColC.set('#ffb870'), gf * 0.70);
        }
      }

      if (nf > 0.01) {
        targetZenith.lerp(_tmpColA.set('#0b182e'), nf * 0.80);
        targetHorizon.lerp(_tmpColB.set('#1a2a46'), nf * 0.78);
        targetSunTint.lerp(_tmpColC.set('#96b7e0'), nf * 0.62);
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

      // Generous warm sky-cream & earthy ground bounce so faceted clay stays sunlit and never black
      targetHemiSky.set(solar.hemiSkyHex);
      targetHemiSky.lerp(_tmpColA.set('#e8e4da'), (1 - nf) * (1 - gf) * 0.70);
      if (gf > 0.01) targetHemiSky.lerp(_tmpColB.set('#d4b8a0'), gf * 0.56);
      if (nf > 0.01) targetHemiSky.lerp(_tmpColC.set('#334a70'), nf * 0.78);
      targetHemiGround.set('#807462').lerp(_tmpColC.set('#2c2d30'), nf * 0.82);
    } else if (isPro) {
      // Scandinavian Pastello 24h sky & directional contrast (keeps real astronomical sun/moon positions intact)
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
      targetHemiSky.lerp(_tmpColA.set('#c2dbf0'), (1 - nf) * (1 - gf) * 0.68);
      if (gf > 0.01) targetHemiSky.lerp(_tmpColB.set('#9ca9c9'), gf * 0.60);
      if (nf > 0.01) targetHemiSky.lerp(_tmpColC.set('#2c456e'), nf * 0.78);
      targetHemiGround.set('#636c68').lerp(_tmpColC.set('#26303c'), nf * 0.85);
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

    if (isArgilla) {
      // Tactile matte clay: low PMREM (no fake glossy sheen) + generous warm hemi bounce + soft directional sun
      const argillaEnvBase =
        env.weather === 'storm'
          ? 0.18
          : env.weather === 'light_rain'
            ? 0.24
            : env.weather === 'fog'
              ? 0.30
              : 0.34;
      const targetEnvInt =
        THREE.MathUtils.lerp(argillaEnvBase, 0.06, solar.nightFactor) *
        (1 - solar.goldenFactor * 0.18);
      scene.environmentIntensity += (targetEnvInt - scene.environmentIntensity) * damp;

      const daySunBoost = env.weather === 'sunny' ? 1.24 : env.weather === 'snow' ? 1.14 : 1.04;
      const dayHemiScale = env.weather === 'sunny' ? 1.04 : env.weather === 'fog' ? 1.12 : 0.98;
      const argillaSunBoost = THREE.MathUtils.lerp(daySunBoost, 0.58, solar.nightFactor);
      const argillaHemiScale = THREE.MathUtils.lerp(dayHemiScale, 0.40, solar.nightFactor);
      const targetSunInt = spec.sunIntensity * argillaSunBoost * solar.sunIntensityMult;
      const targetHemiInt = spec.hemiIntensity * argillaHemiScale * solar.hemiIntensityMult;
      sunLight.intensity += (targetSunInt - sunLight.intensity) * damp;
      hemiLight.intensity += (targetHemiInt - hemiLight.intensity) * damp;
    } else if (isPro) {
      // Balanced airy PMREM & hemi bounce by day; smooth readable night darkening
      const pastelloEnvBase =
        env.weather === 'storm'
          ? 0.28
          : env.weather === 'light_rain'
            ? 0.38
            : env.weather === 'fog'
              ? 0.46
              : 0.50;
      const targetEnvInt =
        THREE.MathUtils.lerp(pastelloEnvBase, 0.06, solar.nightFactor) *
        (1 - solar.goldenFactor * 0.20);
      scene.environmentIntensity += (targetEnvInt - scene.environmentIntensity) * damp;

      const daySunBoost = env.weather === 'sunny' ? 1.22 : env.weather === 'snow' ? 1.12 : 1.02;
      const dayHemiScale = env.weather === 'sunny' ? 0.90 : env.weather === 'fog' ? 1.02 : 0.86;
      const pastelloSunBoost = THREE.MathUtils.lerp(daySunBoost, 0.55, solar.nightFactor);
      const pastelloHemiScale = THREE.MathUtils.lerp(dayHemiScale, 0.38, solar.nightFactor);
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
    skyDomeGeo.dispose();
    skyDomeMat.dispose();
    geo.dispose();
    mat.dispose();
    tex.dispose();
  }

  return { group, setGraphicStyle, update, dispose };
}
