import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GRAPHIC_STYLE,
  HOT_WHEELS_PALETTE,
  PASTELLO_PALETTE,
  getGraphicStyleLabel,
  isHotWheelsStyle,
  isPlasticaOpacaStyle,
} from './graphicStyle';
import { DEFAULT_ENVIRONMENT_CONFIG } from '../physics/environment';
import { resolveEffectiveSolarLightState } from '../physics/solarLighting';

test('Plastica Opaca is the default primary graphic style while Minimal and Hot Wheels are available', () => {
  assert.equal(DEFAULT_GRAPHIC_STYLE, 'motorsport_pro');
  assert.equal(isPlasticaOpacaStyle('motorsport_pro'), true);
  assert.equal(isPlasticaOpacaStyle('minimal_classic'), false);
  assert.equal(isPlasticaOpacaStyle('hot_wheels'), false);
  assert.equal(isHotWheelsStyle('hot_wheels'), true);
  assert.equal(isHotWheelsStyle('motorsport_pro'), false);
  assert.equal(getGraphicStyleLabel('motorsport_pro'), 'Plastica Opaca');
  assert.equal(getGraphicStyleLabel('minimal_classic'), 'Minimal');
  assert.equal(getGraphicStyleLabel('hot_wheels'), 'Hot Wheels');
});

test('PASTELLO_PALETTE and HOT_WHEELS_PALETTE define plinth >= 2.2m, 3 foliage tones, and distinct road contrast', () => {
  assert.ok(PASTELLO_PALETTE.buildingPlinthHeightM >= 2.2);
  assert.equal(PASTELLO_PALETTE.foliageTonesHex.length, 3);
  assert.equal(new Set(PASTELLO_PALETTE.foliageTonesHex).size, 3);

  assert.ok(HOT_WHEELS_PALETTE.buildingPlinthHeightM >= 2.2);
  assert.equal(HOT_WHEELS_PALETTE.foliageTonesHex.length, 3);
  assert.equal(new Set(HOT_WHEELS_PALETTE.foliageTonesHex).size, 3);
  assert.notEqual(HOT_WHEELS_PALETTE.asphaltDryHex, PASTELLO_PALETTE.asphaltDryHex);
  assert.equal(HOT_WHEELS_PALETTE.curbRedHex, '#e62a31');
  assert.equal(HOT_WHEELS_PALETTE.curbWhiteHex, '#ffffff');
});

test('24h astronomical solar lighting stays intact across noon, sunset, and night', () => {
  const fixedNow = new Date('2026-06-21T12:00:00Z');
  const noon = resolveEffectiveSolarLightState(
    { ...DEFAULT_ENVIRONMENT_CONFIG, lightingMode: 'manual', manualTimeMinutes: 12 * 60 },
    fixedNow
  );
  const sunset = resolveEffectiveSolarLightState(
    { ...DEFAULT_ENVIRONMENT_CONFIG, lightingMode: 'manual', manualTimeMinutes: 19.5 * 60 },
    fixedNow
  );
  const night = resolveEffectiveSolarLightState(
    { ...DEFAULT_ENVIRONMENT_CONFIG, lightingMode: 'manual', manualTimeMinutes: 2 * 60 },
    fixedNow
  );

  assert.ok(noon.solar.elevationDeg > 20, 'noon sun must be high');
  assert.ok(noon.sunIntensityMult > night.sunIntensityMult, 'noon brighter than night');
  assert.ok(sunset.goldenFactor > 0.25, 'sunset should trigger warm golden factor');
  assert.ok(night.nightFactor > 0.85, 'night should darken cleanly');
});
