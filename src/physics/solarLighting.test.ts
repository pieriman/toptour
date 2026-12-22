import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDateForLocalMinutes,
  computeSolarPosition,
  computeSunriseSunsetMinutes,
  formatMinutesHHMM,
  resolveEffectiveSolarLightState,
} from './solarLighting';

test('formatMinutesHHMM wraps cleanly across midnight', () => {
  assert.equal(formatMinutesHHMM(0), '00:00');
  assert.equal(formatMinutesHHMM(75), '01:15');
  assert.equal(formatMinutesHHMM(1439), '23:59');
  assert.equal(formatMinutesHHMM(1440), '00:00');
  assert.equal(formatMinutesHHMM(-30), '23:30');
});

test('computeSolarPosition matches Italy summer solstice noon, sunrise, sunset, and midnight', () => {
  const lat = 43.5;
  const lon = 11.3;
  const june21 = new Date(Date.UTC(2026, 5, 21, 0, 0, 0));

  const noon = computeSolarPosition(
    buildDateForLocalMinutes(12 * 60 + 15, june21, lon),
    lat,
    lon
  );
  assert.ok(noon.elevationDeg > 66 && noon.elevationDeg < 72, `expected high summer noon elev, got ${noon.elevationDeg}`);
  assert.ok(noon.azimuthDeg > 155 && noon.azimuthDeg < 205, `expected southern azimuth at noon, got ${noon.azimuthDeg}`);
  assert.ok(noon.dirY > 0.9);
  assert.ok(noon.dirZ > 0); // South maps to +Z in world coordinates

  const sunrise = computeSolarPosition(
    buildDateForLocalMinutes(6 * 60, june21, lon),
    lat,
    lon
  );
  assert.ok(sunrise.azimuthDeg < 110 && sunrise.azimuthDeg > 40, `expected eastern sunrise azimuth, got ${sunrise.azimuthDeg}`);
  assert.ok(sunrise.dirX > 0.5); // East maps to +X

  const sunset = computeSolarPosition(
    buildDateForLocalMinutes(20 * 60 + 30, june21, lon),
    lat,
    lon
  );
  assert.ok(sunset.azimuthDeg > 250 && sunset.azimuthDeg < 320, `expected western sunset azimuth, got ${sunset.azimuthDeg}`);
  assert.ok(sunset.dirX < -0.5); // West maps to -X

  const midnight = computeSolarPosition(
    buildDateForLocalMinutes(1 * 60, june21, lon),
    lat,
    lon
  );
  assert.ok(midnight.elevationDeg < -18, `expected deep negative midnight elev, got ${midnight.elevationDeg}`);
  assert.ok(midnight.dirY < 0);
});

test('computeSunriseSunsetMinutes captures winter vs summer day length in Italy', () => {
  const winter = computeSunriseSunsetMinutes(new Date(Date.UTC(2026, 11, 22)), 43.5, 11.3);
  const summer = computeSunriseSunsetMinutes(new Date(Date.UTC(2026, 5, 21)), 43.5, 11.3);
  assert.ok(winter.sunsetMin - winter.sunriseMin < 10 * 60, 'winter day should be shorter than 10h');
  assert.ok(summer.sunsetMin - summer.sunriseMin > 14.5 * 60, 'summer day should exceed 14.5h');
  assert.ok(winter.sunsetMin < 17 * 60 + 15, `expected early winter sunset, got ${formatMinutesHHMM(winter.sunsetMin)}`);
});

test('resolveEffectiveSolarLightState keeps standard mode fixed and bright', () => {
  const std = resolveEffectiveSolarLightState(
    { weather: 'sunny', lightingMode: 'standard', manualTimeMinutes: 1380 },
    new Date(Date.UTC(2026, 11, 22, 23, 0, 0))
  );
  assert.equal(std.mode, 'standard');
  assert.equal(std.phase, 'day');
  assert.equal(std.nightFactor, 0);
  assert.equal(std.lampsOnFactor, 0);
  assert.equal(std.starsOpacity, 0);
  assert.equal(std.recommendHeadlights, false);
  assert.equal(std.sunIntensityMult, 1.0);
});

test('resolveEffectiveSolarLightState produces golden hour, night stars, streetlamps, and weather blending', () => {
  const ref = new Date(Date.UTC(2026, 11, 22, 12, 0, 0));
  const { sunsetMin } = computeSunriseSunsetMinutes(ref, 43.5, 11.3);

  const golden = resolveEffectiveSolarLightState(
    { weather: 'sunny', lightingMode: 'manual', manualTimeMinutes: sunsetMin - 30 },
    ref,
    43.5,
    11.3
  );
  assert.equal(golden.phase, 'golden');
  assert.ok(golden.goldenFactor > 0.5, `expected strong goldenFactor, got ${golden.goldenFactor}`);
  assert.ok(golden.keyLightDir.y >= 0.10, 'key light pitch stays positive for long crisp shadows');
  assert.ok(golden.lampsOnFactor > 0.1, 'streetlamps begin warming up near sunset');

  const night = resolveEffectiveSolarLightState(
    { weather: 'sunny', lightingMode: 'manual', manualTimeMinutes: 22 * 60 + 30 },
    ref,
    43.5,
    11.3
  );
  assert.equal(night.phase, 'night');
  assert.ok(night.nightFactor > 0.95);
  assert.ok(night.starsOpacity > 0.9);
  assert.equal(night.lampsOnFactor, 1);
  assert.equal(night.recommendHeadlights, true);
  assert.ok(night.keyLightDir.y > 0.3, 'moon key light stays elevated for readable shadows');

  const nightStorm = resolveEffectiveSolarLightState(
    { weather: 'storm', lightingMode: 'manual', manualTimeMinutes: 22 * 60 + 30 },
    ref,
    43.5,
    11.3
  );
  assert.equal(nightStorm.starsOpacity, 0, 'storm clouds hide stars');
  assert.equal(nightStorm.lampsOnFactor, 1);
  assert.equal(nightStorm.recommendHeadlights, true);
});
