import * as THREE from 'three';
import type { GhostVehicleDimensionsSnapshot, InterpolatedGhostPose } from '../race/timeAttackModel';

export interface GhostVehicleRig {
  root: THREE.Group;
  applyDimensions: (dims: GhostVehicleDimensionsSnapshot) => void;
  updatePose: (pose: InterpolatedGhostPose | null, dt: number, visible: boolean) => void;
  dispose: () => void;
}

function dimsKey(d: GhostVehicleDimensionsSnapshot): string {
  return [
    d.bodyType,
    d.bodyVariant ?? 'standard',
    d.aeroLevel ?? 'none',
    d.axleCount,
    d.trackWidthM.toFixed(2),
    d.wheelbaseM.toFixed(2),
    d.bodyHeightScale.toFixed(2),
    d.groundClearanceM.toFixed(2),
    d.wheelDiameterM.toFixed(2),
    d.tireSectionWidthMm.toFixed(0),
    d.hoodLengthM.toFixed(2),
    d.hoodHeightM.toFixed(2),
    d.cabinLengthM.toFixed(2),
    d.cabinHeightM.toFixed(2),
    d.rearLengthM.toFixed(2),
    d.rearHeightM.toFixed(2),
    (d.wheelHubLocalY ?? -0.35).toFixed(3),
  ].join('|');
}

