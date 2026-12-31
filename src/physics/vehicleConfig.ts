import type { SurfaceType } from './surfaces';

export type EngineType = 'petrol' | 'petrol_turbo' | 'diesel' | 'diesel_na' | 'electric';
export type CylinderCount = 2 | 3 | 4 | 6 | 8 | 12;
export const THERMAL_GEAR_OPTIONS = [4, 5, 6, 7, 8] as const;
export type ThermalGearCount = (typeof THERMAL_GEAR_OPTIONS)[number];
export type GearCount = 1 | ThermalGearCount;
export type EnginePosition = 'front' | 'mid' | 'rear';
export type DrivetrainType = 'FWD' | 'RWD' | 'AWD';
export type DifferentialType = 'open' | 'lsd' | 'locked';
export type BrakeType = 'steel' | 'vented_sport' | 'carbon_ceramic' | 'air_heavy';
export type AxleCount = 2 | 3 | 4;
export type TireCompound = 'slick' | 'street' | 'offroad' | 'winter';
export type TireWidth = 'narrow' | 'medium' | 'wide';
export type SuspensionSetup = 'comfort' | 'street' | 'sport';
export type AeroLevel = 'none' | 'medium' | 'high' | 'extreme' | 'formula';
export type BodyVariant = 'standard' | 'formula' | 'prototype' | 'monovolume' | 'camper_van';
export const BODY_ARCHETYPE_OPTIONS = [
  'bubble_classic',
  'hatchback',
  'sedan_fastback',
  'suv_crossover',
  'multipla_mpv',
  'coupe_gt',
  'micro_pod',
  'van_camper',
  'truck_cab',
  'formula_cigar',
  'formula_wing',
  'lemans_prototype',
] as const;
export type BodyArchetypeId = (typeof BODY_ARCHETYPE_OPTIONS)[number];
export type GarageCategory = 'reali' | 'elettriche' | 'epoca' | 'prototipi' | 'esperimenti';
export type ShiftMode = 'eco' | 'standard' | 'sport' | 'manual';

export interface ShiftModeSpec {
  id: ShiftMode;
  label: string;
  shortLabel: string;
  hudBadge: string;
  description: string;
}

export const SHIFT_MODE_ORDER: ShiftMode[] = ['eco', 'standard', 'sport', 'manual'];

export const SHIFT_MODE_SPECS: Record<ShiftMode, ShiftModeSpec> = {
  eco: {
    id: 'eco',
    label: 'Eco (Consumi Ridotti)',
    shortLabel: 'Eco',
    hudBadge: 'ECO',
    description:
      'Passa al rapporto superiore molto presto (~2.250–2.700 rpm benzina, ~1.750–2.100 diesel) per consumi ridotti; scala solo sotto ~1.250 rpm.',
  },
  standard: {
    id: 'standard',
    label: 'Standard (Stradale)',
    shortLabel: 'Standard',
    hudBadge: 'STD',
    description:
      'Cambi marcia progressivi proporzionati al gas (tranquilli a filo gas, decisi a pieno carico) e tenuta marcia in rilascio per un vero freno motore.',
  },
  sport: {
    id: 'sport',
    label: 'Sport (Pista)',
    shortLabel: 'Sport',
    hudBadge: 'SPT',
    description:
      'Tira ogni marcia fino a ~93% del limitatore a pieno gas, tiene il rapporto in rilascio e scala prontamente in frenata (~48% del limitatore).',
  },
  manual: {
    id: 'manual',
    label: 'Manuale (M)',
    shortLabel: 'Man',
    hudBadge: 'MAN',
    description:
      'Nessun cambio automatico: le marce rispondono solo alle palette/leva del volante o ai tasti E (su) / Q (giù), con limitatore di giri reale.',
  },
};

export type VehicleBodyType =
  | 'sportiva'
  | 'utilitaria'
  | 'suv'
  | 'furgone'
  | 'camion';

export type PresetId =
  | 'utilitaria_fwd'
  | 'sportiva_rwd'
  | 'fuoristrada_4x4'
  | 'elettrica_std'
  | 'furgone_camper'
  | 'camion_autocarro';

export interface VehicleDimensions {
  trackWidthM: number; // 1.12 .. 2.25 m (lateral wheel center spacing)
  bodyHeightScale: number; // 0.65 .. 1.95 overall vertical multiplier
  wheelbaseM: number; // 1.65 .. 5.20 m
  groundClearanceM: number; // 0.015 .. 0.50 m
  wheelDiameterM: number; // 0.38 .. 1.15 m (radius = diameter / 2)
  tireProfilePct: number; // 22 .. 75 % sidewall height fraction
  tireSectionWidthMm: number; // 125 .. 425 mm physical tread width
}

export interface VehicleBodyShape {
  bodyVariant?: BodyVariant;
  /** Optional explicit 3D sculpted body archetype (Plastica Opaca & Hot Wheels). Undefined = auto-detect. */
  bodyArchetype?: BodyArchetypeId;
  hoodWidthRatio: number; // 0.35 .. 1.08 relative to trackWidth
  hoodHeightM: number; // 0.00 .. 0.95 m (0 = flat nose van/truck/bus)
  hoodLengthM: number; // 0.00 .. 1.85 m (0 = flat nose van/truck/bus)
  cabinWidthRatio: number; // 0.38 .. 1.08 relative to trackWidth
  cabinHeightM: number; // 0.32 .. 1.45 m (above beltline)
  cabinLengthM: number; // 1.00 .. 3.60 m
  rearWidthRatio: number; // 0.38 .. 1.08 relative to trackWidth
  rearHeightM: number; // 0.14 .. 1.45 m (trunk vs high cargo box)
  rearLengthM: number; // 0.15 .. 3.60 m
  windshieldRake: number; // 0.05 (upright flat bus/truck) .. 1.0 (sleek sports rake)
  paintColor: string;
}

export interface SuspensionTuning {
  rideHeightM: number; // 0.22 .. 0.78 m suspension travel / rest length
  springStiffnessMult: number; // 0.55 .. 2.60
  damperMult: number; // 0.55 .. 2.40
  antiRollBarMult: number; // 0.30 .. 2.60 (master fallback when front/rear not split)
  antiRollBarFrontMult?: number; // 0.30 .. 2.60 (stiffer front = more understeer / higher front TLLTD)
  antiRollBarRearMult?: number; // 0.30 .. 2.60 (stiffer rear = sharper turn-in / oversteer)
}

export function resolveFrontRearArbMult(susp: SuspensionTuning): {
  front: number;
  rear: number;
} {
  const base = Math.max(0.3, Math.min(2.6, susp.antiRollBarMult));
  const front =
    typeof susp.antiRollBarFrontMult === 'number' && Number.isFinite(susp.antiRollBarFrontMult)
      ? Math.max(0.3, Math.min(2.6, susp.antiRollBarFrontMult))
      : base;
  const rear =
    typeof susp.antiRollBarRearMult === 'number' && Number.isFinite(susp.antiRollBarRearMult)
      ? Math.max(0.3, Math.min(2.6, susp.antiRollBarRearMult))
      : base;
  return { front, rear };
}

export interface BrakeConfig {
  brakeType: BrakeType;
  discDiameterMm: number; // 220 .. 440 mm
  brakeBiasFront: number; // 0.46 .. 0.78 fraction of braking torque on front axle(s)
  autoBias: boolean; // keep bias coherent with weight distribution
  engineBrakingMult: number; // 0.5 .. 1.6
}

export type AidLevel = 'off' | 'sport' | 'full';
export type AidSetting = AidLevel | boolean;

export interface ElectronicAids {
  abs: AidSetting;
  tcs: AidSetting;
  esp: AidSetting;
}

export function normalizeAidLevel(
  value: AidSetting | string | undefined | null,
  fallback: AidLevel = 'full'
): AidLevel {
  if (value === true) return 'full';
  if (value === false) return 'off';
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (v === 'off' || v === 'spento' || v === '0' || v === 'false') return 'off';
    if (v === 'sport' || v === 'medio' || v === 'medium' || v === '1') return 'sport';
    if (v === 'full' || v === 'totale' || v === 'on' || v === '2' || v === 'true') return 'full';
  }
  return fallback;
}

export function cycleAidLevel(value: AidSetting): AidLevel {
  const cur = normalizeAidLevel(value);
  if (cur === 'off') return 'sport';
  if (cur === 'sport') return 'full';
  return 'off';
}

export function formatAidLevelLabel(level: AidSetting): string {
  const norm = normalizeAidLevel(level);
  if (norm === 'off') return 'OFF';
  if (norm === 'sport') return 'MEDIO';
  return 'TOTALE';
}

export function formatAidLevelShort(level: AidSetting): string {
  const norm = normalizeAidLevel(level);
  if (norm === 'off') return 'OFF';
  if (norm === 'sport') return 'MED';
  return 'TOT';
}

export interface VehicleSetup {
  presetId: PresetId | 'custom';
  garagePresetId?: string;
  bodyType: VehicleBodyType;
  customName?: string;
  axleCount: AxleCount; // 2, 3, or 4 axles (4, 6, or 8 wheels)
  engineType: EngineType;
  cylinders: CylinderCount; // 2, 3, 4, 6, 8, or 12 cylinders (ICE)
  gearCount?: GearCount; // 4, 5, 6, 7, or 8 forward gears (ICE), 1 single-speed (Electric)
  powerHp: number; // 6 .. 1150
  enginePosition: EnginePosition;
  drivetrain: DrivetrainType;
  differentialType: DifferentialType;
  tankCapacityL: number; // 12 .. 250 L (ICE)
  batteryCapacityKwh: number; // 4 .. 130 kWh (Electric)
  infiniteFuel: boolean; // Infinite fuel/battery test mode
  tireCompound: TireCompound;
  tireWidth: TireWidth;
  suspensionSetup?: SuspensionSetup;
  massKg: number; // Calculated or test-overridden total vehicle mass (kg, 420 .. 8500)
  payloadKg: number; // Additional cargo / ballast mass (0 .. 3500 kg)
  chassisMassOffsetKg?: number; // Exact curb mass calibration offset for catalog vehicles
  finalDriveMult?: number; // Optional final-drive multiplier (<1 longer top speed, >1 shorter)
  redlineRpmOverride?: number; // Optional engine redline override (e.g. 20000 RPM for F1 V10)
  topSpeedCapKmh?: number; // Optional electronic top-speed limiter (e.g. 50 km/h quadricycle)
  turboLagMult?: number; // Optional spool lag multiplier (>1 vintage 80s F1 turbo lag)
  shiftMode?: ShiftMode; // Automatic transmission shift logic ('eco' | 'standard' | 'sport')
  aeroLevel: AeroLevel;
  dimensions: VehicleDimensions;
  bodyShape: VehicleBodyShape;
  suspension: SuspensionTuning;
  brakes: BrakeConfig;
  aids: ElectronicAids;
}

export interface BrakeTypeSpec {
  id: BrakeType;
  label: string;
  shortLabel: string;
  torqueMult: number;
  biteMult: number;
  massPerAxleKg: number;
  caliperColorHex: number;
}

export const BRAKE_TYPE_SPECS: Record<BrakeType, BrakeTypeSpec> = {
  steel: {
    id: 'steel',
    label: 'Dischi Acciaio Standard',
    shortLabel: 'Acciaio',
    torqueMult: 1.0,
    biteMult: 1.0,
    massPerAxleKg: 26,
    caliperColorHex: 0x64748b,
  },
  vented_sport: {
    id: 'vented_sport',
    label: 'Autoventilati Sportivi',
    shortLabel: 'Sport Vent.',
    torqueMult: 1.18,
    biteMult: 1.14,
    massPerAxleKg: 28,
    caliperColorHex: 0xdc2626,
  },
  carbon_ceramic: {
    id: 'carbon_ceramic',
    label: 'Carboceramici Corsa',
    shortLabel: 'Carboceramici',
    torqueMult: 1.34,
    biteMult: 1.24,
    massPerAxleKg: 17,
    caliperColorHex: 0xf59e0b,
  },
  air_heavy: {
    id: 'air_heavy',
    label: 'Pneumatici Heavy-Duty',
    shortLabel: 'Heavy-Duty',
    torqueMult: 1.38,
    biteMult: 1.10,
    massPerAxleKg: 42,
    caliperColorHex: 0x0284c7,
  },
};

export interface DifferentialSpec {
  id: DifferentialType;
  label: string;
  shortLabel: string;
  description: string;
  lockFactor: number; // 0 = open, ~0.42 = LSD, 1.0 = locked
}

export const DIFFERENTIAL_SPECS: Record<DifferentialType, DifferentialSpec> = {
  open: {
    id: 'open',
    label: 'Differenziale Aperto',
    shortLabel: 'Aperto',
    description: 'Libero in curva, scarica coppia se una ruota perde aderenza',
    lockFactor: 0,
  },
  lsd: {
    id: 'lsd',
    label: 'Autobloccante (LSD)',
    shortLabel: 'LSD',
    description: 'Trasferisce coppia alla ruota esterna carica in uscita curva',
    lockFactor: 0.45,
  },
  locked: {
    id: 'locked',
    label: 'Bloccato 100%',
    shortLabel: 'Bloccato',
    description: 'Accoppia rigidamente destra e sinistra per fango, neve e off-road',
    lockFactor: 1.0,
  },
};

export interface CylinderSpec {
  count: CylinderCount;
  shortLabel: string;
  label: string;
  extraMassKg: number;
  revResponseMult: number; // >1 lighter rotating assembly revs faster
  consumptionMult: number; // pumping & friction scaling
  biasShift: number; // subtle extra axle weight shift
}

export const CYLINDER_OPTIONS: CylinderCount[] = [2, 3, 4, 6, 8, 12];

export const CYLINDER_SPECS: Record<CylinderCount, CylinderSpec> = {
  2: {
    count: 2,
    shortLabel: '2 Cil.',
    label: '2 Cilindri (Bicilindrico)',
    extraMassKg: -18,
    revResponseMult: 1.20,
    consumptionMult: 0.72,
    biasShift: -0.015,
  },
  3: {
    count: 3,
    shortLabel: '3 Cil.',
    label: '3 Cilindri in Linea',
    extraMassKg: 0,
    revResponseMult: 1.14,
    consumptionMult: 0.88,
    biasShift: -0.008,
  },
  4: {
    count: 4,
    shortLabel: '4 Cil.',
    label: '4 Cilindri in Linea',
    extraMassKg: 22,
    revResponseMult: 1.0,
    consumptionMult: 1.0,
    biasShift: 0,
  },
  6: {
    count: 6,
    shortLabel: '6 Cil.',
    label: '6 Cilindri (V6 / L6)',
    extraMassKg: 58,
    revResponseMult: 0.94,
    consumptionMult: 1.18,
    biasShift: 0.01,
  },
  8: {
    count: 8,
    shortLabel: '8 Cil. (V8)',
    label: '8 Cilindri a V (V8)',
    extraMassKg: 98,
    revResponseMult: 0.88,
    consumptionMult: 1.36,
    biasShift: 0.02,
  },
  12: {
    count: 12,
    shortLabel: '12 Cil. (V12)',
    label: '12 Cilindri a V (V12)',
    extraMassKg: 155,
    revResponseMult: 0.96,
    consumptionMult: 1.62,
    biasShift: 0.03,
  },
};

export interface EngineCharacteristics {
  label: string;
  shortLabel: string;
  idleRpm: number;
  redlineRpm: number;
  tachMaxRpm: number;
  shiftUpRpm: number;
  shiftDownRpm: number;
  singleSpeed: boolean;
  hasTurbo: boolean;
  maxBoostBar: number;
  turboThresholdRpm: number;
  turboSpoolSec: number;
  fuelDensityKgPerL: number;
  gearRatios: Record<number, number>;
  finalDrive: number;
  regenBrakingTorqueNm: number;
  cgHeightOffsetM: number; // negative = lower CoG (EV floor battery)
  engineMassBiasShift: number; // extra weight concentration at engine position
}

export const ENGINE_SPECS: Record<EngineType, EngineCharacteristics> = {
  petrol: {
    label: 'Benzina Aspirato',
    shortLabel: 'Benz. Aspirato',
    idleRpm: 850,
    redlineRpm: 8200,
    tachMaxRpm: 9000,
    shiftUpRpm: 7600,
    shiftDownRpm: 2600,
    singleSpeed: false,
    hasTurbo: false,
    maxBoostBar: 0,
    turboThresholdRpm: 0,
    turboSpoolSec: 0,
    fuelDensityKgPerL: 0.75,
    gearRatios: {
      [-1]: -3.35,
      1: 3.45,
      2: 2.12,
      3: 1.44,
      4: 1.08,
      5: 0.86,
      6: 0.72,
    },
    finalDrive: 3.78,
    regenBrakingTorqueNm: 0,
    cgHeightOffsetM: 0,
    engineMassBiasShift: 0.0,
  },
  petrol_turbo: {
    label: 'Benzina Turbo',
    shortLabel: 'Benz. Turbo',
    idleRpm: 850,
    redlineRpm: 7200,
    tachMaxRpm: 8000,
    shiftUpRpm: 6700,
    shiftDownRpm: 2200,
    singleSpeed: false,
    hasTurbo: true,
    maxBoostBar: 1.4,
    turboThresholdRpm: 2300,
    turboSpoolSec: 0.5,
    fuelDensityKgPerL: 0.75,
    gearRatios: {
      [-1]: -3.30,
      1: 3.38,
      2: 2.08,
      3: 1.42,
      4: 1.06,
      5: 0.84,
      6: 0.70,
    },
    finalDrive: 3.65,
    regenBrakingTorqueNm: 0,
    cgHeightOffsetM: 0.004,
    engineMassBiasShift: 0.008,
  },
  diesel: {
    label: 'Diesel Turbo',
    shortLabel: 'Diesel Turbo',
    idleRpm: 720,
    redlineRpm: 4500,
    tachMaxRpm: 5000,
    shiftUpRpm: 4100,
    shiftDownRpm: 1450,
    singleSpeed: false,
    hasTurbo: true,
    maxBoostBar: 1.65,
    turboThresholdRpm: 1400,
    turboSpoolSec: 0.30,
    fuelDensityKgPerL: 0.83,
    gearRatios: {
      [-1]: -3.20,
      1: 3.60,
      2: 2.08,
      3: 1.32,
      4: 0.94,
      5: 0.74,
      6: 0.60,
    },
    finalDrive: 3.15,
    regenBrakingTorqueNm: 0,
    cgHeightOffsetM: 0.015,
    engineMassBiasShift: 0.035,
  },
  diesel_na: {
    label: 'Diesel Aspirato',
    shortLabel: 'Diesel Asp.',
    idleRpm: 720,
    redlineRpm: 4400,
    tachMaxRpm: 5000,
    shiftUpRpm: 3950,
    shiftDownRpm: 1400,
    singleSpeed: false,
    hasTurbo: false,
    maxBoostBar: 0,
    turboThresholdRpm: 0,
    turboSpoolSec: 0,
    fuelDensityKgPerL: 0.83,
    gearRatios: {
      [-1]: -3.20,
      1: 3.65,
      2: 2.12,
      3: 1.36,
      4: 0.98,
      5: 0.78,
      6: 0.64,
    },
    finalDrive: 3.25,
    regenBrakingTorqueNm: 0,
    cgHeightOffsetM: 0.015,
    engineMassBiasShift: 0.032,
  },
  electric: {
    label: 'Elettrico',
    shortLabel: 'Elettrico',
    idleRpm: 0,
    redlineRpm: 18500,
    tachMaxRpm: 19000,
    shiftUpRpm: 99999,
    shiftDownRpm: 0,
    singleSpeed: true,
    hasTurbo: false,
    maxBoostBar: 0,
    turboThresholdRpm: 0,
    turboSpoolSec: 0,
    fuelDensityKgPerL: 0,
    gearRatios: {
      [-1]: -2.15,
      1: 2.15,
    },
    finalDrive: 3.45,
    regenBrakingTorqueNm: 82,
    cgHeightOffsetM: -0.09,
    engineMassBiasShift: 0.0,
  },
};

