import type { VehicleTelemetry } from '../physics/vehiclePhysics';

export type HudLayoutMode = 'extended' | 'slim' | 'essential';

export const HUD_MODE_ORDER: readonly HudLayoutMode[] = ['extended', 'slim', 'essential'];

export function cycleHudMode(current: HudLayoutMode): HudLayoutMode {
  switch (current) {
    case 'extended':
      return 'slim';
    case 'slim':
      return 'essential';
    case 'essential':
      return 'extended';
  }
}

export function getHudButtonLabel(mode: HudLayoutMode): string {
  switch (mode) {
    case 'essential':
      return 'HUD: Essenziale [H]';
    case 'slim':
      return 'HUD: Snello [H]';
    case 'extended':
      return 'HUD: Esteso [H]';
  }
}

export function getHudShortName(mode: HudLayoutMode): string {
  switch (mode) {
    case 'essential':
      return 'Essenziale';
    case 'slim':
      return 'Snello';
    case 'extended':
      return 'Esteso';
  }
}

export interface ConsumptionMeterState {
  distanceKm: number;
  consumedUnits: number;
  lastFuelRemaining: number | null;
  lastEngineType: string | null;
  lastResetNonce: number;
}

export function createConsumptionMeter(resetNonce = 0): ConsumptionMeterState {
  return {
    distanceKm: 0,
    consumedUnits: 0,
    lastFuelRemaining: null,
    lastEngineType: null,
    lastResetNonce: resetNonce,
  };
}

export interface ConsumptionStepResult {
  state: ConsumptionMeterState;
  /** Average consumption in L/100km or kWh/100km, or null until enough distance has been covered */
  avgPer100Km: number | null;
}

/**
 * Integrates live fuel/energy consumption and distance at simulation step rate
 * to compute average L/100km or kWh/100km without altering core physics telemetry.
 */
export function stepConsumptionMeter(
  prev: ConsumptionMeterState,
  dt: number,
  telemetry: Pick<
    VehicleTelemetry,
    | 'speedMs'
    | 'instantFuelRatePerHour'
    | 'fuelRemainingUnits'
    | 'engineType'
    | 'engineStalled'
  >,
  resetNonce: number,
  isPaused: boolean
): ConsumptionStepResult {
  const refueled =
    prev.lastFuelRemaining !== null &&
    telemetry.fuelRemainingUnits > prev.lastFuelRemaining + 1.0;
  const engineChanged =
    prev.lastEngineType !== null && prev.lastEngineType !== telemetry.engineType;
  const resetChanged = prev.lastResetNonce !== resetNonce;

  let distanceKm = refueled || engineChanged || resetChanged ? 0 : prev.distanceKm;
  let consumedUnits = refueled || engineChanged || resetChanged ? 0 : prev.consumedUnits;

  if (!isPaused && dt > 0 && !telemetry.engineStalled) {
    const clampedDt = Math.min(dt, 0.1);
    const dKm = Math.max(0, telemetry.speedMs) * (clampedDt / 1000);
    const dUnits = telemetry.instantFuelRatePerHour * (clampedDt / 3600);
    distanceKm += dKm;
    consumedUnits += dUnits;
  }

  const nextState: ConsumptionMeterState = {
    distanceKm,
    consumedUnits,
    lastFuelRemaining: telemetry.fuelRemainingUnits,
    lastEngineType: telemetry.engineType,
    lastResetNonce: resetNonce,
  };

  if (distanceKm < 0.015) {
    return { state: nextState, avgPer100Km: null };
  }

  const rawAvg = (consumedUnits / distanceKm) * 100;
  const clampedAvg = Math.max(-99.9, Math.min(99.9, rawAvg));
  return {
    state: nextState,
    avgPer100Km: Number(clampedAvg.toFixed(1)),
  };
}
