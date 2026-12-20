import {
  WEATHER_CATALOG,
  type EnvironmentConfig,
  type WeatherCondition,
} from '../physics/environment';
import {
  AERO_PROFILES,
  BRAKE_TYPE_SPECS,
  CYLINDER_SPECS,
  DIFFERENTIAL_SPECS,
  ENGINE_SPECS,
  TIRE_COMPOUND_PROFILES,
  VEHICLE_BODY_TEMPLATES,
  computeVehicleEngineeringEstimate,
  recalculateVehicleSetupMass,
  type AeroLevel,
  type AxleCount,
  type BrakeType,
  type CylinderCount,
  type DifferentialType,
  type DrivetrainType,
  type ElectronicAids,
  type EnginePosition,
  type EngineType,
  type TireCompound,
  type VehicleBodyType,
  type VehicleSetup,
} from '../physics/vehicleConfig';

export interface VehicleTechSpecSnapshot {
  setupSignature: string;
  setupLabel: string;
  bodyType: VehicleBodyType;
  bodyTypeLabel: string;
  axleCount: AxleCount;
  engineType: EngineType;
  engineLabel: string;
  cylinders: CylinderCount;
  cylindersLabel: string;
  powerHp: number;
  enginePosition: EnginePosition;
  drivetrain: DrivetrainType;
  differentialType: DifferentialType;
  differentialLabel: string;
  tireCompound: TireCompound;
  tireCompoundLabel: string;
  tireSectionWidthMm: number;
  massKg: number;
  frontWeightPct: number;
  rearWeightPct: number;
  aeroLevel: AeroLevel;
  aeroLabel: string;
  brakeType: BrakeType;
  brakeLabel: string;
  discDiameterMm: number;
  suspensionSummary: string;
  aids: ElectronicAids;
  weather: WeatherCondition;
  weatherLabel: string;
  temperatureC: number;
}

