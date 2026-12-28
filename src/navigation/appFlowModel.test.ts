import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DRIVE_DESTINATION_CATALOG,
  buildProgressiveVehicleName,
  shouldShowProvingGroundShortcut,
} from './appFlowModel';

describe('appFlowModel', () => {
  it('returns trimmed name when unused', () => {
    assert.equal(buildProgressiveVehicleName('  Mia Auto  ', ['Altra Auto']), 'Mia Auto');
  });

  it('appends progressive _1, _2 suffixes case-insensitively on duplicate names', () => {
    assert.equal(buildProgressiveVehicleName('Mia Auto', ['Mia Auto']), 'Mia Auto_1');
    assert.equal(
      buildProgressiveVehicleName('mia auto', ['Mia Auto', 'Mia Auto_1']),
      'mia auto_2'
    );
    assert.equal(
      buildProgressiveVehicleName('Sportiva', ['sportiva', 'SPORTIVA_1', 'Sportiva_3']),
      'Sportiva_2'
    );
  });

  it('falls back cleanly when name is blank', () => {
    assert.equal(buildProgressiveVehicleName('   ', []), 'Veicolo Personalizzato');
    assert.equal(
      buildProgressiveVehicleName('', ['Veicolo Personalizzato']),
      'Veicolo Personalizzato_1'
    );
  });

  it('hides Proving Ground shortcut in non-proving-ground driving modes', () => {
    assert.equal(shouldShowProvingGroundShortcut('proving_ground'), true);
    assert.equal(shouldShowProvingGroundShortcut('track_drive'), false);
    assert.equal(shouldShowProvingGroundShortcut('real_world_drive'), false);
    assert.equal(shouldShowProvingGroundShortcut('time_attack'), false);
    assert.equal(shouldShowProvingGroundShortcut('free_roam'), false);
    assert.equal(shouldShowProvingGroundShortcut('academy'), false);
  });

  it('exposes all 5 Guida destinations in DRIVE_DESTINATION_CATALOG', () => {
    const ids = DRIVE_DESTINATION_CATALOG.map((d) => d.id);
    assert.deepEqual(ids, [
      'proving_ground',
      'test_track',
      'academy',
      'choose_track',
      'free_roam',
    ]);
  });
});
