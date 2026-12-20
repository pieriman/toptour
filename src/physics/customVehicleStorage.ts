import {
  DEFAULT_ELECTRONIC_AIDS,
  VEHICLE_BODY_TEMPLATES,
  createSetupFromBodyType,
  recalculateVehicleSetupMass,
  type AxleCount,
  type CylinderCount,
  type DifferentialType,
  type EngineType,
  type VehicleBodyShape,
  type VehicleSetup,
} from './vehicleConfig';

export interface SavedCustomVehicle {
  id: string;
  name: string;
  updatedAt: number;
  setup: VehicleSetup;
}

const STORAGE_KEY = 'vehicle_dynamics_lab_custom_vehicles_v1';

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

function sanitizeCylinders(val: unknown, fallback: CylinderCount): CylinderCount {
  return val === 3 || val === 4 || val === 6 || val === 8 || val === 12 ? val : fallback;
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

function sanitizeSetup(raw: Partial<VehicleSetup> | null | undefined): VehicleSetup | null {
  if (!raw || typeof raw !== 'object') return null;
  const bodyType =
    raw.bodyType && raw.bodyType in VEHICLE_BODY_TEMPLATES ? raw.bodyType : 'utilitaria';
  const base = createSetupFromBodyType(bodyType);
  const rawBodyShape = (raw.bodyShape ?? {}) as Partial<VehicleBodyShape>;
  const merged: VehicleSetup = {
    ...base,
    ...raw,
    bodyType,
    presetId: 'custom',
    garagePresetId: typeof raw.garagePresetId === 'string' ? raw.garagePresetId : base.garagePresetId,
    axleCount: sanitizeAxleCount(raw.axleCount, base.axleCount),
    engineType: sanitizeEngineType(raw.engineType, base.engineType),
    cylinders: sanitizeCylinders(raw.cylinders, base.cylinders),
    powerHp:
      typeof raw.powerHp === 'number' && Number.isFinite(raw.powerHp)
        ? Math.max(6, Math.min(1150, raw.powerHp))
        : base.powerHp,
    tankCapacityL:
      typeof raw.tankCapacityL === 'number' && Number.isFinite(raw.tankCapacityL)
        ? Math.max(12, Math.min(250, raw.tankCapacityL))
        : base.tankCapacityL,
    batteryCapacityKwh:
      typeof raw.batteryCapacityKwh === 'number' && Number.isFinite(raw.batteryCapacityKwh)
        ? Math.max(4, Math.min(130, raw.batteryCapacityKwh))
        : base.batteryCapacityKwh,
    infiniteFuel: typeof raw.infiniteFuel === 'boolean' ? raw.infiniteFuel : base.infiniteFuel,
    differentialType: sanitizeDifferential(raw.differentialType, base.differentialType),
    aeroLevel: sanitizeAeroLevel(raw.aeroLevel, base.aeroLevel),
    payloadKg:
      typeof raw.payloadKg === 'number' && Number.isFinite(raw.payloadKg)
        ? Math.max(0, Math.min(3500, raw.payloadKg))
        : base.payloadKg,
    chassisMassOffsetKg:
      typeof raw.chassisMassOffsetKg === 'number' && Number.isFinite(raw.chassisMassOffsetKg)
        ? Math.max(-900, Math.min(3000, raw.chassisMassOffsetKg))
        : 0,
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
    dimensions: { ...base.dimensions, ...(raw.dimensions ?? {}) },
    bodyShape: {
      ...base.bodyShape,
      ...rawBodyShape,
      bodyVariant: sanitizeBodyVariant(rawBodyShape.bodyVariant, base.bodyShape.bodyVariant),
    },
    suspension: { ...base.suspension, ...(raw.suspension ?? {}) },
    brakes: { ...base.brakes, ...(raw.brakes ?? {}) },
    aids: { ...DEFAULT_ELECTRONIC_AIDS, ...(raw.aids ?? {}) },
  };
  return recalculateVehicleSetupMass(merged);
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
  const cleanName = name.trim() || 'Veicolo Personalizzato';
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
