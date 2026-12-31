import {
  BODY_ARCHETYPE_OPTIONS,
  DEFAULT_ELECTRONIC_AIDS,
  VEHICLE_BODY_TEMPLATES,
  createSetupFromBodyType,
  normalizeAidLevel,
  recalculateVehicleSetupMass,
  sectionWidthToTireWidthTier,
  type AxleCount,
  type BodyArchetypeId,
  type BrakeType,
  type CylinderCount,
  type DifferentialType,
  type DrivetrainType,
  type EnginePosition,
  type EngineType,
  type ShiftMode,
  type TireCompound,
  type VehicleBodyShape,
  type VehicleSetup,
} from './vehicleConfig';
import { buildProgressiveVehicleName } from '../navigation/appFlowModel';
import { parseJsonObjectFromText } from '../utils/jsonTextExtractor';

export interface SavedCustomVehicle {
  id: string;
  name: string;
  updatedAt: number;
  setup: VehicleSetup;
}

export const CUSTOM_VEHICLE_JSON_SCHEMA = 'vdl-vehicle-v1';

const STORAGE_KEY = 'vehicle_dynamics_lab_custom_vehicles_v1';

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(min, Math.min(max, val));
  }
  return fallback;
}

function cloneSetup(setup: VehicleSetup): VehicleSetup {
  return {
    ...setup,
    dimensions: { ...setup.dimensions },
    bodyShape: { ...setup.bodyShape },
    suspension: { ...setup.suspension },
    brakes: { ...setup.brakes },
    aids: { ...setup.aids },
  };
}

function sanitizeAxleCount(val: unknown, fallback: AxleCount): AxleCount {
  return val === 2 || val === 3 || val === 4 ? val : fallback;
}

function sanitizeDifferential(val: unknown, fallback: DifferentialType): DifferentialType {
  return val === 'open' || val === 'lsd' || val === 'locked' ? val : fallback;
}

function sanitizeEngineType(val: unknown, fallback: EngineType): EngineType {
  return val === 'petrol' ||
    val === 'petrol_turbo' ||
    val === 'diesel' ||
    val === 'diesel_na' ||
    val === 'electric'
    ? val
    : fallback;
}

function sanitizeEnginePosition(val: unknown, fallback: EnginePosition): EnginePosition {
  return val === 'front' || val === 'mid' || val === 'rear' ? val : fallback;
}

function sanitizeDrivetrain(val: unknown, fallback: DrivetrainType): DrivetrainType {
  return val === 'FWD' || val === 'RWD' || val === 'AWD' ? val : fallback;
}

function sanitizeTireCompound(val: unknown, fallback: TireCompound): TireCompound {
  return val === 'slick' || val === 'street' || val === 'offroad' || val === 'winter'
    ? val
    : fallback;
}

function sanitizeShiftMode(val: unknown, fallback: ShiftMode): ShiftMode {
  return val === 'eco' || val === 'standard' || val === 'sport' || val === 'manual'
    ? val
    : fallback;
}

function sanitizeBrakeType(val: unknown, fallback: BrakeType): BrakeType {
  return val === 'steel' ||
    val === 'vented_sport' ||
    val === 'carbon_ceramic' ||
    val === 'air_heavy'
    ? val
    : fallback;
}

function sanitizeCylinders(val: unknown, fallback: CylinderCount): CylinderCount {
  return val === 2 || val === 3 || val === 4 || val === 6 || val === 8 || val === 12 ? val : fallback;
}

function sanitizeGearCount(
  val: unknown,
  engineType: EngineType,
  fallback: VehicleSetup['gearCount']
): NonNullable<VehicleSetup['gearCount']> {
  if (engineType === 'electric') return 1;
  if (val === 4 || val === 5 || val === 6 || val === 7 || val === 8) return val;
  if (fallback === 4 || fallback === 5 || fallback === 6 || fallback === 7 || fallback === 8) {
    return fallback;
  }
  return 6;
}

function sanitizeAeroLevel(val: unknown, fallback: VehicleSetup['aeroLevel']): VehicleSetup['aeroLevel'] {
  return val === 'none' || val === 'medium' || val === 'high' || val === 'extreme' || val === 'formula'
    ? val
    : fallback;
}

function sanitizeBodyVariant(
  val: unknown,
  fallback: VehicleSetup['bodyShape']['bodyVariant']
): VehicleSetup['bodyShape']['bodyVariant'] {
  return val === 'standard' ||
    val === 'formula' ||
    val === 'prototype' ||
    val === 'monovolume' ||
    val === 'camper_van'
    ? val
    : fallback;
}

