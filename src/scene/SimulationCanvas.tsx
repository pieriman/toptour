import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_AUDIO_MIXER_SETTINGS,
  type AudioMixerSettings,
} from '../audio/audioMixer';
import { VehicleAudioEngine } from '../audio/vehicleAudio';
import {
  stepPedalRamp,
  type SharedVirtualInputRefState,
} from '../input/mobileControlsModel';
import { VehicleInputManager } from '../input/vehicleControls';
import {
  isXboxEdgeBrowser,
  type GamepadStatus,
} from '../input/gamepadAndInputModel';
import {
  DEFAULT_WHEEL_CONFIG,
  type WheelCalibrationConfig,
} from '../input/wheelCalibrationModel';
import type { EnvironmentConfig, WiperMode } from '../physics/environment';
import {
  DEFAULT_SOLAR_LAT_DEG,
  DEFAULT_SOLAR_LON_DEG,
} from '../physics/solarLighting';
import type { ProvingGroundConfig } from '../physics/surfaces';
import {
  computeVehicleEngineeringEstimate,
  type VehicleSetup,
} from '../physics/vehicleConfig';
import {
  VehiclePhysicsEngine,
  type VehicleTelemetry,
} from '../physics/vehiclePhysics';
import { buildCheckpointGatesRig, type CheckpointGatesRig } from './checkpointGates';
import { renderFallback2DFrame } from './fallback2dRenderer';
import { buildGhostVehicleRig, type GhostVehicleRig } from './ghostVehicleMesh';
import type { GraphicStyle } from './graphicStyle';
import { buildProvingGround, type ProvingGroundRig } from './provingGround';
import { buildTireEffectsRig, type TireEffectsRig } from './tireEffects';
import {
  buildTrackEditorOverlayRig,
  type EditorPointerResolution,
  type TrackEditorOverlayRig,
} from './trackEditorScene';
import type { FreeDrawNode, FreeDrawSubTool } from '../tracks/freeDrawSpline';
import type { EditorHoverStatus } from '../components/TrackEditorPanel';
import {
  createConsumptionMeter,
  stepConsumptionMeter,
} from '../components/hudLayoutModel';
import { buildAcademySceneRig, type AcademySceneRig } from './academyScene';
import {
  DECK_Y_OFFSET,
  buildTrackRenderer,
  type TrackRendererRig,
} from './trackRenderer';
import { buildVehicleVisualRig, type VehicleVisualRig } from './vehicleMesh';
import { buildWeatherEffectsRig, type WeatherEffectsRig } from './weatherEffects';
import {
  computeCanvasRenderSize,
  formatWebGLDiagTag,
  shouldSubmitXboxFrame,
} from './xboxRenderProfile';
import {
  createAcademySessionRuntime,
  evaluateAcademyDebrief,
  getLessonById,
  sampleAcademyTerrainAt,
  stepAcademyRuntime,
  type AcademyDebrief,
  type AcademyLessonId,
  type AcademySessionPhase,
  type AcademySessionRuntime,
} from '../academy/academyModel';
import { computeSetupSignature } from '../race/setupSignature';
import {
  GHOST_SAMPLE_INTERVAL_SEC,
  buildTrackCheckpoints,
  computeLiveGhostDeltaSec,
  estimateTrackProgressM,
  evaluateGateCrossing,
  evaluateGateInsideCut,
  extractGhostVehicleDims,
  formatSetupGhostLabel,
  getFlyingLapStartPose,
  interpolateGhostPose,
  isGhostMatchingTrack,
  type GhostRecording,
  type GhostSample,
  type RaceLiveState,
  type RacePhase,
  type TrackCheckpointsPlan,
} from '../race/timeAttackModel';
import {
  clampTrackElevationM,
  computeTrackLayoutHash,
  getNaturalTrackTerrainHeightAt,
  getTrackExtentM,
  getTrackSpawnPoint,
  getTrackTerrainSampleAt,
  type BlockBarrierOverride,
  type BlockType,
  type CustomTrack,
  type EditorTab,
  type EditorTool,
  type RoadWidthOption,
  type SceneryItemType,
} from '../tracks/trackModel';
import {
  buildRealTrackSceneRig,
  type RealTrackSceneRig,
} from '../realMaps/realTrack3D';
import {
  compileRealWorldTrack,
  createRealWorldGroundSampler,
  createRealWorldObstacleCollider,
  sampleCompiledRoadLayerAt,
  type CompiledRealWorldTrack,
} from '../realMaps/realTrackPhysics';
import {
  DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  type RealWorldTrackData,
  type RoadImperfectionSettings,
} from '../realMaps/types';
import {
  buildRealTrackCheckpoints,
  computeRealTrackLayoutHash,
  queryRealTrackNavigationAt,
  type RealTrackNavSnapshot,
} from '../realMaps/realTrackNavModel';
import {
  FreeRoamWorldEngine,
  type FreeRoamGpsSnapshot,
  type FreeRoamStatus,
} from '../realMaps/freeRoamEngine';
import {
  PRESET_CONNECTED_TEST_TRACK,
  TEST_TRACK_FEEDER,
  createConnectedProvingGroundCollider,
  createConnectedProvingGroundSampler,
} from '../tracks/specialTestTracks';

function isUsingRealWorldMode(
  mode: AppMode,
  realTrack: RealWorldTrackData | null | undefined
): boolean {
  if (mode === 'real_world_drive') return true;
  if ((mode === 'track_drive' || mode === 'time_attack') && Boolean(realTrack)) {
    return true;
  }
  return false;
}

export type CameraViewMode = 'cockpit' | 'external';
export type AppMode =
  | 'proving_ground'
  | 'track_editor'
  | 'track_drive'
  | 'time_attack'
  | 'academy'
  | 'real_world_drive'
  | 'free_roam';

export interface AcademyCanvasConfig {
  lessonId: AcademyLessonId;
  variant: string;
  phase: AcademySessionPhase;
  sessionNonce: number;
}

export interface EditorState {
  editorTab: EditorTab;
  tool: EditorTool;
  blockType: BlockType;
  sceneryType: SceneryItemType;
  sceneryScale: number;
  mirror: boolean;
  freeYawRad: number;
  freeElevationM: number;
  followTerrain: boolean;
  blockWidthM: RoadWidthOption;
  hasCurbs: boolean;
  barrierOverride: BlockBarrierOverride;
  continueFromLast: boolean;
}

export interface FreeDrawCanvasState {
  subTool: FreeDrawSubTool;
  nodes: FreeDrawNode[];
  closed: boolean;
  selectedNodeId: string | null;
  defaultNodeY: number;
  previewWidthM: RoadWidthOption;
}

export interface LapCompletedPayload {
  lapNumber: number;
  lapSec: number;
  trackId: string;
  trackName: string;
  trackLayoutHash: string;
  isClosedCircuit: boolean;
  recordedGhost: GhostRecording;
  invalidated?: boolean;
  missedCheckpoints?: number;
}

interface SimulationCanvasProps {
  simActive: boolean;
  paused?: boolean;
  suspendLoop?: boolean;
  appMode: AppMode;
  graphicStyle: GraphicStyle;
  showroomOrbit: boolean;
  cameraMode: CameraViewMode;
  audioMuted: boolean;
  audioMixerSettings?: AudioMixerSettings;
  surfaceConfig: ProvingGroundConfig;
  vehicleSetup: VehicleSetup;
  environmentConfig: EnvironmentConfig;
  customTrack: CustomTrack;
  editorState: EditorState;
  freeDrawState: FreeDrawCanvasState;
  wiperMode: WiperMode;
  headlightsOn: boolean;
  damageEnabled: boolean;
  resetSignal: number;
  rightSignal?: number;
  clearTireMarksSignal?: number;
  refuelSignal: number;
  repairSignal: number;
  editorZoomSignal: { nonce: number; delta: number };
  editorPitchSignal: { nonce: number; pitch: number };
  timeAttackLaunchState: 'staging' | 'countdown_and_race' | 'running_next_lap' | 'finished';
  raceSessionNonce: number;
  activeGhost: GhostRecording | null;
  absoluteGhost?: GhostRecording | null;
  setupGhost?: GhostRecording | null;
  ghostVisible: boolean;
  bestLapSecForTrack: number | null;
  saveGhostSignal: number;
  academyConfig: AcademyCanvasConfig | null;
  academyFinishSignal: number;
  realWorldTrack?: RealWorldTrackData | null;
  freeRoamTarget?: { label: string; lat: number; lon: number; nonce: number } | null;
  freeRoamRepositionSignal?: number;
  freeRoamTeleportTarget?: { x: number; z: number; nonce: number } | null;
  roadImperfections?: RoadImperfectionSettings;
  showPoiSigns?: boolean;
  virtualInputRef?: MutableRefObject<SharedVirtualInputRefState>;
  onTelemetry: (telemetry: VehicleTelemetry) => void;
  onAvgConsumption?: (avgPer100Km: number | null) => void;
  onRaceLiveState?: (state: RaceLiveState) => void;
  onLapCompleted?: (payload: LapCompletedPayload) => void;
  onManualGhostSaved?: (ghost: GhostRecording) => void;
  onAcademyState?: (runtime: AcademySessionRuntime) => void;
  onAcademyCompleted?: (debrief: AcademyDebrief) => void;
  onRealTrackNavUpdate?: (nav: RealTrackNavSnapshot | null) => void;
  onFreeRoamWorldUpdate?: (snapshot: FreeRoamGpsSnapshot | null, status: FreeRoamStatus) => void;
  onFreeRoamOriginChange?: (origin: { lat: number; lon: number; baseElevationM: number } | null) => void;
  onNightRecommendChange?: (recommend: boolean) => void;
  onToggleCamera: () => void;
  onResetVehicle: () => void;
  onRightVehicle?: () => void;
  onToggleHud: () => void;
  onToggleMute: () => void;
  onToggleGarage: () => void;
  onToggleEnvironment: () => void;
  onCycleWipers: () => void;
  onToggleHeadlights: () => void;
  onToggleAbs: () => void;
  onToggleTcs: () => void;
  onToggleEsp: () => void;
  onTogglePause?: () => void;
  onCycleShiftMode?: (dir: 1 | -1) => void;
  wheelConfig?: WheelCalibrationConfig;
  onRequestManualShift?: () => void;
  onGamepadStatusChange?: (status: GamepadStatus) => void;
  onWheelStatusChange?: (status: { connected: boolean; active: boolean; label: string }) => void;
  onConnectedTestTrackActiveChange?: (active: boolean) => void;
  onEditorAction: (resolution: EditorPointerResolution, isRightClick: boolean) => void;
  onEditorRotate: () => void;
  onEditorMirror: () => void;
  onEditorUndo: () => void;
  onEditorDeleteLast: () => void;
  onEditorQuickAttach: () => void;
  onEditorElevationDelta: (delta: number) => void;
  onEditorHoverChange?: (status: EditorHoverStatus) => void;
  onFreeDrawAddNode: (x: number, y: number, z: number) => void;
  onFreeDrawSelectNode: (nodeId: string | null) => void;
  onFreeDrawMoveNode: (nodeId: string, x: number, z: number, recordUndo: boolean) => void;
  onFreeDrawDeleteNode: (nodeId: string) => void;
  onFreeDrawCommitStroke: (points: Array<{ x: number; y: number; z: number }>) => void;
}

const _camWorldPos = new THREE.Vector3();
const _camWorldQuat = new THREE.Quaternion();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _forwardDir = new THREE.Vector3();
const _eulerHead = new THREE.Euler(0, 0, 0, 'YXZ');
const _headQuat = new THREE.Quaternion();

interface WebGLProbeResult {
  supported: boolean;
  isSoftwareGl: boolean;
  isXboxBrowser: boolean;
  canvas: HTMLCanvasElement;
  context: WebGL2RenderingContext | null;
  errorReason: string | null;
}

/**
 * Acquires a WebGL2 context safely without falling through to WebGL1
 * (Three.js r187 dropped WebGL1 support, so passing a WebGL1 context crashes WebGLRenderer).
 * On Xbox Edge, retries across progressively simpler WebGL2 attributes on fresh canvases
 * without forcing stencil:false so the console browser never drops into the 2D fallback needlessly.
 */
function acquireWebGLContextSafe(): WebGLProbeResult {
  const isXboxBrowser = isXboxEdgeBrowser();
  const attempts: Array<WebGLContextAttributes | undefined> = isXboxBrowser
    ? [
        {
          antialias: false,
          alpha: false,
          depth: true,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        },
        undefined,
      ]
    : [
        {
          antialias: true,
          alpha: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        },
        undefined,
      ];

  let lastCanvas = document.createElement('canvas');
  let lastError: string | null = null;
  let lastStatusMessage = '';

  for (const opts of attempts) {
    const canvas = document.createElement('canvas');
    lastCanvas = canvas;
    let statusMsg = '';
    const onCreationError = (ev: Event) => {
      const msg = (ev as WebGLContextEvent).statusMessage;
      if (msg) statusMsg = msg;
    };
    canvas.addEventListener('webglcontextcreationerror', onCreationError);
    try {
      const gl = (
        opts ? canvas.getContext('webgl2', opts) : canvas.getContext('webgl2')
      ) as WebGL2RenderingContext | null;

      if (!gl) {
        if (statusMsg) lastStatusMessage = statusMsg;
        lastError = statusMsg || 'WebGL2 non disponibile';
        continue;
      }
      if (gl.isContextLost()) {
        lastError = 'Contesto WebGL2 perso in avvio';
        continue;
      }

      let isSoftwareGl = false;
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? '');
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Disabled/i.test(gpu);
      } catch {
        // Ignore renderer-info lookup errors on restricted browsers
      }

      return {
        supported: true,
        isSoftwareGl,
        isXboxBrowser,
        canvas,
        context: gl,
        errorReason: null,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Errore inizializzazione WebGL2';
    } finally {
      canvas.removeEventListener('webglcontextcreationerror', onCreationError);
    }
  }

  // Diagnostic-only check: distinguish "only WebGL1 exposed" vs "all WebGL blocked by browser/GPU"
  if (!lastStatusMessage) {
    try {
      const diagCanvas = document.createElement('canvas');
      const hasWebGL1 = Boolean(
        diagCanvas.getContext('webgl') || diagCanvas.getContext('experimental-webgl')
      );
      lastError = hasWebGL1
        ? 'Solo WebGL1 attivo (WebGL2 disattivato o bloccato)'
        : lastError ?? 'WebGL2 bloccato dal browser';
    } catch {
      lastError = lastError ?? 'WebGL2 non supportato';
    }
  }

  return {
    supported: false,
    isSoftwareGl: false,
    isXboxBrowser,
    canvas: lastCanvas,
    context: null,
    errorReason: lastError ?? 'WebGL2 non supportato',
  };
}