/**
 * Realistic forward gear ratio progressions for 4, 5, 6, 7, and 8-speed thermal gearboxes.
 * 6-speed tables stay identical to ENGINE_SPECS[*].gearRatios to preserve baseline calibrations.
 */
export const GEAR_RATIO_TABLES: Record<
  Exclude<EngineType, 'electric'>,
  Record<ThermalGearCount, Record<number, number>>
> = {
  petrol: {
    4: { [-1]: -3.35, 1: 3.45, 2: 2.06, 3: 1.36, 4: 0.94 },
    5: { [-1]: -3.35, 1: 3.45, 2: 2.08, 3: 1.39, 4: 1.03, 5: 0.81 },
    6: { [-1]: -3.35, 1: 3.45, 2: 2.12, 3: 1.44, 4: 1.08, 5: 0.86, 6: 0.72 },
    7: { [-1]: -3.35, 1: 3.50, 2: 2.38, 3: 1.72, 4: 1.32, 5: 1.05, 6: 0.85, 7: 0.70 },
    8: { [-1]: -3.35, 1: 3.62, 2: 2.52, 3: 1.86, 4: 1.44, 5: 1.15, 6: 0.94, 7: 0.78, 8: 0.66 },
  },
  petrol_turbo: {
    4: { [-1]: -3.30, 1: 3.38, 2: 2.02, 3: 1.34, 4: 0.92 },
    5: { [-1]: -3.30, 1: 3.38, 2: 2.04, 3: 1.37, 4: 1.01, 5: 0.79 },
    6: { [-1]: -3.30, 1: 3.38, 2: 2.08, 3: 1.42, 4: 1.06, 5: 0.84, 6: 0.70 },
    7: { [-1]: -3.30, 1: 3.44, 2: 2.34, 3: 1.69, 4: 1.29, 5: 1.02, 6: 0.82, 7: 0.68 },
    8: { [-1]: -3.30, 1: 3.58, 2: 2.48, 3: 1.82, 4: 1.41, 5: 1.12, 6: 0.92, 7: 0.76, 8: 0.64 },
  },
  diesel: {
    4: { [-1]: -3.20, 1: 3.55, 2: 2.04, 3: 1.26, 4: 0.84 },
    5: { [-1]: -3.20, 1: 3.58, 2: 2.06, 3: 1.29, 4: 0.91, 5: 0.69 },
    6: { [-1]: -3.20, 1: 3.60, 2: 2.08, 3: 1.32, 4: 0.94, 5: 0.74, 6: 0.60 },
    7: { [-1]: -3.20, 1: 3.68, 2: 2.32, 3: 1.58, 4: 1.16, 5: 0.89, 6: 0.71, 7: 0.58 },
    8: { [-1]: -3.20, 1: 3.82, 2: 2.48, 3: 1.72, 4: 1.28, 5: 0.99, 6: 0.80, 7: 0.66, 8: 0.55 },
  },
  diesel_na: {
    4: { [-1]: -3.20, 1: 3.60, 2: 2.08, 3: 1.32, 4: 0.88 },
    5: { [-1]: -3.20, 1: 3.62, 2: 2.10, 3: 1.34, 4: 0.95, 5: 0.73 },
    6: { [-1]: -3.20, 1: 3.65, 2: 2.12, 3: 1.36, 4: 0.98, 5: 0.78, 6: 0.64 },
    7: { [-1]: -3.20, 1: 3.72, 2: 2.36, 3: 1.62, 4: 1.20, 5: 0.93, 6: 0.75, 7: 0.62 },
    8: { [-1]: -3.20, 1: 3.86, 2: 2.52, 3: 1.76, 4: 1.32, 5: 1.03, 6: 0.84, 7: 0.70, 8: 0.59 },
  },
};

export function resolveGearCount(setup: Pick<VehicleSetup, 'engineType' | 'gearCount'>): GearCount {
  if (setup.engineType === 'electric') return 1;
  const g = setup.gearCount;
  if (g === 4 || g === 5 || g === 6 || g === 7 || g === 8) return g;
  return 6;
}

export function getGearRatiosForSetup(
  setup: Pick<VehicleSetup, 'engineType' | 'gearCount'>
): Record<number, number> {
  if (setup.engineType === 'electric') {
    return ENGINE_SPECS.electric.gearRatios;
  }
  const gc = resolveGearCount(setup) as ThermalGearCount;
  return GEAR_RATIO_TABLES[setup.engineType][gc];
}

export function computeEngineTorqueNm(
  engineType: EngineType,
  powerHp: number,
  rpm: number,
  boostBar?: number
): number {
  const powerWatts = Math.max(6, Math.min(1150, powerHp)) * 735.5;

  if (engineType === 'petrol') {
    const r = Math.max(850, Math.min(8200, rpm));
    const peakPowerOmega = (7200 * 2 * Math.PI) / 60;
    const baseRefTorque = (powerWatts / peakPowerOmega) * 1.10;

    let shape = 0.78;
    if (r < 2600) {
      shape = 0.72 + ((r - 850) / (2600 - 850)) * 0.18;
    } else if (r < 5800) {
      shape = 0.90 + Math.sin(((r - 2600) / (5800 - 2600)) * Math.PI * 0.65) * 0.10;
    } else if (r < 7600) {
      shape = 1.00 - ((r - 5800) / (7600 - 5800)) * 0.14;
    } else {
      shape = 0.86 * Math.max(0, 1 - (r - 7600) / (8200 - 7600));
    }
    return baseRefTorque * shape;
  }

  if (engineType === 'petrol_turbo') {
    const r = Math.max(850, Math.min(7200, rpm));
    const peakPowerOmega = (6000 * 2 * Math.PI) / 60;
    const baseRefTorque = (powerWatts / peakPowerOmega) * 0.92;

    // Naturally aspirated breathing base curve before boost
    let baseShape = 0.68;
    if (r < 2300) {
      baseShape = 0.56 + ((r - 850) / (2300 - 850)) * 0.20;
    } else if (r < 5400) {
      baseShape = 0.76 + Math.sin(((r - 2300) / (5400 - 2300)) * Math.PI) * 0.24;
    } else if (r < 6850) {
      baseShape = 0.94 - ((r - 5400) / (6850 - 5400)) * 0.16;
    } else {
      baseShape = 0.78 * Math.max(0, 1 - (r - 6850) / (7200 - 6850));
    }

    const effBoost = boostBar === undefined ? ENGINE_SPECS.petrol_turbo.maxBoostBar : Math.max(0, boostBar);
    const boostFrac = Math.min(1, effBoost / ENGINE_SPECS.petrol_turbo.maxBoostBar);
    // Off-boost ~0.58x (clear lag), full 1.4 Bar boost surges to 1.22x (2.10x surge ratio)
    const boostMult = 0.58 + 0.64 * boostFrac;
    return baseRefTorque * baseShape * boostMult;
  }

  if (engineType === 'diesel') {
    const r = Math.max(720, Math.min(4500, rpm));
    const peakPowerOmega = (3750 * 2 * Math.PI) / 60;
    const baseRefTorque = (powerWatts / peakPowerOmega) * 1.12;

    let shape = 0.70;
    if (r < 1450) {
      shape = 0.58 + ((r - 720) / (1450 - 720)) * 0.42;
    } else if (r <= 2750) {
      shape = 1.00 + Math.sin(((r - 1450) / (2750 - 1450)) * Math.PI) * 0.10;
    } else if (r < 3850) {
      // Smooth turbo-diesel plateau holding power cleanly up to ~3750 rpm
      shape = 1.00 - ((r - 2750) / (3850 - 2750)) * 0.18;
    } else if (r < 4250) {
      shape = 0.82 - ((r - 3850) / (4250 - 3850)) * 0.22;
    } else {
      shape = 0.60 * Math.max(0, 1 - (r - 4250) / (4500 - 4250));
    }

    const effBoost = boostBar === undefined ? ENGINE_SPECS.diesel.maxBoostBar : Math.max(0, boostBar);
    const boostFrac = Math.min(1, effBoost / ENGINE_SPECS.diesel.maxBoostBar);
    // Strong early torque surge when Diesel VGT turbo spools at 1,400-1,700 RPM
    const boostMult = 0.66 + 0.44 * boostFrac;
    return baseRefTorque * shape * boostMult;
  }

  if (engineType === 'diesel_na') {
    const r = Math.max(720, Math.min(4400, rpm));
    const peakPowerOmega = (4000 * 2 * Math.PI) / 60;
    // Naturally aspirated diesel reaches rated peak power near 4000 rpm with gentler low-end torque than turbo
    const baseRefTorque = (powerWatts / peakPowerOmega) * 1.08;

    let shape = 0.72;
    if (r < 1500) {
      shape = 0.60 + ((r - 720) / (1500 - 720)) * 0.20;
    } else if (r <= 3100) {
      shape = 0.80 + Math.sin(((r - 1500) / (3100 - 1500)) * Math.PI * 0.55) * 0.20;
    } else if (r < 4050) {
      shape = 0.98 - ((r - 3100) / (4050 - 3100)) * 0.06;
    } else {
      shape = 0.92 * Math.max(0, 1 - (r - 4050) / (4400 - 4050));
    }
    return baseRefTorque * shape;
  }

  const r = Math.max(0, Math.min(18500, rpm));
  const kneeRpm = 4600;
  const kneeOmega = (kneeRpm * 2 * Math.PI) / 60;
  const maxTorque = powerWatts / kneeOmega;

  if (r <= kneeRpm) {
    return maxTorque;
  }
  const omega = Math.max(kneeOmega, (r * 2 * Math.PI) / 60);
  const constantPowerTorque = powerWatts / omega;
  if (r > 17400) {
    return constantPowerTorque * Math.max(0, 1 - (r - 17400) / 1100);
  }
  return constantPowerTorque;
}

export interface VehicleBodyTemplate {
  id: VehicleBodyType;
  label: string;
  shortLabel: string;
  description: string;
  defaultAxleCount: AxleCount;
  defaultPowerHp: number;
  defaultEngineType: EngineType;
  defaultCylinders: CylinderCount;
  defaultTankCapacityL: number;
  defaultBatteryCapacityKwh: number;
  defaultEnginePosition: EnginePosition;
  defaultDrivetrain: DrivetrainType;
  defaultDifferential: DifferentialType;
  defaultTireCompound: TireCompound;
  defaultAeroLevel: AeroLevel;
  defaultBrakeType: BrakeType;
  defaultDiscMm: number;
  baseDragCd: number; // Exact target aerodynamic drag coefficient
  frontalShapeFactor: number;
  finalDriveScale: number; // Class-specific axle gearing multiplier
  chassisBaseMassKg: number;
  rollCenterBaseM: number;
  dimensions: VehicleDimensions;
  bodyShape: VehicleBodyShape;
  suspension: SuspensionTuning;
}

export const VEHICLE_BODY_ORDER: VehicleBodyType[] = [
  'sportiva',
  'utilitaria',
  'suv',
  'furgone',
  'camion',
];

export const VEHICLE_BODY_TEMPLATES: Record<VehicleBodyType, VehicleBodyTemplate> = {
  sportiva: {
    id: 'sportiva',
    label: 'Sportiva Bassa',
    shortLabel: 'Sportiva',
    description: 'Bassa, larga, baricentro rasoterra, elevato carico aerodinamico',
    defaultAxleCount: 2,
    defaultPowerHp: 340,
    defaultEngineType: 'petrol',
    defaultCylinders: 8,
    defaultTankCapacityL: 65,
    defaultBatteryCapacityKwh: 80,
    defaultEnginePosition: 'mid',
    defaultDrivetrain: 'RWD',
    defaultDifferential: 'lsd',
    defaultTireCompound: 'slick',
    defaultAeroLevel: 'medium',
    defaultBrakeType: 'vented_sport',
    defaultDiscMm: 370,
    baseDragCd: 0.29,
    frontalShapeFactor: 0.80,
    finalDriveScale: 1.10,
    chassisBaseMassKg: 760,
    rollCenterBaseM: 0.14,
    dimensions: {
      trackWidthM: 1.72,
      bodyHeightScale: 0.90,
      wheelbaseM: 2.70,
      groundClearanceM: 0.12,
      wheelDiameterM: 0.68,
      tireProfilePct: 34,
      tireSectionWidthMm: 275,
    },
    bodyShape: {
      hoodWidthRatio: 0.92,
      hoodHeightM: 0.24,
      hoodLengthM: 1.32,
      cabinWidthRatio: 0.86,
      cabinHeightM: 0.54,
      cabinLengthM: 1.48,
      rearWidthRatio: 0.94,
      rearHeightM: 0.28,
      rearLengthM: 0.95,
      windshieldRake: 0.86,
      paintColor: '#b91c1c',
    },
    suspension: {
      rideHeightM: 0.37,
      springStiffnessMult: 1.48,
      damperMult: 1.32,
      antiRollBarMult: 1.72,
    },
  },
  utilitaria: {
    id: 'utilitaria',
    label: 'Utilitaria / Berlina',
    shortLabel: 'Utilitaria',
    description: 'Equilibrata, agile nello stretto, rollio moderato e visibilità ampia',
    defaultAxleCount: 2,
    defaultPowerHp: 115,
    defaultEngineType: 'petrol',
    defaultCylinders: 3,
    defaultTankCapacityL: 45,
    defaultBatteryCapacityKwh: 50,
    defaultEnginePosition: 'front',
    defaultDrivetrain: 'FWD',
    defaultDifferential: 'open',
    defaultTireCompound: 'street',
    defaultAeroLevel: 'none',
    defaultBrakeType: 'steel',
    defaultDiscMm: 295,
    baseDragCd: 0.32,
    frontalShapeFactor: 0.84,
    finalDriveScale: 1.38,
    chassisBaseMassKg: 660,
    rollCenterBaseM: 0.18,
    dimensions: {
      trackWidthM: 1.56,
      bodyHeightScale: 1.0,
      wheelbaseM: 2.56,
      groundClearanceM: 0.16,
      wheelDiameterM: 0.64,
      tireProfilePct: 50,
      tireSectionWidthMm: 205,
    },
    bodyShape: {
      hoodWidthRatio: 0.92,
      hoodHeightM: 0.28,
      hoodLengthM: 0.98,
      cabinWidthRatio: 0.90,
      cabinHeightM: 0.68,
      cabinLengthM: 1.82,
      rearWidthRatio: 0.92,
      rearHeightM: 0.42,
      rearLengthM: 0.68,
      windshieldRake: 0.62,
      paintColor: '#2563eb',
    },
    suspension: {
      rideHeightM: 0.45,
      springStiffnessMult: 0.98,
      damperMult: 1.0,
      antiRollBarMult: 1.0,
    },
  },
  suv: {
    id: 'suv',
    label: 'SUV / Fuoristrada',
    shortLabel: 'SUV 4x4',
    description: 'Alta da terra, escursione ampia, ruote grandi e massa importante',
    defaultAxleCount: 2,
    defaultPowerHp: 220,
    defaultEngineType: 'diesel',
    defaultCylinders: 4,
    defaultTankCapacityL: 75,
    defaultBatteryCapacityKwh: 85,
    defaultEnginePosition: 'front',
    defaultDrivetrain: 'AWD',
    defaultDifferential: 'lsd',
    defaultTireCompound: 'offroad',
    defaultAeroLevel: 'none',
    defaultBrakeType: 'vented_sport',
    defaultDiscMm: 345,
    baseDragCd: 0.39,
    frontalShapeFactor: 0.87,
    finalDriveScale: 1.28,
    chassisBaseMassKg: 1020,
    rollCenterBaseM: 0.32,
    dimensions: {
      trackWidthM: 1.68,
      bodyHeightScale: 1.24,
      wheelbaseM: 2.86,
      groundClearanceM: 0.28,
      wheelDiameterM: 0.80,
      tireProfilePct: 60,
      tireSectionWidthMm: 255,
    },
    bodyShape: {
      hoodWidthRatio: 0.95,
      hoodHeightM: 0.38,
      hoodLengthM: 1.15,
      cabinWidthRatio: 0.94,
      cabinHeightM: 0.78,
      cabinLengthM: 2.15,
      rearWidthRatio: 0.94,
      rearHeightM: 0.74,
      rearLengthM: 0.86,
      windshieldRake: 0.44,
      paintColor: '#2f6b4f',
    },
    suspension: {
      rideHeightM: 0.56,
      springStiffnessMult: 0.94,
      damperMult: 0.96,
      antiRollBarMult: 0.92,
    },
  },
  furgone: {
    id: 'furgone',
    label: 'Furgone / Camper',
    shortLabel: 'Furgone',
    description: 'Molto alto, baricentro elevato, forte resistenza aria e effetto vela al vento',
    defaultAxleCount: 2,
    defaultPowerHp: 170,
    defaultEngineType: 'diesel',
    defaultCylinders: 4,
    defaultTankCapacityL: 95,
    defaultBatteryCapacityKwh: 90,
    defaultEnginePosition: 'front',
    defaultDrivetrain: 'RWD',
    defaultDifferential: 'open',
    defaultTireCompound: 'street',
    defaultAeroLevel: 'none',
    defaultBrakeType: 'air_heavy',
    defaultDiscMm: 335,
    baseDragCd: 0.50,
    frontalShapeFactor: 0.90,
    finalDriveScale: 1.45,
    chassisBaseMassKg: 1260,
    rollCenterBaseM: 0.22,
    dimensions: {
      trackWidthM: 1.78,
      bodyHeightScale: 1.56,
      wheelbaseM: 3.35,
      groundClearanceM: 0.22,
      wheelDiameterM: 0.76,
      tireProfilePct: 62,
      tireSectionWidthMm: 225,
    },
    bodyShape: {
      hoodWidthRatio: 0.94,
      hoodHeightM: 0.24,
      hoodLengthM: 0.42,
      cabinWidthRatio: 0.98,
      cabinHeightM: 1.16,
      cabinLengthM: 1.45,
      rearWidthRatio: 1.0,
      rearHeightM: 1.24,
      rearLengthM: 2.05,
      windshieldRake: 0.24,
      paintColor: '#e2e8f0',
    },
    suspension: {
      rideHeightM: 0.55,
      springStiffnessMult: 0.90,
      damperMult: 0.96,
      antiRollBarMult: 0.74,
    },
  },
  camion: {
    id: 'camion',
    label: 'Camion / Autocarro',
    shortLabel: 'Camion',
    description: 'Passo lungo, cabina alta e piatta, multiasse opzionale e massa pesante',
    defaultAxleCount: 3,
    defaultPowerHp: 320,
    defaultEngineType: 'diesel',
    defaultCylinders: 6,
    defaultTankCapacityL: 180,
    defaultBatteryCapacityKwh: 120,
    defaultEnginePosition: 'front',
    defaultDrivetrain: 'RWD',
    defaultDifferential: 'lsd',
    defaultTireCompound: 'street',
    defaultAeroLevel: 'none',
    defaultBrakeType: 'air_heavy',
    defaultDiscMm: 400,
    baseDragCd: 0.70,
    frontalShapeFactor: 0.94,
    finalDriveScale: 3.30,
    chassisBaseMassKg: 1920,
    rollCenterBaseM: 0.25,
    dimensions: {
      trackWidthM: 1.94,
      bodyHeightScale: 1.78,
      wheelbaseM: 3.95,
      groundClearanceM: 0.29,
      wheelDiameterM: 0.92,
      tireProfilePct: 64,
      tireSectionWidthMm: 295,
    },
    bodyShape: {
      hoodWidthRatio: 0.96,
      hoodHeightM: 0.0,
      hoodLengthM: 0.0,
      cabinWidthRatio: 0.98,
      cabinHeightM: 1.32,
      cabinLengthM: 1.65,
      rearWidthRatio: 1.02,
      rearHeightM: 1.30,
      rearLengthM: 2.30,
      windshieldRake: 0.10,
      paintColor: '#d97706',
    },
    suspension: {
      rideHeightM: 0.59,
      springStiffnessMult: 1.06,
      damperMult: 1.18,
      antiRollBarMult: 0.88,
    },
  },
};