function sanitizeBodyArchetype(val: unknown): BodyArchetypeId | undefined {
  if (typeof val !== 'string') return undefined;
  return (BODY_ARCHETYPE_OPTIONS as readonly string[]).includes(val)
    ? (val as BodyArchetypeId)
    : undefined;
}

function sanitizePaintColor(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

export function sanitizeSetup(raw: Partial<VehicleSetup> | null | undefined): VehicleSetup | null {
  if (!raw || typeof raw !== 'object') return null;
  const bodyType =
    raw.bodyType && raw.bodyType in VEHICLE_BODY_TEMPLATES ? raw.bodyType : 'utilitaria';
  const base = createSetupFromBodyType(bodyType);
  const rawDim = (raw.dimensions ?? {}) as Partial<VehicleSetup['dimensions']>;
  const rawBodyShape = (raw.bodyShape ?? {}) as Partial<VehicleBodyShape>;
  const rawSusp = (raw.suspension ?? {}) as Partial<VehicleSetup['suspension']>;
  const rawBrakes = (raw.brakes ?? {}) as Partial<VehicleSetup['brakes']>;
  const rawAids = (raw.aids ?? {}) as Partial<VehicleSetup['aids']>;

  const tireSectionWidthMm = clampNum(rawDim.tireSectionWidthMm, 125, 425, base.dimensions.tireSectionWidthMm);

  const resolvedEngineType = sanitizeEngineType(raw.engineType, base.engineType);
  const merged: VehicleSetup = {
    ...base,
    ...raw,
    bodyType,
    presetId: 'custom',
    garagePresetId:
      typeof raw.garagePresetId === 'string' && raw.garagePresetId.trim().length > 0
        ? raw.garagePresetId.trim().slice(0, 64)
        : undefined,
    customName:
      typeof raw.customName === 'string' && raw.customName.trim().length > 0
        ? raw.customName.trim().slice(0, 60)
        : undefined,
    axleCount: sanitizeAxleCount(raw.axleCount, base.axleCount),
    engineType: resolvedEngineType,
    cylinders: sanitizeCylinders(raw.cylinders, base.cylinders),
    gearCount: sanitizeGearCount(raw.gearCount, resolvedEngineType, base.gearCount),
    enginePosition: sanitizeEnginePosition(raw.enginePosition, base.enginePosition),
    drivetrain: sanitizeDrivetrain(raw.drivetrain, base.drivetrain),
    tireCompound: sanitizeTireCompound(raw.tireCompound, base.tireCompound),
    tireWidth: sectionWidthToTireWidthTier(tireSectionWidthMm),
    shiftMode: sanitizeShiftMode(raw.shiftMode, base.shiftMode ?? 'standard'),
    powerHp: clampNum(raw.powerHp, 6, 1150, base.powerHp),
    tankCapacityL: clampNum(raw.tankCapacityL, 12, 250, base.tankCapacityL),
    batteryCapacityKwh: clampNum(raw.batteryCapacityKwh, 4, 130, base.batteryCapacityKwh),
    infiniteFuel: typeof raw.infiniteFuel === 'boolean' ? raw.infiniteFuel : base.infiniteFuel,
    differentialType: sanitizeDifferential(raw.differentialType, base.differentialType),
    aeroLevel: sanitizeAeroLevel(raw.aeroLevel, base.aeroLevel),
    payloadKg: clampNum(raw.payloadKg, 0, 3500, base.payloadKg),
    chassisMassOffsetKg: clampNum(raw.chassisMassOffsetKg, -900, 3000, 0),
    finalDriveMult:
      typeof raw.finalDriveMult === 'number' && Number.isFinite(raw.finalDriveMult)
        ? Math.max(0.45, Math.min(2.2, raw.finalDriveMult))
        : undefined,
    redlineRpmOverride:
      typeof raw.redlineRpmOverride === 'number' && Number.isFinite(raw.redlineRpmOverride)
        ? Math.max(3000, Math.min(22000, raw.redlineRpmOverride))
        : undefined,
    topSpeedCapKmh:
      typeof raw.topSpeedCapKmh === 'number' && Number.isFinite(raw.topSpeedCapKmh)
        ? Math.max(15, Math.min(450, raw.topSpeedCapKmh))
        : undefined,
    turboLagMult:
      typeof raw.turboLagMult === 'number' && Number.isFinite(raw.turboLagMult)
        ? Math.max(0.5, Math.min(3.0, raw.turboLagMult))
        : undefined,
    dimensions: {
      trackWidthM: clampNum(rawDim.trackWidthM, 1.12, 2.25, base.dimensions.trackWidthM),
      bodyHeightScale: clampNum(rawDim.bodyHeightScale, 0.65, 1.95, base.dimensions.bodyHeightScale),
      wheelbaseM: clampNum(rawDim.wheelbaseM, 1.65, 5.2, base.dimensions.wheelbaseM),
      groundClearanceM: clampNum(rawDim.groundClearanceM, 0.015, 0.5, base.dimensions.groundClearanceM),
      wheelDiameterM: clampNum(rawDim.wheelDiameterM, 0.38, 1.15, base.dimensions.wheelDiameterM),
      tireProfilePct: clampNum(rawDim.tireProfilePct, 22, 75, base.dimensions.tireProfilePct),
      tireSectionWidthMm,
    },
    bodyShape: {
      bodyVariant: sanitizeBodyVariant(rawBodyShape.bodyVariant, base.bodyShape.bodyVariant),
      ...(sanitizeBodyArchetype(rawBodyShape.bodyArchetype)
        ? { bodyArchetype: sanitizeBodyArchetype(rawBodyShape.bodyArchetype) }
        : {}),
      hoodWidthRatio: clampNum(rawBodyShape.hoodWidthRatio, 0.35, 1.08, base.bodyShape.hoodWidthRatio),
      hoodHeightM: clampNum(rawBodyShape.hoodHeightM, 0, 0.95, base.bodyShape.hoodHeightM),
      hoodLengthM: clampNum(rawBodyShape.hoodLengthM, 0, 1.85, base.bodyShape.hoodLengthM),
      cabinWidthRatio: clampNum(rawBodyShape.cabinWidthRatio, 0.38, 1.08, base.bodyShape.cabinWidthRatio),
      cabinHeightM: clampNum(rawBodyShape.cabinHeightM, 0.32, 1.45, base.bodyShape.cabinHeightM),
      cabinLengthM: clampNum(rawBodyShape.cabinLengthM, 1.0, 3.6, base.bodyShape.cabinLengthM),
      rearWidthRatio: clampNum(rawBodyShape.rearWidthRatio, 0.38, 1.08, base.bodyShape.rearWidthRatio),
      rearHeightM: clampNum(rawBodyShape.rearHeightM, 0.14, 1.45, base.bodyShape.rearHeightM),
      rearLengthM: clampNum(rawBodyShape.rearLengthM, 0.15, 3.6, base.bodyShape.rearLengthM),
      windshieldRake: clampNum(rawBodyShape.windshieldRake, 0.05, 1.0, base.bodyShape.windshieldRake),
      paintColor: sanitizePaintColor(rawBodyShape.paintColor, base.bodyShape.paintColor),
    },
    suspension: {
      rideHeightM: clampNum(rawSusp.rideHeightM, 0.22, 0.78, base.suspension.rideHeightM),
      springStiffnessMult: clampNum(rawSusp.springStiffnessMult, 0.55, 2.6, base.suspension.springStiffnessMult),
      damperMult: clampNum(rawSusp.damperMult, 0.55, 2.4, base.suspension.damperMult),
      antiRollBarMult: clampNum(rawSusp.antiRollBarMult, 0.3, 2.6, base.suspension.antiRollBarMult),
      ...(typeof rawSusp.antiRollBarFrontMult === 'number' && Number.isFinite(rawSusp.antiRollBarFrontMult)
        ? { antiRollBarFrontMult: clampNum(rawSusp.antiRollBarFrontMult, 0.3, 2.6, base.suspension.antiRollBarMult) }
        : {}),
      ...(typeof rawSusp.antiRollBarRearMult === 'number' && Number.isFinite(rawSusp.antiRollBarRearMult)
        ? { antiRollBarRearMult: clampNum(rawSusp.antiRollBarRearMult, 0.3, 2.6, base.suspension.antiRollBarMult) }
        : {}),
    },
    brakes: {
      brakeType: sanitizeBrakeType(rawBrakes.brakeType, base.brakes.brakeType),
      discDiameterMm: clampNum(rawBrakes.discDiameterMm, 220, 440, base.brakes.discDiameterMm),
      brakeBiasFront: clampNum(rawBrakes.brakeBiasFront, 0.46, 0.78, base.brakes.brakeBiasFront),
      autoBias: typeof rawBrakes.autoBias === 'boolean' ? rawBrakes.autoBias : base.brakes.autoBias,
      engineBrakingMult: clampNum(rawBrakes.engineBrakingMult, 0.5, 1.6, base.brakes.engineBrakingMult),
    },
    aids: {
      abs: normalizeAidLevel(rawAids.abs, normalizeAidLevel(DEFAULT_ELECTRONIC_AIDS.abs)),
      tcs: normalizeAidLevel(rawAids.tcs, normalizeAidLevel(DEFAULT_ELECTRONIC_AIDS.tcs)),
      esp: normalizeAidLevel(rawAids.esp, normalizeAidLevel(DEFAULT_ELECTRONIC_AIDS.esp)),
    },
  };
  return recalculateVehicleSetupMass(merged);
}

export function serializeCustomVehicleToJson(name: string, setup: VehicleSetup): string {
  const cleanName = name.trim() || setup.customName?.trim() || 'Veicolo Personalizzato';
  const cleanSetup = sanitizeSetup(setup) ?? cloneSetup(setup);
  return JSON.stringify(
    {
      schema: CUSTOM_VEHICLE_JSON_SCHEMA,
      name: cleanName,
      exportedAt: Date.now(),
      setup: {
        ...cleanSetup,
        customName: cleanName,
        presetId: 'custom',
      },
    },
    null,
    2
  );
}

export function parseCustomVehicleJson(jsonText: string): {
  ok: boolean;
  name?: string;
  setup?: VehicleSetup;
  error?: string;
} {
  const extracted = parseJsonObjectFromText(jsonText);
  if (!extracted.ok) {
    return { ok: false, error: extracted.error };
  }
  const parsed = extracted.value;

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Il testo JSON deve contenere un oggetto veicolo ({ ... }).' };
  }

  const record = parsed as Record<string, unknown>;
  const hasNestedSetup =
    record.setup && typeof record.setup === 'object' && !Array.isArray(record.setup);
  const rawSetup = (hasNestedSetup ? record.setup : record) as Partial<VehicleSetup>;

  if (
    !(rawSetup.bodyType && rawSetup.bodyType in VEHICLE_BODY_TEMPLATES) &&
    typeof rawSetup.powerHp !== 'number' &&
    typeof rawSetup.engineType !== 'string'
  ) {
    return {
      ok: false,
      error: 'Campi veicolo mancanti (bodyType, engineType o powerHp non trovati).',
    };
  }

  const setup = sanitizeSetup(rawSetup);
  if (!setup) {
    return { ok: false, error: 'Impossibile leggere la configurazione veicolo.' };
  }

  const rawName =
    typeof record.name === 'string' && record.name.trim().length > 0
      ? record.name
      : typeof rawSetup.customName === 'string' && rawSetup.customName.trim().length > 0
        ? rawSetup.customName
        : `${VEHICLE_BODY_TEMPLATES[setup.bodyType].shortLabel} Importata`;

  const cleanName = rawName.trim().slice(0, 60);
  return {
    ok: true,
    name: cleanName,
    setup: {
      ...setup,
      customName: cleanName,
      presetId: 'custom',
    },
  };
}

