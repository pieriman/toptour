import * as THREE from 'three';
import {
  evalLocalCenterline,
  localPointToWorld,
  normalizeYawRad,
  orderTrackBlocks,
  type CustomTrack,
} from '../tracks/trackModel';
import { TOP_GEAR_TRANSFORM } from '../tracks/specialTestTracks';

export interface TopGearAerodromeRig {
  group: THREE.Group;
  dispose: () => void;
}

/** Creates a crisp painted "07" + threshold piano-key decal matching Dunsfold's main runway */
function createRunwayThresholdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  // Piano key stripes across runway width
  const keys = 6;
  const padX = 20;
  const usableW = canvas.width - padX * 2;
  const step = usableW / keys;
  for (let i = 0; i < keys; i++) {
    ctx.fillRect(padX + i * step + 5, 36, step - 10, 170);
  }

  // Painted "07" runway designation below threshold keys
  ctx.font = 'bold 124px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  ctx.fillText('07', canvas.width / 2, 345);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a high-contrast motorsport chevron arrow texture pointing left or right */
function createChevronTexture(direction: 'left' | 'right'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle amber frame border
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  // Three bold yellow chevrons pointing in the corner direction
  ctx.fillStyle = '#facc15';
  const dir = direction === 'right' ? 1 : -1;
  const centers = [116, 256, 396];
  for (const cx of centers) {
    ctx.beginPath();
    ctx.moveTo(cx - 52 * dir, 28);
    ctx.lineTo(cx + 8 * dir, 28);
    ctx.lineTo(cx + 62 * dir, 96);
    ctx.lineTo(cx + 8 * dir, 164);
    ctx.lineTo(cx - 52 * dir, 164);
    ctx.lineTo(cx + 4 * dir, 96);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a large readable roadside corner signboard texture */
function createCornerSignTexture(
  title: string,
  subtitle: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 240;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Left & right accent bars + outer border
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, canvas.width, 18);
  ctx.fillRect(0, canvas.height - 18, canvas.width, 18);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 68px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(title, canvas.width / 2, 102);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 38px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a crisp painted asphalt directional arrow pointing forward (-Z / top of canvas) */
function createAsphaltArrowTexture(colorHex: string, label?: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = colorHex;
  // Arrowhead pointing UP (-Z forward when rotated -PI/2 around X)
  ctx.beginPath();
  ctx.moveTo(128, 22);
  ctx.lineTo(234, 152);
  ctx.lineTo(172, 152);
  ctx.lineTo(172, 268);
  ctx.lineTo(84, 268);
  ctx.lineTo(84, 152);
  ctx.lineTo(22, 152);
  ctx.closePath();
  ctx.fill();

  if (label) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(14, 286, 228, 76);
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 286, 228, 76);
    ctx.fillStyle = colorHex;
    ctx.font = 'bold 40px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 326);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a wide asphalt split-direction placard for figure-8 crossing approaches */
function createCrossingLegendSignTexture(
  header: string,
  line1: string,
  line2: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 896;
  canvas.height = 300;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0a101d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 42px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(header, canvas.width / 2, 58);

  // Line 1: 1st Pass (yellow)
  ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
  ctx.fillRect(36, 98, canvas.width - 72, 76);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 48px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(line1, canvas.width / 2, 136);

  // Line 2: 2nd Pass (cyan)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.fillRect(36, 192, canvas.width - 72, 76);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 48px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(line2, canvas.width / 2, 230);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Checks whether world point (x, z) is inside either of the two flat figure-8
 * crossing corridors (central runway X-intersection and NW Wilson/Follow-Through cross),
 * ensuring no orange cone, tire stack, chevron, or signboard post ever blocks the driving path.
 */
function isNearFigure8Crossing(x: number, z: number): boolean {
  const c1 = TOP_GEAR_TRANSFORM.uvToWorld(0.56, 0.52); // central X runway crossing
  const c2 = TOP_GEAR_TRANSFORM.uvToWorld(0.35, 0.37); // NW Wilson / Follow-Through overlap
  return (
    Math.hypot(x - c1.x, z - c1.z) < 62 ||
    Math.hypot(x - c2.x, z - c2.z) < 42
  );
}

/**
 * Builds the flat Dunsfold Aerodrome visual layer under the Top Gear Test Track:
 * - Crossed dark-gray military runways (07/25 & 14/32) + Hammerhead apron + service pads
 * - Runway dashed centerlines & painted "07" threshold markings
 * - Painted white track edge stripes along the entire 2.82 km circuit
 * - Orange traffic cones & rubber tire stacks strictly outside the figure-8 crossing
 * - Gray industrial hangars framing the northern perimeter (matching the attached map)
 */
export function buildTopGearAerodromeRig(
  track: CustomTrack,
  isSoftwareGl: boolean
): TopGearAerodromeRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const uv = (u: number, v: number) => TOP_GEAR_TRANSFORM.uvToWorld(u, v);

  // Broad flat grass airfield base hiding the outer seam cleanly
  const airfieldMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x3b4d32,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const airfield = new THREE.Mesh(keep(new THREE.PlaneGeometry(2400, 1800)), airfieldMat);
  airfield.rotation.x = -Math.PI / 2;
  airfield.position.y = -0.025;
  airfield.receiveShadow = !isSoftwareGl;
  group.add(airfield);

  // Weathered dark-gray tarmac runway material (sits strictly underneath the 0.035m track deck)
  const tarmacMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x383d44,
      roughness: 0.9,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  );
  const apronMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x4b515a,
      roughness: 0.92,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    })
  );
  const dashWhiteMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const trackWhiteStripeMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    })
  );

  // Helper to lay a flat tarmac strip between two normalized (u,v) points
  const addTarmacStrip = (
    u1: number,
    v1: number,
    u2: number,
    v2: number,
    widthM: number,
    yLevel: number,
    mat: THREE.Material,
    withCenterDashes = false
  ) => {
    const a = uv(u1, v1);
    const b = uv(u2, v2);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const geo = keep(new THREE.PlaneGeometry(widthM, len));
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((a.x + b.x) * 0.5, yLevel, (a.z + b.z) * 0.5);
    mesh.rotation.y = yaw;
    mesh.receiveShadow = !isSoftwareGl;
    group.add(mesh);

    if (withCenterDashes) {
      const dashLen = 14;
      const gap = 22;
      const count = Math.floor(len / (dashLen + gap));
      if (count > 0) {
        const dashGeo = keep(new THREE.PlaneGeometry(0.9, dashLen));
        dashGeo.rotateX(-Math.PI / 2);
        const dashes = new THREE.InstancedMesh(dashGeo, dashWhiteMat, count);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < count; i++) {
          const frac = ((i + 0.5) * (dashLen + gap)) / len;
          dummy.position.set(a.x + dx * frac, yLevel + 0.008, a.z + dz * frac);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          dashes.setMatrixAt(i, dummy.matrix);
        }
        dashes.instanceMatrix.needsUpdate = true;
        group.add(dashes);
      }
    }
  };

  // 1. Main Runway 07/25 (SW -> NE, ~52m wide)
  addTarmacStrip(0.01, 0.90, 1.04, 0.30, 52, 0.004, tarmacMat, true);

  // 2. Diagonal Cross Runway 14/32 (NW -> SE, ~46m wide)
  addTarmacStrip(0.31, 0.33, 1.03, 0.93, 46, 0.006, tarmacMat, true);

  // 3. Hammerhead SW concrete apron & turning pad
  addTarmacStrip(0.02, 0.91, 0.25, 0.72, 74, 0.002, apronMat, false);

  // 4. North perimeter hangar aprons (behind Start/Finish, Crooner & Wilson)
  addTarmacStrip(0.38, 0.16, 0.53, 0.12, 62, 0.002, apronMat, false);
  addTarmacStrip(0.64, 0.04, 0.99, -0.02, 68, 0.002, apronMat, false);

  // 5. Painted "07" runway threshold markings on main runway (matching image_9b85b4ac.png)
  const thresholdTex = keep(createRunwayThresholdTexture());
  const thresholdMat = keep(
    new THREE.MeshBasicMaterial({
      map: thresholdTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const thA = uv(0.20, 0.79);
  const thB = uv(0.28, 0.745);
  const thYaw = Math.atan2(thB.x - thA.x, thB.z - thA.z);
  const thGeo = keep(new THREE.PlaneGeometry(36, 46));
  thGeo.rotateX(-Math.PI / 2);
  const thMesh = new THREE.Mesh(thGeo, thresholdMat);
  thMesh.position.set(thA.x, 0.015, thA.z);
  thMesh.rotation.y = thYaw;
  group.add(thMesh);

  // 6. Painted white edge lines along the entire 2.82 km circuit + corner cone/tire coordinates
  const ordered = orderTrackBlocks(track.blocks);
  const stripePositions: number[] = [];
  const stripeIndices: number[] = [];
  let vertCursor = 0;

  const conePositions: Array<[number, number]> = [];
  const tirePositions: Array<[number, number, number]> = [];
  const chevronSpecs: Array<{
    x: number;
    z: number;
    fx: number;
    fz: number;
    direction: 'left' | 'right';
  }> = [];
  const tireCorners = new Set([
    'Wilson',
    'Chicago',
    'Hammerhead',
    'Bacharach',
    'Gambon',
  ]);

  for (let bi = 0; bi < ordered.length; bi++) {
    const blk = ordered[bi];
    const segs = 10;
    const isCornerZone =
      blk.streetName &&
      blk.streetName !== 'Start / Finish' &&
      blk.streetName !== 'Crooner Curve';

    for (const side of [-1, 1] as const) {
      const startVert = vertCursor;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const c = evalLocalCenterline(blk, u);
        const wInner = side * (c.halfW - 0.12);
        const wOuter = side * (c.halfW + 0.28);
        const pIn = localPointToWorld(blk, c.x + c.rx * wInner, 0, c.z + c.rz * wInner);
        const pOut = localPointToWorld(blk, c.x + c.rx * wOuter, 0, c.z + c.rz * wOuter);
        const yStripe = 0.05;
        stripePositions.push(pIn.wx, yStripe, pIn.wz, pOut.wx, yStripe, pOut.wz);
        vertCursor += 2;

        if (s < segs) {
          const i0 = startVert + s * 2;
          const i1 = i0 + 1;
          const i2 = i0 + 2;
          const i3 = i0 + 3;
          if (side < 0) {
            stripeIndices.push(i0, i2, i1, i1, i2, i3);
          } else {
            stripeIndices.push(i0, i1, i2, i1, i3, i2);
          }
        }
      }
    }

    // Place orange cones along corner edges & tire stacks outside tight runoff corners
    // (strictly skipping both figure-8 crossing zones!)
    const mid = evalLocalCenterline(blk, 0.5);
    const mw = localPointToWorld(blk, mid.x, 0, mid.z);
    if (!isNearFigure8Crossing(mw.wx, mw.wz)) {
      if (isCornerZone) {
        for (const side of [-1, 1] as const) {
          const edgeOffset = side * (mid.halfW + 1.15);
          const cw = localPointToWorld(
            blk,
            mid.x + mid.rx * edgeOffset,
            0,
            mid.z + mid.rz * edgeOffset
          );
          if (!isNearFigure8Crossing(cw.wx, cw.wz)) {
            conePositions.push([cw.wx, cw.wz]);
          }
        }
      }
      if (blk.streetName && tireCorners.has(blk.streetName) && bi % 2 === 0) {
        const yaw = blk.entryYawRad;
        // Put tire barrier outside track edge (+5.8m runoff so never intrudes on line)
        const tw = localPointToWorld(
          blk,
          mid.x + mid.rx * (mid.halfW + 5.8),
          0,
          mid.z + mid.rz * (mid.halfW + 5.8)
        );
        if (!isNearFigure8Crossing(tw.wx, tw.wz)) {
          tirePositions.push([tw.wx, tw.wz, yaw]);
        }
      }

      // Compute signed turn angle to place bright yellow chevron arrow boards on the OUTSIDE of curves
      const prevBlk = ordered[(bi - 1 + ordered.length) % ordered.length];
      const nextBlk = ordered[(bi + 1) % ordered.length];
      const turnDelta = normalizeYawRad(nextBlk.entryYawRad - prevBlk.entryYawRad);
      if (Math.abs(turnDelta) > 0.11 && (bi % 2 === 0 || Math.abs(turnDelta) > 0.28)) {
        // +yaw (CCW) = left turn -> outside is RIGHT (+1); -yaw (CW) = right turn -> outside is LEFT (-1)
        const turnDir: 'left' | 'right' = turnDelta > 0 ? 'left' : 'right';
        const outsideSign: -1 | 1 = turnDelta > 0 ? 1 : -1;
        const chevW = localPointToWorld(
          blk,
          mid.x + mid.rx * outsideSign * (mid.halfW + 3.4),
          0,
          mid.z + mid.rz * outsideSign * (mid.halfW + 3.4)
        );
        if (!isNearFigure8Crossing(chevW.wx, chevW.wz)) {
          const cos = Math.cos(blk.entryYawRad);
          const sin = Math.sin(blk.entryYawRad);
          const fx = mid.tx * cos + mid.tz * sin;
          const fz = -mid.tx * sin + mid.tz * cos;
          const fl = Math.hypot(fx, fz) || 1;
          chevronSpecs.push({
            x: chevW.wx,
            z: chevW.wz,
            fx: fx / fl,
            fz: fz / fl,
            direction: turnDir,
          });
        }
      }
    }
  }

  if (stripePositions.length > 0) {
    const stripeGeo = keep(new THREE.BufferGeometry());
    stripeGeo.setAttribute('position', new THREE.Float32BufferAttribute(stripePositions, 3));
    stripeGeo.setIndex(stripeIndices);
    stripeGeo.computeVertexNormals();
    const stripeMesh = new THREE.Mesh(stripeGeo, trackWhiteStripeMat);
    group.add(stripeMesh);
  }

  // Instanced orange cones
  if (conePositions.length > 0) {
    const coneGeo = keep(new THREE.ConeGeometry(0.28, 0.78, 8));
    coneGeo.translate(0, 0.39, 0);
    const coneMat = keep(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        roughness: 0.45,
        metalness: 0.05,
      })
    );
    const cones = new THREE.InstancedMesh(coneGeo, coneMat, conePositions.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < conePositions.length; i++) {
      dummy.position.set(conePositions[i][0], 0.03, conePositions[i][1]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      cones.setMatrixAt(i, dummy.matrix);
    }
    cones.instanceMatrix.needsUpdate = true;
    cones.computeBoundingSphere();
    group.add(cones);
  }

  // Instanced outer tire barrier stacks (dark rubber cylinders stacked 2 high)
  if (tirePositions.length > 0) {
    const stackCount = tirePositions.length * 3;
    const tireGeo = keep(new THREE.CylinderGeometry(0.45, 0.45, 0.95, 10));
    tireGeo.translate(0, 0.475, 0);
    const tireMat = keep(
      new THREE.MeshStandardMaterial({
        color: 0x1e2024,
        roughness: 0.92,
        metalness: 0.05,
      })
    );
    const tires = new THREE.InstancedMesh(tireGeo, tireMat, stackCount);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < tirePositions.length; i++) {
      const [tx, tz, yaw] = tirePositions[i];
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      for (let k = -1; k <= 1; k++) {
        dummy.position.set(tx + fx * k * 1.05, 0, tz + fz * k * 1.05);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        tires.setMatrixAt(idx++, dummy.matrix);
      }
    }
    tires.instanceMatrix.needsUpdate = true;
    tires.computeBoundingSphere();
    group.add(tires);
  }

  // 6b. Outer corner chevron arrow boards (yellow <<< / >>> facing oncoming drivers)
  const postMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.72,
    })
  );
  const signBackMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.65,
      metalness: 0.25,
    })
  );
  if (chevronSpecs.length > 0) {
    const chevLeftMat = keep(
      new THREE.MeshBasicMaterial({ map: keep(createChevronTexture('left')) })
    );
    const chevRightMat = keep(
      new THREE.MeshBasicMaterial({ map: keep(createChevronTexture('right')) })
    );
    const chevBoardGeo = keep(new THREE.BoxGeometry(4.2, 1.58, 0.16));
    const chevFaceGeo = keep(new THREE.PlaneGeometry(4.1, 1.5));
    const chevPostGeo = keep(new THREE.CylinderGeometry(0.08, 0.1, 2.35, 8));

    for (const ch of chevronSpecs) {
      const g = new THREE.Group();
      g.position.set(ch.x, 0, ch.z);
      // Local +Z faces oncoming driver (-fx, -fz)
      g.rotation.y = Math.atan2(-ch.fx, -ch.fz);

      const postL = new THREE.Mesh(chevPostGeo, postMat);
      postL.position.set(-1.35, 1.175, -0.02);
      g.add(postL);
      const postR = new THREE.Mesh(chevPostGeo, postMat);
      postR.position.set(1.35, 1.175, -0.02);
      g.add(postR);

      const board = new THREE.Mesh(chevBoardGeo, signBackMat);
      board.position.set(0, 2.05, 0);
      g.add(board);

      const faceMat = ch.direction === 'right' ? chevRightMat : chevLeftMat;
      const front = new THREE.Mesh(chevFaceGeo, faceMat);
      front.position.set(0, 2.05, 0.09);
      g.add(front);

      const back = new THREE.Mesh(chevFaceGeo, faceMat);
      back.position.set(0, 2.05, -0.09);
      back.rotation.y = Math.PI;
      g.add(back);

      group.add(g);
    }
  }

  // 6c. Large corner name boards along the circuit + Start/Finish banner board
  const cornerSignMeta: Array<{
    u: number;
    v: number;
    streetName: string;
    title: string;
    subtitle: string;
    accent: string;
    preferredSide: -1 | 1;
    backBlocks: number;
  }> = [
    { u: 0.855, v: 0.075, streetName: 'Start / Finish', title: 'START / FINISH', subtitle: 'TOP GEAR · 2.82 KM', accent: '#10b981', preferredSide: 1, backBlocks: 1 },
    { u: 0.618, v: 0.194, streetName: 'Crooner Curve', title: '1 · CROONER CURVE', subtitle: 'ESSE VELOCE  ← →', accent: '#facc15', preferredSide: 1, backBlocks: 3 },
    { u: 0.342, v: 0.308, streetName: 'Wilson', title: '2 · WILSON', subtitle: '1° PASS · SINISTRA  ↙', accent: '#facc15', preferredSide: 1, backBlocks: 4 },
    { u: 0.445, v: 0.496, streetName: 'Chicago', title: '3 · CHICAGO', subtitle: '1° PASS · DESTRA  →', accent: '#facc15', preferredSide: 1, backBlocks: 2 },
    { u: 0.088, v: 0.942, streetName: 'Hammerhead', title: '4 · HAMMERHEAD', subtitle: 'CHICANE  ↙  TORNANTE  ↻', accent: '#f97316', preferredSide: -1, backBlocks: 5 },
    { u: 0.358, v: 0.372, streetName: 'Follow-Through', title: '5 · FOLLOW-THROUGH', subtitle: '2° PASS · DESTRA  ↘', accent: '#38bdf8', preferredSide: -1, backBlocks: 5 },
    { u: 0.688, v: 0.514, streetName: 'Bentley', title: '6 · BENTLEY', subtitle: '2° PASS · DRITTO  ↗', accent: '#38bdf8', preferredSide: 1, backBlocks: 1 },
    { u: 0.968, v: 0.298, streetName: 'Bacharach', title: '7 · BACHARACH', subtitle: 'AMPIA SINISTRA  ←', accent: '#facc15', preferredSide: 1, backBlocks: 4 },
    { u: 0.892, v: 0.056, streetName: 'Gambon', title: '8 · GAMBON', subtitle: 'FINALE SINISTRA  ←', accent: '#f43f5e', preferredSide: 1, backBlocks: 3 },
  ];

  const minClearanceToAnyRoad = (wx: number, wz: number): number => {
    let minD = Infinity;
    for (let i = 0; i < ordered.length; i++) {
      const m = localPointToWorld(ordered[i], 0, 0, 0);
      const hw = evalLocalCenterline(ordered[i], 0.5).halfW;
      const d = Math.hypot(m.wx - wx, m.wz - wz) - hw;
      if (d < minD) minD = d;
    }
    return minD;
  };

  const bigPostGeo = keep(new THREE.CylinderGeometry(0.18, 0.22, 5.2, 10));
  const bigBoardGeo = keep(new THREE.BoxGeometry(10.8, 3.3, 0.26));
  const bigFaceGeo = keep(new THREE.PlaneGeometry(10.5, 3.1));

  for (const cs of cornerSignMeta) {
    const target = uv(cs.u, cs.v);
    let bestIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < ordered.length; i++) {
      if (ordered[i].streetName !== cs.streetName) continue;
      const m = localPointToWorld(ordered[i], 0, 0, 0);
      const d = Math.hypot(m.wx - target.x, m.wz - target.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) continue;

    // Pick a clean placement spot strictly outside crossings and >= 6.5m from every track edge
    let chosenBlk = ordered[bestIdx];
    let chosenMid = evalLocalCenterline(chosenBlk, 0.5);
    let chosenPos: { wx: number; wz: number } | null = null;
    const offsets = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
    const sides: Array<-1 | 1> = [cs.preferredSide, (cs.preferredSide * -1) as -1 | 1];

    outer: for (const off of offsets) {
      const idx = (bestIdx - cs.backBlocks + off + ordered.length) % ordered.length;
      const blk = ordered[idx];
      if (blk.streetName !== cs.streetName) continue;
      const mid = evalLocalCenterline(blk, 0.5);
      for (const side of sides) {
        const sw = localPointToWorld(
          blk,
          mid.x + mid.rx * side * (mid.halfW + 7.4),
          0,
          mid.z + mid.rz * side * (mid.halfW + 7.4)
        );
        if (isNearFigure8Crossing(sw.wx, sw.wz)) continue;
        if (minClearanceToAnyRoad(sw.wx, sw.wz) >= 6.5) {
          chosenBlk = blk;
          chosenMid = mid;
          chosenPos = sw;
          break outer;
        }
      }
    }
    if (!chosenPos) continue;
    const blk = chosenBlk;
    const mid = chosenMid;
    const sw = chosenPos;

    const cos = Math.cos(blk.entryYawRad);
    const sin = Math.sin(blk.entryYawRad);
    const fx = mid.tx * cos + mid.tz * sin;
    const fz = -mid.tx * sin + mid.tz * cos;

    const sg = new THREE.Group();
    sg.position.set(sw.wx, 0, sw.wz);
    sg.rotation.y = Math.atan2(-fx, -fz);

    const pL = new THREE.Mesh(bigPostGeo, postMat);
    pL.position.set(-4.2, 2.6, -0.04);
    sg.add(pL);
    const pR = new THREE.Mesh(bigPostGeo, postMat);
    pR.position.set(4.2, 2.6, -0.04);
    sg.add(pR);

    const backing = new THREE.Mesh(bigBoardGeo, signBackMat);
    backing.position.set(0, 4.9, 0);
    sg.add(backing);

    const faceTex = keep(createCornerSignTexture(cs.title, cs.subtitle, cs.accent));
    const faceMat = keep(new THREE.MeshBasicMaterial({ map: faceTex }));
    const fFront = new THREE.Mesh(bigFaceGeo, faceMat);
    fFront.position.set(0, 4.9, 0.145);
    sg.add(fFront);
    const fBack = new THREE.Mesh(bigFaceGeo, faceMat);
    fBack.position.set(0, 4.9, -0.145);
    fBack.rotation.y = Math.PI;
    sg.add(fBack);

    group.add(sg);
  }

  // 6d. Painted asphalt directional arrows & crossing guidance (Pass 1 = YELLOW, Pass 2 = CYAN)
  const arrowPass1Geo = keep(new THREE.PlaneGeometry(7.2, 10.6));
  arrowPass1Geo.rotateX(-Math.PI / 2);
  const arrowYellowMat = keep(
    new THREE.MeshBasicMaterial({
      map: keep(createAsphaltArrowTexture('#facc15', '1°')),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const arrowYellowChicagoMat = keep(
    new THREE.MeshBasicMaterial({
      map: keep(createAsphaltArrowTexture('#facc15', 'CHICAGO')),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const arrowYellowWilsonMat = keep(
    new THREE.MeshBasicMaterial({
      map: keep(createAsphaltArrowTexture('#facc15', 'WILSON')),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const arrowCyanMat = keep(
    new THREE.MeshBasicMaterial({
      map: keep(createAsphaltArrowTexture('#38bdf8', '2°')),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const arrowCyanBentleyMat = keep(
    new THREE.MeshBasicMaterial({
      map: keep(createAsphaltArrowTexture('#38bdf8', 'BENTLEY')),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const arrowCyanFollowMat = keep(
    new THREE.MeshBasicMaterial({
      map: keep(createAsphaltArrowTexture('#38bdf8', 'FOLLOW')),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  // Place crisp directional arrow decals right along the road centerline on both crossings & corner entries
  const paintArrowOnNearestBlock = (
    u: number,
    v: number,
    mat: THREE.Material,
    preferSecondPass: boolean
  ) => {
    const pt = uv(u, v);
    const halfIdx = Math.floor(ordered.length * 0.5);
    const startI = preferSecondPass ? halfIdx : 0;
    const endI = preferSecondPass ? ordered.length : halfIdx;
    let bestI = startI;
    let bestD = Infinity;
    for (let i = startI; i < endI; i++) {
      const m = localPointToWorld(ordered[i], 0, 0, 0);
      const d = Math.hypot(m.wx - pt.x, m.wz - pt.z);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    const blk = ordered[bestI];
    const mid = evalLocalCenterline(blk, 0.5);
    const mw = localPointToWorld(blk, mid.x, 0, mid.z);
    const cos = Math.cos(blk.entryYawRad);
    const sin = Math.sin(blk.entryYawRad);
    const fx = mid.tx * cos + mid.tz * sin;
    const fz = -mid.tx * sin + mid.tz * cos;
    const mesh = new THREE.Mesh(arrowPass1Geo, mat);
    mesh.position.set(mw.wx, 0.056, mw.wz);
    mesh.rotation.y = Math.atan2(-fx, -fz);
    group.add(mesh);
  };

  // Pass 1 (YELLOW) through NW overlap -> Wilson -> Central X -> Chicago right turn
  paintArrowOnNearestBlock(0.365, 0.265, arrowYellowWilsonMat, false);
  paintArrowOnNearestBlock(0.342, 0.340, arrowYellowMat, false);
  paintArrowOnNearestBlock(0.392, 0.445, arrowYellowMat, false);
  paintArrowOnNearestBlock(0.468, 0.495, arrowYellowChicagoMat, false);
  paintArrowOnNearestBlock(0.548, 0.520, arrowYellowMat, false);
  paintArrowOnNearestBlock(0.556, 0.585, arrowYellowMat, false);
  paintArrowOnNearestBlock(0.498, 0.646, arrowYellowMat, false);

  // Pass 2 (CYAN) through NW overlap -> Follow-Through -> Central X -> Bentley straight
  paintArrowOnNearestBlock(0.285, 0.435, arrowCyanFollowMat, true);
  paintArrowOnNearestBlock(0.358, 0.372, arrowCyanMat, true);
  paintArrowOnNearestBlock(0.435, 0.415, arrowCyanMat, true);
  paintArrowOnNearestBlock(0.515, 0.484, arrowCyanBentleyMat, true);
  paintArrowOnNearestBlock(0.585, 0.524, arrowCyanMat, true);
  paintArrowOnNearestBlock(0.655, 0.522, arrowCyanMat, true);

  // Roadside figure-8 split legend signboards placed strictly outside the crossing aprons
  const addCrossingLegendSign = (
    u: number,
    v: number,
    faceU: number,
    faceV: number,
    header: string,
    line1: string,
    line2: string
  ) => {
    const pos = uv(u, v);
    const lookFrom = uv(faceU, faceV);
    const fx = pos.x - lookFrom.x;
    const fz = pos.z - lookFrom.z;

    const g = new THREE.Group();
    g.position.set(pos.x, 0, pos.z);
    g.rotation.y = Math.atan2(-fx, -fz);

    const pL = new THREE.Mesh(bigPostGeo, postMat);
    pL.position.set(-4.8, 2.6, -0.05);
    g.add(pL);
    const pR = new THREE.Mesh(bigPostGeo, postMat);
    pR.position.set(4.8, 2.6, -0.05);
    g.add(pR);

    const board = new THREE.Mesh(keep(new THREE.BoxGeometry(12.2, 4.1, 0.28)), signBackMat);
    board.position.set(0, 5.2, 0);
    g.add(board);

    const tex = keep(createCrossingLegendSignTexture(header, line1, line2));
    const mat = keep(new THREE.MeshBasicMaterial({ map: tex }));
    const fGeo = keep(new THREE.PlaneGeometry(11.9, 3.9));
    const front = new THREE.Mesh(fGeo, mat);
    front.position.set(0, 5.2, 0.16);
    g.add(front);
    const back = new THREE.Mesh(fGeo, mat);
    back.position.set(0, 5.2, -0.16);
    back.rotation.y = Math.PI;
    g.add(back);

    group.add(g);
  };

  // Central Runway X-Intersection split guide sign
  addCrossingLegendSign(
    0.585,
    0.435,
    0.44,
    0.45,
    'INCROCIO CENTRALE A 8',
    '1° GIRO (GIALLO):  ↘ CHICAGO (DESTRA)',
    '2° GIRO (AZZURRO):  ↗ BENTLEY (DRITTO)'
  );

  // NW Wilson / Follow-Through overlap split guide sign
  addCrossingLegendSign(
    0.295,
    0.315,
    0.24,
    0.47,
    'INCROCIO NORD-OVEST',
    '1° GIRO (GIALLO):  ↙ WILSON',
    '2° GIRO (AZZURRO):  ↘ FOLLOW-THROUGH'
  );

  // 7. Gray industrial Dunsfold Aerodrome Hangars along northern perimeter (matching the images)
  const hangarWallMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      roughness: 0.82,
      metalness: 0.18,
    })
  );
  const hangarRoofMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.72,
      metalness: 0.28,
    })
  );
  const hangarDoorMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.65,
      metalness: 0.35,
    })
  );

  const hangarSpecs: Array<{
    u: number;
    v: number;
    w: number;
    d: number;
    h: number;
    yawDeg: number;
  }> = [
    // Western cluster above Wilson (matches iconic Top Gear studio hangar & control building)
    { u: 0.40, v: 0.16, w: 38, d: 28, h: 12, yawDeg: -22 },
    { u: 0.47, v: 0.13, w: 54, d: 34, h: 14, yawDeg: -18 },
    // Eastern cluster behind Start/Finish & Gambon
    { u: 0.72, v: 0.03, w: 52, d: 30, h: 13, yawDeg: -20 },
    { u: 0.80, v: 0.00, w: 46, d: 26, h: 12, yawDeg: -20 },
    { u: 0.87, v: -0.02, w: 38, d: 24, h: 11, yawDeg: -20 },
    { u: 0.97, v: 0.01, w: 36, d: 22, h: 10, yawDeg: -20 },
  ];

  for (const hs of hangarSpecs) {
    const pos = uv(hs.u, hs.v);
    const hg = new THREE.Group();
    hg.position.set(pos.x, 0, pos.z);
    hg.rotation.y = (hs.yawDeg * Math.PI) / 180;

    const body = new THREE.Mesh(keep(new THREE.BoxGeometry(hs.w, hs.h, hs.d)), hangarWallMat);
    body.position.y = hs.h * 0.5;
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = !isSoftwareGl;
    hg.add(body);

    const roof = new THREE.Mesh(
      keep(new THREE.BoxGeometry(hs.w + 1.2, 1.4, hs.d + 1.2)),
      hangarRoofMat
    );
    roof.position.y = hs.h + 0.6;
    hg.add(roof);

    const door = new THREE.Mesh(
      keep(new THREE.BoxGeometry(hs.w * 0.62, hs.h * 0.68, 0.5)),
      hangarDoorMat
    );
    door.position.set(0, hs.h * 0.34, hs.d * 0.5 + 0.15);
    hg.add(door);

    group.add(hg);
  }

  return {
    group,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