export const DEFAULT_ELECTRONIC_AIDS: ElectronicAids = {
  abs: 'full',
  tcs: 'full',
  esp: 'full',
};

export function sectionWidthToTireWidthTier(mm: number): TireWidth {
  if (mm <= 200) return 'narrow';
  if (mm >= 255) return 'wide';
  return 'medium';
}

export interface MassBreakdown {
  chassisMassKg: number;
  bodyShellMassKg: number;
  powertrainMassKg: number;
  fuelMassKg: number;
  drivetrainMassKg: number;
  wheelsAndBrakesMassKg: number;
  aeroMassKg: number;
  payloadKg: number;
  totalMassKg: number;
}

export function computeVehicleMassBreakdown(
  setup: VehicleSetup,
  fuelFraction: number = 1
): MassBreakdown {
  const tpl = VEHICLE_BODY_TEMPLATES[setup.bodyType];
  const dim = setup.dimensions;
  const shape = setup.bodyShape;
  const engSpec = ENGINE_SPECS[setup.engineType];
  const cylSpec = CYLINDER_SPECS[setup.cylinders ?? 4] ?? CYLINDER_SPECS[4];

  const variant = shape.bodyVariant ?? 'standard';
  const footprintScale = Math.max(
    0.45,
    Math.min(1.6, (dim.wheelbaseM * dim.trackWidthM) / (tpl.dimensions.wheelbaseM * tpl.dimensions.trackWidthM))
  );
  const isMicroQuad = setup.powerHp <= 25 && dim.wheelbaseM < 2.0;
  const monocoqueScale =
    variant === 'formula'
      ? 0.44
      : variant === 'prototype'
        ? 0.66
        : isMicroQuad
          ? 0.34
          : 1.0;

  // 1. Structural frame/chassis scales with wheelbase, track, compact footprint, and monocoque weight savings
  const baseFrameScale =
    (0.72 +
      0.18 * (dim.wheelbaseM / tpl.dimensions.wheelbaseM) +
      0.10 * (dim.trackWidthM / tpl.dimensions.trackWidthM)) *
    (footprintScale < 0.78 ? 0.55 + 0.45 * (footprintScale / 0.78) : 1.0) *
    monocoqueScale;
  const rawChassisMassKg = Math.round(tpl.chassisBaseMassKg * baseFrameScale);
  const chassisMassKg = Math.max(120, rawChassisMassKg + Math.round(setup.chassisMassOffsetKg ?? 0));

  // 2. Upper body shell (lighter than lower frame, scales with cabin/hood/rear volumes)
  const hoodVol =
    Math.max(0, shape.hoodLengthM) *
    Math.max(0.08, shape.hoodHeightM) *
    shape.hoodWidthRatio *
    dim.trackWidthM;
  const cabinVol =
    shape.cabinLengthM *
    Math.max(0.32, shape.cabinHeightM) *
    shape.cabinWidthRatio *
    dim.trackWidthM;
  const rearVol =
    Math.max(0, shape.rearLengthM) *
    Math.max(0.12, shape.rearHeightM) *
    shape.rearWidthRatio *
    dim.trackWidthM;
  const bodyShellMassKg = Math.round(
    (hoodVol * 58 + cabinVol * 62 + rearVol * 64) *
      (0.88 + 0.12 * dim.bodyHeightScale) *
      (variant === 'formula' ? 0.48 : variant === 'prototype' ? 0.72 : isMicroQuad ? 0.72 : 1.0)
  );

  // 3. Engine / Battery Pack mass (Cylinders add ICE mass; EV scales linearly with battery kWh 4..130!)
  const batteryKwh = Math.max(4, Math.min(130, setup.batteryCapacityKwh ?? 80));
  const turboExtraKg = setup.engineType === 'petrol_turbo' ? 18 : 0;
  const evMotorBaseKg = setup.powerHp < 40 ? 45 : setup.powerHp < 140 ? 115 : 210;
  const iceBasePetrolKg = setup.powerHp < 60 ? 78 : variant === 'formula' ? 118 : 140;
  const powertrainMassKg = Math.round(
    setup.engineType === 'electric'
      ? evMotorBaseKg + batteryKwh * 6.5 + setup.powerHp * 0.22
      : setup.engineType === 'diesel'
        ? 195 + cylSpec.extraMassKg + setup.powerHp * 0.30
        : setup.engineType === 'diesel_na'
          ? 182 + cylSpec.extraMassKg + setup.powerHp * 0.27
          : iceBasePetrolKg + turboExtraKg + cylSpec.extraMassKg + setup.powerHp * (variant === 'formula' ? 0.08 : 0.22)
  );

  // 4. Live Fuel mass (liters * density) for thermal engines; 0 for EV
  const clampedFuelFrac = Math.max(0, Math.min(1, fuelFraction));
  const tankL = Math.max(12, Math.min(250, setup.tankCapacityL ?? tpl.defaultTankCapacityL));
  const fuelMassKg =
    setup.engineType === 'electric'
      ? 0
      : Math.round(tankL * clampedFuelFrac * engSpec.fuelDensityKgPerL);

  // 5. Drivetrain + extra axles/differential hardware
  const baseDrivetrain =
    setup.powerHp < 40
      ? 14
      : setup.drivetrain === 'AWD'
        ? 95
        : setup.drivetrain === 'RWD'
          ? variant === 'formula'
            ? 34
            : 48
          : 24;
  const diffExtra =
    setup.differentialType === 'locked' ? 16 : setup.differentialType === 'lsd' ? 8 : 0;
  const extraAxleHardware = (setup.axleCount - 2) * 145;
  const drivetrainMassKg = baseDrivetrain + diffExtra + extraAxleHardware;

  // 6. Wheels + Brakes across all axles (2 wheels per axle)
  const wheelCount = setup.axleCount * 2;
  const wheelR = Math.max(0.18, Math.min(0.60, dim.wheelDiameterM * 0.5));
  const tireW = Math.max(0.115, Math.min(0.44, dim.tireSectionWidthMm / 1000));
  const perWheelMass =
    (variant === 'formula' ? 9 : 13) + wheelR * 26 + tireW * (variant === 'formula' ? 18 : 30);
  const brakeSpec = BRAKE_TYPE_SPECS[setup.brakes.brakeType];
  const discScale = setup.brakes.discDiameterMm / 330;
  const brakesTotal = setup.axleCount * brakeSpec.massPerAxleKg * discScale;
  const wheelsAndBrakesMassKg = Math.round(wheelCount * perWheelMass + brakesTotal);

  // 7. Aerodynamics hardware
  const aeroMassKg =
    setup.aeroLevel === 'formula'
      ? 36
      : setup.aeroLevel === 'extreme'
        ? 34
        : setup.aeroLevel === 'high'
          ? 28
          : setup.aeroLevel === 'medium'
            ? 12
            : 0;

  // 8. Extra Cargo / Ballast
  const payloadKg = Math.max(0, Math.round(setup.payloadKg || 0));

  const totalMassKg = Math.max(
    420,
    Math.min(
      8500,
      chassisMassKg +
        bodyShellMassKg +
        powertrainMassKg +
        fuelMassKg +
        drivetrainMassKg +
        wheelsAndBrakesMassKg +
        aeroMassKg +
        payloadKg
    )
  );

  return {
    chassisMassKg,
    bodyShellMassKg,
    powertrainMassKg,
    fuelMassKg,
    drivetrainMassKg,
    wheelsAndBrakesMassKg,
    aeroMassKg,
    payloadKg,
    totalMassKg,
  };
}

export function recalculateVehicleSetupMass(setup: VehicleSetup): VehicleSetup {
  const breakdown = computeVehicleMassBreakdown(setup, 1);
  const nextSetup: VehicleSetup = {
    ...setup,
    massKg: breakdown.totalMassKg,
  };
  if (nextSetup.brakes.autoBias) {
    const est = computeVehicleEngineeringEstimate(nextSetup);
    nextSetup.brakes = {
      ...nextSetup.brakes,
      brakeBiasFront: Number(est.recommendedBrakeBiasFront.toFixed(2)),
    };
  }
  return nextSetup;
}

export function createSetupFromBodyType(
  bodyType: VehicleBodyType,
  overrides?: Partial<VehicleSetup>
): VehicleSetup {
  const tpl = VEHICLE_BODY_TEMPLATES[bodyType];
  const draft: VehicleSetup = {
    presetId: 'custom',
    bodyType,
    axleCount: tpl.defaultAxleCount,
    engineType: tpl.defaultEngineType,
    cylinders: tpl.defaultCylinders,
    gearCount: tpl.defaultEngineType === 'electric' ? 1 : 6,
    powerHp: tpl.defaultPowerHp,
    enginePosition: tpl.defaultEnginePosition,
    drivetrain: tpl.defaultDrivetrain,
    differentialType: tpl.defaultDifferential,
    tankCapacityL: tpl.defaultTankCapacityL,
    batteryCapacityKwh: tpl.defaultBatteryCapacityKwh,
    infiniteFuel: false,
    tireCompound: tpl.defaultTireCompound,
    tireWidth: sectionWidthToTireWidthTier(tpl.dimensions.tireSectionWidthMm),
    massKg: 1400,
    payloadKg: 0,
    shiftMode: 'standard',
    aeroLevel: tpl.defaultAeroLevel,
    dimensions: { ...tpl.dimensions },
    bodyShape: { ...tpl.bodyShape },
    suspension: { ...tpl.suspension },
    brakes: {
      brakeType: tpl.defaultBrakeType,
      discDiameterMm: tpl.defaultDiscMm,
      brakeBiasFront: 0.64,
      autoBias: true,
      engineBrakingMult: 1.0,
    },
    aids: { ...DEFAULT_ELECTRONIC_AIDS },
    ...overrides,
  };

  if (overrides?.dimensions) draft.dimensions = { ...tpl.dimensions, ...overrides.dimensions };
  if (overrides?.bodyShape) draft.bodyShape = { ...tpl.bodyShape, ...overrides.bodyShape };
  if (overrides?.suspension) draft.suspension = { ...tpl.suspension, ...overrides.suspension };
  if (overrides?.brakes) draft.brakes = { ...draft.brakes, ...overrides.brakes };
  if (overrides?.aids) draft.aids = { ...DEFAULT_ELECTRONIC_AIDS, ...overrides.aids };
  draft.gearCount = resolveGearCount(draft);

  const recalculated = recalculateVehicleSetupMass(draft);
  if (typeof overrides?.massKg === 'number') {
    recalculated.massKg = overrides.massKg;
  }
  return recalculated;
}

export function applyBodyTypeToSetup(
  current: VehicleSetup,
  bodyType: VehicleBodyType,
  keepPowerAndEngine = false
): VehicleSetup {
  const tpl = VEHICLE_BODY_TEMPLATES[bodyType];
  const draft: VehicleSetup = {
    ...current,
    presetId: 'custom',
    bodyType,
    axleCount: tpl.defaultAxleCount,
    powerHp: keepPowerAndEngine ? current.powerHp : tpl.defaultPowerHp,
    engineType: keepPowerAndEngine ? current.engineType : tpl.defaultEngineType,
    cylinders: keepPowerAndEngine ? current.cylinders : tpl.defaultCylinders,
    tankCapacityL: keepPowerAndEngine ? current.tankCapacityL : tpl.defaultTankCapacityL,
    batteryCapacityKwh: keepPowerAndEngine ? current.batteryCapacityKwh : tpl.defaultBatteryCapacityKwh,
    enginePosition: keepPowerAndEngine ? current.enginePosition : tpl.defaultEnginePosition,
    drivetrain: keepPowerAndEngine ? current.drivetrain : tpl.defaultDrivetrain,
    differentialType: keepPowerAndEngine ? current.differentialType : tpl.defaultDifferential,
    tireCompound: keepPowerAndEngine ? current.tireCompound : tpl.defaultTireCompound,
    tireWidth: sectionWidthToTireWidthTier(tpl.dimensions.tireSectionWidthMm),
    payloadKg: current.payloadKg ?? 0,
    aeroLevel: tpl.defaultAeroLevel,
    dimensions: { ...tpl.dimensions },
    bodyShape: { ...tpl.bodyShape },
    suspension: { ...tpl.suspension },
    brakes: {
      brakeType: tpl.defaultBrakeType,
      discDiameterMm: tpl.defaultDiscMm,
      brakeBiasFront: 0.64,
      autoBias: true,
      engineBrakingMult: current.brakes?.engineBrakingMult ?? 1.0,
    },
    aids: { ...current.aids },
  };
  return recalculateVehicleSetupMass(draft);
}

export interface VehiclePresetSpec {
  id: PresetId;
  label: string;
  subtitle: string;
  setup: VehicleSetup;
}

export const VEHICLE_PRESETS: VehiclePresetSpec[] = [
  {
    id: 'utilitaria_fwd',
    label: 'Utilitaria FWD',
    subtitle: '95 CV · Benz. 3 Cil. · Ant.',
    setup: createSetupFromBodyType('utilitaria', {
      presetId: 'utilitaria_fwd',
      powerHp: 95,
      cylinders: 3,
      gearCount: 5,
      tankCapacityL: 45,
      tireWidth: 'narrow',
      dimensions: {
        ...VEHICLE_BODY_TEMPLATES.utilitaria.dimensions,
        tireSectionWidthMm: 185,
      },
    }),
  },
  {
    id: 'sportiva_rwd',
    label: 'Sportiva RWD',
    subtitle: '340 CV · V8 Aspirato · Post.',
    setup: createSetupFromBodyType('sportiva', {
      presetId: 'sportiva_rwd',
      powerHp: 340,
      cylinders: 8,
      gearCount: 6,
      tankCapacityL: 65,
    }),
  },
  {
    id: 'fuoristrada_4x4',
    label: 'Fuoristrada 4x4 Diesel',
    subtitle: '220 CV · Diesel Turbo · AWD',
    setup: createSetupFromBodyType('suv', {
      presetId: 'fuoristrada_4x4',
      powerHp: 220,
      cylinders: 4,
      gearCount: 6,
      tankCapacityL: 75,
    }),
  },
  {
    id: 'elettrica_std',
    label: 'Elettrica Standard (Berlina Media)',
    subtitle: '280 CV · EV 75 kWh · Post. · ~1.8 t',
    setup: createSetupFromBodyType('utilitaria', {
      presetId: 'elettrica_std',
      engineType: 'electric',
      gearCount: 1,
      powerHp: 280,
      batteryCapacityKwh: 75,
      enginePosition: 'mid',
      drivetrain: 'RWD',
      differentialType: 'open',
      tireCompound: 'street',
      tireWidth: 'medium',
      aeroLevel: 'none',
      dimensions: {
        ...VEHICLE_BODY_TEMPLATES.utilitaria.dimensions,
        trackWidthM: 1.58,
        wheelbaseM: 2.86,
        groundClearanceM: 0.14,
        wheelDiameterM: 0.66,
        tireProfilePct: 45,
        tireSectionWidthMm: 235,
      },
      bodyShape: {
        ...VEHICLE_BODY_TEMPLATES.utilitaria.bodyShape,
        hoodLengthM: 1.06,
        hoodHeightM: 0.25,
        cabinLengthM: 1.88,
        cabinHeightM: 0.60,
        rearLengthM: 0.80,
        rearHeightM: 0.36,
        windshieldRake: 0.76,
        paintColor: '#0284c7',
      },
      brakes: {
        brakeType: 'steel',
        discDiameterMm: 330,
        brakeBiasFront: 0.59,
        autoBias: true,
        engineBrakingMult: 1.15,
      },
    }),
  },
  {
    id: 'furgone_camper',
    label: 'Furgone / Camper',
    subtitle: '170 CV · Diesel Turbo · Alto',
    setup: createSetupFromBodyType('furgone', {
      presetId: 'furgone_camper',
      cylinders: 4,
      tankCapacityL: 95,
    }),
  },
  {
    id: 'camion_autocarro',
    label: 'Camion / Autocarro 6×2',
    subtitle: '320 CV · Diesel 6 Cil. · 3 Assi',
    setup: createSetupFromBodyType('camion', {
      presetId: 'camion_autocarro',
      axleCount: 3,
      cylinders: 6,
      gearCount: 8,
      tankCapacityL: 180,
    }),
  },
];

export function isRoadPetrolClass(setup: VehicleSetup): boolean {
  const variant = setup.bodyShape?.bodyVariant ?? 'standard';
  const gid = setup.garagePresetId ?? '';
  const isSegmentOrMpv = gid.startsWith('seg_') || gid === 'monovolume_multipla';
  return (
    variant !== 'formula' &&
    variant !== 'prototype' &&
    (setup.bodyType !== 'sportiva' || isSegmentOrMpv)
  );
}

