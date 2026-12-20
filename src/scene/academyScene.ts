import * as THREE from 'three';
import {
  getAcademyGates,
  getAcademySignBoards,
  type AcademyConeRuntimeState,
  type AcademyGateDef,
  type AcademyLessonId,
  type AcademySignBoardDef,
} from '../academy/academyModel';
import type { EnvironmentConfig } from '../physics/environment';

export interface AcademySceneRig {
  group: THREE.Group;
  setLesson: (lessonId: AcademyLessonId, variant: string) => void;
  updateCones: (cones: AcademyConeRuntimeState[]) => void;
  updateEnvironmentVisuals: (env: EnvironmentConfig, wetness: number) => void;
  dispose: () => void;
}

function makeAsphaltTexture(
  variant: 'dry' | 'wet' | 'ice' | 'mud',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  if (variant === 'ice') {
    ctx.fillStyle = '#a7cde8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i++) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(120,175,215,0.24)';
      ctx.fillRect(x, y, 4, 2);
    }
  } else if (variant === 'mud') {
    ctx.fillStyle = '#5a4330';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 700; i++) {
      const x = (i * 61) % 256;
      const y = (i * 89) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(62,43,29,0.4)' : 'rgba(116,88,62,0.32)';
      ctx.fillRect(x, y, 3, 3);
    }
  } else {
    ctx.fillStyle = variant === 'wet' ? '#1f2632' : '#2a303c';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 800; i++) {
      const x = (i * 47) % 256;
      const y = (i * 83) % 256;
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeMeterRulerTexture(
  variant: 'dry' | 'wet' | 'ice',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle =
    variant === 'ice' ? '#9bc3df' : variant === 'wet' ? '#1f2633' : '#2a303c';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle grit
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect((i * 73) % 512, (i * 131) % 1024, 2, 2);
  }

  // Side lane lines
  ctx.fillStyle = variant === 'ice' ? '#f8fafc' : '#e2e8f0';
  ctx.fillRect(28, 0, 12, 1024);
  ctx.fillRect(472, 0, 12, 1024);

  // Draw 0m .. 100m ruler ticks along 100m length (top of canvas = z = 0, bottom = z = -100)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let m = 0; m <= 100; m += 10) {
    const y = (m / 100) * 1000 + 12;
    ctx.fillStyle = m === 0 ? '#f43f5e' : 'rgba(248, 250, 252, 0.72)';
    ctx.fillRect(44, y - 3, 424, m === 0 ? 10 : 4);
    ctx.font = 'bold 34px sans-serif';
    ctx.fillStyle = m === 0 ? '#fecdd3' : '#f8fafc';
    ctx.fillText(`${m} m`, 256, y + 26);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeSignTexture(sign: AcademySignBoardDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = sign.accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = sign.accent;
  ctx.fillRect(10, 10, 492, 34);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(sign.text, 256, sign.subtext ? 126 : 142, 460);

  if (sign.subtext) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 34px sans-serif';
    ctx.fillText(sign.subtext, 256, 200, 460);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGateBannerTexture(label: string, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(11, 15, 23, 0.88)';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 48, 470);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildAcademySceneRig(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): AcademySceneRig {
  const group = new THREE.Group();
  const lessonGroup = new THREE.Group();
  const conesGroup = new THREE.Group();
  group.add(lessonGroup);
  group.add(conesGroup);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];
  const texToDispose: THREE.Texture[] = [];

  // Shared static outer ground apron & perimeter horizon props
  const grassGeo = new THREE.PlaneGeometry(520, 520);
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x3b593f,
    roughness: 0.94,
    metalness: 0.02,
  });
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.rotation.x = -Math.PI / 2;
  grassMesh.position.y = -0.05;
  grassMesh.receiveShadow = !isSoftwareGl;
  group.add(grassMesh);

  // Subtle proving apron pad underneath center range
  const apronGeo = new THREE.PlaneGeometry(340, 380);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.88,
    metalness: 0.05,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.set(18, -0.03, 0);
  apronMesh.receiveShadow = !isSoftwareGl;
  group.add(apronMesh);

  // Stylized low-poly perimeter trees & hills for speed sensation
  const hillGeo = new THREE.ConeGeometry(28, 16, 7);
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x35513d,
    roughness: 0.95,
    flatShading: true,
  });
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2;
    const dist = 205 + (i % 3) * 28;
    const h = new THREE.Mesh(hillGeo, hillMat);
    h.position.set(Math.cos(ang) * dist, 7, Math.sin(ang) * dist);
    h.scale.set(1.2 + (i % 2) * 0.4, 0.8 + (i % 3) * 0.35, 1.2);
    group.add(h);
  }

  // Cone mesh pool keyed by cone id
  const coneBaseGeo = new THREE.BoxGeometry(0.42, 0.05, 0.42);
  const coneBodyGeo = new THREE.ConeGeometry(0.16, 0.56, 10);
  const coneStripeGeo = new THREE.CylinderGeometry(0.088, 0.118, 0.14, 10);
  const coneBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const coneOrangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48 });
  const coneApexMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.45,
    roughness: 0.4,
  });
  const coneObstacleMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.25,
    roughness: 0.45,
  });
  const coneStripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.4,
  });

  const coneMeshMap = new Map<string, THREE.Group>();

  let currentLessonKey = '';
  let wetRoadMats: THREE.MeshStandardMaterial[] = [];

  function trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    geosToDispose.push(g);
    return g;
  }
  function trackMat<T extends THREE.Material>(m: T): T {
    matsToDispose.push(m);
    return m;
  }
  function trackTex<T extends THREE.Texture>(t: T): T {
    texToDispose.push(t);
    return t;
  }

  function clearLessonMeshes(): void {
    while (lessonGroup.children.length > 0) {
      lessonGroup.remove(lessonGroup.children[0]);
    }
    while (conesGroup.children.length > 0) {
      conesGroup.remove(conesGroup.children[0]);
    }
    coneMeshMap.clear();
    wetRoadMats = [];

    while (geosToDispose.length > 0) geosToDispose.pop()?.dispose();
    while (matsToDispose.length > 0) matsToDispose.pop()?.dispose();
    while (texToDispose.length > 0) texToDispose.pop()?.dispose();
  }

  function addSignBoard(sign: AcademySignBoardDef): void {
    const g = new THREE.Group();
    g.position.set(sign.x, sign.y, sign.z);
    g.rotation.y = sign.yawRad;

    const postMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.4, roughness: 0.5 }));
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.5, 8));
    const postL = new THREE.Mesh(postGeo, postMat);
    postL.position.set(-1.1, 1.25, 0);
    const postR = new THREE.Mesh(postGeo, postMat);
    postR.position.set(1.1, 1.25, 0);
    g.add(postL, postR);

    const tex = trackTex(makeSignTexture(sign));
    const boardGeo = trackGeo(new THREE.BoxGeometry(2.8, 1.35, 0.1));
    const boardMat = trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }));
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, 2.25, 0);
    g.add(board);

    lessonGroup.add(g);
  }

  function addGate(gate: AcademyGateDef): void {
    const colorMap: Record<AcademyGateDef['color'], { hex: number; css: string }> = {
      cyan: { hex: 0x38bdf8, css: '#38bdf8' },
      amber: { hex: 0xf59e0b, css: '#f59e0b' },
      emerald: { hex: 0x10b981, css: '#10b981' },
      rose: { hex: 0xf43f5e, css: '#f43f5e' },
    };
    const col = colorMap[gate.color];

    const g = new THREE.Group();
    g.position.set(gate.x, gate.y, gate.z);
    g.rotation.y = gate.yawRad;

    const halfW = gate.widthM * 0.5 + 0.5;
    const pylonGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 4.3, 10));
    const pylonMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: col.hex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    const leftP = new THREE.Mesh(pylonGeo, pylonMat);
    leftP.position.set(-halfW, 2.15, 0);
    const rightP = new THREE.Mesh(pylonGeo, pylonMat);
    rightP.position.set(halfW, 2.15, 0);
    g.add(leftP, rightP);

    const bannerTex = trackTex(makeGateBannerTexture(gate.label, col.css));
    const bannerGeo = trackGeo(new THREE.PlaneGeometry(Math.min(11, halfW * 1.9), 1.05));
    const bannerMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: bannerTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 4.15, 0);
    g.add(banner);

    // Subtle ground threshold bar
    const stripGeo = trackGeo(new THREE.PlaneGeometry(gate.widthM, 0.45));
    const stripMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: col.hex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = 0.015;
    g.add(strip);

    lessonGroup.add(g);
  }

  function addCurvedRibbon(
    centerX: number,
    centerZ: number,
    innerR: number,
    outerR: number,
    thetaStart: number,
    thetaLength: number,
    y: number,
    mat: THREE.Material
  ): void {
    const geo = trackGeo(new THREE.RingGeometry(innerR, outerR, 44, 1, thetaStart, thetaLength));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(centerX, y, centerZ);
    mesh.receiveShadow = !isSoftwareGl;
    lessonGroup.add(mesh);
  }

  function setLesson(lessonId: AcademyLessonId, variant: string): void {
    const key = `${lessonId}|${variant}`;
    if (key === currentLessonKey) return;
    currentLessonKey = key;
    clearLessonMeshes();

    const dryTex = trackTex(makeAsphaltTexture('dry', maxAnisotropy));
    const wetTex = trackTex(makeAsphaltTexture('wet', maxAnisotropy));
    const iceTex = trackTex(makeAsphaltTexture('ice', maxAnisotropy));
    const mudTex = trackTex(makeAsphaltTexture('mud', maxAnisotropy));

    const makeTiledMat = (
      tex: THREE.CanvasTexture,
      repX: number,
      repY: number,
      rough: number,
      trackWet = false
    ) => {
      const cloned = trackTex(tex.clone());
      cloned.needsUpdate = true;
      cloned.repeat.set(repX, repY);
      const m = trackMat(
        new THREE.MeshStandardMaterial({
          map: cloned,
          roughness: rough,
          metalness: 0.08,
        })
      );
      if (trackWet) wetRoadMats.push(m);
      return m;
    };

    if (lessonId === 'braking_abs' || lessonId === 'cold_tires_ice') {
      const surfKind: 'dry' | 'wet' | 'ice' =
        lessonId === 'cold_tires_ice' || variant === 'ice'
          ? 'ice'
          : variant === 'dry'
            ? 'dry'
            : 'wet';
      const baseTex = surfKind === 'ice' ? iceTex : surfKind === 'wet' ? wetTex : dryTex;

      // Approach strip z = 165 .. 0
      const approachGeo = trackGeo(new THREE.PlaneGeometry(11, 165));
      const approachMat = makeTiledMat(baseTex, 2, 24, surfKind === 'ice' ? 0.35 : 0.78, surfKind === 'wet');
      const approach = new THREE.Mesh(approachGeo, approachMat);
      approach.rotation.x = -Math.PI / 2;
      approach.position.set(0, 0.0, 82.5);
      approach.receiveShadow = !isSoftwareGl;
      lessonGroup.add(approach);

      // Braking zone ruler z = 0 .. -105
      const rulerTex = trackTex(makeMeterRulerTexture(surfKind, maxAnisotropy));
      const rulerGeo = trackGeo(new THREE.PlaneGeometry(11, 105));
      const rulerMat = trackMat(
        new THREE.MeshStandardMaterial({
          map: rulerTex,
          roughness: surfKind === 'ice' ? 0.32 : surfKind === 'wet' ? 0.42 : 0.78,
          metalness: surfKind === 'wet' ? 0.14 : 0.05,
        })
      );
      if (surfKind === 'wet') wetRoadMats.push(rulerMat);
      const ruler = new THREE.Mesh(rulerGeo, rulerMat);
      ruler.rotation.x = -Math.PI / 2;
      ruler.position.set(0, 0.005, -52.5);
      ruler.receiveShadow = !isSoftwareGl;
      lessonGroup.add(ruler);

      // Run-off tail z = -105 .. -175
      const tailGeo = trackGeo(new THREE.PlaneGeometry(11, 70));
      const tail = new THREE.Mesh(tailGeo, approachMat);
      tail.rotation.x = -Math.PI / 2;
      tail.position.set(0, 0.0, -140);
      lessonGroup.add(tail);
    } else if (lessonId === 'corner_apex') {
      const roadMat = makeTiledMat(dryTex, 2, 26, 0.8);
      // Straight entry z = 165 .. -25 (length 190)
      const entryGeo = trackGeo(new THREE.PlaneGeometry(14, 190));
      const entry = new THREE.Mesh(entryGeo, roadMat);
      entry.rotation.x = -Math.PI / 2;
      entry.position.set(0, 0.0, 70);
      entry.receiveShadow = !isSoftwareGl;
      lessonGroup.add(entry);

      // 90-deg right curve around (32, -25): R = 25..39
      const arcMat = makeTiledMat(dryTex, 10, 2, 0.8);
      addCurvedRibbon(32, -25, 25, 39, Math.PI * 0.5, Math.PI * 0.5, 0.002, arcMat);

      // Exit straight x = 32 .. 125 at z = -57 (length 93)
      const exitGeo = trackGeo(new THREE.PlaneGeometry(93, 14));
      const exit = new THREE.Mesh(exitGeo, makeTiledMat(dryTex, 14, 2, 0.8));
      exit.rotation.x = -Math.PI / 2;
      exit.position.set(78.5, 0.0, -57);
      exit.receiveShadow = !isSoftwareGl;
      lessonGroup.add(exit);

      // Inner Apex raised red/white curb R = 24.4 .. 26.2
      const curbMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.65 })
      );
      addCurvedRibbon(32, -25, 24.4, 26.2, Math.PI * 0.5, Math.PI * 0.5, 0.065, curbMat);

      // Highlighted glowing emerald Ideal Racing Ribbon toward Apex (14.5, -42.5)
      const idealMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      addCurvedRibbon(32, -25, 26.8, 28.8, Math.PI * 0.52, Math.PI * 0.46, 0.015, idealMat);
      const entryGuideGeo = trackGeo(new THREE.PlaneGeometry(2.0, 95));
      const entryGuide = new THREE.Mesh(entryGuideGeo, idealMat);
      entryGuide.rotation.x = -Math.PI / 2;
      entryGuide.position.set(-3.8, 0.014, 25);
      lessonGroup.add(entryGuide);
    } else if (lessonId === 'kamm_circle' || lessonId === 'understeer_recovery') {
      const isWet = lessonId === 'understeer_recovery';
      const tex = isWet ? wetTex : dryTex;
      const centerX = isWet ? 38 : 44;
      const centerZ = isWet ? 10 : -15;
      const rad = isWet ? 38 : 44;
      const arcSpan = isWet ? Math.PI * 0.58 : Math.PI * 0.66;

      const roadMat = makeTiledMat(tex, 2, 22, isWet ? 0.36 : 0.8, isWet);
      const straightLen = 175 - centerZ;
      const straightGeo = trackGeo(new THREE.PlaneGeometry(14.5, straightLen));
      const straight = new THREE.Mesh(straightGeo, roadMat);
      straight.rotation.x = -Math.PI / 2;
      straight.position.set(0, 0.0, centerZ + straightLen * 0.5);
      lessonGroup.add(straight);

      addCurvedRibbon(
        centerX,
        centerZ,
        rad - 7.4,
        rad + 7.4,
        Math.PI - arcSpan,
        arcSpan,
        0.002,
        makeTiledMat(tex, 12, 2, isWet ? 0.36 : 0.8, isWet)
      );

      const guideMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: isWet ? 0x38bdf8 : 0xf59e0b,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        })
      );
      addCurvedRibbon(centerX, centerZ, rad - 1.0, rad + 1.0, Math.PI - arcSpan, arcSpan, 0.014, guideMat);
    } else if (lessonId === 'narrow_slalom' || lessonId === 'moose_test') {
      const w = lessonId === 'moose_test' ? 17 : 10;
      const roadGeo = trackGeo(new THREE.PlaneGeometry(w, 250));
      const roadMat = makeTiledMat(dryTex, 3, 36, 0.8);
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(lessonId === 'moose_test' ? -2.4 : 0, 0, 25);
      lessonGroup.add(road);

      const lineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      const lineGeo = trackGeo(new THREE.PlaneGeometry(0.18, 175));
      const lx = new THREE.Mesh(lineGeo, lineMat);
      lx.rotation.x = -Math.PI / 2;
      lx.position.set(lessonId === 'moose_test' ? -2.5 : -4.4, 0.012, 0);
      const rx = new THREE.Mesh(lineGeo, lineMat);
      rx.rotation.x = -Math.PI / 2;
      rx.position.set(lessonId === 'moose_test' ? 2.4 : 4.4, 0.012, 0);
      lessonGroup.add(lx, rx);
    } else if (lessonId === 'slippery_hill_start') {
      const slope = 0.165;
      const rampLen = 85;
      const totalHeight = rampLen * slope; // 14.025m
      const hyp = Math.hypot(rampLen, totalHeight);
      const pitchAngle = Math.atan(slope);
      const isMud = variant === 'mud';
      const deckMat = makeTiledMat(isMud ? mudTex : wetTex, 2, 16, isMud ? 0.86 : 0.34, !isMud);

      // Flat approach z = 45 .. 20
      const baseGeo = trackGeo(new THREE.PlaneGeometry(12, 25));
      const baseDeck = new THREE.Mesh(baseGeo, deckMat);
      baseDeck.rotation.x = -Math.PI / 2;
      baseDeck.position.set(0, 0.005, 32.5);
      lessonGroup.add(baseDeck);

      // Sloped 16.5% deck from (0, 0, 20) to (0, 14.025, -65)
      const rampGeo = trackGeo(new THREE.BoxGeometry(12, 0.45, hyp));
      const rampMesh = new THREE.Mesh(rampGeo, deckMat);
      rampMesh.position.set(0, totalHeight * 0.5 - 0.22, 20 - rampLen * 0.5);
      rampMesh.rotation.x = pitchAngle;
      rampMesh.receiveShadow = !isSoftwareGl;
      lessonGroup.add(rampMesh);

      // Summit flat deck z = -65 .. -100
      const topGeo = trackGeo(new THREE.BoxGeometry(12, 0.45, 35));
      const topDeck = new THREE.Mesh(topGeo, makeTiledMat(dryTex, 2, 6, 0.8));
      topDeck.position.set(0, totalHeight - 0.22, -82.5);
      lessonGroup.add(topDeck);

      // Structural pillars underneath the elevated ramp
      const pillarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 }));
      for (const pz of [-10, -35, -60, -85]) {
        const h = pz <= -65 ? totalHeight : (20 - pz) * slope;
        const pGeo = trackGeo(new THREE.BoxGeometry(1.1, h, 1.1));
        const pL = new THREE.Mesh(pGeo, pillarMat);
        pL.position.set(-4.8, h * 0.5 - 0.2, pz);
        const pR = new THREE.Mesh(pGeo, pillarMat);
        pR.position.set(4.8, h * 0.5 - 0.2, pz);
        lessonGroup.add(pL, pR);
      }
    } else if (lessonId === 'mu_split') {
      // Left dry asphalt (x = -6 .. 0)
      const leftGeo = trackGeo(new THREE.PlaneGeometry(6.2, 310));
      const leftRoad = new THREE.Mesh(leftGeo, makeTiledMat(dryTex, 1.5, 44, 0.8));
      leftRoad.rotation.x = -Math.PI / 2;
      leftRoad.position.set(-3.1, 0.002, 10);
      lessonGroup.add(leftRoad);

      // Right split shoulder (x = 0 .. +5.5): mud or ice
      const isIce = variant === 'ice';
      const rightGeo = trackGeo(new THREE.PlaneGeometry(5.5, 310));
      const rightRoad = new THREE.Mesh(
        rightGeo,
        makeTiledMat(isIce ? iceTex : mudTex, 1.5, 44, isIce ? 0.3 : 0.88)
      );
      rightRoad.rotation.x = -Math.PI / 2;
      rightRoad.position.set(2.75, 0.002, 10);
      lessonGroup.add(rightRoad);

      // Crisp yellow split divider at x = 0
      const divGeo = trackGeo(new THREE.PlaneGeometry(0.24, 310));
      const divMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      const div = new THREE.Mesh(divGeo, divMat);
      div.rotation.x = -Math.PI / 2;
      div.position.set(0, 0.012, 10);
      lessonGroup.add(div);
    } else if (lessonId === 'aquaplaning') {
      const roadGeo = trackGeo(new THREE.PlaneGeometry(12, 320));
      const roadMat = makeTiledMat(wetTex, 2, 46, 0.28, true);
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.002, 10);
      lessonGroup.add(road);

      // Glossy standing water pool z = +10 .. -108
      const waterGeo = trackGeo(new THREE.PlaneGeometry(11.4, 118));
      const waterMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.44,
          roughness: 0.08,
          metalness: 0.35,
        })
      );
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, 0.016, -49);
      lessonGroup.add(water);
    } else if (lessonId === 'oversteer_kickplate') {
      const approachGeo = trackGeo(new THREE.PlaneGeometry(11, 105));
      const approach = new THREE.Mesh(approachGeo, makeTiledMat(dryTex, 2, 16, 0.8));
      approach.rotation.x = -Math.PI / 2;
      approach.position.set(0, 0.002, 62.5);
      lessonGroup.add(approach);

      // Hydraulic steel & amber kickplate strip at z = +10 .. +4
      const kpGeo = trackGeo(new THREE.PlaneGeometry(10.5, 6));
      const kpMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0x78350f,
          emissiveIntensity: 0.35,
          roughness: 0.25,
          metalness: 0.55,
        })
      );
      const kpMesh = new THREE.Mesh(kpGeo, kpMat);
      kpMesh.rotation.x = -Math.PI / 2;
      kpMesh.position.set(0, 0.015, 7);
      lessonGroup.add(kpMesh);

      // Wide wet recovery apron z = +4 .. -92
      const apronGeo2 = trackGeo(new THREE.PlaneGeometry(34, 96));
      const apronMesh2 = new THREE.Mesh(apronGeo2, makeTiledMat(wetTex, 6, 16, 0.32, true));
      apronMesh2.rotation.x = -Math.PI / 2;
      apronMesh2.position.set(0, 0.002, -44);
      lessonGroup.add(apronMesh2);
    } else if (lessonId === 'circular_skidpad') {
      // Wet circular skidpad ring around (0, -45): R = 11 .. 36
      const ringMat = makeTiledMat(wetTex, 14, 14, 0.32, true);
      addCurvedRibbon(0, -45, 11.2, 36.5, 0, Math.PI * 2, 0.004, ringMat);

      // Center island grass/curb disc
      const islandGeo = trackGeo(new THREE.CircleGeometry(11.2, 36));
      const islandMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b593f, roughness: 0.9 }));
      const island = new THREE.Mesh(islandGeo, islandMat);
      island.rotation.x = -Math.PI / 2;
      island.position.set(0, 0.008, -45);
      lessonGroup.add(island);

      // Target concentric drift reference rings
      const ringLineMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      );
      addCurvedRibbon(0, -45, 21.8, 22.3, 0, Math.PI * 2, 0.015, ringLineMat);
    }

    // Build signs & gates defined for this lesson
    for (const sign of getAcademySignBoards(lessonId)) {
      addSignBoard(sign);
    }
    for (const gate of getAcademyGates(lessonId)) {
      addGate(gate);
    }
  }

  function getOrCreateConeMesh(cone: AcademyConeRuntimeState): THREE.Group {
    const existing = coneMeshMap.get(cone.id);
    if (existing) return existing;

    const cg = new THREE.Group();
    const base = new THREE.Mesh(coneBaseGeo, coneBaseMat);
    base.position.y = 0.025;

    const bodyMat =
      cone.role === 'apex'
        ? coneApexMat
        : cone.role === 'obstacle'
          ? coneObstacleMat
          : coneOrangeMat;
    const body = new THREE.Mesh(coneBodyGeo, bodyMat);
    body.position.y = 0.28;
    body.castShadow = !isSoftwareGl;

    const stripe = new THREE.Mesh(coneStripeGeo, coneStripeMat);
    stripe.position.y = 0.27;

    cg.add(base, body, stripe);
    conesGroup.add(cg);
    coneMeshMap.set(cone.id, cg);
    return cg;
  }

  function updateCones(cones: AcademyConeRuntimeState[]): void {
    const activeIds = new Set<string>();
    for (const c of cones) {
      activeIds.add(c.id);
      const mesh = getOrCreateConeMesh(c);
      mesh.visible = true;
      mesh.position.set(c.x, c.y, c.z);
      mesh.rotation.set(c.tiltX, 0, c.tiltZ);
    }
    for (const [id, mesh] of coneMeshMap.entries()) {
      if (!activeIds.has(id)) {
        mesh.visible = false;
      }
    }
  }

  function updateEnvironmentVisuals(env: EnvironmentConfig, wetness: number): void {
    const wetBlend = env.weather === 'storm' ? Math.max(0.75, wetness) : env.weather === 'light_rain' ? Math.max(0.45, wetness) : wetness;
    for (const m of wetRoadMats) {
      m.roughness = THREE.MathUtils.lerp(0.68, 0.22, wetBlend);
      m.metalness = THREE.MathUtils.lerp(0.06, 0.28, wetBlend);
    }
  }

  function dispose(): void {
    clearLessonMeshes();
    grassGeo.dispose();
    grassMat.dispose();
    apronGeo.dispose();
    apronMat.dispose();
    hillGeo.dispose();
    hillMat.dispose();
    coneBaseGeo.dispose();
    coneBodyGeo.dispose();
    coneStripeGeo.dispose();
    coneBaseMat.dispose();
    coneOrangeMat.dispose();
    coneApexMat.dispose();
    coneObstacleMat.dispose();
    coneStripeMat.dispose();
  }

  return {
    group,
    setLesson,
    updateCones,
    updateEnvironmentVisuals,
    dispose,
  };
}
