import * as THREE from 'three';
import type { SurfaceType } from '../physics/surfaces';
import type { GraphicStyle } from './graphicStyle';

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SurfaceTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export function createSurfaceTextureSet(
  type: SurfaceType,
  maxAnisotropy: number,
  style: GraphicStyle = 'motorsport_pro'
): SurfaceTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const isPro = style === 'motorsport_pro';

  const rng = mulberry32(
    (type === 'dry_asphalt'
      ? 101
      : type === 'wet_asphalt'
      ? 202
      : type === 'dirt_mud'
      ? 303
      : type === 'snow_ice'
      ? 404
      : 505) + (isPro ? 1000 : 0)
  );

  // Neutral grayscale/tinted base so material.color modulates level intensity cleanly
  if (type === 'dry_asphalt' || type === 'wet_asphalt') {
    cCtx.fillStyle = isPro
      ? type === 'wet_asphalt'
        ? '#aeb8c4'
        : '#b7bec9'
      : '#c8cdd6';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Aggregate speckle (denser and higher contrast in Motorsport Pro)
    const count = isPro ? 11000 : 6500;
    for (let i = 0; i < count; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = isPro ? 0.7 + rng() * 2.4 : 0.8 + rng() * 2.2;
      const v = isPro
        ? Math.floor(118 + rng() * 116)
        : Math.floor(155 + rng() * 85);
      cCtx.fillStyle = `rgb(${v},${v},${v})`;
      cCtx.fillRect(x, y, r, r);

      const bv = isPro
        ? Math.floor(60 + rng() * 170)
        : Math.floor(90 + rng() * 130);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, r, r);
    }

    if (type === 'wet_asphalt') {
      // Smooth dark puddle patches for specular reflection contrast
      const puddles = isPro ? 26 : 18;
      for (let i = 0; i < puddles; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rx = (isPro ? 32 : 28) + rng() * 68;
        const ry = (isPro ? 24 : 22) + rng() * 58;
        const rot = rng() * Math.PI;

        const grad = cCtx.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
        grad.addColorStop(0, isPro ? 'rgba(42, 62, 86, 0.72)' : 'rgba(90, 115, 145, 0.55)');
        grad.addColorStop(0.75, isPro ? 'rgba(65, 92, 122, 0.36)' : 'rgba(90, 115, 145, 0.18)');
        grad.addColorStop(1, 'rgba(90, 115, 145, 0)');
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        cCtx.fill();

        // Flatten bump inside water puddles so specular sheen gleams
        const bGrad = bCtx.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
        bGrad.addColorStop(0, 'rgba(128, 128, 128, 0.96)');
        bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
        bCtx.fillStyle = bGrad;
        bCtx.beginPath();
        bCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        bCtx.fill();
      }
    } else {
      if (isPro) {
        // Subtle twin racing rubber groove lines in dark bitumen
        for (const gx of [size * 0.34, size * 0.66]) {
          const gGrad = cCtx.createLinearGradient(gx - 42, 0, gx + 42, 0);
          gGrad.addColorStop(0, 'rgba(30, 34, 42, 0)');
          gGrad.addColorStop(0.5, 'rgba(30, 34, 42, 0.24)');
          gGrad.addColorStop(1, 'rgba(30, 34, 42, 0)');
          cCtx.fillStyle = gGrad;
          cCtx.fillRect(gx - 42, 0, 84, size);
        }
      }
      // Subtle proving-ground lane dashes on dry asphalt
      cCtx.fillStyle = isPro ? 'rgba(248, 250, 252, 0.32)' : 'rgba(255, 255, 255, 0.22)';
      cCtx.fillRect(size * 0.495, 24, 5, 86);
      cCtx.fillRect(size * 0.495, 280, 5, 86);
    }
  } else if (type === 'dirt_mud') {
    cCtx.fillStyle = isPro ? '#c7b8a6' : '#d4c8ba';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    if (isPro) {
      // Longitudinal tire ruts / wheel tracks in dirt
      for (const rx of [size * 0.30, size * 0.70]) {
        const rutGrad = cCtx.createLinearGradient(rx - 36, 0, rx + 36, 0);
        rutGrad.addColorStop(0, 'rgba(110, 92, 74, 0)');
        rutGrad.addColorStop(0.5, 'rgba(92, 74, 58, 0.42)');
        rutGrad.addColorStop(1, 'rgba(110, 92, 74, 0)');
        cCtx.fillStyle = rutGrad;
        cCtx.fillRect(rx - 36, 0, 72, size);

        const bRutGrad = bCtx.createLinearGradient(rx - 32, 0, rx + 32, 0);
        bRutGrad.addColorStop(0, 'rgba(128,128,128,0)');
        bRutGrad.addColorStop(0.5, 'rgba(65,65,65,0.65)');
        bRutGrad.addColorStop(1, 'rgba(128,128,128,0)');
        bCtx.fillStyle = bRutGrad;
        bCtx.fillRect(rx - 32, 0, 64, size);
      }
    }

    // Organic soil patches
    for (let i = 0; i < (isPro ? 65 : 45); i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 18 + rng() * 52;
      const shade = Math.floor(135 + rng() * 85);
      const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, `rgba(${shade}, ${shade - 9}, ${shade - 18}, ${isPro ? 0.55 : 0.45})`);
      grad.addColorStop(1, 'rgba(180,170,160,0)');
      cCtx.fillStyle = grad;
      cCtx.beginPath();
      cCtx.arc(x, y, r, 0, Math.PI * 2);
      cCtx.fill();
    }
    for (let i = 0; i < (isPro ? 7800 : 5000); i++) {
      const x = rng() * size;
      const y = rng() * size;
      const s = 1 + rng() * 3.2;
      const v = Math.floor(90 + rng() * 145);
      cCtx.fillStyle = `rgba(${v},${v - 6},${v - 12},${isPro ? 0.65 : 0.55})`;
      cCtx.fillRect(x, y, s, s);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, s, s);
    }
  } else if (type === 'snow_ice') {
    cCtx.fillStyle = isPro ? '#e4eff9' : '#edf3f8';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, size, size);

    if (isPro) {
      // Soft icy frost pools
      for (let i = 0; i < 24; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 24 + rng() * 64;
        const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
        grad.addColorStop(0, 'rgba(150, 198, 238, 0.36)');
        grad.addColorStop(1, 'rgba(220, 238, 252, 0)');
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.arc(x, y, r, 0, Math.PI * 2);
        cCtx.fill();
      }
      // Jagged crystalline ice cracks
      for (let i = 0; i < 42; i++) {
        let cx = rng() * size;
        let cy = rng() * size;
        cCtx.strokeStyle = rng() > 0.45 ? 'rgba(255, 255, 255, 0.82)' : 'rgba(148, 196, 236, 0.62)';
        cCtx.lineWidth = 1.1 + rng() * 1.4;
        bCtx.strokeStyle = 'rgba(72, 72, 72, 0.55)';
        bCtx.lineWidth = 1.5;
        cCtx.beginPath();
        bCtx.beginPath();
        cCtx.moveTo(cx, cy);
        bCtx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rng() - 0.5) * 38;
          cy += (rng() - 0.5) * 38;
          cCtx.lineTo(cx, cy);
          bCtx.lineTo(cx, cy);
        }
        cCtx.stroke();
        bCtx.stroke();
      }
    }

    // Crystalline streaks & frost drifts
    for (let i = 0; i < 140; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 30 + rng() * 90;
      const angle = (rng() - 0.5) * 0.4;
      cCtx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.62)' : 'rgba(165,200,232,0.52)';
      cCtx.lineWidth = 1.5 + rng() * 3;
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      cCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      cCtx.stroke();

      bCtx.strokeStyle = rng() > 0.5 ? 'rgba(165,165,165,0.45)' : 'rgba(105,105,105,0.45)';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      bCtx.stroke();
    }
  } else {
    // Grass
    cCtx.fillStyle = isPro ? '#adc49e' : '#bfd1b4';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    if (isPro) {
      // Subtle mowed turf bands
      cCtx.fillStyle = 'rgba(72, 102, 58, 0.14)';
      cCtx.fillRect(0, 0, size * 0.5, size);
    }

    for (let i = 0; i < (isPro ? 11500 : 9000); i++) {
      const x = rng() * size;
      const y = rng() * size;
      const h = 4 + rng() * 8;
      const tilt = (rng() - 0.5) * 3;
      const v = Math.floor((isPro ? 130 : 145) + rng() * 95);
      cCtx.strokeStyle = `rgb(${v - 22},${v},${v - 30})`;
      cCtx.lineWidth = 1.3;
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      cCtx.lineTo(x + tilt, y - h);
      cCtx.stroke();

      const bv = Math.floor(95 + rng() * 120);
      bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + tilt, y - h);
      bCtx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 44);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(9, 44);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createRacingCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, i * 64, 64, 64);
    // Crisp dark edge seam between curb blocks
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(0, i * 64, 64, 3);
  }
  // Subtle rubber scuffing near track inner lip
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(0, 0, 8, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createZoneSignTexture(
  zoneTitle: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 256);

  // Top accent bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1024, 20);
  ctx.fillRect(0, 238, 1024, 18);

  // Side brackets
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 32, 988, 192);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 62px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(zoneTitle, 512, 106);

  ctx.fillStyle = accentHex;
  ctx.font = '600 34px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 512, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRampStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#272c35';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grit
  const rng = mulberry32(777);
  for (let i = 0; i < 2000; i++) {
    const v = Math.floor(32 + rng() * 35);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(rng() * 512, rng() * 512, 2, 2);
  }

  // Yellow-black hazard stripes along approach & crest edges
  ctx.fillStyle = '#f59e0b';
  for (let x = -512; x < 1024; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 8, 48);
    ctx.lineTo(x - 24, 48);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 464);
    ctx.lineTo(x + 32, 464);
    ctx.lineTo(x + 8, 512);
    ctx.lineTo(x - 24, 512);
    ctx.closePath();
    ctx.fill();
  }

  // Centerline guide
  ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
  ctx.fillRect(250, 54, 12, 404);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 24, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- Session-Level Procedural Canvas & Texture Caches (never disposed by scene rigs) ---

