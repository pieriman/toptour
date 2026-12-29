import {
  DEFAULT_ENVIRONMENT_CONFIG,
  WEATHER_CATALOG,
  computeAirDensity,
  computeCombustionAirPowerFactor,
  getTireThermalState,
  getWindVelocityWorldXZ,
  resolveEffectiveTerrainSample,
  stepTireSurfaceTempC,
  stepTireTemperature,
  type EnvironmentConfig,
  type TireThermalState,
  type WeatherCondition,
} from './environment';
import {
  DEFAULT_SURFACE_LEVELS,
  PROVING_GROUND_HALF_SIZE,
  getTerrainSampleAt,
  type ProvingGroundConfig,
  type SurfaceLevel,
  type SurfaceType,
  type TerrainSample,
} from './surfaces';
import {
  evalLocalCenterline,
  evaluateTrackBarrierHullCollision,
  evaluateTrackObstacleCollisions,
  getTrackSpawnPoint,
  getTrackTerrainSampleAt,
  getTrackWaterDepthAt,
  localPointToWorld,
  type BarrierHullCollisionResult,
  type CustomTrack,
  type ObstacleCollisionResult,
} from '../tracks/trackModel';
import { solveTireForces, type WheelGripState } from './tireModel';
import {
  AERO_PROFILES,
  BRAKE_TYPE_SPECS,
  CYLINDER_SPECS,
  DEFAULT_VEHICLE_SETUP,
  DIFFERENTIAL_SPECS,
  ENGINE_SPECS,
  SUSPENSION_PROFILES,
  VEHICLE_BODY_TEMPLATES,
  computeAutomaticShiftDecision,
  computeEngineTorqueNm,
  computeStaticSuspensionGeometry,
  computeVehicleEngineeringEstimate,
  getAxleWheelLayoutForSetup,
  getGearRatiosForSetup,
  normalizeAidLevel,
  recalculateVehicleSetupMass,
  resolveEffectivePowertrain,
  resolveFrontRearArbMult,
  resolveGearCount,
  sectionWidthToTireWidthTier,
  type AidLevel,
  type AllWheelId,
  type AxleCount,
  type BrakeType,
  type CylinderCount,
  type DifferentialType,
  type EngineType,
  type ShiftMode,
  type VehicleEngineeringEstimate,
  type VehicleSetup,
} from './vehicleConfig';

export type WheelId = 'FL' | 'FR' | 'RL' | 'RR';
export type { AllWheelId };

const CANONICAL_WHEEL_IDS: WheelId[] = ['FL', 'FR', 'RL', 'RR'];
export const ALL_WHEEL_IDS: AllWheelId[] = ['FL', 'FR', 'F2L', 'F2R', 'RL', 'RR', 'R2L', 'R2R'];

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  analogSteer?: boolean; // Direct thumbstick control (no keyboard slew delay or artificial speed lock cut)
  wheelDirectSteer?: boolean; // True 1:1 steering wheel mode (zero smoothing delay, zero speed lock cuts, 1:1 cabin wheel angle)
  wheelRotationDeg?: number; // Physical wheel lock-to-lock angle (270 / 360 / 540 / 900 / 1080)
  analogPedals?: boolean; // Direct analog trigger modulation (preserves pneumatic air-brake lag on heavy trucks)
  keyboardPedals?: boolean; // Pedal values already shaped by progressive keyboard foot curve (preserves pneumatic air-brake lag)
  shiftUp?: boolean; // Rising-edge manual upshift command (paddle / sequential / E key)
  shiftDown?: boolean; // Rising-edge manual downshift command (paddle / sequential / Q key)
}

export interface CustomHorizontalCollider {
  evaluateObstacle: (
    carX: number,
    carY: number,
    carZ: number,
    halfW: number,
    halfL: number,
    fwdX: number,
    fwdZ: number
  ) => ObstacleCollisionResult | null;
  evaluateBarrierHull: (
    carX: number,
    carY: number,
    carZ: number,
    hullHalfW: number,
    frontDist: number,
    rearDist: number,
    fwdX: number,
    fwdZ: number
  ) => BarrierHullCollisionResult | null;
}

export interface WheelTelemetry {
  id: AllWheelId;
  axleIndex: number;
  isFront: boolean;
  isLeft: boolean;
  label: string;
  surfaceType: SurfaceType;
  surfaceLabel: string;
  surfaceLevel: SurfaceLevel;
  levelLabel: string;
  verticalLoadKg: number;
  gripState: WheelGripState;
  utilization: number;
  aquaplaningLoss: number;
  effectiveMu: number;
  suspensionCompression: number; // 0..1 normalized travel
  suspensionTravelM: number; // current compression in meters
  steerAngleRad: number;
  spinAngleRad: number;
  omegaRadS: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  onRamp: boolean;
  tireTempC: number;
  tireSurfaceTempC: number;
  thermalState: TireThermalState;
  isBlackIce: boolean;
  slipRatio: number;
  slipAngleDeg: number;
  frictionPowerWatts: number;
}

export interface VehicleDamageTelemetry {
  enabled: boolean;
  enginePowerPct: number;
  suspensionHealthPct: number;
  frontAlignmentPullDeg: number;
  puncturedWheels: AllWheelId[];
  overallHealthPct: number;
  impactCooldownSec: number;
}

export interface VehicleTelemetry {
  speedKmh: number;
  speedMs: number;
  rpm: number;
  tachMaxRpm: number;
  redlineRpm: number;
  engineType: EngineType;
  cylinders: CylinderCount;
  hasTurbo: boolean;
  boostBar: number;
  maxBoostBar: number;
  fuelLevelPct: number;
  fuelRemainingUnits: number; // L for ICE, kWh for EV
  fuelCapacityUnits: number;
  fuelMassKg: number;
  instantFuelRatePerHour: number; // L/h for ICE, kW for EV (negative = regen)
  instantConsumptionPer100Km: number; // L/100km or kWh/100km (negative = regen)
  consumptionUnit: 'L/100km' | 'kWh/100km';
  engineStalled: boolean;
  infiniteFuel: boolean;
  electricPowerPct: number; // -35..+100 for Electric kW/% gauge (negative = regen)
  gear: number; // -1 = R, 0 = N, 1..gearCount = forward
  gearCount: number;
  gearLabel: string;
  shiftMode: ShiftMode;
  steerWheelAngleRad: number;
  frontSteerAngleRad: number;
  gLongitudinal: number;
  gLateral: number;
  gVertical: number;
  pitchRad: number;
  rollRad: number;
  yawRad: number;
  posX: number;
  posY: number;
  posZ: number;
  chassisCenterOffsetZ: number; // local Z offset of wheelbase midpoint relative to CoG
  aeroDownforceKg: number;
  ambientTempC: number;
  airDensityKgM3: number;
  surfaceWetness: number;
  weather: WeatherCondition;
  windSpeedKmh: number;
  windDirectionDeg: number;
  crosswindForceN: number;
  wheels: Record<WheelId, WheelTelemetry>;
  allWheels: WheelTelemetry[];
  axleCount: AxleCount;
  totalMassKg: number;
  differentialType: DifferentialType;
  brakeType: BrakeType;
  brakeDiscDiameterMm: number;
  brakeBiasFront: number;
  throttleApplied: number;
  brakeApplied: number;
  handbrakeApplied: boolean;
  wheelRadiusM: number;
  wheelWidthM: number;
  tireProfilePct: number;
  wheelbaseM: number;
  trackWidthM: number;
  absEnabled: boolean;
  tcsEnabled: boolean;
  espEnabled: boolean;
  absLevel: AidLevel;
  tcsLevel: AidLevel;
  espLevel: AidLevel;
  absActive: boolean;
  tcsActive: boolean;
  espActive: boolean;
  isOverturned: boolean;
  waterDepthM: number;
  waterSplashIntensity: number;
  damage: VehicleDamageTelemetry;
}

export type RoadDefectKind = 'manhole' | 'patch' | 'bump';

export interface RoadDefectEvent {
  kind: RoadDefectKind;
  wheelId: AllWheelId;
  isLeft: boolean;
  isFront: boolean;
  strength: number; // 0..1
  wetness: number; // 0..1
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

interface WheelConfig {
  id: AllWheelId;
  axleIndex: number;
  isFront: boolean;
  isLeft: boolean;
  label: string;
  mountLocal: Vec3;
  steerRatio: number;
  driveShare: number;
  brakeBiasShare: number; // share of total vehicle braking torque assigned to this wheel's axle
  springStiffness: number;
  bumpDamper: number;
  reboundDamper: number;
  restLength: number;
  radius: number;
  inertia: number;
}

interface WheelRuntime {
  compression: number;
  prevCompression: number;
  omega: number;
  spinAngle: number;
  steerAngle: number;
  telemetry: WheelTelemetry;
  smoothLoadKg: number;
  smoothUtil: number;
  smoothMu: number;
  tempC: number;
  smoothTempC: number;
  surfaceTempC: number;
  smoothSurfaceTempC: number;
  prevSurfaceLabel: string;
  prevGroundHeight: number | null;
  lastDefectEventTimeSec: number;
}

const GRAVITY = 9.81;
const BASE_MASS_KG = 1380;
const BASE_INERTIA_XX = 2150;
const BASE_INERTIA_YY = 2550;
const BASE_INERTIA_ZZ = 540;

function rotateVecByQuat(v: Vec3, q: Quat, out: Vec3): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  out.x = v.x + q.w * tx + (q.y * tz - q.z * ty);
  out.y = v.y + q.w * ty + (q.z * tx - q.x * tz);
  out.z = v.z + q.w * tz + (q.x * ty - q.y * tx);
  return out;
}

function rotateVecByInvQuat(v: Vec3, q: Quat, out: Vec3): Vec3 {
  const qx = -q.x;
  const qy = -q.y;
  const qz = -q.z;
  const qw = q.w;
  const tx = 2 * (qy * v.z - qz * v.y);
  const ty = 2 * (qz * v.x - qx * v.z);
  const tz = 2 * (qx * v.y - qy * v.x);
  out.x = v.x + qw * tx + (qy * tz - qz * ty);
  out.y = v.y + qw * ty + (qz * tx - qx * tz);
  out.z = v.z + qw * tz + (qx * ty - qy * tx);
  return out;
}

function normalizeQuat(q: Quat): void {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len > 1e-9) {
    const inv = 1 / len;
    q.x *= inv;
    q.y *= inv;
    q.z *= inv;
    q.w *= inv;
  } else {
    q.x = 0;
    q.y = 0;
    q.z = 0;
    q.w = 1;
  }
}

function integrateQuat(q: Quat, worldOmega: Vec3, dt: number): void {
  const halfDt = 0.5 * dt;
  const wx = worldOmega.x;
  const wy = worldOmega.y;
  const wz = worldOmega.z;
  const dx = (wx * q.w + wy * q.z - wz * q.y) * halfDt;
  const dy = (wy * q.w + wz * q.x - wx * q.z) * halfDt;
  const dz = (wz * q.w + wx * q.y - wy * q.x) * halfDt;
  const dw = (-wx * q.x - wy * q.y - wz * q.z) * halfDt;
  q.x += dx;
  q.y += dy;
  q.z += dz;
  q.w += dw;
  normalizeQuat(q);
}

function cloneSetupNormalized(raw: VehicleSetup): VehicleSetup {
  const bodyType = raw.bodyType && raw.bodyType in VEHICLE_BODY_TEMPLATES ? raw.bodyType : 'sportiva';
  const tpl = VEHICLE_BODY_TEMPLATES[bodyType];
  const dims = raw.dimensions ? { ...tpl.dimensions, ...raw.dimensions } : { ...tpl.dimensions };
  const shape = raw.bodyShape ? { ...tpl.bodyShape, ...raw.bodyShape } : { ...tpl.bodyShape };
  const legacySusp = raw.suspensionSetup ? SUSPENSION_PROFILES[raw.suspensionSetup] : null;
  const susp = raw.suspension
    ? { ...tpl.suspension, ...raw.suspension }
    : legacySusp
      ? {
          rideHeightM: legacySusp.restLengthM,
          springStiffnessMult: legacySusp.springMult,
          damperMult: legacySusp.damperMult,
          antiRollBarMult: legacySusp.arbMult,
        }
      : { ...tpl.suspension };

  const axleCount: AxleCount =
    raw.axleCount === 2 || raw.axleCount === 3 || raw.axleCount === 4
      ? raw.axleCount
      : tpl.defaultAxleCount;

  const brakes = raw.brakes
    ? { ...raw.brakes }
    : {
        brakeType: tpl.defaultBrakeType,
        discDiameterMm: tpl.defaultDiscMm,
        brakeBiasFront: 0.64,
        autoBias: true,
        engineBrakingMult: 1.0,
      };

  const cylinders: CylinderCount =
    raw.cylinders === 2 ||
    raw.cylinders === 3 ||
    raw.cylinders === 4 ||
    raw.cylinders === 6 ||
    raw.cylinders === 8 ||
    raw.cylinders === 12
      ? raw.cylinders
      : tpl.defaultCylinders;

  const gearCount = resolveGearCount({ ...raw, engineType: raw.engineType ?? tpl.defaultEngineType });

  const normalized: VehicleSetup = {
    ...raw,
    bodyType,
    axleCount,
    cylinders,
    gearCount,
    tankCapacityL:
      typeof raw.tankCapacityL === 'number' && Number.isFinite(raw.tankCapacityL)
        ? Math.max(12, Math.min(250, raw.tankCapacityL))
        : tpl.defaultTankCapacityL,
    batteryCapacityKwh:
      typeof raw.batteryCapacityKwh === 'number' && Number.isFinite(raw.batteryCapacityKwh)
        ? Math.max(4, Math.min(130, raw.batteryCapacityKwh))
        : tpl.defaultBatteryCapacityKwh,
    infiniteFuel: typeof raw.infiniteFuel === 'boolean' ? raw.infiniteFuel : false,
    shiftMode:
      raw.shiftMode === 'eco' ||
      raw.shiftMode === 'sport' ||
      raw.shiftMode === 'manual'
        ? raw.shiftMode
        : 'standard',
    differentialType: raw.differentialType ?? tpl.defaultDifferential,
    payloadKg: typeof raw.payloadKg === 'number' ? Math.max(0, Math.min(3500, raw.payloadKg)) : 0,
    tireWidth: raw.tireWidth ?? sectionWidthToTireWidthTier(dims.tireSectionWidthMm),
    dimensions: dims,
    bodyShape: shape,
    suspension: susp,
    brakes,
    aids: raw.aids
      ? {
          abs: normalizeAidLevel(raw.aids.abs),
          tcs: normalizeAidLevel(raw.aids.tcs),
          esp: normalizeAidLevel(raw.aids.esp),
        }
      : { abs: 'full', tcs: 'full', esp: 'full' },
  };

  // Preserve explicit test overrides on massKg when provided, otherwise keep component mass synced
  if (typeof raw.massKg === 'number' && Number.isFinite(raw.massKg) && raw.massKg > 0) {
    return normalized;
  }
  return recalculateVehicleSetupMass(normalized);
}

function makeInitialWheelTelemetry(cfg: WheelConfig): WheelTelemetry {
  const defSpec = getTerrainSampleAt(0, 0, {
    levels: DEFAULT_SURFACE_LEVELS,
    globalOverride: null,
  }).surface;

  return {
    id: cfg.id,
    axleIndex: cfg.axleIndex,
    isFront: cfg.isFront,
    isLeft: cfg.isLeft,
    label: cfg.label,
    surfaceType: defSpec.type,
    surfaceLabel: defSpec.label,
    surfaceLevel: defSpec.level,
    levelLabel: defSpec.levelLabel,
    verticalLoadKg: 345,
    gripState: 'grip',
    utilization: 0,
    aquaplaningLoss: 0,
    effectiveMu: defSpec.peakGripMu,
    suspensionCompression: 0.34,
    suspensionTravelM: 0.15,
    steerAngleRad: 0,
    spinAngleRad: 0,
    omegaRadS: 0,
    worldX: cfg.mountLocal.x,
    worldY: cfg.radius,
    worldZ: cfg.mountLocal.z,
    onRamp: false,
    tireTempC: DEFAULT_ENVIRONMENT_CONFIG.temperatureC,
    tireSurfaceTempC: DEFAULT_ENVIRONMENT_CONFIG.temperatureC,
    thermalState: getTireThermalState(
      DEFAULT_VEHICLE_SETUP.tireCompound,
      DEFAULT_ENVIRONMENT_CONFIG.temperatureC
    ),
    isBlackIce: false,
    slipRatio: 0,
    slipAngleDeg: 0,
    frictionPowerWatts: 0,
  };
}

export class VehiclePhysicsEngine {
  public pos: Vec3 = { x: 0, y: 0.58, z: 42 };
  public vel: Vec3 = { x: 0, y: 0, z: 0 };
  public quat: Quat = { x: 0, y: 0, z: 0, w: 1 };
  public angVel: Vec3 = { x: 0, y: 0, z: 0 };

  public gear: number = 1;
  public rpm: number = 850;
  public smoothedThrottle: number = 0;
  public smoothedBrake: number = 0;
  public smoothedSteer: number = 0;
  public steerWheelAngleRad: number = 0;

  private vehicleSetup: VehicleSetup = cloneSetupNormalized(DEFAULT_VEHICLE_SETUP);
  private engineeringEst: VehicleEngineeringEstimate = computeVehicleEngineeringEstimate(
    this.vehicleSetup
  );
  private massKg: number = DEFAULT_VEHICLE_SETUP.massKg;
  private inertiaXX: number = BASE_INERTIA_XX;
  private inertiaYY: number = BASE_INERTIA_YY;
  private inertiaZZ: number = BASE_INERTIA_ZZ;
  private arbFrontStiffness: number = 11200;
  private arbRearStiffness: number = 9200;
  private chassisCenterOffsetZ: number = 0;
  private wheelbaseM: number = DEFAULT_VEHICLE_SETUP.dimensions.wheelbaseM;
  private trackWidthM: number = DEFAULT_VEHICLE_SETUP.dimensions.trackWidthM;
  private wheelConfigs: Record<AllWheelId, WheelConfig>;
  private activeWheelIds: AllWheelId[] = ['FL', 'FR', 'RL', 'RR'];
  private axlePairs: Array<{
    axleIndex: number;
    isFront: boolean;
    leftId: AllWheelId;
    rightId: AllWheelId;
  }> = [];

  private prevWorldVel: Vec3 = { x: 0, y: 0, z: 0 };
  private gLong: number = 0;
  private gLat: number = 0;
  private gVert: number = 1;
  private handbrakeApplied: boolean = false;
  private aeroDownforceN: number = 0;
  private electricPowerPct: number = 0;
  private crosswindForceN: number = 0;
  private surfaceWetness: number = 0;
  private brakeStopHoldActive: boolean = false;
  private environmentConfig: EnvironmentConfig = { ...DEFAULT_ENVIRONMENT_CONFIG };