function fnv1a32(input: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function roundNum(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Computes a deterministic technical configuration signature (`setupSignature`)
 * from mechanical, dimensional, powertrain, tire, suspension, brake, aero,
 * and electronic-aid parameters. Independent of paint color or custom display name.
 */
export function computeSetupSignature(setup: VehicleSetup): string {
  const canonical = {
    bodyType: setup.bodyType,
    bodyVariant: setup.bodyShape.bodyVariant ?? 'standard',
    axleCount: setup.axleCount,
    dimensions: {
      trackWidthM: roundNum(setup.dimensions.trackWidthM, 3),
      bodyHeightScale: roundNum(setup.dimensions.bodyHeightScale, 3),
      wheelbaseM: roundNum(setup.dimensions.wheelbaseM, 3),
      groundClearanceM: roundNum(setup.dimensions.groundClearanceM, 3),
      wheelDiameterM: roundNum(setup.dimensions.wheelDiameterM, 3),
      tireProfilePct: Math.round(setup.dimensions.tireProfilePct),
      tireSectionWidthMm: Math.round(setup.dimensions.tireSectionWidthMm),
    },
    engineType: setup.engineType,
    cylinders: setup.engineType === 'electric' ? 0 : (setup.cylinders ?? 4),
    powerHp: Math.round(setup.powerHp),
    enginePosition: setup.enginePosition,
    energyCap:
      setup.engineType === 'electric'
        ? Math.round(setup.batteryCapacityKwh ?? 75)
        : Math.round(setup.tankCapacityL ?? 60),
    drivetrain: setup.drivetrain,
    differentialType: setup.differentialType,
    tireCompound: setup.tireCompound,
    tireWidth: setup.tireWidth,
    suspension: {
      rideHeightM: roundNum(setup.suspension.rideHeightM, 3),
      springStiffnessMult: roundNum(setup.suspension.springStiffnessMult, 2),
      damperMult: roundNum(setup.suspension.damperMult, 2),
      antiRollBarMult: roundNum(setup.suspension.antiRollBarMult, 2),
    },
    brakes: {
      brakeType: setup.brakes.brakeType,
      discDiameterMm: Math.round(setup.brakes.discDiameterMm),
      brakeBiasFront: roundNum(setup.brakes.brakeBiasFront, 2),
      autoBias: Boolean(setup.brakes.autoBias),
      engineBrakingMult: roundNum(setup.brakes.engineBrakingMult, 2),
    },
    aeroLevel: setup.aeroLevel,
    aids: {
      abs: Boolean(setup.aids.abs),
      tcs: Boolean(setup.aids.tcs),
      esp: Boolean(setup.aids.esp),
    },
    massKg: Math.round(setup.massKg),
    payloadKg: Math.round(setup.payloadKg ?? 0),
    finalDriveMult: roundNum(setup.finalDriveMult ?? 1, 2),
    redlineRpmOverride: setup.redlineRpmOverride ? Math.round(setup.redlineRpmOverride) : 0,
    topSpeedCapKmh: setup.topSpeedCapKmh ? Math.round(setup.topSpeedCapKmh) : 0,
  };

  const json = JSON.stringify(canonical);
  return `sig_${fnv1a32(json, 0x811c9dc5)}${fnv1a32(json, 0x9e3779b9)}`;
}

export function cloneVehicleSetupSafely(setup: VehicleSetup): VehicleSetup {
  const cloned: VehicleSetup = {
    ...setup,
    dimensions: { ...setup.dimensions },
    bodyShape: { ...setup.bodyShape },
    suspension: { ...setup.suspension },
    brakes: { ...setup.brakes },
    aids: { ...setup.aids },
  };
  if (typeof cloned.massKg === 'number' && Number.isFinite(cloned.massKg) && cloned.massKg > 0) {
    return cloned;
  }
  return recalculateVehicleSetupMass(cloned);
}

export function extractVehicleTechSpecSnapshot(
  setup: VehicleSetup,
  envConfig: EnvironmentConfig,
  setupLabel: string
): VehicleTechSpecSnapshot {
  const signature = computeSetupSignature(setup);
  const eng = computeVehicleEngineeringEstimate(setup);
  const bodyTpl = VEHICLE_BODY_TEMPLATES[setup.bodyType];
  const engSpec = ENGINE_SPECS[setup.engineType];
  const cylSpec = CYLINDER_SPECS[setup.cylinders ?? 4] ?? CYLINDER_SPECS[4];
  const diffSpec = DIFFERENTIAL_SPECS[setup.differentialType];
  const tireSpec = TIRE_COMPOUND_PROFILES[setup.tireCompound];
  const aeroSpec = AERO_PROFILES[setup.aeroLevel];
  const brakeSpec = BRAKE_TYPE_SPECS[setup.brakes.brakeType];
  const weatherSpec = WEATHER_CATALOG[envConfig.weather];

  const frontWeightPct = Math.round(eng.frontWeightRatio * 100);
  const rearWeightPct = Math.max(0, 100 - frontWeightPct);

  const springAvg = setup.suspension.springStiffnessMult;
  const suspensionSummary =
    springAvg >= 1.25
      ? `Assetto Rigido (${springAvg.toFixed(2)}x)`
      : springAvg <= 0.85
        ? `Assetto Morbido (${springAvg.toFixed(2)}x)`
        : `Assetto Stradale (${springAvg.toFixed(2)}x)`;

  return {
    setupSignature: signature,
    setupLabel,
    bodyType: setup.bodyType,
    bodyTypeLabel: bodyTpl?.shortLabel ?? setup.bodyType,
    axleCount: setup.axleCount,
    engineType: setup.engineType,
    engineLabel: engSpec?.shortLabel ?? setup.engineType,
    cylinders: setup.cylinders ?? 4,
    cylindersLabel:
      setup.engineType === 'electric' ? 'EV' : cylSpec?.shortLabel ?? `${setup.cylinders} Cil.`,
    powerHp: Math.round(setup.powerHp),
    enginePosition: setup.enginePosition,
    drivetrain: setup.drivetrain,
    differentialType: setup.differentialType,
    differentialLabel: diffSpec?.shortLabel ?? setup.differentialType,
    tireCompound: setup.tireCompound,
    tireCompoundLabel: tireSpec?.shortLabel ?? setup.tireCompound,
    tireSectionWidthMm: Math.round(setup.dimensions.tireSectionWidthMm),
    massKg: Math.round(setup.massKg || eng.massBreakdown.totalMassKg),
    frontWeightPct,
    rearWeightPct,
    aeroLevel: setup.aeroLevel,
    aeroLabel: aeroSpec?.label ?? setup.aeroLevel,
    brakeType: setup.brakes.brakeType,
    brakeLabel: brakeSpec?.shortLabel ?? setup.brakes.brakeType,
    discDiameterMm: Math.round(setup.brakes.discDiameterMm),
    suspensionSummary,
    aids: {
      abs: Boolean(setup.aids.abs),
      tcs: Boolean(setup.aids.tcs),
      esp: Boolean(setup.aids.esp),
    },
    weather: envConfig.weather,
    weatherLabel: weatherSpec?.label ?? envConfig.weather,
    temperatureC: Math.round(envConfig.temperatureC),
  };
}
