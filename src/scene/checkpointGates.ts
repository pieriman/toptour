import * as THREE from 'three';
import type { TrackCheckpointsPlan } from '../race/timeAttackModel';

export interface CheckpointGatesRig {
  group: THREE.Group;
  setPlan: (plan: TrackCheckpointsPlan | null) => void;
  updateProgress: (
    nextCheckpointIdx: number,
    visible: boolean,
    elapsedSec: number
  ) => void;
  dispose: () => void;
}

interface GateVisualEntry {
  gateGroup: THREE.Group;
  pylonMat: THREE.MeshBasicMaterial;
  archMat: THREE.MeshBasicMaterial;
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

    const pylonGeo = new THREE.CylinderGeometry(0.16, 0.22, 4.2, 10);
    geosToDispose.push(pylonGeo);

    for (const gate of plan.gates) {
      const gateGroup = new THREE.Group();
      gateGroup.position.set(gate.x, gate.y, gate.z);
      // Local -Z points along (fx, fz), local +X points along (rx, rz)
      gateGroup.rotation.y = Math.atan2(-gate.fx, -gate.fz);

      const pylonMat = new THREE.MeshBasicMaterial({
        color: gate.isFinish ? 0x10b981 : 0x38bdf8,
        transparent: true,
        opacity: gate.isFinish ? 0.55 : 0.35,
        depthWrite: false,
      });
      const archMat = new THREE.MeshBasicMaterial({
        color: gate.isFinish ? 0xffffff : 0x38bdf8,
        map: gate.isFinish ? finishTex : null,
        transparent: true,
        opacity: gate.isFinish ? 0.62 : 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      matsToDispose.push(pylonMat, archMat);

      const spanHalf = gate.halfWidthM + 0.55;
      const leftPylon = new THREE.Mesh(pylonGeo, pylonMat);
      leftPylon.position.set(-spanHalf, 2.1, 0);
      leftPylon.renderOrder = 7;
      gateGroup.add(leftPylon);

      const rightPylon = new THREE.Mesh(pylonGeo, pylonMat);
      rightPylon.position.set(spanHalf, 2.1, 0);
      rightPylon.renderOrder = 7;
      gateGroup.add(rightPylon);

      const archGeo = new THREE.PlaneGeometry(spanHalf * 2, gate.isFinish ? 0.85 : 0.42);
      geosToDispose.push(archGeo);
      const archBanner = new THREE.Mesh(archGeo, archMat);
      archBanner.position.set(0, 4.05, 0);
      archBanner.renderOrder = 7;
      gateGroup.add(archBanner);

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
    elapsedSec: number
  ): void {
    group.visible = visible;
    if (!visible) return;

    const pulse = 0.86 + Math.sin(elapsedSec * 4.5) * 0.14;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (i === nextCheckpointIdx) {
        // Active target checkpoint gate: crisp visible beacon
        e.gateGroup.visible = true;
        e.pylonMat.color.setHex(e.isFinish ? 0x10b981 : 0x38bdf8);
        e.pylonMat.opacity = (e.isFinish ? 0.72 : 0.56) * pulse;
        e.archMat.opacity = (e.isFinish ? 0.82 : 0.36) * pulse;
      } else if (i === nextCheckpointIdx + 1) {
        // Upcoming gate preview: subtle ghost silhouette
        e.gateGroup.visible = true;
        e.pylonMat.color.setHex(e.isFinish ? 0x10b981 : 0x94a3b8);
        e.pylonMat.opacity = 0.16;
        e.archMat.opacity = e.isFinish ? 0.32 : 0.08;
      } else if (e.isFinish) {
        // Keep finish line faintly visible in distance
        e.gateGroup.visible = true;
        e.pylonMat.color.setHex(0x10b981);
        e.pylonMat.opacity = 0.22;
        e.archMat.opacity = 0.38;
      } else {
        // Already passed or far future gates stay hidden to avoid visual clutter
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