  // Electronic Driving Aids runtime latch timers (seconds)
  private absActiveTimer: number = 0;
  private tcsActiveTimer: number = 0;
  private espActiveTimer: number = 0;
  private absPulsePhase: number = 0;
  private shiftCooldownTimer: number = 0;
  private shiftCutTimer: number = 0;
  private shiftCutTotal: number = 0.12;
  private shiftRevMatchTimer: number = 0;

  private hudSpeedKmh: number = 0;
  private hudRpm: number = 850;
  private hudGLong: number = 0;
  private hudGLat: number = 0;
  private hudPitchRad: number = 0;
  private hudRollRad: number = 0;
  private hudAeroDownforceKg: number = 0;

  // Engine 2.0: Turbo Boost, Fuel/Battery Weight, Consumption & Stall state
  private fullSetupMassKg: number = DEFAULT_VEHICLE_SETUP.massKg;
  private fullFuelMassKg: number =
    DEFAULT_VEHICLE_SETUP.tankCapacityL * ENGINE_SPECS[DEFAULT_VEHICLE_SETUP.engineType].fuelDensityKgPerL;
  private currentFuelMassKg: number =
    DEFAULT_VEHICLE_SETUP.tankCapacityL * ENGINE_SPECS[DEFAULT_VEHICLE_SETUP.engineType].fuelDensityKgPerL;
  private fuelCapacityUnits: number = DEFAULT_VEHICLE_SETUP.tankCapacityL;
  private fuelRemainingUnits: number = DEFAULT_VEHICLE_SETUP.tankCapacityL;
  private fuelLevelPct: number = 100;
  private boostBar: number = 0;
  private instantFuelRatePerHour: number = 0;
  private instantConsumptionPer100Km: number = 0;
  private hudConsumptionPer100Km: number = 0;
  private hudBoostBar: number = 0;
  private engineStalled: boolean = false;

  // Rollover & Optional Mechanical Damage state
  private overturnedTimer: number = 0;
  private damageEnabled: boolean = false;
  private enginePowerPct: number = 100;
  private suspensionHealthPct: number = 100;
  private frontAlignmentPullDeg: number = 0;
  private puncturedWheels = new Set<AllWheelId>();
  private damageHitCooldown: number = 0;

  // Road imperfection / manhole / patch 240Hz feedback & latched audio events
  private simClockSec: number = 0;
  private bumpSteerKickRad: number = 0;
  private roadDefectEvents: RoadDefectEvent[] = [];
  private waterDepthM: number = 0;
  private waterSplashIntensity: number = 0;

  private wheels: Record<AllWheelId, WheelRuntime>;
  private surfaceConfig: ProvingGroundConfig = {
    levels: { ...DEFAULT_SURFACE_LEVELS },
    globalOverride: null,
  };
  private customTrack: CustomTrack | null = null;
  private customTrackBoundM: number = 600;
  private unboundedWorld: boolean = false;
  private customGroundSampler:
    | ((x: number, z: number, yHint: number, speedMs: number) => TerrainSample)
    | null = null;
  private customHorizontalCollider: CustomHorizontalCollider | null = null;

  // Scratch objects to keep allocations tiny in 240Hz loop
  private _forceWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _torqueWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _torqueLocal: Vec3 = { x: 0, y: 0, z: 0 };
  private _rWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _velWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _velLocal: Vec3 = { x: 0, y: 0, z: 0 };
  private _normalWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _normalLocal: Vec3 = { x: 0, y: 0, z: 0 };
  private _chassisLocalVel: Vec3 = { x: 0, y: 0, z: 0 };
  private _worldAccel: Vec3 = { x: 0, y: 0, z: 0 };
  private _localAccel: Vec3 = { x: 0, y: 0, z: 0 };
  private _windWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _windLocal: Vec3 = { x: 0, y: 0, z: 0 };
  private _windForceLocal: Vec3 = { x: 0, y: 0, z: 0 };
  private _windForceWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _windTorqueLocal: Vec3 = { x: 0, y: 0, z: 0 };
  private _windTorqueWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _aeroTorqueWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _chassisUpLocal: Vec3 = { x: 0, y: 1, z: 0 };
  private _chassisUpWorld: Vec3 = { x: 0, y: 1, z: 0 };
  private _fwdLocal: Vec3 = { x: 0, y: 0, z: -1 };
  private _fwdWorld: Vec3 = { x: 0, y: 0, z: -1 };
  private _hullLocalPt: Vec3 = { x: 0, y: 0, z: 0 };
  private _hullRWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _hullForceWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _hullTorqueWorld: Vec3 = { x: 0, y: 0, z: 0 };
  private _hullTorqueLocal: Vec3 = { x: 0, y: 0, z: 0 };

  constructor() {
    this.wheelConfigs = this.buildWheelConfigs(this.vehicleSetup);
    this.wheels = {
      FL: this.createWheelRuntime(this.wheelConfigs.FL),
      FR: this.createWheelRuntime(this.wheelConfigs.FR),
      F2L: this.createWheelRuntime(this.wheelConfigs.F2L),
      F2R: this.createWheelRuntime(this.wheelConfigs.F2R),
      RL: this.createWheelRuntime(this.wheelConfigs.RL),
      RR: this.createWheelRuntime(this.wheelConfigs.RR),
      R2L: this.createWheelRuntime(this.wheelConfigs.R2L),
      R2R: this.createWheelRuntime(this.wheelConfigs.R2R),
    };
    this.applyDerivedVehicleParameters(this.vehicleSetup);
    this.reset();
  }

  private buildWheelConfigs(setup: VehicleSetup): Record<AllWheelId, WheelConfig> {
    const layout = getAxleWheelLayoutForSetup(setup);
    const est = computeVehicleEngineeringEstimate(setup);
    this.engineeringEst = est;
    this.wheelbaseM = layout.wheelbaseM;
    this.trackWidthM = Math.max(1.12, Math.min(2.25, setup.dimensions.trackWidthM));

    const susp = setup.suspension;

    // Proportional mass scaling keeps static sag ~25-32% even on 4000-8500 kg vans & trucks!
    const massRatio = this.massKg / BASE_MASS_KG;
    const massDampScale = Math.sqrt(massRatio);

    const frontSlots = layout.slots.filter((s) => s.isFront);
    const rearSlots = layout.slots.filter((s) => !s.isFront);
    const frontAxleCount = Math.max(1, frontSlots.length / 2);
    const rearAxleCount = Math.max(1, rearSlots.length / 2);

    const staticSusp = computeStaticSuspensionGeometry(setup);
    const mountY = staticSusp.mountY;
    const restLength = staticSusp.restLength;

    // Scale spring stiffness cleanly by mass & front/rear weight share and divide across multi-axles
    const frontWeightShareNorm = est.frontWeightRatio / 0.55;
    const rearWeightShareNorm = est.rearWeightRatio / 0.45;
    const frontSpring =
      (26500 * susp.springStiffnessMult * massRatio * frontWeightShareNorm) / frontAxleCount;
    const rearSpring =
      (24200 * susp.springStiffnessMult * massRatio * rearWeightShareNorm) / rearAxleCount;

    const frontBump = (2500 * susp.damperMult * massDampScale) / Math.sqrt(frontAxleCount);
    const frontRebound = (3250 * susp.damperMult * massDampScale) / Math.sqrt(frontAxleCount);
    const rearBump = (2300 * susp.damperMult * massDampScale) / Math.sqrt(rearAxleCount);
    const rearRebound = (3000 * susp.damperMult * massDampScale) / Math.sqrt(rearAxleCount);

    this.chassisCenterOffsetZ = 0.5 * (layout.frontZ + layout.rearZ);

    const halfTrack = this.trackWidthM * 0.5;
    const wheelR = est.wheelRadiusM;
    const wheelInertia =
      1.35 * Math.pow(wheelR / 0.34, 2) * (0.75 + 0.25 * (est.tireWidthM / 0.24));

    const map = {} as Record<AllWheelId, WheelConfig>;
    // Populate fallback entries for all 8 IDs first
    for (const id of ALL_WHEEL_IDS) {
      const isFront = id === 'FL' || id === 'FR' || id === 'F2L' || id === 'F2R';
      const isLeft = id === 'FL' || id === 'F2L' || id === 'RL' || id === 'R2L';
      map[id] = {
        id,
        axleIndex: isFront ? 0 : 1,
        isFront,
        isLeft,
        label: id,
        mountLocal: {
          x: isLeft ? -halfTrack : halfTrack,
          y: mountY,
          z: isFront ? layout.frontZ : layout.rearZ,
        },
        steerRatio: isFront ? 1 : 0,
        driveShare: 0,
        brakeBiasShare: 0.25,
        springStiffness: isFront ? frontSpring : rearSpring,
        bumpDamper: isFront ? frontBump : rearBump,
        reboundDamper: isFront ? frontRebound : rearRebound,
        restLength,
        radius: wheelR,
        inertia: wheelInertia * (isFront ? 1 : 1.04),
      };
    }

    this.activeWheelIds = [];
    this.axlePairs = [];
    const byAxle = new Map<
      number,
      { axleIndex: number; isFront: boolean; leftId?: AllWheelId; rightId?: AllWheelId }
    >();

    for (const slot of layout.slots) {
      this.activeWheelIds.push(slot.id);
      map[slot.id] = {
        id: slot.id,
        axleIndex: slot.axleIndex,
        isFront: slot.isFront,
        isLeft: slot.isLeft,
        label: slot.label,
        mountLocal: {
          x: slot.isLeft ? -halfTrack : halfTrack,
          y: mountY,
          z: slot.mountZ,
        },
        steerRatio: slot.steerRatio,
        driveShare: slot.driveShare,
        brakeBiasShare: slot.brakeBiasShare,
        springStiffness: slot.isFront ? frontSpring : rearSpring,
        bumpDamper: slot.isFront ? frontBump : rearBump,
        reboundDamper: slot.isFront ? frontRebound : rearRebound,
        restLength,
        radius: wheelR,
        inertia: wheelInertia * (slot.isFront ? 1 : 1.04),
      };

      const entry = byAxle.get(slot.axleIndex) ?? {
        axleIndex: slot.axleIndex,
        isFront: slot.isFront,
      };
      if (slot.isLeft) entry.leftId = slot.id;
      else entry.rightId = slot.id;
      byAxle.set(slot.axleIndex, entry);
    }

    for (const pair of Array.from(byAxle.values()).sort((a, b) => a.axleIndex - b.axleIndex)) {
      if (pair.leftId && pair.rightId) {
        this.axlePairs.push({
          axleIndex: pair.axleIndex,
          isFront: pair.isFront,
          leftId: pair.leftId,
          rightId: pair.rightId,
        });
      }
    }

    return map;
  }

  private syncMassFromFuelLevel(): void {
    const spec = ENGINE_SPECS[this.vehicleSetup.engineType];
    const remainingFrac =
      this.fuelCapacityUnits > 0
        ? Math.max(0, Math.min(1, this.fuelRemainingUnits / this.fuelCapacityUnits))
        : 1;
    this.fuelLevelPct = remainingFrac * 100;
    if (this.vehicleSetup.engineType === 'electric') {
      this.currentFuelMassKg = 0;
      this.massKg = this.fullSetupMassKg;
    } else {
      this.currentFuelMassKg = this.fuelRemainingUnits * spec.fuelDensityKgPerL;
      const burnedKg = Math.max(0, this.fullFuelMassKg - this.currentFuelMassKg);
      this.massKg = Math.max(420, Math.min(8500, this.fullSetupMassKg - burnedKg));
    }
  }

  private applyDerivedVehicleParameters(setup: VehicleSetup, prevEngineType?: EngineType): void {
    const est = computeVehicleEngineeringEstimate(setup);
    this.engineeringEst = est;
    this.fullSetupMassKg = Math.max(420, Math.min(8500, setup.massKg || est.suggestedMassKg));

    const spec = ENGINE_SPECS[setup.engineType];
    const prevFrac =
      prevEngineType !== undefined &&
      ((prevEngineType === 'electric') !== (setup.engineType === 'electric'))
        ? 1
        : this.fuelCapacityUnits > 0
          ? Math.max(0, Math.min(1, this.fuelRemainingUnits / this.fuelCapacityUnits))
          : 1;

    const newCapacity =
      setup.engineType === 'electric'
        ? Math.max(4, Math.min(130, setup.batteryCapacityKwh ?? 80))
        : Math.max(12, Math.min(250, setup.tankCapacityL ?? 65));
    this.fuelCapacityUnits = newCapacity;
    this.fuelRemainingUnits = newCapacity * prevFrac;
    this.fullFuelMassKg =
      setup.engineType === 'electric' ? 0 : newCapacity * spec.fuelDensityKgPerL;
    this.engineStalled = !setup.infiniteFuel && this.fuelRemainingUnits <= 1e-6;
    this.syncMassFromFuelLevel();

    const massRatio = this.massKg / BASE_MASS_KG;
    const wbScale = Math.pow(setup.dimensions.wheelbaseM / 2.72, 1.8);
    const trackScale = Math.pow(setup.dimensions.trackWidthM / 1.60, 1.8);
    const heightScale = 0.72 + 0.28 * Math.pow(est.effectiveCoGHeightM / 0.55, 1.25);

    const yawFactor = setup.enginePosition === 'mid' ? 0.90 : 1.04;
    const rollFactor = setup.engineType === 'electric' ? 0.88 : 1.0;

    this.inertiaXX = BASE_INERTIA_XX * massRatio * wbScale * heightScale;
    this.inertiaYY = BASE_INERTIA_YY * massRatio * (0.65 * wbScale + 0.35 * trackScale) * yawFactor;
    this.inertiaZZ = BASE_INERTIA_ZZ * massRatio * trackScale * heightScale * rollFactor;

    const frontAxles = Math.max(1, this.vehicleSetup.axleCount === 4 ? 2 : 1);
    const rearAxles = Math.max(1, (this.vehicleSetup.axleCount ?? 2) - frontAxles);
    // Keep ARB stiffness scaled sub-linearly with mass (NOT multiplied by rollArmScale)
    // so taller vehicles naturally exhibit larger body lean while roll-center physics prevents rollover
    const arbMassScale = Math.pow(massRatio, 0.58);
    const frontArbBase = setup.bodyType === 'sportiva' ? 7200 : 6200;
    const rearArbBase = setup.bodyType === 'sportiva' ? 4300 : 5200;
    const arbSplit = resolveFrontRearArbMult(setup.suspension);
    this.arbFrontStiffness = (frontArbBase * arbSplit.front * arbMassScale) / frontAxles;
    this.arbRearStiffness = (rearArbBase * arbSplit.rear * arbMassScale) / rearAxles;

    this.wheelConfigs = this.buildWheelConfigs(setup);
    for (const id of this.activeWheelIds) {
      const cfg = this.wheelConfigs[id];
      const wr = this.wheels[id];
      wr.telemetry.id = cfg.id;
      wr.telemetry.axleIndex = cfg.axleIndex;
      wr.telemetry.isFront = cfg.isFront;
      wr.telemetry.isLeft = cfg.isLeft;
      wr.telemetry.label = cfg.label;
    }
  }

  private createWheelRuntime(cfg: WheelConfig): WheelRuntime {
    const tel = makeInitialWheelTelemetry(cfg);
    return {
      compression: 0.14,
      prevCompression: 0.14,
      omega: 0,
      spinAngle: 0,
      steerAngle: 0,
      telemetry: tel,
      smoothLoadKg: tel.verticalLoadKg,
      smoothUtil: 0,
      smoothMu: tel.effectiveMu,
      tempC: DEFAULT_ENVIRONMENT_CONFIG.temperatureC,
      smoothTempC: DEFAULT_ENVIRONMENT_CONFIG.temperatureC,
      surfaceTempC: DEFAULT_ENVIRONMENT_CONFIG.temperatureC,
      smoothSurfaceTempC: DEFAULT_ENVIRONMENT_CONFIG.temperatureC,
      prevSurfaceLabel: tel.surfaceLabel,
      prevGroundHeight: null,
      lastDefectEventTimeSec: -10,
    };
  }

  /**
   * Returns and clears all road defect impacts (manholes, patches, sharp bumps)
   * recorded across 240 Hz physics substeps since the previous call.
   */
  public consumeRoadDefectEvents(): RoadDefectEvent[] {
    if (this.roadDefectEvents.length === 0) return [];
    const out = this.roadDefectEvents;
    this.roadDefectEvents = [];
    return out;
  }

  public setVehicleSetup(setup: VehicleSetup): void {
    const normalized = cloneSetupNormalized(setup);
    const prevEngineType = this.vehicleSetup.engineType;
    this.vehicleSetup = normalized;
    this.applyDerivedVehicleParameters(this.vehicleSetup, prevEngineType);

    if (this.vehicleSetup.engineType === 'electric') {
      this.gear = this.gear === -1 ? -1 : 1;
    } else if (this.gear >= 1) {
      const maxGear = resolveGearCount(this.vehicleSetup);
      this.gear = Math.max(1, Math.min(maxGear, this.gear));
    } else if (prevEngineType !== this.vehicleSetup.engineType) {
      this.gear = Math.max(1, Math.min(resolveGearCount(this.vehicleSetup), this.gear === -1 ? 1 : this.gear));
    }

    if (!ENGINE_SPECS[this.vehicleSetup.engineType].hasTurbo) {
      this.boostBar = 0;
      this.hudBoostBar = 0;
    }

    const spec = ENGINE_SPECS[this.vehicleSetup.engineType];
    const pt = resolveEffectivePowertrain(this.vehicleSetup);
    this.rpm = this.engineStalled
      ? 0
      : Math.max(spec.idleRpm, Math.min(pt.redlineRpm, this.rpm));

    // Immediately sync world coordinates for all active wheels so newly added axles (3/4 axles)
    // never briefly report stale (0, 0, 0) coordinates on the very first rendered frame
    const tempWorld: Vec3 = { x: 0, y: 0, z: 0 };
    for (const id of this.activeWheelIds) {
      const cfg = this.wheelConfigs[id];
      const wr = this.wheels[id];
      rotateVecByQuat(cfg.mountLocal, this.quat, tempWorld);
      wr.telemetry.worldX = this.pos.x + tempWorld.x;
      wr.telemetry.worldY = this.pos.y + tempWorld.y - (cfg.restLength - wr.compression);
      wr.telemetry.worldZ = this.pos.z + tempWorld.z;
    }

    // If parked while editing in Officina, settle suspension silently & snap HUD smoothing
    const absSpeedMs = Math.hypot(this.vel.x, this.vel.z);
    if (absSpeedMs < 0.35) {
      const cfgFL = this.wheelConfigs.FL;
      // Gently adjust chassis Y if ground clearance/wheel radius changed drastically
      const targetRestY = cfgFL.radius + cfgFL.restLength * 0.68 - cfgFL.mountLocal.y;
      const rawGroundSample = this.customGroundSampler
        ? this.customGroundSampler(this.pos.x, this.pos.z, this.pos.y, 0)
        : this.customTrack
          ? getTrackTerrainSampleAt(this.customTrack, this.pos.x, this.pos.z, this.pos.y, 0)
          : getTerrainSampleAt(this.pos.x, this.pos.z, this.surfaceConfig, 0);
      this.pos.y = rawGroundSample.height + targetRestY;
      this.vel.x = 0;
      this.vel.y = 0;
      this.vel.z = 0;
      this.angVel.x = 0;
      this.angVel.y = 0;
      this.angVel.z = 0;

      for (let i = 0; i < 120; i++) {
        this.stepSubstep(1 / 240, { throttle: 0, brake: 0, steer: 0, handbrake: true });
      }
      this.handbrakeApplied = false;
      this.vel.x = 0;
      this.vel.y = 0;
      this.vel.z = 0;
      this.angVel.x = 0;
      this.angVel.y = 0;
      this.angVel.z = 0;
      for (const id of this.activeWheelIds) {
        const wr = this.wheels[id];
        wr.smoothLoadKg = wr.telemetry.verticalLoadKg;
        wr.smoothUtil = wr.telemetry.utilization;
        wr.smoothMu = wr.telemetry.effectiveMu;
        wr.smoothTempC = wr.tempC;
        wr.surfaceTempC = wr.tempC;
        wr.smoothSurfaceTempC = wr.tempC;
      }
    }
  }