export function resolveEffectivePowertrain(setup: VehicleSetup): {
  redlineRpm: number;
  tachMaxRpm: number;
  shiftUpRpm: number;
  shiftDownRpm: number;
  rpmScale: number;
  effectiveFinalDrive: number;
  turboThresholdRpm: number;
  turboLagMult: number;
  topSpeedCapKmh: number | null;
} {
  const baseEngine = ENGINE_SPECS[setup.engineType];
  const tpl = VEHICLE_BODY_TEMPLATES[setup.bodyType];
  const hasExplicitRedlineOverride =
    typeof setup.redlineRpmOverride === 'number' && Number.isFinite(setup.redlineRpmOverride);
  const roadPetrolNA = setup.engineType === 'petrol' && isRoadPetrolClass(setup);
  const roadPetrolTurbo = setup.engineType === 'petrol_turbo' && isRoadPetrolClass(setup);

  const redlineRpm = hasExplicitRedlineOverride
    ? Math.max(3000, Math.min(22000, setup.redlineRpmOverride as number))
    : roadPetrolNA
      ? 6400
      : roadPetrolTurbo
        ? 6500
        : baseEngine.redlineRpm;
  const rpmScale = redlineRpm / Math.max(1000, baseEngine.redlineRpm);
  const tachMaxRpm = hasExplicitRedlineOverride
    ? Math.ceil(redlineRpm / 1000) * 1000 + 1000
    : roadPetrolNA || roadPetrolTurbo
      ? 7500
      : baseEngine.tachMaxRpm;
  const shiftUpRpm = baseEngine.singleSpeed ? 99999 : baseEngine.shiftUpRpm * rpmScale;
  const shiftDownRpm = baseEngine.singleSpeed ? 0 : baseEngine.shiftDownRpm * rpmScale;
  const finalDriveMult =
    typeof setup.finalDriveMult === 'number' && Number.isFinite(setup.finalDriveMult)
      ? Math.max(0.45, Math.min(2.2, setup.finalDriveMult))
      : 1.0;
  const effectiveFinalDrive =
    baseEngine.finalDrive * tpl.finalDriveScale * finalDriveMult * rpmScale;
  const turboThresholdRpm = baseEngine.turboThresholdRpm * rpmScale;
  const turboLagMult =
    typeof setup.turboLagMult === 'number' && Number.isFinite(setup.turboLagMult)
      ? Math.max(0.5, Math.min(3.0, setup.turboLagMult))
      : 1.0;
  const topSpeedCapKmh =
    typeof setup.topSpeedCapKmh === 'number' &&
    Number.isFinite(setup.topSpeedCapKmh) &&
    setup.topSpeedCapKmh >= 15
      ? Math.min(450, setup.topSpeedCapKmh)
      : null;

  return {
    redlineRpm,
    tachMaxRpm,
    shiftUpRpm,
    shiftDownRpm,
    rpmScale,
    effectiveFinalDrive,
    turboThresholdRpm,
    turboLagMult,
    topSpeedCapKmh,
  };
}

export interface AutomaticShiftDecision {
  nextGear: number;
  shifted: boolean;
  upshiftRpm: number;
  downshiftRpm: number;
}

export function computeAutomaticShiftDecision(params: {
  setup: VehicleSetup;
  currentGear: number;
  wheelCheckRpm: number;
  speedKmh: number;
  throttle: number;
  brake: number;
  cooldownRemainingSec: number;
}): AutomaticShiftDecision {
  const { setup, currentGear, wheelCheckRpm, speedKmh, throttle, brake, cooldownRemainingSec } =
    params;
  const baseEngine = ENGINE_SPECS[setup.engineType];
  const pt = resolveEffectivePowertrain(setup);

  if (baseEngine.singleSpeed) {
    return {
      nextGear: currentGear === -1 ? -1 : 1,
      shifted: false,
      upshiftRpm: 99999,
      downshiftRpm: 0,
    };
  }
  if (currentGear < 1) {
    return {
      nextGear: currentGear,
      shifted: false,
      upshiftRpm: pt.shiftUpRpm,
      downshiftRpm: pt.shiftDownRpm,
    };
  }

  const mode: ShiftMode = setup.shiftMode ?? 'standard';
  if (mode === 'manual') {
    return {
      nextGear: currentGear,
      shifted: false,
      upshiftRpm: pt.redlineRpm,
      downshiftRpm: 0,
    };
  }
  const isDiesel = setup.engineType === 'diesel' || setup.engineType === 'diesel_na';
  const isRoadPetrol =
    !isDiesel &&
    isRoadPetrolClass(setup) &&
    typeof setup.redlineRpmOverride !== 'number' &&
    pt.redlineRpm <= 7300;
  const t = Math.max(0, Math.min(1, throttle));
  const redline = pt.redlineRpm;

  const getUpshiftRpmForGear = (gearNum: number): number => {
    let raw: number;
    if (mode === 'eco') {
      if (isDiesel) {
        const scale = redline / 4500;
        raw = (1750 + 350 * t) * scale;
      } else if (redline > 8500) {
        raw = redline * (0.34 + 0.08 * t);
      } else {
        raw = 2250 + 450 * t;
      }
    } else if (mode === 'sport') {
      const wotCap = redline * 0.93;
      const lightFloor = isDiesel ? Math.max(2450, redline * 0.54) : Math.max(3500, redline * 0.55);
      const wotRamp = Math.min(1, t / 0.82);
      raw = lightFloor + (wotCap - lightFloor) * wotRamp;
    } else {
      // 'standard' — monotonic, throttle-proportional realistic road shifting (zero hunting)
      if (isDiesel) {
        const scale = redline / 4500;
        raw = (2000 + 1350 * t) * scale * (gearNum === 1 ? 1.04 : 1.0);
      } else if (isRoadPetrol) {
        const lightFloor = gearNum === 1 ? 2550 : 2400;
        const wotTop =
          gearNum === 1
            ? redline * 0.81
            : gearNum >= 4
              ? redline * 0.90
              : redline * 0.83;
        raw = lightFloor + (wotTop - lightFloor) * t;
      } else {
        // Pure Sportiva (8,200+ RPM) / Formula / Prototype in Standard mode
        const lightFloor = Math.max(3000, redline * 0.40);
        const wotTop = redline * 0.87;
        raw = lightFloor + (wotTop - lightFloor) * t;
      }
    }
    return Math.min(redline * 0.96, raw);
  };

  let downshiftRpm: number;
  if (mode === 'eco') {
    downshiftRpm = isDiesel ? 1100 : redline > 8500 ? Math.max(1250, redline * 0.21) : 1250;
  } else if (mode === 'sport') {
    downshiftRpm = redline * (brake > 0.12 ? 0.48 : 0.42);
  } else if (isDiesel) {
    downshiftRpm = 1250;
  } else if (isRoadPetrol) {
    downshiftRpm = 1550;
  } else {
    downshiftRpm = Math.max(1700, redline * 0.24);
  }

  const upshiftRpm = getUpshiftRpmForGear(currentGear);

  if (cooldownRemainingSec > 0 && wheelCheckRpm < redline * 0.97) {
    return { nextGear: currentGear, shifted: false, upshiftRpm, downshiftRpm };
  }

  const maxGear = resolveGearCount(setup);
  const ratios = getGearRatiosForSetup(setup);
  if (currentGear > maxGear) {
    return { nextGear: maxGear, shifted: true, upshiftRpm, downshiftRpm };
  }
  const curRatio = Math.abs(ratios[currentGear] ?? 1);

  // Upshift evaluation:
  // On throttle lift-off (t < 0.04) HOLD the current gear for genuine engine braking
  // unless reaching emergency overrev protection (>= 97.5% redline).
  if (currentGear < maxGear && (t >= 0.04 || wheelCheckRpm >= redline * 0.975)) {
    const nextRatio = Math.abs(ratios[currentGear + 1] ?? curRatio * 0.7);
    const projectedNextRpm = wheelCheckRpm * (nextRatio / Math.max(0.1, curRatio));
    const upshiftMargin = isDiesel ? 120 : 200;
    if (
      wheelCheckRpm > upshiftRpm &&
      (projectedNextRpm >= downshiftRpm + upshiftMargin || wheelCheckRpm >= redline * 0.955)
    ) {
      return { nextGear: currentGear + 1, shifted: true, upshiftRpm, downshiftRpm };
    }
  }

  // Downshift evaluation (anti-1st-gear lock above 18 km/h in Eco/Standard + strict anti-hunting hysteresis)
  const wotKickdownNeeded =
    t >= 0.88 && mode !== 'eco' && wheelCheckRpm < upshiftRpm * 0.70;
  if (currentGear > 1 && (wheelCheckRpm < downshiftRpm || wotKickdownNeeded)) {
    if (currentGear === 2 && mode !== 'sport' && speedKmh > 18) {
      return { nextGear: currentGear, shifted: false, upshiftRpm, downshiftRpm };
    }
    const prevRatio = Math.abs(ratios[currentGear - 1] ?? curRatio * 1.45);
    const projectedPrevRpm = wheelCheckRpm * (prevRatio / Math.max(0.1, curRatio));
    const prevUpshiftRpm = getUpshiftRpmForGear(currentGear - 1);
    if (
      projectedPrevRpm < redline * 0.90 &&
      (!wotKickdownNeeded ||
        (projectedPrevRpm < upshiftRpm * 0.88 && projectedPrevRpm < prevUpshiftRpm * 0.90))
    ) {
      return { nextGear: currentGear - 1, shifted: true, upshiftRpm, downshiftRpm };
    }
  }

  return { nextGear: currentGear, shifted: false, upshiftRpm, downshiftRpm };
}

export const DEFAULT_VEHICLE_SETUP: VehicleSetup = {
  ...VEHICLE_PRESETS[0].setup,
  garagePresetId: 'utilitaria_fwd',
  tireCompound: 'street',
  shiftMode: 'standard',
  dimensions: { ...VEHICLE_PRESETS[0].setup.dimensions },
  bodyShape: { ...VEHICLE_PRESETS[0].setup.bodyShape },
  suspension: { ...VEHICLE_PRESETS[0].setup.suspension },
  brakes: { ...VEHICLE_PRESETS[0].setup.brakes },
  aids: { ...VEHICLE_PRESETS[0].setup.aids },
};

export interface GaragePresetSpec {
  id: string;
  category: GarageCategory;
  label: string;
  subtitle: string;
  badge: string;
  specsNote: string;
  setup: VehicleSetup;
}

export const GARAGE_CATEGORIES: Array<{ id: GarageCategory; label: string; desc: string }> = [
  { id: 'reali', label: 'Auto Reali', desc: 'Segmenti A–F, SUV, Monovolume, Furgone, Camper e Autocarro 6×2' },
  { id: 'elettriche', label: 'Auto Elettriche', desc: 'Dalla Minicar 8 CV alle berline EV fino alla Formula E Gen3 Evo' },
  { id: 'epoca', label: "Auto d'Epoca", desc: "Fiat 500 anni '70 e monoposto Formula 1 storiche dagli anni '50 al 2000" },
  { id: 'prototipi', label: 'Prototipi', desc: 'Formula 1 Ibride / Ground Effect, GT3 e Le Mans Hypercar' },
  { id: 'esperimenti', label: 'Esperimenti', desc: 'Elaborazioni estreme su massa, trazione, assetto e motori' },
];

function makeGarageSetup(
  garageId: string,
  bodyType: VehicleBodyType,
  overrides: Partial<VehicleSetup>,
  targetMassKg?: number
): VehicleSetup {
  const base = createSetupFromBodyType(bodyType, {
    ...overrides,
    garagePresetId: garageId,
  });
  if (typeof targetMassKg === 'number' && Number.isFinite(targetMassKg)) {
    const rawMass = computeVehicleMassBreakdown({ ...base, chassisMassOffsetKg: 0 }, 1).totalMassKg;
    const offset = Math.round(targetMassKg - rawMass);
    return recalculateVehicleSetupMass({
      ...base,
      chassisMassOffsetKg: offset,
    });
  }
  return base;
}

