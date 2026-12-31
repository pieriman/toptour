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
  GARAGE_CATALOG,
  TIRE_COMPOUND_PROFILES,
  VEHICLE_BODY_TEMPLATES,
  VEHICLE_PRESETS,
  computeVehicleEngineeringEstimate,
  normalizeAidLevel,
  recalculateVehicleSetupMass,
  resolveGearCount,
  type AeroLevel,
  type AxleCount,
  type BrakeType,
  type CylinderCount,
  type DifferentialType,
  type DrivetrainType,
  type ElectronicAids,
  type EnginePosition,
  type EngineType,
  type GearCount,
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
  gearCount: GearCount;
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
  const bs = setup.bodyShape;
  const canonical = {
    bodyType: setup.bodyType,
    bodyVariant: bs?.bodyVariant ?? 'standard',
    axleCount: setup.axleCount,
    dimensions: {
      trackWidthM: roundNum(setup.dimensions.trackWidthM, 3),
      bodyHeightScale: roundNum(setup.dimensions.bodyHeightScale, 3),
      wheelbaseM: roundNum(setup.dimensions.wheelbaseM, 3),
      groundClearanceM: roundNum(setup.dimensions.groundClearanceM, 3),
      wheelDiameterM: roundNum(setup.dimensions.wheelDiameterM, 3),
      tireProfilePct: roundNum(setup.dimensions.tireProfilePct, 1),
      tireSectionWidthMm: Math.round(setup.dimensions.tireSectionWidthMm),
    },
    aeroShape: bs
      ? {
          ...(bs.bodyArchetype ? { bodyArchetype: bs.bodyArchetype } : {}),
          hoodWidthRatio: roundNum(bs.hoodWidthRatio, 3),
          hoodHeightM: roundNum(bs.hoodHeightM, 3),
          hoodLengthM: roundNum(bs.hoodLengthM, 3),
          cabinWidthRatio: roundNum(bs.cabinWidthRatio, 3),
          cabinHeightM: roundNum(bs.cabinHeightM, 3),
          cabinLengthM: roundNum(bs.cabinLengthM, 3),
          rearWidthRatio: roundNum(bs.rearWidthRatio, 3),
          rearHeightM: roundNum(bs.rearHeightM, 3),
          rearLengthM: roundNum(bs.rearLengthM, 3),
          windshieldRake: roundNum(bs.windshieldRake, 3),
        }
      : null,
    engineType: setup.engineType,
    cylinders: setup.engineType === 'electric' ? 0 : (setup.cylinders ?? 4),
    powerHp: roundNum(setup.powerHp, 1),
    enginePosition: setup.enginePosition,
    energyCap:
      setup.engineType === 'electric'
        ? roundNum(setup.batteryCapacityKwh ?? 75, 1)
        : roundNum(setup.tankCapacityL ?? 60, 1),
    drivetrain: setup.drivetrain,
    differentialType: setup.differentialType,
    gearCount: resolveGearCount(setup),
    shiftMode: setup.shiftMode ?? 'standard',
    tireCompound: setup.tireCompound,
    tireWidth: setup.tireWidth,
    suspensionSetup: setup.suspensionSetup ?? 'stradale',
    suspension: {
      rideHeightM: roundNum(setup.suspension.rideHeightM, 3),
      springStiffnessMult: roundNum(setup.suspension.springStiffnessMult, 3),
      damperMult: roundNum(setup.suspension.damperMult, 3),
      antiRollBarMult: roundNum(setup.suspension.antiRollBarMult, 3),
      antiRollBarFrontMult: roundNum(
        setup.suspension.antiRollBarFrontMult ?? setup.suspension.antiRollBarMult,
        3
      ),
      antiRollBarRearMult: roundNum(
        setup.suspension.antiRollBarRearMult ?? setup.suspension.antiRollBarMult,
        3
      ),
    },
    brakes: {
      brakeType: setup.brakes.brakeType,
      discDiameterMm: Math.round(setup.brakes.discDiameterMm),
      brakeBiasFront: roundNum(setup.brakes.brakeBiasFront, 3),
      autoBias: Boolean(setup.brakes.autoBias),
      engineBrakingMult: roundNum(setup.brakes.engineBrakingMult, 3),
    },
    aeroLevel: setup.aeroLevel,
    aids: {
      abs: normalizeAidLevel(setup.aids.abs),
      tcs: normalizeAidLevel(setup.aids.tcs),
      esp: normalizeAidLevel(setup.aids.esp),
    },
    massKg: roundNum(setup.massKg, 1),
    payloadKg: roundNum(setup.payloadKg ?? 0, 1),
    chassisMassOffsetKg: roundNum(setup.chassisMassOffsetKg ?? 0, 1),
    finalDriveMult: roundNum(setup.finalDriveMult ?? 1, 3),
    turboLagMult: roundNum(setup.turboLagMult ?? 1, 3),
    redlineRpmOverride: setup.redlineRpmOverride ? Math.round(setup.redlineRpmOverride) : 0,
    topSpeedCapKmh: setup.topSpeedCapKmh ? Math.round(setup.topSpeedCapKmh) : 0,
  };

  const json = JSON.stringify(canonical);
  return `sig_${fnv1a32(json, 0x811c9dc5)}${fnv1a32(json, 0x9e3779b9)}`;
}

/**
 * Returns true when a vehicle derived from a catalog preset differs technically
 * from that preset's factory setup (ignoring paint color and display name).
 */
export function isSetupModifiedFromPreset(setup: VehicleSetup): boolean {
  if (setup.presetId && setup.presetId !== 'custom') {
    const quickPreset = VEHICLE_PRESETS.find((p) => p.id === setup.presetId);
    if (quickPreset) {
      return computeSetupSignature(setup) !== computeSetupSignature(quickPreset.setup);
    }
  }
  if (setup.garagePresetId) {
    const garageEntry = GARAGE_CATALOG.find((g) => g.id === setup.garagePresetId);
    if (garageEntry) {
      return computeSetupSignature(setup) !== computeSetupSignature(garageEntry.setup);
    }
  }
  return false;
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
    gearCount: resolveGearCount(setup),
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
      abs: normalizeAidLevel(setup.aids.abs),
      tcs: normalizeAidLevel(setup.aids.tcs),
      esp: normalizeAidLevel(setup.aids.esp),
    },
    weather: envConfig.weather,
    weatherLabel: weatherSpec?.label ?? envConfig.weather,
    temperatureC: Math.round(envConfig.temperatureC),
  };
}