export function buildGhostVehicleRig(): GhostVehicleRig {
  const root = new THREE.Group();
  root.visible = false;

  const bodyShellMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const bodyEdgeMat = new THREE.LineBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });

  const wheelMat = new THREE.MeshBasicMaterial({
    color: 0x06b6d4,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const dynamicGroup = new THREE.Group();
  root.add(dynamicGroup);

  const dynamicGeos: THREE.BufferGeometry[] = [];
  const wheelSteerGroups: Array<{ group: THREE.Group; spinGroup: THREE.Group; steerRatio: number }> = [];
  let lastKey = '';
  let prevPos: { x: number; z: number } | null = null;
  let wheelSpinAccum = 0;
  let wheelRadiusCached = 0.34;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    dynamicGeos.push(g);
    return g;
  };

  function clearDynamic() {
    while (dynamicGroup.children.length > 0) {
      dynamicGroup.remove(dynamicGroup.children[0]);
    }
    while (dynamicGeos.length > 0) {
      dynamicGeos.pop()?.dispose();
    }
    wheelSteerGroups.length = 0;
  }

  function addBoxWithEdges(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotX = 0
  ) {
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, bodyShellMat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    mesh.renderOrder = 8;
    dynamicGroup.add(mesh);

    const edgesGeo = trackGeo(new THREE.EdgesGeometry(geo));
    const lines = new THREE.LineSegments(edgesGeo, bodyEdgeMat);
    lines.position.copy(mesh.position);
    lines.rotation.copy(mesh.rotation);
    lines.renderOrder = 9;
    dynamicGroup.add(lines);
  }

  function applyDimensions(d: GhostVehicleDimensionsSnapshot): void {
    const key = dimsKey(d);
    if (key === lastKey) return;
    lastKey = key;
    clearDynamic();

    const baseBodyHeightScale =
      d.bodyType === 'sportiva'
        ? 0.90
        : d.bodyType === 'utilitaria'
          ? 1.0
          : d.bodyType === 'suv'
            ? 1.24
            : d.bodyType === 'furgone'
              ? 1.56
              : 1.78;
    const heightRel = Math.max(0.72, Math.min(1.85, d.bodyHeightScale / baseBodyHeightScale));

    const wheelR = Math.max(0.18, Math.min(0.60, d.wheelDiameterM * 0.5));
    wheelRadiusCached = wheelR;
    const wheelW = Math.max(0.115, Math.min(0.44, d.tireSectionWidthMm / 1000));
    const wb = Math.max(1.65, Math.min(5.20, d.wheelbaseM));
    const frontAxleZ = -wb * 0.5;
    const rearAxleZ = wb * 0.5;
    const trackW = d.trackWidthM;

    const clearanceOffset = Math.max(-0.125, Math.min(0.36, d.groundClearanceM - 0.14));
    const wheelHubLocalY = d.wheelHubLocalY ?? (-0.36 - clearanceOffset * 0.6);
    const groundLocalY = wheelHubLocalY - wheelR;
    const isFormula = d.bodyVariant === 'formula';

    if (isFormula) {
      const floorY = groundLocalY + Math.max(0.02, d.groundClearanceM);
      const noseZ = frontAxleZ - Math.max(0.7, d.hoodLengthM * 0.72);
      const rearEndZ = rearAxleZ + Math.max(0.45, d.rearLengthM * 0.68);
      const tubW = Math.max(0.42, trackW * 0.34);
      const podW = Math.max(0.74, trackW - wheelW - 0.14);
      addBoxWithEdges(tubW, 0.34, rearEndZ - noseZ, 0, floorY + 0.22, (noseZ + rearEndZ) * 0.5);
      addBoxWithEdges(podW, 0.24, wb * 0.62, 0, floorY + 0.15, (frontAxleZ + rearAxleZ) * 0.5 + 0.15);
      if (d.aeroLevel && d.aeroLevel !== 'none') {
        addBoxWithEdges(trackW + wheelW * 0.6, 0.05, 0.34, 0, floorY + 0.08, noseZ + 0.12);
        addBoxWithEdges(trackW * 0.58, 0.05, 0.30, 0, floorY + 0.72, rearEndZ - 0.12);
      }
    } else {
      const hasHood = d.hoodLengthM >= 0.04 && d.hoodHeightM >= 0.04;
      const desiredFrontOverhang = hasHood
        ? Math.max(wheelR + 0.22, Math.min(1.05, Math.max(0.42, d.hoodLengthM * 0.62)))
        : Math.max(wheelR + 0.22, 0.66);
      const frontMostZ = frontAxleZ - desiredFrontOverhang;
      const hoodLen = hasHood
        ? Math.max(d.hoodLengthM, frontAxleZ - frontMostZ + wheelR * 0.35)
        : 0;
      const cowlZ = frontMostZ + hoodLen;
      const cabinRearZ = cowlZ + d.cabinLengthM;
      const isCommercial = d.bodyType === 'furgone' || d.bodyType === 'camion';
      const minRearBumperZ = rearAxleZ + wheelR + (isCommercial ? 0.34 : 0.26);
      const rearEndZ = Math.max(minRearBumperZ, cabinRearZ + d.rearLengthM);

      const sillW = Math.max(
        0.92,
        trackW * Math.max(d.hoodWidthRatio, d.cabinWidthRatio, d.rearWidthRatio)
      );
      const hoodW = Math.max(0.84, trackW * d.hoodWidthRatio);
      const cabinW = Math.max(0.90, trackW * d.cabinWidthRatio);
      const rearW = Math.max(0.88, trackW * d.rearWidthRatio);

      const sillBottomY =
        groundLocalY + Math.max(0.05, Math.min(0.54, d.groundClearanceM + 0.03));
      const sillHeight = 0.52 * (0.72 + 0.28 * heightRel);
      const archInnerR = Math.max(0.21, wheelR + 0.05);
      const wheelClearTopY = wheelHubLocalY + archInnerR + 0.035;
      const beltY = Math.max(sillBottomY + sillHeight, wheelClearTopY + 0.035);
      const hoodHeight = hasHood ? d.hoodHeightM * (0.72 + 0.28 * heightRel) : 0;
      const baseWindshieldY = hasHood ? beltY + hoodHeight * 0.58 : beltY + 0.04;
      const rawCabinTopY = beltY + Math.max(0.38, d.cabinHeightM * heightRel);
      const cabinTopY = Math.max(rawCabinTopY, baseWindshieldY + 0.40);
      const rearTopY = Math.max(beltY + 0.14, beltY + d.rearHeightM * heightRel);

      // Lower Chassis Hull
      const lowerLen = rearEndZ - frontMostZ;
      const lowerH = Math.max(0.20, beltY - sillBottomY);
      addBoxWithEdges(sillW * 0.96, lowerH, lowerLen, 0, sillBottomY + lowerH * 0.5, (frontMostZ + rearEndZ) * 0.5);

      // Hood Section
      if (hasHood && hoodLen > 0.1) {
        const hH = Math.max(0.12, hoodHeight * 0.62);
        addBoxWithEdges(hoodW * 0.92, hH, hoodLen, 0, beltY + hH * 0.45, frontMostZ + hoodLen * 0.5, 0.08);
      }

      // Cabin Section
      const cabinH = Math.max(0.32, cabinTopY - beltY);
      const rakeSetback = Math.min(
        d.cabinLengthM * 0.46,
        (cabinTopY - baseWindshieldY) * (0.04 + d.windshieldRake * 0.72)
      );
      const roofFrontZ = cowlZ + rakeSetback;
      const roofRearZ = Math.max(roofFrontZ + 0.35, cabinRearZ - d.windshieldRake * 0.24);
      const roofTaper = 0.90 - d.windshieldRake * 0.10;
      addBoxWithEdges(
        cabinW * roofTaper,
        cabinH,
        Math.max(0.45, roofRearZ - roofFrontZ),
        0,
        beltY + cabinH * 0.5,
        (roofFrontZ + roofRearZ) * 0.5
      );

      // Rear Box / Deck
      const rearLenActual = Math.max(0.28, rearEndZ - cabinRearZ);
      const rearBoxH = Math.max(0.16, rearTopY - beltY);
      addBoxWithEdges(rearW * 0.96, rearBoxH, rearLenActual, 0, beltY + rearBoxH * 0.5, cabinRearZ + rearLenActual * 0.5);
    }

    // Wheels (2, 3, or 4 axles)
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18));
    wheelGeo.rotateZ(Math.PI / 2);
    const tandemSpacing = Math.min(wb * 0.42, Math.max(wheelR * 2.35, 1.05));

    const axleSpecs: Array<{ z: number; steerRatio: number }> =
      d.axleCount === 2
        ? [
            { z: frontAxleZ, steerRatio: 1.0 },
            { z: rearAxleZ, steerRatio: 0 },
          ]
        : d.axleCount === 3
          ? [
              { z: frontAxleZ, steerRatio: 1.0 },
              { z: rearAxleZ - tandemSpacing * 0.55, steerRatio: 0 },
              { z: rearAxleZ + tandemSpacing * 0.45, steerRatio: 0 },
            ]
          : [
              { z: frontAxleZ, steerRatio: 1.0 },
              { z: frontAxleZ + tandemSpacing * 0.95, steerRatio: 0.58 },
              { z: rearAxleZ - tandemSpacing * 0.55, steerRatio: 0 },
              { z: rearAxleZ + tandemSpacing * 0.45, steerRatio: 0 },
            ];

    const halfTrack = trackW * 0.5;
    for (const ax of axleSpecs) {
      for (const side of [-1, 1] as const) {
        const steerGroup = new THREE.Group();
        steerGroup.position.set(side * halfTrack, wheelHubLocalY, ax.z);
        const spinGroup = new THREE.Group();
        const wMesh = new THREE.Mesh(wheelGeo, wheelMat);
        wMesh.renderOrder = 8;
        spinGroup.add(wMesh);
        steerGroup.add(spinGroup);
        dynamicGroup.add(steerGroup);
        wheelSteerGroups.push({ group: steerGroup, spinGroup, steerRatio: ax.steerRatio });
      }
    }
  }

  function updatePose(pose: InterpolatedGhostPose | null, dt: number, visible: boolean): void {
    if (!pose || !visible) {
      root.visible = false;
      prevPos = null;
      return;
    }

    root.visible = true;
    root.position.set(pose.x, pose.y, pose.z);
    root.quaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);

    if (prevPos && dt > 1e-4) {
      const dist = Math.hypot(pose.x - prevPos.x, pose.z - prevPos.z);
      wheelSpinAccum += dist / Math.max(0.2, wheelRadiusCached);
    }
    prevPos = { x: pose.x, z: pose.z };

    for (let i = 0; i < wheelSteerGroups.length; i++) {
      const w = wheelSteerGroups[i];
      w.group.rotation.y = w.steerRatio * pose.steer;
      w.spinGroup.rotation.x = -wheelSpinAccum;
    }
  }

  function dispose(): void {
    clearDynamic();
    bodyShellMat.dispose();
    bodyEdgeMat.dispose();
    wheelMat.dispose();
  }

  return {
    root,
    applyDimensions,
    updatePose,
    dispose,
  };
}
