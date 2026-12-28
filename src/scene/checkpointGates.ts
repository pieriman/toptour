import * as THREE from 'three';
import type { TrackCheckpointsPlan } from '../race/timeAttackModel';

export interface CheckpointGatesRig {
  group: THREE.Group;
  setPlan: (plan: TrackCheckpointsPlan | null) => void;
  updateProgress: (
    nextCheckpointIdx: number,
    visible: boolean,
    elapsedSec: number,
    lapInvalidated?: boolean
  ) => void;
  dispose: () => void;
}

interface GateVisualEntry {
  gateGroup: THREE.Group;
  pylonMat: THREE.MeshBasicMaterial;
  archMat: THREE.MeshBasicMaterial | null;
  isFinish: boolean;
}

function createFinishBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 2;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#10b981' : '#f8fafc';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCheckpointGatesRig(): CheckpointGatesRig {
  const group = new THREE.Group();
  const entries: GateVisualEntry[] = [];
  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const finishTex = createFinishBannerTexture();
  let lastTrackKey = '';

  function clearAll() {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    while (geosToDispose.length > 0) {
      geosToDispose.pop()?.dispose();
    }
    while (matsToDispose.length > 0) {
      matsToDispose.pop()?.dispose();
    }
    entries.length = 0;
  }

  function setPlan(plan: TrackCheckpointsPlan | null): void {
    const key = plan
      ? `${plan.trackId}|${plan.gates.length}|${plan.totalLengthM.toFixed(1)}`
      : '';
    if (key === lastTrackKey) return;
    lastTrackKey = key;
    clearAll();

    if (!plan || plan.gates.length === 0) return;

    const finishPylonGeo = new THREE.CylinderGeometry(0.16, 0.22, 4.2, 10);
    const cpPylonGeo = new THREE.CylinderGeometry(0.14, 0.2, 3.0, 10);
    const cpCapGeo = new THREE.ConeGeometry(0.32, 0.65, 4);
    const cpBladeGeo = new THREE.PlaneGeometry(1.15, 1.55);
    geosToDispose.push(finishPylonGeo, cpPylonGeo, cpCapGeo, cpBladeGeo);

    for (const gate of plan.gates) {
      const gateGroup = new THREE.Group();
      gateGroup.position.set(gate.x, gate.y, gate.z);
      // Local -Z points along (fx, fz), local +X points along (rx, rz)
      gateGroup.rotation.y = Math.atan2(-gate.fx, -gate.fz);

      const pylonMat = new THREE.MeshBasicMaterial({
        color: gate.isFinish ? 0x10b981 : 0x38bdf8,
        transparent: true,
        opacity: gate.isFinish ? 0.55 : 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      matsToDispose.push(pylonMat);

      let archMat: THREE.MeshBasicMaterial | null = null;

      if (gate.isFinish) {
        // Keep full checkered arch exclusively on Start/Finish line
        archMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          map: finishTex,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        matsToDispose.push(archMat);

        const spanHalf = gate.halfWidthM + 0.55;
        const leftPylon = new THREE.Mesh(finishPylonGeo, pylonMat);
        leftPylon.position.set(-spanHalf, 2.1, 0);
        leftPylon.renderOrder = 7;
        gateGroup.add(leftPylon);

        const rightPylon = new THREE.Mesh(finishPylonGeo, pylonMat);
        rightPylon.position.set(spanHalf, 2.1, 0);
        rightPylon.renderOrder = 7;
        gateGroup.add(rightPylon);

        const archGeo = new THREE.PlaneGeometry(spanHalf * 2, 0.85);
        geosToDispose.push(archGeo);
        const archBanner = new THREE.Mesh(archGeo, archMat);
        archBanner.position.set(0, 4.05, 0);
        archBanner.renderOrder = 7;
        gateGroup.add(archBanner);
      } else if (gate.insideSide === -1 || gate.insideSide === 1) {
        // Single inside-curve apex checkpoint marker (NO overhead arch!)
        const side = gate.insideSide;
        const edgeX = side * (gate.halfWidthM + 0.35);

        const apexPylon = new THREE.Mesh(cpPylonGeo, pylonMat);
        apexPylon.position.set(edgeX, 1.5, 0);
        apexPylon.renderOrder = 7;
        gateGroup.add(apexPylon);

        // Translucent chevron/blade projecting slightly inward toward apex
        const apexBlade = new THREE.Mesh(cpBladeGeo, pylonMat);
        apexBlade.position.set(edgeX - side * 0.6, 1.15, 0);
        apexBlade.renderOrder = 7;
        gateGroup.add(apexBlade);

        // Floating diamond/cap beacon pointing straight down onto the inside apex
        const apexCap = new THREE.Mesh(cpCapGeo, pylonMat);
        apexCap.position.set(edgeX, 3.35, 0);
        apexCap.rotation.z = Math.PI;
        apexCap.renderOrder = 7;
        gateGroup.add(apexCap);
      } else {
        // Straight section intermediate checkpoint: compact low side pylons only, NO overhead arch
        const spanHalf = gate.halfWidthM + 0.55;
        const leftPylon = new THREE.Mesh(cpPylonGeo, pylonMat);
        leftPylon.position.set(-spanHalf, 1.5, 0);
        leftPylon.renderOrder = 7;
        gateGroup.add(leftPylon);

        const rightPylon = new THREE.Mesh(cpPylonGeo, pylonMat);
        rightPylon.position.set(spanHalf, 1.5, 0);
        rightPylon.renderOrder = 7;
        gateGroup.add(rightPylon);
      }

      group.add(gateGroup);
      entries.push({
        gateGroup,
        pylonMat,
        archMat,
        isFinish: gate.isFinish,
      });
    }
  }

  function updateProgress(
    nextCheckpointIdx: number,
    visible: boolean,
    elapsedSec: number,
    lapInvalidated = false
  ): void {
    group.visible = visible;
    if (!visible) return;

    const pulse = 0.84 + Math.sin(elapsedSec * (lapInvalidated ? 7.0 : 4.5)) * 0.16;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (i === nextCheckpointIdx) {
        // Active target checkpoint: turns translucent RED if any previous checkpoint was skipped!
        e.gateGroup.visible = true;
        if (lapInvalidated) {
          e.pylonMat.color.setHex(0xef4444);
          e.pylonMat.opacity = 0.58 * pulse;
          if (e.archMat) {
            e.archMat.color.setHex(0xef4444);
            e.archMat.opacity = 0.52 * pulse;
          }
        } else {
          e.pylonMat.color.setHex(e.isFinish ? 0x10b981 : 0x38bdf8);
          e.pylonMat.opacity = (e.isFinish ? 0.72 : 0.58) * pulse;
          if (e.archMat) {
            e.archMat.color.setHex(0xffffff);
            e.archMat.opacity = 0.82 * pulse;
          }
        }
      } else if (i === nextCheckpointIdx + 1) {
        // Upcoming marker preview
        e.gateGroup.visible = true;
        e.pylonMat.color.setHex(lapInvalidated ? 0xf87171 : e.isFinish ? 0x10b981 : 0x94a3b8);
        e.pylonMat.opacity = lapInvalidated ? 0.28 : 0.18;
        if (e.archMat) {
          e.archMat.color.setHex(lapInvalidated ? 0xf87171 : 0xffffff);
          e.archMat.opacity = 0.32;
        }
      } else if (e.isFinish) {
        // Keep finish line faintly visible in distance
        e.gateGroup.visible = true;
        e.pylonMat.color.setHex(lapInvalidated ? 0xef4444 : 0x10b981);
        e.pylonMat.opacity = lapInvalidated ? 0.34 : 0.22;
        if (e.archMat) {
          e.archMat.color.setHex(lapInvalidated ? 0xef4444 : 0xffffff);
          e.archMat.opacity = lapInvalidated ? 0.36 : 0.38;
        }
      } else {
        // Already passed or far future markers stay hidden
        e.gateGroup.visible = false;
      }
    }
  }

  function dispose(): void {
    clearAll();
    finishTex.dispose();
  }

  return {
    group,
    setPlan,
    updateProgress,
    dispose,
  };
}