  public getVehicleSetup(): VehicleSetup {
    return cloneSetupNormalized(this.vehicleSetup);
  }

  public getEngineeringEstimate(): VehicleEngineeringEstimate {
    return this.engineeringEst;
  }

  public setSurfaceConfig(config: ProvingGroundConfig): void {
    this.surfaceConfig = {
      levels: { ...config.levels },
      globalOverride: config.globalOverride,
    };
  }

  public getSurfaceConfig(): ProvingGroundConfig {
    return this.surfaceConfig;
  }

  public setEnvironmentConfig(config: EnvironmentConfig): void {
    this.environmentConfig = { ...config };
  }

  public getEnvironmentConfig(): EnvironmentConfig {
    return { ...this.environmentConfig };
  }

  public getSurfaceWetness(): number {
    return this.surfaceWetness;
  }

  public setSurfaceWetnessForTest(wetness: number): void {
    this.surfaceWetness = Math.max(0, Math.min(1, wetness));
  }

  public setWheelTemperaturesForTest(tempC: number): void {
    for (const id of ALL_WHEEL_IDS) {
      this.wheels[id].tempC = tempC;
      this.wheels[id].smoothTempC = tempC;
      this.wheels[id].surfaceTempC = tempC;
      this.wheels[id].smoothSurfaceTempC = tempC;
    }
  }

  public setTrack(track: CustomTrack | null): void {
    this.customTrack = track;
    if (!track) {
      this.customTrackBoundM = 600;
      return;
    }
    let maxAbsCoord = 0;
    for (let i = 0; i < track.blocks.length; i++) {
      const blk = track.blocks[i];
      const pad = (blk.roadWidthM ?? track.roadWidthM ?? 13) * 0.5 + 12;
      for (const u of [0, 0.25, 0.5, 0.75, 1]) {
        const c = evalLocalCenterline(blk, u);
        const pt = localPointToWorld(blk, c.x, c.y, c.z);
        maxAbsCoord = Math.max(
          maxAbsCoord,
          Math.abs(pt.wx) + pad,
          Math.abs(pt.wz) + pad
        );
      }
    }
    if (track.scenery) {
      for (let i = 0; i < track.scenery.length; i++) {
        const s = track.scenery[i];
        maxAbsCoord = Math.max(maxAbsCoord, Math.abs(s.x) + 30, Math.abs(s.z) + 30);
      }
    }
    this.customTrackBoundM = Math.max(600, Math.ceil(maxAbsCoord + 150));
  }

  public getTrackBoundM(): number {
    return this.customTrack || this.customGroundSampler
      ? this.customTrackBoundM
      : PROVING_GROUND_HALF_SIZE - 4.5;
  }

  public getTrack(): CustomTrack | null {
    return this.customTrack;
  }

  public setCustomGroundSampler(
    sampler: ((x: number, z: number, yHint: number, speedMs: number) => TerrainSample) | null,
    customBoundM?: number,
    horizontalCollider: CustomHorizontalCollider | null = null
  ): void {
    this.customGroundSampler = sampler;
    this.customHorizontalCollider = sampler ? horizontalCollider : null;
    if (sampler) {
      if (customBoundM === Infinity) {
        this.unboundedWorld = true;
        this.customTrackBoundM = Infinity;
      } else {
        this.unboundedWorld = false;
        this.customTrackBoundM =
          typeof customBoundM === 'number' && Number.isFinite(customBoundM)
            ? Math.max(600, Math.min(8000, Math.ceil(customBoundM)))
            : 600;
      }
    } else {
      this.unboundedWorld = false;
      if (!this.customTrack) {
        this.customTrackBoundM = 600;
      }
    }
  }

  /**
   * Simulates a hydraulic skid-kickplate impulse at the rear axle (used exclusively by Academy Lesson 11)
   */
  public triggerKickplateImpulse(lateralRightMs: number, yawRateDeltaRadS: number): void {
    const rightWorldX = -this._fwdWorld.z;
    const rightWorldZ = this._fwdWorld.x;
    this.vel.x += rightWorldX * lateralRightMs;
    this.vel.z += rightWorldZ * lateralRightMs;
    this.angVel.y += yawRateDeltaRadS;
  }

  public refuelToFull(): void {
    this.fuelRemainingUnits = this.fuelCapacityUnits;
    this.fuelLevelPct = 100;
    this.engineStalled = false;
    this.boostBar = 0;
    this.hudBoostBar = 0;
    const engineSpec = ENGINE_SPECS[this.vehicleSetup.engineType];
    this.rpm = Math.max(this.rpm, engineSpec.idleRpm);
    this.syncMassFromFuelLevel();
  }

  public setFuelFractionForTest(fraction: number): void {
    const clamped = Math.max(0, Math.min(1, fraction));
    this.fuelRemainingUnits = this.fuelCapacityUnits * clamped;
    this.engineStalled = !this.vehicleSetup.infiniteFuel && this.fuelRemainingUnits <= 1e-6;
    if (this.engineStalled) {
      this.rpm = 0;
      this.boostBar = 0;
    }
    this.syncMassFromFuelLevel();
  }

  public setDamageEnabled(enabled: boolean): void {
    this.damageEnabled = enabled;
  }

  public isDamageEnabled(): boolean {
    return this.damageEnabled;
  }

  public repairVehicle(): void {
    this.enginePowerPct = 100;
    this.suspensionHealthPct = 100;
    this.frontAlignmentPullDeg = 0;
    this.puncturedWheels.clear();
    this.damageHitCooldown = 0;
  }

  private applyImpactDamage(opts: {
    closingSpeedMs: number;
    frontalFactor: number;
    sideSign: number;
    wheelId?: AllWheelId;
    canPuncture?: boolean;
  }): void {
    if (!this.damageEnabled || this.damageHitCooldown > 0) return;
    const minSpeed = 4.2;
    if (opts.closingSpeedMs < minSpeed) return;

    const sev = Math.min(1, (opts.closingSpeedMs - minSpeed) / 15.0);
    const frontMult = 0.55 + 0.45 * Math.max(0, Math.min(1, opts.frontalFactor));

    // Suspension arms & alignment skew
    const suspLoss = (5.5 + sev * 18.5) * frontMult;
    this.suspensionHealthPct = Math.max(35, this.suspensionHealthPct - suspLoss);
    const pullDelta = opts.sideSign * (0.65 + sev * 1.65);
    this.frontAlignmentPullDeg = Math.max(
      -3.8,
      Math.min(3.8, this.frontAlignmentPullDeg + pullDelta)
    );

    // Engine / radiator damage on significant frontal or chassis slams
    if (opts.frontalFactor >= 0.42 || sev >= 0.42) {
      const engLoss = (9.5 + sev * 26.0) * Math.max(0.45, opts.frontalFactor);
      this.enginePowerPct = Math.max(52, this.enginePowerPct - engLoss);
    }

    // Tire puncture on violent corner/curb/drop impacts
    if (opts.canPuncture !== false && opts.closingSpeedMs >= 10.2) {
      const targetWheel =
        opts.wheelId ?? (opts.sideSign < 0 ? 'FL' : 'FR');
      this.puncturedWheels.add(targetWheel);
    }

    this.damageHitCooldown = 0.30;
  }

  public rightInPlace(): void {
    rotateVecByQuat(this._fwdLocal, this.quat, this._fwdWorld);
    const fx = this._fwdWorld.x;
    const fz = this._fwdWorld.z;
    const horizLen = Math.hypot(fx, fz);
    const yawRad = horizLen >= 0.05 ? Math.atan2(-fx, -fz) : this.getEulerAngles().yaw;

    const rawGroundSample = this.customGroundSampler
      ? this.customGroundSampler(this.pos.x, this.pos.z, this.pos.y, 0)
      : this.customTrack
        ? getTrackTerrainSampleAt(this.customTrack, this.pos.x, this.pos.z, this.pos.y, 0)
        : getTerrainSampleAt(this.pos.x, this.pos.z, this.surfaceConfig, 0);

    const cfgFL = this.wheelConfigs.FL;
    const halfYaw = yawRad * 0.5;
    this.pos.y = rawGroundSample.height + cfgFL.radius + cfgFL.restLength * 0.68 - cfgFL.mountLocal.y;
    this.quat = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
    this.vel = { x: 0, y: 0, z: 0 };
    this.angVel = { x: 0, y: 0, z: 0 };
    this.prevWorldVel = { x: 0, y: 0, z: 0 };
    this.smoothedThrottle = 0;
    this.smoothedBrake = 0;
    this.smoothedSteer = 0;
    this.steerWheelAngleRad = 0;
    this.overturnedTimer = 0;
    this.shiftCooldownTimer = 0;
    this.shiftCutTimer = 0;
    this.shiftRevMatchTimer = 0;
    this.brakeStopHoldActive = false;
    this.bumpSteerKickRad = 0;
    this.roadDefectEvents = [];
    this.gear = this.gear === -1 ? 1 : Math.max(1, this.gear);

    const savedFuelUnits = this.fuelRemainingUnits;
    const savedFuelPct = this.fuelLevelPct;
    const savedStalled = this.engineStalled;
    const engineSpec = ENGINE_SPECS[this.vehicleSetup.engineType];
    this.rpm = savedStalled ? 0 : Math.max(engineSpec.idleRpm, this.rpm);

    for (const id of ALL_WHEEL_IDS) {
      const wr = this.wheels[id];
      wr.compression = 0.14;
      wr.prevCompression = 0.14;
      wr.omega = 0;
      wr.steerAngle = 0;
      wr.prevGroundHeight = null;
      wr.lastDefectEventTimeSec = -10;
    }

    for (let i = 0; i < 80; i++) {
      this.stepSubstep(1 / 240, { throttle: 0, brake: 0, steer: 0, handbrake: true });
    }

    this.handbrakeApplied = false;
    this.vel = { x: 0, y: 0, z: 0 };
    this.angVel = { x: 0, y: 0, z: 0 };
    this.prevWorldVel = { x: 0, y: 0, z: 0 };
    this.gLong = 0;
    this.gLat = 0;
    this.gVert = 1;
    this.hudSpeedKmh = 0;
    this.hudGLong = 0;
    this.hudGLat = 0;
    this.fuelRemainingUnits = savedFuelUnits;
    this.fuelLevelPct = savedFuelPct;
    this.engineStalled = savedStalled;
    this.syncMassFromFuelLevel();

    const { pitch, roll } = this.getEulerAngles();
    this.hudPitchRad = pitch;
    this.hudRollRad = roll;
    for (const id of this.activeWheelIds) {
      const wr = this.wheels[id];
      wr.omega = 0;
      wr.smoothLoadKg = wr.telemetry.verticalLoadKg;
      wr.smoothUtil = 0;
      wr.smoothMu = wr.telemetry.effectiveMu;
    }
  }

  public resetToTrackStart(): void {
    if (!this.customTrack) {
      this.reset(0, 42, 0, 0);
      return;
    }
    const sp = getTrackSpawnPoint(this.customTrack);
    this.reset(sp.x, sp.z, sp.yawRad, sp.y);
  }

  public reset(x: number = 0, z: number = 42, yawRad: number = 0, baseY: number = 0): void {
    const halfYaw = yawRad * 0.5;
    const cfgFL = this.wheelConfigs.FL;
    this.pos = {
      x,
      y: baseY + cfgFL.radius + cfgFL.restLength * 0.68 - cfgFL.mountLocal.y,
      z,
    };
    this.vel = { x: 0, y: 0, z: 0 };
    this.quat = { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) };
    this.angVel = { x: 0, y: 0, z: 0 };

    const engineSpec = ENGINE_SPECS[this.vehicleSetup.engineType];
    this.gear = 1;
    this.rpm = engineSpec.idleRpm;
    this.smoothedThrottle = 0;
    this.smoothedBrake = 0;
    this.smoothedSteer = 0;
    this.steerWheelAngleRad = 0;
    this.prevWorldVel = { x: 0, y: 0, z: 0 };
    this.gLong = 0;
    this.gLat = 0;
    this.gVert = 1;
    this.aeroDownforceN = 0;
    this.electricPowerPct = 0;
    this.crosswindForceN = 0;
    this.absActiveTimer = 0;
    this.tcsActiveTimer = 0;
    this.espActiveTimer = 0;
    this.absPulsePhase = 0;
    this.shiftCooldownTimer = 0;
    this.shiftCutTimer = 0;
    this.shiftRevMatchTimer = 0;
    this.fuelRemainingUnits = this.fuelCapacityUnits;
    this.fuelLevelPct = 100;
    this.brakeStopHoldActive = false;
    this.engineStalled = false;
    this.boostBar = 0;
    this.hudBoostBar = 0;
    this.instantFuelRatePerHour = 0;
    this.instantConsumptionPer100Km = 0;
    this.hudConsumptionPer100Km = 0;
    this.overturnedTimer = 0;
    this.bumpSteerKickRad = 0;
    this.roadDefectEvents = [];
    this.repairVehicle();
    this.syncMassFromFuelLevel();

    for (const id of ALL_WHEEL_IDS) {
      const wr = this.wheels[id];
      wr.compression = 0.14;
      wr.prevCompression = 0.14;
      wr.omega = 0;
      wr.spinAngle = 0;
      wr.steerAngle = 0;
      wr.tempC = this.environmentConfig.temperatureC;
      wr.smoothTempC = this.environmentConfig.temperatureC;
      wr.prevGroundHeight = null;
      wr.lastDefectEventTimeSec = -10;
    }