const surfaceTextureCache = new Map<string, SurfaceTextureSet>();
const racingCurbTextureCache = new Map<string, THREE.CanvasTexture>();
const curbStripeTextureCache = new Map<string, THREE.CanvasTexture>();
const waterTileTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedStartCheckeredTexture: THREE.CanvasTexture | null = null;

export function getCachedSurfaceTextureSet(
  type: SurfaceType,
  maxAnisotropy: number,
  style: GraphicStyle = 'motorsport_pro',
  repeatX = 9,
  repeatY = 44
): SurfaceTextureSet {
  const key = `${type}|${style}|${repeatX}|${repeatY}`;
  let entry = surfaceTextureCache.get(key);
  if (!entry) {
    // Reuse rendered canvases from an existing repeat variant if already drawn
    const basePrefix = `${type}|${style}|`;
    let baseEntry: SurfaceTextureSet | undefined;
    for (const [k, v] of surfaceTextureCache.entries()) {
      if (k.startsWith(basePrefix)) {
        baseEntry = v;
        break;
      }
    }
    if (baseEntry) {
      const map = new THREE.CanvasTexture(baseEntry.map.image as HTMLCanvasElement);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(repeatX, repeatY);
      map.anisotropy = maxAnisotropy;

      const bumpMap = new THREE.CanvasTexture(baseEntry.bumpMap.image as HTMLCanvasElement);
      bumpMap.wrapS = THREE.RepeatWrapping;
      bumpMap.wrapT = THREE.RepeatWrapping;
      bumpMap.repeat.set(repeatX, repeatY);
      bumpMap.anisotropy = maxAnisotropy;
      entry = { map, bumpMap };
    } else {
      entry = createSurfaceTextureSet(type, maxAnisotropy, style);
      entry.map.repeat.set(repeatX, repeatY);
      entry.bumpMap.repeat.set(repeatX, repeatY);
    }
    surfaceTextureCache.set(key, entry);
  } else if (maxAnisotropy > entry.map.anisotropy) {
    entry.map.anisotropy = maxAnisotropy;
    entry.bumpMap.anisotropy = maxAnisotropy;
  }
  return entry;
}

