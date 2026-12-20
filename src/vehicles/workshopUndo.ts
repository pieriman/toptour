import type { VehicleSetup } from '../physics/vehicleConfig';

export const MAX_WORKSHOP_UNDO = 30;

export function cloneVehicleSetupSnapshot(setup: VehicleSetup): VehicleSetup {
  return {
    ...setup,
    dimensions: { ...setup.dimensions },
    bodyShape: { ...setup.bodyShape },
    suspension: { ...setup.suspension },
    brakes: { ...setup.brakes },
    aids: { ...setup.aids },
  };
}

export function areVehicleSetupsEqual(a: VehicleSetup, b: VehicleSetup): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function pushWorkshopUndoSnapshot(
  stack: VehicleSetup[],
  snapshot: VehicleSetup,
  maxEntries: number = MAX_WORKSHOP_UNDO
): VehicleSetup[] {
  const cloned = cloneVehicleSetupSnapshot(snapshot);
  const last = stack[stack.length - 1];
  if (last && areVehicleSetupsEqual(last, cloned)) {
    return stack;
  }
  const next = [...stack, cloned];
  return next.length > maxEntries ? next.slice(next.length - maxEntries) : next;
}

export function popWorkshopUndoSnapshot(stack: VehicleSetup[]): {
  previous: VehicleSetup | null;
  nextStack: VehicleSetup[];
} {
  if (stack.length === 0) {
    return { previous: null, nextStack: stack };
  }
  const previous = cloneVehicleSetupSnapshot(stack[stack.length - 1]);
  return {
    previous,
    nextStack: stack.slice(0, -1),
  };
}
