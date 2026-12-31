import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  resolveEffectiveSurfaceSpec,
} from '../physics/environment';
import {
  PROVING_GROUND_ZONES,
  SURFACE_CATALOG,
  getZoneSurfaceTypeAt,
} from '../physics/surfaces';
import {
  MAX_SKID_SEGMENTS,
  resolveWheelTrackMarkStyle,
} from './tireEffects';

test('MAX_SKID_SEGMENTS fits comfortably inside Uint16Array vertex indices', () => {
  assert.equal(MAX_SKID_SEGMENTS, 6400);
  assert.ok(MAX_SKID_SEGMENTS * 4 < 65535);
});

test('resolveWheelTrackMarkStyle keeps dry asphalt slip-only and leaves continuous matte ruts on mud/grass/gravel', () => {
  // Dry asphalt normal rolling -> no mark
  const dryRoll = resolveWheelTrackMarkStyle({
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    isBlackIce: false,
    surfaceWetness: 0,
    isSnowingWeather: false,
    isRainingWeather: false,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.05,
    frictionKw: 1.0,
  });
  assert.equal(dryRoll.emit, false);

  // Dry asphalt hard lockup / drift -> black rubber mark
  const drySlip = resolveWheelTrackMarkStyle({
    surfaceType: 'dry_asphalt',
    surfaceLevel: 2,
    isBlackIce: false,
    surfaceWetness: 0,
    isSnowingWeather: false,
    isRainingWeather: false,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.55,
    frictionKw: 16,
  });
  assert.equal(drySlip.emit, true);
  assert.ok(drySlip.r < 0.1 && drySlip.alpha >= 0.45);

  // Mud Lv.1 -> lighter dry earth; Mud Lv.3 -> darker deep matte mud
  const mud1 = resolveWheelTrackMarkStyle({
    surfaceType: 'dirt_mud',
    surfaceLevel: 1,
    isBlackIce: false,
    surfaceWetness: 0,
    isSnowingWeather: false,
    isRainingWeather: false,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.02,
    frictionKw: 0.5,
  });
  const mud3 = resolveWheelTrackMarkStyle({
    surfaceType: 'dirt_mud',
    surfaceLevel: 3,
    isBlackIce: false,
    surfaceWetness: 0,
    isSnowingWeather: false,
    isRainingWeather: false,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.02,
    frictionKw: 0.5,
  });
  assert.equal(mud1.emit, true);
  assert.equal(mud3.emit, true);
  assert.ok(mud3.r < mud1.r);
  assert.ok(mud3.alpha > mud1.alpha);

  // Grass Lv.1 dry subtle -> Grass Lv.3/rain deep soil ruts
  const grass1 = resolveWheelTrackMarkStyle({
    surfaceType: 'grass',
    surfaceLevel: 1,
    isBlackIce: false,
    surfaceWetness: 0,
    isSnowingWeather: false,
    isRainingWeather: false,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.02,
    frictionKw: 0.5,
  });
  const grass3Rain = resolveWheelTrackMarkStyle({
    surfaceType: 'grass',
    surfaceLevel: 3,
    isBlackIce: false,
    surfaceWetness: 0.8,
    isSnowingWeather: false,
    isRainingWeather: true,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.05,
    frictionKw: 0.8,
  });
  assert.equal(grass1.emit, true);
  assert.equal(grass3Rain.emit, true);
  assert.ok(grass3Rain.alpha > grass1.alpha + 0.3);
  assert.ok(grass3Rain.r < grass1.r);

  // Gravel emits continuous darkened aggregate tracks
  const gravel2 = resolveWheelTrackMarkStyle({
    surfaceType: 'gravel',
    surfaceLevel: 2,
    isBlackIce: false,
    surfaceWetness: 0,
    isSnowingWeather: false,
    isRainingWeather: false,
    hasLoad: true,
    isMovingOrSpinning: true,
    slipExcess: 0.03,
    frictionKw: 0.6,
  });
  assert.equal(gravel2.emit, true);
  assert.ok(gravel2.alpha > 0.2 && gravel2.alpha < 0.7);
});

test('PROVING_GROUND_ZONES exposes 6 contiguous lanes covering [-180, 180] including gravel', () => {
  assert.equal(PROVING_GROUND_ZONES.length, 6);
  assert.equal(PROVING_GROUND_ZONES[0].xMin, -180);
  assert.equal(PROVING_GROUND_ZONES[5].xMax, 180);
  assert.equal(getZoneSurfaceTypeAt(-155, null), 'dirt_mud');
  assert.equal(getZoneSurfaceTypeAt(-105, null), 'gravel');
  assert.equal(getZoneSurfaceTypeAt(-55, null), 'wet_asphalt');
  assert.equal(getZoneSurfaceTypeAt(0, null), 'dry_asphalt');
  assert.equal(getZoneSurfaceTypeAt(65, null), 'snow_ice');
  assert.equal(getZoneSurfaceTypeAt(140, null), 'grass');
});

test('weather darkens/weights gravel in rain and freezes wet gravel below zero', () => {
  const baseGravel = SURFACE_CATALOG.gravel.levels[2];
  const dry = resolveEffectiveSurfaceSpec(
    baseGravel,
    { ...DEFAULT_ENVIRONMENT_CONFIG, weather: 'sunny', temperatureC: 20 },
    0
  );
  const wet = resolveEffectiveSurfaceSpec(
    baseGravel,
    { ...DEFAULT_ENVIRONMENT_CONFIG, weather: 'light_rain', temperatureC: 12 },
    0.85
  );
  const frozen = resolveEffectiveSurfaceSpec(
    baseGravel,
    { ...DEFAULT_ENVIRONMENT_CONFIG, weather: 'snow', temperatureC: -5 },
    0.85
  );
  assert.ok(wet.surface.peakGripMu < dry.surface.peakGripMu);
  assert.ok(wet.surface.rollingResistanceCoeff > dry.surface.rollingResistanceCoeff);
  assert.ok(frozen.surface.peakGripMu < wet.surface.peakGripMu);
  assert.equal(frozen.isBlackIce, true);
});
