import { describe, expect, it } from "vitest";
import {
  PREVIEW_ZOOM_MAX,
  PREVIEW_ZOOM_MIN,
  clampPreviewZoom,
  nextPreviewZoom,
} from "../../src/features/markdown/previewZoom";

describe("preview zoom", () => {
  it("zooms in and out by 10% per wheel step", () => {
    expect(nextPreviewZoom(1, -100)).toBe(1.1);
    expect(nextPreviewZoom(1.1, 100)).toBe(1);
  });

  it("clamps to the allowed range", () => {
    expect(nextPreviewZoom(PREVIEW_ZOOM_MAX, -100)).toBe(PREVIEW_ZOOM_MAX);
    expect(nextPreviewZoom(PREVIEW_ZOOM_MIN, 100)).toBe(PREVIEW_ZOOM_MIN);
    expect(clampPreviewZoom(5)).toBe(PREVIEW_ZOOM_MAX);
    expect(clampPreviewZoom(0)).toBe(PREVIEW_ZOOM_MIN);
  });

  it("ignores zero delta and avoids floating point drift", () => {
    expect(nextPreviewZoom(1.1, 0)).toBe(1.1);
    expect(nextPreviewZoom(0.6, 0)).toBe(0.6);
  });
});
