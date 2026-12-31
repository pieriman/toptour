import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCw, Video } from 'lucide-react';
import { DEFAULT_SURFACE_LEVELS, getTerrainSampleAt } from '../physics/surfaces';
import {
  computeVehicleEngineeringEstimate,
  type VehicleSetup,
} from '../physics/vehicleConfig';
import { VehiclePhysicsEngine } from '../physics/vehiclePhysics';
import { isXboxEdgeBrowser } from '../input/gamepadAndInputModel';
import type { GraphicStyle } from '../scene/graphicStyle';
import { buildVehicleVisualRig, type VehicleVisualRig } from '../scene/vehicleMesh';
import {
  computeCanvasRenderSize,
  shouldSubmitXboxFrame,
} from '../scene/xboxRenderProfile';

interface VehicleShowroom3DProps {
  setup: VehicleSetup;
  label?: string;
  subLabel?: string;
  graphicStyle?: GraphicStyle;
  autoRotate?: boolean;
  className?: string;
  testId?: string;
}

function acquireShowroomWebGL(): {
  supported: boolean;
  isSoftwareGl: boolean;
  isXboxBrowser: boolean;
  canvas: HTMLCanvasElement;
  context: WebGL2RenderingContext | null;
} {
  const isXboxBrowser = isXboxEdgeBrowser();
  const canvas = document.createElement('canvas');
  let context: WebGL2RenderingContext | null = null;
  let isSoftwareGl = false;

  try {
    const opts: WebGLContextAttributes = {
      antialias: !isXboxBrowser,
      alpha: false,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    };
    context = canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null;

    if (context && context.isContextLost()) {
      context = null;
    }

    if (context) {
      try {
        const ext = context.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : context.RENDERER;
        const gpu = String(context.getParameter(param) ?? '');
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Disabled/i.test(gpu);
      } catch {
        // Ignore renderer info errors
      }
    }
  } catch {
    context = null;
  }

  return { supported: context !== null, isSoftwareGl, isXboxBrowser, canvas, context };
}

