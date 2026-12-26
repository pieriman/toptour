import test from 'node:test';
import assert from 'node:assert/strict';
import {
  XBOX_MAX_RENDER_HEIGHT,
  XBOX_MAX_RENDER_WIDTH,
  XBOX_MIN_RENDER_INTERVAL_MS,
  computeCanvasRenderSize,
  formatWebGLDiagTag,
  shouldSubmitXboxFrame,
} from './xboxRenderProfile';

test('computeCanvasRenderSize leaves desktop and mobile resolutions unchanged', () => {
  assert.deepEqual(computeCanvasRenderSize(1920, 1080, false), { width: 1920, height: 1080 });
  assert.deepEqual(computeCanvasRenderSize(3840, 2160, false), { width: 3840, height: 2160 });
  assert.deepEqual(computeCanvasRenderSize(390, 844, false), { width: 390, height: 844 });
});

test('computeCanvasRenderSize caps 1080p and 4K Xbox TV buffers to 1280x720 preserving aspect ratio', () => {
  assert.deepEqual(computeCanvasRenderSize(1920, 1080, true), {
    width: XBOX_MAX_RENDER_WIDTH,
    height: XBOX_MAX_RENDER_HEIGHT,
  });
  assert.deepEqual(computeCanvasRenderSize(3840, 2160, true), {
    width: XBOX_MAX_RENDER_WIDTH,
    height: XBOX_MAX_RENDER_HEIGHT,
  });
  // Smaller window stays untouched
  assert.deepEqual(computeCanvasRenderSize(960, 540, true), { width: 960, height: 540 });
  // Ultrawide respects width ceiling
  const wide = computeCanvasRenderSize(2560, 1080, true);
  assert.equal(wide.width, 1280);
  assert.equal(wide.height, 540);
  // Handles zero/NaN safely
  assert.deepEqual(computeCanvasRenderSize(0, Number.NaN, true), { width: 1, height: 1 });
});

test('shouldSubmitXboxFrame never throttles non-Xbox and caps Xbox to ~30fps', () => {
  assert.equal(shouldSubmitXboxFrame(100, 99, false), true);
  assert.equal(shouldSubmitXboxFrame(100, 0, true), true);
  assert.equal(shouldSubmitXboxFrame(116, 100, true), false);
  assert.equal(shouldSubmitXboxFrame(100 + XBOX_MIN_RENDER_INTERVAL_MS, 100, true), true);
});

test('formatWebGLDiagTag renders concise diagnostic metadata with optional gl error', () => {
  assert.equal(
    formatWebGLDiagTag({
      cause: 'contextlost',
      frames: 142,
      mode: 'proving_ground',
      camera: 'cockpit',
      renderW: 1280,
      renderH: 720,
      glError: 0,
    }),
    '[contextlost f=142 proving_ground/cockpit 1280x720]'
  );
  assert.equal(
    formatWebGLDiagTag({
      cause: 'render_throw',
      frames: 8,
      mode: 'track_drive',
      camera: 'external',
      renderW: 1280,
      renderH: 720,
      glError: 0x0505,
    }),
    '[render_throw f=8 track_drive/external 1280x720 gl=0x505]'
  );
});
