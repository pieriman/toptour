export const XBOX_MAX_RENDER_WIDTH = 1280;
export const XBOX_MAX_RENDER_HEIGHT = 720;
export const XBOX_MIN_RENDER_INTERVAL_MS = 32; // ~30 fps cap to prevent D3D11/ANGLE queue TDR on Xbox Edge
export const XBOX_GAUGE_UPLOAD_INTERVAL_MS = 260; // ~3.8 Hz cockpit cluster upload cap on Xbox Edge
export const XBOX_DROPS_UPLOAD_INTERVAL_SEC = 0.25; // 4 Hz windshield rain/snow upload cap on Xbox Edge

export interface RenderBufferSize {
  width: number;
  height: number;
}

/**
 * Computes the internal WebGL drawing-buffer size.
 * On desktop and mobile, returns the full container dimensions unchanged.
 * On Xbox Edge (1080p/4K TVs in a constrained UWP sandbox), caps the drawing buffer
 * to fit within 1280x720 while preserving aspect ratio (CSS stays width/height: 100%).
 */
export function computeCanvasRenderSize(
  cssWidth: number,
  cssHeight: number,
  isXboxBrowser: boolean
): RenderBufferSize {
  const safeW = Math.max(1, Math.round(Number.isFinite(cssWidth) ? cssWidth : 1));
  const safeH = Math.max(1, Math.round(Number.isFinite(cssHeight) ? cssHeight : 1));
  if (!isXboxBrowser) {
    return { width: safeW, height: safeH };
  }

  const scale = Math.min(
    1,
    XBOX_MAX_RENDER_WIDTH / safeW,
    XBOX_MAX_RENDER_HEIGHT / safeH
  );
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Returns true when the Xbox Edge render loop should submit a WebGL frame right now.
 * Desktop and mobile always return true (uncapped native refresh rate).
 */
export function shouldSubmitXboxFrame(
  nowMs: number,
  lastRenderMs: number,
  isXboxBrowser: boolean
): boolean {
  if (!isXboxBrowser) return true;
  if (lastRenderMs <= 0) return true;
  return nowMs - lastRenderMs >= XBOX_MIN_RENDER_INTERVAL_MS;
}

export interface WebGLDiagSnapshot {
  cause: string;
  frames: number;
  mode: string;
  camera: string;
  renderW: number;
  renderH: number;
  glError?: number;
}

/**
 * Formats a concise diagnostic tag shown only inside the error/fallback banner
 * so Xbox TV photos pinpoint the exact runtime failure instead of guessing.
 */
export function formatWebGLDiagTag(diag: WebGLDiagSnapshot): string {
  const glHex =
    typeof diag.glError === 'number' && diag.glError !== 0
      ? ` gl=0x${diag.glError.toString(16)}`
      : '';
  return `[${diag.cause} f=${diag.frames} ${diag.mode}/${diag.camera} ${diag.renderW}x${diag.renderH}${glHex}]`;
}