    for (let i = 0; i < 240; i++) {
      this.stepSubstep(1 / 240, { throttle: 0, brake: 0, steer: 0, handbrake: true });
    }
    this.handbrakeApplied = false;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.angVel.x = 0;
    this.angVel.y = 0;
    this.angVel.z = 0;
    this.prevWorldVel.x = 0;
    this.prevWorldVel.y = 0;
    this.prevWorldVel.z = 0;
    this.gLong = 0;
    this.gLat = 0;
    this.gVert = 1;
    this.absActiveTimer = 0;
    this.tcsActiveTimer = 0;
    this.espActiveTimer = 0;
    this.hudSpeedKmh = 0;
    this.hudRpm = engineSpec.idleRpm;
    this.hudGLong = 0;
    this.hudGLat = 0;
    this.hudAeroDownforceKg = 0;
    this.fuelRemainingUnits = this.fuelCapacityUnits;
    this.fuelLevelPct = 100;
    this.engineStalled = false;
    this.boostBar = 0;
    this.hudBoostBar = 0;
    this.hudConsumptionPer100Km = 0;
    this.syncMassFromFuelLevel();
    const { pitch, roll } = this.getEulerAngles();
    this.hudPitchRad = pitch;
    this.hudRollRad = roll;
    for (const id of ALL_WHEEL_IDS) {
      const wr = this.wheels[id];
      wr.omega = 0;
      wr.smoothLoadKg = wr.telemetry.verticalLoadKg;
      wr.smoothUtil = 0;
      wr.smoothMu = wr.telemetry.effectiveMu;
      wr.tempC = this.environmentConfig.temperatureC;
      wr.smoothTempC = this.environmentConfig.temperatureC;
    }
  }

  public step(dt: number, input: ControlInput): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const fixedDt = 1 / 240;
    let remaining = clampedDt;
    let isFirstSubstep = true;
    while (remaining > 1e-6) {
      const subDt = Math.min(fixedDt, remaining);
      const substepInput =
        isFirstSubstep || (!input.shiftUp && !input.shiftDown)
          ? input
          : { ...input, shiftUp: false, shiftDown: false };
      this.stepSubstep(subDt, substepInput);
      isFirstSubstep = false;
      remaining -= subDt;
    }
  }

  public stepSubstep(dt: number, input: ControlInput): void {
    this.handbrakeApplied = input.handbrake;
    const setup = this.vehicleSetup;
    const est = this.engineeringEst;
    const engineSpec = ENGINE_SPECS[setup.engineType];
    const pt = resolveEffectivePowertrain(setup);
    const effectiveFinalDrive = pt.effectiveFinalDrive;
    const aeroSpec = AERO_PROFILES[setup.aeroLevel];
    const brakeSpec = BRAKE_TYPE_SPECS[setup.brakes.brakeType];
    const diffSpec = DIFFERENTIAL_SPECS[setup.differentialType];
    const massRatio = this.massKg / BASE_MASS_KG;

    this.absActiveTimer = Math.max(0, this.absActiveTimer - dt);
    this.tcsActiveTimer = Math.max(0, this.tcsActiveTimer - dt);
    this.espActiveTimer = Math.max(0, this.espActiveTimer - dt);
    this.absPulsePhase = (this.absPulsePhase + dt * 16) % 1;
    this.shiftCooldownTimer = Math.max(0, this.shiftCooldownTimer - dt);
    this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
    this.shiftRevMatchTimer = Math.max(0, this.shiftRevMatchTimer - dt);
    this.damageHitCooldown = Math.max(0, this.damageHitCooldown - dt);
    this.simClockSec += dt;
    this.bumpSteerKickRad *= Math.exp(-12.5 * dt);
    if (Math.abs(this.bumpSteerKickRad) < 1e-5) this.bumpSteerKickRad = 0;

    rotateVecByQuat(this._chassisUpLocal, this.quat, this._chassisUpWorld);
    rotateVecByQuat(this._fwdLocal, this.quat, this._fwdWorld);

    // 1. Progressive input smoothing (pneumatic air brakes on heavy vehicles build pressure slower than hydraulic)
    const callerShapedPedals = Boolean(input.analogPedals || input.keyboardPedals);
    const throttleRate = callerShapedPedals
      ? 28.0
      : input.throttle > this.smoothedThrottle
        ? 5.6
        : 9.0;
    this.smoothedThrottle += (input.throttle - this.smoothedThrottle) * Math.min(1, throttleRate * dt);

    const isAirHeavy = setup.brakes.brakeType === 'air_heavy';
    const brakeApplyRate = isAirHeavy
      ? input.analogPedals
        ? 2.4
        : 1.65
      : callerShapedPedals
        ? 28.0
        : 8.2;
    const brakeReleaseRate = isAirHeavy
      ? input.analogPedals
        ? 6.0
        : 4.8
      : callerShapedPedals
        ? 32.0
        : 10.5;
    const brakeRate = input.brake > this.smoothedBrake ? brakeApplyRate : brakeReleaseRate;
    this.smoothedBrake += (input.brake - this.smoothedBrake) * Math.min(1, brakeRate * dt);

    rotateVecByInvQuat(this.vel, this.quat, this._chassisLocalVel);
    const forwardSpeedMs = -this._chassisLocalVel.z;
    const absSpeedMs = Math.hypot(this.vel.x, this.vel.z);
    const absSpeedKmh = absSpeedMs * 3.6;

    // Speed-progressive steering: full maneuver lock <= 25 km/h, kinematic lateral-accel cap above for keyboard/touch.
    // Analog gamepad stick gives direct thumb control without artificial speed lock cuts or keyboard slew-in lag.
    const steerSlewIn =
      3.80 - 1.80 * Math.max(0, Math.min(1, (absSpeedKmh - 25) / 80));
    const returnHighFrac = Math.max(0, Math.min(1, (absSpeedKmh - 28) / 82));
    const steerReturn = 4.8 - 1.1 * returnHighFrac;
    const targetSteer = Math.max(-1, Math.min(1, input.steer));
    const latSlipForSteer = Math.atan2(
      this._chassisLocalVel.x,
      Math.max(4.0, Math.abs(forwardSpeedMs))
    );
    const isCountersteeringSlide =
      Math.abs(latSlipForSteer) > 0.075 &&
      (targetSteer * latSlipForSteer > 0.015 || this.smoothedSteer * latSlipForSteer > 0.015);
    if (input.wheelDirectSteer) {
      // True 1:1 steering wheel: zero slew lag, zero high-speed angle clamping
      this.smoothedSteer = targetSteer;
    } else {
      const steerRate = input.analogSteer
        ? 32.0
        : isCountersteeringSlide
          ? Math.max(4.6, steerSlewIn * 2.0)
          : Math.abs(targetSteer) > Math.abs(this.smoothedSteer) &&
            Math.sign(targetSteer) === Math.sign(this.smoothedSteer)
            ? steerSlewIn
            : steerReturn;

      this.smoothedSteer += (targetSteer - this.smoothedSteer) * Math.min(1, steerRate * dt);
    }

    const wheelbase = this.wheelbaseM;
    const baseMaxSteerRad = 0.58;
    const downforceLoadRatio = Math.max(
      0,
      this.aeroDownforceN / Math.max(3000, this.massKg * GRAVITY)
    );
    const maxLatAccel = (1.08 + Math.min(3.1, downforceLoadRatio * 1.25)) * GRAVITY;
    const speedMarginFrac = Math.max(0, Math.min(1, (absSpeedKmh - 40) / (110 - 40)));
    const slipMarginRad = 0.135 + (0.072 - 0.135) * Math.pow(speedMarginFrac, 1.8);
    const safeSteer =
      Math.atan((wheelbase * maxLatAccel) / Math.max(10, absSpeedMs * absSpeedMs)) +
      slipMarginRad;
    const countersteerMargin = isCountersteeringSlide
      ? Math.min(0.32, (Math.abs(latSlipForSteer) - 0.055) * 0.95)
      : 0;
    const effectiveMaxSteer =
      input.wheelDirectSteer || input.analogSteer
        ? baseMaxSteerRad
        : absSpeedKmh <= 25
          ? baseMaxSteerRad
          : Math.max(0.08, Math.min(baseMaxSteerRad, safeSteer + countersteerMargin));
    const centerSteerRad = -this.smoothedSteer * effectiveMaxSteer;
    const alignmentPullRad = this.damageEnabled
      ? -(this.frontAlignmentPullDeg * Math.PI) / 180
      : 0;
    if (input.wheelDirectSteer) {
      const lockDeg = Math.max(180, Math.min(1440, input.wheelRotationDeg ?? 270));
      const halfLockRad = ((lockDeg * Math.PI) / 180) * 0.5;
      this.steerWheelAngleRad = this.smoothedSteer * halfLockRad;
    } else {
      this.steerWheelAngleRad =
        this.smoothedSteer * 7.85 - alignmentPullRad * 7.5 + this.bumpSteerKickRad * 8.5;
    }

    const track = this.trackWidthM;
    for (const id of this.activeWheelIds) {
      const cfg = this.wheelConfigs[id];
      const wr = this.wheels[id];
      if (cfg.steerRatio <= 0) {
        wr.steerAngle = 0;
      } else if (Math.abs(centerSteerRad) <= 0.002) {
        wr.steerAngle = (alignmentPullRad + this.bumpSteerKickRad * 0.55) * cfg.steerRatio;
      } else {
        const axleSteer = centerSteerRad * cfg.steerRatio;
        const turnRadius = wheelbase / Math.tan(Math.abs(axleSteer));
        const inner = Math.atan(wheelbase / Math.max(0.8, turnRadius - track * 0.5));
        const outer = Math.atan(wheelbase / (turnRadius + track * 0.5));
        const ackermannAngle =
          axleSteer > 0
            ? cfg.isLeft
              ? inner
              : outer
            : cfg.isLeft
              ? -outer
              : -inner;
        wr.steerAngle = ackermannAngle + alignmentPullRad * cfg.steerRatio;
      }
    }

    // 2. Drive / Reverse state
    // In Automatic modes (eco/standard/sport), brake at standstill shifts seamlessly into Reverse.
    // In Manual mode, driver controls 1 <-> R via Shift Up/Down (or paddles) when slow.
    const isManualShiftMode = (setup.shiftMode ?? 'standard') === 'manual' && !engineSpec.singleSpeed;
    let driveThrottle = this.smoothedThrottle;
    let serviceBrake = this.smoothedBrake;

    if (input.brake <= 0.05 || input.throttle > 0.05) {
      this.brakeStopHoldActive = false;
    } else if (this.gear >= 1 && forwardSpeedMs > 0.65 && input.brake > 0.08) {
      this.brakeStopHoldActive = true;
    }

    if (this.gear === -1) {
      if (isManualShiftMode) {
        // In Manual Reverse, gas drives backwards and brake slows down
        driveThrottle = this.smoothedThrottle;
        serviceBrake = this.smoothedBrake;
      } else if (input.throttle > 0.05) {
        driveThrottle = 0;
        serviceBrake = Math.max(serviceBrake, input.throttle);
        if (Math.abs(forwardSpeedMs) < 0.65) {
          this.gear = 1;
          this.shiftCooldownTimer = 0;
        }
      } else {
        driveThrottle = this.smoothedBrake;
        serviceBrake = 0;
      }
    } else if (!isManualShiftMode) {
      if (
        input.brake > 0.08 &&
        forwardSpeedMs < 0.25 &&
        input.throttle < 0.05 &&
        !this.brakeStopHoldActive
      ) {
        this.gear = -1;
        this.shiftCooldownTimer = 0;
        driveThrottle = this.smoothedBrake;
        serviceBrake = 0;
      }
    }

    // 3. Drivetrain, Differential & TCS Antispin across active driven wheels
    let drivenOmegaSum = 0;
    let drivenWeightSum = 0;
    const tcsWheelScale: Record<AllWheelId, number> = {
      FL: 1,
      FR: 1,
      F2L: 1,
      F2R: 1,
      RL: 1,
      RR: 1,
      R2L: 1,
      R2R: 1,
    };
    let tcsCutAny = false;

    const tcsLevel = normalizeAidLevel(setup.aids.tcs);
    const tcsWetFactor = this.surfaceWetness > 0.25 ? 1 : 0;
    const tcsSlipThresh = tcsLevel === 'sport' ? 0.18 : tcsWetFactor ? 0.08 : 0.10;
    const tcsVelThresh = tcsLevel === 'sport' ? 1.65 : tcsWetFactor ? 0.78 : 0.95;
    const tcsSlipGain = tcsLevel === 'sport' ? 1.45 : 2.35;
    const tcsVelGain = tcsLevel === 'sport' ? 0.12 : 0.20;
    const tcsFloor = tcsLevel === 'sport' ? 0.22 : 0.04;

    for (const id of this.activeWheelIds) {
      const cfg = this.wheelConfigs[id];
      const wr = this.wheels[id];
      if (cfg.driveShare > 0) {
        drivenOmegaSum += wr.omega * cfg.driveShare;
        drivenWeightSum += cfg.driveShare;
        if (tcsLevel !== 'off' && this.smoothedThrottle > 0.05 && this.gear >= 1) {
          const slipSpeed = wr.omega * cfg.radius - Math.max(0, forwardSpeedMs);
          const slipEst = slipSpeed / Math.max(4.6, Math.abs(forwardSpeedMs));
          if (slipEst > tcsSlipThresh || slipSpeed > tcsVelThresh) {
            const excessSlip = Math.max(0, slipEst - tcsSlipThresh);
            const excessVel = Math.max(0, slipSpeed - tcsVelThresh);
            const cut = Math.min(1 - tcsFloor, excessSlip * tcsSlipGain + excessVel * tcsVelGain);
            tcsWheelScale[id] = Math.max(tcsFloor, 1 - cut);
            if (cut > 0.05) {
              tcsCutAny = true;
            }
          }
        }
      }
    }
    const drivenAvgOmega = drivenWeightSum > 0 ? drivenOmegaSum / drivenWeightSum : 0;

    const maxGear = resolveGearCount(setup);
    const activeGearRatios = getGearRatiosForSetup(setup);
    const avgWheelRadius = est.wheelRadiusM;
    const groundWheelOmega = Math.max(0, forwardSpeedMs) / avgWheelRadius;
    const currentRatio = activeGearRatios[this.gear] ?? activeGearRatios[1];
    const shiftCheckRpm =
      groundWheelOmega * (60 / (2 * Math.PI)) * Math.abs(currentRatio) * effectiveFinalDrive;

    const activeShiftMode = setup.shiftMode ?? 'standard';
    if (!engineSpec.singleSpeed && (input.shiftUp || input.shiftDown)) {
      if (input.shiftUp) {
        if (this.gear === -1 && absSpeedKmh < 18) {
          this.gear = 1;
          this.shiftCooldownTimer = 0.16;
        } else if (this.gear >= 1 && this.gear < maxGear) {
          this.gear += 1;
          this.shiftCutTotal = 0.09;
          this.shiftCutTimer = this.shiftCutTotal;
          this.shiftCooldownTimer = 0.18;
        }
      } else if (input.shiftDown) {
        if (this.gear === 1 && absSpeedKmh < 12) {
          this.gear = -1;
          this.shiftCooldownTimer = 0.16;
        } else if (this.gear > 1) {
          const prevRatio = Math.abs(activeGearRatios[this.gear - 1] ?? 1);
          const projectedRpm = shiftCheckRpm * (prevRatio / Math.max(0.1, Math.abs(currentRatio)));
          // Protect against catastrophic mechanical overrev (money shift above 108% redline)
          if (projectedRpm <= pt.redlineRpm * 1.08) {
            this.gear -= 1;
            this.shiftRevMatchTimer = 0.16;
            this.shiftCooldownTimer = 0.18;
          }
        }
      }
    } else if (activeShiftMode !== 'manual') {
      const shiftDecision = computeAutomaticShiftDecision({
        setup,
        currentGear: this.gear,
        wheelCheckRpm: shiftCheckRpm,
        speedKmh: absSpeedKmh,
        throttle: this.gear >= 1 ? input.throttle : driveThrottle,
        brake: serviceBrake,
        cooldownRemainingSec: this.shiftCooldownTimer,
      });
      if (shiftDecision.shifted) {
        const prevGear = this.gear;
        this.gear = shiftDecision.nextGear;
        if (shiftDecision.nextGear > prevGear) {
          // Tactile upshift torque cut (faster in Sport DCT, smoother in Eco)
          this.shiftCutTotal =
            activeShiftMode === 'sport' ? 0.08 : activeShiftMode === 'eco' ? 0.16 : 0.12;
          this.shiftCutTimer = this.shiftCutTotal;
          this.shiftCooldownTimer = 0.28;
        } else {
          // Crisp downshift rev-match blip window
          this.shiftRevMatchTimer = activeShiftMode === 'sport' ? 0.18 : 0.14;
          this.shiftCooldownTimer = 0.30;
        }
      } else if (engineSpec.singleSpeed && this.gear !== -1) {
        this.gear = 1;
      }
    }

    if (tcsCutAny && driveThrottle > 0.05 && this.gear >= 1) {
      this.tcsActiveTimer = 0.16;
    }

    let tcsWeightedSum = 0;
    for (const id of this.activeWheelIds) {
      tcsWeightedSum += tcsWheelScale[id] * this.wheelConfigs[id].driveShare;
    }
    const tcsTorqueScale = drivenWeightSum > 0 ? tcsWeightedSum / drivenWeightSum : 1.0;

    // ESP (Electronic Stability Control) yaw-rate & drift intervention
    const espBrakeTorqueByWheel: Record<AllWheelId, number> = {
      FL: 0,
      FR: 0,
      F2L: 0,
      F2R: 0,
      RL: 0,
      RR: 0,
      R2L: 0,
      R2R: 0,
    };
    let espTorqueScale = 1.0;

    const espLevel = normalizeAidLevel(setup.aids.esp);
    if (espLevel !== 'off' && absSpeedMs > 4.0 && !input.handbrake && this.gear >= 1) {
      let muSum = 0;
      let muCount = 0;
      for (const id of this.activeWheelIds) {
        if (this.wheels[id].telemetry.verticalLoadKg > 1) {
          muSum += this.wheels[id].telemetry.effectiveMu;
          muCount += 1;
        }
      }
      const avgMu = muCount > 0 ? muSum / muCount : 0.9;
      const espDownforceMult =
        1 + Math.min(2.8, Math.max(0, this.aeroDownforceN) / Math.max(3000, this.massKg * GRAVITY));
      const rawDesiredYawRate =
        (forwardSpeedMs * Math.tan(centerSteerRad)) /
        Math.max(1.8, wheelbase * (1 + 0.0014 * forwardSpeedMs * forwardSpeedMs));
      const maxPhysicalYaw = (avgMu * GRAVITY * 0.90 * espDownforceMult) / Math.max(4.0, absSpeedMs);
      const desiredYawRate = Math.max(-maxPhysicalYaw, Math.min(maxPhysicalYaw, rawDesiredYawRate));
      const yawError = this.angVel.y - desiredYawRate;
      const latSlipAngle = Math.atan2(this._chassisLocalVel.x, Math.max(2.0, Math.abs(forwardSpeedMs)));

      const isSportEsp = espLevel === 'sport';
      // FULL (TOTALE): intervenes early (~4.5–5.5° slip) for maximum stability
      // SPORT (MEDIO): permits controlled drift (~8–12°), catches real spinout beyond ~13–14°
      const yawHardGate = isSportEsp ? 0.24 : 0.135;
      const yawSoftGate = isSportEsp ? 0.145 : 0.072;
      const yawSlipGate = isSportEsp ? 0.175 : 0.062; // ~10.0° vs ~3.6°
      const slipHardGate = isSportEsp ? 0.225 : 0.132; // ~12.9° vs ~7.6°
      const slipSoftGate = isSportEsp ? 0.18 : 0.088; // ~10.3° vs ~5.0°
      const understeerGate = isSportEsp ? 0.22 : 0.14;

      const excessYawOversteer =
        (Math.abs(yawError) > yawHardGate ||
          (Math.abs(yawError) > yawSoftGate && Math.abs(latSlipAngle) > yawSlipGate)) &&
        (Math.abs(this.angVel.y) > Math.abs(desiredYawRate) + (isSportEsp ? 0.09 : 0.06) ||
          (Math.abs(desiredYawRate) > 0.04 &&
            Math.sign(this.angVel.y) !== Math.sign(desiredYawRate)));
      const slipOversteer =
        Math.abs(latSlipAngle) > slipHardGate ||
        (Math.abs(latSlipAngle) > slipSoftGate &&
          (yawError * latSlipAngle > (isSportEsp ? 0.004 : 0.002) ||
            Math.abs(this.angVel.y) > Math.abs(desiredYawRate) + (isSportEsp ? 0.06 : 0.03)));
      const isOversteer = excessYawOversteer || slipOversteer;

      const understeerGap = Math.abs(desiredYawRate) - Math.abs(this.angVel.y);
      const isUndersteer =
        !isOversteer &&
        Math.abs(desiredYawRate) > 0.18 &&
        Math.abs(centerSteerRad) > 0.045 &&
        understeerGap > understeerGate;

      if (isOversteer) {
        const yawExcessMag = excessYawOversteer
          ? Math.max(0, Math.abs(yawError) - yawSoftGate) * (isSportEsp ? 3.5 : 3.2)
          : 0;
        const slipExcessMag = Math.max(0, Math.abs(latSlipAngle) - slipSoftGate) * (isSportEsp ? 4.8 : 4.5);
        const mag = Math.min(1, yawExcessMag + slipExcessMag);
        const steerSignSignal = Math.abs(yawError) > 0.03 ? yawError : latSlipAngle;
        const targetWheel: AllWheelId = steerSignSignal >= 0 ? 'FR' : 'FL';
        espBrakeTorqueByWheel[targetWheel] = 3600 * massRatio * mag;
        espTorqueScale = Math.max(isSportEsp ? 0.25 : 0.15, 1 - mag * (isSportEsp ? 0.72 : 0.85));
        if (mag > 0.04) {
          this.espActiveTimer = 0.18;
        }
      } else if (isUndersteer) {
        const mag = Math.min(1, (understeerGap - understeerGate) * 1.65);
        const targetWheel: AllWheelId = desiredYawRate > 0 ? 'RL' : 'RR';
        // Gentle inner-rear trail bias (never locks rear wheel) + modest engine torque lift to weight front axle
        espBrakeTorqueByWheel[targetWheel] = 460 * massRatio * mag;
        espTorqueScale = Math.max(0.55, 1 - mag * 0.42);
        if (mag > 0.08) {
          this.espActiveTimer = 0.18;
        }
      }
    }

    const cylSpec = CYLINDER_SPECS[setup.cylinders ?? 4] ?? CYLINDER_SPECS[4];
    const hasFuel = setup.infiniteFuel || this.fuelRemainingUnits > 1e-6;
    this.engineStalled = !hasFuel;

    const activeRatio =
      (activeGearRatios[this.gear] ?? activeGearRatios[1]) * effectiveFinalDrive;
    const rawEngineRpm = Math.max(
      engineSpec.idleRpm,
      Math.abs(drivenAvgOmega) * (60 / (2 * Math.PI)) * Math.abs(activeRatio)
    );

    const effectiveDriveThrottle = this.engineStalled ? 0 : driveThrottle * espTorqueScale;
    const isLaunchGear = this.gear === 1 || this.gear === -1;
    const launchSlipFade = isLaunchGear ? Math.max(0, 1 - absSpeedKmh / 34) : 0;
    const launchThrottleRamp =
      effectiveDriveThrottle <= 0.45
        ? effectiveDriveThrottle * 1100
        : effectiveDriveThrottle * 1100 +
          Math.pow((effectiveDriveThrottle - 0.45) / 0.55, 1.15) *
            Math.min(2600, 1350 + (setup.powerHp / 260) * 1100);
    const launchClutchAdd =
      setup.engineType === 'electric' || this.engineStalled || launchSlipFade <= 0
        ? 0
        : launchThrottleRamp * Math.pow(launchSlipFade, 0.72) * Math.max(0.75, tcsTorqueScale) * pt.rpmScale;

    if (this.engineStalled) {
      this.rpm += (0 - this.rpm) * Math.min(1, 5.0 * dt);
    } else {
      const targetRpm = Math.min(
        pt.redlineRpm,
        Math.max(rawEngineRpm, engineSpec.idleRpm + launchClutchAdd)
      );
      const revRate = this.shiftRevMatchTimer > 0 ? 28 : 14 * cylSpec.revResponseMult;
      this.rpm += (targetRpm - this.rpm) * Math.min(1, revRate * dt);
    }

    // Turbocharger Pressure (Boost Bar) & Turbo Lag Simulation
    if (!engineSpec.hasTurbo || this.engineStalled) {
      this.boostBar += (0 - this.boostBar) * Math.min(1, 8.5 * dt);
    } else if (setup.engineType === 'petrol_turbo') {
      // Below threshold RPM or partial throttle turbo stays unspooled; WOT above threshold spools cleanly
      let targetBoost = -0.52;
      if (effectiveDriveThrottle >= 0.15) {
        const rpmAboveIdle = Math.max(0, this.rpm - engineSpec.idleRpm);
        const lowRpmRamp =
          this.rpm < pt.turboThresholdRpm
            ? 0.04 + 0.16 * (rpmAboveIdle / Math.max(1, pt.turboThresholdRpm - engineSpec.idleRpm))
            : 0.20 + 0.80 * Math.min(1, (this.rpm - pt.turboThresholdRpm) / (550 * pt.rpmScale));
        const throttleSpool =
          effectiveDriveThrottle < 0.45
            ? ((effectiveDriveThrottle - 0.15) / 0.30) * 0.24
            : 0.24 + ((effectiveDriveThrottle - 0.45) / 0.55) * 0.76;
        const maxPositive = engineSpec.maxBoostBar * lowRpmRamp * throttleSpool;
        targetBoost = effectiveDriveThrottle < 0.22 ? -0.25 + maxPositive : maxPositive;
      }
      const rate = targetBoost > this.boostBar ? 1 / (0.18 * pt.turboLagMult) : 7.5;
      this.boostBar += (targetBoost - this.boostBar) * Math.min(1, rate * dt);
    } else {
      // Diesel Turbo: early spooling VGT (1,400 - 1,700 RPM)
      const rpmSpool =
        this.rpm < pt.turboThresholdRpm
          ? 0.14 + 0.66 * Math.max(0, (this.rpm - engineSpec.idleRpm) / Math.max(1, pt.turboThresholdRpm - engineSpec.idleRpm))
          : 0.80 + 0.20 * Math.min(1, (this.rpm - pt.turboThresholdRpm) / (350 * pt.rpmScale));
      const targetBoost =
        effectiveDriveThrottle < 0.08
          ? 0.02
          : engineSpec.maxBoostBar * (0.2 + 0.8 * effectiveDriveThrottle) * rpmSpool;
      const rate = targetBoost > this.boostBar ? 1 / (0.13 * pt.turboLagMult) : 6.5;
      this.boostBar += (targetBoost - this.boostBar) * Math.min(1, rate * dt);
    }

    const weatherSpec = WEATHER_CATALOG[this.environmentConfig.weather];
    if (this.surfaceWetness < weatherSpec.targetWetness) {
      this.surfaceWetness = Math.min(
        weatherSpec.targetWetness,
        this.surfaceWetness + weatherSpec.wetRatePerSec * dt
      );
    } else if (this.surfaceWetness > weatherSpec.targetWetness) {
      this.surfaceWetness = Math.max(
        weatherSpec.targetWetness,
        this.surfaceWetness - weatherSpec.dryRatePerSec * dt
      );
    }

    const airPowerMult = computeCombustionAirPowerFactor(
      this.environmentConfig.temperatureC,
      setup.engineType === 'electric'
    );
    const damagePowerMult = this.damageEnabled ? Math.max(0.50, this.enginePowerPct / 100) : 1.0;
    const normalizedRpm = this.rpm / pt.rpmScale;
    const softSpeedLimiterScale =
      pt.topSpeedCapKmh !== null && forwardSpeedMs > 0
        ? Math.max(0, Math.min(1, 1 - (absSpeedKmh - (pt.topSpeedCapKmh - 4)) / 6))
        : 1;
    const shiftCutScale =
      this.shiftCutTimer > 0 && !engineSpec.singleSpeed
        ? 0.08 + 0.92 * Math.max(0, 1 - this.shiftCutTimer / Math.max(0.05, this.shiftCutTotal)) * 0.25
        : 1.0;
    // Realistic fuel-cut rev limiter when bouncing at redline (vital in Manual mode!)
    const revLimiterScale =
      !engineSpec.singleSpeed && this.rpm >= pt.redlineRpm * 0.985
        ? Math.max(0, Math.min(1, 1 - (this.rpm - pt.redlineRpm * 0.985) / Math.max(40, pt.redlineRpm * 0.015)))
        : 1.0;
    const engineTorque = this.engineStalled
      ? 0
      : (computeEngineTorqueNm(setup.engineType, setup.powerHp, normalizedRpm, this.boostBar) / pt.rpmScale) *
        airPowerMult *
        damagePowerMult *
        effectiveDriveThrottle *
        softSpeedLimiterScale *
        shiftCutScale *
        revLimiterScale;

    // Engine braking / Electric regenerative braking on throttle lift-off
    const engBrakeMult = Math.max(0.4, Math.min(1.8, setup.brakes?.engineBrakingMult ?? 1.0));
    let engineBrakingTorque = 0;
    if ((driveThrottle < 0.08 || this.engineStalled) && Math.abs(drivenAvgOmega) > 1.5) {
      const coastBlend = this.engineStalled ? 1 : Math.min(1, (0.08 - driveThrottle) / 0.05);
      // Automatic torque converter / clutch slips gently at walking speed (<= ~10 km/h) so unbraked cars roll naturally on hills
      const engBrakeEngage = Math.min(1, Math.max(0, (Math.abs(drivenAvgOmega) - 1.5) / 6.5));
      if (setup.engineType === 'electric' && !this.engineStalled) {
        const regenScale = Math.min(1, absSpeedMs / 5.0);
        engineBrakingTorque =
          (-Math.sign(drivenAvgOmega) *
            engineSpec.regenBrakingTorqueNm *
            regenScale *
            engBrakeMult *
            coastBlend) /
          pt.rpmScale;
      } else if (setup.engineType !== 'electric') {
        const cylFrictionScale = 0.85 + 0.15 * cylSpec.consumptionMult;
        const isDieselEng = setup.engineType === 'diesel' || setup.engineType === 'diesel_na';
        const peakPowerRpmRef = Math.max(1800, pt.redlineRpm * (isDieselEng ? 0.85 : 0.88));
        const ratedTorqueNm = (setup.powerHp * 735.5) / ((peakPowerRpmRef * 2 * Math.PI) / 60);
        const rpmFrac = Math.max(
          0,
          Math.min(1, (this.rpm - engineSpec.idleRpm) / Math.max(1000, pt.redlineRpm - engineSpec.idleRpm))
        );
        const exhaustBrakeMult =
          isDieselEng && setup.bodyType === 'camion'
            ? 1.12
            : isDieselEng && setup.bodyType === 'furgone'
              ? 1.06
              : 1.0;
        const baseCoeff = isDieselEng ? 0.18 + 0.28 * rpmFrac : 0.14 + 0.22 * rpmFrac;
        engineBrakingTorque =
          -Math.sign(drivenAvgOmega) *
          ratedTorqueNm *
          baseCoeff *
          exhaustBrakeMult *
          engBrakeMult *
          cylFrictionScale *
          coastBlend *
          engBrakeEngage;
      }
    }

    // Real Fuel / Energy Consumption & Electric Regen Recovery
    const engineOmega = Math.max(10, (this.rpm * 2 * Math.PI) / 60);
    const shaftPowerKw = Math.max(0, (engineTorque * engineOmega) / 1000);
    let ratePerHour = 0; // L/h for ICE, kW for Electric (negative = net charge)

    if (!this.engineStalled) {
      if (setup.engineType === 'electric') {
        const tempC = this.environmentConfig.temperatureC;
        const coldPenalty = tempC < 0 ? 1 + Math.min(0.32, Math.abs(tempC) * 0.018) : 1.0;
        const auxKw = tempC < 5 ? 1.0 + Math.min(2.4, (5 - tempC) * 0.12) : 0.6;
        const drawKw = (shaftPowerKw / 0.89) * coldPenalty + auxKw;

        // Recover energy during coast regen AND service braking
        const serviceRegenTorque =
          serviceBrake > 0.05 && absSpeedMs > 1.2
            ? Math.min(190 * engBrakeMult, serviceBrake * 190 * engBrakeMult)
            : 0;
        const totalRegenWheelTorque =
          Math.abs(engineBrakingTorque) * Math.abs(activeRatio) * 0.85 + serviceRegenTorque;
        const mechRegenKw = Math.min(
          setup.powerHp * 0.7355 * 0.45,
          (totalRegenWheelTorque * Math.abs(drivenAvgOmega)) / 1000
        );
        const recoveredKw = absSpeedMs > 1.0 ? mechRegenKw * 0.74 : 0;
        ratePerHour = drawKw - recoveredKw;

        const maxEvKw = Math.max(40, setup.powerHp * 0.7355);
        const regenPct =
          recoveredKw > drawKw + 0.4
            ? -Math.min(35, Math.max(10, (recoveredKw / maxEvKw) * 145))
            : 0;
        const targetPct =
          effectiveDriveThrottle > 0.06 ? effectiveDriveThrottle * 100 : regenPct;
        this.electricPowerPct += (targetPct - this.electricPowerPct) * Math.min(1, 10 * dt);
      } else {
        this.electricPowerPct = 0;
        const overrunFuelCutoff =
          driveThrottle < 0.03 &&
          this.rpm > engineSpec.idleRpm + 450 &&
          absSpeedMs > 2.5;
        if (overrunFuelCutoff) {
          ratePerHour = 0;
        } else {
          const ratedKw = setup.powerHp * 0.7355;
          const idleFrictionKw =
            ratedKw *
            (0.016 + 0.032 * (this.rpm / Math.max(1000, pt.redlineRpm))) *
            cylSpec.consumptionMult;
          const bsfcLPerKwh =
            setup.engineType === 'diesel'
              ? 0.225
              : setup.engineType === 'diesel_na'
                ? 0.238
                : setup.engineType === 'petrol_turbo'
                  ? 0.285 + Math.max(0, this.boostBar) * 0.042
                  : 0.295 + (normalizedRpm > 6200 ? 0.032 : 0);
          const cylFuelScale = 0.62 + 0.38 * cylSpec.consumptionMult;
          ratePerHour = Math.max(0.45, (shaftPowerKw + idleFrictionKw) * bsfcLPerKwh * cylFuelScale);
        }
      }

      if (!setup.infiniteFuel) {
        this.fuelRemainingUnits = Math.max(
          0,
          Math.min(this.fuelCapacityUnits, this.fuelRemainingUnits - (ratePerHour / 3600) * dt)
        );
        if (this.fuelRemainingUnits <= 0) {
          this.fuelRemainingUnits = 0;
          this.engineStalled = true;
        }
      }
    } else {
      this.electricPowerPct = 0;
      ratePerHour = 0;
    }

    this.syncMassFromFuelLevel();
    this.instantFuelRatePerHour = ratePerHour;
    this.instantConsumptionPer100Km =
      absSpeedKmh >= 3.0
        ? Math.max(-90, Math.min(999, (ratePerHour / absSpeedKmh) * 100))
        : 0;

    const totalAxleDriveTorque =
      engineTorque * activeRatio * 0.90 + engineBrakingTorque * Math.abs(activeRatio) * 0.85;

    // Compute per-wheel drive torque with axle Differential behavior (Open / LSD / Locked)
    const driveTorqueByWheel: Record<AllWheelId, number> = {
      FL: 0,
      FR: 0,
      F2L: 0,
      F2R: 0,
      RL: 0,
      RR: 0,
      R2L: 0,
      R2R: 0,
    };
    const lockFactor = diffSpec.lockFactor;

    for (const pair of this.axlePairs) {
      const cfgL = this.wheelConfigs[pair.leftId];
      const cfgR = this.wheelConfigs[pair.rightId];
      const shareSum = cfgL.driveShare + cfgR.driveShare;
      if (shareSum <= 0) continue;

      const wrL = this.wheels[pair.leftId];
      const wrR = this.wheels[pair.rightId];
      const rawTorqueL = totalAxleDriveTorque * cfgL.driveShare * tcsWheelScale[pair.leftId];
      const rawTorqueR = totalAxleDriveTorque * cfgR.driveShare * tcsWheelScale[pair.rightId];

      // Differential speed-difference lock coupling transfers torque from spinning wheel to planted wheel.
      // Locked 100% spools couple tightly to conquer mud/snow, while resisting tight dry-asphalt hairpin rotation.
      const omegaDiff = wrL.omega - wrR.omega;
      const isFullyLocked = lockFactor >= 0.9;
      const diffStiffness = isFullyLocked
        ? Math.min(260, 125 * cfgL.inertia)
        : Math.min(82, 36 * cfgL.inertia);
      const speedCoupleTorque = omegaDiff * diffStiffness * lockFactor;
      const torqueBiasTransfer =
        Math.abs(rawTorqueL + rawTorqueR) *
        (isFullyLocked ? 0.56 : 0.44) *
        lockFactor *
        Math.max(-1, Math.min(1, omegaDiff / (isFullyLocked ? 2.2 : 3.5)));

      const coupledTransfer = speedCoupleTorque + torqueBiasTransfer;
      driveTorqueByWheel[pair.leftId] = rawTorqueL - coupledTransfer;
      driveTorqueByWheel[pair.rightId] = rawTorqueR + coupledTransfer;
    }

    // 4. World Forces, Air Density, Parametric Crosswind Sail & Aerodynamics
    this._forceWorld.x = 0;
    this._forceWorld.y = -this.massKg * GRAVITY;
    this._forceWorld.z = 0;
    this._torqueLocal.x = 0;
    this._torqueLocal.y = 0;
    this._torqueLocal.z = 0;

    const airDensity = computeAirDensity(this.environmentConfig.temperatureC);
    const windVel = getWindVelocityWorldXZ(
      this.environmentConfig.windSpeedKmh,
      this.environmentConfig.windDirectionDeg
    );
    const relAirWorldX = this.vel.x - windVel.vx;
    const relAirWorldZ = this.vel.z - windVel.vz;
    const relAirSpeedMs = Math.hypot(relAirWorldX, relAirWorldZ);

    const dynPressure = 0.5 * airDensity * relAirSpeedMs * relAirSpeedMs;
    const aeroDragMag = dynPressure * est.dragAreaCdA;
    if (relAirSpeedMs > 0.1) {
      this._forceWorld.x -= (relAirWorldX / relAirSpeedMs) * aeroDragMag;
      this._forceWorld.z -= (relAirWorldZ / relAirSpeedMs) * aeroDragMag;
    }

    // Parametric Crosswind Lateral Sail Force & Roll/Yaw Moment
    if (this.environmentConfig.windSpeedKmh > 0.1) {
      this._windWorld.x = windVel.vx;
      this._windWorld.y = 0;
      this._windWorld.z = windVel.vz;
      rotateVecByInvQuat(this._windWorld, this.quat, this._windLocal);

      const windRelLat = this._windLocal.x - this._chassisLocalVel.x;
      const sideAreaM2 = est.sideAreaM2;
      const sideCoeff = 1.32;
      const speedAmplifier = 1 + 0.015 * absSpeedMs;
      const sideForceLocalX =
        0.5 * airDensity * sideAreaM2 * sideCoeff * Math.abs(windRelLat) * windRelLat * speedAmplifier;
      this.crosswindForceN = sideForceLocalX;

      this._windForceLocal.x = sideForceLocalX;
      this._windForceLocal.y = 0;
      this._windForceLocal.z = 0;
      rotateVecByQuat(this._windForceLocal, this.quat, this._windForceWorld);
      this._forceWorld.x += this._windForceWorld.x;
      this._forceWorld.z += this._windForceWorld.z;

      const cpHeightY = est.crosswindCpHeightY;
      const cpOffsetZ =
        setup.aeroLevel === 'high' || setup.aeroLevel === 'extreme' || setup.aeroLevel === 'formula'
          ? 0.14
          : -0.26;
      this._torqueLocal.y += cpOffsetZ * sideForceLocalX;
      this._torqueLocal.z += -cpHeightY * sideForceLocalX;
    } else {
      this.crosswindForceN = 0;
    }

    const downforceDynPressure = 0.5 * airDensity * absSpeedMs * absSpeedMs;
    const widthAeroFactor = Math.max(0.85, Math.min(1.25, setup.dimensions.trackWidthM / 1.65));
    const downforceFrontN = downforceDynPressure * aeroSpec.downforceFrontClA * widthAeroFactor;
    const downforceRearN = downforceDynPressure * aeroSpec.downforceRearClA * widthAeroFactor;
    const totalDownforceN = downforceFrontN + downforceRearN;
    this.aeroDownforceN = totalDownforceN;

    this._forceWorld.y -= totalDownforceN;
    const frontAeroArmZ = this.wheelConfigs.FL.mountLocal.z - 0.55;
    const rearAeroArmZ = this.wheelConfigs.RL.mountLocal.z + 0.60;
    this._torqueLocal.x += downforceFrontN * (-frontAeroArmZ) + downforceRearN * (-rearAeroArmZ);

    // 5. Evaluate All Active Independent Suspensions (4, 6, or 8 wheels)
    const normalLoads: Record<AllWheelId, number> = {
      FL: 0,
      FR: 0,
      F2L: 0,
      F2R: 0,
      RL: 0,
      RR: 0,
      R2L: 0,
      R2R: 0,
    };
    const wheelGroundSamples = {} as Record<
      AllWheelId,
      ReturnType<typeof resolveEffectiveTerrainSample>
    >;
    const wheelMountWorlds: Record<AllWheelId, Vec3> = {
      FL: { x: 0, y: 0, z: 0 },
      FR: { x: 0, y: 0, z: 0 },
      F2L: { x: 0, y: 0, z: 0 },
      F2R: { x: 0, y: 0, z: 0 },
      RL: { x: 0, y: 0, z: 0 },
      RR: { x: 0, y: 0, z: 0 },
      R2L: { x: 0, y: 0, z: 0 },
      R2R: { x: 0, y: 0, z: 0 },
    };

    const wheelUpDotTerrain: Record<AllWheelId, number> = {
      FL: 1,
      FR: 1,
      F2L: 1,
      F2R: 1,
      RL: 1,
      RR: 1,
      R2L: 1,
      R2R: 1,
    };
    const suspDampDamageMult = this.damageEnabled
      ? 0.38 + 0.62 * (this.suspensionHealthPct / 100)
      : 1.0;

    for (const id of this.activeWheelIds) {
      const cfg = this.wheelConfigs[id];
      const wr = this.wheels[id];
      wr.prevCompression = wr.compression;

      rotateVecByQuat(cfg.mountLocal, this.quat, this._rWorld);
      const wx = this.pos.x + this._rWorld.x;
      const wy = this.pos.y + this._rWorld.y;
      const wz = this.pos.z + this._rWorld.z;
      wheelMountWorlds[id].x = wx;
      wheelMountWorlds[id].y = wy;
      wheelMountWorlds[id].z = wz;

      const rawSample = this.customGroundSampler
        ? this.customGroundSampler(wx, wz, wy, absSpeedMs)
        : this.customTrack
          ? getTrackTerrainSampleAt(this.customTrack, wx, wz, wy, absSpeedMs)
          : getTerrainSampleAt(wx, wz, this.surfaceConfig, absSpeedMs);
      const sample = resolveEffectiveTerrainSample(
        rawSample,
        this.environmentConfig,
        this.surfaceWetness
      );
      wheelGroundSamples[id] = sample;

      // Disable suspension raycast & spring forces whenever vehicle is rolled > ~75 deg or inverted
      const upDot =
        this._chassisUpWorld.x * sample.normalX +
        this._chassisUpWorld.y * sample.normalY +
        this._chassisUpWorld.z * sample.normalZ;
      wheelUpDotTerrain[id] = upDot;
      if (upDot < 0.25) {
        wr.compression = 0;
        normalLoads[id] = 0;
        continue;
      }

      const distToGround = wy - sample.height;
      const wheelCenterHeightAboveMount = -(distToGround - cfg.radius);
      const rawCompression = cfg.restLength + wheelCenterHeightAboveMount;

      if (rawCompression > 0) {
        const clampedComp = Math.min(cfg.restLength * 0.95, rawCompression);
        const isStationary = absSpeedMs < 0.14 && driveThrottle < 0.02 && !sample.onRamp;
        if (isStationary && Math.abs(clampedComp - wr.prevCompression) < 0.00004) {
          wr.compression = wr.prevCompression;
        } else {
          wr.compression = clampedComp;
        }
        const compVel = (wr.compression - wr.prevCompression) / dt;
        const rawDamper = compVel >= 0 ? cfg.bumpDamper : cfg.reboundDamper;
        const wheelBumpCushion = Math.max(0.75, Math.min(1.12, 0.34 / cfg.radius));
        const lowSpeedDampBoost =
          absSpeedMs < 1.2 ? Math.max(1.35, 1.35 / setup.suspension.damperMult) : 1.0;
        const springF = cfg.springStiffness * wr.compression;
        // Progressive aero 3rd-element heave support for high-downforce Extreme/Formula setups
        // Keeps static ride height unchanged while preventing high-speed bottoming out at 280+ km/h
        const aeroHeaveMult =
          setup.aeroLevel === 'formula' ? 2.6 : setup.aeroLevel === 'extreme' ? 1.35 : 0;
        const aeroHeaveF =
          aeroHeaveMult > 0 && wr.compression > cfg.restLength * 0.34
            ? (wr.compression - cfg.restLength * 0.34) * cfg.springStiffness * aeroHeaveMult
            : 0;
        const damperF =
          rawDamper * wheelBumpCushion * lowSpeedDampBoost * suspDampDamageMult * compVel;

        const maxTravel = cfg.restLength * 0.88;
        const aeroPackerMult =
          setup.aeroLevel === 'formula' ? 2.4 : setup.aeroLevel === 'extreme' ? 1.55 : 1.0;
        const bumpStopF =
          wr.compression > maxTravel * 0.82
            ? Math.pow((wr.compression - maxTravel * 0.82) / 0.08, 2) *
              18500 *
              massRatio *
              aeroPackerMult
            : 0;

        if (this.damageEnabled && rawCompression >= cfg.restLength * 0.94 && compVel > 6.5) {
          this.applyImpactDamage({
            closingSpeedMs: compVel,
            frontalFactor: cfg.isFront ? 0.72 : 0.35,
            sideSign: cfg.isLeft ? -1 : 1,
            wheelId: id,
            canPuncture: true,
          });
        }

        // Detect crisp road defect crossings (manholes, patches, sharp steps) at full 240 Hz
        const prevH = wr.prevGroundHeight;
        const groundDeltaM = prevH !== null ? sample.height - prevH : 0;
        const absGroundDeltaM = Math.abs(groundDeltaM);
        const surfLabel = sample.surface.label;
        const prevLabel = wr.prevSurfaceLabel;
        const enteringManhole =
          surfLabel === 'Tombino Ghisa' &&
          prevLabel !== 'Tombino Ghisa' &&
          absSpeedMs > 1.8;
        const enteringPatch =
          surfLabel === 'Toppa Asfalto' &&
          prevLabel !== 'Toppa Asfalto' &&
          absSpeedMs > 2.8;
        const sharpStep =
          prevH !== null &&
          absSpeedMs > 2.4 &&
          absGroundDeltaM > 0.015 &&
          absGroundDeltaM < 0.25;

        let defectImpulseF = 0;
        if (enteringManhole || enteringPatch || sharpStep) {
          const speedScale = Math.min(1, Math.max(0.32, absSpeedMs / 20));
          const kind: RoadDefectKind = enteringManhole
            ? 'manhole'
            : enteringPatch
              ? 'patch'
              : 'bump';
          const stepStrength = Math.min(1, absGroundDeltaM / 0.042);
          const strength = enteringManhole
            ? Math.min(1, Math.max(0.68 * speedScale, stepStrength))
            : enteringPatch
              ? Math.min(1, Math.max(0.46 * speedScale, stepStrength * 0.9))
              : Math.min(0.95, stepStrength * speedScale);

          if (this.simClockSec - wr.lastDefectEventTimeSec > 0.095) {
            wr.lastDefectEventTimeSec = this.simClockSec;
            if (this.roadDefectEvents.length < 32) {
              this.roadDefectEvents.push({
                kind,
                wheelId: id,
                isLeft: cfg.isLeft,
                isFront: cfg.isFront,
                strength,
                wetness: this.surfaceWetness,
              });
            }
          }

          // Crisp bounded vertical wheel-hub bump force (gives unmistakable front-then-rear "tu-tum"
          // body jolt & telemetry kg jump without ever destabilizing or flipping the vehicle)
          const staticCornerN = (this.massKg * GRAVITY) / Math.max(4, this.activeWheelIds.length);
          const impulseGain = enteringManhole ? 0.52 : enteringPatch ? 0.34 : 0.26;
          defectImpulseF = staticCornerN * impulseGain * strength * (enteringManhole || groundDeltaM >= 0 ? 1 : -0.45);

          // Asymmetric steering-wheel kick on front wheel defect impacts
          if (cfg.isFront && absSpeedMs > 2.2) {
            const sideSign = cfg.isLeft ? 1 : -1;
            const kickAmp = (enteringManhole ? 0.015 : enteringPatch ? 0.009 : 0.006) * strength;
            this.bumpSteerKickRad = Math.max(
              -0.022,
              Math.min(0.022, this.bumpSteerKickRad + sideSign * kickAmp)
            );
          }
        }

        // Subtle continuous steering feedback from asymmetric rough asphalt L/R compression
        if (
          cfg.isFront &&
          sample.surface.roughnessAmplitude > 0.005 &&
          absSpeedMs > 3.5 &&
          sample.surface.label === 'Asfalto Dissestato'
        ) {
          const sideSign = cfg.isLeft ? 1 : -1;
          const microKick =
            sideSign *
            (wr.compression - wr.prevCompression) *
            Math.min(1, sample.surface.roughnessAmplitude / 0.02) *
            0.35;
          this.bumpSteerKickRad = Math.max(
            -0.022,
            Math.min(0.022, this.bumpSteerKickRad + microKick)
          );
        }

        wr.prevSurfaceLabel = surfLabel;
        wr.prevGroundHeight = sample.height;

        normalLoads[id] = Math.max(0, springF + aeroHeaveF + damperF + bumpStopF + defectImpulseF);
      } else {
        wr.compression = 0;
        wr.prevSurfaceLabel = sample.surface.label;
        wr.prevGroundHeight = sample.height;
        normalLoads[id] = 0;
      }
    }

    // Anti-roll bar (ARB) lateral load transfer across EVERY axle
    for (const pair of this.axlePairs) {
      const arbStiff = pair.isFront ? this.arbFrontStiffness : this.arbRearStiffness;
      const arbDelta =
        arbStiff * (this.wheels[pair.leftId].compression - this.wheels[pair.rightId].compression);
      if (normalLoads[pair.leftId] > 0 && normalLoads[pair.rightId] > 0) {
        normalLoads[pair.leftId] = Math.max(0, normalLoads[pair.leftId] + arbDelta);
        normalLoads[pair.rightId] = Math.max(0, normalLoads[pair.rightId] - arbDelta);
      }
    }

    // 6. Solve Tire Friction, Braking (Disc/Type/Bias), ABS & Wheel Spin per wheel
    // Separate physical Roll Center arm (h_CoG - h_RC) from Pitch arm so high Vans & Trucks
    // lean authentically (4-7 deg) without rolling over in ordinary turns!
    const cogRollArmY = -Math.max(0.16, est.rollMomentArmM);
    const cogPitchArmY = -Math.max(0.24, est.effectiveCoGHeightM - avgWheelRadius * 0.28);
    const discFactor = Math.max(0.78, Math.min(1.40, setup.brakes.discDiameterMm / 330));

    // Track per-axle lateral forces to apply geometric roll-center load transfer
    const axleLatForceByAxle = new Map<number, number>();
    const wheelLocalForces: Record<AllWheelId, { fx: number; fz: number }> = {
      FL: { fx: 0, fz: 0 },
      FR: { fx: 0, fz: 0 },
      F2L: { fx: 0, fz: 0 },
      F2R: { fx: 0, fz: 0 },
      RL: { fx: 0, fz: 0 },
      RR: { fx: 0, fz: 0 },
      R2L: { fx: 0, fz: 0 },
      R2R: { fx: 0, fz: 0 },
    };

    let maxSlopeSin = 0;
    let totalBrakedHoldCapacityN = 0;

    for (const id of this.activeWheelIds) {
      const cfg = this.wheelConfigs[id];
      const wr = this.wheels[id];
      const sample = wheelGroundSamples[id];
      const normalLoadN = normalLoads[id];

      const slopeSin = Math.hypot(sample.normalX, sample.normalZ);
      if (slopeSin > maxSlopeSin) maxSlopeSin = slopeSin;

      this._rWorld.x = wheelMountWorlds[id].x - this.pos.x;
      this._rWorld.y = wheelMountWorlds[id].y - this.pos.y - (cfg.restLength - wr.compression);
      this._rWorld.z = wheelMountWorlds[id].z - this.pos.z;

      this._velWorld.x = this.vel.x + (this.angVel.y * this._rWorld.z - this.angVel.z * this._rWorld.y);
      this._velWorld.y = this.vel.y + (this.angVel.z * this._rWorld.x - this.angVel.x * this._rWorld.z);
      this._velWorld.z = this.vel.z + (this.angVel.x * this._rWorld.y - this.angVel.y * this._rWorld.x);

      rotateVecByInvQuat(this._velWorld, this.quat, this._velLocal);

      const cosS = Math.cos(wr.steerAngle);
      const sinS = Math.sin(wr.steerAngle);
      const wheelLongVel = -sinS * this._velLocal.x - cosS * this._velLocal.z;
      const wheelLatVel = cosS * this._velLocal.x - sinS * this._velLocal.z;

      const isHandbrakeWheel = !cfg.isFront && input.handbrake;
      const isWheelBraked = serviceBrake > 0.08 || isHandbrakeWheel;
      const isPunctured = this.damageEnabled && this.puncturedWheels.has(id);
      const commercialGripScale =
        (setup.bodyType === 'camion' ? 0.73 : setup.bodyType === 'furgone' ? 0.89 : 1.0) *
        (isPunctured ? 0.32 : 1.0);
      const tireOut = solveTireForces({
        normalLoadN,
        longitudinalVelMs: wheelLongVel,
        lateralVelMs: wheelLatVel,
        wheelLinearSpeedMs: wr.omega * cfg.radius,
        surface: sample.surface,
        handbrakeFactor: isHandbrakeWheel ? 1 : 0,
        tireCompound: setup.tireCompound,
        tireWidth: setup.tireWidth,
        tireSectionWidthMm: setup.dimensions.tireSectionWidthMm,
        tireProfilePct: setup.dimensions.tireProfilePct,
        wheelDiameterM: setup.dimensions.wheelDiameterM,
        tireTempC: wr.tempC,
        tireSurfaceTempC: wr.surfaceTempC,
        isBrakedStatic: Math.abs(wr.omega) < 0.45 && isWheelBraked,
        commercialGripScale,
      });

      if (isWheelBraked && normalLoadN > 1) {
        totalBrakedHoldCapacityN += tireOut.effectiveMu * normalLoadN;
      }

      const punctureDragN =
        isPunctured && normalLoadN > 10 && Math.abs(wheelLongVel) > 0.2
          ? -Math.sign(wheelLongVel) * (240 + 0.08 * normalLoadN)
          : 0;
      const netLongForce = tireOut.forceLongitudinalN + tireOut.rollingResistanceN + punctureDragN;
      const netLatForce = tireOut.forceLateralN;

      const fxLocal = -sinS * netLongForce + cosS * netLatForce;
      const fzLocal = -cosS * netLongForce - sinS * netLatForce;
      wheelLocalForces[id].fx = fxLocal;
      wheelLocalForces[id].fz = fzLocal;
      axleLatForceByAxle.set(cfg.axleIndex, (axleLatForceByAxle.get(cfg.axleIndex) ?? 0) + fxLocal);

      // Apply local tire force + ground normal reaction to world force & local pitch/roll/yaw torque
      this._windForceLocal.x = fxLocal;
      this._windForceLocal.y = 0;
      this._windForceLocal.z = fzLocal;
      rotateVecByQuat(this._windForceLocal, this.quat, this._windForceWorld);

      this._normalWorld.x = sample.normalX * normalLoadN;
      this._normalWorld.y = sample.normalY * normalLoadN;
      this._normalWorld.z = sample.normalZ * normalLoadN;
      rotateVecByInvQuat(this._normalWorld, this.quat, this._normalLocal);

      this._forceWorld.x += this._windForceWorld.x + this._normalWorld.x;
      this._forceWorld.y += this._windForceWorld.y + this._normalWorld.y;
      this._forceWorld.z += this._windForceWorld.z + this._normalWorld.z;

      const rx = cfg.mountLocal.x;
      const rz = cfg.mountLocal.z;
      const fyLoc = this._normalLocal.y;
      const fxTotalLoc = fxLocal + this._normalLocal.x;
      const fzTotalLoc = fzLocal + this._normalLocal.z;

      // Pitch uses full CoG lever arm; Roll uses Roll-Center moment arm (h_CoG - h_RC)
      this._torqueLocal.x += cogPitchArmY * fzTotalLoc - rz * fyLoc;
      this._torqueLocal.y += rz * fxTotalLoc - rx * fzTotalLoc;
      this._torqueLocal.z += rx * fyLoc - cogRollArmY * fxTotalLoc;

      // Drive + Differential torque + Service Brake (Type, Disc mm, Bias) + Proportional ABS
      const driveTorque = driveTorqueByWheel[id];
      const wheelBrakeShare = cfg.brakeBiasShare * 0.5;
      const brakeRadiusFactor = Math.max(0.9, cfg.radius / 0.34);
      let serviceBrakeTorque =
        4650 *
        massRatio *
        brakeRadiusFactor *
        brakeSpec.torqueMult *
        brakeSpec.biteMult *
        discFactor *
        wheelBrakeShare *
        serviceBrake;

      const absLevel = normalizeAidLevel(setup.aids.abs);
      if (
        absLevel !== 'off' &&
        serviceBrake > 0.05 &&
        absSpeedMs > 1.8 &&
        !isHandbrakeWheel &&
        Math.abs(wheelLongVel) > 1.4
      ) {
        const travelDir = Math.sign(wheelLongVel);
        const wheelTrend = wr.omega * cfg.radius;
        const brakeSlip =
          (travelDir * (wheelLongVel - wheelTrend)) / Math.max(2.4, Math.abs(wheelLongVel));

        const absTriggerSlip = absLevel === 'sport' ? 0.165 : 0.11;
        const absReleaseSlip = absLevel === 'sport' ? 0.34 : 0.25;
        const absSlope = absLevel === 'sport' ? 4.2 : 5.4;
        const absMinMod = absLevel === 'sport' ? 0.24 : 0.16;

        if (brakeSlip > absTriggerSlip) {
          this.absActiveTimer = 0.16;
          if (brakeSlip > absReleaseSlip || travelDir * wr.omega < 0) {
            serviceBrakeTorque *= absLevel === 'sport' ? 0.14 : 0.08;
          } else {
            const targetMod = Math.max(absMinMod, 1 - (brakeSlip - absTriggerSlip) * absSlope);
            const pulse = 0.78 + 0.22 * Math.sin(this.absPulsePhase * Math.PI * 2);
            serviceBrakeTorque *= Math.min(1, targetMod * pulse);
          }
        }
      }

      let espBrake = espBrakeTorqueByWheel[id];
      if (espBrake > 0 && Math.abs(wheelLongVel) > 1.4) {
        const travelDir = Math.sign(wheelLongVel);
        const espSlip =
          (travelDir * (wheelLongVel - wr.omega * cfg.radius)) /
          Math.max(2.4, Math.abs(wheelLongVel));
        if (espSlip > 0.22 || travelDir * wr.omega < 0) {
          espBrake = 0;
        } else if (espSlip > 0.13) {
          espBrake *= Math.max(0.15, 1 - (espSlip - 0.13) * 8);
        }
      }

      const maxBrakeTorque =
        serviceBrakeTorque +
        espBrake +
        (isHandbrakeWheel ? 5400 * massRatio * brakeRadiusFactor : 0);
      const reactionTorque = -tireOut.forceLongitudinalN * cfg.radius;
      // Include reflected engine/flywheel rotational inertia on driven wheels in lower gears
      // so explicit Euler substeps don't artificially spike wheel speed & trip false TCS cuts
      const reflectedInertia =
        cfg.driveShare > 0 && drivenWeightSum > 0
          ? Math.min(4.8, 0.045 * activeRatio * activeRatio * (cfg.driveShare / drivenWeightSum))
          : 0;
      const effectiveWheelInertia = cfg.inertia + reflectedInertia;
      const omegaAfterDrive = wr.omega + (driveTorque / effectiveWheelInertia) * dt;
      const targetGroundOmega = wheelLongVel / Math.max(0.1, cfg.radius);
      const deltaReaction = (reactionTorque / effectiveWheelInertia) * dt;
      const slipOmega = omegaAfterDrive - targetGroundOmega;
      if (
        Math.abs(slipOmega) > 1e-4 &&
        Math.sign(deltaReaction) === -Math.sign(slipOmega) &&
        Math.abs(deltaReaction) > Math.abs(slipOmega)
      ) {
        wr.omega = targetGroundOmega;
      } else {
        wr.omega = omegaAfterDrive + deltaReaction;
      }

      if (maxBrakeTorque > 0) {
        const brakeDelta = (maxBrakeTorque / cfg.inertia) * dt;
        if (Math.abs(wr.omega) <= brakeDelta) {
          wr.omega = 0;
        } else {
          wr.omega -= Math.sign(wr.omega) * brakeDelta;
        }
      }

      if (driveThrottle < 0.03 && absSpeedMs < 0.18 && Math.abs(wr.omega) < 0.85) {
        wr.omega = 0;
      }

      wr.omega = Math.max(-120, Math.min(420, wr.omega));
      wr.spinAngle = (wr.spinAngle + wr.omega * dt) % (Math.PI * 200);

      // Update per-wheel tire temperature (slip + brake + rolling + carcass flexing hysteresis)
      const wheelGroundSpeedMs = Math.hypot(wheelLongVel, wheelLatVel);
      const slipSpeedLong = Math.abs(wr.omega * cfg.radius - wheelLongVel);
      const slipPowerW =
        Math.abs(tireOut.forceLongitudinalN) * slipSpeedLong +
        Math.abs(tireOut.forceLateralN) * Math.abs(wheelLatVel);
      const brakePowerW = maxBrakeTorque * Math.abs(wr.omega);
      const rollingPowerW = Math.abs(tireOut.rollingResistanceN) * Math.abs(wheelLongVel);
      const planarForceN = Math.hypot(tireOut.forceLateralN, tireOut.forceLongitudinalN);
      const carcassFlexPowerW =
        (0.028 * normalLoadN + 0.075 * planarForceN) * wheelGroundSpeedMs;
      const isWetGround =
        sample.surface.type === 'wet_asphalt' ||
        sample.surface.type === 'snow_ice' ||
        sample.isBlackIce ||
        this.surfaceWetness > 0.25;

      wr.tempC = stepTireTemperature(
        wr.tempC,
        this.environmentConfig.temperatureC,
        slipPowerW,
        brakePowerW,
        wheelGroundSpeedMs,
        rollingPowerW,
        isWetGround,
        this.environmentConfig.weather,
        dt,
        carcassFlexPowerW
      );
      wr.surfaceTempC = stepTireSurfaceTempC(
        wr.surfaceTempC,
        wr.tempC,
        slipPowerW,
        sample.surface.type === 'dry_asphalt',
        isWetGround,
        wheelGroundSpeedMs,
        dt
      );

      // Add subtle geometric Roll-Center vertical load display shift for outer vs inner wheel realism
      const axleLat = axleLatForceByAxle.get(cfg.axleIndex) ?? 0;
      const geomTransferN =
        normalLoadN > 0
          ? ((cfg.isLeft ? 1 : -1) * axleLat * est.rollCenterHeightM) / Math.max(1.2, this.trackWidthM)
          : 0;
      const reportedLoadN = Math.max(0, normalLoadN + geomTransferN * 0.5);

      const wt = wr.telemetry;
      const instantLoadKg = reportedLoadN / GRAVITY;
      const hudSmoothAlpha = Math.min(1, 15.0 * dt);
      wr.smoothLoadKg += (instantLoadKg - wr.smoothLoadKg) * hudSmoothAlpha;
      wr.smoothUtil += (tireOut.utilization - wr.smoothUtil) * hudSmoothAlpha;
      wr.smoothMu += (tireOut.effectiveMu - wr.smoothMu) * Math.min(1, 12.0 * dt);
      wr.smoothTempC += (wr.tempC - wr.smoothTempC) * Math.min(1, 4.0 * dt);
      wr.smoothSurfaceTempC += (wr.surfaceTempC - wr.smoothSurfaceTempC) * Math.min(1, 14.0 * dt);

      wt.surfaceType = sample.surface.type;
      wt.surfaceLabel = sample.surface.label;
      wt.surfaceLevel = sample.surface.level;
      wt.levelLabel = sample.surface.levelLabel;
      wt.verticalLoadKg = Math.round(instantLoadKg);
      wt.gripState = tireOut.gripState;
      wt.utilization = tireOut.utilization;
      wt.aquaplaningLoss = tireOut.aquaplaningLoss;
      wt.effectiveMu = tireOut.effectiveMu;
      wt.suspensionCompression = Math.max(0, Math.min(1, wr.compression / cfg.restLength));
      wt.suspensionTravelM = wr.compression;
      wt.steerAngleRad = wr.steerAngle;
      wt.spinAngleRad = wr.spinAngle;
      wt.omegaRadS = wr.omega;
      wt.worldX = wheelMountWorlds[id].x;
      const suspDrop = -(cfg.restLength - wr.compression);
      const wheelCenterWorldY = wheelMountWorlds[id].y + this._chassisUpWorld.y * suspDrop;
      wt.worldY =
        wheelUpDotTerrain[id] >= 0.25
          ? Math.max(sample.height + cfg.radius, wheelCenterWorldY)
          : wheelCenterWorldY;
      wt.worldZ = wheelMountWorlds[id].z;
      wt.onRamp = sample.onRamp;
      wt.tireTempC = Math.round(wr.tempC);
      wt.tireSurfaceTempC = Math.round(wr.surfaceTempC);
      wt.thermalState = getTireThermalState(setup.tireCompound, wr.tempC);
      wt.isBlackIce = sample.isBlackIce;
      wt.slipRatio = Math.abs(tireOut.slipRatio);
      wt.slipAngleDeg = tireOut.slipAngleDeg;
      wt.frictionPowerWatts = Math.round(tireOut.frictionPowerWatts);
    }

    // 6b. Rigid-Body Chassis / Roof / Side Ground Contact (Prevents bouncing ball & sinking upside-down)
    const hullHalfW = Math.max(0.45, this.trackWidthM * 0.5 + 0.06);
    const hullFrontZ =
      this.wheelConfigs.FL.mountLocal.z - Math.max(0.36, setup.bodyShape.hoodLengthM * 0.85 + 0.25);
    const hullRearZ =
      this.wheelConfigs.RL.mountLocal.z + Math.max(0.36, setup.bodyShape.rearLengthM * 0.85 + 0.25);
    const hullCabH = Math.max(
      0.76,
      (setup.bodyShape.cabinHeightM + 0.36) * setup.dimensions.bodyHeightScale
    );
    const hullMountY = this.wheelConfigs.FL.mountLocal.y;
    const hullRoofY = hullMountY + hullCabH * 0.92;
    const hullHoodY =
      hullMountY + Math.max(0.32, (setup.bodyShape.hoodHeightM + 0.24) * setup.dimensions.bodyHeightScale);
    const hullSillY = hullMountY + 0.08;
    const hullRoofFrontZ = hullFrontZ * 0.58 + hullRearZ * 0.42;
    const hullRoofRearZ = hullRearZ * 0.88;

    const kHull = 46000 * massRatio;
    const cHullIn = 2 * Math.sqrt(kHull * this.massKg) * 0.94;
    const cHullOut = cHullIn * 0.65;
    const muHullSlide = 0.64;

    let hullContactCount = 0;
    let maxHullPenetration = 0;
    let maxHullImpactSpeed = 0;
    let maxHullImpactIsFront = false;
    let maxHullImpactSideSign = 1;

    // Evaluate 10 perimeter points (4 roof, 2 hood/nose, 4 lower sills)
    for (let hi = 0; hi < 10; hi++) {
      const signX = hi % 2 === 0 ? -1 : 1;
      if (hi < 2) {
        this._hullLocalPt.x = signX * hullHalfW * 0.86;
        this._hullLocalPt.y = hullRoofY;
        this._hullLocalPt.z = hullRoofFrontZ;
      } else if (hi < 4) {
        this._hullLocalPt.x = signX * hullHalfW * 0.86;
        this._hullLocalPt.y = hullRoofY;
        this._hullLocalPt.z = hullRoofRearZ;
      } else if (hi < 6) {
        this._hullLocalPt.x = signX * hullHalfW * 0.88;
        this._hullLocalPt.y = hullHoodY;
        this._hullLocalPt.z = hullFrontZ;
      } else if (hi < 8) {
        this._hullLocalPt.x = signX * hullHalfW * 0.95;
        this._hullLocalPt.y = hullSillY;
        this._hullLocalPt.z = hullFrontZ;
      } else {
        this._hullLocalPt.x = signX * hullHalfW * 0.95;
        this._hullLocalPt.y = hullSillY;
        this._hullLocalPt.z = hullRearZ;
      }

      rotateVecByQuat(this._hullLocalPt, this.quat, this._hullRWorld);
      const px = this.pos.x + this._hullRWorld.x;
      const py = this.pos.y + this._hullRWorld.y;
      const pz = this.pos.z + this._hullRWorld.z;

      const rawHullSample = this.customGroundSampler
        ? this.customGroundSampler(px, pz, Math.max(py, this.pos.y), absSpeedMs)
        : this.customTrack
          ? getTrackTerrainSampleAt(this.customTrack, px, pz, Math.max(py, this.pos.y), absSpeedMs)
          : getTerrainSampleAt(px, pz, this.surfaceConfig, absSpeedMs);

      const pen = rawHullSample.height - py;
      if (pen <= 0) continue;

      hullContactCount++;
      if (pen > maxHullPenetration) maxHullPenetration = pen;

      const nx = rawHullSample.normalX;
      const ny = rawHullSample.normalY;
      const nz = rawHullSample.normalZ;

      const vx = this.vel.x + (this.angVel.y * this._hullRWorld.z - this.angVel.z * this._hullRWorld.y);
      const vy = this.vel.y + (this.angVel.z * this._hullRWorld.x - this.angVel.x * this._hullRWorld.z);
      const vz = this.vel.z + (this.angVel.x * this._hullRWorld.y - this.angVel.y * this._hullRWorld.x);

      const vn = vx * nx + vy * ny + vz * nz;
      if (-vn > maxHullImpactSpeed) {
        maxHullImpactSpeed = -vn;
        maxHullImpactIsFront = hi < 8;
        maxHullImpactSideSign = signX;
      }

      const cEff = vn < 0 ? cHullIn : cHullOut;
      const fn = Math.max(0, kHull * pen - cEff * vn);

      const vtx = vx - vn * nx;
      const vty = vy - vn * ny;
      const vtz = vz - vn * nz;
      const vtMag = Math.hypot(vtx, vty, vtz);

      let ftx = 0;
      let fty = 0;
      let ftz = 0;
      if (vtMag > 0.03 && fn > 0) {
        const ftMag = Math.min(muHullSlide * fn, vtMag * this.massKg * 16);
        const invVt = -ftMag / vtMag;
        ftx = vtx * invVt;
        fty = vty * invVt;
        ftz = vtz * invVt;
      }

      this._hullForceWorld.x = nx * fn + ftx;
      this._hullForceWorld.y = ny * fn + fty;
      this._hullForceWorld.z = nz * fn + ftz;

      this._forceWorld.x += this._hullForceWorld.x;
      this._forceWorld.y += this._hullForceWorld.y;
      this._forceWorld.z += this._hullForceWorld.z;

      this._hullTorqueWorld.x =
        this._hullRWorld.y * this._hullForceWorld.z - this._hullRWorld.z * this._hullForceWorld.y;
      this._hullTorqueWorld.y =
        this._hullRWorld.z * this._hullForceWorld.x - this._hullRWorld.x * this._hullForceWorld.z;
      this._hullTorqueWorld.z =
        this._hullRWorld.x * this._hullForceWorld.y - this._hullRWorld.y * this._hullForceWorld.x;

      rotateVecByInvQuat(this._hullTorqueWorld, this.quat, this._hullTorqueLocal);
      this._torqueLocal.x += this._hullTorqueLocal.x;
      this._torqueLocal.y += this._hullTorqueLocal.y;
      this._torqueLocal.z += this._hullTorqueLocal.z;
    }

    if (hullContactCount > 0) {
      if (maxHullPenetration > 0.06) {
        this.pos.y += (maxHullPenetration - 0.06) * 0.45;
        if (this.vel.y < 0) {
          this.vel.y *= 0.65;
        }
      }
      if (this.damageEnabled && maxHullImpactSpeed >= 5.5) {
        this.applyImpactDamage({
          closingSpeedMs: maxHullImpactSpeed,
          frontalFactor: maxHullImpactIsFront ? 0.80 : 0.48,
          sideSign: maxHullImpactSideSign,
          canPuncture: maxHullImpactSpeed >= 10.8,
        });
      }
    }

    // 6c. Hydrodynamic Water Immersion Drag (Lakes, Rivers & Coastal Sea; 0 atop Bridges)
    if (this.customTrack) {
      const wDepth = getTrackWaterDepthAt(this.customTrack, this.pos.x, this.pos.z, this.pos.y);
      this.waterDepthM = wDepth;
      if (wDepth > 0.04) {
        const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
        const dragCoeff = (240 + 360 * horizSpeed) * wDepth * massRatio;
        this._forceWorld.x -= this.vel.x * dragCoeff;
        this._forceWorld.z -= this.vel.z * dragCoeff;
        // Buoyancy-like vertical damping & subtle vertical push in deep water
        this._forceWorld.y += Math.max(-1800, (wDepth * 2600 - this.vel.y * 1900) * massRatio);
        this.waterSplashIntensity = Math.min(1, wDepth * 1.45 * Math.min(1, horizSpeed / 7.5));
      } else {
        this.waterSplashIntensity = 0;
      }
    } else {
      this.waterDepthM = 0;
      this.waterSplashIntensity = 0;
    }

    // 7. Integrate Rigid Body Linear & Angular State
    this.vel.x += (this._forceWorld.x / this.massKg) * dt;
    this.vel.y += (this._forceWorld.y / this.massKg) * dt;
    this.vel.z += (this._forceWorld.z / this.massKg) * dt;

    const postIntegrateSpeedMs = Math.hypot(this.vel.x, this.vel.z);
    const gravitySlopePullN = this.massKg * GRAVITY * maxSlopeSin;
    const hasBrakedHillHold =
      driveThrottle < 0.03 &&
      (serviceBrake > 0.08 || input.handbrake) &&
      postIntegrateSpeedMs < 0.25 &&
      totalBrakedHoldCapacityN > gravitySlopePullN * 1.04;
    const flatParkingDamp =
      maxSlopeSin < 0.02 && absSpeedMs < 0.05 && driveThrottle < 0.02;

    const isParkedFlat =
      maxSlopeSin < 0.02 &&
      absSpeedMs < 0.14 &&
      driveThrottle < 0.02 &&
      !this.wheels.FL.telemetry.onRamp &&
      !this.wheels.RL.telemetry.onRamp;

    if (hasBrakedHillHold) {
      const holdDamp = Math.exp(-42 * dt);
      this.vel.x *= holdDamp;
      this.vel.z *= holdDamp;
      if (Math.hypot(this.vel.x, this.vel.z) < 0.012) {
        this.vel.x = 0;
        this.vel.z = 0;
      }
    } else if (flatParkingDamp) {
      const holdDamp = Math.exp(-18 * dt);
      this.vel.x *= holdDamp;
      this.vel.z *= holdDamp;
    }
    if (isParkedFlat && Math.abs(this.vel.y) < 0.04) {
      this.vel.y *= Math.exp(-16 * dt);
    }

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // Solid Scenery & Bridge Pier Collisions (trees, boulders, buildings, streetlamps, viaduct piers)
    let barrierScrapeActive = false;
    if (this.customTrack || this.customHorizontalCollider) {
      const obsHalfW = Math.max(0.75, this.trackWidthM * 0.5 + 0.08);
      const obsHalfL = Math.max(
        1.6,
        Math.abs(this.wheelConfigs.RL.mountLocal.z - this.wheelConfigs.FL.mountLocal.z) * 0.5 +
          Math.max(setup.bodyShape.hoodLengthM, setup.bodyShape.rearLengthM) * 0.65
      );
      const obsHit = this.customTrack
        ? evaluateTrackObstacleCollisions(
            this.customTrack,
            this.pos.x,
            this.pos.y,
            this.pos.z,
            obsHalfW,
            obsHalfL,
            this._fwdWorld.x,
            this._fwdWorld.z
          )
        : this.customHorizontalCollider!.evaluateObstacle(
            this.pos.x,
            this.pos.y,
            this.pos.z,
            obsHalfW,
            obsHalfL,
            this._fwdWorld.x,
            this._fwdWorld.z
          );
      if (obsHit) {
        this.pos.x += obsHit.pushX;
        this.pos.z += obsHit.pushZ;
        const closingVn = -(this.vel.x * obsHit.normalX + this.vel.z * obsHit.normalZ);
        if (closingVn > 0) {
          const impulseScale = 1.2; // 0.20 restitution
          this.vel.x += impulseScale * closingVn * obsHit.normalX;
          this.vel.z += impulseScale * closingVn * obsHit.normalZ;

          // Subtle tangential friction & yaw deflection from off-center obstacle strike
          const rx = obsHit.contactX - this.pos.x;
          const rz = obsHit.contactZ - this.pos.z;
          const torqueY = rz * obsHit.normalX - rx * obsHit.normalZ;
          this.angVel.y += (torqueY * closingVn * 0.35) / Math.max(0.6, Math.sqrt(massRatio));

          if (this.damageEnabled && closingVn >= 4.0) {
            const fwdDotIn =
              this._fwdWorld.x * obsHit.normalX + this._fwdWorld.z * obsHit.normalZ;
            const rightWX = -this._fwdWorld.z;
            const rightWZ = this._fwdWorld.x;
            const sideSign = rightWX * obsHit.normalX + rightWZ * obsHit.normalZ >= 0 ? -1 : 1;
            this.applyImpactDamage({
              closingSpeedMs: closingVn,
              frontalFactor: Math.max(0.35, -fwdDotIn),
              sideSign,
              wheelId: sideSign < 0 ? 'FL' : 'FR',
              canPuncture: closingVn >= 8.5,
            });
          }
        }
      }

      // Horizontal-only side barrier / guardrail sliding collision (zero lift, zero rollover torque)
      const barrierHalfW = Math.max(0.76, this.trackWidthM * 0.5 + 0.12);
      const barrierFrontDist =
        Math.abs(this.wheelConfigs.FL.mountLocal.z) +
        Math.max(0.28, setup.bodyShape.hoodLengthM * 0.78 + 0.18);
      const barrierRearDist =
        Math.abs(this.wheelConfigs.RL.mountLocal.z) +
        Math.max(0.28, setup.bodyShape.rearLengthM * 0.78 + 0.18);
      const bHit = this.customTrack
        ? evaluateTrackBarrierHullCollision(
            this.customTrack,
            this.pos.x,
            this.pos.y,
            this.pos.z,
            barrierHalfW,
            barrierFrontDist,
            barrierRearDist,
            this._fwdWorld.x,
            this._fwdWorld.z
          )
        : this.customHorizontalCollider!.evaluateBarrierHull(
            this.pos.x,
            this.pos.y,
            this.pos.z,
            barrierHalfW,
            barrierFrontDist,
            barrierRearDist,
            this._fwdWorld.x,
            this._fwdWorld.z
          );
      if (bHit) {
        barrierScrapeActive = true;
        // Purely horizontal separation — never modify pos.y or vel.y
        this.pos.x += bHit.pushX;
        this.pos.z += bHit.pushZ;

        const nx = bHit.normalX;
        const nz = bHit.normalZ;
        const vn = this.vel.x * nx + this.vel.z * nz;
        const closingSpeed = vn < 0 ? -vn : 0;

        if (vn < 0) {
          // Near-zero restitution (~0.05) avoids bouncing back across the track
          const jN = -(1 + 0.05) * vn;
          this.vel.x += jN * nx;
          this.vel.z += jN * nz;
        }

        // Low barrier sliding friction (~0.08) preserves forward momentum while scraping
        const tx = -nz;
        const tz = nx;
        const vt = this.vel.x * tx + this.vel.z * tz;
        const normalImpulseDv = Math.max(closingSpeed * 1.05, bHit.penetrationM * 9.5);
        const maxFrictionDv = 0.08 * normalImpulseDv;
        const frictionDv = Math.sign(vt) * Math.min(Math.abs(vt) * 0.35, maxFrictionDv);
        this.vel.x -= frictionDv * tx;
        this.vel.z -= frictionDv * tz;

        // Smooth horizontal heading alignment toward barrier tangent (no over-rotation or roll torque)
        const dirSign = this._fwdWorld.x * tx + this._fwdWorld.z * tz >= 0 ? 1 : -1;
        const wallDirX = tx * dirSign;
        const wallDirZ = tz * dirSign;
        const alignSin = this._fwdWorld.z * wallDirX - this._fwdWorld.x * wallDirZ;
        if (bHit.sameSideMultiPoint) {
          this.angVel.y = this.angVel.y * Math.exp(-16 * dt) + alignSin * 0.65;
        } else {
          const targetYawRate = Math.max(-1.6, Math.min(1.6, alignSin * 4.5));
          this.angVel.y = this.angVel.y * 0.72 + targetYawRate * 0.28;
        }

        if (this.damageEnabled && closingSpeed >= 4.2) {
          const fwdDotIn = this._fwdWorld.x * nx + this._fwdWorld.z * nz;
          this.applyImpactDamage({
            closingSpeedMs: closingSpeed,
            frontalFactor: Math.max(0.25, -fwdDotIn),
            sideSign: bHit.sideSign,
            wheelId: bHit.sideSign < 0 ? 'FL' : 'FR',
            canPuncture: closingSpeed >= 10.5,
          });
        }
      }
    }

    const bound =
      this.customTrack || this.customGroundSampler
        ? this.customTrackBoundM
        : PROVING_GROUND_HALF_SIZE - 4.5;
    let wallImpactSpeed = 0;
    let wallNormalX = 0;
    let wallNormalZ = 0;
    if (!(this.unboundedWorld && this.customGroundSampler && !this.customTrack)) {
      if (this.pos.x > bound) {
        this.pos.x = bound;
        if (this.vel.x > wallImpactSpeed) {
          wallImpactSpeed = this.vel.x;
          wallNormalX = -1;
          wallNormalZ = 0;
        }
        this.vel.x = Math.min(0, this.vel.x) * -0.18;
      } else if (this.pos.x < -bound) {
        this.pos.x = -bound;
        if (-this.vel.x > wallImpactSpeed) {
          wallImpactSpeed = -this.vel.x;
          wallNormalX = 1;
          wallNormalZ = 0;
        }
        this.vel.x = Math.max(0, this.vel.x) * -0.18;
      }
      if (this.pos.z > bound) {
        this.pos.z = bound;
        if (this.vel.z > wallImpactSpeed) {
          wallImpactSpeed = this.vel.z;
          wallNormalX = 0;
          wallNormalZ = -1;
        }
        this.vel.z = Math.min(0, this.vel.z) * -0.18;
      } else if (this.pos.z < -bound) {
        this.pos.z = -bound;
        if (-this.vel.z > wallImpactSpeed) {
          wallImpactSpeed = -this.vel.z;
          wallNormalX = 0;
          wallNormalZ = 1;
        }
        this.vel.z = Math.max(0, this.vel.z) * -0.18;
      }
    }

    if (this.damageEnabled && wallImpactSpeed >= 4.5) {
      const fwdDotIn = this._fwdWorld.x * wallNormalX + this._fwdWorld.z * wallNormalZ;
      const rightWorldX = -this._fwdWorld.z;
      const rightWorldZ = this._fwdWorld.x;
      const sideSign = rightWorldX * wallNormalX + rightWorldZ * wallNormalZ >= 0 ? -1 : 1;
      this.applyImpactDamage({
        closingSpeedMs: wallImpactSpeed,
        frontalFactor: Math.max(0.35, -fwdDotIn),
        sideSign,
        wheelId: sideSign < 0 ? 'FL' : 'FR',
        canPuncture: true,
      });
    }

    const localAngVel = { x: 0, y: 0, z: 0 };
    rotateVecByInvQuat(this.angVel, this.quat, localAngVel);

    if (barrierScrapeActive) {
      this._torqueLocal.x *= 0.25;
      this._torqueLocal.z *= 0.16;
    }

    const isOverturnedScrape = hullContactCount > 0 && this._chassisUpWorld.y < 0.55;
    const angDampScale = Math.sqrt(massRatio);
    const angDampBoost = isOverturnedScrape ? 5.2 : isParkedFlat ? 2.4 : 1.0;
    this._torqueLocal.x -= localAngVel.x * 210 * angDampScale * angDampBoost;
    this._torqueLocal.z -= localAngVel.z * 215 * angDampScale * angDampBoost;
    if (isParkedFlat || isOverturnedScrape) {
      this._torqueLocal.y -= localAngVel.y * (isOverturnedScrape ? 520 : 280) * angDampScale;
    }

    localAngVel.x += (this._torqueLocal.x / this.inertiaXX) * dt;
    localAngVel.y += (this._torqueLocal.y / this.inertiaYY) * dt;
    localAngVel.z += (this._torqueLocal.z / this.inertiaZZ) * dt;

    if (barrierScrapeActive) {
      localAngVel.x *= Math.exp(-14 * dt);
      localAngVel.z *= Math.exp(-18 * dt);
    }

    if (isOverturnedScrape) {
      const scrapeBleed = Math.exp(-3.6 * dt);
      localAngVel.x *= scrapeBleed;
      localAngVel.y *= scrapeBleed;
      localAngVel.z *= scrapeBleed;
    }

    rotateVecByQuat(localAngVel, this.quat, this.angVel);
    integrateQuat(this.quat, this.angVel, dt);

    // Track settled overturned state for clean HUD reset prompt
    const postHullSpeedMs = Math.hypot(this.vel.x, this.vel.z);
    if (this._chassisUpWorld.y < 0.35 && postHullSpeedMs < 0.95) {
      this.overturnedTimer += dt;
    } else {
      this.overturnedTimer = 0;
    }

    // 8. Compute chassis G-forces from world-space velocity derivative (includes centripetal omega x v)
    this._worldAccel.x = (this.vel.x - this.prevWorldVel.x) / dt;
    this._worldAccel.y = (this.vel.y - this.prevWorldVel.y) / dt;
    this._worldAccel.z = (this.vel.z - this.prevWorldVel.z) / dt;
    this.prevWorldVel.x = this.vel.x;
    this.prevWorldVel.y = this.vel.y;
    this.prevWorldVel.z = this.vel.z;

    rotateVecByInvQuat(this._worldAccel, this.quat, this._localAccel);
    const axLocal = this._localAccel.x;
    const ayLocal = this._localAccel.y;
    const azLocal = this._localAccel.z;

    const rawGLong = isParkedFlat ? 0 : -azLocal / GRAVITY;
    const rawGLat = isParkedFlat ? 0 : axLocal / GRAVITY;
    const rawGVert = 1 + ayLocal / GRAVITY;

    const gFilter = Math.min(1, 14 * dt);
    this.gLong += (rawGLong - this.gLong) * gFilter;
    this.gLat += (rawGLat - this.gLat) * gFilter;
    this.gVert += (rawGVert - this.gVert) * gFilter;

    // 9. Moving-average smoothing for HUD display
    const postSpeedKmh = Math.hypot(this.vel.x, this.vel.z) * 3.6;
    const cleanSpeedKmh = postSpeedKmh < 0.25 && driveThrottle < 0.02 ? 0 : postSpeedKmh;
    const { pitch, roll } = this.getEulerAngles();
    const displayAlpha = Math.min(1, 7.0 * dt);
    const bodyAttitudeAlpha = Math.min(1, 16.0 * dt);
    this.hudSpeedKmh += (cleanSpeedKmh - this.hudSpeedKmh) * Math.min(1, 12 * dt);
    this.hudRpm += (this.rpm - this.hudRpm) * Math.min(1, 10 * dt);
    this.hudGLong += (this.gLong - this.hudGLong) * displayAlpha;
    this.hudGLat += (this.gLat - this.hudGLat) * displayAlpha;
    this.hudPitchRad += (pitch - this.hudPitchRad) * bodyAttitudeAlpha;
    this.hudRollRad += (roll - this.hudRollRad) * bodyAttitudeAlpha;
    this.hudAeroDownforceKg += (this.aeroDownforceN / GRAVITY - this.hudAeroDownforceKg) * displayAlpha;
    this.hudConsumptionPer100Km +=
      (this.instantConsumptionPer100Km - this.hudConsumptionPer100Km) * Math.min(1, 5.5 * dt);
    this.hudBoostBar += (this.boostBar - this.hudBoostBar) * Math.min(1, 12 * dt);
  }

  public getEulerAngles(): { pitch: number; yaw: number; roll: number } {
    const q = this.quat;
    const sinp = 2 * (q.w * q.x - q.y * q.z);
    const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);
    const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
    const roll = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.x * q.x + q.z * q.z));
    return { pitch, yaw, roll };
  }

  public getTelemetrySnapshot(): VehicleTelemetry {
    const speedMs = Math.hypot(this.vel.x, this.vel.z);
    const { pitch, yaw, roll } = this.getEulerAngles();
    const engineSpec = ENGINE_SPECS[this.vehicleSetup.engineType];
    const pt = resolveEffectivePowertrain(this.vehicleSetup);

    const gearLabel =
      this.gear === -1
        ? 'R'
        : this.gear === 0
          ? 'N'
          : engineSpec.singleSpeed
            ? 'D'
            : String(this.gear);

    const allWheels = this.activeWheelIds.map((id) => ({ ...this.wheels[id].telemetry }));

    return {
      speedKmh: speedMs * 3.6,
      speedMs,
      rpm: Math.round(this.rpm),
      tachMaxRpm: pt.tachMaxRpm,
      redlineRpm: pt.redlineRpm,
      engineType: this.vehicleSetup.engineType,
      cylinders: this.vehicleSetup.cylinders,
      hasTurbo: engineSpec.hasTurbo,
      boostBar: Number(this.boostBar.toFixed(2)),
      maxBoostBar: engineSpec.maxBoostBar,
      fuelLevelPct: Number(this.fuelLevelPct.toFixed(1)),
      fuelRemainingUnits: Number(this.fuelRemainingUnits.toFixed(2)),
      fuelCapacityUnits: this.fuelCapacityUnits,
      fuelMassKg: Math.round(this.currentFuelMassKg),
      instantFuelRatePerHour: Number(this.instantFuelRatePerHour.toFixed(1)),
      instantConsumptionPer100Km: Number(this.instantConsumptionPer100Km.toFixed(1)),
      consumptionUnit: this.vehicleSetup.engineType === 'electric' ? 'kWh/100km' : 'L/100km',
      engineStalled: this.engineStalled,
      infiniteFuel: this.vehicleSetup.infiniteFuel,
      electricPowerPct: Math.round(this.electricPowerPct),
      gear: this.gear,
      gearCount: resolveGearCount(this.vehicleSetup),
      gearLabel,
      shiftMode: this.vehicleSetup.shiftMode ?? 'standard',
      steerWheelAngleRad: this.steerWheelAngleRad,
      frontSteerAngleRad: 0.5 * (this.wheels.FL.steerAngle + this.wheels.FR.steerAngle),
      gLongitudinal: this.gLong,
      gLateral: this.gLat,
      gVertical: this.gVert,
      pitchRad: pitch,
      rollRad: roll,
      yawRad: yaw,
      posX: this.pos.x,
      posY: this.pos.y,
      posZ: this.pos.z,
      chassisCenterOffsetZ: this.chassisCenterOffsetZ,
      aeroDownforceKg: Math.round(this.aeroDownforceN / GRAVITY),
      ambientTempC: Math.round(this.environmentConfig.temperatureC),
      airDensityKgM3: Number(computeAirDensity(this.environmentConfig.temperatureC).toFixed(3)),
      surfaceWetness: this.surfaceWetness,
      weather: this.environmentConfig.weather,
      windSpeedKmh: this.environmentConfig.windSpeedKmh,
      windDirectionDeg: this.environmentConfig.windDirectionDeg,
      crosswindForceN: Math.round(this.crosswindForceN),
      wheels: {
        FL: { ...this.wheels.FL.telemetry },
        FR: { ...this.wheels.FR.telemetry },
        RL: { ...this.wheels.RL.telemetry },
        RR: { ...this.wheels.RR.telemetry },
      },
      allWheels,
      axleCount: this.vehicleSetup.axleCount,
      totalMassKg: Math.round(this.massKg),
      differentialType: this.vehicleSetup.differentialType,
      brakeType: this.vehicleSetup.brakes.brakeType,
      brakeDiscDiameterMm: this.vehicleSetup.brakes.discDiameterMm,
      brakeBiasFront: this.vehicleSetup.brakes.brakeBiasFront,
      throttleApplied: this.smoothedThrottle,
      brakeApplied: this.smoothedBrake,
      handbrakeApplied: this.handbrakeApplied,
      wheelRadiusM: this.engineeringEst.wheelRadiusM,
      wheelWidthM: this.engineeringEst.tireWidthM,
      tireProfilePct: this.vehicleSetup.dimensions.tireProfilePct,
      wheelbaseM: this.wheelbaseM,
      trackWidthM: this.trackWidthM,
      absLevel: normalizeAidLevel(this.vehicleSetup.aids.abs),
      tcsLevel: normalizeAidLevel(this.vehicleSetup.aids.tcs),
      espLevel: normalizeAidLevel(this.vehicleSetup.aids.esp),
      absEnabled: normalizeAidLevel(this.vehicleSetup.aids.abs) !== 'off',
      tcsEnabled: normalizeAidLevel(this.vehicleSetup.aids.tcs) !== 'off',
      espEnabled: normalizeAidLevel(this.vehicleSetup.aids.esp) !== 'off',
      absActive: normalizeAidLevel(this.vehicleSetup.aids.abs) !== 'off' && this.absActiveTimer > 0,
      tcsActive: normalizeAidLevel(this.vehicleSetup.aids.tcs) !== 'off' && this.tcsActiveTimer > 0,
      espActive: normalizeAidLevel(this.vehicleSetup.aids.esp) !== 'off' && this.espActiveTimer > 0,
      isOverturned: this.overturnedTimer >= 0.75,
      waterDepthM: Number(this.waterDepthM.toFixed(2)),
      waterSplashIntensity: Number(this.waterSplashIntensity.toFixed(2)),
      damage: {
        enabled: this.damageEnabled,
        enginePowerPct: Math.round(this.enginePowerPct),
        suspensionHealthPct: Math.round(this.suspensionHealthPct),
        frontAlignmentPullDeg: Number(this.frontAlignmentPullDeg.toFixed(2)),
        puncturedWheels: Array.from(this.puncturedWheels),
        overallHealthPct: Math.round(
          Math.max(
            0,
            Math.min(
              100,
              this.enginePowerPct * 0.45 +
                this.suspensionHealthPct * 0.40 +
                Math.max(0, 100 - this.puncturedWheels.size * 28) * 0.15
            )
          )
        ),
        impactCooldownSec: Number(this.damageHitCooldown.toFixed(2)),
      },
    };
  }

  public getDisplayTelemetrySnapshot(): VehicleTelemetry {
    const raw = this.getTelemetrySnapshot();
    const cleanG = (g: number) => (Math.abs(g) < 0.015 ? 0 : g);
    const smoothWheel = (id: AllWheelId): WheelTelemetry => {
      const wr = this.wheels[id];
      const tempC = Math.round(wr.smoothTempC);
      return {
        ...wr.telemetry,
        verticalLoadKg: Math.round(wr.smoothLoadKg),
        utilization: wr.smoothUtil,
        effectiveMu: wr.smoothMu,
        tireTempC: tempC,
        tireSurfaceTempC: Math.round(wr.smoothSurfaceTempC),
        thermalState: getTireThermalState(this.vehicleSetup.tireCompound, wr.smoothTempC),
      };
    };

    const allWheels = this.activeWheelIds.map((id) => smoothWheel(id));

    return {
      ...raw,
      speedKmh: this.hudSpeedKmh < 0.4 ? 0 : this.hudSpeedKmh,
      rpm: Math.round(this.hudRpm),
      boostBar: Number(this.hudBoostBar.toFixed(2)),
      instantConsumptionPer100Km: Number(this.hudConsumptionPer100Km.toFixed(1)),
      gLongitudinal: cleanG(this.hudGLong),
      gLateral: cleanG(this.hudGLat),
      pitchRad: Math.abs(this.hudPitchRad) < 0.0008 ? 0 : this.hudPitchRad,
      rollRad: Math.abs(this.hudRollRad) < 0.0008 ? 0 : this.hudRollRad,
      aeroDownforceKg: Math.round(this.hudAeroDownforceKg),
      wheels: {
        FL: smoothWheel('FL'),
        FR: smoothWheel('FR'),
        RL: smoothWheel('RL'),
        RR: smoothWheel('RR'),
      },
      allWheels,
    };
  }
}

export { CANONICAL_WHEEL_IDS };
