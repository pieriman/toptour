import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  CloudRain,
  CloudSun,
  Compass,
  Eraser,
  Eye,
  EyeOff,
  Flag,
  Gamepad2,
  GraduationCap,
  Hammer,
  Home,
  Keyboard,
  LayoutGrid,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Settings2,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_AUDIO_MIXER_SETTINGS,
  loadAudioMixerSettings,
  normalizeAudioMixerSettings,
  saveAudioMixerSettings,
  type AudioMixerSettings,
} from './audio/audioMixer';
import {
  DISCONNECTED_GAMEPAD_STATUS,
  isXboxEdgeBrowser,
  type GamepadStatus,
} from './input/gamepadAndInputModel';
import {
  DEFAULT_WHEEL_CONFIG,
  clearWheelConfigFromStorage,
  loadWheelConfigFromStorage,
  saveWheelConfigToStorage,
  type WheelCalibrationConfig,
} from './input/wheelCalibrationModel';
import { WheelCalibrationWizard } from './components/WheelCalibrationWizard';
import { AudioMixerSliders } from './components/AudioMixerPopover';
import { ControlsShortcutsModal } from './components/ControlsShortcutsModal';
import {
  shouldShowProvingGroundShortcut,
  type DriveDestinationId,
  type PendingDriveRequest,
  buildProgressiveVehicleName,
} from './navigation/appFlowModel';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  type EnvironmentConfig,
  type WiperMode,
} from './physics/environment';
import {
  DEFAULT_SURFACE_LEVELS,
  SURFACE_CATALOG,
  type ProvingGroundConfig,
  type SurfaceLevel,
  type SurfaceType,
} from './physics/surfaces';
import {
  deleteCustomVehicleFromStorage,
  loadSavedCustomVehicles,
  saveCustomVehicleToStorage,
  type SavedCustomVehicle,
} from './physics/customVehicleStorage';
import {
  CREATE_FROM_SCRATCH_BASE,
  DEFAULT_VEHICLE_SETUP,
  recalculateVehicleSetupMass,
  type DrivetrainType,
  type ShiftMode,
  type TireCompound,
  type VehicleSetup,
  cycleAidLevel,
} from './physics/vehicleConfig';
import { VehiclePhysicsEngine, type VehicleTelemetry } from './physics/vehiclePhysics';
import type { GraphicStyle } from './scene/graphicStyle';
import {
  SimulationCanvas,
  type AcademyCanvasConfig,
  type AppMode,
  type CameraViewMode,
  type LapCompletedPayload,
} from './scene/SimulationCanvas';
import { AcademyHUD } from './components/AcademyHUD';
import { EnvironmentPanel } from './components/EnvironmentPanel';
import {
  cycleHudMode,
  getHudButtonLabel,
  type HudLayoutMode,
} from './components/hudLayoutModel';
import { LeaderboardModal } from './components/LeaderboardModal';
import { MainMenuOverlay, type MenuInitialView } from './components/MainMenuOverlay';
import { MobileDrivingOverlay } from './components/MobileDrivingOverlay';
import { MobileTopBar } from './components/MobileTopBar';
import { PauseMenuModal } from './components/PauseMenuModal';
import { SurfaceControlDock } from './components/SurfaceControlDock';
import { TelemetryHUD } from './components/TelemetryHUD';
import { TimeAttackHUD, type LapBannerDisplay } from './components/TimeAttackHUD';
import { TrackMinimap } from './components/TrackMinimap';
import {
  createInitialSharedVirtualInputState,
  detectTouchCapableDevice,
  isPortraitViewport,
  loadMobileControlsSettings,
  resolveMobileControlsActive,
  saveMobileControlsSettings,
  shouldShowArrowFallback,
  type MobileControlsSettings,
  type SharedVirtualInputRefState,
} from './input/mobileControlsModel';
import { useGyroscopeSteering } from './input/useGyroscopeSteering';
import {
  TrackEditorPanel,
  type EditorHoverStatus,
} from './components/TrackEditorPanel';
import { FullScreenWorkshop } from './components/FullScreenWorkshop';
import { GarageShowroomView } from './components/GarageShowroomView';
import {
  getLessonById,
  type AcademyDebrief,
  type AcademyLessonId,
  type AcademySessionPhase,
  type AcademySessionRuntime,
} from './academy/academyModel';
import {
  loadAcademyProgress,
  saveAcademyLessonResult,
  type AcademyLessonProgressRecord,
} from './academy/academyStorage';
import type { EditorPointerResolution } from './scene/trackEditorScene';
import {
  conformBlockToTerrain,
  liftTrackAboveFlatGround,
} from './tracks/trackRoadFeatures';
import {
  migrateLegacyLocalStorageGhosts,
  putGhostInIndexedDb,
} from './race/ghostIndexedDb';
import {
  getLeaderboardEntryKey,
  getManualAbGhostId,
  getSetupGhostId,
  getTrackDualRecords,
  loadAbGhostPointers,
  loadAllLeaderboardEntries,
  loadDriverName,
  resolveTrackGhostsForMode,
  saveAbGhostPointer,
  saveDriverName,
  submitLocalLeaderboardLapSync,
  type LeaderboardEntry,
} from './race/leaderboardRepository';
import { cloneVehicleSetupSafely, computeSetupSignature } from './race/setupSignature';
import {
  computeLiveGhostDeltaSec,
  countArchivedRecordsForTrack,
  findRecordForTrackLayout,
  formatSetupGhostLabel,
  getTrackTimingKey,
  type GhostRecording,
  type GhostSelectionMode,
  type RaceLiveState,
  type TimeAttackRecord,
} from './race/timeAttackModel';
import {
  loadStoredGhosts,
  loadTimeAttackRecords,
} from './race/timeAttackStorage';
import {
  convertSplineToTrackBlocks,
  simplifyAndSmoothFreehandStroke,
  type FreeDrawNode,
  type FreeDrawSubTool,
} from './tracks/freeDrawSpline';
import {
  BARRIER_MODE_CATALOG,
  BIOME_CATALOG,
  ELEVATION_STEP_M,
  MAX_TRACK_ELEVATION_M,
  MIN_TRACK_ELEVATION_M,
  SCENERY_CATALOG,
  TRACK_TERRAIN_PROFILE_CATALOG,
  TRACK_WORLD_LIMIT_M,
  autoCloseTrackLoop,
  clampTrackElevationM,
  computeSnappedPlacement,
  computeTrackContentSignature,
  computeTrackLayoutHash,
  computeTrackStats,
  findTrackStreetNameAt,
  getNaturalTrackTerrainHeightAt,
  getOpenTrackPorts,
  reconcileTrackPortConnections,
  sanitizeTerrainSeed,
  type BlockBarrierOverride,
  type BlockType,
  type CustomTrack,
  type EditorTab,
  type EditorTool,
  type RealCircuitWeatherSuggestion,
  type RoadWidthOption,
  type SceneryItemType,
  type TrackBarrierMode,
  type TrackBiome,
  type TrackBlock,
  type TrackSceneryItem,
  type TrackTerrainProfile,
} from './tracks/trackModel';
import {
  PRESET_CONNECTED_TEST_TRACK,
  PRESET_MIXED_CIRCUIT,
  cloneTrack,
} from './tracks/trackPresets';
import {
  deleteTrackFromStorage,
  exportTrackToJson,
  generateCustomTrackId,
  loadSavedTracks,
  parseTrackFromJson,
  renameTrackInStorage,
  resolveTrackSaveTarget,
  saveTrackToStorage,
} from './tracks/trackStorage';
import { FreeRoamPicker, type FreeRoamLaunchRequest } from './components/FreeRoamPicker';
import { GpsNavigator2D } from './components/GpsNavigator2D';
import { RealMapPicker } from './realMaps/RealMapPicker';
import { fetchRealWorldWeather } from './realMaps/realMapExtractor';
import type {
  FreeRoamGpsSnapshot,
  FreeRoamStatus,
} from './realMaps/freeRoamEngine';
import {
  deleteSavedRealWorldTrack,
  hydrateRealWorldTracksFromIndexedDB,
  loadSavedRealWorldTracks,
  renameRealWorldTrackInStorage,
  saveRealWorldTrackAsync,
} from './realMaps/realMapStorage';
import {
  computeRealTrackLayoutHash,
  createRealTrackMetadataProxy,
  realWeatherToEnvironmentConfig,
  type RealTrackNavSnapshot,
} from './realMaps/realTrackNavModel';
import {
  DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  type RealMapScenario,
  type RealWorldTrackData,
  type RoadImperfectionSettings,
} from './realMaps/types';

const INITIAL_TELEMETRY: VehicleTelemetry = new VehiclePhysicsEngine().getDisplayTelemetrySnapshot();

const INITIAL_RACE_LIVE_STATE: RaceLiveState = {
  phase: 'idle',
  countdownNumber: 0,
  goBannerRemainingSec: 0,
  lapNumber: 1,
  currentLapSec: 0,
  lastLapSec: null,
  bestLapSec: null,
  lastLapWasRecord: false,
  nextCheckpointIdx: 0,
  totalCheckpoints: 0,
  trackProgressM: 0,
  totalTrackLengthM: 0,
  ghostDeltaSec: null,
  absoluteGhostDeltaSec: null,
  setupGhostDeltaSec: null,
  activeGhostLabel: null,
  canSaveGhost: false,
  ghostWorldPos: null,
};

