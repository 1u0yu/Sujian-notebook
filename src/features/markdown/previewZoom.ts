export const PREVIEW_ZOOM_MIN = 0.6;
export const PREVIEW_ZOOM_MAX = 2.4;
export const PREVIEW_ZOOM_STEP = 0.1;

export function clampPreviewZoom(value: number): number {
  const clamped = Math.min(PREVIEW_ZOOM_MAX, Math.max(PREVIEW_ZOOM_MIN, value));
  return Math.round(clamped * 100) / 100;
}

/** Ctrl+滚轮：向上滚（deltaY < 0）放大，向下滚缩小，每次 10%。 */
export function nextPreviewZoom(current: number, deltaY: number): number {
  if (deltaY === 0) return clampPreviewZoom(current);
  return clampPreviewZoom(current + (deltaY < 0 ? PREVIEW_ZOOM_STEP : -PREVIEW_ZOOM_STEP));
}
