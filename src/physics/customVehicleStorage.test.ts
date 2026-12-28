import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeImportedVehicleEntry,
  parseCustomVehicleJson,
  serializeCustomVehicleToJson,
} from './customVehicleStorage';
import { createSetupFromBodyType } from './vehicleConfig';

describe('customVehicleStorage JSON import/export', () => {
  it('round-trips a custom vehicle setup cleanly via JSON', () => {
    const original = createSetupFromBodyType('sportiva', {
      powerHp: 510,
      cylinders: 6,
      drivetrain: 'RWD',
      differentialType: 'lsd',
      aeroLevel: 'high',
      shiftMode: 'manual',
    });
    const json = serializeCustomVehicleToJson('Porsche 911 GT3 2022', original);
    const parsed = parseCustomVehicleJson(json);

    assert.equal(parsed.ok, true);
    assert.equal(parsed.name, 'Porsche 911 GT3 2022');
    assert.ok(parsed.setup);
    assert.equal(parsed.setup.powerHp, 510);
    assert.equal(parsed.setup.cylinders, 6);
    assert.equal(parsed.setup.drivetrain, 'RWD');
    assert.equal(parsed.setup.shiftMode, 'manual');
    assert.equal(parsed.setup.aeroLevel, 'high');
  });

  it('accepts JSON wrapped in markdown fences and bare setup objects', () => {
    const bare = createSetupFromBodyType('suv', {
      customName: 'Campagnola 4x4',
      powerHp: 90,
      drivetrain: 'AWD',
    });
    const fenced = '```json\n' + JSON.stringify(bare) + '\n```';
    const parsed = parseCustomVehicleJson(fenced);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.name, 'Campagnola 4x4');
    assert.equal(parsed.setup?.drivetrain, 'AWD');
  });

  it('clamps out-of-range values and sanitizes invalid enums safely', () => {
    const bad = JSON.stringify({
      name: 'Auto Estrema',
      setup: {
        bodyType: 'utilitaria',
        powerHp: 99999,
        drivetrain: 'UFO',
        tireCompound: 'lava',
        shiftMode: 'hyper',
        dimensions: { wheelbaseM: 99, tireSectionWidthMm: 10 },
        bodyShape: { paintColor: 'not-a-color' },
      },
    });
    const parsed = parseCustomVehicleJson(bad);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.setup?.powerHp, 1150);
    assert.equal(parsed.setup?.drivetrain, 'FWD');
    assert.equal(parsed.setup?.tireCompound, 'street');
    assert.equal(parsed.setup?.shiftMode, 'standard');
    assert.equal(parsed.setup?.dimensions.wheelbaseM, 5.2);
    assert.equal(parsed.setup?.dimensions.tireSectionWidthMm, 125);
    assert.match(parsed.setup?.bodyShape.paintColor ?? '', /^#[0-9a-fA-F]{6}$/);
  });

  it('rejects invalid JSON or unrelated objects with clear errors', () => {
    assert.equal(parseCustomVehicleJson('{bad json').ok, false);
    assert.equal(parseCustomVehicleJson('{"hello":"world"}').ok, false);
  });

  it('applies progressive _1, _2 suffixes when importing duplicate names', () => {
    const setup = createSetupFromBodyType('utilitaria', { powerHp: 50 });
    const first = computeImportedVehicleEntry('Fiat Panda 4x4', setup, []);
    assert.equal(first.savedName, 'Fiat Panda 4x4');

    const second = computeImportedVehicleEntry('Fiat Panda 4x4', setup, [first.savedName]);
    assert.equal(second.savedName, 'Fiat Panda 4x4_1');

    const third = computeImportedVehicleEntry('Fiat Panda 4x4', setup, [
      first.savedName,
      second.savedName,
    ]);
    assert.equal(third.savedName, 'Fiat Panda 4x4_2');
  });
});
