import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TRACK_AI_EXAMPLE_JSON,
  VEHICLE_AI_EXAMPLE_JSON,
  buildTrackAiPrompt,
  buildVehicleAiPrompt,
} from './promptTemplates';
import { parseCustomVehicleJson } from '../physics/customVehicleStorage';
import { parseTrackFromJson } from '../tracks/trackStorage';

describe('AI prompt templates', () => {
  it('embeds a vehicle example JSON that imports cleanly with parseCustomVehicleJson', () => {
    const parsed = parseCustomVehicleJson(VEHICLE_AI_EXAMPLE_JSON);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.name, 'Fiat Panda 4x4 1986');
    assert.ok(parsed.setup);
    assert.equal(parsed.setup.drivetrain, 'AWD');
    assert.equal(parsed.setup.powerHp, 50);
  });

  it('embeds a track example JSON that imports cleanly with parseTrackFromJson', () => {
    const parsed = parseTrackFromJson(TRACK_AI_EXAMPLE_JSON);
    assert.equal(parsed.ok, true);
    assert.ok(parsed.track);
    assert.equal(parsed.track.name, 'Ovale Collinare Veloce');
    assert.equal(parsed.track.biome, 'green_plains');
    assert.equal(parsed.track.terrainProfile, 'rolling_hills');
    assert.equal(parsed.track.blocks.length, 8);
    assert.equal(parsed.track.scenery?.length, 2);
  });

  it('interpolates user query into vehicle and track prompts', () => {
    const vp = buildVehicleAiPrompt('Porsche 911 GT3 2022');
    assert.match(vp, /Porsche 911 GT3 2022/);
    assert.match(vp, /vdl-vehicle-v1/);

    const tp = buildTrackAiPrompt('Replica circuito di Monza F1');
    assert.match(tp, /Replica circuito di Monza F1/);
    assert.match(tp, /vdl-track-v2/);
  });

  it('uses clear placeholder when user query is empty', () => {
    const vp = buildVehicleAiPrompt('   ');
    assert.match(vp, /SCRIVI QUI/);
    const tp = buildTrackAiPrompt('');
    assert.match(tp, /DESCRIVI QUI/);
  });
});