export function SimulationCanvas({
  simActive,
  paused = false,
  suspendLoop = false,
  appMode,
  graphicStyle,
  showroomOrbit,
  cameraMode,
  audioMuted,
  audioMixerSettings = DEFAULT_AUDIO_MIXER_SETTINGS,
  surfaceConfig,
  vehicleSetup,
  environmentConfig,
  customTrack,
  editorState,
  freeDrawState,
  wiperMode,
  headlightsOn,
  damageEnabled,
  resetSignal,
  rightSignal = 0,
  clearTireMarksSignal = 0,
  refuelSignal,
  repairSignal,
  editorZoomSignal,
  editorPitchSignal,
  timeAttackLaunchState,
  raceSessionNonce,
  activeGhost,
  absoluteGhost = null,
  setupGhost = null,
  ghostVisible,
  bestLapSecForTrack,
  saveGhostSignal,
  academyConfig,
  academyFinishSignal,
  realWorldTrack = null,
  freeRoamTarget = null,
  freeRoamRepositionSignal = 0,
  freeRoamTeleportTarget = null,
  roadImperfections = DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  showPoiSigns = true,
  virtualInputRef,
  onTelemetry,
  onAvgConsumption,
  onRaceLiveState,
  onLapCompleted,
  onManualGhostSaved,
  onAcademyState,
  onAcademyCompleted,
  onRealTrackNavUpdate,
  onFreeRoamWorldUpdate,
  onFreeRoamOriginChange,
  onNightRecommendChange,
  onToggleCamera,
  onResetVehicle,
  onRightVehicle,
  onToggleHud,
  onToggleMute,
  onToggleGarage,
  onToggleEnvironment,
  onCycleWipers,
  onToggleHeadlights,
  onToggleAbs,
  onToggleTcs,
  onToggleEsp,
  onTogglePause,
  onCycleShiftMode,
  wheelConfig = DEFAULT_WHEEL_CONFIG,
  onRequestManualShift,
  onGamepadStatusChange,
  onWheelStatusChange,
  onConnectedTestTrackActiveChange,
  onEditorAction,
  onEditorRotate,
  onEditorMirror,
  onEditorUndo,
  onEditorDeleteLast,
  onEditorQuickAttach,
  onEditorElevationDelta,
  onEditorHoverChange,
  onFreeDrawAddNode,
  onFreeDrawSelectNode,
  onFreeDrawMoveNode,
  onFreeDrawDeleteNode,
  onFreeDrawCommitStroke,
}: SimulationCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFallbackActive, setWebglFallbackActive] = useState(false);
  const [webglErrorReason, setWebglErrorReason] = useState<string | null>(null);
  const [webglContextLost, setWebglContextLost] = useState(false);
  const [rendererRetryNonce, setRendererRetryNonce] = useState(0);

  const simActiveRef = useRef(simActive);
  const pausedRef = useRef(paused);
  const suspendLoopRef = useRef(suspendLoop);
  const resumeTickRef = useRef<() => void>(() => {});
  const appModeRef = useRef(appMode);
  const graphicStyleRef = useRef(graphicStyle);
  const showroomOrbitRef = useRef(showroomOrbit);
  const cameraModeRef = useRef(cameraMode);
  const audioMutedRef = useRef(audioMuted);
  const audioMixerRef = useRef<AudioMixerSettings>(audioMixerSettings);
  const dragAreaCdARef = useRef<number>(
    computeVehicleEngineeringEstimate(vehicleSetup).dragAreaCdA
  );
  const surfaceConfigRef = useRef(surfaceConfig);
  const vehicleSetupRef = useRef(vehicleSetup);
  const environmentConfigRef = useRef(environmentConfig);
  const customTrackRef = useRef(customTrack);
  const editorStateRef = useRef(editorState);
  const freeDrawStateRef = useRef<FreeDrawCanvasState>(freeDrawState);
  const wiperModeRef = useRef(wiperMode);
  const headlightsOnRef = useRef(headlightsOn);
  const damageEnabledRef = useRef(damageEnabled);
  const timeAttackLaunchStateRef = useRef(timeAttackLaunchState);
  const activeGhostRef = useRef<GhostRecording | null>(activeGhost);
  const absoluteGhostRef = useRef<GhostRecording | null>(absoluteGhost);
  const setupGhostRef = useRef<GhostRecording | null>(setupGhost);
  const activeGhostPropRef = useRef<GhostRecording | null>(activeGhost);
  const absoluteGhostPropRef = useRef<GhostRecording | null>(absoluteGhost);
  const setupGhostPropRef = useRef<GhostRecording | null>(setupGhost);
  const ghostVisibleRef = useRef(ghostVisible);
  const bestLapSecForTrackRef = useRef<number | null>(bestLapSecForTrack);
  const academyConfigRef = useRef<AcademyCanvasConfig | null>(academyConfig);
  const realWorldTrackRef = useRef<RealWorldTrackData | null>(realWorldTrack);
  const roadImperfectionsRef = useRef<RoadImperfectionSettings>(roadImperfections);
  const showPoiSignsRef = useRef<boolean>(showPoiSigns);
  const virtualInputHolderRef = useRef<MutableRefObject<SharedVirtualInputRefState> | undefined>(
    virtualInputRef
  );
  virtualInputHolderRef.current = virtualInputRef;
  const realTrackCompiledRef = useRef<CompiledRealWorldTrack | null>(null);
  const realTrackRigRef = useRef<RealTrackSceneRig | null>(null);
  const freeRoamEngineRef = useRef<FreeRoamWorldEngine | null>(null);
  const freeRoamTargetRef = useRef(freeRoamTarget);
  const freeRoamTeleportNonceRef = useRef<number>(-1);
  const freeRoamActiveNonceRef = useRef<number>(-1);
  const freeRoamReadyRef = useRef<boolean>(false);
  const gpsEmitTimerRef = useRef<number>(0);
  const sceneObjRef = useRef<THREE.Scene | null>(null);
  const cameraObjRef = useRef<THREE.PerspectiveCamera | null>(null);
  const onTelemetryRef = useRef(onTelemetry);
  const onAvgConsumptionRef = useRef(onAvgConsumption);
  const onRaceLiveStateRef = useRef(onRaceLiveState);
  const onLapCompletedRef = useRef(onLapCompleted);
  const onManualGhostSavedRef = useRef(onManualGhostSaved);
  const onAcademyStateRef = useRef(onAcademyState);
  const onAcademyCompletedRef = useRef(onAcademyCompleted);
  const onRealTrackNavUpdateRef = useRef(onRealTrackNavUpdate);
  const onFreeRoamWorldUpdateRef = useRef(onFreeRoamWorldUpdate);
  const onFreeRoamOriginChangeRef = useRef(onFreeRoamOriginChange);
  const onNightRecommendChangeRef = useRef(onNightRecommendChange);
  const latestLampsOnFactorRef = useRef<number>(0);
  const latestNightFactorRef = useRef<number>(0);
  const lastRecommendedHeadlightsRef = useRef<boolean | null>(null);
  const onToggleCameraRef = useRef(onToggleCamera);
  const onResetVehicleRef = useRef(onResetVehicle);
  const onRightVehicleRef = useRef(onRightVehicle);
  const onToggleHudRef = useRef(onToggleHud);
  const onToggleMuteRef = useRef(onToggleMute);
  const onToggleGarageRef = useRef(onToggleGarage);
  const onToggleEnvironmentRef = useRef(onToggleEnvironment);
  const onCycleWipersRef = useRef(onCycleWipers);
  const onToggleHeadlightsRef = useRef(onToggleHeadlights);
  const onToggleAbsRef = useRef(onToggleAbs);
  const onToggleTcsRef = useRef(onToggleTcs);
  const onToggleEspRef = useRef(onToggleEsp);
  const onTogglePauseRef = useRef(onTogglePause);
  const onCycleShiftModeRef = useRef(onCycleShiftMode);
  const wheelConfigRef = useRef<WheelCalibrationConfig>(wheelConfig);
  const inputManagerRef = useRef<VehicleInputManager | null>(null);
  const onRequestManualShiftRef = useRef(onRequestManualShift);
  const onGamepadStatusChangeRef = useRef(onGamepadStatusChange);
  const onWheelStatusChangeRef = useRef(onWheelStatusChange);
  const onConnectedTestTrackActiveChangeRef = useRef(onConnectedTestTrackActiveChange);
  const connectedTrackRendererRef = useRef<TrackRendererRig | null>(null);
  const inConnectedTestTrackRef = useRef<boolean>(false);
  const connectedTrackPlanRef = useRef<TrackCheckpointsPlan | null>(null);
  const onEditorActionRef = useRef(onEditorAction);
  const onEditorRotateRef = useRef(onEditorRotate);
  const onEditorMirrorRef = useRef(onEditorMirror);
  const onEditorUndoRef = useRef(onEditorUndo);
  const onEditorDeleteLastRef = useRef(onEditorDeleteLast);
  const onEditorQuickAttachRef = useRef(onEditorQuickAttach);
  const onEditorElevationDeltaRef = useRef(onEditorElevationDelta);
  const onEditorHoverChangeRef = useRef(onEditorHoverChange);
  const onFreeDrawAddNodeRef = useRef(onFreeDrawAddNode);
  const onFreeDrawSelectNodeRef = useRef(onFreeDrawSelectNode);
  const onFreeDrawMoveNodeRef = useRef(onFreeDrawMoveNode);
  const onFreeDrawDeleteNodeRef = useRef(onFreeDrawDeleteNode);
  const onFreeDrawCommitStrokeRef = useRef(onFreeDrawCommitStroke);

  const physicsRef = useRef<VehiclePhysicsEngine | null>(null);
  const provingGroundRef = useRef<ProvingGroundRig | null>(null);
  const academyRigRef = useRef<AcademySceneRig | null>(null);
  const trackRendererRef = useRef<TrackRendererRig | null>(null);
  const trackEditorOverlayRef = useRef<TrackEditorOverlayRig | null>(null);
  const checkpointGatesRigRef = useRef<CheckpointGatesRig | null>(null);
  const ghostVehicleRigRef = useRef<GhostVehicleRig | null>(null);
  const vehicleRigRef = useRef<VehicleVisualRig | null>(null);
  const weatherRigRef = useRef<WeatherEffectsRig | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const tireEffectsRigRef = useRef<TireEffectsRig | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const audioRef = useRef<VehicleAudioEngine | null>(null);
  const orbitDistTargetRef = useRef<number>(125);
  const orbitPitchTargetRef = useRef<number | null>(null);
  const orbitTargetResetRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const renderEditorFrameNowRef = useRef<(() => void) | null>(null);
  const consumptionMeterRef = useRef(createConsumptionMeter(0));
  const consumptionNonceRef = useRef<number>(0);
  const lastAvgConsumptionRef = useRef<number | null>(null);
  const academyRuntimeRef = useRef<AcademySessionRuntime | null>(null);
  const latestGhostWorldPosRef = useRef<{ x: number; z: number } | null>(null);
  const snapChaseCamRef = useRef<boolean>(false);

  // Mutable race & Ghost A/B runtime state (zero 60Hz React re-renders)
  const racePlanRef = useRef<TrackCheckpointsPlan>(buildTrackCheckpoints(customTrack));
  const prevTrackIdRef = useRef<string>(customTrack.id);
  const prevTrackLayoutKeyRef = useRef<string>(
    `${customTrack.id}::${computeTrackLayoutHash(customTrack)}`
  );
  const raceRuntimeRef = useRef<{
    phase: RacePhase;
    countdownElapsedSec: number;
    goBannerRemainingSec: number;
    lapNumber: number;
    lapElapsedSec: number;
    lastLapSec: number | null;
    lastLapWasRecord: boolean;
    nextCheckpointIdx: number;
    lapInvalidated: boolean;
    missedCheckpoints: number;
    awaitingFlyingStart: boolean;
    trackProgressM: number;
    prevPos: { x: number; y: number; z: number } | null;
    samples: GhostSample[];
    lastSampleTimeSec: number;
    completedSamples: GhostSample[];
    completedDurationSec: number;
    completedDistanceM: number;
    completedSetupLabel: string;
    completedDims: ReturnType<typeof extractGhostVehicleDims> | null;
    freeDriveStarted: boolean;
  }>({
    phase: 'idle',
    countdownElapsedSec: 0,
    goBannerRemainingSec: 0,
    lapNumber: 1,
    lapElapsedSec: 0,
    lastLapSec: null,
    lastLapWasRecord: false,
    nextCheckpointIdx: 0,
    lapInvalidated: false,
    missedCheckpoints: 0,
    awaitingFlyingStart: false,
    trackProgressM: 0,
    prevPos: null,
    samples: [],
    lastSampleTimeSec: -1,
    completedSamples: [],
    completedDurationSec: 0,
    completedDistanceM: 0,
    completedSetupLabel: '',
    completedDims: null,
    freeDriveStarted: false,
  });

  const emitRaceLiveSnapshot = () => {
    if (!onRaceLiveStateRef.current) return;
    const rt = raceRuntimeRef.current;
    const plan = racePlanRef.current;
    const isRunningTiming =
      rt.phase === 'running' && (appModeRef.current === 'time_attack' || rt.freeDriveStarted);
    const ghostDeltaSec = isRunningTiming
      ? computeLiveGhostDeltaSec(activeGhostRef.current, rt.trackProgressM, rt.lapElapsedSec)
      : null;
    const absoluteGhostDeltaSec = isRunningTiming
      ? computeLiveGhostDeltaSec(absoluteGhostRef.current, rt.trackProgressM, rt.lapElapsedSec)
      : null;
    const setupGhostDeltaSec = isRunningTiming
      ? computeLiveGhostDeltaSec(setupGhostRef.current, rt.trackProgressM, rt.lapElapsedSec)
      : null;
    onRaceLiveStateRef.current({
      phase: rt.phase,
      countdownNumber:
        rt.phase === 'countdown' ? Math.max(1, 3 - Math.floor(rt.countdownElapsedSec)) : 0,
      goBannerRemainingSec: rt.goBannerRemainingSec,
      lapNumber: rt.lapNumber,
      currentLapSec: rt.lapElapsedSec,
      lastLapSec: rt.lastLapSec,
      bestLapSec: bestLapSecForTrackRef.current,
      lastLapWasRecord: rt.lastLapWasRecord,
      nextCheckpointIdx: rt.nextCheckpointIdx,
      totalCheckpoints: plan.gates.length,
      trackProgressM: rt.trackProgressM,
      totalTrackLengthM: plan.totalLengthM,
      ghostDeltaSec,
      absoluteGhostDeltaSec,
      setupGhostDeltaSec,
      activeGhostLabel: activeGhostRef.current?.setupLabel ?? null,
      canSaveGhost:
        !rt.lapInvalidated &&
        !rt.awaitingFlyingStart &&
        (rt.samples.length >= 2 || rt.completedSamples.length >= 2),
      lapInvalidated: rt.lapInvalidated,
      missedCheckpoints: rt.missedCheckpoints,
      awaitingFlyingStart: rt.awaitingFlyingStart,
      ghostWorldPos: latestGhostWorldPosRef.current,
    });
  };

  const resetRaceCycle = (
    mode: AppMode,
    launchState: 'staging' | 'countdown_and_race' | 'running_next_lap' | 'finished',
    keepLapNumber = false,
    awaitingFlyingStart = false
  ) => {
    const rt = raceRuntimeRef.current;
    rt.countdownElapsedSec = 0;
    rt.goBannerRemainingSec = 0;
    if (!keepLapNumber) {
      rt.lapNumber = 1;
      rt.lastLapSec = null;
      rt.lastLapWasRecord = false;
      rt.completedSamples = [];
      rt.completedDurationSec = 0;
      rt.completedDistanceM = 0;
      rt.completedSetupLabel = '';
      rt.completedDims = null;
    }
    rt.lapElapsedSec = 0;
    rt.nextCheckpointIdx = 0;
    rt.lapInvalidated = false;
    rt.missedCheckpoints = 0;
    rt.awaitingFlyingStart = awaitingFlyingStart;
    rt.trackProgressM = 0;
    rt.prevPos = null;
    rt.samples = [];
    rt.lastSampleTimeSec = -1;
    rt.freeDriveStarted = false;
    if (mode === 'time_attack') {
      rt.phase =
        launchState === 'staging'
          ? 'staging'
          : launchState === 'finished'
            ? 'finished'
            : launchState === 'running_next_lap'
              ? 'running'
              : 'countdown';
    } else if (mode === 'track_drive' || mode === 'real_world_drive') {
      rt.phase = 'running';
    } else {
      rt.phase = 'idle';
    }
    latestGhostWorldPosRef.current = null;
    emitRaceLiveSnapshot();
  };

  useEffect(() => {
    simActiveRef.current = simActive;
  }, [simActive]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const wasSuspended = suspendLoopRef.current;
    suspendLoopRef.current = suspendLoop;
    if (suspendLoop) {
      audioRef.current?.setMuted(true);
    } else {
      audioRef.current?.setMuted(audioMutedRef.current);
      if (wasSuspended) {
        resumeTickRef.current();
      }
    }
  }, [suspendLoop]);

  useEffect(() => {
    graphicStyleRef.current = graphicStyle;
    provingGroundRef.current?.setGraphicStyle(graphicStyle);
    trackRendererRef.current?.setGraphicStyle(graphicStyle);
    realTrackRigRef.current?.setGraphicStyle(graphicStyle);
    freeRoamEngineRef.current?.setGraphicStyle(graphicStyle);
    weatherRigRef.current?.setGraphicStyle(graphicStyle);
    vehicleRigRef.current?.setGraphicStyle(graphicStyle);
    if (rendererRef.current && !isXboxEdgeBrowser()) {
      rendererRef.current.toneMappingExposure =
        graphicStyle === 'motorsport_pro'
          ? 1.20
          : graphicStyle === 'hot_wheels'
          ? 1.18
          : 1.04;
    }
    if (sunLightRef.current) {
      sunLightRef.current.shadow.radius = graphicStyle === 'hot_wheels' ? 3.4 : 4.2;
    }
    if (physicsRef.current) {
      const wetness = physicsRef.current.getTelemetrySnapshot().surfaceWetness;
      provingGroundRef.current?.updateEnvironmentVisuals(
        surfaceConfigRef.current,
        environmentConfigRef.current,
        wetness
      );
    }
  }, [graphicStyle]);

  useEffect(() => {
    showroomOrbitRef.current = showroomOrbit;
  }, [showroomOrbit]);

  useEffect(() => {
    timeAttackLaunchStateRef.current = timeAttackLaunchState;
    const rt = raceRuntimeRef.current;
    if (appModeRef.current === 'time_attack') {
      if (timeAttackLaunchState === 'staging') {
        rt.phase = 'staging';
      } else if (timeAttackLaunchState === 'finished') {
        rt.phase = 'finished';
      } else if (timeAttackLaunchState === 'running_next_lap') {
        rt.lapNumber += 1;
        rt.countdownElapsedSec = 0;
        rt.goBannerRemainingSec = 0;
        rt.lapElapsedSec = 0;
        rt.nextCheckpointIdx = 0;
        rt.trackProgressM = 0;
        rt.prevPos = null;
        rt.samples = [];
        rt.lastSampleTimeSec = -1;
        rt.phase = 'running';
      } else if (rt.phase === 'staging' || rt.phase === 'idle' || rt.phase === 'finished') {
        rt.countdownElapsedSec = 0;
        rt.goBannerRemainingSec = 0;
        rt.lapElapsedSec = 0;
        rt.nextCheckpointIdx = 0;
        rt.trackProgressM = 0;
        rt.prevPos = null;
        rt.samples = [];
        rt.lastSampleTimeSec = -1;
        rt.phase = 'countdown';
      }
      emitRaceLiveSnapshot();
    }
  }, [timeAttackLaunchState]);

  const getActiveTrackIdentity = (): { trackId: string; layoutHash: string } => {
    const rw = realWorldTrackRef.current;
    if (isUsingRealWorldMode(appModeRef.current, rw) && rw) {
      return {
        trackId: rw.id,
        layoutHash: rw.layoutHash ?? computeRealTrackLayoutHash(rw),
      };
    }
    return {
      trackId: customTrackRef.current.id,
      layoutHash: computeTrackLayoutHash(customTrackRef.current),
    };
  };

  const syncActiveGhostRefs = () => {
    const { trackId, layoutHash } = getActiveTrackIdentity();
    const filterValid = (g: GhostRecording | null): GhostRecording | null =>
      isGhostMatchingTrack(g, trackId, layoutHash) ? g : null;

    const validGhost = filterValid(activeGhostPropRef.current);
    activeGhostRef.current = validGhost;
    absoluteGhostRef.current = filterValid(absoluteGhostPropRef.current);
    setupGhostRef.current = filterValid(setupGhostPropRef.current);
    if (validGhost) {
      ghostVehicleRigRef.current?.applyDimensions(validGhost.vehicleDims);
    }
  };

  useEffect(() => {
    activeGhostPropRef.current = activeGhost;
    absoluteGhostPropRef.current = absoluteGhost;
    setupGhostPropRef.current = setupGhost;
    syncActiveGhostRefs();
  }, [activeGhost, absoluteGhost, setupGhost, realWorldTrack, appMode]);

  useEffect(() => {
    ghostVisibleRef.current = ghostVisible;
  }, [ghostVisible]);

  useEffect(() => {
    bestLapSecForTrackRef.current = bestLapSecForTrack;
  }, [bestLapSecForTrack]);

  useEffect(() => {
    onConnectedTestTrackActiveChangeRef.current = onConnectedTestTrackActiveChange;
  }, [onConnectedTestTrackActiveChange]);

  const applyAcademySession = (cfg: AcademyCanvasConfig, resetCar: boolean) => {
    const physics = physicsRef.current;
    const ar = academyRigRef.current;
    const lesson = getLessonById(cfg.lessonId);
    if (physics) {
      physics.setTrack(null);
      physics.setCustomGroundSampler((x, z, _yHint, speedMs) =>
        sampleAcademyTerrainAt(cfg.lessonId, cfg.variant, x, z, speedMs)
      );
      if (resetCar) {
        physics.reset(lesson.spawn.x, lesson.spawn.z, lesson.spawn.yawRad, lesson.spawn.y);
      }
    }
    if (ar) {
      ar.setLesson(cfg.lessonId, cfg.variant);
      ar.updateEnvironmentVisuals(
        environmentConfigRef.current,
        physics ? physics.getTelemetrySnapshot().surfaceWetness : 0
      );
    }
    if (resetCar || !academyRuntimeRef.current || academyRuntimeRef.current.lessonId !== cfg.lessonId) {
      const nextRt = createAcademySessionRuntime(cfg.lessonId, cfg.variant, cfg.phase);
      academyRuntimeRef.current = nextRt;
      ar?.updateCones(nextRt.cones);
      onAcademyStateRef.current?.({ ...nextRt });
    } else {
      academyRuntimeRef.current.variant = cfg.variant;
      if (academyRuntimeRef.current.phase !== 'completed') {
        academyRuntimeRef.current.phase = cfg.phase;
      }
      onAcademyStateRef.current?.({ ...academyRuntimeRef.current });
    }
  };

  const applyRealWorldTrackSession = (
    trackData: RealWorldTrackData | null,
    resetCar: boolean
  ) => {
    const physics = physicsRef.current;
    const rwRig = realTrackRigRef.current;
    const cam = cameraObjRef.current;
    if (!trackData || trackData.points.length < 2) {
      realTrackCompiledRef.current = null;
      rwRig?.setRealWorldTrack(null);
      if (physics) {
        physics.setTrack(null);
        physics.setCustomGroundSampler(null);
      }
      return;
    }

    const compiled = rwRig
      ? rwRig.setRealWorldTrack(trackData)
      : compileRealWorldTrack(trackData);
    realTrackCompiledRef.current = compiled;
    if (rwRig) {
      rwRig.setRoadImperfectionSettings(roadImperfectionsRef.current);
      rwRig.setShowPoiSigns(showPoiSignsRef.current);
      rwRig.updateEnvironmentVisuals(
        environmentConfigRef.current,
        physics ? physics.getTelemetrySnapshot().surfaceWetness : 0,
        latestLampsOnFactorRef.current
      );
    }
    if (cam && compiled) {
      const desiredFar = isXboxEdgeBrowser()
        ? Math.min(1850, Math.max(1200, compiled.boundM * 1.9))
        : Math.max(2600, compiled.boundM * 2.1);
      if (Math.abs(cam.far - desiredFar) > 10) {
        cam.far = desiredFar;
        cam.updateProjectionMatrix();
      }
    }
    let rwPlan: TrackCheckpointsPlan | null = null;
    if (compiled) {
      rwPlan = buildRealTrackCheckpoints(compiled);
      racePlanRef.current = rwPlan;
      checkpointGatesRigRef.current?.setPlan(rwPlan);
    }
    if (physics && compiled) {
      physics.setTrack(null);
      physics.setCustomGroundSampler(
        createRealWorldGroundSampler(
          compiled,
          () => roadImperfectionsRef.current,
          () => (physicsRef.current ? physicsRef.current.getTelemetrySnapshot().surfaceWetness : 0)
        ),
        compiled.boundM,
        createRealWorldObstacleCollider(compiled)
      );
      if (resetCar) {
        snapChaseCamRef.current = true;
        if (appModeRef.current === 'time_attack' && rwPlan?.isClosedCircuit && rwPlan.totalLengthM >= 150) {
          const flyPose = getFlyingLapStartPose(rwPlan, 105);
          physics.reset(flyPose.x, flyPose.z, flyPose.yawRad, flyPose.y);
        } else {
          physics.reset(
            compiled.spawnPose.x,
            compiled.spawnPose.z,
            compiled.spawnPose.yawRad,
            compiled.spawnPose.y
          );
        }
      }
      vehicleRigRef.current?.updateFromTelemetry(physics.getTelemetrySnapshot(), false);
    }
    if (compiled) {
      const sp = compiled.spawnPose;
      onRealTrackNavUpdateRef.current?.(
        queryRealTrackNavigationAt(compiled, sp.x, sp.z, sp.yawRad)
      );
    } else {
      onRealTrackNavUpdateRef.current?.(null);
    }
    ghostVehicleRigRef.current?.updatePose(null, 0, false);
    checkpointGatesRigRef.current?.updateProgress(0, false, 0);
    latestGhostWorldPosRef.current = null;
    syncActiveGhostRefs();
  };

  useEffect(() => {
    const prevMode = appModeRef.current;
    appModeRef.current = appMode;

    const physics = physicsRef.current;
    const pg = provingGroundRef.current;
    const ar = academyRigRef.current;
    const tr = trackRendererRef.current;
    const te = trackEditorOverlayRef.current;
    const rw = realTrackRigRef.current;
    const fr = freeRoamEngineRef.current;
    const cam = cameraObjRef.current;

    const isFreeRoam = appMode === 'free_roam';
    realWorldTrackRef.current = realWorldTrack;
    const useReal = isUsingRealWorldMode(appMode, realWorldTrack);
    if (!useReal) {
      realTrackCompiledRef.current = null;
    }
    const isTrackActive =
      appMode === 'track_editor' ||
      ((appMode === 'track_drive' || appMode === 'time_attack') && !useReal);
    if (pg) pg.group.visible = appMode === 'proving_ground';
    if (connectedTrackRendererRef.current) {
      connectedTrackRendererRef.current.group.visible = appMode === 'proving_ground';
    }
    if (ar) ar.group.visible = appMode === 'academy';
    if (tr) tr.group.visible = isTrackActive;
    if (te) te.group.visible = appMode === 'track_editor';
    if (rw) rw.group.visible = useReal;
    if (fr) fr.group.visible = isFreeRoam;

    const defaultCamFar = isXboxEdgeBrowser() ? 1850 : 2600;
    if (cam && !useReal && !isFreeRoam && cam.far !== defaultCamFar) {
      cam.far = defaultCamFar;
      cam.updateProjectionMatrix();
    }

    if (physics && prevMode !== appMode) {
      tireEffectsRigRef.current?.clear();
      if (
        appMode !== 'time_attack' &&
        appMode !== 'track_drive' &&
        appMode !== 'real_world_drive'
      ) {
        ghostVehicleRigRef.current?.updatePose(null, 0, false);
        checkpointGatesRigRef.current?.updateProgress(0, false, 0);
      }
      if (!isFreeRoam && prevMode === 'free_roam') {
        onFreeRoamWorldUpdateRef.current?.(null, {
          phase: 'idle',
          loadedChunks: 0,
          loadingChunks: 0,
        });
        onFreeRoamOriginChangeRef.current?.(null);
        freeRoamReadyRef.current = false;
      }
      if (appMode === 'academy' && academyConfigRef.current) {
        onRealTrackNavUpdateRef.current?.(null);
        applyAcademySession(academyConfigRef.current, true);
      } else if (isFreeRoam) {
        onRealTrackNavUpdateRef.current?.(null);
        physics.setTrack(null);
        if (cam) {
          cam.far = isXboxEdgeBrowser() ? 1850 : 3600;
          cam.updateProjectionMatrix();
        }
        // World initializes via the freeRoamTarget effect below
      } else if (useReal) {
        realWorldTrackRef.current = realWorldTrack;
        applyRealWorldTrackSession(realWorldTrack, true);
      } else if (appMode === 'proving_ground') {
        onRealTrackNavUpdateRef.current?.(null);
        inConnectedTestTrackRef.current = false;
        onConnectedTestTrackActiveChangeRef.current?.(false);
        physics.setTrack(null);
        physics.setCustomGroundSampler(
          createConnectedProvingGroundSampler(() => surfaceConfigRef.current),
          1100,
          createConnectedProvingGroundCollider()
        );
        const connPlan =
          connectedTrackPlanRef.current ?? buildTrackCheckpoints(PRESET_CONNECTED_TEST_TRACK);
        connectedTrackPlanRef.current = connPlan;
        racePlanRef.current = connPlan;
        checkpointGatesRigRef.current?.setPlan(connPlan);
        physics.reset(0, 42, 0, 0);
      } else if (appMode === 'track_drive' || appMode === 'time_attack') {
        onRealTrackNavUpdateRef.current?.(null);
        physics.setCustomGroundSampler(null);
        physics.setTrack(customTrackRef.current);
        const plan = buildTrackCheckpoints(customTrackRef.current);
        racePlanRef.current = plan;
        checkpointGatesRigRef.current?.setPlan(plan);
        if (appMode === 'time_attack' && plan.isClosedCircuit && plan.totalLengthM >= 150) {
          const flyPose = getFlyingLapStartPose(plan, 105);
          snapChaseCamRef.current = true;
          physics.reset(flyPose.x, flyPose.z, flyPose.yawRad, flyPose.y);
        } else {
          physics.resetToTrackStart();
        }
      } else if (appMode === 'track_editor') {
        onRealTrackNavUpdateRef.current?.(null);
        physics.setCustomGroundSampler(null);
        physics.setTrack(customTrackRef.current);
        physics.resetToTrackStart();
        const sp = getTrackSpawnPoint(customTrackRef.current);
        orbitTargetResetRef.current = { x: sp.x, y: sp.y, z: sp.z };
      }
      vehicleRigRef.current?.updateFromTelemetry(physics.getTelemetrySnapshot(), false);
      const shouldAwaitFlying =
        appMode === 'time_attack' &&
        racePlanRef.current.isClosedCircuit &&
        racePlanRef.current.totalLengthM >= 150;
      resetRaceCycle(appMode, timeAttackLaunchStateRef.current, false, shouldAwaitFlying);
      consumptionNonceRef.current += 1;
      lastAvgConsumptionRef.current = null;
      onAvgConsumptionRef.current?.(null);
      onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());
    }
  }, [appMode]);

  useEffect(() => {
    onFreeRoamWorldUpdateRef.current = onFreeRoamWorldUpdate;
  }, [onFreeRoamWorldUpdate]);

  useEffect(() => {
    onFreeRoamOriginChangeRef.current = onFreeRoamOriginChange;
  }, [onFreeRoamOriginChange]);

  useEffect(() => {
    freeRoamTargetRef.current = freeRoamTarget;
    if (appMode !== 'free_roam' || !freeRoamTarget) return;
    if (freeRoamActiveNonceRef.current === freeRoamTarget.nonce) return;
    const physics = physicsRef.current;
    const fr = freeRoamEngineRef.current;
    if (!physics || !fr) return;

    freeRoamActiveNonceRef.current = freeRoamTarget.nonce;
    freeRoamReadyRef.current = false;
    fr.group.visible = true;
    fr.setGraphicStyle(graphicStyleRef.current);
    fr.setShowPoiSigns(showPoiSignsRef.current);

    let cancelled = false;
    onFreeRoamWorldUpdateRef.current?.(null, {
      phase: 'loading',
      loadedChunks: 0,
      loadingChunks: 1,
    });
    void fr
      .initAtLatLon(freeRoamTarget.lat, freeRoamTarget.lon)
      .then(() => {
        if (cancelled || appModeRef.current !== 'free_roam') return;
        physics.setTrack(null);
        // Infinity disables fixed square bound for true open-world kilometer travel
        physics.setCustomGroundSampler(
          (x, z, yHint, speedMs) => fr.sampleGround(x, z, yHint, speedMs),
          Infinity,
          fr.getHorizontalCollider()
        );
        const pose = fr.getNearestDrivableRoadPose(0, 0);
        if (pose) {
          physics.reset(pose.x, pose.z, pose.yawRad, pose.y + 0.05);
        } else {
          physics.reset(0, 0, 0, 0);
        }
        fr.updateEnvironmentVisuals(
          environmentConfigRef.current,
          physics.getTelemetrySnapshot().surfaceWetness,
          latestLampsOnFactorRef.current
        );
        freeRoamReadyRef.current = true;
        onFreeRoamOriginChangeRef.current?.(fr.getOrigin());
        const t = physics.getTelemetrySnapshot();
        const stats = fr.getStats();
        onFreeRoamWorldUpdateRef.current?.(fr.getGpsSnapshot(t.posX, t.posZ, t.yawRad, 980), {
          phase: 'ready',
          loadedChunks: stats.loadedChunks,
          loadingChunks: stats.loadingChunks,
        });
        vehicleRigRef.current?.updateFromTelemetry(t, false);
        onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());
      })
      .catch(() => {
        if (cancelled) return;
        onFreeRoamWorldUpdateRef.current?.(null, {
          phase: 'error',
          loadedChunks: 0,
          loadingChunks: 0,
          errorMessage: 'Impossibile scaricare la mappa della zona. Verifica la connessione.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [appMode, freeRoamTarget]);

  useEffect(() => {
    if (freeRoamRepositionSignal <= 0 || appModeRef.current !== 'free_roam') return;
    const physics = physicsRef.current;
    const fr = freeRoamEngineRef.current;
    if (!physics || !fr || !freeRoamReadyRef.current) return;
    const cur = physics.getTelemetrySnapshot();
    const pose = fr.getNearestDrivableRoadPose(cur.posX, cur.posZ);
    if (pose) {
      tireEffectsRigRef.current?.clear();
      physics.reset(pose.x, pose.z, pose.yawRad, pose.y + 0.05);
      onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());
    }
  }, [freeRoamRepositionSignal]);

  useEffect(() => {
    if (!freeRoamTeleportTarget || appModeRef.current !== 'free_roam') return;
    if (freeRoamTeleportNonceRef.current === freeRoamTeleportTarget.nonce) return;
    const physics = physicsRef.current;
    const fr = freeRoamEngineRef.current;
    if (!physics || !fr || !freeRoamReadyRef.current) return;

    freeRoamTeleportNonceRef.current = freeRoamTeleportTarget.nonce;
    let cancelled = false;
    onFreeRoamWorldUpdateRef.current?.(null, {
      phase: 'loading',
      loadedChunks: fr.getStats().loadedChunks,
      loadingChunks: 1,
    });
    void fr
      .teleportToWorldXZ(freeRoamTeleportTarget.x, freeRoamTeleportTarget.z)
      .then((pose) => {
        if (cancelled || appModeRef.current !== 'free_roam') return;
        tireEffectsRigRef.current?.clear();
        physics.reset(pose.x, pose.z, pose.yawRad, pose.y + 0.05);
        snapChaseCamRef.current = true;
        const t = physics.getTelemetrySnapshot();
        const stats = fr.getStats();
        onFreeRoamWorldUpdateRef.current?.(fr.getGpsSnapshot(t.posX, t.posZ, t.yawRad, 980), {
          phase: 'ready',
          loadedChunks: stats.loadedChunks,
          loadingChunks: stats.loadingChunks,
        });
        vehicleRigRef.current?.updateFromTelemetry(t, false);
        onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());
      })
      .catch(() => {
        if (cancelled) return;
        const stats = fr.getStats();
        onFreeRoamWorldUpdateRef.current?.(null, {
          phase: 'ready',
          loadedChunks: stats.loadedChunks,
          loadingChunks: stats.loadingChunks,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [freeRoamTeleportTarget]);

  useEffect(() => {
    const prevTrack = realWorldTrackRef.current;
    const prevId = prevTrack?.id ?? null;
    const prevScenario = prevTrack?.config.scenario ?? null;
    const prevLayoutHash = prevTrack
      ? prevTrack.layoutHash ?? computeRealTrackLayoutHash(prevTrack)
      : null;
    realWorldTrackRef.current = realWorldTrack;
    const useReal = isUsingRealWorldMode(appModeRef.current, realWorldTrack);
    if (realTrackRigRef.current) {
      realTrackRigRef.current.group.visible = useReal;
    }
    if (trackRendererRef.current && (appModeRef.current === 'track_drive' || appModeRef.current === 'time_attack')) {
      trackRendererRef.current.group.visible = !useReal;
    }
    if (useReal && realWorldTrack) {
      const nextLayoutHash =
        realWorldTrack.layoutHash ?? computeRealTrackLayoutHash(realWorldTrack);
      const idChanged = prevId !== realWorldTrack.id || !realTrackCompiledRef.current;
      const scenarioChanged = prevScenario !== realWorldTrack.config.scenario;
      const layoutChanged = prevLayoutHash !== nextLayoutHash;
      if (idChanged || scenarioChanged || layoutChanged) {
        if (idChanged || layoutChanged) {
          tireEffectsRigRef.current?.clear();
        }
        applyRealWorldTrackSession(realWorldTrack, idChanged || layoutChanged);
        resetRaceCycle(appModeRef.current, timeAttackLaunchStateRef.current, false);
        if (physicsRef.current && (idChanged || layoutChanged)) {
          consumptionNonceRef.current += 1;
          lastAvgConsumptionRef.current = null;
          onAvgConsumptionRef.current?.(null);
          onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
        }
      }
    } else if (!realWorldTrack && prevId !== null) {
      realTrackCompiledRef.current = null;
      onRealTrackNavUpdateRef.current?.(null);
    }
  }, [realWorldTrack]);

  useEffect(() => {
    roadImperfectionsRef.current = roadImperfections;
    realTrackRigRef.current?.setRoadImperfectionSettings(roadImperfections);
  }, [roadImperfections]);

  useEffect(() => {
    showPoiSignsRef.current = showPoiSigns;
    realTrackRigRef.current?.setShowPoiSigns(showPoiSigns);
    freeRoamEngineRef.current?.setShowPoiSigns(showPoiSigns);
  }, [showPoiSigns]);

  useEffect(() => {
    const prevCfg = academyConfigRef.current;
    academyConfigRef.current = academyConfig;
    if (appModeRef.current === 'academy' && academyConfig) {
      const shouldReset =
        !prevCfg ||
        prevCfg.lessonId !== academyConfig.lessonId ||
        prevCfg.variant !== academyConfig.variant ||
        prevCfg.sessionNonce !== academyConfig.sessionNonce;
      if (shouldReset) {
        tireEffectsRigRef.current?.clear();
      }
      applyAcademySession(academyConfig, shouldReset);
      if (shouldReset && physicsRef.current) {
        consumptionNonceRef.current += 1;
        lastAvgConsumptionRef.current = null;
        onAvgConsumptionRef.current?.(null);
        onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
      }
    }
  }, [
    academyConfig?.lessonId,
    academyConfig?.variant,
    academyConfig?.phase,
    academyConfig?.sessionNonce,
  ]);

  useEffect(() => {
    if (academyFinishSignal <= 0) return;
    if (
      appModeRef.current === 'academy' &&
      academyRuntimeRef.current &&
      physicsRef.current &&
      academyRuntimeRef.current.phase !== 'completed'
    ) {
      const rt = academyRuntimeRef.current;
      const tel = physicsRef.current.getTelemetrySnapshot();
      rt.phase = 'completed';
      rt.exitSpeedKmh = Math.round(tel.speedKmh);
      rt.debrief = evaluateAcademyDebrief(rt, tel);
      onAcademyStateRef.current?.({ ...rt });
      onAcademyCompletedRef.current?.(rt.debrief);
    }
  }, [academyFinishSignal]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    audioMutedRef.current = audioMuted;
    audioRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  useEffect(() => {
    audioMixerRef.current = audioMixerSettings;
    audioRef.current?.setMixerSettings(audioMixerSettings);
  }, [audioMixerSettings]);

  useEffect(() => {
    surfaceConfigRef.current = surfaceConfig;
    physicsRef.current?.setSurfaceConfig(surfaceConfig);
    provingGroundRef.current?.updateConfig(surfaceConfig);
    if (physicsRef.current) {
      provingGroundRef.current?.updateEnvironmentVisuals(
        surfaceConfig,
        environmentConfigRef.current,
        physicsRef.current.getTelemetrySnapshot().surfaceWetness
      );
    }
  }, [surfaceConfig]);

  useEffect(() => {
    vehicleSetupRef.current = vehicleSetup;
    dragAreaCdARef.current = computeVehicleEngineeringEstimate(vehicleSetup).dragAreaCdA;
    vehicleRigRef.current?.applySetup(vehicleSetup);
    if (physicsRef.current) {
      physicsRef.current.setVehicleSetup(vehicleSetup);
      vehicleRigRef.current?.updateFromTelemetry(
        physicsRef.current.getTelemetrySnapshot(),
        false
      );
      onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
    }
  }, [vehicleSetup]);

  useEffect(() => {
    environmentConfigRef.current = environmentConfig;
    physicsRef.current?.setEnvironmentConfig(environmentConfig);
    if (physicsRef.current) {
      const wetness = physicsRef.current.getTelemetrySnapshot().surfaceWetness;
      provingGroundRef.current?.updateEnvironmentVisuals(
        surfaceConfigRef.current,
        environmentConfig,
        wetness
      );
      trackRendererRef.current?.updateEnvironmentVisuals(
        environmentConfig,
        wetness,
        latestLampsOnFactorRef.current
      );
      realTrackRigRef.current?.updateEnvironmentVisuals(
        environmentConfig,
        wetness,
        latestLampsOnFactorRef.current
      );
    }
  }, [environmentConfig]);

  const prevCheckpointSigRef = useRef<string>('');

  useEffect(() => {
    customTrackRef.current = customTrack;
    trackRendererRef.current?.setTrack(customTrack);
    const nextLayoutHash = computeTrackLayoutHash(customTrack);
    const checkpointSig = `${customTrack.id}::${nextLayoutHash}`;
    const plan =
      checkpointSig === prevCheckpointSigRef.current && racePlanRef.current.trackId === customTrack.id
        ? racePlanRef.current
        : buildTrackCheckpoints(customTrack);
    if (checkpointSig !== prevCheckpointSigRef.current) {
      prevCheckpointSigRef.current = checkpointSig;
      racePlanRef.current = plan;
      checkpointGatesRigRef.current?.setPlan(plan);
    }

    const nextKey = `${customTrack.id}::${plan.trackLayoutHash}`;
    const trackIdChanged = prevTrackIdRef.current !== customTrack.id;
    prevTrackIdRef.current = customTrack.id;
    const layoutChanged = prevTrackLayoutKeyRef.current !== nextKey;
    prevTrackLayoutKeyRef.current = nextKey;

    if (isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current)) {
      return;
    }

    const isWrongLayout = (g: GhostRecording | null) =>
      g && (g.trackId !== customTrack.id || g.trackLayoutHash !== plan.trackLayoutHash);
    if (isWrongLayout(activeGhostRef.current)) activeGhostRef.current = null;
    if (isWrongLayout(absoluteGhostRef.current)) absoluteGhostRef.current = null;
    if (isWrongLayout(setupGhostRef.current)) setupGhostRef.current = null;

    if (appModeRef.current === 'track_editor' && trackIdChanged) {
      const sp = getTrackSpawnPoint(customTrack);
      orbitTargetResetRef.current = { x: sp.x, y: sp.y, z: sp.z };
    }
    if (appModeRef.current !== 'proving_ground' && physicsRef.current) {
      physicsRef.current.setTrack(customTrack);
      if (appModeRef.current === 'track_editor' || appModeRef.current === 'time_attack') {
        if (layoutChanged || trackIdChanged) {
          const isFlying =
            appModeRef.current === 'time_attack' &&
            plan.isClosedCircuit &&
            plan.totalLengthM >= 150;
          if (isFlying) {
            const flyPose = getFlyingLapStartPose(plan, 105);
            snapChaseCamRef.current = true;
            physicsRef.current.reset(flyPose.x, flyPose.z, flyPose.yawRad, flyPose.y);
          } else {
            physicsRef.current.resetToTrackStart();
          }
          resetRaceCycle(appModeRef.current, timeAttackLaunchStateRef.current, false, isFlying);
        }
      } else if (layoutChanged) {
        resetRaceCycle(appModeRef.current, timeAttackLaunchStateRef.current, false, false);
      }
    } else if (layoutChanged) {
      resetRaceCycle(appModeRef.current, timeAttackLaunchStateRef.current, false, false);
    }

    if (appModeRef.current === 'track_editor' && !suspendLoopRef.current) {
      renderEditorFrameNowRef.current?.();
    }
  }, [customTrack]);

  useEffect(() => {
    editorStateRef.current = editorState;
  }, [editorState]);

  useEffect(() => {
    freeDrawStateRef.current = freeDrawState;
  }, [freeDrawState]);

  useEffect(() => {
    if (editorZoomSignal.nonce > 0) {
      const maxDist = Math.max(780, getTrackExtentM(customTrackRef.current) * 1.45);
      orbitDistTargetRef.current = Math.max(
        24,
        Math.min(maxDist, orbitDistTargetRef.current + editorZoomSignal.delta)
      );
    }
  }, [editorZoomSignal]);

  useEffect(() => {
    if (editorPitchSignal.nonce > 0) {
      orbitPitchTargetRef.current = THREE.MathUtils.clamp(editorPitchSignal.pitch, 0.28, 1.52);
    }
  }, [editorPitchSignal]);

  useEffect(() => {
    wiperModeRef.current = wiperMode;
  }, [wiperMode]);

  useEffect(() => {
    headlightsOnRef.current = headlightsOn;
  }, [headlightsOn]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    onAvgConsumptionRef.current = onAvgConsumption;
  }, [onAvgConsumption]);

  useEffect(() => {
    onRaceLiveStateRef.current = onRaceLiveState;
  }, [onRaceLiveState]);

  useEffect(() => {
    onLapCompletedRef.current = onLapCompleted;
  }, [onLapCompleted]);

  useEffect(() => {
    onRealTrackNavUpdateRef.current = onRealTrackNavUpdate;
  }, [onRealTrackNavUpdate]);

  useEffect(() => {
    onNightRecommendChangeRef.current = onNightRecommendChange;
  }, [onNightRecommendChange]);

  useEffect(() => {
    onManualGhostSavedRef.current = onManualGhostSaved;
  }, [onManualGhostSaved]);

  useEffect(() => {
    onAcademyStateRef.current = onAcademyState;
  }, [onAcademyState]);

  useEffect(() => {
    onAcademyCompletedRef.current = onAcademyCompleted;
  }, [onAcademyCompleted]);

  useEffect(() => {
    onToggleCameraRef.current = onToggleCamera;
  }, [onToggleCamera]);

  useEffect(() => {
    onResetVehicleRef.current = onResetVehicle;
  }, [onResetVehicle]);

  useEffect(() => {
    onRightVehicleRef.current = onRightVehicle;
  }, [onRightVehicle]);

  useEffect(() => {
    onToggleHudRef.current = onToggleHud;
  }, [onToggleHud]);

  useEffect(() => {
    onToggleMuteRef.current = onToggleMute;
  }, [onToggleMute]);

  useEffect(() => {
    onToggleGarageRef.current = onToggleGarage;
  }, [onToggleGarage]);

  useEffect(() => {
    onToggleEnvironmentRef.current = onToggleEnvironment;
  }, [onToggleEnvironment]);

  useEffect(() => {
    onCycleWipersRef.current = onCycleWipers;
  }, [onCycleWipers]);

  useEffect(() => {
    onToggleHeadlightsRef.current = onToggleHeadlights;
  }, [onToggleHeadlights]);

  useEffect(() => {
    onToggleAbsRef.current = onToggleAbs;
  }, [onToggleAbs]);

  useEffect(() => {
    onToggleTcsRef.current = onToggleTcs;
  }, [onToggleTcs]);

  useEffect(() => {
    onToggleEspRef.current = onToggleEsp;
  }, [onToggleEsp]);

  useEffect(() => {
    onTogglePauseRef.current = onTogglePause;
  }, [onTogglePause]);

  useEffect(() => {
    onCycleShiftModeRef.current = onCycleShiftMode;
  }, [onCycleShiftMode]);

  useEffect(() => {
    onGamepadStatusChangeRef.current = onGamepadStatusChange;
  }, [onGamepadStatusChange]);

  useEffect(() => {
    onRequestManualShiftRef.current = onRequestManualShift;
  }, [onRequestManualShift]);

  useEffect(() => {
    onWheelStatusChangeRef.current = onWheelStatusChange;
  }, [onWheelStatusChange]);

  useEffect(() => {
    wheelConfigRef.current = wheelConfig;
    inputManagerRef.current?.setWheelConfig(wheelConfig);
  }, [wheelConfig]);

  useEffect(() => {
    onEditorActionRef.current = onEditorAction;
  }, [onEditorAction]);

  useEffect(() => {
    onEditorRotateRef.current = onEditorRotate;
  }, [onEditorRotate]);

  useEffect(() => {
    onEditorMirrorRef.current = onEditorMirror;
  }, [onEditorMirror]);

  useEffect(() => {
    onEditorUndoRef.current = onEditorUndo;
  }, [onEditorUndo]);

  useEffect(() => {
    onEditorDeleteLastRef.current = onEditorDeleteLast;
  }, [onEditorDeleteLast]);

  useEffect(() => {
    onEditorQuickAttachRef.current = onEditorQuickAttach;
  }, [onEditorQuickAttach]);

  useEffect(() => {
    onEditorElevationDeltaRef.current = onEditorElevationDelta;
  }, [onEditorElevationDelta]);

  useEffect(() => {
    onEditorHoverChangeRef.current = onEditorHoverChange;
  }, [onEditorHoverChange]);

  useEffect(() => {
    onFreeDrawAddNodeRef.current = onFreeDrawAddNode;
  }, [onFreeDrawAddNode]);

  useEffect(() => {
    onFreeDrawSelectNodeRef.current = onFreeDrawSelectNode;
  }, [onFreeDrawSelectNode]);

  useEffect(() => {
    onFreeDrawMoveNodeRef.current = onFreeDrawMoveNode;
  }, [onFreeDrawMoveNode]);

  useEffect(() => {
    onFreeDrawDeleteNodeRef.current = onFreeDrawDeleteNode;
  }, [onFreeDrawDeleteNode]);

  useEffect(() => {
    onFreeDrawCommitStrokeRef.current = onFreeDrawCommitStroke;
  }, [onFreeDrawCommitStroke]);

  useEffect(() => {
    if (raceSessionNonce > 0 && physicsRef.current) {
      tireEffectsRigRef.current?.clear();
      if (
        appModeRef.current === 'time_attack' ||
        appModeRef.current === 'track_drive' ||
        appModeRef.current === 'real_world_drive'
      ) {
        if (isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current) && realWorldTrackRef.current) {
          applyRealWorldTrackSession(realWorldTrackRef.current, true);
        } else {
          physicsRef.current.setTrack(customTrackRef.current);
          const plan = buildTrackCheckpoints(customTrackRef.current);
          racePlanRef.current = plan;
          checkpointGatesRigRef.current?.setPlan(plan);
          if (appModeRef.current === 'time_attack' && plan.isClosedCircuit && plan.totalLengthM >= 150) {
            const flyPose = getFlyingLapStartPose(plan, 105);
            snapChaseCamRef.current = true;
            physicsRef.current.reset(flyPose.x, flyPose.z, flyPose.yawRad, flyPose.y);
          } else {
            physicsRef.current.resetToTrackStart();
          }
        }
        const shouldAwaitFlying =
          appModeRef.current === 'time_attack' &&
          racePlanRef.current.isClosedCircuit &&
          racePlanRef.current.totalLengthM >= 150;
        resetRaceCycle(appModeRef.current, timeAttackLaunchStateRef.current, false, shouldAwaitFlying);
        consumptionNonceRef.current += 1;
        lastAvgConsumptionRef.current = null;
        onAvgConsumptionRef.current?.(null);
        onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
      }
    }
  }, [raceSessionNonce]);

  useEffect(() => {
    if (saveGhostSignal <= 0) return;
    const rt = raceRuntimeRef.current;
    const plan = racePlanRef.current;
    const useLive = rt.samples.length >= 2;
    const samplesToSave = useLive ? rt.samples : rt.completedSamples;
    if (samplesToSave.length < 2) return;

    const lastSample = samplesToSave[samplesToSave.length - 1];
    const activeReal = isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current)
      ? realWorldTrackRef.current
      : null;
    const trackId = activeReal ? activeReal.id : customTrackRef.current.id;
    const trackName = activeReal ? activeReal.config.name : customTrackRef.current.name;
    const layoutHash = activeReal
      ? plan.trackLayoutHash
      : computeTrackLayoutHash(customTrackRef.current);
    const ghost: GhostRecording = {
      id: `ghost_ab::${trackId}::${layoutHash}::${Date.now().toString(36)}`,
      trackId,
      trackName,
      trackLayoutHash: layoutHash,
      setupSignature: computeSetupSignature(vehicleSetupRef.current),
      createdAt: Date.now(),
      durationSec: useLive ? Math.max(rt.lapElapsedSec, lastSample.t) : rt.completedDurationSec,
      totalDistanceM: useLive
        ? Math.max(rt.trackProgressM, lastSample.d)
        : rt.completedDistanceM,
      setupLabel: useLive
        ? formatSetupGhostLabel(vehicleSetupRef.current)
        : rt.completedSetupLabel || formatSetupGhostLabel(vehicleSetupRef.current),
      vehicleDims: useLive
        ? extractGhostVehicleDims(vehicleSetupRef.current)
        : rt.completedDims ?? extractGhostVehicleDims(vehicleSetupRef.current),
      samples: samplesToSave.map((s) => ({ ...s })),
    };
    onManualGhostSavedRef.current?.(ghost);
    void plan;
  }, [saveGhostSignal]);

  useEffect(() => {
    if (resetSignal > 0 && physicsRef.current) {
      tireEffectsRigRef.current?.clear();
      if (appModeRef.current === 'academy' && academyConfigRef.current) {
        applyAcademySession(
          {
            ...academyConfigRef.current,
            phase: academyConfigRef.current.phase === 'brief' ? 'brief' : 'ready',
          },
          true
        );
      } else if (
        isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current) &&
        realTrackCompiledRef.current
      ) {
        const activePlan = racePlanRef.current;
        const isFlying =
          appModeRef.current === 'time_attack' &&
          activePlan.isClosedCircuit &&
          activePlan.totalLengthM >= 150;
        if (isFlying) {
          const flyPose = getFlyingLapStartPose(activePlan, 105);
          snapChaseCamRef.current = true;
          physicsRef.current.reset(flyPose.x, flyPose.z, flyPose.yawRad, flyPose.y);
        } else {
          const sp = realTrackCompiledRef.current.spawnPose;
          physicsRef.current.reset(sp.x, sp.z, sp.yawRad, sp.y);
        }
        if (
          appModeRef.current === 'time_attack' ||
          appModeRef.current === 'track_drive' ||
          appModeRef.current === 'real_world_drive'
        ) {
          resetRaceCycle(
            appModeRef.current,
            appModeRef.current === 'time_attack' ? 'countdown_and_race' : timeAttackLaunchStateRef.current,
            false,
            isFlying
          );
        }
      } else if (
        appModeRef.current === 'free_roam' &&
        freeRoamEngineRef.current &&
        freeRoamReadyRef.current
      ) {
        const cur = physicsRef.current.getTelemetrySnapshot();
        const pose = freeRoamEngineRef.current.getNearestDrivableRoadPose(cur.posX, cur.posZ);
        if (pose) {
          physicsRef.current.reset(pose.x, pose.z, pose.yawRad, pose.y + 0.05);
        }
      } else if (appModeRef.current === 'track_drive' || appModeRef.current === 'time_attack') {
        const activePlan = racePlanRef.current;
        const isFlying =
          appModeRef.current === 'time_attack' &&
          activePlan.isClosedCircuit &&
          activePlan.totalLengthM >= 150;
        if (isFlying) {
          const flyPose = getFlyingLapStartPose(activePlan, 105);
          snapChaseCamRef.current = true;
          physicsRef.current.reset(flyPose.x, flyPose.z, flyPose.yawRad, flyPose.y);
        } else {
          physicsRef.current.resetToTrackStart();
        }
        resetRaceCycle(
          appModeRef.current,
          appModeRef.current === 'time_attack' ? 'countdown_and_race' : timeAttackLaunchStateRef.current,
          false,
          isFlying
        );
      } else {
        physicsRef.current.reset(0, 42, 0, 0);
      }
      consumptionNonceRef.current += 1;
      lastAvgConsumptionRef.current = null;
      onAvgConsumptionRef.current?.(null);
      onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
    }
  }, [resetSignal]);

  useEffect(() => {
    if (rightSignal > 0 && physicsRef.current) {
      physicsRef.current.rightInPlace();
      onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
    }
  }, [rightSignal]);

  useEffect(() => {
    if (clearTireMarksSignal > 0) {
      tireEffectsRigRef.current?.clear();
    }
  }, [clearTireMarksSignal]);

  useEffect(() => {
    if (refuelSignal > 0 && physicsRef.current) {
      physicsRef.current.refuelToFull();
      consumptionNonceRef.current += 1;
      lastAvgConsumptionRef.current = null;
      onAvgConsumptionRef.current?.(null);
      onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
    }
  }, [refuelSignal]);

  useEffect(() => {
    damageEnabledRef.current = damageEnabled;
    if (physicsRef.current) {
      physicsRef.current.setDamageEnabled(damageEnabled);
      onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
    }
  }, [damageEnabled]);

  useEffect(() => {
    if (repairSignal > 0 && physicsRef.current) {
      physicsRef.current.repairVehicle();
      onTelemetryRef.current(physicsRef.current.getDisplayTelemetrySnapshot());
    }
  }, [repairSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const physics = new VehiclePhysicsEngine();
    physics.setSurfaceConfig(surfaceConfigRef.current);
    physics.setVehicleSetup(vehicleSetupRef.current);
    physics.setEnvironmentConfig(environmentConfigRef.current);
    physics.setDamageEnabled(damageEnabledRef.current);
    if (appModeRef.current === 'academy' && academyConfigRef.current) {
      const cfg = academyConfigRef.current;
      const lesson = getLessonById(cfg.lessonId);
      physics.setCustomGroundSampler((x, z, _yHint, speedMs) =>
        sampleAcademyTerrainAt(cfg.lessonId, cfg.variant, x, z, speedMs)
      );
      physics.reset(lesson.spawn.x, lesson.spawn.z, lesson.spawn.yawRad, lesson.spawn.y);
    } else if (
      isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current) &&
      realWorldTrackRef.current
    ) {
      const compiled = compileRealWorldTrack(realWorldTrackRef.current);
      realTrackCompiledRef.current = compiled;
      racePlanRef.current = buildRealTrackCheckpoints(compiled);
      physics.setTrack(null);
      physics.setCustomGroundSampler(
        createRealWorldGroundSampler(
          compiled,
          () => roadImperfectionsRef.current,
          () => (physicsRef.current ? physicsRef.current.getTelemetrySnapshot().surfaceWetness : 0)
        ),
        compiled.boundM,
        createRealWorldObstacleCollider(compiled)
      );
      physics.reset(
        compiled.spawnPose.x,
        compiled.spawnPose.z,
        compiled.spawnPose.yawRad,
        compiled.spawnPose.y
      );
    } else if (
      appModeRef.current === 'track_drive' ||
      appModeRef.current === 'track_editor' ||
      appModeRef.current === 'time_attack'
    ) {
      physics.setTrack(customTrackRef.current);
      physics.resetToTrackStart();
    } else {
      physics.setTrack(null);
      physics.setCustomGroundSampler(
        createConnectedProvingGroundSampler(() => surfaceConfigRef.current),
        1100,
        createConnectedProvingGroundCollider()
      );
      const connPlan = buildTrackCheckpoints(PRESET_CONNECTED_TEST_TRACK);
      connectedTrackPlanRef.current = connPlan;
      racePlanRef.current = connPlan;
      physics.reset(0, 42, 0, 0);
    }
    physicsRef.current = physics;

    const audioEngine = new VehicleAudioEngine();
    audioEngine.setMuted(audioMutedRef.current);
    audioEngine.setMixerSettings(audioMixerRef.current);
    audioRef.current = audioEngine;

    const initialTelemetry = physics.getTelemetrySnapshot();
    onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());

    const inputManager = new VehicleInputManager({
      isSimActive: () =>
        simActiveRef.current &&
        !pausedRef.current &&
        !suspendLoopRef.current &&
        appModeRef.current !== 'track_editor' &&
        !showroomOrbitRef.current,
      canTogglePause: () =>
        simActiveRef.current &&
        !suspendLoopRef.current &&
        appModeRef.current !== 'track_editor' &&
        !showroomOrbitRef.current,
      onToggleCamera: () => onToggleCameraRef.current(),
      onResetVehicle: () => onResetVehicleRef.current(),
      onRightVehicle: () => onRightVehicleRef.current?.(),
      onToggleHud: () => onToggleHudRef.current(),
      onToggleMute: () => onToggleMuteRef.current(),
      onToggleGarage: () => onToggleGarageRef.current(),
      onToggleEnvironment: () => onToggleEnvironmentRef.current(),
      onCycleWipers: () => onCycleWipersRef.current(),
      onToggleHeadlights: () => onToggleHeadlightsRef.current(),
      onToggleAbs: () => onToggleAbsRef.current(),
      onToggleTcs: () => onToggleTcsRef.current(),
      onToggleEsp: () => onToggleEspRef.current(),
      onTogglePause: () => onTogglePauseRef.current?.(),
      onCycleShiftMode: (dir) => onCycleShiftModeRef.current?.(dir),
      onRequestManualShift: () => onRequestManualShiftRef.current?.(),
      onGamepadStatusChange: (status) => onGamepadStatusChangeRef.current?.(status),
      onWheelStatusChange: (status) => onWheelStatusChangeRef.current?.(status),
      onFirstInteraction: () => audioEngine.unlock(),
    });
    inputManager.setWheelConfig(wheelConfigRef.current);
    inputManagerRef.current = inputManager;
    inputManager.attach();

    // Acquire WebGL2 safely with multi-attempt fallback before ever dropping to 2D
    const probe = acquireWebGLContextSafe();
    let renderer: THREE.WebGLRenderer | null = null;
    let initErrorReason: string | null = probe.errorReason;
    if (probe.supported && probe.context) {
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: probe.canvas,
          context: probe.context,
          antialias: !probe.isSoftwareGl && !probe.isXboxBrowser,
          powerPreference: 'default',
        });
      } catch (err) {
        initErrorReason = err instanceof Error ? err.message : 'Errore WebGLRenderer';
        renderer = null;
      }
    }

    // Last-resort retry letting Three.js create its own WebGL2 context directly
    if (!renderer) {
      const freshCanvas = document.createElement('canvas');
      let lastResortMsg = '';
      const onLastResortErr = (ev: Event) => {
        const msg = (ev as WebGLContextEvent).statusMessage;
        if (msg) lastResortMsg = msg;
      };
      freshCanvas.addEventListener('webglcontextcreationerror', onLastResortErr);
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: freshCanvas,
          antialias: !probe.isXboxBrowser,
          powerPreference: 'default',
        });
      } catch (err) {
        // Preserve the most specific diagnostic message (probe statusMessage or Three.js error)
        initErrorReason =
          lastResortMsg ||
          probe.errorReason ||
          (err instanceof Error ? err.message : 'Errore WebGL2');
        renderer = null;
      } finally {
        freshCanvas.removeEventListener('webglcontextcreationerror', onLastResortErr);
      }
    }

    let disposed = false;
    let frameId = 0;

    // Fallback 2D Physics Lab Canvas if WebGL2 truly cannot be created
    if (!renderer) {
      setWebglFallbackActive(true);
      setWebglContextLost(false);
      setWebglErrorReason(initErrorReason ?? 'WebGL2 non disponibile');
      const canvas2d = document.createElement('canvas');
      canvas2d.width = width;
      canvas2d.height = height;
      canvas2d.style.width = '100%';
      canvas2d.style.height = '100%';
      canvas2d.style.display = 'block';
      container.appendChild(canvas2d);
      const ctx2d = canvas2d.getContext('2d');

      const ro2d = new ResizeObserver((entries) => {
        for (const entry of entries) {
          canvas2d.width = Math.max(1, Math.floor(entry.contentRect.width));
          canvas2d.height = Math.max(1, Math.floor(entry.contentRect.height));
        }
      });
      ro2d.observe(container);

      let lastTimeMs = performance.now();
      let telemetryTimer = 0;

      const tick2d = () => {
        if (disposed) return;
        const nowMs = performance.now();
        const rawDt = (nowMs - lastTimeMs) / 1000;
        lastTimeMs = nowMs;
        const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

        const vRef = virtualInputHolderRef.current?.current;
        if (vRef && vRef.mobileActive) {
          vRef.throttleValue = stepPedalRamp(vRef.throttleValue, vRef.gasPressed, dt);
          vRef.brakeValue = stepPedalRamp(vRef.brakeValue, vRef.brakePressed, dt);
          const arrowSteer = (vRef.rightPressed ? 1 : 0) - (vRef.leftPressed ? 1 : 0);
          inputManager.setVirtualAxes({
            throttle: vRef.throttleValue,
            brake: vRef.brakeValue,
            handbrake: vRef.handbrakePressed,
            steer: arrowSteer !== 0 ? arrowSteer : vRef.useArrows ? 0 : undefined,
          });
          inputManager.setGyroSteer(vRef.useArrows ? null : vRef.gyroSteer);
        } else {
          inputManager.setVirtualAxes({});
          inputManager.setGyroSteer(null);
        }

        const controlInput2d = inputManager.readControlInput(dt);
        if (simActiveRef.current && !pausedRef.current) {
          physics.step(dt, controlInput2d);
        }
        const telemetry = physics.getTelemetrySnapshot();
        audioEngine.update(telemetry, simActiveRef.current && !pausedRef.current, {
          dt,
          dragAreaCdA: dragAreaCdARef.current,
          isCockpit: cameraModeRef.current === 'cockpit',
          wiperMode: wiperModeRef.current,
          roadRoughnessPct: roadImperfectionsRef.current.enabled
            ? roadImperfectionsRef.current.roughnessPct
            : 0,
          curbIntensity: 0,
          roadDefectEvents: physics.consumeRoadDefectEvents(),
        });

        telemetryTimer += dt;
        if (telemetryTimer >= 0.10) {
          telemetryTimer = 0;
          onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());
        }

        if (ctx2d) {
          renderFallback2DFrame(
            ctx2d,
            canvas2d.width,
            canvas2d.height,
            telemetry,
            surfaceConfigRef.current
          );
        }
        frameId = requestAnimationFrame(tick2d);
      };
      frameId = requestAnimationFrame(tick2d);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        ro2d.disconnect();
        inputManager.detach();
        audioEngine.dispose();
        if (canvas2d.parentNode === container) {
          container.removeChild(canvas2d);
        }
      };
    }

    // Standard Three.js WebGL2 3D Pipeline
    setWebglFallbackActive(false);
    setWebglErrorReason(null);
    setWebglContextLost(false);
    const activeRenderer = renderer;
    rendererRef.current = activeRenderer;
    const isSoftwareGl = probe.isSoftwareGl;
    const isXboxBrowser = probe.isXboxBrowser;
    const isLowSpec = isSoftwareGl || isXboxBrowser;
    let isContextLost = false;
    let framesRendered = 0;
    let lastXboxRenderMs = 0;
    let activeRenderSize = computeCanvasRenderSize(width, height, isXboxBrowser);

    const captureDiagTag = (cause: string, err?: unknown) => {
      let glError = 0;
      try {
        glError = activeRenderer.getContext().getError();
      } catch {
        glError = 0;
      }
      const errMsg = err instanceof Error && err.message ? `:${err.message.slice(0, 60)}` : '';
      return formatWebGLDiagTag({
        cause: `${cause}${errMsg}`,
        frames: framesRendered,
        mode: appModeRef.current,
        camera: cameraModeRef.current,
        renderW: activeRenderSize.width,
        renderH: activeRenderSize.height,
        glError,
      });
    };

    activeRenderer.outputColorSpace = THREE.SRGBColorSpace;
    // Keep ACESFilmicToneMapping on Xbox too (pure arithmetic, prevents HDR white blowout from raw light values)
    activeRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    activeRenderer.toneMappingExposure = isXboxBrowser
      ? 1.0
      : graphicStyleRef.current === 'motorsport_pro'
        ? 1.20
        : graphicStyleRef.current === 'hot_wheels'
        ? 1.18
        : 1.04;
    activeRenderer.setClearColor(0xcbd9e8, 1);
    activeRenderer.setPixelRatio(
      isSoftwareGl || isXboxBrowser ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    activeRenderer.setSize(activeRenderSize.width, activeRenderSize.height, false);
    activeRenderer.shadowMap.enabled = !isXboxBrowser;
    activeRenderer.shadowMap.type = THREE.PCFShadowMap;
    activeRenderer.domElement.tabIndex = -1;
    activeRenderer.domElement.style.userSelect = 'none';
    activeRenderer.domElement.style.touchAction = 'none';
    activeRenderer.domElement.style.display = 'block';
    activeRenderer.domElement.style.width = '100%';
    activeRenderer.domElement.style.height = '100%';
    container.appendChild(activeRenderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      setWebglErrorReason(captureDiagTag('contextlost'));
      setWebglContextLost(true);
    };
    const handleContextRestored = () => {
      isContextLost = false;
      setWebglErrorReason(null);
      setWebglContextLost(false);
      activeRenderer.setClearColor(0xcbd9e8, 1);
      activeRenderSize = computeCanvasRenderSize(
        container.clientWidth || width,
        container.clientHeight || height,
        isXboxBrowser
      );
      activeRenderer.setSize(activeRenderSize.width, activeRenderSize.height, false);
      activeRenderer.toneMappingExposure = isXboxBrowser
        ? 1.0
        : graphicStyleRef.current === 'motorsport_pro'
          ? 1.20
          : graphicStyleRef.current === 'hot_wheels'
          ? 1.18
          : 1.04;
    };
    activeRenderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    activeRenderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xcbd9e8);
    scene.background = skyColor;
    scene.fog = new THREE.Fog(skyColor, 95, 380);

    // Keep PMREMGenerator alive so Hot Wheels can dynamically bake 24h sky reflections
    let pmremGenerator: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!isXboxBrowser) {
      pmremGenerator = new THREE.PMREMGenerator(activeRenderer);
      envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
    } else {
      scene.environment = null;
    }

    const hemiLight = new THREE.HemisphereLight(
      0xc2dbf0,
      0x636c68,
      isXboxBrowser
        ? 0.92
        : graphicStyleRef.current === 'hot_wheels'
        ? 0.72
        : graphicStyleRef.current === 'motorsport_pro'
        ? 0.94
        : 0.85
    );
    scene.add(hemiLight);

    const xboxFillLight = isXboxBrowser
      ? new THREE.DirectionalLight(0xdbeafe, 0.38)
      : null;
    if (xboxFillLight) {
      xboxFillLight.position.set(-45, 38, -36);
      xboxFillLight.castShadow = false;
      scene.add(xboxFillLight);
    }

    const sunLight = new THREE.DirectionalLight(0xfff6e5, 2.65);
    sunLight.position.set(48, 76, 42);
    sunLight.castShadow = !isXboxBrowser;
    sunLight.shadow.mapSize.set(isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048);
    sunLight.shadow.camera.near = 8;
    sunLight.shadow.camera.far = 220;
    const d = 46;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.00032;
    sunLight.shadow.normalBias = 0.036;
    sunLight.shadow.radius = graphicStyleRef.current === 'hot_wheels' ? 3.4 : 4.2;
    sunLightRef.current = sunLight;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const camera = new THREE.PerspectiveCamera(
      62,
      width / height,
      isXboxBrowser ? 0.14 : 0.08,
      isXboxBrowser ? 1850 : 2600
    );
    cameraObjRef.current = camera;

    const maxAnisotropy =
      isSoftwareGl || isXboxBrowser
        ? 1
        : Math.min(8, activeRenderer.capabilities.getMaxAnisotropy());
    const provingGround = buildProvingGround(maxAnisotropy, isLowSpec);
    provingGround.setGraphicStyle(graphicStyleRef.current);
    provingGround.updateConfig(surfaceConfigRef.current);
    provingGround.updateEnvironmentVisuals(
      surfaceConfigRef.current,
      environmentConfigRef.current,
      initialTelemetry.surfaceWetness
    );
    provingGround.group.visible = appModeRef.current === 'proving_ground';
    provingGroundRef.current = provingGround;
    scene.add(provingGround.group);

    const academyRig = buildAcademySceneRig(maxAnisotropy, isLowSpec);
    academyRig.group.visible = appModeRef.current === 'academy';
    if (academyConfigRef.current) {
      academyRig.setLesson(academyConfigRef.current.lessonId, academyConfigRef.current.variant);
      const initArt = createAcademySessionRuntime(
        academyConfigRef.current.lessonId,
        academyConfigRef.current.variant,
        academyConfigRef.current.phase
      );
      academyRuntimeRef.current = initArt;
      academyRig.updateCones(initArt.cones);
    }
    academyRigRef.current = academyRig;
    scene.add(academyRig.group);

    const trackRenderer = buildTrackRenderer(maxAnisotropy, isLowSpec);
    trackRenderer.setGraphicStyle(graphicStyleRef.current);
    trackRenderer.setTrack(customTrackRef.current);
    trackRenderer.updateEnvironmentVisuals(
      environmentConfigRef.current,
      initialTelemetry.surfaceWetness
    );
    trackRenderer.group.visible =
      appModeRef.current === 'track_editor' ||
      appModeRef.current === 'track_drive' ||
      appModeRef.current === 'time_attack';
    trackRendererRef.current = trackRenderer;
    scene.add(trackRenderer.group);

    // Connected Pista Test Completa rendered beside the Proving Ground (without altering user customTrack)
    const connectedTrackRenderer = buildTrackRenderer(maxAnisotropy, isLowSpec);
    connectedTrackRenderer.setGraphicStyle(graphicStyleRef.current);
    connectedTrackRenderer.setTrack(PRESET_CONNECTED_TEST_TRACK);
    connectedTrackRenderer.updateEnvironmentVisuals(
      environmentConfigRef.current,
      initialTelemetry.surfaceWetness
    );
    connectedTrackRenderer.group.visible = appModeRef.current === 'proving_ground';
    connectedTrackRendererRef.current = connectedTrackRenderer;
    scene.add(connectedTrackRenderer.group);

    const realTrackRig = buildRealTrackSceneRig(maxAnisotropy, isLowSpec);
    realTrackRig.setGraphicStyle(graphicStyleRef.current);
    realTrackRig.setRoadImperfectionSettings(roadImperfectionsRef.current);
    realTrackRig.setShowPoiSigns(showPoiSignsRef.current);
    const initUseReal = isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current);
    realTrackRig.group.visible = initUseReal;
    if (initUseReal && realWorldTrackRef.current) {
      const compiled = realTrackRig.setRealWorldTrack(realWorldTrackRef.current);
      realTrackCompiledRef.current = compiled;
      if (compiled) {
        racePlanRef.current = buildRealTrackCheckpoints(compiled);
        camera.far = isXboxBrowser
          ? Math.min(1850, Math.max(1200, compiled.boundM * 1.9))
          : Math.max(2600, compiled.boundM * 2.1);
        camera.updateProjectionMatrix();
      }
      realTrackRig.updateEnvironmentVisuals(
        environmentConfigRef.current,
        initialTelemetry.surfaceWetness,
        latestLampsOnFactorRef.current
      );
    }
    realTrackRigRef.current = realTrackRig;
    scene.add(realTrackRig.group);

    const freeRoamEngine = new FreeRoamWorldEngine({
      maxAnisotropy,
      isSoftwareGl: isLowSpec,
      showPoiSigns: showPoiSignsRef.current,
    });
    freeRoamEngine.setGraphicStyle(graphicStyleRef.current);
    freeRoamEngine.group.visible = appModeRef.current === 'free_roam';
    freeRoamEngineRef.current = freeRoamEngine;
    sceneObjRef.current = scene;
    scene.add(freeRoamEngine.group);

    const trackEditorOverlay = buildTrackEditorOverlayRig();
    trackEditorOverlay.group.visible = appModeRef.current === 'track_editor';
    trackEditorOverlayRef.current = trackEditorOverlay;
    scene.add(trackEditorOverlay.group);

    const checkpointGatesRig = buildCheckpointGatesRig();
    checkpointGatesRig.setPlan(racePlanRef.current);
    checkpointGatesRig.group.visible = appModeRef.current === 'time_attack';
    checkpointGatesRigRef.current = checkpointGatesRig;
    scene.add(checkpointGatesRig.group);

    const ghostVehicleRig = buildGhostVehicleRig();
    if (activeGhostRef.current) {
      ghostVehicleRig.applyDimensions(activeGhostRef.current.vehicleDims);
    }
    ghostVehicleRigRef.current = ghostVehicleRig;
    scene.add(ghostVehicleRig.root);

    const weatherRig = buildWeatherEffectsRig(isLowSpec);
    weatherRig.attachEnvMapSupport(pmremGenerator, envTarget?.texture ?? null);
    weatherRig.setGraphicStyle(graphicStyleRef.current);
    weatherRigRef.current = weatherRig;
    scene.add(weatherRig.group);

    const tireEffectsRig = buildTireEffectsRig(isLowSpec, isXboxBrowser);
    tireEffectsRigRef.current = tireEffectsRig;
    scene.add(tireEffectsRig.group);

    const vehicleRig: VehicleVisualRig = buildVehicleVisualRig(isLowSpec, isXboxBrowser);
    vehicleRig.setGraphicStyle(graphicStyleRef.current);
    vehicleRig.applySetup(vehicleSetupRef.current);
    vehicleRigRef.current = vehicleRig;
    scene.add(vehicleRig.root);

    vehicleRig.updateFromTelemetry(initialTelemetry, false);

    camera.position.set(
      initialTelemetry.posX + Math.sin(0.45) * 8.2,
      initialTelemetry.posY + 2.7,
      initialTelemetry.posZ + Math.cos(0.45) * 8.2
    );
    camera.lookAt(initialTelemetry.posX, initialTelemetry.posY + 0.5, initialTelemetry.posZ - 1.5);

    // Skip synchronous all-scenes compile on Xbox Edge to avoid UWP GPU shader watchdog / context loss at startup
    if (!isSoftwareGl && !isXboxBrowser) {
      activeRenderer.compile(scene, camera);
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        activeRenderSize = computeCanvasRenderSize(w, h, isXboxBrowser);
        activeRenderer.setSize(activeRenderSize.width, activeRenderSize.height, false);
      }
    });
    resizeObserver.observe(container);

    // Track Editor & Vehicle Studio orbital camera state
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(0, 0);
    let pointerInside = false;
    let orbitYaw = 0.55;
    let orbitPitch = 0.88;
    let orbitDist = 115;
    const orbitTarget = new THREE.Vector3(10, 0, -10);
    const orbitTargetDesired = new THREE.Vector3(10, 0, -10);

    let studioYaw = 2.48;
    let studioPitch = 0.22;
    let studioDist = 6.2;
    let studioDistTarget = 6.2;

    let dragActive = false;
    let dragMode: 'orbit' | 'pan' = 'orbit';
    let dragStartX = 0;
    let dragStartY = 0;
    let dragMoved = false;
    let dragButton = 0;
    const editorKeysDown = new Set<string>();
    let lastHoverSig = '';

    // Free Draw interactive pointer state
    let fdDragAction: 'none' | 'move_node' | 'freehand_stroke' = 'none';
    let fdDragNodeId: string | null = null;
    let fdDragNodeY = 0;
    let fdDragNodeFollowsTerrain = false;
    let fdDragNodeDirty = false;
    let fdStrokePoints: Array<{ x: number; y: number; z: number }> = [];
    const _fdPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const _fdHit = new THREE.Vector3();

    const intersectFreeDrawPlane = (y: number): { x: number; z: number } | null => {
      raycaster.setFromCamera(pointerNdc, camera);
      _fdPlane.constant = -y;
      if (!raycaster.ray.intersectPlane(_fdPlane, _fdHit)) return null;
      const limit = getTrackExtentM(customTrackRef.current) - 6;
      return {
        x: THREE.MathUtils.clamp(_fdHit.x, -limit, limit),
        z: THREE.MathUtils.clamp(_fdHit.z, -limit, limit),
      };
    };

    const buildOverlayInputState = () => {
      const es = editorStateRef.current;
      const fd = freeDrawStateRef.current;
      return {
        track: customTrackRef.current,
        editorTab: es.editorTab,
        tool: es.tool,
        blockType: es.blockType,
        sceneryType: es.sceneryType,
        sceneryScale: es.sceneryScale,
        mirror: es.mirror,
        freeYawRad: es.freeYawRad,
        freeElevationM: es.freeElevationM,
        followTerrain: es.followTerrain,
        blockWidthM: es.blockWidthM,
        hasCurbs: es.hasCurbs,
        barrierOverride: es.barrierOverride,
        continueFromLast: es.continueFromLast,
        freeDraw: {
          subTool: fd.subTool,
          nodes: fd.nodes,
          closed: fd.closed,
          selectedNodeId: fd.selectedNodeId,
          hoveredNodeId: fdDragAction === 'move_node' ? fdDragNodeId : null,
          rawStroke: fdStrokePoints,
          previewWidthM: fd.previewWidthM,
          defaultNodeY: fd.defaultNodeY,
        },
      };
    };

    const domEl = activeRenderer.domElement;

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = domEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerInside = true;
    };

    const handleCanvasPointerDown = (e: PointerEvent) => {
      if (appModeRef.current !== 'track_editor' && !showroomOrbitRef.current) {
        return;
      }
      updatePointerNdc(e.clientX, e.clientY);

      if (
        appModeRef.current === 'track_editor' &&
        editorStateRef.current.editorTab === 'freedraw'
      ) {
        if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
          dragActive = true;
          dragButton = e.button;
          dragMode = 'pan';
          dragStartX = e.clientX;
          dragStartY = e.clientY;
          dragMoved = false;
          return;
        }
        if (e.button === 2) {
          dragActive = true;
          dragButton = 2;
          dragMode = 'orbit';
          dragStartX = e.clientX;
          dragStartY = e.clientY;
          dragMoved = false;
          return;
        }
        if (e.button === 0) {
          raycaster.setFromCamera(pointerNdc, camera);
          const res = trackEditorOverlay.resolvePointer(
            raycaster,
            [],
            buildOverlayInputState()
          );
          const es = editorStateRef.current;
          const fd = freeDrawStateRef.current;
          if (res.hoveredFreeDrawNodeId) {
            const node = fd.nodes.find((n) => n.id === res.hoveredFreeDrawNodeId) ?? null;
            onFreeDrawSelectNodeRef.current(res.hoveredFreeDrawNodeId);
            fdDragAction = 'move_node';
            fdDragNodeId = res.hoveredFreeDrawNodeId;
            fdDragNodeFollowsTerrain = Boolean(es.followTerrain && (!node || !node.manualY));
            fdDragNodeY = node ? node.y : fd.defaultNodeY;
            fdDragNodeDirty = false;
            return;
          }
          const resolvedFreeDrawY = es.followTerrain
            ? clampTrackElevationM(Math.round((res.worldGroundY + fd.defaultNodeY) * 10) / 10)
            : clampTrackElevationM(fd.defaultNodeY);
          if (fd.subTool === 'freehand') {
            if (res.worldXZ) {
              fdDragAction = 'freehand_stroke';
              fdStrokePoints = [
                {
                  x: res.worldXZ.x,
                  y: resolvedFreeDrawY,
                  z: res.worldXZ.z,
                },
              ];
            }
            return;
          }
          // Vector Pen: place a new node immediately at worldXZ
          if (res.worldXZ) {
            onFreeDrawAddNodeRef.current(
              Math.round(res.worldXZ.x * 10) / 10,
              resolvedFreeDrawY,
              Math.round(res.worldXZ.z * 10) / 10
            );
          }
          return;
        }
      }

      dragActive = true;
      dragButton = e.button;
      dragMode =
        appModeRef.current === 'track_editor' && (e.shiftKey || e.button === 1)
          ? 'pan'
          : 'orbit';
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragMoved = false;
    };

    const handleCanvasPointerMove = (e: PointerEvent) => {
      const mode = appModeRef.current;
      if (mode !== 'track_editor' && !showroomOrbitRef.current) return;
      if (!dragActive && fdDragAction === 'none' && e.target !== domEl) {
        pointerInside = false;
        return;
      }
      updatePointerNdc(e.clientX, e.clientY);

      if (mode === 'track_editor' && editorStateRef.current.editorTab === 'freedraw') {
        const es = editorStateRef.current;
        if (fdDragAction === 'move_node' && fdDragNodeId) {
          let hitPt: { x: number; z: number } | null = null;
          if (fdDragNodeFollowsTerrain) {
            raycaster.setFromCamera(pointerNdc, camera);
            const overlayState = buildOverlayInputState();
            const gRes = trackEditorOverlay.resolvePointer(raycaster, [], {
              ...overlayState,
              freeDraw: { ...overlayState.freeDraw, defaultNodeY: 0 },
            });
            if (gRes.worldXZ) {
              const limit = getTrackExtentM(customTrackRef.current) - 6;
              hitPt = {
                x: THREE.MathUtils.clamp(gRes.worldXZ.x, -limit, limit),
                z: THREE.MathUtils.clamp(gRes.worldXZ.z, -limit, limit),
              };
            }
          } else {
            hitPt = intersectFreeDrawPlane(fdDragNodeY);
          }
          if (hitPt) {
            onFreeDrawMoveNodeRef.current(
              fdDragNodeId,
              Math.round(hitPt.x * 10) / 10,
              Math.round(hitPt.z * 10) / 10,
              !fdDragNodeDirty
            );
            fdDragNodeDirty = true;
          }
          return;
        }
        if (fdDragAction === 'freehand_stroke') {
          const defaultY = freeDrawStateRef.current.defaultNodeY;
          let hitPt: { x: number; z: number } | null = null;
          let strokeY = clampTrackElevationM(defaultY);
          if (es.followTerrain) {
            raycaster.setFromCamera(pointerNdc, camera);
            const overlayState = buildOverlayInputState();
            const gRes = trackEditorOverlay.resolvePointer(raycaster, [], {
              ...overlayState,
              freeDraw: { ...overlayState.freeDraw, defaultNodeY: 0 },
            });
            if (gRes.worldXZ) {
              const limit = getTrackExtentM(customTrackRef.current) - 6;
              hitPt = {
                x: THREE.MathUtils.clamp(gRes.worldXZ.x, -limit, limit),
                z: THREE.MathUtils.clamp(gRes.worldXZ.z, -limit, limit),
              };
              strokeY = clampTrackElevationM(
                Math.round((gRes.worldGroundY + defaultY) * 10) / 10
              );
            }
          } else {
            hitPt = intersectFreeDrawPlane(defaultY);
          }
          if (hitPt) {
            const last = fdStrokePoints[fdStrokePoints.length - 1];
            if (!last || Math.hypot(hitPt.x - last.x, hitPt.z - last.z) >= 2.0) {
              fdStrokePoints.push({ x: hitPt.x, y: strokeY, z: hitPt.z });
            }
          }
          return;
        }
      }

      if (!dragActive) return;

      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.hypot(dx, dy) > 4) {
        dragMoved = true;
      }

      if (showroomOrbitRef.current && mode !== 'track_editor') {
        const moveX = e.movementX || 0;
        const moveY = e.movementY || 0;
        studioYaw -= moveX * 0.008;
        studioPitch = THREE.MathUtils.clamp(studioPitch + moveY * 0.006, 0.04, 1.24);
        return;
      }

      if (dragMoved && (dragButton === 0 || dragButton === 1 || dragButton === 2)) {
        const moveX = e.movementX || 0;
        const moveY = e.movementY || 0;
        if (dragMode === 'orbit') {
          orbitPitchTargetRef.current = null;
          orbitYaw -= moveX * 0.006;
          orbitPitch = THREE.MathUtils.clamp(orbitPitch + moveY * 0.0055, 0.28, 1.52);
        } else {
          const panScale = orbitDist * 0.0018;
          const forwardX = -Math.sin(orbitYaw);
          const forwardZ = -Math.cos(orbitYaw);
          const rightX = Math.cos(orbitYaw);
          const rightZ = -Math.sin(orbitYaw);
          orbitTargetDesired.x -= (rightX * moveX - forwardX * moveY) * panScale;
          orbitTargetDesired.z -= (rightZ * moveX - forwardZ * moveY) * panScale;
          const panLimit = getTrackExtentM(customTrackRef.current);
          orbitTargetDesired.x = THREE.MathUtils.clamp(
            orbitTargetDesired.x,
            -panLimit,
            panLimit
          );
          orbitTargetDesired.z = THREE.MathUtils.clamp(
            orbitTargetDesired.z,
            -panLimit,
            panLimit
          );
        }
      }
    };

    const handleCanvasPointerUp = (e: PointerEvent) => {
      if (appModeRef.current !== 'track_editor') {
        dragActive = false;
        fdDragAction = 'none';
        fdDragNodeId = null;
        fdStrokePoints = [];
        return;
      }
      updatePointerNdc(e.clientX, e.clientY);

      if (fdDragAction === 'move_node') {
        fdDragAction = 'none';
        fdDragNodeId = null;
        fdDragNodeDirty = false;
        if (e.target !== domEl) pointerInside = false;
        return;
      }

      if (fdDragAction === 'freehand_stroke') {
        const pts = fdStrokePoints;
        fdDragAction = 'none';
        fdStrokePoints = [];
        if (pts.length >= 2) {
          onFreeDrawCommitStrokeRef.current(pts);
        }
        if (e.target !== domEl) pointerInside = false;
        return;
      }

      const wasClick = dragActive && !dragMoved;
      dragActive = false;

      if (editorStateRef.current.editorTab === 'freedraw') {
        if (wasClick && e.button === 2) {
          raycaster.setFromCamera(pointerNdc, camera);
          const res = trackEditorOverlay.resolvePointer(
            raycaster,
            [],
            buildOverlayInputState()
          );
          if (res.hoveredFreeDrawNodeId) {
            onFreeDrawDeleteNodeRef.current(res.hoveredFreeDrawNodeId);
          }
        }
        if (e.target !== domEl) pointerInside = false;
        return;
      }

      if (wasClick) {
        raycaster.setFromCamera(pointerNdc, camera);
        const res = trackEditorOverlay.resolvePointer(
          raycaster,
          trackRenderer.getPickableMeshes(),
          buildOverlayInputState()
        );
        onEditorActionRef.current(res, e.button === 2);
      }
      if (e.target !== domEl) {
        pointerInside = false;
      }
    };

    const handleCanvasPointerLeave = () => {
      if (!dragActive && fdDragAction === 'none') {
        pointerInside = false;
      }
    };

    const handleCanvasContextMenu = (e: MouseEvent) => {
      if (appModeRef.current === 'track_editor' || showroomOrbitRef.current) {
        e.preventDefault();
      }
    };

    const handleCanvasWheel = (e: WheelEvent) => {
      if (appModeRef.current === 'track_editor') {
        e.preventDefault();
        const maxDist = Math.max(780, getTrackExtentM(customTrackRef.current) * 1.45);
        const zoomStep = e.deltaY * Math.max(0.08, orbitDistTargetRef.current * 0.0012);
        orbitDistTargetRef.current = THREE.MathUtils.clamp(
          orbitDistTargetRef.current + zoomStep,
          24,
          maxDist
        );
      } else if (showroomOrbitRef.current) {
        e.preventDefault();
        studioDistTarget = THREE.MathUtils.clamp(studioDistTarget + e.deltaY * 0.005, 3.2, 12.0);
      }
    };

    const handleEditorKeyDown = (e: KeyboardEvent) => {
      if (appModeRef.current !== 'track_editor' || suspendLoopRef.current) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      editorKeysDown.add(e.code);
      if (!e.repeat) {
        if (e.code === 'KeyR') {
          e.preventDefault();
          onEditorRotateRef.current();
        } else if (e.code === 'KeyF') {
          e.preventDefault();
          onEditorMirrorRef.current();
        } else if (e.code === 'KeyZ') {
          e.preventDefault();
          onEditorUndoRef.current();
        } else if (e.code === 'Enter') {
          e.preventDefault();
          onEditorQuickAttachRef.current();
        } else if (e.code === 'Backspace' || e.code === 'Delete') {
          e.preventDefault();
          onEditorDeleteLastRef.current();
        } else if (e.code === 'KeyE' || e.code === 'BracketRight') {
          e.preventDefault();
          onEditorElevationDeltaRef.current(1);
        } else if (e.code === 'KeyQ' || e.code === 'BracketLeft') {
          e.preventDefault();
          onEditorElevationDeltaRef.current(-1);
        }
      }
    };

    const handleEditorKeyUp = (e: KeyboardEvent) => {
      editorKeysDown.delete(e.code);
    };

    domEl.addEventListener('pointerdown', handleCanvasPointerDown);
    domEl.addEventListener('pointerleave', handleCanvasPointerLeave);
    window.addEventListener('pointermove', handleCanvasPointerMove);
    window.addEventListener('pointerup', handleCanvasPointerUp);
    domEl.addEventListener('contextmenu', handleCanvasContextMenu);
    domEl.addEventListener('wheel', handleCanvasWheel, { passive: false });
    window.addEventListener('keydown', handleEditorKeyDown);
    window.addEventListener('keyup', handleEditorKeyUp);

    let headPitch = 0;
    let headRoll = 0;
    let headSurge = 0;
    let headSway = 0;
    let extCamInit = false;
    const extCamPos = new THREE.Vector3(0, 3.2, 48);
    const extLookAt = new THREE.Vector3(0, 0.8, 42);

    let lastTimeMs = performance.now();
    let telemetryTimer = 0;
    let tourAngle = 0.45;

    function afterDraw(cb: () => void) {
      const gl = activeRenderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let tickScheduled = false;
    function scheduleNextTick() {
      if (disposed || tickScheduled || suspendLoopRef.current) return;
      tickScheduled = true;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }
    resumeTickRef.current = () => {
      lastTimeMs = performance.now();
      scheduleNextTick();
    };

    function tick() {
      tickScheduled = false;
      if (disposed || suspendLoopRef.current) return;

      const nowMs = performance.now();
      const rawDt = (nowMs - lastTimeMs) / 1000;
      lastTimeMs = nowMs;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const mode = appModeRef.current;
      const isTrackEditor = mode === 'track_editor';
      const isTimeAttack = mode === 'time_attack';
      const isTrackDrive = mode === 'track_drive' || mode === 'real_world_drive';
      const isShowroomOrbit = !isTrackEditor && showroomOrbitRef.current;
      const rt = raceRuntimeRef.current;

      // Advance Time Attack 3-2-1-VIA countdown on wall-clock time before releasing launch lock
      const isMenuPaused = pausedRef.current;
      const wallDt = Math.min(Math.max(rawDt, 0.001), 0.25);
      let prevCountdownDigit =
        rt.phase === 'countdown' ? Math.max(1, 3 - Math.floor(rt.countdownElapsedSec)) : 0;
      const prevGoActive = rt.goBannerRemainingSec > 0;
      if (
        simActiveRef.current &&
        !isMenuPaused &&
        !isShowroomOrbit &&
        isTimeAttack &&
        rt.phase === 'countdown'
      ) {
        rt.countdownElapsedSec += wallDt;
        if (rt.countdownElapsedSec >= 3.0) {
          rt.phase = 'running';
          rt.goBannerRemainingSec = 0.85;
          rt.lapElapsedSec = 0;
          rt.prevPos = null;
          rt.samples = [];
          rt.lastSampleTimeSec = -1;
        }
      } else if (!isMenuPaused && rt.goBannerRemainingSec > 0) {
        rt.goBannerRemainingSec = Math.max(0, rt.goBannerRemainingSec - wallDt);
      }

      // Note: 'finished' (on open point-to-point tracks) does NOT lock/freeze the vehicle so the driver can coast & brake naturally.
      const isLaunchLocked =
        isTimeAttack && (rt.phase === 'staging' || rt.phase === 'countdown');
      const isAcademy = mode === 'academy';
      const academyRt = academyRuntimeRef.current;
      const isAcademyLocked =
        isAcademy &&
        academyRt !== null &&
        (academyRt.phase === 'brief' || academyRt.phase === 'completed');
      const isPausedSim =
        isTrackEditor || isShowroomOrbit || isLaunchLocked || isAcademyLocked || isMenuPaused;
      const vRef = virtualInputHolderRef.current?.current;
      if (vRef && vRef.mobileActive) {
        vRef.throttleValue = stepPedalRamp(vRef.throttleValue, vRef.gasPressed, dt);
        vRef.brakeValue = stepPedalRamp(vRef.brakeValue, vRef.brakePressed, dt);
        const arrowSteer = (vRef.rightPressed ? 1 : 0) - (vRef.leftPressed ? 1 : 0);
        inputManager.setVirtualAxes({
          throttle: vRef.throttleValue,
          brake: vRef.brakeValue,
          handbrake: vRef.handbrakePressed,
          steer: arrowSteer !== 0 ? arrowSteer : vRef.useArrows ? 0 : undefined,
        });
        inputManager.setGyroSteer(vRef.useArrows ? null : vRef.gyroSteer);
      } else {
        inputManager.setVirtualAxes({});
        inputManager.setGyroSteer(null);
      }

      const input = inputManager.readControlInput(dt);
      if (simActiveRef.current && !isPausedSim) {
        physics.step(dt, input);
      }

      const telemetry = physics.getTelemetrySnapshot();

      if (simActiveRef.current && isAcademy && !isPausedSim && academyRt) {
        const stepRes = stepAcademyRuntime(academyRt, telemetry, input, dt);
        if (stepRes.triggerKickplate) {
          physics.triggerKickplateImpulse(-1.25, 0.5);
        }
        academyRig.updateCones(academyRt.cones);
        if (stepRes.justCompleted && academyRt.debrief) {
          onAcademyStateRef.current?.({ ...academyRt });
          onAcademyCompletedRef.current?.(academyRt.debrief);
        }
      }
      const consStep = stepConsumptionMeter(
        consumptionMeterRef.current,
        dt,
        telemetry,
        consumptionNonceRef.current,
        isPausedSim || !simActiveRef.current
      );
      consumptionMeterRef.current = consStep.state;
      lastAvgConsumptionRef.current = consStep.avgPer100Km;

      const usingRealInFrame = isUsingRealWorldMode(mode, realWorldTrackRef.current);
      const rwCompiled = usingRealInFrame ? realTrackCompiledRef.current : null;
      const customTrk =
        !usingRealInFrame && (mode === 'track_drive' || mode === 'time_attack')
          ? customTrackRef.current
          : null;

      // Lightweight zero-allocation curb/shoulder detection for rhythmic curb rumble audio
      let curbIntensity = 0;
      const asphaltWheels =
        (telemetry.wheels.FL.surfaceType === 'dry_asphalt' ? 1 : 0) +
        (telemetry.wheels.FR.surfaceType === 'dry_asphalt' ? 1 : 0) +
        (telemetry.wheels.RL.surfaceType === 'dry_asphalt' ? 1 : 0) +
        (telemetry.wheels.RR.surfaceType === 'dry_asphalt' ? 1 : 0);
      if (asphaltWheels > 0 && asphaltWheels < 4) {
        curbIntensity = 0.72;
      }
      if (rwCompiled && rwCompiled.stations.length > 1) {
        const navApprox = queryRealTrackNavigationAt(
          rwCompiled,
          telemetry.posX,
          telemetry.posZ,
          telemetry.yawRad
        );
        const st = navApprox ? rwCompiled.stations[navApprox.stationIndex] : null;
        if (st && st.hasCurbs) {
          const halfTrack = Math.max(0.65, telemetry.trackWidthM * 0.5);
          const latDist = Math.abs(
            (telemetry.posX - st.x) * st.rightX + (telemetry.posZ - st.z) * st.rightZ
          );
          if (latDist + halfTrack > st.halfW + 0.08 && latDist - halfTrack < st.halfW + 1.25) {
            curbIntensity = Math.max(curbIntensity, 0.92);
          }
        }
      }

      audioEngine.update(
        telemetry,
        simActiveRef.current && !isTrackEditor && !isShowroomOrbit && !isMenuPaused,
        {
          dt,
          dragAreaCdA: dragAreaCdARef.current,
          isCockpit: cameraModeRef.current === 'cockpit',
          wiperMode: isTrackEditor || isShowroomOrbit ? 'off' : wiperModeRef.current,
          roadRoughnessPct: roadImperfectionsRef.current.enabled
            ? roadImperfectionsRef.current.roughnessPct
            : 0,
          curbIntensity,
          roadDefectEvents: physics.consumeRoadDefectEvents(),
        }
      );

      const isBraking = !isPausedSim && input.brake > 0.05 && telemetry.gear !== -1;
      vehicleRig.updateFromTelemetry(telemetry, isBraking, consStep.avgPer100Km);
      vehicleRig.updateEnvironmentVisuals(
        dt,
        environmentConfigRef.current.weather,
        isTrackEditor || isShowroomOrbit ? 'off' : wiperModeRef.current,
        !isTrackEditor && (isShowroomOrbit || headlightsOnRef.current),
        isShowroomOrbit ? 0 : latestNightFactorRef.current
      );

      tireEffectsRig.update(
        dt,
        telemetry,
        environmentConfigRef.current,
        isPausedSim,
        rwCompiled
          ? (wx, wz, yHint) => sampleCompiledRoadLayerAt(rwCompiled, wx, wz, yHint).height
          : customTrk
            ? (wx, wz, yHint) => {
                const s = getTrackTerrainSampleAt(customTrk, wx, wz, yHint + 0.35, 0);
                // Match visual road deck height (+DECK_Y_OFFSET above physics) so skidmarks sit cleanly on asphalt/hills/bridges
                return s.height + DECK_Y_OFFSET;
              }
            : undefined
      );

      if (isTrackEditor || isTrackDrive || isTimeAttack) {
        trackRenderer.updateAnimation(
          dt,
          environmentConfigRef.current,
          telemetry.surfaceWetness
        );
      }

      // Race timing, sequential anti-cut checkpoints, 20 Hz Ghost recording & 60 Hz Ghost playback
      let forceEmitRaceState = false;
      const newCountdownDigit =
        rt.phase === 'countdown' ? Math.max(1, 3 - Math.floor(rt.countdownElapsedSec)) : 0;
      const newGoActive = rt.goBannerRemainingSec > 0;
      if (newCountdownDigit !== prevCountdownDigit || newGoActive !== prevGoActive) {
        forceEmitRaceState = true;
      }

      const plan = racePlanRef.current;
      const showGhostMesh =
        simActiveRef.current &&
        !isTrackEditor &&
        !isShowroomOrbit &&
        (isTimeAttack || isTrackDrive) &&
        ghostVisibleRef.current &&
        activeGhostRef.current !== null &&
        rt.phase !== 'finished' &&
        (isTimeAttack ? rt.phase === 'running' || rt.phase === 'countdown' : true);

      const isProvingGroundMode = appModeRef.current === 'proving_ground';
      if (isProvingGroundMode && simActiveRef.current && !isShowroomOrbit) {
        const wasInside = inConnectedTestTrackRef.current;
        if (!wasInside && telemetry.posX >= TEST_TRACK_FEEDER.enterLapTimerX) {
          inConnectedTestTrackRef.current = true;
          const connPlan =
            connectedTrackPlanRef.current ?? buildTrackCheckpoints(PRESET_CONNECTED_TEST_TRACK);
          connectedTrackPlanRef.current = connPlan;
          racePlanRef.current = connPlan;
          checkpointGatesRig.setPlan(connPlan);
          rt.phase = 'running';
          rt.freeDriveStarted = true;
          rt.lapNumber = 1;
          rt.lapElapsedSec = 0;
          rt.nextCheckpointIdx = 0;
          rt.trackProgressM = 0;
          rt.samples = [];
          rt.lastSampleTimeSec = -1;
          rt.prevPos = { x: telemetry.posX, y: telemetry.posY, z: telemetry.posZ };
          onConnectedTestTrackActiveChangeRef.current?.(true);
          forceEmitRaceState = true;
        } else if (wasInside && telemetry.posX <= TEST_TRACK_FEEDER.exitLapTimerX) {
          inConnectedTestTrackRef.current = false;
          rt.freeDriveStarted = false;
          rt.lapElapsedSec = 0;
          rt.nextCheckpointIdx = 0;
          rt.trackProgressM = 0;
          rt.samples = [];
          rt.prevPos = null;
          onConnectedTestTrackActiveChangeRef.current?.(false);
          forceEmitRaceState = true;
        }
      }
      const isConnectedTrackTiming =
        isProvingGroundMode && inConnectedTestTrackRef.current;

      if (
        simActiveRef.current &&
        !isMenuPaused &&
        !isTrackEditor &&
        !isShowroomOrbit &&
        (isTimeAttack || isTrackDrive || isConnectedTrackTiming)
      ) {
        // In Free Lab Track Drive, begin Ghost/Timer on first acceleration/movement
        if (
          isTrackDrive &&
          !isConnectedTrackTiming &&
          rt.phase === 'running' &&
          !rt.freeDriveStarted &&
          (input.throttle > 0.1 || telemetry.speedMs > 0.5)
        ) {
          rt.freeDriveStarted = true;
          rt.lapElapsedSec = 0;
          rt.lastSampleTimeSec = -1;
          rt.samples = [];
          rt.prevPos = { x: telemetry.posX, y: telemetry.posY, z: telemetry.posZ };
        }

        const isActivelyTiming =
          rt.phase === 'running' && (isTimeAttack || rt.freeDriveStarted || isConnectedTrackTiming);

        if (isActivelyTiming) {
          const currPos = { x: telemetry.posX, y: telemetry.posY, z: telemetry.posZ };

          // Flying-lap approach (car spawned ~105m behind Start/Finish line):
          // hold stopwatch at 00:00.00 until the car crosses the Start/Finish line at speed.
          if (rt.awaitingFlyingStart) {
            const finishGate = plan.gates[plan.gates.length - 1];
            if (rt.prevPos && finishGate && evaluateGateCrossing(rt.prevPos, currPos, finishGate)) {
              rt.awaitingFlyingStart = false;
              rt.lapElapsedSec = 0;
              rt.nextCheckpointIdx = 0;
              rt.lapInvalidated = false;
              rt.missedCheckpoints = 0;
              rt.trackProgressM = 0;
              rt.samples = [];
              rt.lastSampleTimeSec = -1;
              forceEmitRaceState = true;
            }
            rt.prevPos = currPos;
          } else {
            rt.lapElapsedSec += dt;

            // 1. Estimate smooth centerline track progress (m)
            rt.trackProgressM = estimateTrackProgressM(
              plan,
              rt.nextCheckpointIdx,
              currPos,
              rt.trackProgressM
            );

            // 2. Record 20 Hz Ghost Sample
            if (rt.lastSampleTimeSec < 0 || rt.lapElapsedSec - rt.lastSampleTimeSec >= GHOST_SAMPLE_INTERVAL_SEC) {
              rt.lastSampleTimeSec = rt.lapElapsedSec;
              rt.samples.push({
                t: rt.lapElapsedSec,
                d: rt.trackProgressM,
                x: vehicleRig.chassisGroup.position.x,
                y: vehicleRig.chassisGroup.position.y,
                z: vehicleRig.chassisGroup.position.z,
                qx: vehicleRig.chassisGroup.quaternion.x,
                qy: vehicleRig.chassisGroup.quaternion.y,
                qz: vehicleRig.chassisGroup.quaternion.z,
                qw: vehicleRig.chassisGroup.quaternion.w,
                steer: telemetry.frontSteerAngleRad,
              });
            }

            // 3. Evaluate sequential anti-cut Checkpoint Gate crossing (with inside-cut & safe skip detection)
            if (rt.prevPos && plan.gates.length > 0 && rt.nextCheckpointIdx < plan.gates.length) {
              const completeLapPass = (isInvalidLap: boolean) => {
                const finalTimeSec = rt.lapElapsedSec;
                const completedLapNum = rt.lapNumber;
                const finalDistM = plan.totalLengthM;
                const finalSamples = isInvalidLap
                  ? []
                  : [
                      ...rt.samples,
                      {
                        t: finalTimeSec,
                        d: finalDistM,
                        x: vehicleRig.chassisGroup.position.x,
                        y: vehicleRig.chassisGroup.position.y,
                        z: vehicleRig.chassisGroup.position.z,
                        qx: vehicleRig.chassisGroup.quaternion.x,
                        qy: vehicleRig.chassisGroup.quaternion.y,
                        qz: vehicleRig.chassisGroup.quaternion.z,
                        qw: vehicleRig.chassisGroup.quaternion.w,
                        steer: telemetry.frontSteerAngleRad,
                      },
                    ];
                const setupSig = computeSetupSignature(vehicleSetupRef.current);
                const activeRealId = rwCompiled
                  ? rwCompiled.source.id
                  : isConnectedTrackTiming
                    ? PRESET_CONNECTED_TEST_TRACK.id
                    : customTrackRef.current.id;
                const activeRealName = rwCompiled
                  ? rwCompiled.source.config.name
                  : isConnectedTrackTiming
                    ? PRESET_CONNECTED_TEST_TRACK.name
                    : customTrackRef.current.name;
                const completedGhost: GhostRecording = {
                  id: `ghost_lap::${activeRealId}::${plan.trackLayoutHash}::${setupSig}::${Date.now().toString(36)}`,
                  trackId: activeRealId,
                  trackName: activeRealName,
                  trackLayoutHash: plan.trackLayoutHash,
                  setupSignature: setupSig,
                  createdAt: Date.now(),
                  durationSec: finalTimeSec,
                  totalDistanceM: finalDistM,
                  setupLabel: formatSetupGhostLabel(vehicleSetupRef.current),
                  vehicleDims: extractGhostVehicleDims(vehicleSetupRef.current),
                  samples: finalSamples,
                };

                if (!isInvalidLap) {
                  rt.completedSamples = finalSamples;
                  rt.completedDurationSec = finalTimeSec;
                  rt.completedDistanceM = finalDistM;
                  rt.completedSetupLabel = completedGhost.setupLabel;
                  rt.completedDims = completedGhost.vehicleDims;

                  const prevBest = bestLapSecForTrackRef.current;
                  rt.lastLapSec = finalTimeSec;
                  rt.lastLapWasRecord = prevBest === null || finalTimeSec < prevBest;
                  if (rt.lastLapWasRecord) {
                    bestLapSecForTrackRef.current = finalTimeSec;
                  }
                } else {
                  rt.lastLapWasRecord = false;
                }

                onLapCompletedRef.current?.({
                  lapNumber: completedLapNum,
                  lapSec: finalTimeSec,
                  trackId: activeRealId,
                  trackName: activeRealName,
                  trackLayoutHash: plan.trackLayoutHash,
                  isClosedCircuit: plan.isClosedCircuit,
                  recordedGhost: completedGhost,
                  invalidated: isInvalidLap,
                  missedCheckpoints: isInvalidLap ? Math.max(1, rt.missedCheckpoints) : 0,
                });

                if (plan.isClosedCircuit) {
                  // Always restart stopwatch cleanly on closed circuits — even after an invalidated lap!
                  rt.lapNumber += 1;
                  rt.lapElapsedSec = 0;
                  rt.nextCheckpointIdx = 0;
                  rt.lapInvalidated = false;
                  rt.missedCheckpoints = 0;
                  rt.awaitingFlyingStart = false;
                  rt.trackProgressM = 0;
                  rt.samples = [];
                  rt.lastSampleTimeSec = -1;
                  rt.phase = 'running';
                } else {
                  // Open point-to-point track: stop stage clock cleanly while letting driver coast/brake freely past finish
                  rt.phase = 'finished';
                  rt.lapElapsedSec = finalTimeSec;
                  rt.nextCheckpointIdx = plan.gates.length;
                }
                forceEmitRaceState = true;
              };

              const targetGate = plan.gates[rt.nextCheckpointIdx];
              const intermediateCount = Math.max(0, plan.gates.length - 1);
              const canTriggerFinishSkip =
                rt.nextCheckpointIdx >= Math.max(1, Math.floor(intermediateCount * 0.5)) &&
                rt.trackProgressM >= plan.totalLengthM * 0.45 &&
                rt.lapElapsedSec >= 3.0;

              if (evaluateGateCrossing(rt.prevPos, currPos, targetGate)) {
                if (targetGate.isFinish) {
                  completeLapPass(rt.lapInvalidated);
                } else {
                  rt.nextCheckpointIdx += 1;
                  forceEmitRaceState = true;
                }
              } else if (
                !targetGate.isFinish &&
                rt.lapElapsedSec >= 1.0 &&
                (rt.nextCheckpointIdx > 0 || rt.trackProgressM > 10) &&
                evaluateGateInsideCut(rt.prevPos, currPos, targetGate)
              ) {
                // Car cut strictly past the inside apex of the current corner checkpoint:
                // invalidate lap & advance so the NEXT checkpoint turns translucent RED.
                rt.lapInvalidated = true;
                rt.missedCheckpoints += 1;
                rt.nextCheckpointIdx += 1;
                forceEmitRaceState = true;
              } else {
                // Bounded skip-ahead check: only look up to 2 intermediate gates ahead so crossing
                // the start/finish line at lap start (or overlapping legs on a figure-8) NEVER
                // falsely invalidates the lap.
                const maxIntermediateIdx = Math.min(plan.gates.length - 2, rt.nextCheckpointIdx + 2);
                let handledSkip = false;
                for (let j = rt.nextCheckpointIdx + 1; j <= maxIntermediateIdx; j++) {
                  const laterGate = plan.gates[j];
                  if (evaluateGateCrossing(rt.prevPos, currPos, laterGate)) {
                    rt.lapInvalidated = true;
                    rt.missedCheckpoints += j - rt.nextCheckpointIdx;
                    rt.nextCheckpointIdx = j + 1;
                    forceEmitRaceState = true;
                    handledSkip = true;
                    break;
                  }
                }
                if (!handledSkip && canTriggerFinishSkip) {
                  const finishGate = plan.gates[plan.gates.length - 1];
                  if (
                    finishGate &&
                    finishGate.isFinish &&
                    evaluateGateCrossing(rt.prevPos, currPos, finishGate)
                  ) {
                    rt.lapInvalidated = true;
                    rt.missedCheckpoints += Math.max(
                      1,
                      plan.gates.length - 1 - rt.nextCheckpointIdx
                    );
                    completeLapPass(true);
                  }
                }
              }
            }
            rt.prevPos = currPos;
          }
        }
      }

      // Update 3D Checkpoint Gates & 60 Hz Ghost playback
      // During the 105m flying-lap launch run, highlight the Start/Finish checkered arch ahead.
      const displayedGateIdx =
        rt.awaitingFlyingStart && plan.gates.length > 0
          ? plan.gates.length - 1
          : rt.nextCheckpointIdx;
      checkpointGatesRig.updateProgress(
        displayedGateIdx,
        simActiveRef.current && isTimeAttack && !isShowroomOrbit,
        rt.lapElapsedSec + rt.countdownElapsedSec,
        rt.awaitingFlyingStart ? false : rt.lapInvalidated
      );

      if (showGhostMesh && activeGhostRef.current) {
        const ghostElapsed =
          isTimeAttack && rt.phase === 'countdown'
            ? 0
            : isTrackDrive && !rt.freeDriveStarted
              ? 0
              : rt.lapElapsedSec;
        const pose = interpolateGhostPose(activeGhostRef.current, ghostElapsed);
        ghostVehicleRig.updatePose(pose, dt, true);
        latestGhostWorldPosRef.current = pose ? { x: pose.x, z: pose.z } : null;
      } else {
        ghostVehicleRig.updatePose(null, dt, false);
        latestGhostWorldPosRef.current = null;
      }

      const focusX = isTrackEditor ? orbitTarget.x : telemetry.posX;
      const focusY = isTrackEditor ? orbitTarget.y : telemetry.posY;
      const focusZ = isTrackEditor ? orbitTarget.z : telemetry.posZ;

      const activeSolarLat =
        usingRealInFrame && Number.isFinite(realWorldTrackRef.current?.originLat)
          ? realWorldTrackRef.current!.originLat
          : DEFAULT_SOLAR_LAT_DEG;
      const activeSolarLon =
        usingRealInFrame && Number.isFinite(realWorldTrackRef.current?.originLon)
          ? realWorldTrackRef.current!.originLon
          : DEFAULT_SOLAR_LON_DEG;

      const solarState = weatherRig.update(
        dt,
        focusX,
        focusY,
        focusZ,
        environmentConfigRef.current,
        scene,
        sunLight,
        hemiLight,
        activeSolarLat,
        activeSolarLon
      );
      if (xboxFillLight) {
        // Balance lighting cleanly without float16 PMREM reflections on Xbox Edge (avoid white blowout)
        const dayFactor = Math.max(0.18, 1 - solarState.nightFactor * 0.82);
        xboxFillLight.intensity = 0.38 * dayFactor;
        hemiLight.intensity = Math.max(hemiLight.intensity, 0.95 * dayFactor);
        sunLight.intensity = Math.min(sunLight.intensity, 1.95);
      }
      latestLampsOnFactorRef.current = solarState.lampsOnFactor;
      latestNightFactorRef.current = solarState.nightFactor;
      if (lastRecommendedHeadlightsRef.current !== solarState.recommendHeadlights) {
        lastRecommendedHeadlightsRef.current = solarState.recommendHeadlights;
        onNightRecommendChangeRef.current?.(solarState.recommendHeadlights);
      }

      if (scene.fog instanceof THREE.Fog) {
        if (isTrackEditor) {
          scene.fog.near = Math.max(scene.fog.near, Math.max(420, orbitDist * 1.45));
          scene.fog.far = Math.max(scene.fog.far, Math.max(1450, orbitDist * 3.4));
        } else if (
          usingRealInFrame &&
          environmentConfigRef.current.weather === 'sunny'
        ) {
          scene.fog.near = Math.max(scene.fog.near, 260);
          scene.fog.far = Math.max(scene.fog.far, 1900);
        } else if (
          appModeRef.current !== 'proving_ground' &&
          environmentConfigRef.current.weather === 'sunny'
        ) {
          scene.fog.near = Math.max(scene.fog.near, 180);
          scene.fog.far = Math.max(scene.fog.far, 860);
        }
      }

      vehicleRig.chassisGroup.updateMatrixWorld(true);
      vehicleRig.setCockpitView(
        !isShowroomOrbit &&
          !isTrackEditor &&
          simActiveRef.current &&
          cameraModeRef.current === 'cockpit'
      );

      if (isShowroomOrbit) {
        extCamInit = false;
        const camDamp = 1 - Math.exp(-12 * dt);
        const bodySpan = Math.max(
          4.0,
          telemetry.wheelbaseM +
            Math.max(0, vehicleSetupRef.current.bodyShape.hoodLengthM) +
            Math.max(0.2, vehicleSetupRef.current.bodyShape.rearLengthM)
        );
        const lengthBonus = Math.max(0, bodySpan - 4.4) * 0.72;
        const clampedTarget = THREE.MathUtils.clamp(studioDistTarget + lengthBonus, 3.6, 14.0);
        studioDist += (clampedTarget - studioDist) * camDamp;
        const horizD = Math.cos(studioPitch) * studioDist;
        const vertD = Math.sin(studioPitch) * studioDist;

        // Offset lookAt slightly left in camera-right space so vehicle sits cleanly to the right of the left Officina panel
        const effectiveYaw = telemetry.yawRad + studioYaw;
        const rightCamX = Math.cos(effectiveYaw);
        const rightCamZ = -Math.sin(effectiveYaw);
        const targetX = telemetry.posX - rightCamX * (0.95 + lengthBonus * 0.25);
        const targetY =
          telemetry.posY +
          0.35 +
          Math.max(0, vehicleSetupRef.current.dimensions.bodyHeightScale - 1.0) * 0.28;
        const targetZ = telemetry.posZ - rightCamZ * (0.95 + lengthBonus * 0.25);

        camera.position.set(
          targetX + Math.sin(effectiveYaw) * horizD,
          targetY + vertD,
          targetZ + Math.cos(effectiveYaw) * horizD
        );
        camera.lookAt(targetX, targetY, targetZ);
        if (Math.abs(camera.fov - 46) > 0.1) {
          camera.fov = THREE.MathUtils.damp(camera.fov, 46, 8, dt);
          camera.updateProjectionMatrix();
        }
      } else if (isTrackEditor) {
        extCamInit = false;
        if (orbitTargetResetRef.current) {
          orbitTargetDesired.set(
            orbitTargetResetRef.current.x,
            orbitTargetResetRef.current.y,
            orbitTargetResetRef.current.z
          );
          orbitTarget.copy(orbitTargetDesired);
          orbitTargetResetRef.current = null;
        }

        // WASD / Arrow camera pan in Track Editor
        const panRight =
          (editorKeysDown.has('KeyD') || editorKeysDown.has('ArrowRight') ? 1 : 0) -
          (editorKeysDown.has('KeyA') || editorKeysDown.has('ArrowLeft') ? 1 : 0);
        const panFwd =
          (editorKeysDown.has('KeyW') || editorKeysDown.has('ArrowUp') ? 1 : 0) -
          (editorKeysDown.has('KeyS') || editorKeysDown.has('ArrowDown') ? 1 : 0);
        if (panRight !== 0 || panFwd !== 0) {
          const panSpeed = Math.max(35, orbitDist * 0.72) * dt;
          const forwardX = -Math.sin(orbitYaw);
          const forwardZ = -Math.cos(orbitYaw);
          const rightX = Math.cos(orbitYaw);
          const rightZ = -Math.sin(orbitYaw);
          orbitTargetDesired.x += (rightX * panRight + forwardX * panFwd) * panSpeed;
          orbitTargetDesired.z += (rightZ * panRight + forwardZ * panFwd) * panSpeed;
          const panLimit = getTrackExtentM(customTrackRef.current);
          orbitTargetDesired.x = THREE.MathUtils.clamp(
            orbitTargetDesired.x,
            -panLimit,
            panLimit
          );
          orbitTargetDesired.z = THREE.MathUtils.clamp(
            orbitTargetDesired.z,
            -panLimit,
            panLimit
          );
        }

        const es = editorStateRef.current;
        const targetGroundY =
          es.followTerrain || es.editorTab === 'scenery'
            ? getNaturalTrackTerrainHeightAt(
                customTrackRef.current,
                orbitTargetDesired.x,
                orbitTargetDesired.z
              )
            : 0;
        orbitTargetDesired.y = clampTrackElevationM(
          targetGroundY + (es.editorTab === 'scenery' ? 0 : es.freeElevationM)
        );
        const camDamp = 1 - Math.exp(-12 * dt);
        orbitTarget.lerp(orbitTargetDesired, camDamp);
        orbitDist += (orbitDistTargetRef.current - orbitDist) * camDamp;
        if (orbitPitchTargetRef.current !== null) {
          const pitchDamp = 1 - Math.exp(-22 * dt);
          orbitPitch += (orbitPitchTargetRef.current - orbitPitch) * pitchDamp;
          if (Math.abs(orbitPitchTargetRef.current - orbitPitch) < 0.008) {
            orbitPitch = orbitPitchTargetRef.current;
            orbitPitchTargetRef.current = null;
          }
        }

        const horizDist = Math.cos(orbitPitch) * orbitDist;
        const vertDist = Math.sin(orbitPitch) * orbitDist;
        camera.position.set(
          orbitTarget.x + Math.sin(orbitYaw) * horizDist,
          orbitTarget.y + vertDist,
          orbitTarget.z + Math.cos(orbitYaw) * horizDist
        );
        camera.lookAt(orbitTarget);
        if (Math.abs(camera.fov - 52) > 0.1) {
          camera.fov = THREE.MathUtils.damp(camera.fov, 52, 8, dt);
          camera.updateProjectionMatrix();
        }

        // Resolve magnetic port snapping & block/node hover picking
        let res: EditorPointerResolution;
        const editorOverlayState = buildOverlayInputState();
        if (pointerInside) {
          raycaster.setFromCamera(pointerNdc, camera);
          res = trackEditorOverlay.resolvePointer(
            raycaster,
            es.editorTab === 'freedraw' ? [] : trackRenderer.getPickableMeshes(),
            editorOverlayState
          );
        } else {
          // Even before mouse enters canvas, keep snapped ghost visible if Continue mode is ON
          raycaster.ray.origin.set(0, 999, 0);
          raycaster.ray.direction.set(0, 1, 0);
          res = trackEditorOverlay.resolvePointer(raycaster, [], editorOverlayState);
        }

        const snappedY = res.placement?.snappedPort
          ? Math.round(res.placement.snappedPort.y * 10) / 10
          : null;
        const hSig = `${res.worldXZ ? `${Math.round(res.worldXZ.x)},${Math.round(res.worldXZ.z)}` : ''}|${snappedY ?? ''}|${res.hoveredBlockId ?? ''}|${res.hoveredSceneryId ?? ''}|${res.hoveredFreeDrawNodeId ?? ''}`;
        if (hSig !== lastHoverSig) {
          lastHoverSig = hSig;
          onEditorHoverChangeRef.current?.({
            worldXZ: res.worldXZ,
            snappedElevationM: snappedY,
            snappedFromBlockId: res.placement?.snappedPort?.blockId ?? null,
            hoveredBlockId: res.hoveredBlockId,
            hoveredSceneryId: res.hoveredSceneryId,
          });
        }

        trackEditorOverlay.updatePreview({
          ...editorOverlayState,
          resolution: res,
        });
      } else if (!simActiveRef.current) {
        tourAngle += dt * 0.18;
        camera.position.set(
          telemetry.posX + Math.sin(tourAngle) * 8.2,
          telemetry.posY + 2.7,
          telemetry.posZ + Math.cos(tourAngle) * 8.2
        );
        camera.lookAt(telemetry.posX, telemetry.posY + 0.5, telemetry.posZ - 1.5);
        extCamInit = false;
      } else if (cameraModeRef.current === 'cockpit') {
        extCamInit = false;
        vehicleRig.cockpitCameraAnchor.getWorldPosition(_camWorldPos);
        vehicleRig.cockpitCameraAnchor.getWorldQuaternion(_camWorldQuat);

        const targetPitch = THREE.MathUtils.clamp(-telemetry.gLongitudinal * 0.045, -0.06, 0.06);
        const targetRoll = THREE.MathUtils.clamp(-telemetry.gLateral * 0.045, -0.06, 0.06);
        const targetSurge = THREE.MathUtils.clamp(telemetry.gLongitudinal * 0.045, -0.055, 0.055);
        const targetSway = THREE.MathUtils.clamp(-telemetry.gLateral * 0.045, -0.055, 0.055);

        headPitch = THREE.MathUtils.damp(headPitch, targetPitch, 10, dt);
        headRoll = THREE.MathUtils.damp(headRoll, targetRoll, 10, dt);
        headSurge = THREE.MathUtils.damp(headSurge, targetSurge, 10, dt);
        headSway = THREE.MathUtils.damp(headSway, targetSway, 10, dt);

        _forwardDir.set(headSway, 0, headSurge).applyQuaternion(_camWorldQuat);
        camera.position.copy(_camWorldPos).add(_forwardDir);

        _eulerHead.set(headPitch - 0.085, 0, headRoll);
        _headQuat.setFromEuler(_eulerHead);
        camera.quaternion.copy(_camWorldQuat).multiply(_headQuat);

        const targetFov = 62 + Math.min(8, telemetry.speedKmh * 0.045);
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 6, dt);
          camera.updateProjectionMatrix();
        }
      } else {
        // Symmetric External View centered strictly on the longitudinal axis from above and behind
        const yaw = telemetry.yawRad;
        const backX = Math.sin(yaw);
        const backZ = Math.cos(yaw);
        const bodySpan = Math.max(
          4.0,
          telemetry.wheelbaseM +
            Math.max(0, vehicleSetupRef.current.bodyShape.hoodLengthM) +
            Math.max(0.2, vehicleSetupRef.current.bodyShape.rearLengthM)
        );
        const heightExtra = Math.max(0, vehicleSetupRef.current.dimensions.bodyHeightScale - 1.0);
        const camBackDist = 6.0 + Math.max(0, bodySpan - 4.3) * 0.92;
        const camHeight = 2.85 + heightExtra * 1.15;
        const lookAtY = telemetry.posY + 0.52 + heightExtra * 0.45;

        _targetCamPos.set(
          telemetry.posX + backX * camBackDist,
          telemetry.posY + camHeight,
          telemetry.posZ + backZ * camBackDist
        );
        _targetLookAt.set(
          telemetry.posX - backX * (1.4 + Math.max(0, bodySpan - 4.3) * 0.25),
          lookAtY,
          telemetry.posZ - backZ * (1.4 + Math.max(0, bodySpan - 4.3) * 0.25)
        );

        if (snapChaseCamRef.current) {
          extCamInit = false;
          snapChaseCamRef.current = false;
        }
        if (!extCamInit) {
          extCamPos.copy(_targetCamPos);
          extLookAt.copy(_targetLookAt);
          extCamInit = true;
        } else {
          const dampK = 1 - Math.exp(-9.0 * dt);
          extCamPos.lerp(_targetCamPos, dampK);
          extLookAt.lerp(_targetLookAt, dampK);
        }

        camera.position.copy(extCamPos);
        camera.lookAt(extLookAt);
        if (Math.abs(camera.fov - 56) > 0.1) {
          camera.fov = THREE.MathUtils.damp(camera.fov, 56, 8, dt);
          camera.updateProjectionMatrix();
        }
      }

      if (isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current)) {
        realTrackRig.updateAnimation(nowMs * 0.001);
      } else if (appModeRef.current === 'free_roam' && freeRoamReadyRef.current) {
        freeRoamEngine.update(telemetry.posX, telemetry.posZ, nowMs * 0.001);
      }

      // Throttle HUD numeric text updates & proving ground/track wetness visuals to 10 Hz
      telemetryTimer += dt;
      const shouldEmitTelemetry = telemetryTimer >= 0.10;
      if (shouldEmitTelemetry) {
        telemetryTimer = 0;
        if (appModeRef.current === 'proving_ground') {
          provingGround.updateEnvironmentVisuals(
            surfaceConfigRef.current,
            environmentConfigRef.current,
            telemetry.surfaceWetness
          );
          connectedTrackRenderer.updateEnvironmentVisuals(
            environmentConfigRef.current,
            telemetry.surfaceWetness,
            latestLampsOnFactorRef.current
          );
        } else if (appModeRef.current === 'academy') {
          academyRig.updateEnvironmentVisuals(
            environmentConfigRef.current,
            telemetry.surfaceWetness
          );
          if (academyRuntimeRef.current) {
            onAcademyStateRef.current?.({ ...academyRuntimeRef.current });
          }
        } else if (isUsingRealWorldMode(appModeRef.current, realWorldTrackRef.current)) {
          realTrackRig.updateEnvironmentVisuals(
            environmentConfigRef.current,
            telemetry.surfaceWetness,
            latestLampsOnFactorRef.current
          );
          if (realTrackCompiledRef.current) {
            onRealTrackNavUpdateRef.current?.(
              queryRealTrackNavigationAt(
                realTrackCompiledRef.current,
                telemetry.posX,
                telemetry.posZ,
                telemetry.yawRad
              )
            );
          }
        } else if (appModeRef.current === 'free_roam' && freeRoamReadyRef.current) {
          freeRoamEngine.updateEnvironmentVisuals(
            environmentConfigRef.current,
            telemetry.surfaceWetness,
            latestLampsOnFactorRef.current
          );
          gpsEmitTimerRef.current += 0.1;
          if (gpsEmitTimerRef.current >= 0.25) {
            gpsEmitTimerRef.current = 0;
            const stats = freeRoamEngine.getStats();
            onFreeRoamWorldUpdateRef.current?.(
              freeRoamEngine.getGpsSnapshot(telemetry.posX, telemetry.posZ, telemetry.yawRad, 980),
              {
                phase: 'ready',
                loadedChunks: stats.loadedChunks,
                loadingChunks: stats.loadingChunks,
              }
            );
          }
        } else if (
          appModeRef.current === 'track_editor' ||
          appModeRef.current === 'track_drive' ||
          appModeRef.current === 'time_attack'
        ) {
          trackRenderer.updateEnvironmentVisuals(
            environmentConfigRef.current,
            telemetry.surfaceWetness,
            latestLampsOnFactorRef.current
          );
        }
        onTelemetryRef.current(physics.getDisplayTelemetrySnapshot());
        onAvgConsumptionRef.current?.(lastAvgConsumptionRef.current);
      }

      if (shouldEmitTelemetry || forceEmitRaceState) {
        emitRaceLiveSnapshot();
      }

      if (!isContextLost && shouldSubmitXboxFrame(nowMs, lastXboxRenderMs, isXboxBrowser)) {
        lastXboxRenderMs = nowMs;
        let glLostNow = false;
        try {
          glLostNow = activeRenderer.getContext().isContextLost();
        } catch {
          glLostNow = true;
        }
        if (glLostNow) {
          isContextLost = true;
          setWebglErrorReason(captureDiagTag('gl_lost_poll'));
          setWebglContextLost(true);
        } else {
          try {
            activeRenderer.render(scene, camera);
            framesRendered += 1;
          } catch (err) {
            isContextLost = true;
            setWebglErrorReason(captureDiagTag('render_throw', err));
            setWebglContextLost(true);
          }
        }
      }

      scheduleNextTick();
    }

    renderEditorFrameNowRef.current = () => {
      if (disposed || suspendLoopRef.current || appModeRef.current !== 'track_editor') return;
      if (orbitTargetResetRef.current) {
        orbitTargetDesired.set(
          orbitTargetResetRef.current.x,
          orbitTargetResetRef.current.y,
          orbitTargetResetRef.current.z
        );
        orbitTarget.copy(orbitTargetDesired);
        orbitTargetResetRef.current = null;
      }
      if (orbitPitchTargetRef.current !== null) {
        orbitPitch = orbitPitchTargetRef.current;
      }
      const horizDist = Math.cos(orbitPitch) * orbitDist;
      const vertDist = Math.sin(orbitPitch) * orbitDist;
      camera.position.set(
        orbitTarget.x + Math.sin(orbitYaw) * horizDist,
        orbitTarget.y + vertDist,
        orbitTarget.z + Math.cos(orbitYaw) * horizDist
      );
      camera.lookAt(orbitTarget);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(scene.fog.near, Math.max(420, orbitDist * 1.45));
        scene.fog.far = Math.max(scene.fog.far, Math.max(1450, orbitDist * 3.4));
      }
      sunLight.position.set(orbitTarget.x + 48, 76, orbitTarget.z + 42);
      sunLight.target.position.set(orbitTarget.x, 0, orbitTarget.z);
      sunLight.target.updateMatrixWorld();

      const editorOverlayState = buildOverlayInputState();
      let res: EditorPointerResolution;
      if (pointerInside) {
        raycaster.setFromCamera(pointerNdc, camera);
        res = trackEditorOverlay.resolvePointer(
          raycaster,
          editorStateRef.current.editorTab === 'freedraw' ? [] : trackRenderer.getPickableMeshes(),
          editorOverlayState
        );
      } else {
        raycaster.ray.origin.set(0, 999, 0);
        raycaster.ray.direction.set(0, 1, 0);
        res = trackEditorOverlay.resolvePointer(raycaster, [], editorOverlayState);
      }
      trackEditorOverlay.updatePreview({
        ...editorOverlayState,
        resolution: res,
      });
      if (!isContextLost) {
        try {
          activeRenderer.render(scene, camera);
          framesRendered += 1;
        } catch (err) {
          isContextLost = true;
          setWebglErrorReason(captureDiagTag('editor_render_throw', err));
          setWebglContextLost(true);
        }
      }
    };

    if (isSoftwareGl) {
      activeRenderer.render(scene, camera);
    }
    scheduleNextTick();

    return () => {
      disposed = true;
      renderEditorFrameNowRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', handleCanvasPointerDown);
      domEl.removeEventListener('pointerleave', handleCanvasPointerLeave);
      window.removeEventListener('pointermove', handleCanvasPointerMove);
      window.removeEventListener('pointerup', handleCanvasPointerUp);
      domEl.removeEventListener('contextmenu', handleCanvasContextMenu);
      domEl.removeEventListener('wheel', handleCanvasWheel);
      window.removeEventListener('keydown', handleEditorKeyDown);
      window.removeEventListener('keyup', handleEditorKeyUp);
      inputManager.detach();
      inputManagerRef.current = null;
      audioEngine.dispose();
      activeRenderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      activeRenderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      vehicleRig.dispose();
      ghostVehicleRig.dispose();
      checkpointGatesRig.dispose();
      tireEffectsRig.dispose();
      weatherRig.dispose();
      trackEditorOverlay.dispose();
      trackRenderer.dispose();
      connectedTrackRenderer.dispose();
      connectedTrackRendererRef.current = null;
      realTrackRig.dispose();
      realTrackRigRef.current = null;
      freeRoamEngine.dispose();
      freeRoamEngineRef.current = null;
      sceneObjRef.current = null;
      cameraObjRef.current = null;
      academyRig.dispose();
      provingGround.dispose();
      envTarget?.dispose();
      pmremGenerator?.dispose();
      rendererRef.current = null;
      activeRenderer.dispose();
      // Never call WEBGL_lose_context.loseContext() intentionally: Chromium tracks context losses
      // and temporarily blocks WebGL2 creation ("Error creating WebGL context.") on Xbox Edge.
      if (activeRenderer.domElement.parentNode === container) {
        container.removeChild(activeRenderer.domElement);
      }
    };
  }, [rendererRetryNonce]);

  const isXbox = isXboxEdgeBrowser();

  return (
    <>
      <div
        ref={mountRef}
        data-testid="simulation-canvas-host"
        data-webgl-fallback={webglFallbackActive ? '2d' : '3d'}
        className="fixed inset-0 w-full h-full overflow-hidden"
      />
      {(webglFallbackActive || webglContextLost) && (
        <div
          data-testid="webgl-status-banner"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex flex-wrap items-center justify-center gap-2.5 rounded-xl bg-amber-950/95 border border-amber-400/70 px-3.5 py-2 text-[11px] font-semibold text-amber-100 shadow-2xl max-w-[92vw] text-center"
        >
          <span>
            {webglFallbackActive
              ? isXbox
                ? `Vista 2D di emergenza: ${webglErrorReason ?? 'WebGL2 bloccato'}. Chiudi e riapri Edge (o chiudi le altre schede) e riprova.`
                : `Vista 2D di emergenza (${webglErrorReason ?? 'WebGL2 non avviato'})`
              : webglErrorReason
                ? `Ripristino grafica 3D in corso... ${webglErrorReason}`
                : 'Ripristino grafica 3D in corso...'}
          </span>
          <button
            type="button"
            onClick={() => {
              setWebglContextLost(false);
              setWebglErrorReason(null);
              window.setTimeout(() => {
                setRendererRetryNonce((n) => n + 1);
              }, 220);
            }}
            className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-2.5 py-1 text-[10.5px] cursor-pointer shrink-0"
          >
            Riprova 3D
          </button>
        </div>
      )}
    </>
  );
}