export function computeImportedVehicleEntry(
  name: string,
  setup: VehicleSetup,
  existingNames: string[]
): { savedName: string; setup: VehicleSetup } {
  const baseName = name.trim() || 'Veicolo Importato';
  const savedName = buildProgressiveVehicleName(baseName, existingNames);
  return {
    savedName,
    setup: {
      ...cloneSetup(setup),
      customName: savedName,
      presetId: 'custom',
    },
  };
}

export function loadSavedCustomVehicles(): SavedCustomVehicle[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SavedCustomVehicle[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const setup = sanitizeSetup(item.setup);
      if (!setup) continue;
      out.push({
        id: typeof item.id === 'string' ? item.id : `veh_${Date.now()}`,
        name:
          typeof item.name === 'string' && item.name.trim()
            ? item.name.trim()
            : 'Veicolo Personalizzato',
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        setup,
      });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveCustomVehicleToStorage(
  name: string,
  setup: VehicleSetup,
  existingId?: string
): { saved: SavedCustomVehicle; list: SavedCustomVehicle[] } {
  const list = loadSavedCustomVehicles();
  const baseName = name.trim() || 'Veicolo Personalizzato';
  const cleanName = existingId
    ? baseName
    : buildProgressiveVehicleName(
        baseName,
        list.map((v) => v.name)
      );
  const id = existingId || `veh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const entry: SavedCustomVehicle = {
    id,
    name: cleanName,
    updatedAt: Date.now(),
    setup: { ...cloneSetup(setup), customName: cleanName, presetId: 'custom' },
  };
  const next = [entry, ...list.filter((v) => v.id !== id)];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return { saved: entry, list: next };
}

export function deleteCustomVehicleFromStorage(id: string): SavedCustomVehicle[] {
  const next = loadSavedCustomVehicles().filter((v) => v.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