export const GARAGE_CATALOG: GaragePresetSpec[] = [
  // ================= 1. AUTO REALI (14 VEICOLI) =================
  {
    id: 'seg_a_city_car',
    category: 'reali',
    label: 'Seg. A — City Car (tipo Fiat 500)',
    subtitle: '70 CV · 3 Cil. Benzina · 5 Marce · FWD · 980 kg',
    badge: 'Segmento A · 3.57 m',
    specsNote: 'Passo 2.30 m, carreggiata 1.42 m, cambio 5 marce, leggera e agile in città.',
    setup: makeGarageSetup(
      'seg_a_city_car',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'City Car Seg. A',
        engineType: 'petrol',
        cylinders: 3,
        gearCount: 5,
        powerHp: 70,
        tankCapacityL: 35,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.42,
          bodyHeightScale: 0.96,
          wheelbaseM: 2.30,
          groundClearanceM: 0.14,
          wheelDiameterM: 0.58,
          tireProfilePct: 55,
          tireSectionWidthMm: 175,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.25,
          hoodLengthM: 0.80,
          cabinWidthRatio: 0.90,
          cabinHeightM: 0.64,
          cabinLengthM: 1.72,
          rearWidthRatio: 0.91,
          rearHeightM: 0.40,
          rearLengthM: 0.46,
          windshieldRake: 0.54,
          paintColor: '#f8fafc',
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 260,
          brakeBiasFront: 0.66,
          autoBias: true,
          engineBrakingMult: 0.95,
        },
      },
      980
    ),
  },
  {
    id: 'utilitaria_fwd',
    category: 'reali',
    label: 'Seg. B — Utilitaria (tipo Hyundai i20)',
    subtitle: '100 CV · 3 Cil. Benz. Turbo · 5 Marce · FWD · 1.120 kg',
    badge: 'Segmento B · 4.04 m',
    specsNote: 'Passo 2.58 m, carreggiata 1.55 m, cambio 5 marce, brillante ai medi grazie al piccolo turbo.',
    setup: makeGarageSetup(
      'utilitaria_fwd',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Utilitaria Seg. B',
        engineType: 'petrol_turbo',
        cylinders: 3,
        gearCount: 5,
        powerHp: 100,
        tankCapacityL: 42,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.55,
          bodyHeightScale: 0.98,
          wheelbaseM: 2.58,
          groundClearanceM: 0.15,
          wheelDiameterM: 0.62,
          tireProfilePct: 50,
          tireSectionWidthMm: 195,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.27,
          hoodLengthM: 0.96,
          cabinWidthRatio: 0.90,
          cabinHeightM: 0.64,
          cabinLengthM: 1.85,
          rearWidthRatio: 0.92,
          rearHeightM: 0.42,
          rearLengthM: 0.60,
          windshieldRake: 0.62,
          paintColor: '#2563eb',
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 290,
          brakeBiasFront: 0.65,
          autoBias: true,
          engineBrakingMult: 1.0,
        },
      },
      1120
    ),
  },
  {
    id: 'fiat_grande_punto_2009',
    category: 'reali',
    label: 'Fiat Grande Punto 1.3 MJT 75 CV (2009)',
    subtitle: '75 CV · 4 Cil. Diesel Turbo · 5 Marce · FWD · 1.145 kg',
    badge: '2009 · 4.03 m · ~165 km/h',
    specsNote: 'Passo 2.51 m, carr. 1.47 m, alta 1.49 m, gomme 175/65 R15, dischi 257 mm, ABS ON (TCS/ESP OFF).',
    setup: makeGarageSetup(
      'fiat_grande_punto_2009',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Fiat Grande Punto 1.3 MJT',
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 5,
        powerHp: 75,
        tankCapacityL: 45,
        finalDriveMult: 1.04,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.47,
          bodyHeightScale: 1.04,
          wheelbaseM: 2.51,
          groundClearanceM: 0.145,
          wheelDiameterM: 0.61,
          tireProfilePct: 65,
          tireSectionWidthMm: 175,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.27,
          hoodLengthM: 0.96,
          cabinWidthRatio: 0.93,
          cabinHeightM: 0.65,
          cabinLengthM: 1.88,
          rearWidthRatio: 0.93,
          rearHeightM: 0.44,
          rearLengthM: 0.62,
          windshieldRake: 0.60,
          paintColor: '#c4ccd4',
        },
        suspension: {
          rideHeightM: 0.42,
          springStiffnessMult: 0.95,
          damperMult: 0.95,
          antiRollBarMult: 0.95,
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 257,
          brakeBiasFront: 0.67,
          autoBias: true,
          engineBrakingMult: 1.05,
        },
        aids: { abs: true, tcs: false, esp: false },
      },
      1145
    ),
  },
  {
    id: 'seg_c_compatta_diesel',
    category: 'reali',
    label: 'Seg. C — Compatta Diesel (tipo VW Golf 1.6 TDI)',
    subtitle: '105 CV · 4 Cil. Diesel Turbo · 5 Marce · FWD · 1.280 kg',
    badge: 'Segmento C · 4.20 m',
    specsNote: 'Passo 2.58 m, carr. 1.56 m, cambio 5 marce, aerodinamica Cx ~0.29 e bassi consumi.',
    setup: makeGarageSetup(
      'seg_c_compatta_diesel',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Compatta Diesel Seg. C',
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 5,
        powerHp: 105,
        tankCapacityL: 50,
        finalDriveMult: 0.94,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.56,
          bodyHeightScale: 0.96,
          wheelbaseM: 2.58,
          groundClearanceM: 0.145,
          wheelDiameterM: 0.63,
          tireProfilePct: 50,
          tireSectionWidthMm: 195,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.27,
          hoodLengthM: 1.02,
          cabinWidthRatio: 0.90,
          cabinHeightM: 0.63,
          cabinLengthM: 1.92,
          rearWidthRatio: 0.92,
          rearHeightM: 0.42,
          rearLengthM: 0.66,
          windshieldRake: 0.92,
          paintColor: '#475569',
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 300,
          brakeBiasFront: 0.66,
          autoBias: true,
          engineBrakingMult: 1.05,
        },
      },
      1280
    ),
  },
  {
    id: 'seg_d_berlina_sportiva',
    category: 'reali',
    label: 'Seg. D — Berlina Sportiva (tipo Alfa Giulia)',
    subtitle: '280 CV · 4 Cil. Benz. Turbo · 8 Marce · RWD + LSD · 1.540 kg',
    badge: 'Segmento D · 4.64 m',
    specsNote: 'Passo 2.82 m, carr. 1.60 m, automatico ZF 8 marce, trazione posteriore autobloccante.',
    setup: makeGarageSetup(
      'seg_d_berlina_sportiva',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Berlina Sportiva Seg. D',
        engineType: 'petrol_turbo',
        cylinders: 4,
        gearCount: 8,
        powerHp: 280,
        tankCapacityL: 58,
        topSpeedCapKmh: 250,
        enginePosition: 'front',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.60,
          bodyHeightScale: 0.96,
          wheelbaseM: 2.82,
          groundClearanceM: 0.13,
          wheelDiameterM: 0.66,
          tireProfilePct: 40,
          tireSectionWidthMm: 225,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.28,
          hoodLengthM: 1.38,
          cabinWidthRatio: 0.88,
          cabinHeightM: 0.56,
          cabinLengthM: 1.80,
          rearWidthRatio: 0.92,
          rearHeightM: 0.34,
          rearLengthM: 0.92,
          windshieldRake: 0.80,
          paintColor: '#b91c1c',
        },
        suspension: {
          rideHeightM: 0.40,
          springStiffnessMult: 1.24,
          damperMult: 1.18,
          antiRollBarMult: 1.35,
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 350,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 1.05,
        },
      },
      1540
    ),
  },
  {
    id: 'seg_e_berlina_executive',
    category: 'reali',
    label: 'Seg. E — Berlina Executive (tipo BMW Serie 5)',
    subtitle: '286 CV · 6 Cil. Diesel Turbo · 8 Marce · RWD · 1.820 kg',
    badge: 'Segmento E · 5.06 m',
    specsNote: 'Passo 2.99 m, carr. 1.63 m, cambio 8 marce, autolimitata 250 km/h e gran coppia 6 cil.',
    setup: makeGarageSetup(
      'seg_e_berlina_executive',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Berlina Executive Seg. E',
        engineType: 'diesel',
        cylinders: 6,
        gearCount: 8,
        powerHp: 286,
        tankCapacityL: 68,
        topSpeedCapKmh: 250,
        enginePosition: 'front',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'none',
        finalDriveMult: 0.86,
        dimensions: {
          trackWidthM: 1.63,
          bodyHeightScale: 0.98,
          wheelbaseM: 2.99,
          groundClearanceM: 0.14,
          wheelDiameterM: 0.68,
          tireProfilePct: 40,
          tireSectionWidthMm: 245,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.93,
          hoodHeightM: 0.30,
          hoodLengthM: 1.52,
          cabinWidthRatio: 0.89,
          cabinHeightM: 0.58,
          cabinLengthM: 1.98,
          rearWidthRatio: 0.93,
          rearHeightM: 0.36,
          rearLengthM: 1.04,
          windshieldRake: 0.78,
          paintColor: '#1e293b',
        },
        suspension: {
          rideHeightM: 0.42,
          springStiffnessMult: 1.12,
          damperMult: 1.12,
          antiRollBarMult: 1.18,
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 360,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 1.0,
        },
      },
      1820
    ),
  },
  {
    id: 'seg_f_ammiraglia',
    category: 'reali',
    label: 'Seg. F — Ammiraglia Lusso (tipo Mercedes Classe S)',
    subtitle: '435 CV · V8 Benz. Turbo · 8 Marce · AWD · 2.080 kg',
    badge: 'Segmento F · 5.18 m',
    specsNote: 'Passo 3.10 m, carr. 1.66 m, cambio 8 marce, trazione integrale e limitatore 250 km/h.',
    setup: makeGarageSetup(
      'seg_f_ammiraglia',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Ammiraglia Lusso Seg. F',
        engineType: 'petrol_turbo',
        cylinders: 8,
        gearCount: 8,
        powerHp: 435,
        tankCapacityL: 78,
        topSpeedCapKmh: 250,
        enginePosition: 'front',
        drivetrain: 'AWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.66,
          bodyHeightScale: 1.02,
          wheelbaseM: 3.10,
          groundClearanceM: 0.14,
          wheelDiameterM: 0.70,
          tireProfilePct: 40,
          tireSectionWidthMm: 255,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.31,
          hoodLengthM: 1.58,
          cabinWidthRatio: 0.90,
          cabinHeightM: 0.60,
          cabinLengthM: 2.12,
          rearWidthRatio: 0.94,
          rearHeightM: 0.38,
          rearLengthM: 1.06,
          windshieldRake: 0.76,
          paintColor: '#0f172a',
        },
        suspension: {
          rideHeightM: 0.44,
          springStiffnessMult: 1.02,
          damperMult: 1.08,
          antiRollBarMult: 1.05,
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 380,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 0.95,
        },
      },
      2080
    ),
  },
  {
    id: 'fuoristrada_4x4',
    category: 'reali',
    label: 'Seg. J — SUV 4×4 (C/D-SUV)',
    subtitle: '210 CV · Diesel Turbo · AWD · Luce 21 cm · 1.780 kg',
    badge: 'Segmento J · 4.55 m',
    specsNote: 'Passo 2.72 m, carr. 1.64 m, gomme 235 mm e trazione integrale tuttoterreno.',
    setup: makeGarageSetup(
      'fuoristrada_4x4',
      'suv',
      {
        presetId: 'custom',
        customName: 'SUV 4×4 Seg. J',
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 6,
        powerHp: 210,
        tankCapacityL: 65,
        enginePosition: 'front',
        drivetrain: 'AWD',
        differentialType: 'lsd',
        tireCompound: 'offroad',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.64,
          bodyHeightScale: 1.18,
          wheelbaseM: 2.72,
          groundClearanceM: 0.21,
          wheelDiameterM: 0.76,
          tireProfilePct: 55,
          tireSectionWidthMm: 235,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.95,
          hoodHeightM: 0.36,
          hoodLengthM: 1.12,
          cabinWidthRatio: 0.94,
          cabinHeightM: 0.74,
          cabinLengthM: 2.02,
          rearWidthRatio: 0.94,
          rearHeightM: 0.70,
          rearLengthM: 0.80,
          windshieldRake: 0.48,
          paintColor: '#2f6b4f',
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 345,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 1.05,
        },
      },
      1780
    ),
  },
  {
    id: 'seg_m_monovolume',
    category: 'reali',
    label: 'Seg. M — Monovolume Familiare',
    subtitle: '150 CV · Diesel Turbo · FWD · Alta 1.72 m · 1.620 kg',
    badge: 'Segmento M · 4.50 m',
    specsNote: 'Passo 2.75 m, carr. 1.60 m, grande abitabilità verticale e baricentro familiare.',
    setup: makeGarageSetup(
      'seg_m_monovolume',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Monovolume Familiare',
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 6,
        powerHp: 150,
        tankCapacityL: 60,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.60,
          bodyHeightScale: 1.24,
          wheelbaseM: 2.75,
          groundClearanceM: 0.15,
          wheelDiameterM: 0.66,
          tireProfilePct: 55,
          tireSectionWidthMm: 215,
        },
        bodyShape: {
          bodyVariant: 'monovolume',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.24,
          hoodLengthM: 0.76,
          cabinWidthRatio: 0.95,
          cabinHeightM: 0.90,
          cabinLengthM: 2.38,
          rearWidthRatio: 0.95,
          rearHeightM: 0.80,
          rearLengthM: 0.72,
          windshieldRake: 0.42,
          paintColor: '#334155',
        },
        suspension: {
          rideHeightM: 0.48,
          springStiffnessMult: 0.95,
          damperMult: 0.98,
          antiRollBarMult: 0.92,
        },
      },
      1620
    ),
  },
  {
    id: 'monovolume_multipla',
    category: 'reali',
    label: "Fiat Multipla (1ª Serie '98)",
    subtitle: '105 CV · 4 Cil. Diesel Turbo · 5 Marce · FWD · 1.370 kg',
    badge: 'Icona 1998 · 3.99×1.87 m',
    specsNote: 'Corta (3.99 m) ma larghissima (1.87 m), 5 marce, solo ABS (no TCS/ESP come la 1ª serie).',
    setup: makeGarageSetup(
      'monovolume_multipla',
      'utilitaria',
      {
        presetId: 'custom',
        customName: "Fiat Multipla '98",
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 5,
        powerHp: 105,
        tankCapacityL: 63,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.54,
          bodyHeightScale: 1.22,
          wheelbaseM: 2.67,
          groundClearanceM: 0.15,
          wheelDiameterM: 0.62,
          tireProfilePct: 60,
          tireSectionWidthMm: 185,
        },
        bodyShape: {
          bodyVariant: 'monovolume',
          hoodWidthRatio: 1.08,
          hoodHeightM: 0.24,
          hoodLengthM: 0.70,
          cabinWidthRatio: 1.08,
          cabinHeightM: 0.88,
          cabinLengthM: 2.15,
          rearWidthRatio: 1.06,
          rearHeightM: 0.76,
          rearLengthM: 0.54,
          windshieldRake: 0.34,
          paintColor: '#0f766e',
        },
        suspension: {
          rideHeightM: 0.47,
          springStiffnessMult: 0.92,
          damperMult: 0.95,
          antiRollBarMult: 0.90,
        },
        aids: { abs: true, tcs: false, esp: false },
      },
      1370
    ),
  },
  {
    id: 'sportiva_rwd',
    category: 'reali',
    label: 'Seg. S — Coupé Sportiva',
    subtitle: '450 CV · 6 Cil. Centrale · 7 Marce DCT · RWD + LSD · 1.410 kg',
    badge: 'Segmento S · 4.43 m',
    specsNote: 'Alta 1.29 m, passo 2.55 m, carr. 1.66 m, cambio doppia frizione 7 marce e Aero Medio.',
    setup: makeGarageSetup(
      'sportiva_rwd',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Coupé Sportiva Seg. S',
        engineType: 'petrol',
        cylinders: 6,
        gearCount: 7,
        powerHp: 450,
        tankCapacityL: 64,
        finalDriveMult: 1.18,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'medium',
        dimensions: {
          trackWidthM: 1.66,
          bodyHeightScale: 0.88,
          wheelbaseM: 2.55,
          groundClearanceM: 0.105,
          wheelDiameterM: 0.68,
          tireProfilePct: 35,
          tireSectionWidthMm: 275,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.93,
          hoodHeightM: 0.22,
          hoodLengthM: 1.28,
          cabinWidthRatio: 0.85,
          cabinHeightM: 0.50,
          cabinLengthM: 1.45,
          rearWidthRatio: 0.95,
          rearHeightM: 0.28,
          rearLengthM: 0.96,
          windshieldRake: 0.86,
          paintColor: '#b91c1c',
        },
        suspension: {
          rideHeightM: 0.36,
          springStiffnessMult: 1.54,
          damperMult: 1.38,
          antiRollBarMult: 1.78,
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 380,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.1,
        },
      },
      1410
    ),
  },
  {
    id: 'furgone_lavoro_ducato',
    category: 'reali',
    label: 'Furgone Lavoro Medio (tipo Ducato)',
    subtitle: '140 CV · Diesel Turbo · FWD · Alto 2.52 m · 2.150 kg',
    badge: 'Lavoro · 5.40 m',
    specsNote: 'Passo 3.45 m, carr. 1.80 m, muso corto anteriore e ampio vano di carico.',
    setup: makeGarageSetup(
      'furgone_lavoro_ducato',
      'furgone',
      {
        presetId: 'custom',
        customName: 'Furgone Lavoro Medio',
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 6,
        powerHp: 140,
        tankCapacityL: 90,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.80,
          bodyHeightScale: 1.56,
          wheelbaseM: 3.45,
          groundClearanceM: 0.19,
          wheelDiameterM: 0.74,
          tireProfilePct: 65,
          tireSectionWidthMm: 215,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.22,
          hoodLengthM: 0.36,
          cabinWidthRatio: 0.98,
          cabinHeightM: 1.18,
          cabinLengthM: 1.48,
          rearWidthRatio: 1.0,
          rearHeightM: 1.26,
          rearLengthM: 2.38,
          windshieldRake: 0.28,
          paintColor: '#f1f5f9',
        },
        brakes: {
          brakeType: 'air_heavy',
          discDiameterMm: 330,
          brakeBiasFront: 0.64,
          autoBias: true,
          engineBrakingMult: 1.1,
        },
      },
      2150
    ),
  },
  {
    id: 'furgone_camper',
    category: 'reali',
    label: 'Camper Medio (< 6 m)',
    subtitle: '160 CV · Diesel Turbo · RWD · Alto 2.85 m · 2.950 kg',
    badge: 'Camper · 5.95 m',
    specsNote: 'Passo 3.65 m, carr. 1.84 m, mansarda superiore e forte sensibilità al vento.',
    setup: makeGarageSetup(
      'furgone_camper',
      'furgone',
      {
        presetId: 'custom',
        customName: 'Camper Medio <6m',
        engineType: 'diesel',
        cylinders: 4,
        gearCount: 6,
        powerHp: 160,
        tankCapacityL: 95,
        enginePosition: 'front',
        drivetrain: 'RWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.84,
          bodyHeightScale: 1.72,
          wheelbaseM: 3.65,
          groundClearanceM: 0.21,
          wheelDiameterM: 0.76,
          tireProfilePct: 65,
          tireSectionWidthMm: 225,
        },
        bodyShape: {
          bodyVariant: 'camper_van',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.24,
          hoodLengthM: 0.42,
          cabinWidthRatio: 0.98,
          cabinHeightM: 1.32,
          cabinLengthM: 1.42,
          rearWidthRatio: 1.0,
          rearHeightM: 1.40,
          rearLengthM: 2.65,
          windshieldRake: 0.24,
          paintColor: '#e2e8f0',
        },
        brakes: {
          brakeType: 'air_heavy',
          discDiameterMm: 350,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 1.15,
        },
      },
      2950
    ),
  },
  {
    id: 'camion_autocarro',
    category: 'reali',
    label: 'Camion Trasporto 6×2 (Rigido 3 Assi)',
    subtitle: '380 CV · 6 Cil. Diesel · 8 Marce · RWD · 6.500 kg',
    badge: 'Rigido 6×2 · 7.60 m',
    specsNote: 'Muso piatto, passo 4.40 m, carr. 1.96 m, cambio 8 marce, 3 assi e freni aria.',
    setup: makeGarageSetup(
      'camion_autocarro',
      'camion',
      {
        presetId: 'custom',
        customName: 'Camion 6×2 Rigido',
        axleCount: 3,
        engineType: 'diesel',
        cylinders: 6,
        gearCount: 8,
        powerHp: 380,
        tankCapacityL: 220,
        enginePosition: 'front',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.96,
          bodyHeightScale: 1.86,
          wheelbaseM: 4.40,
          groundClearanceM: 0.28,
          wheelDiameterM: 0.94,
          tireProfilePct: 64,
          tireSectionWidthMm: 295,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.96,
          hoodHeightM: 0.0,
          hoodLengthM: 0.0,
          cabinWidthRatio: 0.98,
          cabinHeightM: 1.40,
          cabinLengthM: 1.75,
          rearWidthRatio: 1.02,
          rearHeightM: 1.42,
          rearLengthM: 3.35,
          windshieldRake: 0.08,
          paintColor: '#d97706',
        },
        brakes: {
          brakeType: 'air_heavy',
          discDiameterMm: 420,
          brakeBiasFront: 0.56,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
      },
      6500
    ),
  },

  // ================= 2. AUTO ELETTRICHE (7 VEICOLI) =================
  {
    id: 'microcar_ev_ami',
    category: 'elettriche',
    label: 'Minicar Elettrica 2 Posti (tipo Citroën Ami)',
    subtitle: '8 CV · 5,5 kWh · FWD · 485 kg · Vmax ~50 km/h',
    badge: 'Quadriciclo · 2.41 m',
    specsNote: 'Largh. 1.39 m (carr. 1.21 m), passo 1.73 m, gomme 155 mm e limitatore urbano.',
    setup: makeGarageSetup(
      'microcar_ev_ami',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Minicar EV 2 Posti',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 8,
        batteryCapacityKwh: 5.5,
        topSpeedCapKmh: 50,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        tireWidth: 'narrow',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.21,
          bodyHeightScale: 1.06,
          wheelbaseM: 1.73,
          groundClearanceM: 0.14,
          wheelDiameterM: 0.48,
          tireProfilePct: 65,
          tireSectionWidthMm: 155,
        },
        bodyShape: {
          bodyVariant: 'monovolume',
          hoodWidthRatio: 0.90,
          hoodHeightM: 0.12,
          hoodLengthM: 0.30,
          cabinWidthRatio: 0.94,
          cabinHeightM: 0.82,
          cabinLengthM: 1.48,
          rearWidthRatio: 0.90,
          rearHeightM: 0.62,
          rearLengthM: 0.30,
          windshieldRake: 0.28,
          paintColor: '#06b6d4',
        },
        suspension: {
          rideHeightM: 0.42,
          springStiffnessMult: 0.88,
          damperMult: 0.92,
          antiRollBarMult: 0.80,
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 220,
          brakeBiasFront: 0.65,
          autoBias: true,
          engineBrakingMult: 1.15,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      485
    ),
  },
  {
    id: 'city_car_ev_500e',
    category: 'elettriche',
    label: 'City Car EV (tipo Fiat 500e)',
    subtitle: '118 CV · 42 kWh · FWD · 1.365 kg · 195 mm',
    badge: 'City EV · 3.63 m',
    specsNote: 'Passo 2.32 m, carr. 1.48 m, scatto pronto in città e batteria bassa nel pianale.',
    setup: makeGarageSetup(
      'city_car_ev_500e',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'City Car EV',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 118,
        batteryCapacityKwh: 42,
        topSpeedCapKmh: 150,
        enginePosition: 'front',
        drivetrain: 'FWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.48,
          bodyHeightScale: 0.98,
          wheelbaseM: 2.32,
          groundClearanceM: 0.14,
          wheelDiameterM: 0.60,
          tireProfilePct: 50,
          tireSectionWidthMm: 195,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.24,
          hoodLengthM: 0.82,
          cabinWidthRatio: 0.90,
          cabinHeightM: 0.62,
          cabinLengthM: 1.74,
          rearWidthRatio: 0.91,
          rearHeightM: 0.40,
          rearLengthM: 0.48,
          windshieldRake: 0.62,
          paintColor: '#38bdf8',
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 290,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
      },
      1365
    ),
  },
  {
    id: 'elettrica_std',
    category: 'elettriche',
    label: 'Berlina Media EV (tipo Tesla Model 3)',
    subtitle: '283 CV · 75 kWh · RWD · 1.810 kg · 235 mm',
    badge: 'Berlina EV · 4.72 m',
    specsNote: 'Passo 2.88 m, carr. 1.58 m, baricentro basso 50/50 e forte rigenerazione.',
    setup: makeGarageSetup(
      'elettrica_std',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Berlina Media EV',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 283,
        batteryCapacityKwh: 75,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'open',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.58,
          bodyHeightScale: 0.92,
          wheelbaseM: 2.88,
          groundClearanceM: 0.14,
          wheelDiameterM: 0.66,
          tireProfilePct: 45,
          tireSectionWidthMm: 235,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.93,
          hoodHeightM: 0.24,
          hoodLengthM: 1.12,
          cabinWidthRatio: 0.90,
          cabinHeightM: 0.58,
          cabinLengthM: 1.96,
          rearWidthRatio: 0.92,
          rearHeightM: 0.34,
          rearLengthM: 0.84,
          windshieldRake: 0.84,
          paintColor: '#0284c7',
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 340,
          brakeBiasFront: 0.59,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
      },
      1810
    ),
  },
  {
    id: 'suv_elettrico_modely',
    category: 'elettriche',
    label: 'SUV Elettrico (tipo Tesla Model Y)',
    subtitle: '350 CV · 75 kWh · AWD · 1.980 kg · 255 mm',
    badge: 'SUV EV · 4.75 m',
    specsNote: 'Passo 2.89 m, carr. 1.64 m, doppia trazione integrale e coppia istantanea.',
    setup: makeGarageSetup(
      'suv_elettrico_modely',
      'suv',
      {
        presetId: 'custom',
        customName: 'SUV Elettrico AWD',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 350,
        batteryCapacityKwh: 75,
        enginePosition: 'mid',
        drivetrain: 'AWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.64,
          bodyHeightScale: 1.12,
          wheelbaseM: 2.89,
          groundClearanceM: 0.17,
          wheelDiameterM: 0.72,
          tireProfilePct: 45,
          tireSectionWidthMm: 255,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.28,
          hoodLengthM: 1.12,
          cabinWidthRatio: 0.92,
          cabinHeightM: 0.68,
          cabinLengthM: 2.08,
          rearWidthRatio: 0.94,
          rearHeightM: 0.56,
          rearLengthM: 0.82,
          windshieldRake: 0.76,
          paintColor: '#cbd5e1',
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 355,
          brakeBiasFront: 0.59,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
      },
      1980
    ),
  },
  {
    id: 'formula_e_gen1',
    category: 'elettriche',
    label: 'Formula E Gen1 (2015)',
    subtitle: '272 CV · 28 kWh · RWD · 920 kg · ~225 km/h',
    badge: 'FE Gen1 · 2015',
    specsNote: 'Monoposto elettrica prima generazione con Aero Alto e passo 3.10 m.',
    setup: makeGarageSetup(
      'formula_e_gen1',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Formula E Gen1',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 272,
        batteryCapacityKwh: 28,
        topSpeedCapKmh: 225,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'high',
        dimensions: {
          trackWidthM: 1.72,
          bodyHeightScale: 0.74,
          wheelbaseM: 3.10,
          groundClearanceM: 0.045,
          wheelDiameterM: 0.67,
          tireProfilePct: 35,
          tireSectionWidthMm: 265,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.38,
          hoodHeightM: 0.14,
          hoodLengthM: 1.50,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.42,
          cabinLengthM: 1.50,
          rearWidthRatio: 0.48,
          rearHeightM: 0.34,
          rearLengthM: 1.05,
          windshieldRake: 0.90,
          paintColor: '#0ea5e9',
        },
        suspension: {
          rideHeightM: 0.28,
          springStiffnessMult: 1.75,
          damperMult: 1.60,
          antiRollBarMult: 1.85,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 330,
          brakeBiasFront: 0.56,
          autoBias: true,
          engineBrakingMult: 1.35,
        },
      },
      920
    ),
  },
  {
    id: 'formula_e_gen2',
    category: 'elettriche',
    label: 'Formula E Gen2 (2018)',
    subtitle: '340 CV · 54 kWh · RWD · 900 kg · ~280 km/h',
    badge: 'FE Gen2 · 2018',
    specsNote: 'Monoposto Gen2 con Halo, batteria raddoppiata e passo 3.10 m.',
    setup: makeGarageSetup(
      'formula_e_gen2',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Formula E Gen2',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 340,
        batteryCapacityKwh: 54,
        finalDriveMult: 0.88,
        topSpeedCapKmh: 280,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'street',
        aeroLevel: 'high',
        dimensions: {
          trackWidthM: 1.74,
          bodyHeightScale: 0.72,
          wheelbaseM: 3.10,
          groundClearanceM: 0.04,
          wheelDiameterM: 0.67,
          tireProfilePct: 35,
          tireSectionWidthMm: 275,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.38,
          hoodHeightM: 0.14,
          hoodLengthM: 1.54,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.42,
          cabinLengthM: 1.52,
          rearWidthRatio: 0.48,
          rearHeightM: 0.34,
          rearLengthM: 1.08,
          windshieldRake: 0.92,
          paintColor: '#22d3ee',
        },
        suspension: {
          rideHeightM: 0.27,
          springStiffnessMult: 1.90,
          damperMult: 1.70,
          antiRollBarMult: 2.00,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 340,
          brakeBiasFront: 0.56,
          autoBias: true,
          engineBrakingMult: 1.50,
        },
      },
      900
    ),
  },
  {
    id: 'formula_e_gen3_evo',
    category: 'elettriche',
    label: 'Formula E Gen3 Evo (2024)',
    subtitle: '476 CV · 47 kWh · AWD · 840 kg · ~320 km/h',
    badge: 'FE Gen3 Evo · AWD',
    specsNote: 'Trazione integrale, forte frenata rigenerativa e aerodinamica ad alta efficienza.',
    setup: makeGarageSetup(
      'formula_e_gen3_evo',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Formula E Gen3 Evo',
        engineType: 'electric',
        gearCount: 1,
        powerHp: 476,
        batteryCapacityKwh: 47,
        finalDriveMult: 0.76,
        topSpeedCapKmh: 322,
        enginePosition: 'mid',
        drivetrain: 'AWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'high',
        dimensions: {
          trackWidthM: 1.74,
          bodyHeightScale: 0.72,
          wheelbaseM: 2.97,
          groundClearanceM: 0.035,
          wheelDiameterM: 0.68,
          tireProfilePct: 32,
          tireSectionWidthMm: 285,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.38,
          hoodHeightM: 0.14,
          hoodLengthM: 1.48,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.42,
          cabinLengthM: 1.48,
          rearWidthRatio: 0.48,
          rearHeightM: 0.34,
          rearLengthM: 1.05,
          windshieldRake: 0.94,
          paintColor: '#8b5cf6',
        },
        suspension: {
          rideHeightM: 0.26,
          springStiffnessMult: 2.10,
          damperMult: 1.85,
          antiRollBarMult: 2.15,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 350,
          brakeBiasFront: 0.56,
          autoBias: true,
          engineBrakingMult: 1.75,
        },
      },
      840
    ),
  },

  // ================= 3. AUTO D'EPOCA (7 VEICOLI) =================
  {
    id: 'fiat_500_epoca_70',
    category: 'epoca',
    label: "Fiat 500 Originale (Anni '70)",
    subtitle: '18 CV · Bicilindrico Post. · 4 Marce · RWD · 520 kg',
    badge: "Icona '70 · 2.97 m · ~95 km/h",
    specsNote: 'Passo 1.84 m, carr. 1.13 m, gomme 125 R12, serbatoio 21 L, motore posteriore e zero aiuti.',
    setup: makeGarageSetup(
      'fiat_500_epoca_70',
      'utilitaria',
      {
        presetId: 'custom',
        customName: "Fiat 500 Originale '70",
        engineType: 'petrol',
        cylinders: 2,
        gearCount: 4,
        powerHp: 18,
        tankCapacityL: 21,
        redlineRpmOverride: 4800,
        finalDriveMult: 1.68,
        enginePosition: 'rear',
        drivetrain: 'RWD',
        differentialType: 'open',
        tireCompound: 'street',
        tireWidth: 'narrow',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.13,
          bodyHeightScale: 0.96,
          wheelbaseM: 1.84,
          groundClearanceM: 0.145,
          wheelDiameterM: 0.51,
          tireProfilePct: 75,
          tireSectionWidthMm: 125,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.24,
          hoodLengthM: 0.68,
          cabinWidthRatio: 0.92,
          cabinHeightM: 0.58,
          cabinLengthM: 1.56,
          rearWidthRatio: 0.90,
          rearHeightM: 0.38,
          rearLengthM: 0.73,
          windshieldRake: 0.36,
          paintColor: '#2d6da8',
        },
        suspension: {
          rideHeightM: 0.38,
          springStiffnessMult: 0.78,
          damperMult: 0.76,
          antiRollBarMult: 0.68,
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 220,
          brakeBiasFront: 0.55,
          autoBias: true,
          engineBrakingMult: 0.92,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      520
    ),
  },
  {
    id: 'f1_1950',
    category: 'epoca',
    label: "F1 Anni '50",
    subtitle: '350 CV · 8 Cil. Anteriore · 4 Marce · RWD · 710 kg',
    badge: 'GP 1954 · Zero Aero',
    specsNote: 'Motore anteriore, cambio 4 marce, ruote strette 165 mm e zero aiuti elettronici.',
    setup: makeGarageSetup(
      'f1_1950',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '50",
        engineType: 'petrol',
        cylinders: 8,
        gearCount: 4,
        powerHp: 350,
        tankCapacityL: 120,
        redlineRpmOverride: 7000,
        finalDriveMult: 0.96,
        enginePosition: 'front',
        drivetrain: 'RWD',
        differentialType: 'open',
        tireCompound: 'street',
        tireWidth: 'narrow',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.45,
          bodyHeightScale: 0.78,
          wheelbaseM: 2.32,
          groundClearanceM: 0.13,
          wheelDiameterM: 0.68,
          tireProfilePct: 70,
          tireSectionWidthMm: 165,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.40,
          hoodHeightM: 0.18,
          hoodLengthM: 1.46,
          cabinWidthRatio: 0.46,
          cabinHeightM: 0.42,
          cabinLengthM: 1.32,
          rearWidthRatio: 0.44,
          rearHeightM: 0.30,
          rearLengthM: 0.85,
          windshieldRake: 0.75,
          paintColor: '#dc2626',
        },
        suspension: {
          rideHeightM: 0.40,
          springStiffnessMult: 0.85,
          damperMult: 0.80,
          antiRollBarMult: 0.75,
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 270,
          brakeBiasFront: 0.62,
          autoBias: true,
          engineBrakingMult: 0.95,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      710
    ),
  },
  {
    id: 'f1_1960',
    category: 'epoca',
    label: "F1 Anni '60",
    subtitle: '400 CV · V8 Centrale · 4 Marce · RWD · Slick 205 mm',
    badge: 'GP 1967 · 4 Marce',
    specsNote: 'Motore centrale "sigaro", cambio 4 marce, carr. 1.55 m, passo 2.40 m, luce 100 mm.',
    setup: makeGarageSetup(
      'f1_1960',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '60",
        engineType: 'petrol',
        cylinders: 8,
        gearCount: 4,
        powerHp: 400,
        tankCapacityL: 110,
        redlineRpmOverride: 8800,
        finalDriveMult: 0.88,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.55,
          bodyHeightScale: 0.72,
          wheelbaseM: 2.40,
          groundClearanceM: 0.10,
          wheelDiameterM: 0.62,
          tireProfilePct: 55,
          tireSectionWidthMm: 205,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.38,
          cabinWidthRatio: 0.42,
          cabinHeightM: 0.38,
          cabinLengthM: 1.32,
          rearWidthRatio: 0.46,
          rearHeightM: 0.28,
          rearLengthM: 0.92,
          windshieldRake: 0.85,
          paintColor: '#15803d',
        },
        suspension: {
          rideHeightM: 0.36,
          springStiffnessMult: 1.05,
          damperMult: 0.95,
          antiRollBarMult: 0.95,
        },
        brakes: {
          brakeType: 'steel',
          discDiameterMm: 280,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.0,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      500
    ),
  },
  {
    id: 'f1_1970',
    category: 'epoca',
    label: "F1 Anni '70",
    subtitle: '495 CV · V12 Aspirato · 5 Marce · RWD · Slick 335 mm',
    badge: 'GP 1976 · 5 Marce',
    specsNote: 'Gomme posteriori larghissime 335 mm, cambio 5 marce, carr. 1.78 m, prime grandi ali.',
    setup: makeGarageSetup(
      'f1_1970',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '70",
        engineType: 'petrol',
        cylinders: 12,
        gearCount: 5,
        powerHp: 495,
        tankCapacityL: 130,
        redlineRpmOverride: 10500,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'high',
        dimensions: {
          trackWidthM: 1.78,
          bodyHeightScale: 0.70,
          wheelbaseM: 2.55,
          groundClearanceM: 0.065,
          wheelDiameterM: 0.64,
          tireProfilePct: 45,
          tireSectionWidthMm: 335,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.42,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.40,
          cabinLengthM: 1.38,
          rearWidthRatio: 0.48,
          rearHeightM: 0.30,
          rearLengthM: 0.96,
          windshieldRake: 0.88,
          paintColor: '#b91c1c',
        },
        suspension: {
          rideHeightM: 0.30,
          springStiffnessMult: 1.45,
          damperMult: 1.35,
          antiRollBarMult: 1.50,
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 300,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.05,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      585
    ),
  },
  {
    id: 'f1_1980_turbo',
    category: 'epoca',
    label: "F1 Anni '80 (Era Turbo)",
    subtitle: '950 CV · 4 Cil. Turbo (Lag!) · 6 Marce · RWD · 345 mm',
    badge: 'Turbo 1986 · 6 Marce',
    specsNote: 'Forte turbo lag seguita da spinta brutale, cambio 6 marce, Aero Estremo, luce 45 mm.',
    setup: makeGarageSetup(
      'f1_1980_turbo',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '80 Turbo",
        engineType: 'petrol_turbo',
        cylinders: 4,
        gearCount: 6,
        powerHp: 950,
        tankCapacityL: 140,
        redlineRpmOverride: 11500,
        finalDriveMult: 0.90,
        turboLagMult: 1.85,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'extreme',
        dimensions: {
          trackWidthM: 1.85,
          bodyHeightScale: 0.70,
          wheelbaseM: 2.75,
          groundClearanceM: 0.045,
          wheelDiameterM: 0.64,
          tireProfilePct: 40,
          tireSectionWidthMm: 345,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.48,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.40,
          cabinLengthM: 1.42,
          rearWidthRatio: 0.48,
          rearHeightM: 0.32,
          rearLengthM: 1.02,
          windshieldRake: 0.90,
          paintColor: '#0f172a',
        },
        suspension: {
          rideHeightM: 0.27,
          springStiffnessMult: 2.05,
          damperMult: 1.80,
          antiRollBarMult: 2.10,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 330,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.15,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      540
    ),
  },
  {
    id: 'f1_1990_v10',
    category: 'epoca',
    label: "F1 Anni '90 (Era V10)",
    subtitle: '760 CV · V10/V12 Aspirato · 7 Marce · RWD · Aero Estremo',
    badge: 'GP 1995 · 7 Marce',
    specsNote: 'Carr. 1.78 m, passo 2.95 m, cambio 7 marce, luce 35 mm, Slick 335 mm e zero controlli.',
    setup: makeGarageSetup(
      'f1_1990_v10',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '90 V10",
        engineType: 'petrol',
        cylinders: 12,
        gearCount: 7,
        powerHp: 760,
        tankCapacityL: 120,
        redlineRpmOverride: 16500,
        finalDriveMult: 1.02,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'extreme',
        dimensions: {
          trackWidthM: 1.78,
          bodyHeightScale: 0.70,
          wheelbaseM: 2.95,
          groundClearanceM: 0.035,
          wheelDiameterM: 0.66,
          tireProfilePct: 35,
          tireSectionWidthMm: 335,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.54,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.40,
          cabinLengthM: 1.48,
          rearWidthRatio: 0.48,
          rearHeightM: 0.32,
          rearLengthM: 1.05,
          windshieldRake: 0.92,
          paintColor: '#2563eb',
        },
        suspension: {
          rideHeightM: 0.25,
          springStiffnessMult: 2.15,
          damperMult: 1.95,
          antiRollBarMult: 2.20,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 350,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      595
    ),
  },
  {
    id: 'f1_2000_v10',
    category: 'epoca',
    label: "F1 Anni '00 (V10 20k RPM)",
    subtitle: '920 CV · 20.000 RPM · 7 Marce · RWD · Aero Formula',
    badge: 'V10 2004 · 7 Marce',
    specsNote: 'Carr. 1.62 m, passo 3.10 m, cambio 7 marce, oltre 900 CV aspirati a 20.000 giri!',
    setup: makeGarageSetup(
      'f1_2000_v10',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 '00 V10 20k",
        engineType: 'petrol',
        cylinders: 12,
        gearCount: 7,
        powerHp: 920,
        tankCapacityL: 110,
        redlineRpmOverride: 20000,
        finalDriveMult: 0.99,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'formula',
        dimensions: {
          trackWidthM: 1.62,
          bodyHeightScale: 0.70,
          wheelbaseM: 3.10,
          groundClearanceM: 0.025,
          wheelDiameterM: 0.66,
          tireProfilePct: 32,
          tireSectionWidthMm: 325,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.58,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.40,
          cabinLengthM: 1.50,
          rearWidthRatio: 0.48,
          rearHeightM: 0.33,
          rearLengthM: 1.08,
          windshieldRake: 0.92,
          paintColor: '#dc2626',
        },
        suspension: {
          rideHeightM: 0.24,
          springStiffnessMult: 2.35,
          damperMult: 2.10,
          antiRollBarMult: 2.40,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 360,
          brakeBiasFront: 0.57,
          autoBias: true,
          engineBrakingMult: 1.35,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      605
    ),
  },

  // ================= 4. PROTOTIPI (4 VEICOLI) =================
  {
    id: 'f1_2010_hybrid',
    category: 'prototipi',
    label: "F1 Anni '10 (Ibrida)",
    subtitle: '950 CV · V6 Turbo · 8 Marce · RWD · 715 kg',
    badge: 'F1 Ibrida · 8 Marce',
    specsNote: 'Passo lungo 3.52 m, cambio 8 marce, carr. 1.78 m, luce 22 mm, zero aiuti elettronici.',
    setup: makeGarageSetup(
      'f1_2010_hybrid',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '10 Ibrida",
        engineType: 'petrol_turbo',
        cylinders: 6,
        gearCount: 8,
        powerHp: 950,
        tankCapacityL: 105,
        redlineRpmOverride: 15000,
        finalDriveMult: 1.04,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'formula',
        dimensions: {
          trackWidthM: 1.78,
          bodyHeightScale: 0.72,
          wheelbaseM: 3.52,
          groundClearanceM: 0.022,
          wheelDiameterM: 0.67,
          tireProfilePct: 30,
          tireSectionWidthMm: 345,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.62,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.42,
          cabinLengthM: 1.54,
          rearWidthRatio: 0.48,
          rearHeightM: 0.34,
          rearLengthM: 1.12,
          windshieldRake: 0.92,
          paintColor: '#94a3b8',
        },
        suspension: {
          rideHeightM: 0.24,
          springStiffnessMult: 2.35,
          damperMult: 2.15,
          antiRollBarMult: 2.40,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 380,
          brakeBiasFront: 0.57,
          autoBias: true,
          engineBrakingMult: 1.35,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      715
    ),
  },
  {
    id: 'formula_uno_gp',
    category: 'prototipi',
    label: "F1 Anni '20 (Ground Effect)",
    subtitle: '1.020 CV · V6 Turbo · 8 Marce · RWD · 798 kg',
    badge: 'Ground Effect · 8 Marce',
    specsNote: 'Passo 3.60 m, cambio 8 marce, carr. 1.82 m, effetto suolo e zero aiuti elettronici.',
    setup: makeGarageSetup(
      'formula_uno_gp',
      'sportiva',
      {
        presetId: 'custom',
        customName: "F1 Anni '20 Ground Effect",
        engineType: 'petrol_turbo',
        cylinders: 6,
        gearCount: 8,
        powerHp: 1020,
        tankCapacityL: 110,
        redlineRpmOverride: 15000,
        finalDriveMult: 1.09,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        tireWidth: 'wide',
        aeroLevel: 'formula',
        dimensions: {
          trackWidthM: 1.82,
          bodyHeightScale: 0.72,
          wheelbaseM: 3.60,
          groundClearanceM: 0.02,
          wheelDiameterM: 0.72,
          tireProfilePct: 26,
          tireSectionWidthMm: 345,
        },
        bodyShape: {
          bodyVariant: 'formula',
          hoodWidthRatio: 0.36,
          hoodHeightM: 0.14,
          hoodLengthM: 1.65,
          cabinWidthRatio: 0.44,
          cabinHeightM: 0.42,
          cabinLengthM: 1.55,
          rearWidthRatio: 0.48,
          rearHeightM: 0.34,
          rearLengthM: 1.15,
          windshieldRake: 0.92,
          paintColor: '#e11d48',
        },
        suspension: {
          rideHeightM: 0.24,
          springStiffnessMult: 2.45,
          damperMult: 2.20,
          antiRollBarMult: 2.45,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 390,
          brakeBiasFront: 0.57,
          autoBias: true,
          engineBrakingMult: 1.35,
        },
        aids: { abs: false, tcs: false, esp: false },
      },
      798
    ),
  },
  {
    id: 'auto_gt3',
    category: 'prototipi',
    label: 'Auto GT3',
    subtitle: '560 CV · V8 · 6 Marce · RWD · 1.280 kg · ABS+TCS',
    badge: 'GT3 · 6 Marce',
    specsNote: 'Carr. 1.80 m, passo 2.70 m, sequenziale 6 marce, Aero Estremo e controlli corsa.',
    setup: makeGarageSetup(
      'auto_gt3',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Auto GT3',
        engineType: 'petrol',
        cylinders: 8,
        gearCount: 6,
        powerHp: 560,
        tankCapacityL: 95,
        finalDriveMult: 1.19,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        tireWidth: 'wide',
        aeroLevel: 'extreme',
        dimensions: {
          trackWidthM: 1.80,
          bodyHeightScale: 0.84,
          wheelbaseM: 2.70,
          groundClearanceM: 0.07,
          wheelDiameterM: 0.68,
          tireProfilePct: 30,
          tireSectionWidthMm: 305,
        },
        bodyShape: {
          bodyVariant: 'prototype',
          hoodWidthRatio: 0.95,
          hoodHeightM: 0.20,
          hoodLengthM: 1.32,
          cabinWidthRatio: 0.78,
          cabinHeightM: 0.48,
          cabinLengthM: 1.50,
          rearWidthRatio: 0.96,
          rearHeightM: 0.26,
          rearLengthM: 1.02,
          windshieldRake: 0.90,
          paintColor: '#2563eb',
        },
        suspension: {
          rideHeightM: 0.31,
          springStiffnessMult: 1.85,
          damperMult: 1.65,
          antiRollBarMult: 1.95,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 390,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.15,
        },
        aids: { abs: true, tcs: true, esp: false },
      },
      1280
    ),
  },
  {
    id: 'lemans_hypercar_lmh',
    category: 'prototipi',
    label: 'Le Mans Hypercar (LMH)',
    subtitle: '680 CV · V6 Turbo · 7 Marce · AWD · 1.030 kg',
    badge: 'LMH · 7 Marce',
    specsNote: 'Carr. 1.82 m, passo 3.15 m, sequenziale 7 marce, TCS attivo (no ABS da regolamento).',
    setup: makeGarageSetup(
      'lemans_hypercar_lmh',
      'sportiva',
      {
        presetId: 'custom',
        customName: 'Le Mans Hypercar LMH',
        engineType: 'petrol_turbo',
        cylinders: 6,
        gearCount: 7,
        powerHp: 680,
        tankCapacityL: 90,
        finalDriveMult: 0.96,
        enginePosition: 'mid',
        drivetrain: 'AWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        tireWidth: 'wide',
        aeroLevel: 'formula',
        dimensions: {
          trackWidthM: 1.82,
          bodyHeightScale: 0.78,
          wheelbaseM: 3.15,
          groundClearanceM: 0.045,
          wheelDiameterM: 0.70,
          tireProfilePct: 28,
          tireSectionWidthMm: 325,
        },
        bodyShape: {
          bodyVariant: 'prototype',
          hoodWidthRatio: 0.96,
          hoodHeightM: 0.16,
          hoodLengthM: 1.46,
          cabinWidthRatio: 0.62,
          cabinHeightM: 0.42,
          cabinLengthM: 1.58,
          rearWidthRatio: 0.98,
          rearHeightM: 0.24,
          rearLengthM: 1.18,
          windshieldRake: 0.96,
          paintColor: '#dc2626',
        },
        suspension: {
          rideHeightM: 0.28,
          springStiffnessMult: 2.15,
          damperMult: 1.95,
          antiRollBarMult: 2.25,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 400,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
        aids: { abs: false, tcs: true, esp: false },
      },
      1030
    ),
  },

  // ================= 5. ESPERIMENTI (4 VEICOLI) =================
  {
    id: 'exp_minicar_v8_drift',
    category: 'esperimenti',
    label: 'Minicar V8 Drift',
    subtitle: '350 CV V8 · Carrozzeria Minicar · RWD · ~680 kg',
    badge: 'Swap V8 · Drift',
    specsNote: 'Passo cortissimo, trazione posteriore, Slick 245 mm e zero controlli elettronici.',
    setup: makeGarageSetup(
      'exp_minicar_v8_drift',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Minicar V8 Drift',
        engineType: 'petrol',
        cylinders: 8,
        gearCount: 6,
        powerHp: 350,
        tankCapacityL: 40,
        enginePosition: 'front',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 1.38,
          bodyHeightScale: 1.02,
          wheelbaseM: 1.75,
          groundClearanceM: 0.11,
          wheelDiameterM: 0.54,
          tireProfilePct: 38,
          tireSectionWidthMm: 245,
        },
        bodyShape: {
          bodyVariant: 'monovolume',
          hoodWidthRatio: 0.92,
          hoodHeightM: 0.14,
          hoodLengthM: 0.34,
          cabinWidthRatio: 0.94,
          cabinHeightM: 0.80,
          cabinLengthM: 1.48,
          rearWidthRatio: 0.94,
          rearHeightM: 0.62,
          rearLengthM: 0.34,
          windshieldRake: 0.30,
          paintColor: '#e11d48',
        },
        suspension: {
          rideHeightM: 0.38,
          springStiffnessMult: 1.45,
          damperMult: 1.30,
          antiRollBarMult: 1.50,
        },
        brakes: {
          brakeType: 'vented_sport',
          discDiameterMm: 310,
          brakeBiasFront: 0.60,
          autoBias: true,
          engineBrakingMult: 1.15,
        },
        aids: { abs: true, tcs: false, esp: false },
      },
      680
    ),
  },
  {
    id: 'exp_multipla_time_attack',
    category: 'esperimenti',
    label: 'Multipla Time-Attack',
    subtitle: '420 CV Turbo · AWD · 1.180 kg · Slick 275 mm · Aero Estremo',
    badge: 'Time Attack · AWD',
    specsNote: 'Carrozzeria Multipla alleggerita con alettone Estremo e assetto da circuito.',
    setup: makeGarageSetup(
      'exp_multipla_time_attack',
      'utilitaria',
      {
        presetId: 'custom',
        customName: 'Multipla Time-Attack',
        engineType: 'petrol_turbo',
        cylinders: 4,
        gearCount: 6,
        powerHp: 420,
        tankCapacityL: 55,
        enginePosition: 'front',
        drivetrain: 'AWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        tireWidth: 'wide',
        aeroLevel: 'extreme',
        dimensions: {
          trackWidthM: 1.78,
          bodyHeightScale: 1.12,
          wheelbaseM: 2.67,
          groundClearanceM: 0.08,
          wheelDiameterM: 0.66,
          tireProfilePct: 32,
          tireSectionWidthMm: 275,
        },
        bodyShape: {
          bodyVariant: 'monovolume',
          hoodWidthRatio: 1.06,
          hoodHeightM: 0.24,
          hoodLengthM: 0.72,
          cabinWidthRatio: 1.06,
          cabinHeightM: 0.84,
          cabinLengthM: 2.15,
          rearWidthRatio: 1.04,
          rearHeightM: 0.72,
          rearLengthM: 0.56,
          windshieldRake: 0.36,
          paintColor: '#eab308',
        },
        suspension: {
          rideHeightM: 0.32,
          springStiffnessMult: 1.85,
          damperMult: 1.70,
          antiRollBarMult: 2.05,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 380,
          brakeBiasFront: 0.59,
          autoBias: true,
          engineBrakingMult: 1.2,
        },
      },
      1180
    ),
  },
  {
    id: 'exp_camper_circuito',
    category: 'esperimenti',
    label: 'Camper da Circuito 600 CV',
    subtitle: '600 CV V8 · RWD · Camper Ribassato · Aero Alto',
    badge: '600 CV · Track Van',
    specsNote: 'Baricentro irrigidito con barre antirollio 2.2×, freni carboceramici e Slick.',
    setup: makeGarageSetup(
      'exp_camper_circuito',
      'furgone',
      {
        presetId: 'custom',
        customName: 'Camper Circuito 600 CV',
        engineType: 'petrol',
        cylinders: 8,
        gearCount: 6,
        powerHp: 600,
        tankCapacityL: 90,
        finalDriveMult: 0.74,
        enginePosition: 'mid',
        drivetrain: 'RWD',
        differentialType: 'lsd',
        tireCompound: 'slick',
        tireWidth: 'wide',
        aeroLevel: 'high',
        dimensions: {
          trackWidthM: 1.98,
          bodyHeightScale: 1.50,
          wheelbaseM: 3.55,
          groundClearanceM: 0.09,
          wheelDiameterM: 0.74,
          tireProfilePct: 36,
          tireSectionWidthMm: 295,
        },
        bodyShape: {
          bodyVariant: 'camper_van',
          hoodWidthRatio: 0.94,
          hoodHeightM: 0.24,
          hoodLengthM: 0.42,
          cabinWidthRatio: 0.98,
          cabinHeightM: 1.18,
          cabinLengthM: 1.42,
          rearWidthRatio: 1.0,
          rearHeightM: 1.24,
          rearLengthM: 2.45,
          windshieldRake: 0.26,
          paintColor: '#2563eb',
        },
        suspension: {
          rideHeightM: 0.36,
          springStiffnessMult: 1.85,
          damperMult: 1.65,
          antiRollBarMult: 2.20,
        },
        brakes: {
          brakeType: 'carbon_ceramic',
          discDiameterMm: 410,
          brakeBiasFront: 0.58,
          autoBias: true,
          engineBrakingMult: 1.2,
        },
      },
      2450
    ),
  },
  {
    id: 'exp_camion_dakar',
    category: 'esperimenti',
    label: 'Camion Dakar 4×4',
    subtitle: '850 CV Diesel Turbo · AWD Bloccato 100% · Ø 1.05 m',
    badge: 'Dakar · Luce 45 cm',
    specsNote: '2 assi rialzati a 450 mm da terra, differenziale bloccato e gomme tassellate giganti.',
    setup: makeGarageSetup(
      'exp_camion_dakar',
      'camion',
      {
        presetId: 'custom',
        customName: 'Camion Dakar 4×4',
        axleCount: 2,
        engineType: 'diesel',
        cylinders: 8,
        gearCount: 8,
        powerHp: 850,
        tankCapacityL: 240,
        finalDriveMult: 0.62,
        enginePosition: 'mid',
        drivetrain: 'AWD',
        differentialType: 'locked',
        tireCompound: 'offroad',
        tireWidth: 'wide',
        aeroLevel: 'none',
        dimensions: {
          trackWidthM: 2.12,
          bodyHeightScale: 1.70,
          wheelbaseM: 4.10,
          groundClearanceM: 0.45,
          wheelDiameterM: 1.05,
          tireProfilePct: 68,
          tireSectionWidthMm: 375,
        },
        bodyShape: {
          bodyVariant: 'standard',
          hoodWidthRatio: 0.96,
          hoodHeightM: 0.0,
          hoodLengthM: 0.0,
          cabinWidthRatio: 0.98,
          cabinHeightM: 1.25,
          cabinLengthM: 1.70,
          rearWidthRatio: 1.0,
          rearHeightM: 1.20,
          rearLengthM: 2.45,
          windshieldRake: 0.12,
          paintColor: '#ea580c',
        },
        suspension: {
          rideHeightM: 0.72,
          springStiffnessMult: 1.25,
          damperMult: 1.45,
          antiRollBarMult: 1.35,
        },
        brakes: {
          brakeType: 'air_heavy',
          discDiameterMm: 430,
          brakeBiasFront: 0.56,
          autoBias: true,
          engineBrakingMult: 1.25,
        },
      },
      4800
    ),
  },
];

export const CREATE_FROM_SCRATCH_BASE: VehicleSetup = createSetupFromBodyType('utilitaria', {
  presetId: 'custom',
  garagePresetId: 'scratch',
  customName: 'Progetto Da Zero',
  powerHp: 130,
  cylinders: 4,
  bodyShape: {
    ...VEHICLE_BODY_TEMPLATES.utilitaria.bodyShape,
    bodyVariant: 'standard',
    paintColor: '#38bdf8',
  },
});

export function getPresetBaselineForSetup(setup: VehicleSetup): VehicleSetup {
  if (setup.garagePresetId === 'scratch') {
    return {
      ...CREATE_FROM_SCRATCH_BASE,
      dimensions: { ...CREATE_FROM_SCRATCH_BASE.dimensions },
      bodyShape: { ...CREATE_FROM_SCRATCH_BASE.bodyShape },
      suspension: { ...CREATE_FROM_SCRATCH_BASE.suspension },
      brakes: { ...CREATE_FROM_SCRATCH_BASE.brakes },
      aids: { ...CREATE_FROM_SCRATCH_BASE.aids },
    };
  }
  const byGarageId = setup.garagePresetId
    ? GARAGE_CATALOG.find((g) => g.id === setup.garagePresetId)
    : undefined;
  if (byGarageId) {
    const s = byGarageId.setup;
    return {
      ...s,
      dimensions: { ...s.dimensions },
      bodyShape: { ...s.bodyShape },
      suspension: { ...s.suspension },
      brakes: { ...s.brakes },
      aids: { ...s.aids },
    };
  }
  const byPresetId =
    setup.presetId !== 'custom'
      ? VEHICLE_PRESETS.find((p) => p.id === setup.presetId)
      : undefined;
  if (byPresetId) {
    const s = byPresetId.setup;
    return {
      ...s,
      dimensions: { ...s.dimensions },
      bodyShape: { ...s.bodyShape },
      suspension: { ...s.suspension },
      brakes: { ...s.brakes },
      aids: { ...s.aids },
    };
  }
  return createSetupFromBodyType(setup.bodyType, {
    garagePresetId: setup.garagePresetId,
    customName: setup.customName,
  });
}

export interface TireCompoundProfile {
  label: string;
  shortLabel: string;
  gripBySurface: Record<SurfaceType, number>;
  slipPeakBySurface: Record<SurfaceType, number>;
  rollingResistanceMult: number;
  aquaplaningSensitivity: number;
}

export const TIRE_COMPOUND_PROFILES: Record<TireCompound, TireCompoundProfile> = {
  slick: {
    label: 'Slick / Sportive',
    shortLabel: 'Slick',
    gripBySurface: {
      dry_asphalt: 1.24,
      wet_asphalt: 0.58,
      dirt_mud: 0.68,
      gravel: 0.66,
      snow_ice: 0.28,
      grass: 0.85,
    },
    slipPeakBySurface: {
      dry_asphalt: 0.85,
      wet_asphalt: 0.80,
      dirt_mud: 0.95,
      gravel: 0.92,
      snow_ice: 0.78,
      grass: 0.90,
    },
    rollingResistanceMult: 0.95,
    aquaplaningSensitivity: 1.38,
  },
  street: {
    label: 'Stradali',
    shortLabel: 'Stradali',
    gripBySurface: {
      dry_asphalt: 1.0,
      wet_asphalt: 1.0,
      dirt_mud: 1.0,
      gravel: 1.0,
      snow_ice: 1.0,
      grass: 1.0,
    },
    slipPeakBySurface: {
      dry_asphalt: 1.0,
      wet_asphalt: 1.0,
      dirt_mud: 1.0,
      gravel: 1.0,
      snow_ice: 1.0,
      grass: 1.0,
    },
    rollingResistanceMult: 1.0,
    aquaplaningSensitivity: 1.0,
  },
  offroad: {
    label: 'Tassellate Off-Road',
    shortLabel: 'Off-Road',
    gripBySurface: {
      dry_asphalt: 0.85,
      wet_asphalt: 0.92,
      dirt_mud: 1.38,
      gravel: 1.34,
      snow_ice: 1.22,
      grass: 1.30,
    },
    slipPeakBySurface: {
      dry_asphalt: 1.18,
      wet_asphalt: 1.15,
      dirt_mud: 1.10,
      gravel: 1.14,
      snow_ice: 1.10,
      grass: 1.12,
    },
    rollingResistanceMult: 1.15,
    aquaplaningSensitivity: 0.72,
  },
  winter: {
    label: 'Invernali',
    shortLabel: 'Invernali',
    gripBySurface: {
      dry_asphalt: 0.91,
      wet_asphalt: 1.08,
      dirt_mud: 1.08,
      gravel: 1.12,
      snow_ice: 1.72,
      grass: 1.06,
    },
    slipPeakBySurface: {
      dry_asphalt: 1.08,
      wet_asphalt: 1.06,
      dirt_mud: 1.05,
      gravel: 1.08,
      snow_ice: 1.12,
      grass: 1.05,
    },
    rollingResistanceMult: 1.06,
    aquaplaningSensitivity: 0.82,
  },
};

export interface TireWidthProfile {
  label: string;
  visualScale: number;
  dryGripMult: number;
  aquaplaningStartOffsetKmh: number;
  aquaplaningSeverityMult: number;
  mudRollingMult: number;
}

export const TIRE_WIDTH_PROFILES: Record<TireWidth, TireWidthProfile> = {
  narrow: {
    label: 'Strette',
    visualScale: 0.78,
    dryGripMult: 0.94,
    aquaplaningStartOffsetKmh: +12,
    aquaplaningSeverityMult: 0.74,
    mudRollingMult: 0.76,
  },
  medium: {
    label: 'Medie',
    visualScale: 1.0,
    dryGripMult: 1.0,
    aquaplaningStartOffsetKmh: 0,
    aquaplaningSeverityMult: 1.0,
    mudRollingMult: 1.0,
  },
  wide: {
    label: 'Larghe',
    visualScale: 1.28,
    dryGripMult: 1.08,
    aquaplaningStartOffsetKmh: -13,
    aquaplaningSeverityMult: 1.25,
    mudRollingMult: 1.28,
  },
};

export interface SuspensionProfile {
  label: string;
  restLengthM: number;
  springMult: number;
  damperMult: number;
  arbMult: number;
}

export const SUSPENSION_PROFILES: Record<SuspensionSetup, SuspensionProfile> = {
  comfort: {
    label: 'Morbido / Alto',
    restLengthM: 0.53,
    springMult: 0.74,
    damperMult: 0.82,
    arbMult: 0.62,
  },
  street: {
    label: 'Stradale',
    restLengthM: 0.45,
    springMult: 1.0,
    damperMult: 1.0,
    arbMult: 1.0,
  },
  sport: {
    label: 'Rigido / Basso',
    restLengthM: 0.37,
    springMult: 1.48,
    damperMult: 1.32,
    arbMult: 1.62,
  },
};

export interface AeroProfile {
  label: string;
  dragAreaCdA: number;
  downforceFrontClA: number;
  downforceRearClA: number;
}

export const AERO_PROFILES: Record<AeroLevel, AeroProfile> = {
  none: {
    label: 'Nessuno',
    dragAreaCdA: 0.68,
    downforceFrontClA: 0.04,
    downforceRearClA: 0.05,
  },
  medium: {
    label: 'Medio',
    dragAreaCdA: 0.76,
    downforceFrontClA: 0.26,
    downforceRearClA: 0.40,
  },
  high: {
    label: 'Alto (Pista)',
    dragAreaCdA: 0.90,
    downforceFrontClA: 0.56,
    downforceRearClA: 0.92,
  },
  extreme: {
    label: 'Estremo (GT / LMP)',
    dragAreaCdA: 1.02,
    downforceFrontClA: 0.96,
    downforceRearClA: 1.54,
  },
  formula: {
    label: 'Formula (Effetto Suolo)',
    dragAreaCdA: 1.12,
    downforceFrontClA: 1.50,
    downforceRearClA: 2.30,
  },
};

export function computeStaticSuspensionGeometry(setup: VehicleSetup): {
  clearanceOffset: number;
  mountY: number;
  restLength: number;
  staticSag: number;
  wheelHubLocalY: number;
} {
  const engineSpec = ENGINE_SPECS[setup.engineType];
  const clearanceOffset = Math.max(-0.125, Math.min(0.36, setup.dimensions.groundClearanceM - 0.14));
  const mountY = -0.05 - engineSpec.cgHeightOffsetM - clearanceOffset * 0.75;
  const restLength = Math.max(
    0.20,
    Math.min(0.78, setup.suspension.rideHeightM + clearanceOffset * 0.15)
  );
  const staticSag = Math.min(
    restLength * 0.70,
    0.14 / Math.max(0.45, setup.suspension.springStiffnessMult)
  );
  const wheelHubLocalY = mountY - (restLength - staticSag);
  return { clearanceOffset, mountY, restLength, staticSag, wheelHubLocalY };
}

export interface VehicleEngineeringEstimate {
  frontWeightRatio: number;
  rearWeightRatio: number;
  wheelRadiusM: number;
  rimRadiusM: number;
  tireSidewallM: number;
  tireWidthM: number;
  effectiveCoGHeightM: number;
  rollCenterHeightM: number;
  rollMomentArmM: number;
  staticStabilityFactor: number; // SSF = trackWidth / (2 * CoG_height)
  effectiveCd: number;
  frontalAreaM2: number;
  dragAreaCdA: number;
  sideAreaM2: number;
  crosswindCpHeightY: number;
  totalLengthM: number;
  suggestedMassKg: number;
  massBreakdown: MassBreakdown;
  powerToWeightKgPerHp: number;
  estimatedTopSpeedKmh: number;
  recommendedBrakeBiasFront: number;
}

/**
 * Computes exact engineering specifications from mounted parts, chassis geometry,
 * powertrain, and aerodynamics: mass breakdown, weight distribution, CoG height,
 * Roll Center, Static Stability Factor (SSF), Cx, frontal area, and top speed.
 */
export function computeVehicleEngineeringEstimate(
  setup: VehicleSetup
): VehicleEngineeringEstimate {
  const dim = setup.dimensions;
  const shape = setup.bodyShape;
  const variant = shape.bodyVariant ?? 'standard';
  const tpl = VEHICLE_BODY_TEMPLATES[setup.bodyType];
  const engine = ENGINE_SPECS[setup.engineType];

  const massBreakdown = computeVehicleMassBreakdown(setup);
  const wheelRadiusM = Math.max(0.18, Math.min(0.60, dim.wheelDiameterM * 0.5));
  const sidewallRatio = Math.max(0.18, Math.min(0.72, (dim.tireProfilePct / 100) * 0.72));
  const rimRadiusM = Math.max(0.10, wheelRadiusM * (1 - sidewallRatio));
  const tireSidewallM = wheelRadiusM - rimRadiusM;
  const tireWidthM = Math.max(0.115, Math.min(0.44, dim.tireSectionWidthMm / 1000));

  // 1. Exact Weight Distribution from Engine Position, Engine Type (Diesel/EV), Drivetrain, & Body Shell
  let basePosFrontBias = 0.58; // Anteriore ~58/42
  if (setup.enginePosition === 'mid') basePosFrontBias = 0.47; // Centrale ~47/53
  else if (setup.enginePosition === 'rear') basePosFrontBias = 0.39; // Posteriore ~39/61

  if (setup.engineType === 'electric') {
    // Heavy low floor battery pulls vehicle close to balanced 50/50
    basePosFrontBias = basePosFrontBias * 0.45 + 0.50 * 0.55;
  } else {
    const cylBias = (CYLINDER_SPECS[setup.cylinders ?? 4] ?? CYLINDER_SPECS[4]).biasShift;
    const totalEngBias = engine.engineMassBiasShift + cylBias;
    if (setup.enginePosition === 'front') basePosFrontBias += totalEngBias;
    else if (setup.enginePosition === 'rear') basePosFrontBias -= totalEngBias;
  }

  // AWD shifts slightly toward center; multi-axle tandem rear shifts slightly rearward unless heavy cab
  if (setup.drivetrain === 'AWD') {
    basePosFrontBias = basePosFrontBias * 0.88 + 0.50 * 0.12;
  }

  // Upper body shell volume bias
  const hoodWeight =
    Math.max(0, shape.hoodLengthM) *
    Math.max(0.08, shape.hoodHeightM) *
    shape.hoodWidthRatio *
    140;
  const cabinWeight =
    shape.cabinLengthM * Math.max(0.32, shape.cabinHeightM) * shape.cabinWidthRatio * 120;
  const rearWeight =
    Math.max(0, shape.rearLengthM) *
    Math.max(0.12, shape.rearHeightM) *
    shape.rearWidthRatio *
    115 +
    (setup.payloadKg || 0) * 0.35;
  const totalVolWeight = Math.max(100, hoodWeight + cabinWeight + rearWeight);
  const bodyGeomFrontRatio =
    (hoodWeight * 0.86 + cabinWeight * 0.53 + rearWeight * 0.18) / totalVolWeight;

  const flatNoseShift = shape.hoodLengthM < 0.15 ? 0.025 : 0;
  const rawFrontRatio = basePosFrontBias * 0.78 + bodyGeomFrontRatio * 0.22 + flatNoseShift;
  const frontWeightRatio = Math.max(0.35, Math.min(0.66, rawFrontRatio));
  const rearWeightRatio = 1 - frontWeightRatio;

  // 2. Realistic CoG Height: low heavy chassis/axles/engine/battery + body shell & cargo height
  const bodyMassShare =
    (massBreakdown.bodyShellMassKg + massBreakdown.payloadKg * 0.85) /
    Math.max(400, massBreakdown.totalMassKg);
  const effectiveUpperShare = Math.max(0.16, Math.min(0.62, bodyMassShare * 1.45));
  const lowerMassRatio = 1 - effectiveUpperShare;

  const lowerAssemblyHeightM =
    dim.groundClearanceM +
    wheelRadiusM * 0.42 +
    Math.max(0, setup.suspension.rideHeightM - 0.42) * 0.24 +
    engine.cgHeightOffsetM;

  const upperBodyCentroidM =
    dim.groundClearanceM +
    (variant === 'formula' ? 0.22 : 0.42) +
    (shape.cabinHeightM * 0.40 + shape.rearHeightM * 0.28) * (0.45 + 0.55 * dim.bodyHeightScale);

  const rawCoGHeight =
    lowerAssemblyHeightM * lowerMassRatio + upperBodyCentroidM * effectiveUpperShare;
  const effectiveCoGHeightM = Math.max(0.24, Math.min(1.12, rawCoGHeight));

  // Roll Center height from suspension kinematics & class (controls lean amplitude & prevents false tipping)
  const rollCenterHeightM = Math.max(
    0.08,
    Math.min(
      effectiveCoGHeightM * 0.44,
      tpl.rollCenterBaseM + Math.max(-0.04, dim.groundClearanceM - 0.16) * 0.35
    )
  );
  const rollMomentArmM = Math.max(0.14, effectiveCoGHeightM - rollCenterHeightM);

  // Static Stability Factor (SSF = half-track / CoG height = T / (2 * h))
  const staticStabilityFactor = dim.trackWidthM / (2 * effectiveCoGHeightM);

  // 3. Complete Aerodynamics: Exact Cx, Realistic Outer Body Frontal Area A = OuterWidth * PeakHeight * shapeFactor, and CdA
  const outerBodyWidth = Math.max(
    dim.trackWidthM * 1.13,
    dim.trackWidthM * Math.max(shape.hoodWidthRatio, shape.cabinWidthRatio, shape.rearWidthRatio) + 0.16
  );
  const effectiveClassBodyHeight =
    dim.groundClearanceM +
    (variant === 'formula' ? 0.34 : 0.58) +
    Math.max(shape.cabinHeightM, shape.rearHeightM) * (0.72 + 0.36 * dim.bodyHeightScale);
  const variantFrontalMult = variant === 'formula' ? 0.76 : variant === 'prototype' ? 0.88 : 1.0;
  const frontalAreaM2 = Math.max(
    1.15,
    outerBodyWidth * Math.max(0.88, effectiveClassBodyHeight) * tpl.frontalShapeFactor * variantFrontalMult
  );

  // Cx driven by body class & aero wings
  const rakeCdDelta = (tpl.bodyShape.windshieldRake - shape.windshieldRake) * 0.09;
  const evFlushAeroBonus = setup.engineType === 'electric' ? -0.03 : 0;
  const aeroWingCdDelta =
    setup.aeroLevel === 'formula'
      ? 0.28
      : setup.aeroLevel === 'extreme'
        ? 0.14
        : setup.aeroLevel === 'high'
          ? 0.075
          : setup.aeroLevel === 'medium'
            ? 0.025
            : 0;
  const effectiveCd = Math.max(
    0.22,
    Math.min(0.98, tpl.baseDragCd + rakeCdDelta + evFlushAeroBonus + aeroWingCdDelta)
  );
  const dragAreaCdA = frontalAreaM2 * effectiveCd;

  const totalLengthM = Math.max(
    dim.wheelbaseM + 0.65,
    Math.max(0, shape.hoodLengthM) + shape.cabinLengthM + Math.max(0.15, shape.rearLengthM)
  );
  // Crosswind lateral sail area (~ Wheelbase/Length * Total Side Height)
  const avgSideHeightM =
    (variant === 'formula' ? 0.32 : 0.45) +
    (shape.cabinHeightM * 0.48 + shape.rearHeightM * 0.52) * (0.55 + 0.45 * dim.bodyHeightScale);
  const sideAreaM2 = Math.max(1.6, totalLengthM * avgSideHeightM * 0.80);

  // Center of pressure above CoG for crosswind roll moment
  const crosswindCpHeightY = Math.max(
    0.18,
    Math.min(0.75, avgSideHeightM * 0.55 + dim.groundClearanceM - effectiveCoGHeightM)
  );

  // 4. Power-to-weight & Estimated Top Speed (Power_wheel = (F_aero + F_roll) * v)
  const actualMassKg = Math.max(420, setup.massKg || massBreakdown.totalMassKg);
  const powerToWeightKgPerHp = actualMassKg / Math.max(1, setup.powerHp);
  const wheelPowerW = setup.powerHp * 735.5 * 0.90; // drivetrain efficiency
  const rho = 1.204;
  const rollingN = actualMassKg * 9.81 * 0.015;
  // Solve 0.5*rho*CdA*v^3 + rollingN*v = wheelPowerW via bisection
  let vLow = 5;
  let vHigh = 130;
  for (let i = 0; i < 20; i++) {
    const vMid = 0.5 * (vLow + vHigh);
    const reqP = 0.5 * rho * dragAreaCdA * vMid * vMid * vMid + rollingN * vMid;
    if (reqP < wheelPowerW) vLow = vMid;
    else vHigh = vMid;
  }
  const aeroTopSpeedKmh = Math.round(vLow * 3.6);
  // Respect gearing rev-limit cap & optional quadricycle/electronic speed limiter
  const pt = resolveEffectivePowertrain(setup);
  const topGearIdx = resolveGearCount(setup);
  const gearRatios = getGearRatiosForSetup(setup);
  const topGearRatio = Math.abs(gearRatios[topGearIdx] ?? gearRatios[1]);
  const maxWheelOmega =
    ((pt.redlineRpm * 2 * Math.PI) / 60) / (topGearRatio * pt.effectiveFinalDrive);
  const gearingTopSpeedKmh = Math.round(maxWheelOmega * wheelRadiusM * 3.6);
  const uncappedTopSpeedKmh = Math.min(aeroTopSpeedKmh, gearingTopSpeedKmh);
  const estimatedTopSpeedKmh = pt.topSpeedCapKmh
    ? Math.min(uncappedTopSpeedKmh, Math.round(pt.topSpeedCapKmh))
    : uncappedTopSpeedKmh;

  // Coherent weight-based brake bias (front transfers extra load under braking!)
  const recommendedBrakeBiasFront = Math.max(
    0.50,
    Math.min(0.74, frontWeightRatio + 0.09)
  );

  return {
    frontWeightRatio,
    rearWeightRatio,
    wheelRadiusM,
    rimRadiusM,
    tireSidewallM,
    tireWidthM,
    effectiveCoGHeightM,
    rollCenterHeightM,
    rollMomentArmM,
    staticStabilityFactor,
    effectiveCd,
    frontalAreaM2,
    dragAreaCdA,
    sideAreaM2,
    crosswindCpHeightY,
    totalLengthM,
    suggestedMassKg: massBreakdown.totalMassKg,
    massBreakdown,
    powerToWeightKgPerHp,
    estimatedTopSpeedKmh,
    recommendedBrakeBiasFront,
  };
}

export type AllWheelId = 'FL' | 'FR' | 'F2L' | 'F2R' | 'RL' | 'RR' | 'R2L' | 'R2R';

export interface AxleWheelLayoutSlot {
  id: AllWheelId;
  label: string;
  axleIndex: number;
  isFront: boolean;
  isLeft: boolean;
  mountZ: number;
  steerRatio: number; // 1.0 = primary front steer, 0.55 = secondary front steer, 0 = non-steered
  driveShare: number;
  brakeBiasShare: number; // share of total axle brake pressure across side+axle
}

export function getAxleWheelLayoutForSetup(setup: VehicleSetup): {
  slots: AxleWheelLayoutSlot[];
  frontZ: number;
  rearZ: number;
  wheelbaseM: number;
  frontWeightRatio: number;
} {
  const est = computeVehicleEngineeringEstimate(setup);
  const wheelbaseM = Math.max(1.65, Math.min(5.20, setup.dimensions.wheelbaseM));
  const frontDist = wheelbaseM * (1 - est.frontWeightRatio);
  const rearDist = wheelbaseM * est.frontWeightRatio;
  const frontZ = -frontDist;
  const rearZ = rearDist;

  const axleCount: AxleCount = setup.axleCount ?? 2;
  const wheelR = est.wheelRadiusM;
  const tandemSpacing = Math.min(wheelbaseM * 0.42, Math.max(wheelR * 2.35, 1.05));

  interface RawAxle {
    axleIndex: number;
    isFront: boolean;
    z: number;
    steerRatio: number;
    leftId: AllWheelId;
    rightId: AllWheelId;
    leftLabel: string;
    rightLabel: string;
  }

  const axles: RawAxle[] = [];
  if (axleCount === 2) {
    axles.push(
      { axleIndex: 0, isFront: true, z: frontZ, steerRatio: 1.0, leftId: 'FL', rightId: 'FR', leftLabel: 'Ant. Sx', rightLabel: 'Ant. Dx' },
      { axleIndex: 1, isFront: false, z: rearZ, steerRatio: 0.0, leftId: 'RL', rightId: 'RR', leftLabel: 'Post. Sx', rightLabel: 'Post. Dx' }
    );
  } else if (axleCount === 3) {
    // 1 Front steered axle + 2 Rear tandem axles
    axles.push(
      { axleIndex: 0, isFront: true, z: frontZ, steerRatio: 1.0, leftId: 'FL', rightId: 'FR', leftLabel: 'Ant. Sx', rightLabel: 'Ant. Dx' },
      { axleIndex: 1, isFront: false, z: rearZ - tandemSpacing * 0.55, steerRatio: 0.0, leftId: 'RL', rightId: 'RR', leftLabel: 'Post.1 Sx', rightLabel: 'Post.1 Dx' },
      { axleIndex: 2, isFront: false, z: rearZ + tandemSpacing * 0.45, steerRatio: 0.0, leftId: 'R2L', rightId: 'R2R', leftLabel: 'Post.2 Sx', rightLabel: 'Post.2 Dx' }
    );
  } else {
    // 4-axle 8x4: 2 Front steered axles + 2 Rear tandem axles
    axles.push(
      { axleIndex: 0, isFront: true, z: frontZ, steerRatio: 1.0, leftId: 'FL', rightId: 'FR', leftLabel: 'Ant.1 Sx', rightLabel: 'Ant.1 Dx' },
      { axleIndex: 1, isFront: true, z: frontZ + tandemSpacing * 0.95, steerRatio: 0.58, leftId: 'F2L', rightId: 'F2R', leftLabel: 'Ant.2 Sx', rightLabel: 'Ant.2 Dx' },
      { axleIndex: 2, isFront: false, z: rearZ - tandemSpacing * 0.55, steerRatio: 0.0, leftId: 'RL', rightId: 'RR', leftLabel: 'Post.1 Sx', rightLabel: 'Post.1 Dx' },
      { axleIndex: 3, isFront: false, z: rearZ + tandemSpacing * 0.45, steerRatio: 0.0, leftId: 'R2L', rightId: 'R2R', leftLabel: 'Post.2 Sx', rightLabel: 'Post.2 Dx' }
    );
  }

  const frontAxles = axles.filter((a) => a.isFront);
  const rearAxles = axles.filter((a) => !a.isFront);

  const frontBias = Math.max(0.42, Math.min(0.80, setup.brakes?.brakeBiasFront ?? est.recommendedBrakeBiasFront));
  const rearBias = 1 - frontBias;

  const slots: AxleWheelLayoutSlot[] = [];
  for (const ax of axles) {
    let axleDriveShare = 0;
    if (setup.drivetrain === 'FWD') {
      axleDriveShare = ax.isFront ? 1 / frontAxles.length : 0;
    } else if (setup.drivetrain === 'RWD') {
      axleDriveShare = !ax.isFront ? 1 / rearAxles.length : 0;
    } else {
      // AWD: 45% front group, 55% rear group
      axleDriveShare = ax.isFront ? 0.45 / frontAxles.length : 0.55 / rearAxles.length;
    }

    const axleBrakeShare = ax.isFront
      ? frontBias / frontAxles.length
      : rearBias / rearAxles.length;

    slots.push({
      id: ax.leftId,
      label: ax.leftLabel,
      axleIndex: ax.axleIndex,
      isFront: ax.isFront,
      isLeft: true,
      mountZ: ax.z,
      steerRatio: ax.steerRatio,
      driveShare: axleDriveShare * 0.5,
      brakeBiasShare: axleBrakeShare,
    });
    slots.push({
      id: ax.rightId,
      label: ax.rightLabel,
      axleIndex: ax.axleIndex,
      isFront: ax.isFront,
      isLeft: false,
      mountZ: ax.z,
      steerRatio: ax.steerRatio,
      driveShare: axleDriveShare * 0.5,
      brakeBiasShare: axleBrakeShare,
    });
  }

  return {
    slots,
    frontZ,
    rearZ,
    wheelbaseM,
    frontWeightRatio: est.frontWeightRatio,
  };
}

/**
 * Returns longitudinal mount Z offset relative to CoG for front and rear axles.
 */
export function getAxlePositionsForSetup(setup: VehicleSetup): {
  frontZ: number;
  rearZ: number;
  wheelbaseM: number;
  frontWeightRatio: number;
} {
  const layout = getAxleWheelLayoutForSetup(setup);
  return {
    frontZ: layout.frontZ,
    rearZ: layout.rearZ,
    wheelbaseM: layout.wheelbaseM,
    frontWeightRatio: layout.frontWeightRatio,
  };
}

/** Backward-compatible helper used by tests */
export function getAxlePositionsForEngine(
  enginePosition: EnginePosition,
  engineType: EngineType
): { frontZ: number; rearZ: number; frontWeightRatio: number } {
  const tempSetup = createSetupFromBodyType('utilitaria', {
    enginePosition,
    engineType,
  });
  const res = getAxlePositionsForSetup(tempSetup);
  return {
    frontZ: res.frontZ,
    rearZ: res.rearZ,
    frontWeightRatio: res.frontWeightRatio,
  };
}

export function getDrivetrainShares(drivetrain: DrivetrainType): {
  FL: number;
  FR: number;
  RL: number;
  RR: number;
} {
  if (drivetrain === 'FWD') {
    return { FL: 0.5, FR: 0.5, RL: 0, RR: 0 };
  }
  if (drivetrain === 'RWD') {
    return { FL: 0, FR: 0, RL: 0.5, RR: 0.5 };
  }
  return { FL: 0.225, FR: 0.225, RL: 0.275, RR: 0.275 };
}
