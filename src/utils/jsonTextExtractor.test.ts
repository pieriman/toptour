import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonObjectText, parseJsonObjectFromText } from './jsonTextExtractor';
import { parseCustomVehicleJson } from '../physics/customVehicleStorage';
import { parseTrackFromJson } from '../tracks/trackStorage';
import { VEHICLE_AI_EXAMPLE_JSON, TRACK_AI_EXAMPLE_JSON } from '../ai/promptTemplates';

describe('jsonTextExtractor', () => {
  it('parses clean JSON objects with hadNoise = false', () => {
    const res = parseJsonObjectFromText('{"name":"Test","value":42}');
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.hadNoise, false);
      assert.deepEqual(res.value, { name: 'Test', value: 42 });
    }
  });

  it('extracts JSON wrapped in markdown fences and AI intro/outro prose', () => {
    const messy = [
      'Ecco la configurazione tecnica che mi hai chiesto!',
      'Spero che funzioni bene nel tuo simulatore:',
      '',
      '```json',
      '{"name": "Fiat Panda 4x4", "notes": "Test {graffe} e \\"virgolette\\""}',
      '```',
      '',
      'Fammi sapere se vuoi affinare le sospensioni.',
    ].join('\n');

    const extracted = extractJsonObjectText(messy);
    assert.equal(extracted.ok, true);
    if (extracted.ok) {
      assert.equal(extracted.hadNoise, true);
      assert.equal(extracted.json.startsWith('{'), true);
      assert.equal(extracted.json.endsWith('}'), true);
    }

    const parsed = parseJsonObjectFromText(messy);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.value, {
        name: 'Fiat Panda 4x4',
        notes: 'Test {graffe} e "virgolette"',
      });
    }
  });

  it('extracts JSON surrounded by prose even without markdown fences', () => {
    const messy =
      'Certo! Qui sotto trovi il JSON pronto:\n{"a": 1, "nested": {"b": 2}}\nBuona guida!';
    const parsed = parseJsonObjectFromText(messy);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.hadNoise, true);
      assert.deepEqual(parsed.value, { a: 1, nested: { b: 2 } });
    }
  });

  it('handles unclosed markdown fence when JSON itself is complete', () => {
    const messy = '```json\n{"ok": true, "count": 3}';
    const parsed = parseJsonObjectFromText(messy);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.value, { ok: true, count: 3 });
    }
  });

  it('returns clear Italian errors for empty, missing brace, truncated, unclosed string, and trailing comma', () => {
    const emptyRes = parseJsonObjectFromText('   ');
    assert.equal(emptyRes.ok, false);
    if (!emptyRes.ok) assert.match(emptyRes.error, /Incolla/i);

    const noBrace = parseJsonObjectFromText('Nessun dato qui dentro.');
    assert.equal(noBrace.ok, false);
    if (!noBrace.ok) assert.match(noBrace.error, /\{/);

    const truncated = parseJsonObjectFromText('{"name": "Test", "nested": {"a": 1}');
    assert.equal(truncated.ok, false);
    if (!truncated.ok) assert.match(truncated.error, /incompleto/i);

    const unclosedStr = parseJsonObjectFromText('{"name": "Test');
    assert.equal(unclosedStr.ok, false);
    if (!unclosedStr.ok) assert.match(unclosedStr.error, /stringa/i);

    const trailingComma = parseJsonObjectFromText('{"name": "Test",}');
    assert.equal(trailingComma.ok, false);
    if (!trailingComma.ok) assert.match(trailingComma.error, /virgola finale/i);
  });

  it('integrates seamlessly with parseCustomVehicleJson and parseTrackFromJson', () => {
    const noisyVehicle = `Ecco il modello richiesto:\n\`\`\`json\n${VEHICLE_AI_EXAMPLE_JSON}\n\`\`\`\nBuon divertimento!`;
    const vehRes = parseCustomVehicleJson(noisyVehicle);
    assert.equal(vehRes.ok, true, vehRes.error);
    assert.ok(vehRes.setup);

    const noisyTrack = `Ho preparato la pista:\n\`\`\`json\n${TRACK_AI_EXAMPLE_JSON}\n\`\`\`\nFammi sapere se ti piace.`;
    const trkRes = parseTrackFromJson(noisyTrack);
    assert.equal(trkRes.ok, true, trkRes.error);
    assert.ok(trkRes.track);
  });
});