export function getCachedRacingCurbTexture(
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const key = `${repeatX}|${repeatY}`;
  let tex = racingCurbTextureCache.get(key);
  if (!tex) {
    const existing = racingCurbTextureCache.values().next().value as THREE.CanvasTexture | undefined;
    if (existing) {
      tex = new THREE.CanvasTexture(existing.image as HTMLCanvasElement);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = maxAnisotropy;
    } else {
      tex = createRacingCurbTexture(maxAnisotropy);
    }
    tex.repeat.set(repeatX, repeatY);
    racingCurbTextureCache.set(key, tex);
  } else if (maxAnisotropy > tex.anisotropy) {
    tex.anisotropy = maxAnisotropy;
  }
  return tex;
}

export function getCachedCurbStripeTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const key = `${repeatX}|${repeatY}`;
  let tex = curbStripeTextureCache.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#f8fafc';
      ctx.fillRect(0, i * 64, 64, 64);
    }
    tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(repeatX, repeatY);
    curbStripeTextureCache.set(key, tex);
  }
  return tex;
}

export function getCachedStartCheckeredTexture(): THREE.CanvasTexture {
  if (cachedStartCheckeredTexture) return cachedStartCheckeredTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const cols = 16;
  const rows = 3;
  const cellW = 512 / cols;
  const cellH = 26;
  const startY = 310;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(c * cellW, startY + r * cellH, cellW, cellH);
    }
  }

  ctx.fillStyle = 'rgba(56, 189, 248, 0.92)';
  ctx.beginPath();
  ctx.moveTo(256, 78);
  ctx.lineTo(342, 188);
  ctx.lineTo(288, 188);
  ctx.lineTo(288, 278);
  ctx.lineTo(224, 278);
  ctx.lineTo(224, 188);
  ctx.lineTo(170, 188);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedStartCheckeredTexture = tex;
  return tex;
}

