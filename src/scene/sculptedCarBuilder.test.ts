import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BODY_ARCHETYPE_OPTIONS,
  GARAGE_CATALOG,
  type BodyArchetypeId,
} from '../physics/vehicleConfig';
import {
  parseCustomVehicleJson,
  sanitizeSetup,
  serializeCustomVehicleToJson,
} from '../physics/customVehicleStorage';
import { computeSetupSignature } from '../race/setupSignature';
import { buildVehicleAiPrompt } from '../ai/promptTemplates';
import { resolveCarArchetype } from './sculptedCarBuilder';

function getPreset(id: string) {
  const entry = GARAGE_CATALOG.find((g) => g.id === id);
  assert.ok(entry, `Expected preset ${id} in GARAGE_CATALOG`);
  return entry.setup;
}

test('resolveCarArchetype maps all 6 Step-1 road archetypes accurately', () => {
  assert.equal(resolveCarArchetype(getPreset('fiat_500_epoca_70')), 'bubble_classic');
  assert.equal(resolveCarArchetype(getPreset('seg_a_city_car')), 'bubble_classic');
  assert.equal(resolveCarArchetype(getPreset('city_car_ev_500e')), 'bubble_classic');

  assert.equal(resolveCarArchetype(getPreset('fiat_grande_punto_2009')), 'hatchback');
  assert.equal(resolveCarArchetype(getPreset('utilitaria_fwd')), 'hatchback');
  assert.equal(resolveCarArchetype(getPreset('seg_c_compatta_diesel')), 'hatchback');

  assert.equal(resolveCarArchetype(getPreset('seg_d_berlina_sportiva')), 'sedan_fastback');
  assert.equal(resolveCarArchetype(getPreset('seg_e_berlina_executive')), 'sedan_fastback');
  assert.equal(resolveCarArchetype(getPreset('seg_f_ammiraglia')), 'sedan_fastback');
  assert.equal(resolveCarArchetype(getPreset('elettrica_std')), 'sedan_fastback');

  assert.equal(resolveCarArchetype(getPreset('fuoristrada_4x4')), 'suv_crossover');
  assert.equal(resolveCarArchetype(getPreset('suv_elettrico_modely')), 'suv_crossover');

  assert.equal(resolveCarArchetype(getPreset('monovolume_multipla')), 'multipla_mpv');
  assert.equal(resolveCarArchetype(getPreset('exp_multipla_time_attack')), 'multipla_mpv');
  assert.equal(resolveCarArchetype(getPreset('seg_m_monovolume')), 'multipla_mpv');

  assert.equal(resolveCarArchetype(getPreset('sportiva_rwd')), 'coupe_gt');
  assert.equal(resolveCarArchetype(getPreset('auto_gt3')), 'coupe_gt');
});

test('resolveCarArchetype maps all 6 Step-2 special archetypes accurately', () => {
  assert.equal(resolveCarArchetype(getPreset('microcar_ev_ami')), 'micro_pod');
  assert.equal(resolveCarArchetype(getPreset('exp_minicar_v8_drift')), 'micro_pod');

  assert.equal(resolveCarArchetype(getPreset('furgone_lavoro_ducato')), 'van_camper');
  assert.equal(resolveCarArchetype(getPreset('furgone_camper')), 'van_camper');
  assert.equal(resolveCarArchetype(getPreset('exp_camper_circuito')), 'van_camper');

  assert.equal(resolveCarArchetype(getPreset('camion_autocarro')), 'truck_cab');
  assert.equal(resolveCarArchetype(getPreset('exp_camion_dakar')), 'truck_cab');

  assert.equal(resolveCarArchetype(getPreset('f1_1950')), 'formula_cigar');
  assert.equal(resolveCarArchetype(getPreset('f1_1960')), 'formula_cigar');

  assert.equal(resolveCarArchetype(getPreset('f1_1970')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('f1_1980_turbo')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('f1_1990_v10')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('f1_2000_v10')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('f1_2010_hybrid')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('formula_uno_gp')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('formula_e_gen1')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('formula_e_gen2')), 'formula_wing');
  assert.equal(resolveCarArchetype(getPreset('formula_e_gen3_evo')), 'formula_wing');

  assert.equal(resolveCarArchetype(getPreset('lemans_hypercar_lmh')), 'lemans_prototype');
});

test('explicit bodyArchetype overrides auto-detection, updates setupSignature, and survives JSON roundtrip', () => {
  const base = getPreset('utilitaria_fwd');
  const sigAuto = computeSetupSignature(base);

  for (const arch of BODY_ARCHETYPE_OPTIONS) {
    const overridden = {
      ...base,
      bodyShape: { ...base.bodyShape, bodyArchetype: arch as BodyArchetypeId },
    };
    assert.equal(resolveCarArchetype(overridden), arch);
    assert.notEqual(
      computeSetupSignature(overridden),
      sigAuto,
      `setupSignature must distinguish explicit bodyArchetype=${arch}`
    );

    const json = serializeCustomVehicleToJson(`Test ${arch}`, overridden);
    const parsed = parseCustomVehicleJson(json);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.setup?.bodyShape.bodyArchetype, arch);
  }

  // Invalid / legacy value safely falls back to undefined (auto)
  const legacySanitized = sanitizeSetup({
    ...base,
    bodyShape: {
      ...base.bodyShape,
      bodyArchetype: 'unknown_old_shape' as unknown as BodyArchetypeId,
    },
  });
  assert.equal(legacySanitized?.bodyShape.bodyArchetype, undefined);
});

test('AI vehicle prompt lists all 12 sculpted archetypes', () => {
  const prompt = buildVehicleAiPrompt('Citroen Ami');
  for (const arch of BODY_ARCHETYPE_OPTIONS) {
    assert.ok(prompt.includes(`"${arch}"`), `Prompt missing archetype ${arch}`);
  }
});
