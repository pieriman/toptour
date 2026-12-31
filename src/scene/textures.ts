import * as THREE from 'three';
import type { SurfaceType } from '../physics/surfaces';
import { HOT_WHEELS_PALETTE, PASTELLO_PALETTE, type GraphicStyle } from './graphicStyle';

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

  const isPro = style !== 'minimal_classic';

  const rng = mulberry32(
    (type === 'dry_asphalt'
      ? 101
      : type === 'wet_asphalt'
      ? 202
      : type === 'dirt_mud'
      ? 303
      : type === 'gravel'
      ? 606
      : type === 'snow_ice'
      ? 404
      : 505) + (isPro ? 1000 : 0)
  );

  // Neutral grayscale/tinted base so material.color modulates level intensity cleanly
  if (type === 'dry_asphalt' || type === 'wet_asphalt') {
    if (isPro) {
      // Pastello Scandinavian matte asphalt: calm smooth tone, subtle micro-grain (no harsh TV-static speckle)
      cCtx.fillStyle = type === 'wet_asphalt' ? '#aebbd0' : '#dce0e6';
      cCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      // Very soft painterly tonal variation
      for (let i = 0; i < 38; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 42 + rng() * 96;
        const shade = Math.floor(178 + rng() * 34);
        const grad = cCtx.createRadialGradient(x, y, 4, x, y, r);
        grad.addColorStop(0, `rgba(${shade},${shade + 2},${shade + 5},0.16)`);
        grad.addColorStop(1, `rgba(${shade},${shade + 2},${shade + 5},0)`);
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.arc(x, y, r, 0, Math.PI * 2);
        cCtx.fill();
      }

      // Fine subtle aggregate (low contrast so it reads as matte bitumen, never noisy)
      for (let i = 0; i < 2400; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 1.0 + rng() * 2.0;
        const v = Math.floor(168 + rng() * 44);
        cCtx.fillStyle = `rgba(${v},${v},${v},0.32)`;
        cCtx.fillRect(x, y, r, r);

        const bv = Math.floor(110 + rng() * 36);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, r, r);
      }

      if (type === 'wet_asphalt') {
        for (let i = 0; i < 22; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const rx = 38 + rng() * 72;
          const ry = 28 + rng() * 62;
          const rot = rng() * Math.PI;

          const grad = cCtx.createRadialGradient(x, y, 6, x, y, Math.max(rx, ry));
          grad.addColorStop(0, 'rgba(34, 52, 74, 0.62)');
          grad.addColorStop(0.7, 'rgba(58, 82, 112, 0.28)');
          grad.addColorStop(1, 'rgba(58, 82, 112, 0)');
          cCtx.fillStyle = grad;
          cCtx.beginPath();
          cCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
          cCtx.fill();

          const bGrad = bCtx.createRadialGradient(x, y, 6, x, y, Math.max(rx, ry));
          bGrad.addColorStop(0, 'rgba(128, 128, 128, 0.96)');
          bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
          bCtx.fillStyle = bGrad;
          bCtx.beginPath();
          bCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
          bCtx.fill();
        }
      } else {
        // Soft twin tire track polish bands
        for (const gx of [size * 0.34, size * 0.66]) {
          const gGrad = cCtx.createLinearGradient(gx - 48, 0, gx + 48, 0);
          gGrad.addColorStop(0, 'rgba(32, 38, 48, 0)');
          gGrad.addColorStop(0.5, 'rgba(32, 38, 48, 0.14)');
          gGrad.addColorStop(1, 'rgba(32, 38, 48, 0)');
          cCtx.fillStyle = gGrad;
          cCtx.fillRect(gx - 48, 0, 96, size);
        }
        // Crisp warm-white proving-ground dashes
        cCtx.fillStyle = 'rgba(244, 242, 236, 0.50)';
        cCtx.fillRect(size * 0.494, 24, 6, 86);
        cCtx.fillRect(size * 0.494, 280, 6, 86);
      }
    } else {
      // Minimal backup (preserved untouched)
      cCtx.fillStyle = '#c8cdd6';
      cCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      for (let i = 0; i < 6500; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 0.8 + rng() * 2.2;
        const v = Math.floor(155 + rng() * 85);
        cCtx.fillStyle = `rgb(${v},${v},${v})`;
        cCtx.fillRect(x, y, r, r);

        const bv = Math.floor(90 + rng() * 130);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, r, r);
      }

      if (type === 'wet_asphalt') {
        for (let i = 0; i < 18; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const rx = 28 + rng() * 68;
          const ry = 22 + rng() * 58;
          const rot = rng() * Math.PI;

          const grad = cCtx.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
          grad.addColorStop(0, 'rgba(90, 115, 145, 0.55)');
          grad.addColorStop(0.75, 'rgba(90, 115, 145, 0.18)');
          grad.addColorStop(1, 'rgba(90, 115, 145, 0)');
          cCtx.fillStyle = grad;
          cCtx.beginPath();
          cCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
          cCtx.fill();

          const bGrad = bCtx.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
          bGrad.addColorStop(0, 'rgba(128, 128, 128, 0.96)');
          bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
          bCtx.fillStyle = bGrad;
          bCtx.beginPath();
          bCtx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
          bCtx.fill();
        }
      } else {
        cCtx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        cCtx.fillRect(size * 0.495, 24, 5, 86);
        cCtx.fillRect(size * 0.495, 280, 5, 86);
      }
    }
  } else if (type === 'dirt_mud') {
    cCtx.fillStyle = isPro ? '#dbc8b2' : '#d4c8ba';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    if (isPro) {
      // Smooth warm clay wheel tracks (no gritty speckling)
      for (const rx of [size * 0.30, size * 0.70]) {
        const rutGrad = cCtx.createLinearGradient(rx - 40, 0, rx + 40, 0);
        rutGrad.addColorStop(0, 'rgba(120, 96, 72, 0)');
        rutGrad.addColorStop(0.5, 'rgba(112, 88, 66, 0.28)');
        rutGrad.addColorStop(1, 'rgba(120, 96, 72, 0)');
        cCtx.fillStyle = rutGrad;
        cCtx.fillRect(rx - 40, 0, 80, size);
      }
    }

    // Organic soil patches
    for (let i = 0; i < (isPro ? 42 : 45); i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = (isPro ? 32 : 18) + rng() * 58;
      const shade = Math.floor((isPro ? 162 : 135) + rng() * (isPro ? 46 : 85));
      const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, `rgba(${shade}, ${shade - 10}, ${shade - 22}, ${isPro ? 0.34 : 0.45})`);
      grad.addColorStop(1, 'rgba(180,170,160,0)');
      cCtx.fillStyle = grad;
      cCtx.beginPath();
      cCtx.arc(x, y, r, 0, Math.PI * 2);
      cCtx.fill();
    }
    const speckCount = isPro ? 1800 : 5000;
    for (let i = 0; i < speckCount; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const s = 1.2 + rng() * 3.0;
      const v = Math.floor((isPro ? 132 : 90) + rng() * (isPro ? 62 : 145));
      cCtx.fillStyle = `rgba(${v},${v - 10},${v - 18},${isPro ? 0.34 : 0.55})`;
      cCtx.fillRect(x, y, s, s);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, s, s);
    }
  } else if (type === 'gravel') {
    // Matte sandy-gray compacted/loose gravel with crisp stony aggregate
    cCtx.fillStyle = isPro ? '#dedad0' : '#d6d2c7';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7e7e7e';
    bCtx.fillRect(0, 0, size, size);

    // Subtle wheel track bands for road-like readability
    if (isPro) {
      for (const rx of [size * 0.30, size * 0.70]) {
        const gGrad = cCtx.createLinearGradient(rx - 38, 0, rx + 38, 0);
        gGrad.addColorStop(0, 'rgba(130, 120, 102, 0)');
        gGrad.addColorStop(0.5, 'rgba(118, 108, 92, 0.20)');
        gGrad.addColorStop(1, 'rgba(130, 120, 102, 0)');
        cCtx.fillStyle = gGrad;
        cCtx.fillRect(rx - 38, 0, 76, size);
      }
    }

    // Soft dusty tonal patches
    for (let i = 0; i < 36; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 26 + rng() * 64;
      const v = Math.floor(178 + rng() * 44);
      const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, `rgba(${v}, ${v - 4}, ${v - 10}, 0.28)`);
      grad.addColorStop(1, 'rgba(200,195,185,0)');
      cCtx.fillStyle = grad;
      cCtx.beginPath();
      cCtx.arc(x, y, r, 0, Math.PI * 2);
      cCtx.fill();
    }

    // Crisp granular pebbles & crushed limestone flecks
    const stoneCount = isPro ? 3600 : 5200;
    for (let i = 0; i < stoneCount; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const w = 1.6 + rng() * 3.8;
      const h = 1.4 + rng() * 3.2;
      const v = Math.floor(110 + rng() * 125);
      const warmShift = Math.floor((rng() - 0.5) * 16);
      cCtx.fillStyle = `rgba(${Math.min(255, v + warmShift)},${v},${Math.max(0, v - 8)},0.68)`;
      cCtx.fillRect(x, y, w, h);

      const bv = Math.floor(70 + rng() * 165);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, w, h);
    }
  } else if (type === 'snow_ice') {
    cCtx.fillStyle = isPro ? '#e6eef5' : '#edf3f8';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, size, size);

    if (isPro) {
      for (let i = 0; i < 20; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 34 + rng() * 76;
        const grad = cCtx.createRadialGradient(x, y, 4, x, y, r);
        grad.addColorStop(0, 'rgba(176, 206, 232, 0.28)');
        grad.addColorStop(1, 'rgba(230, 238, 245, 0)');
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.arc(x, y, r, 0, Math.PI * 2);
        cCtx.fill();
      }
    }

    // Soft frost drifts
    for (let i = 0; i < (isPro ? 90 : 140); i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 36 + rng() * 96;
      const angle = (rng() - 0.5) * 0.36;
      cCtx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.52)' : 'rgba(175,204,228,0.38)';
      cCtx.lineWidth = (isPro ? 2.4 : 1.5) + rng() * 3.2;
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      cCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      cCtx.stroke();

      bCtx.strokeStyle = rng() > 0.5 ? 'rgba(155,155,155,0.32)' : 'rgba(115,115,115,0.32)';
      bCtx.lineWidth = 2;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      bCtx.stroke();
    }
  } else {
    // Grass
    if (isPro) {
      // Tactile modeling-felt / flocked diorama turf with gentle broad mowing stripes
      cCtx.fillStyle = '#d4e2c7';
      cCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      cCtx.fillStyle = 'rgba(78, 108, 66, 0.14)';
      cCtx.fillRect(0, 0, size * 0.5, size);

      // Soft painterly warm/cool turf washes
      for (let i = 0; i < 48; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 34 + rng() * 78;
        const isWarm = rng() > 0.45;
        const grad = cCtx.createRadialGradient(x, y, 4, x, y, r);
        grad.addColorStop(
          0,
          isWarm ? 'rgba(138, 162, 106, 0.24)' : 'rgba(84, 114, 72, 0.24)'
        );
        grad.addColorStop(1, 'rgba(126, 146, 100, 0)');
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.arc(x, y, r, 0, Math.PI * 2);
        cCtx.fill();
      }

      // Fine modeling-felt / flock stipple clumps so turf never looks flat digital green
      for (let i = 0; i < 3800; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rad = 1.1 + rng() * 2.2;
        const v = Math.floor(156 + rng() * 58);
        cCtx.fillStyle = `rgba(${v - 16},${v},${v - 24},0.34)`;
        cCtx.fillRect(x, y, rad, rad);

        const bv = Math.floor(104 + rng() * 48);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, rad, rad);
      }

      // Delicate low-contrast flocked blades
      for (let i = 0; i < 1600; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const h = 4 + rng() * 7;
        const tilt = (rng() - 0.5) * 2.8;
        const v = Math.floor(168 + rng() * 42);
        cCtx.strokeStyle = `rgba(${v - 14},${v},${v - 22},0.38)`;
        cCtx.lineWidth = 1.5;
        cCtx.beginPath();
        cCtx.moveTo(x, y);
        cCtx.lineTo(x + tilt, y - h);
        cCtx.stroke();

        const bv = Math.floor(112 + rng() * 32);
        bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.beginPath();
        bCtx.moveTo(x, y);
        bCtx.lineTo(x + tilt, y - h);
        bCtx.stroke();
      }
    } else {
      // Minimal backup (preserved untouched)
      cCtx.fillStyle = '#bfd1b4';
      cCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, size, size);

      for (let i = 0; i < 9000; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const h = 4 + rng() * 8;
        const tilt = (rng() - 0.5) * 3;
        const v = Math.floor(145 + rng() * 95);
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

  // Clean coral-red & warm off-white matte blocks (Pastello Scandinavian palette)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? PASTELLO_PALETTE.curbCoralHex : PASTELLO_PALETTE.curbWhiteHex;
    ctx.fillRect(0, i * 64, 64, 64);
    ctx.fillStyle = 'rgba(28, 32, 38, 0.10)';
    ctx.fillRect(0, i * 64, 64, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHotWheelsCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Vivid glossy toy-track crimson red & pure crisp white stripes (Hot Wheels palette)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? HOT_WHEELS_PALETTE.curbRedHex : HOT_WHEELS_PALETTE.curbWhiteHex;
    ctx.fillRect(0, i * 64, 64, 64);
    ctx.fillStyle = 'rgba(12, 16, 22, 0.14)';
    ctx.fillRect(0, i * 64, 64, 2);
  }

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
  ctx.font = '700 54px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(zoneTitle, 512, 104, 936);

  ctx.fillStyle = accentHex;
  ctx.font = '600 32px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 512, 178, 936);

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
  ctx.clearRect(0, 0, size, size);

  // Soft wide underbody penumbra ellipse
  ctx.save();
  ctx.translate(128, 128);
  ctx.scale(0.84, 1.0);
  const outer = ctx.createRadialGradient(0, 0, 20, 0, 0, 122);
  outer.addColorStop(0, 'rgba(10, 14, 22, 0.88)');
  outer.addColorStop(0.55, 'rgba(10, 14, 22, 0.54)');
  outer.addColorStop(0.82, 'rgba(10, 14, 22, 0.16)');
  outer.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tight darker core directly beneath chassis sill
  ctx.save();
  ctx.translate(128, 128);
  ctx.scale(0.62, 0.84);
  const core = ctx.createRadialGradient(0, 0, 10, 0, 0, 96);
  core.addColorStop(0, 'rgba(6, 9, 14, 0.72)');
  core.addColorStop(0.68, 'rgba(6, 9, 14, 0.36)');
  core.addColorStop(1, 'rgba(6, 9, 14, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle grounded wheel contact ambient-occlusion pools (4 corners)
  const wheels: Array<[number, number]> = [
    [66, 56],
    [190, 56],
    [66, 200],
    [190, 200],
  ];
  for (const [wx, wy] of wheels) {
    const wg = ctx.createRadialGradient(wx, wy, 2, wx, wy, 30);
    wg.addColorStop(0, 'rgba(4, 6, 10, 0.72)');
    wg.addColorStop(0.55, 'rgba(4, 6, 10, 0.28)');
    wg.addColorStop(1, 'rgba(4, 6, 10, 0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(wx, wy, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- Session-Level Procedural Canvas & Texture Caches (never disposed by scene rigs) ---

const surfaceTextureCache = new Map<string, SurfaceTextureSet>();
const racingCurbTextureCache = new Map<string, THREE.CanvasTexture>();
const hotWheelsCurbTextureCache = new Map<string, THREE.CanvasTexture>();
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
  const effectiveStyle: GraphicStyle = style === 'hot_wheels' ? 'motorsport_pro' : style;
  const key = `${type}|${effectiveStyle}|${repeatX}|${repeatY}`;
  let entry = surfaceTextureCache.get(key);
  if (!entry) {
    // Reuse rendered canvases from an existing repeat variant if already drawn
    const basePrefix = `${type}|${effectiveStyle}|`;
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

export function getCachedHotWheelsCurbTexture(
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const key = `${repeatX}|${repeatY}`;
  let tex = hotWheelsCurbTextureCache.get(key);
  if (!tex) {
    const existing = hotWheelsCurbTextureCache.values().next().value as THREE.CanvasTexture | undefined;
    if (existing) {
      tex = new THREE.CanvasTexture(existing.image as HTMLCanvasElement);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = maxAnisotropy;
    } else {
      tex = createHotWheelsCurbTexture(maxAnisotropy);
    }
    tex.repeat.set(repeatX, repeatY);
    hotWheelsCurbTextureCache.set(key, tex);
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

/**
 * Builds a single-draw-call flocked/sponge diorama tree canopy from 4 overlapping smooth spheres.
 * Origin sits cleanly at base y = 0 so trunks anchor seamlessly beneath it.
 */
export function createDioramaTreeCrownGeometry(
  scaleRadius = 1.0,
  baseY = 2.0,
  heightStretch = 1.0
): THREE.BufferGeometry {
  const lobes: Array<[number, number, number, number]> = [
    [0.0, 2.55, 0.0, 1.55],
    [-0.95, 1.55, 0.55, 1.25],
    [0.98, 1.65, -0.45, 1.22],
    [0.12, 1.48, -0.98, 1.15],
  ];
  const parts: THREE.BufferGeometry[] = [];
  let totalVerts = 0;
  let totalIndices = 0;

  for (const [lx, ly, lz, lr] of lobes) {
    const s = new THREE.SphereGeometry(lr * scaleRadius, 11, 8);
    s.scale(1.04, 0.94 * heightStretch, 1.02);
    s.translate(lx * scaleRadius, baseY + ly * scaleRadius * heightStretch, lz * scaleRadius);
    s.computeVertexNormals();
    const pos = s.getAttribute('position');
    totalVerts += pos.count;
    totalIndices += s.index ? s.index.count : pos.count;
    parts.push(s);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vOff = 0;
  let iOff = 0;
  for (const p of parts) {
    const pos = p.getAttribute('position');
    const norm = p.getAttribute('normal');
    positions.set(pos.array as Float32Array, vOff * 3);
    normals.set(norm.array as Float32Array, vOff * 3);
    if (p.index) {
      const src = p.index.array;
      for (let k = 0; k < src.length; k++) {
        indices[iOff + k] = src[k] + vOff;
      }
      iOff += src.length;
    } else {
      for (let k = 0; k < pos.count; k++) {
        indices[iOff + k] = vOff + k;
      }
      iOff += pos.count;
    }
    vOff += pos.count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}