export default function App() {
  const [simActive, setSimActive] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });
  const [appMode, setAppMode] = useState<AppMode>('proving_ground');
  const [graphicStyle, setGraphicStyle] = useState<GraphicStyle>('motorsport_pro');
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('cockpit');
  const [mobileSettings, setMobileSettings] = useState<MobileControlsSettings>(() =>
    loadMobileControlsSettings()
  );
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() =>
    detectTouchCapableDevice()
  );
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const mobileControlsActive = useMemo(
    () =>
      resolveMobileControlsActive(
        mobileSettings.controlMode,
        isTouchDevice,
        viewportSize.width
      ),
    [mobileSettings.controlMode, isTouchDevice, viewportSize.width]
  );
  const isPortrait = isPortraitViewport(viewportSize.width, viewportSize.height);
  const virtualInputRef = useRef<SharedVirtualInputRefState>(
    createInitialSharedVirtualInputState()
  );
  const [hudMode, setHudMode] = useState<HudLayoutMode>(() => {
    const settings = loadMobileControlsSettings();
    const touch = detectTouchCapableDevice();
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    return resolveMobileControlsActive(settings.controlMode, touch, w) ? 'essential' : 'slim';
  });
  const prevMobileActiveRef = useRef<boolean>(mobileControlsActive);
  const [activeStudioView, setActiveStudioView] = useState<'none' | 'garage' | 'workshop'>('none');
  const [studioReturnTarget, setStudioReturnTarget] = useState<'menu' | 'sim' | 'confirm_vehicle'>('menu');
  const [pendingDriveRequest, setPendingDriveRequest] = useState<PendingDriveRequest | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState<boolean>(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const [realMapOpen, setRealMapOpen] = useState<boolean>(false);
  const [savedRealWorldTracks, setSavedRealWorldTracks] = useState<RealWorldTrackData[]>(() =>
    loadSavedRealWorldTracks()
  );
  const realWorldDraftCount = savedRealWorldTracks.length;
  const [activeRealWorldTrack, setActiveRealWorldTrack] = useState<RealWorldTrackData | null>(null);
  const [realWeatherSyncEnabled, setRealWeatherSyncEnabled] = useState<boolean>(true);
  const [realTrackNav, setRealTrackNav] = useState<RealTrackNavSnapshot | null>(null);
  const [realTrackSaveFlash, setRealTrackSaveFlash] = useState<string | null>(null);
  const [freeRoamPickerOpen, setFreeRoamPickerOpen] = useState<boolean>(false);
  const [freeRoamTarget, setFreeRoamTarget] = useState<FreeRoamLaunchRequest | null>(null);
  const [freeRoamRepositionSignal, setFreeRoamRepositionSignal] = useState<number>(0);
  const [freeRoamTeleportTarget, setFreeRoamTeleportTarget] = useState<{
    x: number;
    z: number;
    nonce: number;
  } | null>(null);
  const [freeRoamGpsSnapshot, setFreeRoamGpsSnapshot] = useState<FreeRoamGpsSnapshot | null>(null);
  const [freeRoamStatus, setFreeRoamStatus] = useState<FreeRoamStatus>({
    phase: 'idle',
    loadedChunks: 0,
    loadingChunks: 0,
  });
  const [freeRoamOrigin, setFreeRoamOrigin] = useState<{
    lat: number;
    lon: number;
    baseElevationM: number;
  } | null>(null);
  const [gpsExpanded, setGpsExpanded] = useState<boolean>(false);
  const [roadImperfections, setRoadImperfections] = useState<RoadImperfectionSettings>(
    DEFAULT_ROAD_IMPERFECTION_SETTINGS
  );
  const [showPoiSigns, setShowPoiSigns] = useState<boolean>(true);
  const [envOpen, setEnvOpen] = useState<boolean>(false);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [audioMixer, setAudioMixer] = useState<AudioMixerSettings>(() =>
    loadAudioMixerSettings()
  );
  const [audioMixerOpen, setAudioMixerOpen] = useState<boolean>(false);
  const [wiperMode, setWiperMode] = useState<WiperMode>('off');
  const [headlightsOn, setHeadlightsOn] = useState<boolean>(false);
  const [vehicleSetup, setVehicleSetup] = useState<VehicleSetup>(DEFAULT_VEHICLE_SETUP);
  const [environmentConfig, setEnvironmentConfig] = useState<EnvironmentConfig>(
    DEFAULT_ENVIRONMENT_CONFIG
  );
  const [selectedSurface, setSelectedSurface] = useState<SurfaceType>('dry_asphalt');
  const [surfaceConfig, setSurfaceConfig] = useState<ProvingGroundConfig>({
    levels: { ...DEFAULT_SURFACE_LEVELS },
    globalOverride: null,
  });
  const [telemetry, setTelemetry] = useState<VehicleTelemetry>(INITIAL_TELEMETRY);
  const [avgConsumptionPer100Km, setAvgConsumptionPer100Km] = useState<number | null>(null);
  const [damageEnabled, setDamageEnabled] = useState<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [rightSignal, setRightSignal] = useState<number>(0);
  const [clearTireMarksSignal, setClearTireMarksSignal] = useState<number>(0);
  const [refuelSignal, setRefuelSignal] = useState<number>(0);
  const [repairSignal, setRepairSignal] = useState<number>(0);

  // Phase 4 / Port-to-Port Track Editor & Custom Track state
  const [customTrack, setCustomTrack] = useState<CustomTrack>(() =>
    cloneTrack(PRESET_MIXED_CIRCUIT)
  );
  const [trackHistory, setTrackHistory] = useState<CustomTrack[]>([]);
  const [savedTracks, setSavedTracks] = useState<CustomTrack[]>(() => loadSavedTracks());
  const [editorTab, setEditorTab] = useState<EditorTab>('scenery');
  const [editorTool, setEditorTool] = useState<EditorTool>('place');
  const [editorBlockType, setEditorBlockType] = useState<BlockType>('straight');
  const [editorSceneryType, setEditorSceneryType] = useState<SceneryItemType>('tree_single');
  const [editorSceneryScale, setEditorSceneryScale] = useState<number>(1.0);
  const [editorMirror, setEditorMirror] = useState<boolean>(false);
  const [editorFreeYawDeg, setEditorFreeYawDeg] = useState<number>(0);
  const [editorElevation, setEditorElevation] = useState<number>(0);
  const [editorFollowTerrain, setEditorFollowTerrain] = useState<boolean>(true);
  const [editorBlockWidth, setEditorBlockWidth] = useState<RoadWidthOption>(13);
  const [editorBarrierOverride, setEditorBarrierOverride] =
    useState<BlockBarrierOverride>('auto');
  const [editorContinueFromLast, setEditorContinueFromLast] = useState<boolean>(true);
  const [brushSurface, setBrushSurface] = useState<SurfaceType>('dry_asphalt');
  const [brushLevel, setBrushLevel] = useState<SurfaceLevel>(2);
  const [paintAppliesSurface, setPaintAppliesSurface] = useState<boolean>(true);
  const [paintAppliesWidth, setPaintAppliesWidth] = useState<boolean>(false);
  const [paintAppliesBarrier, setPaintAppliesBarrier] = useState<boolean>(false);
  const [hoverStatus, setHoverStatus] = useState<EditorHoverStatus>({
    worldXZ: null,
    snappedElevationM: null,
    snappedFromBlockId: null,
    hoveredBlockId: null,
    hoveredSceneryId: null,
  });
  const [editorZoomSignal, setEditorZoomSignal] = useState<{ nonce: number; delta: number }>({
    nonce: 0,
    delta: 0,
  });
  const [editorPitchSignal, setEditorPitchSignal] = useState<{ nonce: number; pitch: number }>({
    nonce: 0,
    pitch: 1.48,
  });
  const [freeDrawSubTool, setFreeDrawSubTool] = useState<FreeDrawSubTool>('pen');
  const [freeDrawNodes, setFreeDrawNodes] = useState<FreeDrawNode[]>([]);
  const [freeDrawClosed, setFreeDrawClosed] = useState<boolean>(false);
  const [freeDrawSelectedNodeId, setFreeDrawSelectedNodeId] = useState<string | null>(null);
  const [freeDrawDefaultY, setFreeDrawDefaultY] = useState<number>(0);
  const [freeDrawUndoStack, setFreeDrawUndoStack] = useState<
    Array<{ nodes: FreeDrawNode[]; closed: boolean }>
  >([]);
  const [freeDrawIsTopView, setFreeDrawIsTopView] = useState<boolean>(true);
  const [editorStatusBanner, setEditorStatusBanner] = useState<string | null>(null);
  const [savedBaseline, setSavedBaseline] = useState<{
    trackId: string | null;
    name: string;
    signature: string;
  }>(() => ({
    trackId: null,
    name: PRESET_MIXED_CIRCUIT.name,
    signature: computeTrackContentSignature(PRESET_MIXED_CIRCUIT),
  }));
  const [pendingEditorLeaveAction, setPendingEditorLeaveAction] = useState<{
    label: string;
    run: () => void;
  } | null>(null);
  const [pendingWeatherSuggestion, setPendingWeatherSuggestion] =
    useState<RealCircuitWeatherSuggestion | null>(null);

  // Unified Officina Tecnica & Garage: saved custom vehicles
  const [savedVehicles, setSavedVehicles] = useState<SavedCustomVehicle[]>(() =>
    loadSavedCustomVehicles()
  );

  // Phase 5: Main Menu, Time Attack, Dual Records, IndexedDB Multi-Ghost & Leaderboard
  const [menuInitialView, setMenuInitialView] = useState<MenuInitialView>('overview');
  const [driverName, setDriverName] = useState<string>(() => loadDriverName());
  const [timeAttackRecords, setTimeAttackRecords] = useState<Record<string, TimeAttackRecord>>(
    () => loadTimeAttackRecords()
  );
  const [storedGhosts] = useState<Record<string, GhostRecording>>(() => loadStoredGhosts());
  const [leaderboardEntries, setLeaderboardEntries] = useState<Record<string, LeaderboardEntry>>(
    () => loadAllLeaderboardEntries()
  );
  const [ghostsById, setGhostsById] = useState<Record<string, GhostRecording>>({});
  const [abGhostPointers, setAbGhostPointers] = useState<Record<string, string>>(() =>
    loadAbGhostPointers()
  );
  const [ghostMode, setGhostMode] = useState<GhostSelectionMode>('absolute');
  const [leaderboardTrackTarget, setLeaderboardTrackTarget] = useState<CustomTrack | null>(null);
  const [pauseMenuOpen, setPauseMenuOpen] = useState<boolean>(false);
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [gamepadStatus, setGamepadStatus] = useState<GamepadStatus>(DISCONNECTED_GAMEPAD_STATUS);
  const [wheelConfig, setWheelConfig] = useState<WheelCalibrationConfig>(() =>
    loadWheelConfigFromStorage()
  );
  const [wheelStatus, setWheelStatus] = useState<{
    connected: boolean;
    active: boolean;
    label: string;
  }>({ connected: false, active: false, label: '' });
  const [wheelWizardOpen, setWheelWizardOpen] = useState<boolean>(false);
  const [connectedTestTrackActive, setConnectedTestTrackActive] = useState<boolean>(false);
  const [timeAttackLaunchState, setTimeAttackLaunchState] = useState<
    'staging' | 'countdown_and_race' | 'running_next_lap' | 'finished'
  >('countdown_and_race');
  const [raceSessionNonce, setRaceSessionNonce] = useState<number>(0);
  const [saveGhostSignal, setSaveGhostSignal] = useState<number>(0);
  const [raceLiveState, setRaceLiveState] = useState<RaceLiveState>(INITIAL_RACE_LIVE_STATE);
  const [lapBanner, setLapBanner] = useState<LapBannerDisplay | null>(null);

  // Phase 5B-bis: Driving & Safe Driving Academy (3 Levels, 12 Lessons)
  const [academyLessonId, setAcademyLessonId] = useState<AcademyLessonId>('braking_abs');
  const [academyVariant, setAcademyVariant] = useState<string>('wet');
  const [academyPhase, setAcademyPhase] = useState<AcademySessionPhase>('brief');
  const [academySessionNonce, setAcademySessionNonce] = useState<number>(0);
  const [academyFinishSignal, setAcademyFinishSignal] = useState<number>(0);
  const [academyRuntime, setAcademyRuntime] = useState<AcademySessionRuntime | null>(null);
  const [academyProgress, setAcademyProgress] = useState<
    Record<string, AcademyLessonProgressRecord>
  >(() => loadAcademyProgress());

  const academyConfig = useMemo<AcademyCanvasConfig>(
    () => ({
      lessonId: academyLessonId,
      variant: academyVariant,
      phase: academyPhase,
      sessionNonce: academySessionNonce,
    }),
    [academyLessonId, academyVariant, academyPhase, academySessionNonce]
  );

  const currentTrackSignature = useMemo(
    () => computeTrackContentSignature(customTrack),
    [customTrack]
  );
  const isUsingRealWorldTrack = Boolean(
    activeRealWorldTrack &&
      (appMode === 'real_world_drive' || appMode === 'track_drive' || appMode === 'time_attack')
  );
  const activeTimingTrackId =
    isUsingRealWorldTrack && activeRealWorldTrack
      ? activeRealWorldTrack.id
      : customTrack.id;
  const activeTimingTrackName =
    isUsingRealWorldTrack && activeRealWorldTrack
      ? activeRealWorldTrack.config.name
      : customTrack.name;
  const currentTrackLayoutHash = useMemo(
    () =>
      isUsingRealWorldTrack && activeRealWorldTrack
        ? activeRealWorldTrack.layoutHash ?? computeRealTrackLayoutHash(activeRealWorldTrack)
        : computeTrackLayoutHash(customTrack),
    [isUsingRealWorldTrack, activeRealWorldTrack, customTrack]
  );
  const hasUnsavedChanges = currentTrackSignature !== savedBaseline.signature;

  const activeSetupSignature = useMemo(
    () => computeSetupSignature(vehicleSetup),
    [vehicleSetup]
  );

  // Hydrate 20Hz ghost recordings and full real-world tracks from IndexedDB once
  useEffect(() => {
    let cancelled = false;
    migrateLegacyLocalStorageGhosts()
      .then((loaded) => {
        if (!cancelled) {
          setGhostsById(loaded);
        }
      })
      .catch(() => {
        // Ignore IDB errors in restricted environments
      });
    hydrateRealWorldTracksFromIndexedDB()
      .then((rows) => {
        if (!cancelled) {
          setSavedRealWorldTracks(rows);
        }
      })
      .catch(() => {
        // Ignore IDB errors in restricted environments
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentTrackDualRecords = useMemo(
    () =>
      getTrackDualRecords(
        leaderboardEntries,
        activeTimingTrackId,
        currentTrackLayoutHash,
        activeSetupSignature
      ),
    [leaderboardEntries, activeTimingTrackId, currentTrackLayoutHash, activeSetupSignature]
  );

  const currentAbGhostId =
    abGhostPointers[getTrackTimingKey(activeTimingTrackId, currentTrackLayoutHash)] ?? null;

  const resolvedTrackGhosts = useMemo(
    () =>
      resolveTrackGhostsForMode({
        mode: ghostMode,
        ghostsById,
        entries: currentTrackDualRecords.entries,
        trackId: activeTimingTrackId,
        trackLayoutHash: currentTrackLayoutHash,
        setupSignature: activeSetupSignature,
        abGhostId: currentAbGhostId,
      }),
    [
      ghostMode,
      ghostsById,
      currentTrackDualRecords.entries,
      activeTimingTrackId,
      currentTrackLayoutHash,
      activeSetupSignature,
      currentAbGhostId,
    ]
  );

  useEffect(() => {
    document.body.dataset.state = simActive ? appMode : 'title';
  }, [simActive, appMode]);

  useEffect(() => {
    if (!simActive || pauseMenuOpen || activeStudioView !== 'none' || realMapOpen || freeRoamPickerOpen) {
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      active !== document.body &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
    ) {
      active.blur();
    }
  }, [simActive, pauseMenuOpen, activeStudioView, realMapOpen, freeRoamPickerOpen]);

  useEffect(() => {
    if (!editorStatusBanner) return;
    const t = window.setTimeout(() => setEditorStatusBanner(null), 4000);
    return () => window.clearTimeout(t);
  }, [editorStatusBanner]);

  // Auto-hide the discreet lap toast on closed circuits after 3.6s (keep open-stage banner until R/reset)
  useEffect(() => {
    if (!lapBanner || !lapBanner.isClosedCircuit) return;
    const t = window.setTimeout(() => {
      setLapBanner((curr) => (curr && curr.id === lapBanner.id ? null : curr));
    }, 3600);
    return () => window.clearTimeout(t);
  }, [lapBanner]);

  // Manual Pause / Options Menu toggle via Escape key
  useEffect(() => {
    if (!simActive || activeStudioView !== 'none' || realMapOpen || freeRoamPickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || e.repeat) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      e.preventDefault();
      setPauseMenuOpen((prev) => {
        const next = !prev;
        if (next) {
          setActiveStudioView('none');
          setEnvOpen(false);
        }
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [simActive, activeStudioView, realMapOpen, freeRoamPickerOpen]);

  // Quick Pause toggle via P key (freezes physics/timer/audio without opening modal)
  useEffect(() => {
    if (
      !simActive ||
      appMode === 'track_editor' ||
      activeStudioView !== 'none' ||
      realMapOpen ||
      freeRoamPickerOpen ||
      pauseMenuOpen ||
      leaderboardTrackTarget !== null ||
      pendingEditorLeaveAction !== null
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyP' || e.repeat) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      e.preventDefault();
      setSimPaused((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    simActive,
    appMode,
    activeStudioView,
    realMapOpen,
    freeRoamPickerOpen,
    pauseMenuOpen,
    leaderboardTrackTarget,
    pendingEditorLeaveAction,
  ]);

  // Toggle expanded 2D Heading-Up GPS navigator in Free Roam via N key (avoids conflict with M Ambiente)
  useEffect(() => {
    if (
      !simActive ||
      appMode !== 'free_roam' ||
      activeStudioView !== 'none' ||
      realMapOpen ||
      freeRoamPickerOpen ||
      pauseMenuOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyN' || e.repeat) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      e.preventDefault();
      setGpsExpanded((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [simActive, appMode, activeStudioView, realMapOpen, freeRoamPickerOpen, pauseMenuOpen]);

  const handleToggleSimPause = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setSimPaused((prev) => !prev);
  }, []);

  const handleOpenPauseMenu = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveStudioView('none');
    setEnvOpen(false);
    setAudioMixerOpen(false);
    setToolsMenuOpen(false);
    setPauseMenuOpen(true);
  }, []);

  const handleOpenMainMenu = useCallback((initialView: MenuInitialView = 'overview') => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPauseMenuOpen(false);
    setSimPaused(false);
    setActiveStudioView('none');
    setEnvOpen(false);
    setToolsMenuOpen(false);
    setLapBanner(null);
    setMenuInitialView(initialView);
    setSimActive(false);
  }, []);

  const handleEnterFreeLab = useCallback(
    (targetMode: 'proving_ground' | 'track_editor' = 'proving_ground') => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (appMode === 'academy') {
        setEnvironmentConfig(DEFAULT_ENVIRONMENT_CONFIG);
      }
      setActiveRealWorldTrack(null);
      setRealTrackNav(null);
      setFreeRoamTarget(null);
      setFreeRoamOrigin(null);
      setPauseMenuOpen(false);
      setSimPaused(false);
      setActiveStudioView('none');
      setEnvOpen(false);
      setLapBanner(null);
      setAppMode(targetMode);
      setSimActive(true);
    },
    [appMode]
  );

  const handleLaunchAcademyLesson = useCallback((lessonId: AcademyLessonId) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveRealWorldTrack(null);
    setRealTrackNav(null);
    setFreeRoamTarget(null);
    setFreeRoamOrigin(null);
    const lesson = getLessonById(lessonId);
    setAcademyLessonId(lesson.id);
    setAcademyVariant(lesson.defaultVariant);
    setAcademyPhase('brief');
    setAcademyRuntime(null);
    setEnvironmentConfig({
      weather: lesson.recommendedEnv.weather,
      temperatureC: lesson.recommendedEnv.temperatureC,
      windSpeedKmh: 0,
      windDirectionDeg: 0,
      lightingMode: 'standard',
      manualTimeMinutes: 720,
    });
    if (lesson.recommendedDrivetrain || lesson.recommendedAids || lesson.recommendedTire) {
      setVehicleSetup((prev) => ({
        ...prev,
        ...(lesson.recommendedDrivetrain ? { drivetrain: lesson.recommendedDrivetrain } : {}),
        ...(lesson.recommendedTire ? { tireCompound: lesson.recommendedTire } : {}),
        ...(lesson.recommendedAids ? { aids: { ...lesson.recommendedAids } } : {}),
      }));
    }
    setCameraMode('cockpit');
    setPauseMenuOpen(false);
    setSimPaused(false);
    setActiveStudioView('none');
    setEnvOpen(false);
    setLapBanner(null);
    setAppMode('academy');
    setAcademySessionNonce((n) => n + 1);
    setSimActive(true);
  }, []);

  const handleStartAcademyDrive = useCallback(() => {
    setPauseMenuOpen(false);
    setActiveStudioView('none');
    setEnvOpen(false);
    setAcademyPhase('ready');
  }, []);

  const handleRetryAcademyLesson = useCallback(() => {
    setPauseMenuOpen(false);
    setActiveStudioView('none');
    setEnvOpen(false);
    setAcademyPhase('ready');
    setAcademySessionNonce((n) => n + 1);
  }, []);

  const handleChangeAcademyVariant = useCallback((nextVariant: string) => {
    setAcademyVariant(nextVariant);
    setAcademyPhase((prev) => (prev === 'brief' ? 'brief' : 'ready'));
    setAcademySessionNonce((n) => n + 1);
  }, []);

  const handleQuickDrivetrain = useCallback((drivetrain: DrivetrainType) => {
    setVehicleSetup((prev) => ({ ...prev, drivetrain }));
  }, []);

  const handleQuickTire = useCallback((tireCompound: TireCompound) => {
    setVehicleSetup((prev) => ({ ...prev, tireCompound }));
  }, []);

  const handleAcademyCompleted = useCallback((debrief: AcademyDebrief) => {
    setAcademyPhase('completed');
    const summaryMetric = debrief.metrics[0]
      ? `${debrief.metrics[0].label}: ${debrief.metrics[0].value}`
      : debrief.headline;
    const updated = saveAcademyLessonResult(
      debrief.lessonId,
      debrief.grade,
      debrief.stars,
      debrief.score,
      summaryMetric
    );
    setAcademyProgress(updated);
  }, []);

  const handleLaunchTimeAttack = useCallback(
    (
      track: CustomTrack,
      openWorkshopFirst: boolean,
      preferredGhostMode: GhostSelectionMode = 'absolute'
    ) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (appMode === 'academy') {
        setEnvironmentConfig(DEFAULT_ENVIRONMENT_CONFIG);
      }
      setActiveRealWorldTrack(null);
      setRealTrackNav(null);
      setFreeRoamTarget(null);
      setFreeRoamOrigin(null);
      const cloned = cloneTrack(track);
      const isSaved = savedTracks.some((s) => s.id === cloned.id);
      setCustomTrack(cloned);
      setSavedBaseline({
        trackId: isSaved ? cloned.id : null,
        name: cloned.name,
        signature: computeTrackContentSignature(cloned),
      });
      setTrackHistory([]);
      setGhostMode(preferredGhostMode);
      setCameraMode('cockpit');
      setPauseMenuOpen(false);
      setSimPaused(false);
      setEnvOpen(false);
      setStudioReturnTarget('sim');
      setActiveStudioView(openWorkshopFirst ? 'workshop' : 'none');
      setLapBanner(null);
      setTimeAttackLaunchState(openWorkshopFirst ? 'staging' : 'countdown_and_race');
      setAppMode('time_attack');
      setRaceSessionNonce((n) => n + 1);
      setSimActive(true);
    },
    [appMode, savedTracks]
  );

  const handleLaunchTrackDriveFromMenu = useCallback(
    (track: CustomTrack) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (appMode === 'academy') {
        setEnvironmentConfig(DEFAULT_ENVIRONMENT_CONFIG);
      }
      setActiveRealWorldTrack(null);
      setRealTrackNav(null);
      setFreeRoamTarget(null);
      setFreeRoamOrigin(null);
      const cloned = cloneTrack(track);
      const isSaved = savedTracks.some((s) => s.id === cloned.id);
      setCustomTrack(cloned);
      setSavedBaseline({
        trackId: isSaved ? cloned.id : null,
        name: cloned.name,
        signature: computeTrackContentSignature(cloned),
      });
      setTrackHistory([]);
      setGhostMode('absolute');
      setCameraMode('cockpit');
      setPauseMenuOpen(false);
      setSimPaused(false);
      setEnvOpen(false);
      setActiveStudioView('none');
      setLapBanner(null);
      setAppMode('track_drive');
      setRaceSessionNonce((n) => n + 1);
      setSimActive(true);
    },
    [appMode, savedTracks]
  );

  const handleChangeEnvironmentManual = useCallback(
    (next: EnvironmentConfig) => {
      const weatherChanged =
        environmentConfig.weather !== next.weather ||
        environmentConfig.temperatureC !== next.temperatureC ||
        environmentConfig.windSpeedKmh !== next.windSpeedKmh ||
        environmentConfig.windDirectionDeg !== next.windDirectionDeg;
      setEnvironmentConfig(next);
      if (weatherChanged) {
        setRealWeatherSyncEnabled(false);
      }
    },
    [environmentConfig]
  );

  const handleNightRecommendChange = useCallback((recommend: boolean) => {
    if (recommend) {
      setHeadlightsOn(true);
    }
  }, []);

  const handleToggleRealWeatherSync = useCallback(() => {
    setRealWeatherSyncEnabled((prev) => {
      const next = !prev;
      if (next && activeRealWorldTrack?.weather) {
        const patch = realWeatherToEnvironmentConfig(activeRealWorldTrack.weather);
        setEnvironmentConfig((cur) => ({ ...cur, ...patch }));
      } else if (next && appMode === 'free_roam' && freeRoamOrigin) {
        void fetchRealWorldWeather(freeRoamOrigin.lat, freeRoamOrigin.lon).then((w) => {
          if (w) {
            const patch = realWeatherToEnvironmentConfig(w);
            setEnvironmentConfig((cur) => ({ ...cur, ...patch }));
          }
        });
      }
      return next;
    });
  }, [activeRealWorldTrack, appMode, freeRoamOrigin]);

  const handleToggleSolarRealTime = useCallback(() => {
    setEnvironmentConfig((cur) => ({
      ...cur,
      lightingMode: cur.lightingMode === 'live' ? 'standard' : 'live',
    }));
  }, []);

  const handleFreeRoamWorldUpdate = useCallback(
    (snapshot: FreeRoamGpsSnapshot | null, status: FreeRoamStatus) => {
      setFreeRoamGpsSnapshot(snapshot);
      setFreeRoamStatus(status);
    },
    []
  );

  const handleRepositionNearestRoad = useCallback(() => {
    setFreeRoamRepositionSignal((n) => n + 1);
  }, []);

  const handleLaunchFreeRoam = useCallback(
    (target: Omit<FreeRoamLaunchRequest, 'nonce'>) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const nextNonce = Date.now();
      setFreeRoamTarget({
        label: target.label,
        lat: target.lat,
        lon: target.lon,
        nonce: nextNonce,
      });
      setFreeRoamPickerOpen(false);
      setRealMapOpen(false);
      setPauseMenuOpen(false);
      setSimPaused(false);
      setActiveStudioView('none');
      setEnvOpen(false);
      setLapBanner(null);
      setGpsExpanded(false);
      setAppMode('free_roam');
      setSimActive(true);
      if (realWeatherSyncEnabled) {
        void fetchRealWorldWeather(target.lat, target.lon).then((w) => {
          if (w) {
            const patch = realWeatherToEnvironmentConfig(w);
            setEnvironmentConfig((cur) => ({ ...cur, ...patch }));
          }
        });
      }
    },
    [realWeatherSyncEnabled]
  );

  const handleSaveActiveRealWorldTrack = useCallback(() => {
    if (!activeRealWorldTrack) return;
    const stamped: RealWorldTrackData = {
      ...activeRealWorldTrack,
      layoutHash:
        activeRealWorldTrack.layoutHash ?? computeRealTrackLayoutHash(activeRealWorldTrack),
    };
    setActiveRealWorldTrack(stamped);
    setRealTrackSaveFlash('Salvata (IDB)!');
    window.setTimeout(() => setRealTrackSaveFlash(null), 2200);
    void saveRealWorldTrackAsync(stamped).then((rows) => {
      setSavedRealWorldTracks(rows);
    });
  }, [activeRealWorldTrack]);

  const handleDeleteRealWorldTrack = useCallback((id: string) => {
    const next = deleteSavedRealWorldTrack(id);
    setSavedRealWorldTracks(next);
    setActiveRealWorldTrack((prev) => (prev?.id === id ? null : prev));
  }, []);

  const handleRenameRealWorldTrack = useCallback((id: string, newName: string) => {
    const { list, renamedTrack } = renameRealWorldTrackInStorage(id, newName);
    setSavedRealWorldTracks(list);
    if (!renamedTrack) return;
    setActiveRealWorldTrack((prev) =>
      prev && prev.id === id
        ? { ...prev, config: { ...prev.config, name: renamedTrack.config.name } }
        : prev
    );
  }, []);

  const handleLaunchRealWorldTimeAttack = useCallback(
    (
      track: RealWorldTrackData,
      openWorkshopFirst: boolean,
      preferredGhostMode: GhostSelectionMode = 'absolute'
    ) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const stamped: RealWorldTrackData = {
        ...track,
        layoutHash: track.layoutHash ?? computeRealTrackLayoutHash(track),
      };
      setActiveRealWorldTrack(stamped);
      if (stamped.weather && realWeatherSyncEnabled) {
        const patch = realWeatherToEnvironmentConfig(stamped.weather);
        setEnvironmentConfig((cur) => ({ ...cur, ...patch }));
      }
      setPendingWeatherSuggestion(null);
      setGhostMode(preferredGhostMode);
      setCameraMode('cockpit');
      setPauseMenuOpen(false);
      setSimPaused(false);
      setEnvOpen(false);
      setStudioReturnTarget('sim');
      setActiveStudioView(openWorkshopFirst ? 'workshop' : 'none');
      setLapBanner(null);
      setTimeAttackLaunchState(openWorkshopFirst ? 'staging' : 'countdown_and_race');
      setAppMode('time_attack');
      setRaceSessionNonce((n) => n + 1);
      setSimActive(true);
    },
    [realWeatherSyncEnabled]
  );

  const handleDriveRealWorldTrack = useCallback(
    (track: RealWorldTrackData) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const stamped: RealWorldTrackData = {
        ...track,
        layoutHash: track.layoutHash ?? computeRealTrackLayoutHash(track),
      };
      setActiveRealWorldTrack(stamped);
      setSavedRealWorldTracks(loadSavedRealWorldTracks());
      setRealMapOpen(false);
      setPauseMenuOpen(false);
      setSimPaused(false);
      setActiveStudioView('none');
      setEnvOpen(false);
      setLapBanner(null);
      setAppMode('real_world_drive');
      setSimActive(true);
      if (stamped.weather && realWeatherSyncEnabled) {
        const patch = realWeatherToEnvironmentConfig(stamped.weather);
        setEnvironmentConfig((cur) => ({ ...cur, ...patch }));
        setPendingWeatherSuggestion(null);
      } else {
        setPendingWeatherSuggestion(null);
      }
    },
    [realWeatherSyncEnabled]
  );

  const handleStartCountdownFromStaging = useCallback(() => {
    setPauseMenuOpen(false);
    setActiveStudioView('none');
    setLapBanner(null);
    setTimeAttackLaunchState('countdown_and_race');
  }, []);

  const handleRetryRaceSession = useCallback(() => {
    setPauseMenuOpen(false);
    setLapBanner(null);
    if (appMode === 'real_world_drive') {
      setResetSignal((n) => n + 1);
      return;
    }
    if (appMode === 'time_attack') {
      setTimeAttackLaunchState('countdown_and_race');
    }
    setRaceSessionNonce((n) => n + 1);
  }, [appMode]);

  const handleSaveGhostNow = useCallback(() => {
    setSaveGhostSignal((n) => n + 1);
  }, []);

  const handleChangeDriverName = useCallback((nextName: string) => {
    setDriverName(saveDriverName(nextName));
  }, []);

  const handleLapCompleted = useCallback(
    (payload: LapCompletedPayload) => {
      if (payload.invalidated) {
        if (
          appMode === 'time_attack' ||
          appMode === 'track_drive' ||
          appMode === 'real_world_drive'
        ) {
          setLapBanner({
            id: Date.now() + Math.random(),
            lapNumber: payload.lapNumber,
            trackName: payload.trackName,
            lapSec: payload.lapSec,
            bestLapSec: payload.lapSec,
            isNewRecord: false,
            isNewSetupRecord: false,
            isClosedCircuit: payload.isClosedCircuit,
            finalGhostDeltaSec: null,
            invalidated: true,
            missedCheckpoints: payload.missedCheckpoints ?? 1,
          });
        }
        return;
      }
      const setupSig = payload.recordedGhost.setupSignature || activeSetupSignature;
      const setupGhostId = getSetupGhostId(
        payload.trackId,
        payload.trackLayoutHash,
        setupSig
      );
      const entryKey = getLeaderboardEntryKey(
        payload.trackId,
        payload.trackLayoutHash,
        setupSig
      );
      const existingSetupEntry = leaderboardEntries[entryKey] ?? null;
      const isFasterSetupLap =
        !existingSetupEntry ||
        payload.lapSec < existingSetupEntry.bestLapSec ||
        !existingSetupEntry.ghostId ||
        !ghostsById[existingSetupEntry.ghostId];

      if (isFasterSetupLap) {
        const ghostToStore: GhostRecording = {
          ...payload.recordedGhost,
          id: setupGhostId,
          setupSignature: setupSig,
        };
        setGhostsById((prev) => ({ ...prev, [setupGhostId]: ghostToStore }));
        void putGhostInIndexedDb(ghostToStore);
      }

      const referenceGhost =
        resolvedTrackGhosts.activeGhost ?? resolvedTrackGhosts.absoluteGhost;
      const finalGhostDeltaSec = referenceGhost
        ? computeLiveGhostDeltaSec(
            referenceGhost,
            payload.recordedGhost.totalDistanceM,
            payload.lapSec
          )
        : null;

      const repoRes = submitLocalLeaderboardLapSync({
        trackId: payload.trackId,
        trackName: payload.trackName,
        trackLayoutHash: payload.trackLayoutHash,
        driverName,
        lapSec: payload.lapSec,
        setup: vehicleSetup,
        environment: environmentConfig,
        ghostId: setupGhostId,
      });

      setLeaderboardEntries(repoRes.allEntries);
      setTimeAttackRecords(loadTimeAttackRecords());

      if (
        appMode === 'time_attack' ||
        appMode === 'track_drive' ||
        appMode === 'real_world_drive'
      ) {
        setLapBanner({
          id: Date.now() + Math.random(),
          lapNumber: payload.lapNumber,
          trackName: payload.trackName,
          lapSec: payload.lapSec,
          bestLapSec: repoRes.trackEntries[0]?.bestLapSec ?? payload.lapSec,
          isNewRecord: repoRes.isNewAbsoluteRecord,
          isNewSetupRecord: repoRes.isNewSetupRecord,
          isClosedCircuit: payload.isClosedCircuit,
          finalGhostDeltaSec,
        });
      }
    },
    [
      activeSetupSignature,
      appMode,
      driverName,
      environmentConfig,
      ghostsById,
      leaderboardEntries,
      resolvedTrackGhosts.absoluteGhost,
      resolvedTrackGhosts.activeGhost,
      vehicleSetup,
    ]
  );

  const handleManualGhostSaved = useCallback(
    (ghost: GhostRecording) => {
      const hash = ghost.trackLayoutHash || currentTrackLayoutHash;
      const abId = getManualAbGhostId(ghost.trackId, hash);
      const ghostToStore: GhostRecording = {
        ...ghost,
        id: abId,
        trackLayoutHash: hash,
        setupSignature: ghost.setupSignature || activeSetupSignature,
      };
      setGhostsById((prev) => ({ ...prev, [abId]: ghostToStore }));
      void putGhostInIndexedDb(ghostToStore);
      setAbGhostPointers(saveAbGhostPointer(ghost.trackId, hash, abId));
      setGhostMode('ab');
    },
    [activeSetupSignature, currentTrackLayoutHash]
  );

  const handleLoadVehicleFromLeaderboardEntry = useCallback(
    (entry: LeaderboardEntry) => {
      const clonedSetup = cloneVehicleSetupSafely(entry.setupSnapshot);
      setVehicleSetup(clonedSetup);
      setRepairSignal((n) => n + 1);
      const targetTrack = leaderboardTrackTarget ?? customTrack;
      setLeaderboardTrackTarget(null);
      if (!simActive) {
        handleLaunchTimeAttack(targetTrack, true, ghostMode);
      } else {
        setPauseMenuOpen(false);
        setStudioReturnTarget('sim');
        setActiveStudioView('workshop');
      }
    },
    [customTrack, ghostMode, handleLaunchTimeAttack, leaderboardTrackTarget, simActive]
  );

  const handleChallengeGhostFromLeaderboardEntry = useCallback(
    (entry: LeaderboardEntry) => {
      if (!entry.ghostId) return;
      const pointers = saveAbGhostPointer(
        entry.trackId,
        entry.trackLayoutHash,
        entry.ghostId
      );
      setAbGhostPointers(pointers);
      const targetTrack = leaderboardTrackTarget ?? customTrack;
      setLeaderboardTrackTarget(null);
      if (!simActive || customTrack.id !== targetTrack.id) {
        handleLaunchTimeAttack(targetTrack, false, 'ab');
      } else {
        setGhostMode('ab');
        setPauseMenuOpen(false);
      }
    },
    [customTrack, handleLaunchTimeAttack, leaderboardTrackTarget, simActive]
  );

  const handleToggleCamera = useCallback(() => {
    setCameraMode((prev) => (prev === 'cockpit' ? 'external' : 'cockpit'));
  }, []);

  const handleResetVehicle = useCallback(() => {
    setLapBanner(null);
    if (appMode === 'academy') {
      setAcademyPhase((prev) => (prev === 'brief' ? 'brief' : 'ready'));
      setAcademySessionNonce((n) => n + 1);
      return;
    }
    if (appMode === 'time_attack') {
      setTimeAttackLaunchState('countdown_and_race');
    }
    setResetSignal((n) => n + 1);
  }, [appMode]);

  const handleRightVehicle = useCallback(() => {
    setRightSignal((n) => n + 1);
  }, []);

  const handleClearTireMarks = useCallback(() => {
    setClearTireMarksSignal((n) => n + 1);
  }, []);

  const handleChangeShiftMode = useCallback((shiftMode: ShiftMode) => {
    setVehicleSetup((prev) => ({ ...prev, shiftMode }));
  }, []);

  const handleCycleShiftMode = useCallback((dir: 1 | -1 = 1) => {
    const order: ShiftMode[] = ['eco', 'standard', 'sport', 'manual'];
    setVehicleSetup((prev) => {
      const idx = Math.max(0, order.indexOf(prev.shiftMode ?? 'standard'));
      const next = order[(idx + dir + order.length) % order.length];
      return { ...prev, shiftMode: next };
    });
  }, []);

  const handleRequestManualShift = useCallback(() => {
    setVehicleSetup((prev) =>
      prev.shiftMode === 'manual' ? prev : { ...prev, shiftMode: 'manual' }
    );
  }, []);

  const handleChangeWheelConfig = useCallback((patch: Partial<WheelCalibrationConfig>) => {
    setWheelConfig((prev) => {
      const next: WheelCalibrationConfig = { ...prev, ...patch };
      saveWheelConfigToStorage(next);
      return next;
    });
  }, []);

  const handleSaveWheelConfig = useCallback((next: WheelCalibrationConfig) => {
    setWheelConfig(next);
    saveWheelConfigToStorage(next);
  }, []);

  const handleClearWheelConfig = useCallback(() => {
    setWheelConfig(DEFAULT_WHEEL_CONFIG);
    clearWheelConfigFromStorage();
  }, []);

  const handleRefuelVehicle = useCallback(() => {
    setRefuelSignal((n) => n + 1);
  }, []);

  const handleToggleDamage = useCallback(() => {
    setDamageEnabled((prev) => !prev);
  }, []);

  const handleRepairVehicle = useCallback(() => {
    setRepairSignal((n) => n + 1);
  }, []);

  const handleToggleHud = useCallback(() => {
    setHudMode((prev) => cycleHudMode(prev));
  }, []);

  const handleToggleGarage = useCallback(() => {
    setStudioReturnTarget(simActive ? 'sim' : 'menu');
    setActiveStudioView((prev) => {
      if (prev !== 'none') return 'none';
      setRepairSignal((n) => n + 1);
      return 'workshop';
    });
  }, [simActive]);

  const handleOpenStudioFromMenu = useCallback((view: 'garage' | 'workshop') => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setStudioReturnTarget('menu');
    setActiveStudioView(view);
  }, []);

  const handleOpenStudioForConfirm = useCallback((view: 'garage' | 'workshop') => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setStudioReturnTarget('confirm_vehicle');
    setActiveStudioView(view);
  }, []);

  const handleRequestDrive = useCallback((req: PendingDriveRequest) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPendingDriveRequest(req);
    setMenuInitialView('confirm_vehicle');
    setSimActive(false);
  }, []);

  const handleConfirmPendingDrive = useCallback(() => {
    const req = pendingDriveRequest;
    setPendingDriveRequest(null);
    if (!req) {
      handleEnterFreeLab('proving_ground');
      return;
    }
    if (req.kind === 'proving_ground') {
      handleEnterFreeLab('proving_ground');
    } else if (req.kind === 'test_track') {
      handleLaunchTrackDriveFromMenu(PRESET_CONNECTED_TEST_TRACK);
    } else if (req.kind === 'free_roam') {
      setFreeRoamPickerOpen(true);
    } else if (req.kind === 'academy_lesson') {
      handleLaunchAcademyLesson(req.lessonId);
    } else if (req.kind === 'custom_track') {
      if (req.mode === 'time_attack') {
        handleLaunchTimeAttack(req.track, false);
      } else {
        handleLaunchTrackDriveFromMenu(req.track);
      }
    } else if (req.kind === 'real_track') {
      if (req.mode === 'time_attack') {
        handleLaunchRealWorldTimeAttack(req.track, false);
      } else {
        handleDriveRealWorldTrack(req.track);
      }
    }
  }, [
    handleDriveRealWorldTrack,
    handleEnterFreeLab,
    handleLaunchAcademyLesson,
    handleLaunchRealWorldTimeAttack,
    handleLaunchTimeAttack,
    handleLaunchTrackDriveFromMenu,
    pendingDriveRequest,
  ]);

  const handleSelectDriveDestination = useCallback(
    (destId: DriveDestinationId) => {
      if (destId === 'proving_ground') {
        handleEnterFreeLab('proving_ground');
      } else if (destId === 'test_track') {
        handleLaunchTrackDriveFromMenu(PRESET_CONNECTED_TEST_TRACK);
      } else if (destId === 'academy') {
        setMenuInitialView('academy_curriculum');
      } else if (destId === 'choose_track') {
        setMenuInitialView('time_attack_setup');
      } else if (destId === 'free_roam') {
        setFreeRoamPickerOpen(true);
      }
    },
    [handleEnterFreeLab, handleLaunchTrackDriveFromMenu]
  );

  const handleGarageSelectAndDrive = useCallback(
    (nextSetup: VehicleSetup) => {
      setVehicleSetup(nextSetup);
      setRepairSignal((n) => n + 1);
      setActiveStudioView('none');
      if (studioReturnTarget === 'confirm_vehicle') {
        setMenuInitialView('confirm_vehicle');
        setSimActive(false);
      } else if (!simActive || studioReturnTarget === 'menu') {
        setMenuInitialView('drive_destination');
        setSimActive(false);
      }
    },
    [simActive, studioReturnTarget]
  );

  const handleGarageEditInWorkshop = useCallback((nextSetup: VehicleSetup) => {
    setVehicleSetup(nextSetup);
    setRepairSignal((n) => n + 1);
    setActiveStudioView('workshop');
  }, []);

  const handleCreateVehicleFromScratch = useCallback(() => {
    const fresh = recalculateVehicleSetupMass({
      ...CREATE_FROM_SCRATCH_BASE,
      dimensions: { ...CREATE_FROM_SCRATCH_BASE.dimensions },
      bodyShape: { ...CREATE_FROM_SCRATCH_BASE.bodyShape },
      suspension: { ...CREATE_FROM_SCRATCH_BASE.suspension },
      brakes: { ...CREATE_FROM_SCRATCH_BASE.brakes },
      aids: { ...CREATE_FROM_SCRATCH_BASE.aids },
    });
    setVehicleSetup(fresh);
    setRepairSignal((n) => n + 1);
    setActiveStudioView('workshop');
  }, []);

  const handleWorkshopApplyAndDrive = useCallback(() => {
    setActiveStudioView('none');
    setSimPaused(false);
    setRepairSignal((n) => n + 1);
    if (studioReturnTarget === 'confirm_vehicle') {
      setMenuInitialView('confirm_vehicle');
      setSimActive(false);
    } else if (!simActive || studioReturnTarget === 'menu') {
      setMenuInitialView('drive_destination');
      setSimActive(false);
    } else if (appMode === 'time_attack' && timeAttackLaunchState === 'staging') {
      setTimeAttackLaunchState('countdown_and_race');
    }
  }, [appMode, simActive, studioReturnTarget, timeAttackLaunchState]);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setToolsMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [toolsMenuOpen]);

  const handleToggleEnvironment = useCallback(() => {
    setEnvOpen((prev) => !prev);
  }, []);

  const handleCycleWipers = useCallback(() => {
    setWiperMode((prev) => (prev === 'off' ? 'low' : prev === 'low' ? 'high' : 'off'));
  }, []);

  const handleToggleHeadlights = useCallback(() => {
    setHeadlightsOn((prev) => !prev);
  }, []);

  const handleToggleMute = useCallback(() => {
    setAudioMuted((prev) => !prev);
  }, []);

  const handleChangeMobileSettings = useCallback(
    (patch: Partial<MobileControlsSettings>) => {
      setMobileSettings((prev) => {
        const next: MobileControlsSettings = { ...prev, ...patch };
        saveMobileControlsSettings(next);
        return next;
      });
    },
    []
  );

  // Track viewport resize & orientation changes cleanly for Auto mobile detection & portrait banner
  useEffect(() => {
    const updateViewport = () => {
      setIsTouchDevice(detectTouchCapableDevice());
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.screen?.orientation?.addEventListener?.('change', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.screen?.orientation?.removeEventListener?.('change', updateViewport);
    };
  }, []);

  // Automatically default HUD to 'essential' whenever mobile controls turn ON
  useEffect(() => {
    if (mobileControlsActive && !prevMobileActiveRef.current) {
      setHudMode('essential');
    }
    prevMobileActiveRef.current = mobileControlsActive;
  }, [mobileControlsActive]);

  const gyroEnabled =
    simActive &&
    mobileControlsActive &&
    appMode !== 'track_editor' &&
    activeStudioView === 'none' &&
    !realMapOpen &&
    !freeRoamPickerOpen;

  const {
    gyroStatus,
    calibrated: gyroCalibrated,
    requestGyroPermission,
    recenterGyro,
    gyroSteerReadoutRef,
  } = useGyroscopeSteering({
    enabled: gyroEnabled,
    steerMode: mobileSettings.steerMode,
    sensitivity: mobileSettings.gyroSensitivity,
    virtualInputRef,
  });

  const mobileArrowsShown =
    mobileControlsActive && shouldShowArrowFallback(mobileSettings.steerMode, gyroStatus);

  virtualInputRef.current.mobileActive = mobileControlsActive;
  virtualInputRef.current.useArrows = mobileArrowsShown;

  const handleToggleAbs = useCallback(() => {
    setVehicleSetup((prev) => ({
      ...prev,
      aids: { ...prev.aids, abs: cycleAidLevel(prev.aids.abs) },
    }));
  }, []);

  const handleToggleTcs = useCallback(() => {
    setVehicleSetup((prev) => ({
      ...prev,
      aids: { ...prev.aids, tcs: cycleAidLevel(prev.aids.tcs) },
    }));
  }, []);

  const handleToggleEsp = useCallback(() => {
    setVehicleSetup((prev) => ({
      ...prev,
      aids: { ...prev.aids, esp: cycleAidLevel(prev.aids.esp) },
    }));
  }, []);

  const handleChangeLevel = useCallback((type: SurfaceType, level: SurfaceLevel) => {
    setSurfaceConfig((prev) => ({
      ...prev,
      levels: {
        ...prev.levels,
        [type]: level,
      },
    }));
  }, []);

  const handleToggleGlobalOverride = useCallback((type: SurfaceType | null) => {
    setSurfaceConfig((prev) => ({
      ...prev,
      globalOverride: type,
    }));
  }, []);

  // Mode transitions
  const handleOpenEditor = useCallback(() => {
    setActiveRealWorldTrack(null);
    setRealTrackNav(null);
    setFreeRoamTarget(null);
    setFreeRoamOrigin(null);
    setActiveStudioView('none');
    setSimPaused(false);
    setEnvOpen(false);
    setAppMode('track_editor');
  }, []);

  const handleSaveCustomVehicle = useCallback(
    (name: string): string => {
      const { saved, list } = saveCustomVehicleToStorage(name, vehicleSetup);
      setSavedVehicles(list);
      return saved.name;
    },
    [vehicleSetup]
  );

  const handleImportCustomVehicle = useCallback(
    (name: string, importedSetup: VehicleSetup): string => {
      const { saved, list } = saveCustomVehicleToStorage(name, importedSetup);
      setSavedVehicles(list);
      setVehicleSetup({
        ...saved.setup,
        dimensions: { ...saved.setup.dimensions },
        bodyShape: { ...saved.setup.bodyShape },
        suspension: { ...saved.setup.suspension },
        brakes: { ...saved.setup.brakes },
        aids: { ...saved.setup.aids },
      });
      setRepairSignal((n) => n + 1);
      return saved.name;
    },
    []
  );

  const handleChangeVehicleSetup = useCallback((next: VehicleSetup) => {
    setVehicleSetup(next);
    setRepairSignal((n) => n + 1);
  }, []);

  const handleLoadCustomVehicle = useCallback((saved: SavedCustomVehicle) => {
    setVehicleSetup({
      ...saved.setup,
      dimensions: { ...saved.setup.dimensions },
      bodyShape: { ...saved.setup.bodyShape },
      suspension: { ...saved.setup.suspension },
      brakes: { ...saved.setup.brakes },
      aids: { ...saved.setup.aids },
    });
    setRepairSignal((n) => n + 1);
  }, []);

  const handleDeleteCustomVehicle = useCallback((id: string) => {
    const updated = deleteCustomVehicleFromStorage(id);
    setSavedVehicles(updated);
  }, []);

  const handleDriveCustomTrack = useCallback(() => {
    if (customTrack.blocks.length === 0) {
      setEditorStatusBanner('Aggiungi almeno un blocco (es. Partenza) prima di guidare.');
      return;
    }
    setActiveRealWorldTrack(null);
    setRealTrackNav(null);
    setFreeRoamTarget(null);
    setFreeRoamOrigin(null);
    setPauseMenuOpen(false);
    setSimPaused(false);
    setActiveStudioView('none');
    setEnvOpen(false);
    setLapBanner(null);
    setGhostMode('absolute');
    setCameraMode('cockpit');
    setAppMode('track_drive');
    setRaceSessionNonce((n) => n + 1);
  }, [customTrack.blocks.length]);

  const executeReturnToProvingGround = useCallback(() => {
    setActiveRealWorldTrack(null);
    setRealTrackNav(null);
    setFreeRoamTarget(null);
    setFreeRoamOrigin(null);
    setPauseMenuOpen(false);
    setSimPaused(false);
    setActiveStudioView('none');
    setEnvOpen(false);
    setLapBanner(null);
    setAppMode('proving_ground');
  }, []);

  // Editor actions
  const pushHistory = useCallback((snapshot: CustomTrack) => {
    setTrackHistory((hist) => [...hist.slice(-39), cloneTrack(snapshot)]);
  }, []);

  const handleEditorRotate = useCallback(() => {
    setEditorFreeYawDeg((prev) => (prev + 45) % 360);
  }, []);

  const handleEditorMirror = useCallback(() => {
    setEditorMirror((prev) => !prev);
  }, []);

  const handleEditorElevationDelta = useCallback((delta: number) => {
    const minSteps = Math.round(MIN_TRACK_ELEVATION_M / ELEVATION_STEP_M);
    const maxSteps = Math.round(MAX_TRACK_ELEVATION_M / ELEVATION_STEP_M);
    setEditorElevation((prev) => Math.max(minSteps, Math.min(maxSteps, prev + delta)));
  }, []);

  const handleEditorZoomDelta = useCallback((delta: number) => {
    setEditorZoomSignal((prev) => ({ nonce: prev.nonce + 1, delta }));
  }, []);

  const pushFreeDrawUndo = useCallback((nodes: FreeDrawNode[], closed: boolean) => {
    setFreeDrawUndoStack((hist) => [
      ...hist.slice(-29),
      { nodes: nodes.map((n) => ({ ...n })), closed },
    ]);
  }, []);

  const handleChangeEditorTab = useCallback(
    (tab: EditorTab) => {
      setEditorTab((prevTab) => {
        if (tab === 'freedraw' && prevTab !== 'freedraw') {
          setFreeDrawIsTopView(true);
          setEditorPitchSignal((p) => ({ nonce: p.nonce + 1, pitch: 1.48 }));
        } else if (tab !== 'freedraw' && prevTab === 'freedraw') {
          setEditorPitchSignal((p) => ({ nonce: p.nonce + 1, pitch: 0.88 }));
        }
        return tab;
      });
    },
    []
  );

  const handleToggleFreeDrawTopView = useCallback(() => {
    setFreeDrawIsTopView((prev) => {
      const next = !prev;
      setEditorPitchSignal((p) => ({ nonce: p.nonce + 1, pitch: next ? 1.48 : 0.86 }));
      return next;
    });
  }, []);

  const handleToggleFollowTerrain = useCallback(() => {
    setEditorFollowTerrain((prev) => {
      const next = !prev;
      setEditorStatusBanner(
        next
          ? 'Quota Strada: Segui Paesaggio attivo (la strada segue colline e valli; alza i nodi per i ponti).'
          : 'Quota Strada: Piana / Fissa (quota Y assoluta costante).'
      );
      return next;
    });
  }, []);

  const handleFreeDrawAddNode = useCallback(
    (x: number, y: number, z: number) => {
      const clampedY = clampTrackElevationM(y);
      const isManual = !editorFollowTerrain || freeDrawDefaultY !== 0;
      const id = `fd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      setFreeDrawNodes((prev) => {
        pushFreeDrawUndo(prev, freeDrawClosed);
        const next = [...prev, { id, x, y: clampedY, z, manualY: isManual }];
        const yStr = clampedY > 0 ? `+${clampedY.toFixed(0)}m` : `${clampedY.toFixed(0)}m`;
        setEditorStatusBanner(
          `Nodo #${next.length} posato a (${Math.round(x)}, ${Math.round(z)})${
            Math.abs(clampedY) >= 0.5 ? ` · Quota ${yStr}` : ''
          }.`
        );
        return next;
      });
      setFreeDrawSelectedNodeId(id);
    },
    [editorFollowTerrain, freeDrawClosed, freeDrawDefaultY, pushFreeDrawUndo]
  );

  const handleFreeDrawMoveNode = useCallback(
    (nodeId: string, x: number, z: number, recordUndo: boolean) => {
      setFreeDrawNodes((prev) => {
        if (recordUndo) {
          pushFreeDrawUndo(prev, freeDrawClosed);
        }
        return prev.map((n) => {
          if (n.id !== nodeId) return n;
          const nextY =
            editorFollowTerrain && !n.manualY
              ? clampTrackElevationM(
                  Math.round(getNaturalTrackTerrainHeightAt(customTrack, x, z) * 10) / 10
                )
              : n.y;
          return { ...n, x, z, y: nextY };
        });
      });
    },
    [customTrack, editorFollowTerrain, freeDrawClosed, pushFreeDrawUndo]
  );

  const handleFreeDrawDeleteNode = useCallback(
    (nodeId: string) => {
      setFreeDrawNodes((prev) => {
        if (!prev.some((n) => n.id === nodeId)) return prev;
        pushFreeDrawUndo(prev, freeDrawClosed);
        const next = prev.filter((n) => n.id !== nodeId);
        if (next.length < 3) {
          setFreeDrawClosed(false);
        }
        setFreeDrawSelectedNodeId((sel) => (sel === nodeId ? null : sel));
        setEditorStatusBanner('Nodo rimosso dalla curva.');
        return next;
      });
    },
    [freeDrawClosed, pushFreeDrawUndo]
  );

  const handleFreeDrawNodeElevationDelta = useCallback(
    (nodeId: string, deltaM: number) => {
      setFreeDrawNodes((prev) => {
        const target = prev.find((n) => n.id === nodeId);
        if (!target) return prev;
        const nextY = clampTrackElevationM(target.y + deltaM);
        if (nextY === target.y && target.manualY) return prev;
        pushFreeDrawUndo(prev, freeDrawClosed);
        const yStr = nextY > 0 ? `+${nextY.toFixed(0)}m` : `${nextY.toFixed(0)}m`;
        setEditorStatusBanner(`Quota nodo aggiornata a ${yStr} (Ponte/Manuale).`);
        return prev.map((n) => (n.id === nodeId ? { ...n, y: nextY, manualY: true } : n));
      });
    },
    [freeDrawClosed, pushFreeDrawUndo]
  );

  const handleFreeDrawResetNodeToGround = useCallback(
    (nodeId: string) => {
      setFreeDrawNodes((prev) => {
        const target = prev.find((n) => n.id === nodeId);
        if (!target) return prev;
        pushFreeDrawUndo(prev, freeDrawClosed);
        const groundY = clampTrackElevationM(
          Math.round(getNaturalTrackTerrainHeightAt(customTrack, target.x, target.z) * 10) / 10
        );
        const yStr = groundY > 0 ? `+${groundY.toFixed(1)}m` : `${groundY.toFixed(1)}m`;
        setEditorStatusBanner(`Nodo ancorato al terreno naturale (${yStr}).`);
        return prev.map((n) => (n.id === nodeId ? { ...n, y: groundY, manualY: false } : n));
      });
    },
    [customTrack, freeDrawClosed, pushFreeDrawUndo]
  );

  const handleFreeDrawDefaultElevationDelta = useCallback((deltaM: number) => {
    setFreeDrawDefaultY((prev) => clampTrackElevationM(prev + deltaM));
  }, []);

  const handleFreeDrawCloseLoop = useCallback(() => {
    if (freeDrawNodes.length < 3 || freeDrawClosed) return;
    pushFreeDrawUndo(freeDrawNodes, freeDrawClosed);
    setFreeDrawClosed(true);
    setEditorStatusBanner(
      'Anello spline chiuso: regola i nodi o premi "Genera Tracciato".'
    );
  }, [freeDrawNodes, freeDrawClosed, pushFreeDrawUndo]);

  const handleFreeDrawUndoNode = useCallback(() => {
    setFreeDrawUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const last = hist[hist.length - 1];
      setFreeDrawNodes(last.nodes);
      setFreeDrawClosed(last.closed);
      setFreeDrawSelectedNodeId(null);
      setEditorStatusBanner('Ultima modifica al disegno annullata.');
      return hist.slice(0, -1);
    });
  }, []);

  const handleFreeDrawClear = useCallback(() => {
    if (freeDrawNodes.length === 0) return;
    pushFreeDrawUndo(freeDrawNodes, freeDrawClosed);
    setFreeDrawNodes([]);
    setFreeDrawClosed(false);
    setFreeDrawSelectedNodeId(null);
    setEditorStatusBanner('Disegno vettoriale svuotato.');
  }, [freeDrawNodes, freeDrawClosed, pushFreeDrawUndo]);

  const handleFreeDrawCommitStroke = useCallback(
    (points: Array<{ x: number; y: number; z: number }>) => {
      const simplified = simplifyAndSmoothFreehandStroke(points);
      if (simplified.nodes.length < 2) {
        setEditorStatusBanner(
          'Tratto troppo corto: disegna un percorso più ampio sul terreno.'
        );
        return;
      }
      const isManual = !editorFollowTerrain || freeDrawDefaultY !== 0;
      const stampedNodes = simplified.nodes.map((n) => ({
        ...n,
        manualY: isManual,
      }));
      pushFreeDrawUndo(freeDrawNodes, freeDrawClosed);
      setFreeDrawNodes(stampedNodes);
      setFreeDrawClosed(simplified.closed);
      setFreeDrawSelectedNodeId(stampedNodes[0]?.id ?? null);
      setEditorStatusBanner(
        `Mano libera lisciata in ${stampedNodes.length} nodi${
          simplified.closed ? ' (anello chiuso automaticamente)' : ''
        }. Trascina i nodi o premi "Genera Tracciato".`
      );
    },
    [editorFollowTerrain, freeDrawDefaultY, freeDrawNodes, freeDrawClosed, pushFreeDrawUndo]
  );

  const handleFreeDrawGenerateTrack = useCallback(() => {
    const blocks = convertSplineToTrackBlocks({
      nodes: freeDrawNodes,
      closed: freeDrawClosed,
      surfaceType: brushSurface,
      surfaceLevel: brushLevel,
      roadWidthM: editorBlockWidth,
      barrierOverride: editorBarrierOverride,
      followTerrain: editorFollowTerrain
        ? {
            enabled: true,
            sampleNaturalY: (x, z) => getNaturalTrackTerrainHeightAt(customTrack, x, z),
            smoothRadiusM: 10,
          }
        : undefined,
    });
    if (blocks.length === 0) {
      setEditorStatusBanner(
        'Servono almeno 2 nodi (o 3 per anello chiuso) ben distanziati per generare il tracciato.'
      );
      return;
    }
    setCustomTrack((prev) => {
      pushHistory(prev);
      return {
        ...prev,
        roadWidthM: editorBlockWidth,
        updatedAt: Date.now(),
        blocks,
      };
    });
    setEditorTab('blocks');
    setEditorTool('paint');
    setEditorPitchSignal((p) => ({ nonce: p.nonce + 1, pitch: 0.9 }));
    setEditorStatusBanner(
      `Tracciato generato (${blocks.length} segmenti liberi)! Clicca qualsiasi segmento col Pennello per modificarne superficie, larghezza o barriere.`
    );
  }, [
    customTrack,
    editorFollowTerrain,
    freeDrawNodes,
    freeDrawClosed,
    brushSurface,
    brushLevel,
    editorBlockWidth,
    editorBarrierOverride,
    pushHistory,
  ]);

  const handleEditorUndo = useCallback(() => {
    if (editorTab === 'freedraw' && freeDrawUndoStack.length > 0) {
      handleFreeDrawUndoNode();
      return;
    }
    setTrackHistory((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setCustomTrack(cloneTrack(previous));
      setEditorStatusBanner('Ultima modifica annullata.');
      return hist.slice(0, -1);
    });
  }, [editorTab, freeDrawUndoStack.length, handleFreeDrawUndoNode]);

  const handleEditorDeleteLast = useCallback(() => {
    setCustomTrack((prev) => {
      if (prev.blocks.length === 0) return prev;
      pushHistory(prev);
      const nextBlocks = reconcileTrackPortConnections(prev.blocks.slice(0, -1));
      setEditorStatusBanner('Ultimo blocco eliminato.');
      return {
        ...prev,
        updatedAt: Date.now(),
        blocks: nextBlocks,
      };
    });
  }, [pushHistory]);

  const handleSelectBiome = useCallback(
    (biome: TrackBiome) => {
      setCustomTrack((prev) => {
        if ((prev.biome ?? 'green_plains') === biome) return prev;
        pushHistory(prev);
        return {
          ...prev,
          biome,
          updatedAt: Date.now(),
        };
      });
      setEditorStatusBanner(`Scenario bioma impostato: ${BIOME_CATALOG[biome].label}.`);
    },
    [pushHistory]
  );

  const handleSelectTerrainProfile = useCallback(
    (profile: TrackTerrainProfile) => {
      const nextTrackPreview: CustomTrack = {
        ...customTrack,
        terrainProfile: profile,
        terrainSeed: sanitizeTerrainSeed(customTrack.terrainSeed),
      };
      let liftedTrackM = 0;
      setCustomTrack((prev) => {
        if ((prev.terrainProfile ?? 'flat') === profile) return prev;
        pushHistory(prev);
        let nextTrack: CustomTrack = {
          ...prev,
          terrainProfile: profile,
          terrainSeed: sanitizeTerrainSeed(prev.terrainSeed),
          updatedAt: Date.now(),
        };
        if (profile === 'flat') {
          const lifted = liftTrackAboveFlatGround(nextTrack);
          nextTrack = lifted.track;
          liftedTrackM = lifted.shiftedY;
        }
        return nextTrack;
      });
      if (profile !== 'flat') {
        setEditorFollowTerrain(true);
      }
      setFreeDrawNodes((prev) => {
        const minManualY = prev.reduce(
          (minY, n) => (n.manualY ? Math.min(minY, n.y) : minY),
          0
        );
        const manualLift = profile === 'flat' && minManualY < 0 ? -minManualY : 0;
        return prev.map((n) =>
          n.manualY
            ? manualLift > 0
              ? { ...n, y: clampTrackElevationM(n.y + manualLift) }
              : n
            : {
                ...n,
                y: clampTrackElevationM(
                  Math.round(getNaturalTrackTerrainHeightAt(nextTrackPreview, n.x, n.z) * 10) /
                    10
                ),
              }
        );
      });
      setEditorStatusBanner(
        profile === 'flat' && liftedTrackM > 0.05
          ? `Profilo terreno impostato: ${TRACK_TERRAIN_PROFILE_CATALOG[profile].label} (tracciato sollevato di +${liftedTrackM.toFixed(1)}m per evitare tratti sotto terra).`
          : `Profilo terreno impostato: ${TRACK_TERRAIN_PROFILE_CATALOG[profile].label}.`
      );
    },
    [customTrack, pushHistory]
  );

  const handleChangeTerrainSeed = useCallback(
    (seed: number) => {
      const safeSeed = sanitizeTerrainSeed(seed);
      const nextTrackPreview: CustomTrack = {
        ...customTrack,
        terrainSeed: safeSeed,
      };
      setCustomTrack((prev) => {
        if (sanitizeTerrainSeed(prev.terrainSeed) === safeSeed) return prev;
        return {
          ...prev,
          terrainSeed: safeSeed,
          updatedAt: Date.now(),
        };
      });
      setFreeDrawNodes((prev) =>
        prev.map((n) =>
          n.manualY
            ? n
            : {
                ...n,
                y: clampTrackElevationM(
                  Math.round(getNaturalTrackTerrainHeightAt(nextTrackPreview, n.x, n.z) * 10) /
                    10
                ),
              }
        )
      );
    },
    [customTrack]
  );

  const handleSelectSceneryType = useCallback((type: SceneryItemType) => {
    const spec = SCENERY_CATALOG[type];
    setEditorSceneryType(type);
    setEditorSceneryScale((prev) =>
      Math.max(spec.minScale, Math.min(spec.maxScale, prev))
    );
  }, []);

  const handleDeleteLastScenery = useCallback(() => {
    setCustomTrack((prev) => {
      const current = prev.scenery ?? [];
      if (current.length === 0) return prev;
      pushHistory(prev);
      setEditorStatusBanner('Ultimo oggetto paesaggio rimosso.');
      return {
        ...prev,
        updatedAt: Date.now(),
        scenery: current.slice(0, -1),
      };
    });
  }, [pushHistory]);

  const handleEditorCloseLoop = useCallback(() => {
    setCustomTrack((prev) => {
      const res = autoCloseTrackLoop(prev.blocks);
      setEditorStatusBanner(res.message);
      if (!res.ok || res.newBlocks.length === 0) {
        return prev;
      }
      pushHistory(prev);
      const nextBlocks = reconcileTrackPortConnections([
        ...prev.blocks,
        ...res.newBlocks,
      ]);
      return {
        ...prev,
        updatedAt: Date.now(),
        blocks: nextBlocks,
      };
    });
  }, [pushHistory]);

  const handleSelectBarrierMode = useCallback(
    (mode: TrackBarrierMode) => {
      setCustomTrack((prev) => {
        if ((prev.barrierMode ?? 'circuit') === mode) return prev;
        pushHistory(prev);
        return {
          ...prev,
          barrierMode: mode,
          updatedAt: Date.now(),
        };
      });
      setEditorStatusBanner(
        `Protezioni impostate: ${BARRIER_MODE_CATALOG[mode].label}.`
      );
    },
    [pushHistory]
  );

  const handleResetAllBlockBarriersAuto = useCallback(() => {
    setCustomTrack((prev) => {
      pushHistory(prev);
      return {
        ...prev,
        updatedAt: Date.now(),
        blocks: prev.blocks.map((b) => ({
          ...b,
          hasCurbs: true,
          barrierOverride: 'auto',
        })),
      };
    });
    setEditorBarrierOverride('auto');
    setEditorStatusBanner(
      'Tutti i blocchi impostati su protezioni automatiche del tracciato.'
    );
  }, [pushHistory]);

  const handleApplyWidthToAll = useCallback(
    (width: RoadWidthOption) => {
      setCustomTrack((prev) => {
        pushHistory(prev);
        const updated = prev.blocks.map((b) => ({
          ...b,
          roadWidthM: width,
          entryWidthM: width,
        }));
        return {
          ...prev,
          roadWidthM: width,
          updatedAt: Date.now(),
          blocks: reconcileTrackPortConnections(updated),
        };
      });
      setEditorStatusBanner(`Tutta la pista impostata a larghezza ${width}m.`);
    },
    [pushHistory]
  );

  const commitPlacedBlock = useCallback(
    (
      prev: CustomTrack,
      entryX: number,
      entryY: number,
      entryZ: number,
      entryYawRad: number,
      entryWidthM: RoadWidthOption,
      preserveEntryY = false
    ): CustomTrack => {
      pushHistory(prev);
      const rawBlock: TrackBlock = {
        id: `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        type: editorBlockType,
        entryX,
        entryY: clampTrackElevationM(entryY),
        entryZ,
        entryYawRad,
        mirror: editorMirror,
        roadWidthM: editorBlockWidth,
        entryWidthM,
        surfaceType: brushSurface,
        surfaceLevel: brushLevel,
        hasCurbs: editorBarrierOverride !== 'off',
        ...(editorBarrierOverride !== 'auto'
          ? { barrierOverride: editorBarrierOverride }
          : {}),
      };

      const newBlock =
        editorFollowTerrain && editorElevation === 0
          ? conformBlockToTerrain(prev, rawBlock, { preserveEntryY })
          : rawBlock;

      const normalizedBlocks =
        editorBlockType === 'start'
          ? prev.blocks.map((b) =>
              b.type === 'start' || b.isStart
                ? {
                    ...b,
                    type: b.type === 'start' ? ('straight' as const) : b.type,
                    isStart: undefined,
                  }
                : b
            )
          : prev.blocks;

      const reconciled = reconcileTrackPortConnections([...normalizedBlocks, newBlock]);
      return {
        ...prev,
        updatedAt: Date.now(),
        blocks: reconciled,
      };
    },
    [
      pushHistory,
      editorBlockType,
      editorMirror,
      editorBlockWidth,
      brushSurface,
      brushLevel,
      editorBarrierOverride,
      editorFollowTerrain,
      editorElevation,
    ]
  );

  const handleEditorQuickAttach = useCallback(() => {
    setCustomTrack((prev) => {
      if (prev.blocks.length === 0) {
        const yawRad = (editorFreeYawDeg * Math.PI) / 180;
        const baseY = editorFollowTerrain ? getNaturalTrackTerrainHeightAt(prev, 0, 0) : 0;
        const elevM = clampTrackElevationM(baseY + editorElevation * ELEVATION_STEP_M);
        setEditorStatusBanner(
          editorBlockType === 'start'
            ? 'Blocco Partenza posizionato! Ora seleziona rettilinei, curve o salite per continuare.'
            : 'Primo blocco posizionato.'
        );
        return commitPlacedBlock(prev, 0, elevM, 0, yawRad, editorBlockWidth);
      }

      const open = getOpenTrackPorts(prev.blocks);
      const lastBlock = prev.blocks[prev.blocks.length - 1];
      const targetPort =
        (lastBlock && open.openExits.find((p) => p.blockId === lastBlock.id)) ||
        open.openExits[open.openExits.length - 1];

      if (!targetPort) {
        setEditorStatusBanner('Nessun giunto di uscita aperto (il circuito è già chiuso).');
        return prev;
      }

      const snap = computeSnappedPlacement(targetPort, {
        type: editorBlockType,
        mirror: editorMirror,
        roadWidthM: editorBlockWidth,
      });
      const yStr = snap.entryY > 0 ? `+${snap.entryY.toFixed(1)}m` : `${snap.entryY.toFixed(1)}m`;
      setEditorStatusBanner(
        `Agganciato a quota ${yStr} (${editorBlockWidth}m).`
      );
      return commitPlacedBlock(
        prev,
        snap.entryX,
        snap.entryY,
        snap.entryZ,
        snap.entryYawRad,
        snap.entryWidthM,
        true
      );
    });
  }, [
    commitPlacedBlock,
    editorBlockType,
    editorFollowTerrain,
    editorMirror,
    editorBlockWidth,
    editorFreeYawDeg,
    editorElevation,
  ]);

  const handleEditorAction = useCallback(
    (res: EditorPointerResolution, isRightClick: boolean) => {
      setCustomTrack((prev) => {
        if (editorTab === 'scenery') {
          if (isRightClick || editorTool === 'erase') {
            if (!res.hoveredSceneryId) return prev;
            const current = prev.scenery ?? [];
            const nextScenery = current.filter((s) => s.id !== res.hoveredSceneryId);
            if (nextScenery.length === current.length) return prev;
            pushHistory(prev);
            setEditorStatusBanner('Oggetto paesaggio rimosso.');
            return {
              ...prev,
              updatedAt: Date.now(),
              scenery: nextScenery,
            };
          }

          if (!res.placement || !res.placement.isValid) {
            setEditorStatusBanner(
              `Posiziona alberi, edifici e laghi fuori dalla carreggiata (entro ±${TRACK_WORLD_LIMIT_M}m).`
            );
            return prev;
          }

          pushHistory(prev);
          const newItem: TrackSceneryItem = {
            id: `sc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            type: editorSceneryType,
            x: res.placement.entryX,
            z: res.placement.entryZ,
            yawRad: res.placement.entryYawRad,
            scale: editorSceneryScale,
          };
          setEditorStatusBanner(
            `Posizionato: ${SCENERY_CATALOG[editorSceneryType].label}.`
          );
          return {
            ...prev,
            updatedAt: Date.now(),
            scenery: [...(prev.scenery ?? []), newItem],
          };
        }

        if (isRightClick || editorTool === 'erase') {
          if (!res.hoveredBlockId) return prev;
          pushHistory(prev);
          setEditorStatusBanner('Blocco rimosso.');
          return {
            ...prev,
            updatedAt: Date.now(),
            blocks: reconcileTrackPortConnections(
              prev.blocks.filter((b) => b.id !== res.hoveredBlockId)
            ),
          };
        }

        if (editorTool === 'paint') {
          if (!res.hoveredBlockId) {
            setEditorStatusBanner('Clicca direttamente sopra un blocco per verniciarlo.');
            return prev;
          }
          if (!paintAppliesSurface && !paintAppliesWidth && !paintAppliesBarrier) {
            setEditorStatusBanner(
              'Attiva almeno una proprietà nel Pennello (Superficie, Larghezza o Protezioni).'
            );
            return prev;
          }
          pushHistory(prev);
          const updated = prev.blocks.map((b) =>
            b.id === res.hoveredBlockId
              ? {
                  ...b,
                  surfaceType: paintAppliesSurface ? brushSurface : b.surfaceType,
                  surfaceLevel: paintAppliesSurface ? brushLevel : b.surfaceLevel,
                  roadWidthM: paintAppliesWidth ? editorBlockWidth : b.roadWidthM,
                  ...(paintAppliesBarrier
                    ? {
                        hasCurbs: editorBarrierOverride !== 'off',
                        barrierOverride: editorBarrierOverride,
                      }
                    : {}),
                }
              : b
          );
          const barrierLabel =
            editorBarrierOverride === 'circuit'
              ? 'Pista'
              : editorBarrierOverride === 'road'
                ? 'Strada'
                : editorBarrierOverride === 'off'
                  ? 'Aperta'
                  : 'Auto';
          const parts: string[] = [];
          if (paintAppliesSurface) {
            parts.push(`${SURFACE_CATALOG[brushSurface].label} Lv.${brushLevel}`);
          }
          if (paintAppliesWidth) {
            parts.push(`${editorBlockWidth}m`);
          }
          if (paintAppliesBarrier) {
            parts.push(`Tipo: ${barrierLabel}`);
          }
          setEditorStatusBanner(`Pennello applicato: ${parts.join(' · ')}`);
          return {
            ...prev,
            updatedAt: Date.now(),
            blocks: reconcileTrackPortConnections(updated),
          };
        }

        // Place tool
        if (!res.placement || !res.placement.isValid) {
          setEditorStatusBanner(
            `Posizione fuori dai limiti della mappa (±${TRACK_WORLD_LIMIT_M}m).`
          );
          return prev;
        }

        const p = res.placement;
        const yStr = p.entryY > 0 ? `+${p.entryY.toFixed(1)}m` : `${p.entryY.toFixed(1)}m`;
        setEditorStatusBanner(
          p.snappedPort
            ? `Aggancio magnetico a quota ${yStr}!`
            : `Blocco posizionato a quota ${yStr}.`
        );
        return commitPlacedBlock(
          prev,
          p.entryX,
          p.entryY,
          p.entryZ,
          p.entryYawRad,
          p.entryWidthM,
          Boolean(p.snappedPort)
        );
      });
    },
    [
      editorTab,
      editorTool,
      editorSceneryType,
      editorSceneryScale,
      pushHistory,
      paintAppliesSurface,
      brushSurface,
      brushLevel,
      paintAppliesWidth,
      paintAppliesBarrier,
      editorBarrierOverride,
      editorBlockWidth,
      commitPlacedBlock,
    ]
  );

  // Track Storage, Presets, Anti-Overwrite Smart Saves & JSON Import/Export
  const commitSaveTrack = useCallback(
    (forceNewCopy = false, overrideName?: string): CustomTrack => {
      const { trackToSave, reason } = resolveTrackSaveTarget({
        currentTrack: customTrack,
        baselineTrackId: savedBaseline.trackId,
        baselineName: savedBaseline.name,
        forceNewCopy,
        overrideName,
      });
      const updated = saveTrackToStorage(trackToSave);
      const savedCopy = updated.find((t) => t.id === trackToSave.id) ?? trackToSave;
      setCustomTrack(savedCopy);
      setSavedTracks(updated);
      setSavedBaseline({
        trackId: savedCopy.id,
        name: savedCopy.name,
        signature: computeTrackContentSignature(savedCopy),
      });

      if (reason === 'new_from_name_change') {
        setEditorStatusBanner(
          `Creato nuovo salvataggio "${savedCopy.name}" (l'originale "${savedBaseline.name}" è rimasto intatto).`
        );
      } else if (reason === 'save_as_copy') {
        setEditorStatusBanner(`Salvata nuova copia "${savedCopy.name}".`);
      } else {
        setEditorStatusBanner(
          `Pista "${savedCopy.name}" salvata (${savedCopy.blocks.length} blocchi).`
        );
      }
      return savedCopy;
    },
    [customTrack, savedBaseline]
  );

  const handleSaveTrack = useCallback(() => {
    commitSaveTrack(false);
  }, [commitSaveTrack]);

  const handleSaveTrackAs = useCallback(
    (newName: string) => {
      commitSaveTrack(true, newName);
    },
    [commitSaveTrack]
  );

  const handleRenameSavedTrack = useCallback(
    (id: string, newName: string) => {
      const { list, renamedTrack } = renameTrackInStorage(id, newName);
      setSavedTracks(list);
      if (!renamedTrack) return;

      if (customTrack.id === id) {
        const updatedCurrent: CustomTrack = {
          ...customTrack,
          name: renamedTrack.name,
          updatedAt: renamedTrack.updatedAt,
        };
        setCustomTrack(updatedCurrent);
        setSavedBaseline((prev) => ({
          ...prev,
          name: renamedTrack.name,
          signature: hasUnsavedChanges
            ? prev.signature
            : computeTrackContentSignature(updatedCurrent),
        }));
      }
      setEditorStatusBanner(`Pista rinominata in "${renamedTrack.name}" senza duplicati.`);
    },
    [customTrack, hasUnsavedChanges]
  );

  const guardEditorAction = useCallback(
    (label: string, action: () => void) => {
      if (appMode === 'track_editor' && simActive && hasUnsavedChanges) {
        setPendingEditorLeaveAction({ label, run: action });
        return;
      }
      action();
    },
    [appMode, simActive, hasUnsavedChanges]
  );

  const handleReturnToProvingGround = useCallback(() => {
    guardEditorAction('Tornare al Piazzale di Prova', executeReturnToProvingGround);
  }, [guardEditorAction, executeReturnToProvingGround]);

  const executeLoadTrack = useCallback(
    (track: CustomTrack) => {
      const cloned = cloneTrack(track);
      const isSaved = savedTracks.some((s) => s.id === cloned.id);
      setCustomTrack(cloned);
      setSavedBaseline({
        trackId: isSaved ? cloned.id : null,
        name: cloned.name,
        signature: computeTrackContentSignature(cloned),
      });
      setTrackHistory([]);
      setFreeDrawNodes([]);
      setFreeDrawClosed(false);
      setFreeDrawSelectedNodeId(null);
      setFreeDrawUndoStack([]);
      setEditorElevation(0);
      setGhostMode('absolute');
      setLapBanner(null);
      setEditorStatusBanner(`Caricata: ${cloned.name} (${cloned.blocks.length} blocchi).`);
    },
    [savedTracks]
  );

  const handleLoadTrack = useCallback(
    (track: CustomTrack) => {
      guardEditorAction(`Caricare "${track.name}"`, () => executeLoadTrack(track));
    },
    [guardEditorAction, executeLoadTrack]
  );

  const handleDeleteSavedTrack = useCallback(
    (id: string) => {
      const updated = deleteTrackFromStorage(id);
      setSavedTracks(updated);
      if (savedBaseline.trackId === id) {
        setSavedBaseline((prev) => ({ ...prev, trackId: null }));
      }
      setEditorStatusBanner('Pista eliminata dalla memoria del browser.');
    },
    [savedBaseline.trackId]
  );

  const executeNewEmptyTrack = useCallback(() => {
    const emptyTrack: CustomTrack = {
      id: `custom_${Date.now().toString(36)}`,
      name: 'Nuova Pista',
      updatedAt: Date.now(),
      roadWidthM: 13,
      biome: 'green_plains',
      terrainProfile: 'flat',
      terrainSeed: 1,
      barrierMode: 'circuit',
      blocks: [],
      scenery: [],
    };
    setCustomTrack(emptyTrack);
    setSavedBaseline({
      trackId: null,
      name: emptyTrack.name,
      signature: computeTrackContentSignature(emptyTrack),
    });
    setTrackHistory([]);
    setFreeDrawNodes([]);
    setFreeDrawClosed(false);
    setFreeDrawSelectedNodeId(null);
    setFreeDrawUndoStack([]);
    setEditorElevation(0);
    setEditorFreeYawDeg(0);
    setEditorMirror(false);
    setEditorBarrierOverride('auto');
    setEditorTab('scenery');
    setEditorTool('place');
    setEditorBlockType('start');
    setEditorContinueFromLast(true);
    setGhostMode('absolute');
    setLapBanner(null);
    setEditorStatusBanner(
      'Nuova Base Pulita pronta: Step 1 · scegli Bioma e Terreno, poi passa a Blocchi o Disegno.'
    );
  }, []);

  const handleNewEmptyTrack = useCallback(() => {
    guardEditorAction(
      'Svuotare tutto e ripartire da una Nuova Base Pulita',
      executeNewEmptyTrack
    );
  }, [guardEditorAction, executeNewEmptyTrack]);

  const handleExportTrack = useCallback(() => {
    const json = exportTrackToJson(customTrack);
    const slug = (customTrack.name || 'pista')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'pista';
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setEditorStatusBanner(`Esportato file ${slug}.json`);
  }, [customTrack]);

  const handleImportJsonText = useCallback(
    (
      json: string,
      options?: { fromMenu?: boolean }
    ): { ok: boolean; track?: CustomTrack; error?: string } => {
      const res = parseTrackFromJson(json);
      if (!res.ok || !res.track) {
        const errMsg = res.error ?? "Errore durante l'importazione del file JSON.";
        setEditorStatusBanner(errMsg);
        return { ok: false, error: errMsg };
      }
      const existingNames = savedTracks.map((t) => t.name);
      const uniqueName = buildProgressiveVehicleName(res.track.name, existingNames);
      const renamedForDuplicate = uniqueName !== res.track.name;
      const imported: CustomTrack = {
        ...res.track,
        id: generateCustomTrackId(),
        name: uniqueName,
        updatedAt: Date.now(),
      };
      const suggestedWeather = res.weatherSuggestion ?? imported.weatherSuggestion ?? null;

      const applyImport = () => {
        const updatedList = saveTrackToStorage(imported);
        const savedCopy = updatedList.find((t) => t.id === imported.id) ?? imported;
        const stats = computeTrackStats(savedCopy);
        setSavedTracks(updatedList);
        setCustomTrack(savedCopy);
        setSavedBaseline({
          trackId: savedCopy.id,
          name: savedCopy.name,
          signature: computeTrackContentSignature(savedCopy),
        });
        setTrackHistory([]);
        setFreeDrawNodes([]);
        setFreeDrawClosed(false);
        setFreeDrawSelectedNodeId(null);
        setFreeDrawUndoStack([]);
        setEditorElevation(0);
        setGhostMode('absolute');
        setLapBanner(null);
        setEditorStatusBanner(
          renamedForDuplicate
            ? `Nome già presente: importata come "${savedCopy.name}" (${savedCopy.blocks.length} segmenti · ${stats.totalLengthKm.toFixed(2)} km).`
            : `Importata e salvata "${savedCopy.name}" (${savedCopy.blocks.length} segmenti · ${stats.totalLengthKm.toFixed(2)} km).`
        );
        if (suggestedWeather) {
          setPendingWeatherSuggestion(suggestedWeather);
        }
      };

      if (options?.fromMenu) {
        applyImport();
      } else {
        guardEditorAction(`Importare "${imported.name}"`, applyImport);
      }
      return { ok: true, track: imported };
    },
    [guardEditorAction, savedTracks]
  );

  const isEditorMode = appMode === 'track_editor';
  const isCustomDriveMode = appMode === 'track_drive';
  const isTimeAttackMode = appMode === 'time_attack';
  const isAcademyMode = appMode === 'academy';
  const isRealWorldDriveMode = appMode === 'real_world_drive';
  const isFreeRoamMode = appMode === 'free_roam';
  const currentStreetName = useMemo(() => {
    if (!simActive) return null;
    if (isFreeRoamMode) {
      return freeRoamGpsSnapshot?.currentStreetName ?? freeRoamTarget?.label ?? null;
    }
    if (isUsingRealWorldTrack) {
      return realTrackNav?.streetName ?? null;
    }
    if (appMode === 'proving_ground' && connectedTestTrackActive) {
      return findTrackStreetNameAt(
        PRESET_CONNECTED_TEST_TRACK,
        telemetry.posX,
        telemetry.posZ
      );
    }
    if (appMode !== 'track_drive' && appMode !== 'time_attack') {
      return null;
    }
    return findTrackStreetNameAt(customTrack, telemetry.posX, telemetry.posZ);
  }, [
    simActive,
    isFreeRoamMode,
    freeRoamGpsSnapshot,
    freeRoamTarget,
    isUsingRealWorldTrack,
    realTrackNav,
    appMode,
    connectedTestTrackActive,
    customTrack,
    telemetry.posX,
    telemetry.posZ,
  ]);
  const bestLapSecForTrack =
    currentTrackDualRecords.absoluteRecord?.bestLapSec ??
    findRecordForTrackLayout(timeAttackRecords, activeTimingTrackId, currentTrackLayoutHash)
      ?.bestLapSec ??
    null;
  const bestSetupLapSecForTrack = currentTrackDualRecords.setupRecord?.bestLapSec ?? null;
  const activeAcademyLesson = getLessonById(academyLessonId);

  const leaderboardModalTrack = leaderboardTrackTarget;
  const leaderboardModalHash = leaderboardModalTrack
    ? 'realWorldLayoutHash' in leaderboardModalTrack &&
      typeof leaderboardModalTrack.realWorldLayoutHash === 'string'
      ? leaderboardModalTrack.realWorldLayoutHash
      : computeTrackLayoutHash(leaderboardModalTrack)
    : '';
  const leaderboardModalDual = leaderboardModalTrack
    ? getTrackDualRecords(
        leaderboardEntries,
        leaderboardModalTrack.id,
        leaderboardModalHash,
        activeSetupSignature
      )
    : null;
  const leaderboardModalAbGhostId = leaderboardModalTrack
    ? abGhostPointers[getTrackTimingKey(leaderboardModalTrack.id, leaderboardModalHash)] ?? null
    : null;
  const leaderboardModalArchivedCount = leaderboardModalTrack
    ? countArchivedRecordsForTrack(
        timeAttackRecords,
        leaderboardModalTrack.id,
        leaderboardModalHash
      )
    : 0;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0e14]">
      <SimulationCanvas
        simActive={simActive}
        suspendLoop={activeStudioView !== 'none' || realMapOpen || freeRoamPickerOpen}
        paused={pauseMenuOpen || simPaused}
        appMode={appMode}
        graphicStyle={graphicStyle}
        showroomOrbit={false}
        cameraMode={cameraMode}
        audioMuted={audioMuted}
        audioMixerSettings={audioMixer}
        surfaceConfig={surfaceConfig}
        vehicleSetup={vehicleSetup}
        environmentConfig={environmentConfig}
        customTrack={customTrack}
        editorState={{
          editorTab,
          tool: editorTool,
          blockType: editorBlockType,
          sceneryType: editorSceneryType,
          sceneryScale: editorSceneryScale,
          mirror: editorMirror,
          freeYawRad: (editorFreeYawDeg * Math.PI) / 180,
          freeElevationM: editorElevation * ELEVATION_STEP_M,
          followTerrain: editorFollowTerrain,
          blockWidthM: editorBlockWidth,
          hasCurbs: editorBarrierOverride !== 'off',
          barrierOverride: editorBarrierOverride,
          continueFromLast: editorContinueFromLast,
        }}
        freeDrawState={{
          subTool: freeDrawSubTool,
          nodes: freeDrawNodes,
          closed: freeDrawClosed,
          selectedNodeId: freeDrawSelectedNodeId,
          defaultNodeY: freeDrawDefaultY,
          previewWidthM: editorBlockWidth,
        }}
        wiperMode={wiperMode}
        headlightsOn={headlightsOn}
        damageEnabled={damageEnabled}
        resetSignal={resetSignal}
        rightSignal={rightSignal}
        clearTireMarksSignal={clearTireMarksSignal}
        refuelSignal={refuelSignal}
        repairSignal={repairSignal}
        editorZoomSignal={editorZoomSignal}
        editorPitchSignal={editorPitchSignal}
        timeAttackLaunchState={timeAttackLaunchState}
        raceSessionNonce={raceSessionNonce}
        activeGhost={resolvedTrackGhosts.activeGhost}
        absoluteGhost={resolvedTrackGhosts.absoluteGhost}
        setupGhost={resolvedTrackGhosts.setupGhost}
        ghostVisible={ghostMode !== 'off'}
        bestLapSecForTrack={bestLapSecForTrack}
        saveGhostSignal={saveGhostSignal}
        academyConfig={academyConfig}
        academyFinishSignal={academyFinishSignal}
        realWorldTrack={activeRealWorldTrack}
        freeRoamTarget={freeRoamTarget}
        freeRoamRepositionSignal={freeRoamRepositionSignal}
        freeRoamTeleportTarget={freeRoamTeleportTarget}
        roadImperfections={roadImperfections}
        showPoiSigns={showPoiSigns}
        virtualInputRef={virtualInputRef}
        onTelemetry={setTelemetry}
        onAvgConsumption={setAvgConsumptionPer100Km}
        onRaceLiveState={setRaceLiveState}
        onLapCompleted={handleLapCompleted}
        onManualGhostSaved={handleManualGhostSaved}
        onAcademyState={setAcademyRuntime}
        onAcademyCompleted={handleAcademyCompleted}
        onRealTrackNavUpdate={setRealTrackNav}
        onFreeRoamWorldUpdate={handleFreeRoamWorldUpdate}
        onFreeRoamOriginChange={setFreeRoamOrigin}
        onNightRecommendChange={handleNightRecommendChange}
        onToggleCamera={handleToggleCamera}
        onResetVehicle={handleResetVehicle}
        onRightVehicle={handleRightVehicle}
        onToggleHud={handleToggleHud}
        onToggleMute={handleToggleMute}
        onToggleGarage={handleToggleGarage}
        onToggleEnvironment={handleToggleEnvironment}
        onCycleWipers={handleCycleWipers}
        onToggleHeadlights={handleToggleHeadlights}
        onToggleAbs={handleToggleAbs}
        onToggleTcs={handleToggleTcs}
        onToggleEsp={handleToggleEsp}
        onTogglePause={handleToggleSimPause}
        onCycleShiftMode={handleCycleShiftMode}
        wheelConfig={wheelConfig}
        onRequestManualShift={handleRequestManualShift}
        onGamepadStatusChange={setGamepadStatus}
        onWheelStatusChange={setWheelStatus}
        onConnectedTestTrackActiveChange={setConnectedTestTrackActive}
        onEditorAction={handleEditorAction}
        onEditorRotate={handleEditorRotate}
        onEditorMirror={handleEditorMirror}
        onEditorUndo={handleEditorUndo}
        onEditorDeleteLast={handleEditorDeleteLast}
        onEditorQuickAttach={handleEditorQuickAttach}
        onEditorElevationDelta={handleEditorElevationDelta}
        onEditorHoverChange={setHoverStatus}
        onFreeDrawAddNode={handleFreeDrawAddNode}
        onFreeDrawSelectNode={setFreeDrawSelectedNodeId}
        onFreeDrawMoveNode={handleFreeDrawMoveNode}
        onFreeDrawDeleteNode={handleFreeDrawDeleteNode}
        onFreeDrawCommitStroke={handleFreeDrawCommitStroke}
      />

      {!simActive ? (
        <MainMenuOverlay
          initialView={menuInitialView}
          customTrack={customTrack}
          savedTracks={savedTracks}
          vehicleSetup={vehicleSetup}
          savedVehicles={savedVehicles}
          activeSetupSignature={activeSetupSignature}
          timeAttackRecords={timeAttackRecords}
          storedGhosts={storedGhosts}
          leaderboardEntries={leaderboardEntries}
          ghostsById={ghostsById}
          academyProgress={academyProgress}
          externalOverlayOpen={
            activeStudioView !== 'none' ||
            realMapOpen ||
            freeRoamPickerOpen ||
            wheelWizardOpen ||
            shortcutsOpen
          }
          realWorldDraftCount={realWorldDraftCount}
          realWorldTracks={savedRealWorldTracks}
          pendingDriveRequest={pendingDriveRequest}
          onEnterFreeLab={handleEnterFreeLab}
          onOpenGarage={() => handleOpenStudioFromMenu('garage')}
          onOpenWorkshop={() => handleOpenStudioFromMenu('workshop')}
          onOpenGarageForConfirm={() => handleOpenStudioForConfirm('garage')}
          onOpenWorkshopForConfirm={() => handleOpenStudioForConfirm('workshop')}
          onRequestDrive={handleRequestDrive}
          onConfirmPendingDrive={handleConfirmPendingDrive}
          onSelectDriveDestination={handleSelectDriveDestination}
          onOpenRealMapCreator={() => {
            setActiveRealWorldTrack(null);
            setRealMapOpen(true);
          }}
          onOpenFreeRoam={() => setFreeRoamPickerOpen(true)}
          onLaunchTimeAttack={handleLaunchTimeAttack}
          onLaunchTrackDrive={handleLaunchTrackDriveFromMenu}
          onLaunchRealWorldTimeAttack={handleLaunchRealWorldTimeAttack}
          onLaunchRealWorldDrive={handleDriveRealWorldTrack}
          onDeleteRealWorldTrack={handleDeleteRealWorldTrack}
          onRenameSavedTrack={handleRenameSavedTrack}
          onRenameRealWorldTrack={handleRenameRealWorldTrack}
          onImportJsonText={handleImportJsonText}
          onOpenLeaderboard={(track) =>
            setLeaderboardTrackTarget(
              'isRealWorldProxy' in track && track.isRealWorldProxy
                ? track
                : cloneTrack(track)
            )
          }
          onLaunchAcademyLesson={handleLaunchAcademyLesson}
          onOpenWheelWizard={() => setWheelWizardOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          wheelActive={wheelStatus.active}
        />
      ) : isEditorMode ? (
        <TrackEditorPanel
          track={customTrack}
          savedTracks={savedTracks}
          editorTab={editorTab}
          tool={editorTool}
          blockType={editorBlockType}
          sceneryType={editorSceneryType}
          sceneryScale={editorSceneryScale}
          mirror={editorMirror}
          freeYawDeg={editorFreeYawDeg}
          freeElevationSteps={editorElevation}
          blockWidthM={editorBlockWidth}
          barrierOverride={editorBarrierOverride}
          continueFromLast={editorContinueFromLast}
          brushSurface={brushSurface}
          brushLevel={brushLevel}
          paintAppliesSurface={paintAppliesSurface}
          paintAppliesWidth={paintAppliesWidth}
          paintAppliesBarrier={paintAppliesBarrier}
          canUndo={trackHistory.length > 0}
          hasUnsavedChanges={hasUnsavedChanges}
          savedBaselineName={savedBaseline.trackId ? savedBaseline.name : null}
          hoverStatus={hoverStatus}
          statusBanner={editorStatusBanner}
          onChangeEditorTab={handleChangeEditorTab}
          onSelectBiome={handleSelectBiome}
          onSelectTerrainProfile={handleSelectTerrainProfile}
          onChangeTerrainSeed={handleChangeTerrainSeed}
          onSelectBarrierMode={handleSelectBarrierMode}
          onSelectSceneryType={handleSelectSceneryType}
          onChangeSceneryScale={setEditorSceneryScale}
          onDeleteLastScenery={handleDeleteLastScenery}
          onChangeTrackName={(name) =>
            setCustomTrack((prev) => ({ ...prev, name, updatedAt: Date.now() }))
          }
          onChangeBlockWidth={setEditorBlockWidth}
          onApplyWidthToAll={handleApplyWidthToAll}
          onSelectTool={setEditorTool}
          onSelectBlockType={setEditorBlockType}
          onMirrorToggle={handleEditorMirror}
          onToggleContinueMode={() => setEditorContinueFromLast((v) => !v)}
          onQuickAttachNext={handleEditorQuickAttach}
          onUndo={handleEditorUndo}
          onDeleteLast={handleEditorDeleteLast}
          onCloseLoop={handleEditorCloseLoop}
          onRotate={handleEditorRotate}
          onElevationDelta={handleEditorElevationDelta}
          followTerrain={editorFollowTerrain}
          onToggleFollowTerrain={handleToggleFollowTerrain}
          onChangeBarrierOverride={setEditorBarrierOverride}
          onResetAllBlockBarriersAuto={handleResetAllBlockBarriersAuto}
          onChangeBrushSurface={setBrushSurface}
          onChangeBrushLevel={setBrushLevel}
          onTogglePaintAppliesSurface={() => setPaintAppliesSurface((v) => !v)}
          onTogglePaintAppliesWidth={() => setPaintAppliesWidth((v) => !v)}
          onTogglePaintAppliesBarrier={() => setPaintAppliesBarrier((v) => !v)}
          onZoomDelta={handleEditorZoomDelta}
          onDriveTrack={handleDriveCustomTrack}
          onReturnToMainMenu={() =>
            guardEditorAction('Tornare al Menu Principale', () =>
              handleOpenMainMenu('overview')
            )
          }
          onReturnToProvingGround={handleReturnToProvingGround}
          onSaveTrack={handleSaveTrack}
          onSaveTrackAs={handleSaveTrackAs}
          onRenameSavedTrack={handleRenameSavedTrack}
          onLoadTrack={handleLoadTrack}
          onDeleteSavedTrack={handleDeleteSavedTrack}
          onNewEmptyTrack={handleNewEmptyTrack}
          onExportTrack={handleExportTrack}
          onImportJsonText={handleImportJsonText}
          freeDrawSubTool={freeDrawSubTool}
          freeDrawNodes={freeDrawNodes}
          freeDrawClosed={freeDrawClosed}
          freeDrawSelectedNodeId={freeDrawSelectedNodeId}
          freeDrawDefaultY={freeDrawDefaultY}
          freeDrawIsTopView={freeDrawIsTopView}
          onChangeFreeDrawSubTool={setFreeDrawSubTool}
          onToggleFreeDrawTopView={handleToggleFreeDrawTopView}
          onFreeDrawCloseLoop={handleFreeDrawCloseLoop}
          onFreeDrawUndoNode={handleFreeDrawUndoNode}
          onFreeDrawClear={handleFreeDrawClear}
          onFreeDrawNodeElevationDelta={handleFreeDrawNodeElevationDelta}
          onFreeDrawResetNodeToGround={handleFreeDrawResetNodeToGround}
          onFreeDrawDefaultElevationDelta={handleFreeDrawDefaultElevationDelta}
          onFreeDrawDeleteNode={handleFreeDrawDeleteNode}
          onFreeDrawGenerateTrack={handleFreeDrawGenerateTrack}
          onOpenRealMapCreator={() => {
            setActiveRealWorldTrack(null);
            setRealMapOpen(true);
          }}
        />
      ) : (
        <>
          {mobileControlsActive ? (
            <MobileTopBar
              appMode={appMode}
              cameraMode={cameraMode}
              hudMode={hudMode}
              audioMuted={audioMuted}
              wiperMode={wiperMode}
              headlightsOn={headlightsOn}
              damageEnabled={damageEnabled}
              envOpen={envOpen}
              gyroStatus={gyroStatus}
              gyroCalibrated={gyroCalibrated}
              mobileSettings={mobileSettings}
              isRealWorldDriveMode={isRealWorldDriveMode}
              isUsingRealWorldTrack={isUsingRealWorldTrack}
              isTimeAttackMode={isTimeAttackMode}
              isAcademyMode={isAcademyMode}
              isCustomDriveMode={isCustomDriveMode}
              realScenario={activeRealWorldTrack?.config.scenario}
              hasRealWeather={Boolean(activeRealWorldTrack?.weather)}
              realWeatherSyncEnabled={realWeatherSyncEnabled}
              realWeatherTempC={activeRealWorldTrack?.weather?.temperatureC}
              realTrackSaveFlash={realTrackSaveFlash}
              roadImperfections={roadImperfections}
              showPoiSigns={showPoiSigns}
              onOpenPause={handleOpenPauseMenu}
              onToggleCamera={handleToggleCamera}
              onRightVehicle={handleRightVehicle}
              onRecenterGyro={recenterGyro}
              onOpenWorkshop={handleToggleGarage}
              onToggleEnvironment={handleToggleEnvironment}
              onToggleHeadlights={handleToggleHeadlights}
              onCycleWipers={handleCycleWipers}
              onResetVehicle={handleResetVehicle}
              onToggleHud={handleToggleHud}
              onToggleMute={handleToggleMute}
              onToggleDamage={handleToggleDamage}
              onChangeMobileSettings={handleChangeMobileSettings}
              onChangeRealScenario={
                isRealWorldDriveMode
                  ? (sc) => {
                      setActiveRealWorldTrack((prev) => {
                        if (!prev) return prev;
                        const next: RealWorldTrackData = {
                          ...prev,
                          config: { ...prev.config, scenario: sc },
                        };
                        return { ...next, layoutHash: computeRealTrackLayoutHash(next) };
                      });
                    }
                  : undefined
              }
              onToggleRealWeatherSync={handleToggleRealWeatherSync}
              onSaveRealTrack={handleSaveActiveRealWorldTrack}
              onBackToRealMap={() => setRealMapOpen(true)}
              onTogglePoiSigns={() => setShowPoiSigns((prev) => !prev)}
              onChangeRoadImperfections={(patch) =>
                setRoadImperfections((prev) => ({ ...prev, ...patch }))
              }
              onOpenAcademyCurriculum={() => handleOpenMainMenu('academy_curriculum')}
              onChangeTimeAttackTrack={() => handleOpenMainMenu('time_attack_setup')}
              onOpenEditor={handleOpenEditor}
              onReturnToProvingGround={handleReturnToProvingGround}
            />
          ) : (
            /* Streamlined Top-Left Driving Bar: Essentials visible + Strumenti/Auto dropdown + Comandi */
            <div
              data-testid="driving-top-bar"
              className={`fixed top-3 left-3 ${toolsMenuOpen ? 'z-40' : 'z-30'} flex flex-wrap items-center gap-1.5 pointer-events-auto ${
                hudMode === 'extended'
                  ? 'max-w-[calc(100vw-468px)]'
                  : hudMode === 'essential' && (isCustomDriveMode || isTimeAttackMode)
                    ? 'max-w-[calc(100vw-280px)]'
                    : 'max-w-[calc(100vw-24px)]'
              }`}
            >
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-open-menu"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleOpenMainMenu('overview');
                }}
                title="Torna alla Home / Menu Principale"
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900/92 hover:bg-slate-800 border border-sky-400/45 text-sky-200 transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0"
              >
                <Home className="w-3.5 h-3.5 text-sky-400" />
                <span>Home</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-pause"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleOpenPauseMenu();
                }}
                title="Apri Menu Pausa e Opzioni (Esc / P)"
                className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0 ${
                  simPaused
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-[#0b0f17]/88 hover:bg-slate-800 border-slate-400/25 text-slate-100'
                }`}
              >
                {simPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Riprendi</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-amber-300" />
                    <span>Pausa [P]</span>
                  </>
                )}
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-hud"
                data-hud-mode={hudMode}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleHud();
                }}
                title="Cicla layout HUD (H): Esteso -> Snello -> Essenziale"
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0b0f17]/88 hover:bg-slate-800 border border-slate-400/25 text-slate-100 transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0"
              >
                {hudMode === 'essential' ? (
                  <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                )}
                <span>{getHudButtonLabel(hudMode)}</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-camera"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleCamera();
                }}
                title="Cambia visuale Abitacolo / Esterna (C)"
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0b0f17]/88 hover:bg-slate-800 border border-slate-400/25 text-slate-100 transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                <span>{cameraMode === 'cockpit' ? 'Camera: Int [C]' : 'Camera: Est [C]'}</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-workshop"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleGarage();
                }}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0 ${
                  activeStudioView !== 'none'
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-[#0b0f17]/88 hover:bg-slate-800 border-slate-400/25 text-slate-100'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Officina [G]</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-toggle-environment"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleEnvironment();
                }}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0 ${
                  envOpen
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-[#0b0f17]/88 hover:bg-slate-800 border-slate-400/25 text-slate-100'
                }`}
              >
                <CloudSun className="w-3.5 h-3.5" />
                <span>Ambiente [M]</span>
              </button>

              {/* Compact Strumenti / Auto Dropdown */}
              <div ref={toolsMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-tools-dropdown"
                  aria-expanded={toolsMenuOpen}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setToolsMenuOpen((v) => !v);
                  }}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0 ${
                    toolsMenuOpen
                      ? 'bg-sky-500 text-slate-950 border-sky-300'
                      : 'bg-[#0b0f17]/88 hover:bg-slate-800 border-slate-400/25 text-slate-100'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Strumenti / Auto</span>
                  <ChevronDown className="w-3 h-3" />
                </button>

                {toolsMenuOpen && (
                  <div
                    data-testid="tools-dropdown-panel"
                    className="absolute top-full left-0 mt-1.5 w-[310px] max-w-[90vw] max-h-[75vh] overflow-y-auto rounded-xl bg-[#0b1220] border border-slate-700 p-3 shadow-2xl space-y-3 z-40"
                  >
                    {/* Quick Vehicle Toggles */}
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Controlli Veicolo
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid="btn-toggle-audio"
                          onClick={() => handleToggleMute()}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            audioMuted
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                          }`}
                        >
                          {audioMuted ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>{audioMuted ? 'Muto [V]' : 'Audio [V]'}</span>
                        </button>

                        <button
                          type="button"
                          data-testid="btn-cycle-wipers"
                          onClick={() => handleCycleWipers()}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            wiperMode !== 'off'
                              ? 'bg-sky-500/25 border-sky-400/60 text-white'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                          }`}
                        >
                          <CloudRain className="w-3.5 h-3.5 text-sky-300" />
                          <span>
                            Tergi [T]{wiperMode === 'low' ? ' · 1' : wiperMode === 'high' ? ' · 2' : ''}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="btn-toggle-headlights"
                          onClick={() => handleToggleHeadlights()}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            headlightsOn
                              ? 'bg-amber-400/25 border-amber-300/70 text-amber-100'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                          }`}
                        >
                          <Lightbulb className={`w-3.5 h-3.5 ${headlightsOn ? 'text-amber-300' : 'text-slate-400'}`} />
                          <span>Fari [L]</span>
                        </button>

                        <button
                          type="button"
                          data-testid="btn-toggle-damage"
                          onClick={() => handleToggleDamage()}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            damageEnabled
                              ? 'bg-rose-500/25 border-rose-400/70 text-rose-100'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                          }`}
                        >
                          <ShieldAlert className={`w-3.5 h-3.5 ${damageEnabled ? 'text-rose-400' : 'text-slate-400'}`} />
                          <span>Danni: {damageEnabled ? 'ON' : 'OFF'}</span>
                        </button>

                        <div
                          className="col-span-2 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border bg-slate-900 border-slate-700 text-slate-200"
                          role="group"
                          aria-label="Stile Grafico"
                        >
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <Sparkles
                              className={`w-3.5 h-3.5 ${
                                graphicStyle === 'hot_wheels'
                                  ? 'text-orange-400'
                                  : graphicStyle === 'motorsport_pro'
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                              }`}
                            />
                            <span>Stile</span>
                          </span>
                          <div className="inline-flex rounded-md bg-slate-950 p-0.5 border border-slate-700/80">
                            <button
                              type="button"
                              data-testid="btn-graphic-style-minimal"
                              aria-pressed={graphicStyle === 'minimal_classic'}
                              onClick={() => setGraphicStyle('minimal_classic')}
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                graphicStyle === 'minimal_classic'
                                  ? 'bg-slate-600 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Minimal
                            </button>
                            <button
                              type="button"
                              data-testid="btn-graphic-style-plastica"
                              aria-pressed={graphicStyle === 'motorsport_pro'}
                              onClick={() => setGraphicStyle('motorsport_pro')}
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                graphicStyle === 'motorsport_pro'
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Plastica Opaca
                            </button>
                            <button
                              type="button"
                              data-testid="btn-graphic-style-hotwheels"
                              aria-pressed={graphicStyle === 'hot_wheels'}
                              onClick={() => setGraphicStyle('hot_wheels')}
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                                graphicStyle === 'hot_wheels'
                                  ? 'bg-gradient-to-r from-orange-500 to-red-500 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Hot Wheels
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            handleResetVehicle();
                            setToolsMenuOpen(false);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                          <span>Reset [R]</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            handleRightVehicle();
                            setToolsMenuOpen(false);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100 cursor-pointer"
                        >
                          <RotateCw className="w-3.5 h-3.5 text-sky-300" />
                          <span>Raddrizza [K]</span>
                        </button>

                        <button
                          type="button"
                          data-testid="btn-clear-tire-marks"
                          onClick={() => {
                            handleClearTireMarks();
                            setToolsMenuOpen(false);
                          }}
                          className="col-span-2 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 cursor-pointer"
                        >
                          <Eraser className="w-3.5 h-3.5 text-stone-300" />
                          <span>Pulisci tracce</span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Audio Mixer */}
                    <div className="pt-2.5 border-t border-slate-800">
                      <AudioMixerSliders
                        settings={audioMixer}
                        onChange={(patch) => {
                          setAudioMixer((prev) => {
                            const next = normalizeAudioMixerSettings({ ...prev, ...patch });
                            saveAudioMixerSettings(next);
                            return next;
                          });
                        }}
                        onReset={() => {
                          const next = { ...DEFAULT_AUDIO_MIXER_SETTINGS };
                          setAudioMixer(next);
                          saveAudioMixerSettings(next);
                        }}
                        compact
                        testIdPrefix="tools-audio-mixer"
                      />
                    </div>

                    {/* Mode-Specific Actions */}
                    <div className="pt-2.5 border-t border-slate-800 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Opzioni Modalità
                      </p>

                      {isAcademyMode && (
                        <button
                          type="button"
                          data-testid="btn-open-academy-curriculum"
                          onClick={() => {
                            setToolsMenuOpen(false);
                            handleOpenMainMenu('academy_curriculum');
                          }}
                          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          <span>Lezioni Accademia</span>
                        </button>
                      )}

                      {isTimeAttackMode && (
                        <button
                          type="button"
                          data-testid="btn-change-time-attack-track"
                          onClick={() => {
                            setToolsMenuOpen(false);
                            handleOpenMainMenu('time_attack_setup');
                          }}
                          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>Cambia Pista</span>
                        </button>
                      )}

                      {(isTimeAttackMode || isRealWorldDriveMode) &&
                        isUsingRealWorldTrack &&
                        activeRealWorldTrack?.weather && (
                          <button
                            type="button"
                            data-testid="btn-real-weather-sync-toggle"
                            aria-pressed={realWeatherSyncEnabled}
                            onClick={() => handleToggleRealWeatherSync()}
                            className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                              realWeatherSyncEnabled
                                ? 'bg-sky-500/90 text-slate-950 border-sky-300/70'
                                : 'bg-slate-900 text-slate-200 border-slate-700'
                            }`}
                          >
                            <CloudSun className="w-3.5 h-3.5" />
                            <span>
                              Meteo Reale: {realWeatherSyncEnabled ? 'ON' : 'OFF'}
                              {realWeatherSyncEnabled ? ` (${activeRealWorldTrack.weather.temperatureC}°C)` : ''}
                            </span>
                          </button>
                        )}

                      {isRealWorldDriveMode && (
                        <div className="space-y-2">
                          <div
                            data-testid="real-world-scenario-switcher"
                            className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950 border border-slate-700 p-0.5"
                          >
                            {(
                              [
                                { id: 'circuit', label: 'Circuito' },
                                { id: 'track', label: 'Pista' },
                                { id: 'rally', label: 'Rally' },
                              ] as Array<{ id: RealMapScenario; label: string }>
                            ).map((opt) => {
                              const active = activeRealWorldTrack?.config.scenario === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  data-testid={`btn-real-world-scenario-${opt.id}`}
                                  onClick={() =>
                                    setActiveRealWorldTrack((prev) => {
                                      if (!prev) return prev;
                                      const next: RealWorldTrackData = {
                                        ...prev,
                                        config: { ...prev.config, scenario: opt.id },
                                      };
                                      return {
                                        ...next,
                                        layoutHash: computeRealTrackLayoutHash(next),
                                      };
                                    })
                                  }
                                  className={`py-1 rounded text-[10.5px] font-bold cursor-pointer ${
                                    active ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5">
                            <button
                              type="button"
                              data-testid="btn-real-world-imperfections-toggle"
                              disabled={activeRealWorldTrack?.config.scenario === 'track'}
                              onClick={() =>
                                setRoadImperfections((prev) => ({ ...prev, enabled: !prev.enabled }))
                              }
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                activeRealWorldTrack?.config.scenario === 'track'
                                  ? 'text-slate-500 cursor-not-allowed'
                                  : roadImperfections.enabled
                                    ? 'bg-amber-400 text-slate-950 cursor-pointer'
                                    : 'bg-slate-800 text-slate-300 cursor-pointer'
                              }`}
                            >
                              Dissesto:{' '}
                              {roadImperfections.enabled && activeRealWorldTrack?.config.scenario !== 'track'
                                ? 'ON'
                                : 'OFF'}
                            </button>
                            <input
                              data-testid="slider-real-world-roughness"
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              disabled={
                                activeRealWorldTrack?.config.scenario === 'track' ||
                                !roadImperfections.enabled
                              }
                              value={roadImperfections.roughnessPct}
                              onChange={(e) =>
                                setRoadImperfections((prev) => ({
                                  ...prev,
                                  roughnessPct: Number(e.target.value),
                                }))
                              }
                              className="flex-1 h-1.5 accent-amber-400 cursor-pointer disabled:opacity-40"
                            />
                            <span className="font-mono-num text-[10px] font-bold text-white w-7 text-right">
                              {activeRealWorldTrack?.config.scenario === 'track' || !roadImperfections.enabled
                                ? '0%'
                                : `${roadImperfections.roughnessPct}%`}
                            </span>
                          </div>

                          <button
                            type="button"
                            data-testid="btn-real-world-poi-signs-toggle"
                            disabled={activeRealWorldTrack?.config.scenario === 'track'}
                            onClick={() => setShowPoiSigns((prev) => !prev)}
                            className={`w-full py-1.5 rounded-lg text-[11px] font-bold border ${
                              activeRealWorldTrack?.config.scenario === 'track'
                                ? 'bg-slate-900 text-slate-500 border-slate-800 cursor-not-allowed'
                                : showPoiSigns
                                  ? 'bg-cyan-400 text-slate-950 border-cyan-300 cursor-pointer'
                                  : 'bg-slate-900 text-slate-200 border-slate-700 cursor-pointer'
                            }`}
                          >
                            Insegne POI:{' '}
                            {showPoiSigns && activeRealWorldTrack?.config.scenario !== 'track' ? 'ON' : 'OFF'}
                          </button>

                          <button
                            type="button"
                            data-testid="btn-hud-save-real-track"
                            onClick={() => handleSaveActiveRealWorldTrack()}
                            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{realTrackSaveFlash ?? 'Salva Pista Reale'}</span>
                          </button>

                          <button
                            type="button"
                            data-testid="btn-real-world-back-to-map"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              setRealMapOpen(true);
                            }}
                            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                          >
                            <Compass className="w-3.5 h-3.5" />
                            <span>Torna alla Mappa 2D</span>
                          </button>
                        </div>
                      )}

                      {isFreeRoamMode && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            data-testid="btn-free-roam-reposition"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              handleRepositionNearestRoad();
                            }}
                            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-sky-500 text-slate-950 cursor-pointer"
                          >
                            <Compass className="w-3.5 h-3.5" />
                            <span>Strada [R]</span>
                          </button>
                          <button
                            type="button"
                            data-testid="btn-free-roam-change-location"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              setFreeRoamPickerOpen(true);
                            }}
                            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500 text-slate-950 cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>Località</span>
                          </button>
                        </div>
                      )}

                      {(isCustomDriveMode || appMode === 'proving_ground') && (
                        <button
                          type="button"
                          data-testid={isCustomDriveMode ? 'btn-back-to-editor' : 'btn-open-track-editor'}
                          onClick={() => {
                            setToolsMenuOpen(false);
                            handleOpenEditor();
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                        >
                          <Hammer className="w-3.5 h-3.5" />
                          <span>Editor Piste</span>
                        </button>
                      )}

                      {shouldShowProvingGroundShortcut(appMode) && appMode !== 'proving_ground' && (
                        <button
                          type="button"
                          data-testid="btn-back-to-proving-ground"
                          onClick={() => {
                            setToolsMenuOpen(false);
                            handleReturnToProvingGround();
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5 text-sky-400" />
                          <span>Piazzale di Prova</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          handleOpenPauseMenu();
                        }}
                        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-200 cursor-pointer"
                      >
                        <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />
                        <span>Altre Opzioni / Volante</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-open-shortcuts"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShortcutsOpen(true);
                }}
                title="Mostra comandi tastiera, controller Xbox/PS, volante e touch"
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0b0f17]/88 hover:bg-slate-800 border border-slate-400/25 text-slate-100 transition-colors cursor-pointer shadow-md whitespace-nowrap shrink-0"
              >
                <Keyboard className="w-3.5 h-3.5 text-sky-400" />
                <span>Comandi</span>
              </button>
            </div>
          )}

          {envOpen && (
            <EnvironmentPanel
              config={environmentConfig}
              airDensityKgM3={telemetry.airDensityKgM3}
              surfaceWetness={telemetry.surfaceWetness}
              isAnyBlackIce={telemetry.allWheels.some((w) => w.isBlackIce)}
              wiperMode={wiperMode}
              headlightsOn={headlightsOn}
              hudVisible={hudMode === 'extended'}
              solarLatDeg={
                isFreeRoamMode && freeRoamOrigin
                  ? freeRoamOrigin.lat
                  : isUsingRealWorldTrack && activeRealWorldTrack
                    ? activeRealWorldTrack.originLat
                    : undefined
              }
              solarLonDeg={
                isFreeRoamMode && freeRoamOrigin
                  ? freeRoamOrigin.lon
                  : isUsingRealWorldTrack && activeRealWorldTrack
                    ? activeRealWorldTrack.originLon
                    : undefined
              }
              isRealTrackGps={Boolean(
                (isFreeRoamMode && freeRoamOrigin) ||
                  (isUsingRealWorldTrack && activeRealWorldTrack)
              )}
              onChangeConfig={handleChangeEnvironmentManual}
              onCycleWipers={handleCycleWipers}
              onToggleHeadlights={handleToggleHeadlights}
              onClose={() => setEnvOpen(false)}
            />
          )}

          {(isCustomDriveMode ||
            isTimeAttackMode ||
            isRealWorldDriveMode ||
            (appMode === 'proving_ground' && connectedTestTrackActive)) && (
            <TimeAttackHUD
              appMode={appMode}
              trackName={
                appMode === 'proving_ground' && connectedTestTrackActive
                  ? PRESET_CONNECTED_TEST_TRACK.name
                  : activeTimingTrackName
              }
              raceLiveState={raceLiveState}
              activeGhost={
                appMode === 'proving_ground' ? null : resolvedTrackGhosts.activeGhost
              }
              ghostMode={ghostMode}
              hasAbsoluteGhost={
                appMode === 'proving_ground' ? false : resolvedTrackGhosts.absoluteGhost !== null
              }
              hasSetupGhost={
                appMode === 'proving_ground' ? false : resolvedTrackGhosts.setupGhost !== null
              }
              hasAbGhost={
                appMode === 'proving_ground' ? false : resolvedTrackGhosts.abGhost !== null
              }
              bestAbsoluteLapSec={
                appMode === 'proving_ground'
                  ? findRecordForTrackLayout(
                      timeAttackRecords,
                      PRESET_CONNECTED_TEST_TRACK.id,
                      computeTrackLayoutHash(PRESET_CONNECTED_TEST_TRACK)
                    )?.bestLapSec ?? null
                  : bestLapSecForTrack
              }
              bestSetupLapSec={
                appMode === 'proving_ground' ? null : bestSetupLapSecForTrack
              }
              abGhostLabel={resolvedTrackGhosts.abGhost?.setupLabel ?? null}
              garageOpen={activeStudioView !== 'none'}
              envOpen={envOpen}
              hudMode={hudMode}
              lapBanner={lapBanner}
              onChangeGhostMode={setGhostMode}
              onSaveGhostNow={handleSaveGhostNow}
              onStartCountdown={handleStartCountdownFromStaging}
              onRetrySession={handleRetryRaceSession}
              onOpenLeaderboard={() =>
                setLeaderboardTrackTarget(
                  appMode === 'proving_ground'
                    ? cloneTrack(PRESET_CONNECTED_TEST_TRACK)
                    : isUsingRealWorldTrack && activeRealWorldTrack
                      ? createRealTrackMetadataProxy(activeRealWorldTrack)
                      : cloneTrack(customTrack)
                )
              }
              hasExtraTopRow={
                isRealWorldDriveMode || (isTimeAttackMode && isUsingRealWorldTrack)
              }
              connectedTestTrackActive={connectedTestTrackActive}
              streetName={currentStreetName}
            />
          )}

          {isAcademyMode && (
            <AcademyHUD
              lessonId={academyLessonId}
              variant={academyVariant}
              phase={academyPhase}
              runtime={academyRuntime}
              vehicleSetup={vehicleSetup}
              hudMode={hudMode}
              garageOpen={activeStudioView !== 'none'}
              envOpen={envOpen}
              onStartDrive={handleStartAcademyDrive}
              onRetryLesson={handleRetryAcademyLesson}
              onNextLesson={handleLaunchAcademyLesson}
              onOpenCurriculum={() => handleOpenMainMenu('academy_curriculum')}
              onOpenWorkshop={() => {
                setStudioReturnTarget('sim');
                setActiveStudioView('workshop');
                setRepairSignal((n) => n + 1);
              }}
              onChangeVariant={handleChangeAcademyVariant}
              onQuickDrivetrain={handleQuickDrivetrain}
              onQuickTire={handleQuickTire}
              onToggleAbs={handleToggleAbs}
              onToggleTcs={handleToggleTcs}
              onToggleEsp={handleToggleEsp}
              onFinishSkidpadEarly={() => setAcademyFinishSignal((n) => n + 1)}
            />
          )}

          {simPaused && !pauseMenuOpen && activeStudioView === 'none' && (
            <div
              data-testid="sim-pause-banner"
              className={`fixed left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-3 rounded-xl bg-[#0b0f17]/94 border border-amber-400/70 px-4 py-2 text-slate-100 shadow-2xl whitespace-nowrap ${
                appMode === 'time_attack' || appMode === 'track_drive' ? 'top-36' : 'top-24'
              }`}
            >
              <Pause className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-amber-200">
                IN PAUSA — Premi P o Riprendi
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-resume-pause"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setSimPaused(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Riprendi [P]</span>
              </button>
            </div>
          )}

          <TelemetryHUD
            hudMode={hudMode}
            telemetry={telemetry}
            avgConsumptionPer100Km={avgConsumptionPer100Km}
            tireCompound={vehicleSetup.tireCompound}
            shiftMode={vehicleSetup.shiftMode ?? 'standard'}
            cameraMode={cameraMode}
            wiperMode={wiperMode}
            headlightsOn={headlightsOn}
            onToggleCamera={handleToggleCamera}
            onResetVehicle={handleResetVehicle}
            onRightVehicle={handleRightVehicle}
            onChangeShiftMode={handleChangeShiftMode}
            onRefuelVehicle={handleRefuelVehicle}
            onRepairVehicle={handleRepairVehicle}
            onToggleAbs={handleToggleAbs}
            onToggleTcs={handleToggleTcs}
            onToggleEsp={handleToggleEsp}
            hasExtraTopRow={
              !mobileControlsActive &&
              (isRealWorldDriveMode || (isTimeAttackMode && isUsingRealWorldTrack))
            }
            mobileControlsActive={mobileControlsActive}
            mobileArrowsShown={mobileArrowsShown}
          />

          {!isAcademyMode && activeStudioView === 'none' && (
            isFreeRoamMode ? (
              <GpsNavigator2D
                snapshot={freeRoamGpsSnapshot}
                hudMode={hudMode}
                expanded={gpsExpanded}
                onToggleExpand={() => setGpsExpanded((prev) => !prev)}
                envOpen={envOpen}
                mobileControlsActive={mobileControlsActive}
                locationLabel={freeRoamTarget?.label}
                onTeleportWorldXZ={(x, z) => {
                  setGpsExpanded(false);
                  setFreeRoamTeleportTarget({ x, z, nonce: Date.now() });
                }}
              />
            ) : (
              <TrackMinimap
                appMode={appMode}
                hudMode={hudMode}
                customTrack={customTrack}
                realWorldTrack={isUsingRealWorldTrack ? activeRealWorldTrack : null}
                telemetry={telemetry}
                raceLiveState={raceLiveState}
                ghostVisible={ghostMode !== 'off'}
                envOpen={envOpen}
                streetName={currentStreetName}
                rallyPaceNote={isUsingRealWorldTrack ? realTrackNav?.pacenote ?? null : null}
                mobileControlsActive={mobileControlsActive}
              />
            )
          )}

          {isFreeRoamMode &&
            (freeRoamStatus.phase === 'loading' || freeRoamStatus.phase === 'error') &&
            activeStudioView === 'none' &&
            !freeRoamPickerOpen && (
              <div
                data-testid="free-roam-status-toast"
                className={`fixed top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3.5 py-1.5 rounded-xl border text-xs font-semibold shadow-xl ${
                  freeRoamStatus.phase === 'error'
                    ? 'bg-rose-950/95 border-rose-400/60 text-rose-100'
                    : 'bg-[#0b1019]/95 border-emerald-400/50 text-emerald-100'
                }`}
              >
                {freeRoamStatus.phase === 'error'
                  ? freeRoamStatus.errorMessage ?? 'Errore nel caricamento della zona.'
                  : 'Caricamento mappa e rilievi reali...'}
              </div>
            )}

          <MobileDrivingOverlay
            visible={
              mobileControlsActive &&
              simActive &&
              !pauseMenuOpen &&
              !simPaused &&
              !envOpen &&
              activeStudioView === 'none' &&
              !realMapOpen &&
              !freeRoamPickerOpen &&
              !isEditorMode
            }
            isPortrait={isPortrait}
            gyroStatus={gyroStatus}
            showArrows={mobileArrowsShown}
            virtualInputRef={virtualInputRef}
            gyroSteerReadoutRef={gyroSteerReadoutRef}
            onRequestGyroPermission={() => {
              void requestGyroPermission();
            }}
            onRecenterGyro={recenterGyro}
          />

          {hudMode !== 'essential' &&
            !isCustomDriveMode &&
            !isTimeAttackMode &&
            !isAcademyMode &&
            !isRealWorldDriveMode &&
            !isFreeRoamMode && (
              <SurfaceControlDock
                config={surfaceConfig}
                selectedSurface={selectedSurface}
                bottomOffsetClass={hudMode === 'slim' ? 'bottom-[104px]' : 'bottom-2'}
                onSelectSurface={setSelectedSurface}
                onChangeLevel={handleChangeLevel}
                onToggleGlobalOverride={handleToggleGlobalOverride}
              />
            )}
        </>
      )}

      {activeStudioView === 'garage' && (
        <GarageShowroomView
          activeSetup={vehicleSetup}
          savedVehicles={savedVehicles}
          driveButtonLabel={
            studioReturnTarget === 'confirm_vehicle'
              ? 'Conferma questa Auto'
              : !simActive || studioReturnTarget === 'menu'
                ? 'Vai a Guidare'
                : 'Seleziona e Guida'
          }
          onClose={() => setActiveStudioView('none')}
          onSelectAndDrive={handleGarageSelectAndDrive}
          onEditInWorkshop={handleGarageEditInWorkshop}
          onCreateFromScratch={handleCreateVehicleFromScratch}
          onDeleteSavedVehicle={handleDeleteCustomVehicle}
          onImportVehicle={handleImportCustomVehicle}
        />
      )}

      {activeStudioView === 'workshop' && (
        <FullScreenWorkshop
          setup={vehicleSetup}
          savedVehicles={savedVehicles}
          liveMassKg={telemetry.totalMassKg}
          fuelLevelPct={telemetry.fuelLevelPct}
          fuelRemainingUnits={telemetry.fuelRemainingUnits}
          fuelMassKg={telemetry.fuelMassKg}
          engineStalled={telemetry.engineStalled}
          applyButtonLabel={
            studioReturnTarget === 'confirm_vehicle'
              ? 'Applica e Conferma'
              : !simActive || studioReturnTarget === 'menu'
                ? 'Applica e Vai a Guidare'
                : 'Applica e Guida'
          }
          onChangeSetup={handleChangeVehicleSetup}
          onSaveVehicle={handleSaveCustomVehicle}
          onImportVehicle={handleImportCustomVehicle}
          onLoadVehicle={handleLoadCustomVehicle}
          onDeleteVehicle={handleDeleteCustomVehicle}
          onCreateFromScratch={handleCreateVehicleFromScratch}
          onRefuelVehicle={handleRefuelVehicle}
          onOpenGarage={() => setActiveStudioView('garage')}
          onApplyAndDrive={handleWorkshopApplyAndDrive}
          onClose={() => setActiveStudioView('none')}
        />
      )}

      {realMapOpen && (
        <RealMapPicker
          initialDraft={activeRealWorldTrack}
          roadImperfections={roadImperfections}
          onChangeRoadImperfections={setRoadImperfections}
          environmentConfig={environmentConfig}
          onChangeEnvironmentConfig={handleChangeEnvironmentManual}
          onClose={() => {
            setSavedRealWorldTracks(loadSavedRealWorldTracks());
            setRealMapOpen(false);
          }}
          onSavedDraft={(draft) => {
            setActiveRealWorldTrack(draft);
            setSavedRealWorldTracks(loadSavedRealWorldTracks());
          }}
          onDriveTrack={handleDriveRealWorldTrack}
        />
      )}

      {freeRoamPickerOpen && (
        <FreeRoamPicker
          realWeatherSyncEnabled={realWeatherSyncEnabled}
          solarRealTimeActive={environmentConfig.lightingMode === 'live'}
          onToggleRealWeather={handleToggleRealWeatherSync}
          onToggleSolarRealTime={handleToggleSolarRealTime}
          onLaunch={handleLaunchFreeRoam}
          onClose={() => setFreeRoamPickerOpen(false)}
        />
      )}

      {simActive && gamepadStatus.connected && !pauseMenuOpen && (() => {
        const needsXboxGameControlsMode =
          isXboxEdgeBrowser() && !gamepadStatus.receivingInput;
        return (
          <div
            data-testid="gamepad-connected-badge"
            className={
              needsXboxGameControlsMode
                ? 'fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none inline-flex items-center gap-2 rounded-lg bg-amber-950/95 border border-amber-400/70 px-3 py-1.5 text-[11px] font-semibold text-amber-100 shadow-xl max-w-[92vw] text-center'
                : 'fixed top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none inline-flex items-center gap-1.5 rounded-lg bg-slate-950/90 border border-emerald-400/40 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-100 shadow-lg'
            }
          >
            <span
              className={
                needsXboxGameControlsMode
                  ? 'w-2 h-2 shrink-0 rounded-full bg-amber-400'
                  : 'w-1.5 h-1.5 shrink-0 rounded-full bg-emerald-400'
              }
            />
            <Gamepad2
              className={
                needsXboxGameControlsMode
                  ? 'w-3.5 h-3.5 shrink-0 text-amber-300'
                  : 'w-3.5 h-3.5 shrink-0 text-emerald-300'
              }
            />
            <span>
              {needsXboxGameControlsMode
                ? 'Xbox Edge in modalità cursore — premi ☰ (Menu) sul pad → "Usa controlli di gioco"'
                : `${gamepadStatus.label}${gamepadStatus.receivingInput ? ' · Attivo' : ''}`}
            </span>
          </div>
        );
      })()}

      {simActive && pauseMenuOpen && (
        <PauseMenuModal
          appMode={appMode}
          trackName={
            isFreeRoamMode
              ? freeRoamTarget?.label ?? 'Mondo Reale'
              : isRealWorldDriveMode
                ? activeRealWorldTrack?.config.name ?? customTrack.name
                : customTrack.name
          }
          academyLessonTitle={activeAcademyLesson.title}
          vehicleLabel={formatSetupGhostLabel(vehicleSetup)}
          mobileSettings={mobileSettings}
          mobileControlsActive={mobileControlsActive}
          gyroStatus={gyroStatus}
          gamepadStatus={gamepadStatus}
          wheelConfig={wheelConfig}
          wheelStatus={wheelStatus}
          onChangeWheelConfig={handleChangeWheelConfig}
          onOpenWheelWizard={() => {
            setPauseMenuOpen(false);
            setWheelWizardOpen(true);
          }}
          onChangeMobileSettings={handleChangeMobileSettings}
          onRecenterGyro={recenterGyro}
          onRequestGyroPermission={() => {
            void requestGyroPermission();
          }}
          audioMixer={audioMixer}
          onChangeAudioMixer={(patch) => {
            setAudioMixer((prev) => {
              const next = normalizeAudioMixerSettings({ ...prev, ...patch });
              saveAudioMixerSettings(next);
              return next;
            });
          }}
          onResetAudioMixer={() => {
            const next = { ...DEFAULT_AUDIO_MIXER_SETTINGS };
            setAudioMixer(next);
            saveAudioMixerSettings(next);
          }}
          onResume={() => {
            setPauseMenuOpen(false);
            setSimPaused(false);
          }}
          onOpenWorkshop={() => {
            setPauseMenuOpen(false);
            setStudioReturnTarget('sim');
            setActiveStudioView('workshop');
            setRepairSignal((n) => n + 1);
          }}
          onRetrySession={
            isAcademyMode ? handleRetryAcademyLesson : handleRetryRaceSession
          }
          onChangeTrack={() => handleOpenMainMenu('time_attack_setup')}
          onChangeAcademyLesson={() => handleOpenMainMenu('academy_curriculum')}
          onOpenEditor={() => {
            setPauseMenuOpen(false);
            handleOpenEditor();
          }}
          onOpenLeaderboard={() => {
            setPauseMenuOpen(false);
            setLeaderboardTrackTarget(
              isUsingRealWorldTrack && activeRealWorldTrack
                ? createRealTrackMetadataProxy(activeRealWorldTrack)
                : cloneTrack(customTrack)
            );
          }}
          onBackToRealMap={
            isRealWorldDriveMode
              ? () => {
                  setPauseMenuOpen(false);
                  setRealMapOpen(true);
                }
              : undefined
          }
          onRepositionNearestRoad={
            isFreeRoamMode
              ? () => {
                  setPauseMenuOpen(false);
                  setSimPaused(false);
                  handleRepositionNearestRoad();
                }
              : undefined
          }
          onOpenFreeRoamPicker={
            isFreeRoamMode
              ? () => {
                  setPauseMenuOpen(false);
                  setFreeRoamPickerOpen(true);
                }
              : undefined
          }
          onOpenShortcuts={() => {
            setPauseMenuOpen(false);
            setShortcutsOpen(true);
          }}
          onReturnToMainMenu={() => {
            setPauseMenuOpen(false);
            guardEditorAction('Tornare al Menu Principale', () =>
              handleOpenMainMenu('overview')
            );
          }}
        />
      )}

      <ControlsShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {leaderboardModalTrack && leaderboardModalDual && (
        <LeaderboardModal
          open
          track={leaderboardModalTrack}
          localEntries={leaderboardModalDual.entries}
          ghostsById={ghostsById}
          activeSetupSignature={activeSetupSignature}
          activeAbGhostId={leaderboardModalAbGhostId}
          archivedRecordCount={leaderboardModalArchivedCount}
          driverName={driverName}
          onChangeDriverName={handleChangeDriverName}
          onLoadVehicleFromEntry={handleLoadVehicleFromLeaderboardEntry}
          onChallengeGhostFromEntry={handleChallengeGhostFromLeaderboardEntry}
          onLaunchTrack={
            !simActive
              ? (track) => handleLaunchTimeAttack(track, false, ghostMode)
              : undefined
          }
          onClose={() => setLeaderboardTrackTarget(null)}
        />
      )}

      {pendingEditorLeaveAction && (
        <div
          data-testid="unsaved-changes-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0b0f17] border border-amber-400/50 p-5 shadow-2xl space-y-4 text-slate-100">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-white">
                  Salvare le modifiche prima di uscire?
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Hai modifiche non ancora salvate sulla pista{' '}
                  <strong className="text-white">&ldquo;{customTrack.name}&rdquo;</strong>.
                  Azione richiesta: <span className="text-sky-300">{pendingEditorLeaveAction.label}</span>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="btn-unsaved-cancel"
                onClick={() => setPendingEditorLeaveAction(null)}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="button"
                data-testid="btn-unsaved-discard"
                onClick={() => {
                  const action = pendingEditorLeaveAction.run;
                  setPendingEditorLeaveAction(null);
                  action();
                }}
                className="px-3 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/55 text-xs font-semibold text-rose-200 cursor-pointer"
              >
                Scarta modifiche
              </button>
              <button
                type="button"
                data-testid="btn-unsaved-save-continue"
                onClick={() => {
                  const action = pendingEditorLeaveAction.run;
                  commitSaveTrack(false);
                  setPendingEditorLeaveAction(null);
                  action();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer shadow"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salva e procedi</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingWeatherSuggestion && (
        <div
          data-testid="weather-suggestion-banner"
          className={`fixed z-50 pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl bg-[#0b0f17] border border-sky-400/70 px-4 py-2.5 text-slate-100 shadow-2xl max-w-[92vw] ${
            !simActive
              ? 'bottom-4 right-5'
              : 'top-[92px] left-1/2 -translate-x-1/2'
          }`}
        >
          <CloudSun className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs sm:text-sm font-medium">
            Applica meteo reale rilevato (
            <strong className="text-sky-300">{pendingWeatherSuggestion.summaryLabel}</strong>
            )?
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              data-testid="btn-apply-weather-suggestion"
              onClick={() => {
                setEnvironmentConfig((prev) => ({
                  ...prev,
                  weather: pendingWeatherSuggestion.weather,
                  temperatureC: pendingWeatherSuggestion.temperatureC,
                  windSpeedKmh:
                    pendingWeatherSuggestion.windSpeedKmh ?? prev.windSpeedKmh,
                  windDirectionDeg:
                    pendingWeatherSuggestion.windDirectionDeg ?? prev.windDirectionDeg,
                }));
                setEditorStatusBanner(
                  `Meteo applicato: ${pendingWeatherSuggestion.summaryLabel}`
                );
                setPendingWeatherSuggestion(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer transition-colors"
            >
              Sì, applica
            </button>
            <button
              type="button"
              data-testid="btn-dismiss-weather-suggestion"
              onClick={() => setPendingWeatherSuggestion(null)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-200 cursor-pointer transition-colors"
            >
              Mantieni attuale
            </button>
          </div>
        </div>
      )}

      <WheelCalibrationWizard
        open={wheelWizardOpen}
        config={wheelConfig}
        onSave={handleSaveWheelConfig}
        onClear={handleClearWheelConfig}
        onClose={() => setWheelWizardOpen(false)}
      />
    </main>
  );
}
