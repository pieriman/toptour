import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createConsumptionMeter,
  cycleHudMode,
  getHudButtonLabel,
  stepConsumptionMeter,
} from './hudLayoutModel';

test('cycleHudMode cycles strictly Esteso -> Snello -> Essenziale -> Esteso', () => {
  assert.equal(cycleHudMode('extended'), 'slim');
  assert.equal(cycleHudMode('slim'), 'essential');
  assert.equal(cycleHudMode('essential'), 'extended');

  assert.equal(getHudButtonLabel('extended'), 'HUD: Esteso [H]');
  assert.equal(getHudButtonLabel('slim'), 'HUD: Snello [H]');
  assert.equal(getHudButtonLabel('essential'), 'HUD: Essenziale [H]');
});

test('stepConsumptionMeter integrates average L/100km accurately and resets on refuel or resetNonce', () => {
  let meter = createConsumptionMeter(0);

  // Drive at 20 m/s (72 km/h) burning 7.2 L/h -> exact 10.0 L/100km
  for (let i = 0; i < 40; i++) {
    const res = stepConsumptionMeter(
      meter,
      0.05,
      {
        speedMs: 20,
        instantFuelRatePerHour: 7.2,
        fuelRemainingUnits: 50 - i * 0.0001,
        engineType: 'petrol',
        engineStalled: false,
      },
      0,
      false
    );
    meter = res.state;
    if (i === 39) {
      assert.equal(res.avgPer100Km, 10.0);
    }
  }

  // Paused steps do not alter distance or average
  const pausedRes = stepConsumptionMeter(
    meter,
    0.05,
    {
      speedMs: 20,
      instantFuelRatePerHour: 7.2,
      fuelRemainingUnits: 49.9,
      engineType: 'petrol',
      engineStalled: false,
    },
    0,
    true
  );
  assert.equal(pausedRes.state.distanceKm, meter.distanceKm);
  assert.equal(pausedRes.avgPer100Km, 10.0);

  // Refuel jump resets meter cleanly
  const refuelRes = stepConsumptionMeter(
    pausedRes.state,
    0.05,
    {
      speedMs: 0,
      instantFuelRatePerHour: 1.5,
      fuelRemainingUnits: 65.0,
      engineType: 'petrol',
      engineStalled: false,
    },
    0,
    false
  );
  assert.equal(refuelRes.avgPer100Km, null);
  assert.equal(refuelRes.state.distanceKm, 0);

  // Reset nonce change resets meter cleanly
  const nonceRes = stepConsumptionMeter(
    meter,
    0.05,
    {
      speedMs: 0,
      instantFuelRatePerHour: 1.5,
      fuelRemainingUnits: 49.9,
      engineType: 'petrol',
      engineStalled: false,
    },
    1,
    false
  );
  assert.equal(nonceRes.avgPer100Km, null);
});