export function getCachedWaterTileTexture(repeatX = 3, repeatY = 3): THREE.CanvasTexture {
  const key = `${repeatX}|${repeatY}`;
  let tex = waterTileTextureCache.get(key);
  if (!tex) {
    const existing = waterTileTextureCache.values().next().value as THREE.CanvasTexture | undefined;
    if (existing) {
      tex = new THREE.CanvasTexture(existing.image as HTMLCanvasElement);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 64; i++) {
        const x = (i * 53) % 256;
        const y = (i * 97) % 256;
        const w = 24 + (i % 4) * 14;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(224, 242, 254, 0.26)' : 'rgba(3, 105, 161, 0.28)';
        ctx.beginPath();
        ctx.ellipse(x, y, w, 5, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.repeat.set(repeatX, repeatY);
    waterTileTextureCache.set(key, tex);
  }
  return tex;
}

let cachedTerrainDetailTextureSet: SurfaceTextureSet | null = null;

export function getCachedTerrainDetailTextureSet(
  maxAnisotropy: number
): SurfaceTextureSet {
  if (cachedTerrainDetailTextureSet) {
    if (maxAnisotropy > cachedTerrainDetailTextureSet.map.anisotropy) {
      cachedTerrainDetailTextureSet.map.anisotropy = maxAnisotropy;
      cachedTerrainDetailTextureSet.bumpMap.anisotropy = maxAnisotropy;
    }
    return cachedTerrainDetailTextureSet;
  }

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#dcdcdc';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const rng = mulberry32(909);
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1.1 + rng() * 2.4;
    const v = Math.floor(194 + rng() * 54);
    cCtx.fillStyle = `rgb(${v},${v},${v})`;
    cCtx.fillRect(x, y, w, w);

    const bv = Math.floor(92 + rng() * 80);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, w, w);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  cachedTerrainDetailTextureSet = { map, bumpMap };
  return cachedTerrainDetailTextureSet;
}