export function VehicleShowroom3D({
  setup,
  label,
  subLabel,
  graphicStyle = 'motorsport_pro',
  autoRotate = true,
  className = 'w-full h-full',
  testId = 'vehicle-showroom-3d',
}: VehicleShowroom3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const graphicStyleRef = useRef(graphicStyle);
  graphicStyleRef.current = graphicStyle;

  const [autoRotateEnabled, setAutoRotateEnabled] = useState(autoRotate);
  const autoRotateRef = useRef(autoRotateEnabled);
  autoRotateRef.current = autoRotateEnabled;

  const [webglFallback, setWebglFallback] = useState(false);

  const physicsRef = useRef<VehiclePhysicsEngine | null>(null);
  const rigRef = useRef<VehicleVisualRig | null>(null);
  const plinthGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const resetViewRef = useRef<() => void>(() => {});

  const prevPresetKeyRef = useRef<string>('');

  // Sync setup changes smoothly into physics & 3D rig
  useEffect(() => {
    const physics = physicsRef.current;
    const rig = rigRef.current;
    if (!physics || !rig) return;

    physics.setVehicleSetup(setup);
    physics.reset(0, 0, 0, 0);
    const tel = physics.getTelemetrySnapshot();
    rig.applySetup(setup);
    rig.updateFromTelemetry(tel, false, null);
    rig.updateEnvironmentVisuals(0.016, 'sunny', 'off', true);

    if (plinthGroupRef.current) {
      const est = computeVehicleEngineeringEstimate(setup);
      const radiusScale = Math.max(0.95, Math.min(1.75, est.totalLengthM / 4.4));
      plinthGroupRef.current.scale.set(radiusScale, 1, radiusScale);
    }

    const presetKey = `${setup.garagePresetId ?? ''}|${setup.bodyType}|${setup.bodyShape.bodyVariant ?? 'standard'}|${setup.bodyShape.bodyArchetype ?? 'auto'}`;
    if (prevPresetKeyRef.current && prevPresetKeyRef.current !== presetKey) {
      resetViewRef.current();
    } else {
      requestRenderRef.current();
    }
    prevPresetKeyRef.current = presetKey;
  }, [setup]);

  useEffect(() => {
    rigRef.current?.setGraphicStyle(graphicStyle);
    const isXbox = isXboxEdgeBrowser();
    if (rendererRef.current && !isXbox) {
      rendererRef.current.toneMappingExposure =
        graphicStyle === 'motorsport_pro'
          ? 1.18
          : graphicStyle === 'hot_wheels'
          ? 1.16
          : 1.14;
    }
    if (sceneRef.current && !isXbox) {
      sceneRef.current.environmentIntensity =
        graphicStyle === 'hot_wheels'
          ? 1.45
          : graphicStyle === 'motorsport_pro'
          ? 0.22
          : 0.85;
    }
    if (hemiRef.current && !isXbox) {
      hemiRef.current.intensity =
        graphicStyle === 'hot_wheels'
          ? 0.56
          : graphicStyle === 'motorsport_pro'
          ? 0.78
          : 0.72;
    }
    requestRenderRef.current();
  }, [graphicStyle]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotateEnabled;
      requestRenderRef.current();
    }
  }, [autoRotateEnabled]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const probe = acquireShowroomWebGL();
    if (!probe.supported || !probe.context) {
      setWebglFallback(true);
      return;
    }

    const { isSoftwareGl, isXboxBrowser, canvas, context } = probe;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: !isSoftwareGl && !isXboxBrowser,
        powerPreference: 'default',
      });
    } catch {
      setWebglFallback(true);
      return;
    }
    const initRenderSize = computeCanvasRenderSize(width, height, isXboxBrowser);
    renderer.setPixelRatio(
      isSoftwareGl || isXboxBrowser ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(initRenderSize.width, initRenderSize.height, false);
    renderer.setClearColor(0x070b12, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isXboxBrowser
      ? 1.0
      : graphicStyleRef.current === 'motorsport_pro'
      ? 1.18
      : graphicStyleRef.current === 'hot_wheels'
      ? 1.16
      : 1.14;
    renderer.shadowMap.enabled = !isSoftwareGl && !isXboxBrowser;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b12);
    scene.fog = new THREE.Fog(0x070b12, 16, 42);
    sceneRef.current = scene;

    // Skip float16 PMREM RoomEnvironment on Xbox Edge to avoid VRAM spikes alongside the main canvas
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!isXboxBrowser) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity =
        graphicStyleRef.current === 'hot_wheels'
          ? 1.45
          : graphicStyleRef.current === 'motorsport_pro'
          ? 0.22
          : 0.85;
      roomEnv.dispose();
      pmrem.dispose();
    } else {
      scene.environment = null;
    }

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(4.6, 2.05, 5.1);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.58, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 15.5;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.autoRotate = autoRotateRef.current && !isSoftwareGl;
    controls.autoRotateSpeed = 0.85;
    controls.update();
    controlsRef.current = controls;

    // 3-Point Automotive Studio Lighting (stronger warm key vs cool shadow fill for matte Pastello paint)
    const hemi = new THREE.HemisphereLight(
      0xc7dcf5,
      0x141b26,
      isXboxBrowser
        ? 1.0
        : graphicStyleRef.current === 'hot_wheels'
        ? 0.56
        : graphicStyleRef.current === 'motorsport_pro'
        ? 0.78
        : 0.72
    );
    hemiRef.current = hemi;
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.55);
    keyLight.position.set(6.5, 9.5, 6.0);
    keyLight.castShadow = !isSoftwareGl && !isXboxBrowser;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      keyLight.shadow.camera.left = -6;
      keyLight.shadow.camera.right = 6;
      keyLight.shadow.camera.top = 6;
      keyLight.shadow.camera.bottom = -6;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x7ca7d9, 0.72);
    fillLight.position.set(-7.5, 4.2, -3.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xdcebf9, 1.15);
    rimLight.position.set(0.5, 4.5, -8.5);
    scene.add(rimLight);

    // Studio Turntable Pedestal & Dark Matte Floor
    const disposables: Array<{ dispose: () => void }> = [];
    const trackDisp = <T extends { dispose: () => void }>(d: T): T => {
      disposables.push(d);
      return d;
    };

    const studioFloorGeo = trackDisp(new THREE.CircleGeometry(28, 48));
    studioFloorGeo.rotateX(-Math.PI / 2);
    const studioFloorMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0x090e17,
        metalness: 0.18,
        roughness: 0.78,
      })
    );
    const studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
    studioFloor.position.y = -0.14;
    studioFloor.receiveShadow = true;
    scene.add(studioFloor);

    const plinthGroup = new THREE.Group();
    scene.add(plinthGroup);
    plinthGroupRef.current = plinthGroup;

    const plinthGeo = trackDisp(new THREE.CylinderGeometry(3.25, 3.48, 0.14, 64));
    const plinthMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0x111827,
        metalness: 0.42,
        roughness: 0.36,
      })
    );
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.y = -0.07;
    plinthMesh.receiveShadow = true;
    plinthGroup.add(plinthMesh);

    const innerRingGeo = trackDisp(new THREE.RingGeometry(2.96, 3.04, 64));
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = trackDisp(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
      })
    );
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.position.y = 0.002;
    plinthGroup.add(innerRing);

    const outerBezelGeo = trackDisp(new THREE.TorusGeometry(3.26, 0.024, 10, 64));
    outerBezelGeo.rotateX(Math.PI / 2);
    const outerBezelMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.85,
        roughness: 0.25,
      })
    );
    const outerBezel = new THREE.Mesh(outerBezelGeo, outerBezelMat);
    outerBezel.position.y = 0.0;
    plinthGroup.add(outerBezel);

    // Lightweight static physics + full vehicle visual rig
    const flatSample = getTerrainSampleAt(0, 0, {
      levels: DEFAULT_SURFACE_LEVELS,
      globalOverride: null,
    });
    const physics = new VehiclePhysicsEngine();
    physics.setCustomGroundSampler(() => flatSample);
    physics.setVehicleSetup(setupRef.current);
    physics.reset(0, 0, 0, 0);
    physicsRef.current = physics;

    const rig = buildVehicleVisualRig(isSoftwareGl || isXboxBrowser, isXboxBrowser);
    rig.setGraphicStyle(graphicStyleRef.current);
    rig.setCockpitView(false);
    rig.applySetup(setupRef.current);
    rig.updateFromTelemetry(physics.getTelemetrySnapshot(), false, null);
    rig.updateEnvironmentVisuals(0.016, 'sunny', 'off', true);
    scene.add(rig.root);
    rigRef.current = rig;

    const initEst = computeVehicleEngineeringEstimate(setupRef.current);
    const initPlinthScale = Math.max(0.95, Math.min(1.75, initEst.totalLengthM / 4.4));
    plinthGroup.scale.set(initPlinthScale, 1, initPlinthScale);

    const applyThreeQuarterView = () => {
      const cur = setupRef.current;
      const est = computeVehicleEngineeringEstimate(cur);
      const isTallBody =
        cur.bodyType === 'furgone' ||
        cur.bodyType === 'camion' ||
        cur.bodyShape.bodyVariant === 'camper_van' ||
        cur.bodyShape.bodyArchetype === 'van_camper' ||
        cur.bodyShape.bodyArchetype === 'truck_cab';
      const approxHeight = Math.max(
        0.95,
        Math.min(
          3.9,
          (isTallBody ? 1.85 : 1.32) * cur.dimensions.bodyHeightScale +
            cur.dimensions.groundClearanceM
        )
      );
      const effSpan = Math.max(
        est.totalLengthM,
        cur.dimensions.trackWidthM * 1.8,
        approxHeight * 1.95
      );
      const dist = Math.max(4.4, Math.min(14.2, effSpan * 1.62));
      const hFocus = Math.max(0.45, Math.min(1.65, approxHeight * 0.44));
      controls.target.set(0, hFocus, 0);
      camera.position.set(dist * 0.72, hFocus + dist * 0.28, dist * 0.78);
      controls.update();
    };
    resetViewRef.current = () => {
      applyThreeQuarterView();
      requestRenderRef.current();
    };
    applyThreeQuarterView();

    let disposed = false;
    let frameId = 0;
    let renderScheduled = false;

    const drawSoftwareFrame = () => {
      renderScheduled = false;
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
    };

    const requestSoftwareRender = () => {
      if (disposed || !isSoftwareGl || renderScheduled) return;
      renderScheduled = true;
      frameId = requestAnimationFrame(drawSoftwareFrame);
    };
    requestRenderRef.current = requestSoftwareRender;

    const handleControlsChange = () => {
      if (isSoftwareGl) {
        requestSoftwareRender();
      }
    };
    controls.addEventListener('change', handleControlsChange);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width <= 0 || rect.height <= 0 || disposed) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      const nextSize = computeCanvasRenderSize(rect.width, rect.height, isXboxBrowser);
      renderer.setSize(nextSize.width, nextSize.height, false);
      if (isSoftwareGl) {
        requestSoftwareRender();
      }
    });
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      requestSoftwareRender();
    } else {
      let lastRenderMs = 0;
      const tickGpu = () => {
        if (disposed) return;
        const now = performance.now();
        controls.update();
        if (shouldSubmitXboxFrame(now, lastRenderMs, isXboxBrowser)) {
          lastRenderMs = now;
          try {
            renderer.render(scene, camera);
          } catch {
            setWebglFallback(true);
            return;
          }
        }
        frameId = requestAnimationFrame(tickGpu);
      };
      frameId = requestAnimationFrame(tickGpu);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlsChange);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      rig.dispose();
      for (const d of disposables) d.dispose();
      envTarget?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      physicsRef.current = null;
      rigRef.current = null;
      plinthGroupRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;
      sceneRef.current = null;
      hemiRef.current = null;
    };
  }, []);

  const est = computeVehicleEngineeringEstimate(setup);

  return (
    <div
      data-testid={testId}
      className={`relative overflow-hidden bg-[#070b12] select-none ${className}`}
    >
      {webglFallback ? (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-950 text-slate-300">
          <div className="text-xs font-semibold uppercase tracking-widest text-sky-400 mb-2">
            Showroom Tecnico
          </div>
          <div className="text-xl font-bold text-white mb-1">
            {setup.customName || setup.bodyType.toUpperCase()}
          </div>
          <div className="text-xs font-mono text-slate-400">
            Passo {setup.dimensions.wheelbaseM.toFixed(2)} m · Carreggiata {setup.dimensions.trackWidthM.toFixed(2)} m · Massa {Math.round(setup.massKg || est.suggestedMassKg)} kg
          </div>
        </div>
      ) : (
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      )}

      {/* Optional Top-Left Vehicle Title */}
      {label && (
        <div className="pointer-events-none absolute top-3 left-3 bg-[#090e18]/92 border border-slate-700/80 px-3 py-1.5 rounded-lg">
          <div className="text-xs font-bold text-white leading-tight">{label}</div>
          {subLabel && (
            <div className="font-mono-num text-[10px] text-sky-300 leading-tight mt-0.5">
              {subLabel}
            </div>
          )}
        </div>
      )}

      {/* Subtle Bottom Viewport Controls (zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
        <div className="bg-slate-950/90 border border-slate-800 px-2.5 py-1 rounded text-[11px] font-medium text-slate-400">
          Trascina per ruotare 360° · Rotella per zoom
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoRotateEnabled((v) => !v)}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              autoRotateEnabled
                ? 'bg-sky-950 border-sky-700 text-sky-300'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <RotateCw className="w-3 h-3" />
            <span>{autoRotateEnabled ? 'Rotazione ON' : 'Rotazione OFF'}</span>
          </button>
          <button
            type="button"
            onClick={() => resetViewRef.current()}
            className="px-2.5 py-1 rounded text-[11px] font-semibold border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Video className="w-3 h-3" />
            <span>Vista 3/4</span>
          </button>
        </div>
      </div>
    </div>
  );
}
