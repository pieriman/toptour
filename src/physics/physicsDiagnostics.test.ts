import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PHYSICS_DIAGNOSTIC_SPECS,
  runAllPhysicsDiagnosticsSync,
  runPhysicsDiagnosticSuite,
} from './physicsDiagnostics';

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
