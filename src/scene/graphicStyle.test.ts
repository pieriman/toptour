import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARGILLA_PALETTE,
  DEFAULT_GRAPHIC_STYLE,
  PASTELLO_PALETTE,
  getGraphicStyleLabel,
  isArgillaStyle,
  isPastelloStyle,
} from './graphicStyle';
import { DEFAULT_ENVIRONMENT_CONFIG } from '../physics/environment';
import { resolveEffectiveSolarLightState } from '../physics/solarLighting';

test('Pastello is the default primary graphic style while Minimal and Argilla are available', () => {
  assert.equal(DEFAULT_GRAPHIC_STYLE, 'motorsport_pro');
  assert.equal(isPastelloStyle('motorsport_pro'), true);
  assert.equal(isPastelloStyle('minimal_classic'), false);
  assert.equal(isPastelloStyle('argilla'), false);
  assert.equal(isArgillaStyle('argilla'), true);
  assert.equal(isArgillaStyle('motorsport_pro'), false);
  assert.equal(getGraphicStyleLabel('motorsport_pro'), 'Pastello');
  assert.equal(getGraphicStyleLabel('minimal_classic'), 'Minimal');
  assert.equal(getGraphicStyleLabel('argilla'), 'Argilla');
});

test('PASTELLO_PALETTE and ARGILLA_PALETTE define plinth >= 2.2m, 3 foliage tones, and warm clay hues', () => {
  assert.ok(PASTELLO_PALETTE.buildingPlinthHeightM >= 2.2);
  assert.equal(PASTELLO_PALETTE.foliageTonesHex.length, 3);
  assert.equal(new Set(PASTELLO_PALETTE.foliageTonesHex).size, 3);
  assert.equal(PASTELLO_PALETTE.curbCoralHex.toLowerCase(), '#df5e55');
  assert.equal(PASTELLO_PALETTE.curbWhiteHex.toLowerCase(), '#f4f2ec');
  assert.equal(PASTELLO_PALETTE.asphaltDryCss.toLowerCase(), '#4b535f');
  assert.equal(PASTELLO_PALETTE.grassSageCss.toLowerCase(), '#86ab71');
  assert.ok(PASTELLO_PALETTE.buildingWallHouse.length >= 4);
  assert.ok(PASTELLO_PALETTE.buildingWallApartment.length >= 4);

  assert.ok(ARGILLA_PALETTE.buildingPlinthHeightM >= 2.2);
  assert.equal(ARGILLA_PALETTE.foliageTonesHex.length, 3);
  assert.equal(new Set(ARGILLA_PALETTE.foliageTonesHex).size, 3);
  assert.equal(ARGILLA_PALETTE.asphaltDryCss.toLowerCase(), '#52565b');
  assert.equal(ARGILLA_PALETTE.grassMeadowCss.toLowerCase(), '#7aa05b');
  assert.equal(ARGILLA_PALETTE.ochreWarmHex, 0xc9aa6e);
  assert.equal(ARGILLA_PALETTE.sandStoneHex, 0xceb796);
});

test('24h astronomical solar lighting stays intact across noon, sunset, and night', () => {
  const sampleDate = new Date('2026-06-21T12:00:00Z');
  const noon = resolveEffectiveSolarLightState(
    { ...DEFAULT_ENVIRONMENT_CONFIG, lightingMode: 'manual', manualTimeMinutes: 12 * 60 + 30 },
    sampleDate
  );
  const sunset = resolveEffectiveSolarLightState(
    { ...DEFAULT_ENVIRONMENT_CONFIG, lightingMode: 'manual', manualTimeMinutes: 20 * 60 + 45 },
    sampleDate
  );
  const night = resolveEffectiveSolarLightState(
    { ...DEFAULT_ENVIRONMENT_CONFIG, lightingMode: 'manual', manualTimeMinutes: 2 * 60 },
    sampleDate
  );

  assert.ok(noon.sunIntensityMult > 0.8, `Expected strong noon sun, got ${noon.sunIntensityMult}`);
  assert.equal(noon.nightFactor < 0.05, true);
  assert.ok(sunset.goldenFactor > 0.2 || sunset.sunDiscDir.y < 0.25, 'Expected low sunset sun');
  assert.ok(night.nightFactor > 0.8, `Expected dark nightFactor, got ${night.nightFactor}`);
  assert.ok(night.lampsOnFactor > 0.7, `Expected streetlamps on at night, got ${night.lampsOnFactor}`);
});
