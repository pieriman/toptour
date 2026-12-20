import test from 'node:test';
import assert from 'node:assert/strict';
import { createSetupFromBodyType } from '../physics/vehicleConfig';
import {
  MAX_WORKSHOP_UNDO,
  areVehicleSetupsEqual,
  cloneVehicleSetupSnapshot,
  popWorkshopUndoSnapshot,
  pushWorkshopUndoSnapshot,
} from './workshopUndo';

test('workshopUndo maintains immutable snapshots, deduplicates consecutive saves, caps at 30, and pops step-by-step', () => {
  assert.equal(MAX_WORKSHOP_UNDO, 30);

  const base = createSetupFromBodyType('sportiva');
  let stack = pushWorkshopUndoSnapshot([], base);
  assert.equal(stack.length, 1);

  // Deduplicates identical consecutive snapshot
  stack = pushWorkshopUndoSnapshot(stack, cloneVehicleSetupSnapshot(base));
  assert.equal(stack.length, 1);

  // Mutating original object after pushing does not corrupt stored snapshot
  const mutatedAfterPush = cloneVehicleSetupSnapshot(base);
  const stackBeforeMut = pushWorkshopUndoSnapshot([], mutatedAfterPush);
  mutatedAfterPush.powerHp = 9999;
  mutatedAfterPush.aids.esp = !base.aids.esp;
  assert.equal(stackBeforeMut[0].powerHp, base.powerHp);
  assert.equal(stackBeforeMut[0].aids.esp, base.aids.esp);

  // Exceeding 30 entries trims oldest entries while preserving chronological order
  let bigStack: ReturnType<typeof pushWorkshopUndoSnapshot> = [];
  for (let i = 0; i < 35; i++) {
    const stepSetup = cloneVehicleSetupSnapshot(base);
    stepSetup.powerHp = 200 + i;
    bigStack = pushWorkshopUndoSnapshot(bigStack, stepSetup);
  }
  assert.equal(bigStack.length, 30);
  assert.equal(bigStack[0].powerHp, 205);
  assert.equal(bigStack[29].powerHp, 234);

  // Pop step-by-step returns snapshots in LIFO order down to empty
  const p1 = popWorkshopUndoSnapshot(bigStack);
  assert.equal(p1.previous?.powerHp, 234);
  assert.equal(p1.nextStack.length, 29);

  const p2 = popWorkshopUndoSnapshot(p1.nextStack);
  assert.equal(p2.previous?.powerHp, 233);
  assert.equal(p2.nextStack.length, 28);

  const emptyPop = popWorkshopUndoSnapshot([]);
  assert.equal(emptyPop.previous, null);
  assert.equal(emptyPop.nextStack.length, 0);

  assert.equal(areVehicleSetupsEqual(base, cloneVehicleSetupSnapshot(base)), true);
});
