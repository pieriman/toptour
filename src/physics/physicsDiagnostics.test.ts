import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AB_COHERENCE_SPECS,
  PHYSICS_DIAGNOSTIC_SPECS,
  runAllAbCoherenceTestsSync,
  runAllPhysicsDiagnosticsSync,
  runPhysicsDiagnosticSuite,
} from './physicsDiagnostics';
import { computeSetupSignature } from '../race/setupSignature';
import { createSetupFromBodyType, cycleAidLevel, normalizeAidLevel } from './vehicleConfig';

test('Banco Prova Fisica: all 12 isolated real physics tests pass within expected engineering bounds', async () => {
  assert.equal(PHYSICS_DIAGNOSTIC_SPECS.length, 12);

  const syncResults = runAllPhysicsDiagnosticsSync();
  assert.equal(syncResults.length, 12);

  for (const res of syncResults) {
    assert.equal(
      res.passed,
      true,
      `Test #${res.order} (${res.title}) failed: measured=${res.measuredValue}, expected=${res.expectedRange}`
    );
  }

  let progressCalls = 0;
  const asyncResults = await runPhysicsDiagnosticSuite((completed, total) => {
    progressCalls += 1;
    assert.equal(total, 12);
    assert.equal(completed, progressCalls);
  });
  assert.equal(progressCalls, 12);
  assert.equal(asyncResults.every((r) => r.passed), true);
});

test('v2.12.0: 3-level electronic aids backwards compatibility & 7 A/B coherence tests pass', () => {
  // Backwards compatibility: true -> full, false -> off, cycle off->sport->full->off
  assert.equal(normalizeAidLevel(true), 'full');
  assert.equal(normalizeAidLevel(false), 'off');
  assert.equal(cycleAidLevel('off'), 'sport');
  assert.equal(cycleAidLevel('sport'), 'full');
  assert.equal(cycleAidLevel('full'), 'off');

  const legacyOn = createSetupFromBodyType('utilitaria', { aids: { abs: true, tcs: false, esp: true } });
  const canonFull = createSetupFromBodyType('utilitaria', { aids: { abs: 'full', tcs: 'off', esp: 'full' } });
  const canonSport = createSetupFromBodyType('utilitaria', { aids: { abs: 'sport', tcs: 'sport', esp: 'sport' } });
  assert.equal(computeSetupSignature(legacyOn), computeSetupSignature(canonFull));
  assert.notEqual(computeSetupSignature(canonFull), computeSetupSignature(canonSport));

  // All 7 A/B coherence tests
  assert.equal(AB_COHERENCE_SPECS.length, 7);
  const abResults = runAllAbCoherenceTestsSync();
  assert.equal(abResults.length, 7);
  for (const res of abResults) {
    assert.equal(
      res.passed,
      true,
      `A/B Test #${res.order} (${res.title}) failed: measured=${res.measuredValue}, expected=${res.expectedRange}`
    );
  }
});
