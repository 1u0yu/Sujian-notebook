import { describe, expect, it } from "vitest";
import {
  ACCENT_OPTIONS,
  BACKGROUND_OPTIONS,
  DEFAULT_ACCENT,
  DEFAULT_BACKGROUND,
  DEFAULT_CUSTOM_BG_FROM,
  DEFAULT_CUSTOM_BG_TO,
  buildCustomBackground,
  resolveAccent,
  resolveBackground,
  resolveHexColor,
} from "../../src/features/settings/theme";

describe("主题色预设", () => {
  it("每个预设在设置面板里都有唯一的值与名称", () => {
    const values = ACCENT_OPTIONS.map((option) => option.value);
    const labels = ACCENT_OPTIONS.map((option) => option.label);
    expect(new Set(values).size).toBe(values.length);
    expect(new Set(labels).size).toBe(labels.length);
    expect(values).toContain(DEFAULT_ACCENT);
    expect(values).toContain("green");
  });

  it("接受所有内置主题色", () => {
    for (const option of ACCENT_OPTIONS) {
      expect(resolveAccent(option.value)).toBe(option.value);
    }
  });

  it("对缺失或未知的值回落到默认主题色", () => {
    expect(resolveAccent(null)).toBe(DEFAULT_ACCENT);
    expect(resolveAccent(undefined)).toBe(DEFAULT_ACCENT);
    expect(resolveAccent("")).toBe(DEFAULT_ACCENT);
    expect(resolveAccent("neon")).toBe(DEFAULT_ACCENT);
    expect(resolveAccent("BLUE")).toBe(DEFAULT_ACCENT);
  });
});

describe("背景主题预设与自定义背景", () => {
  it("每个背景预设都有唯一的值、名称与预览", () => {
    const values = BACKGROUND_OPTIONS.map((option) => option.value);
    const labels = BACKGROUND_OPTIONS.map((option) => option.label);
    expect(new Set(values).size).toBe(values.length);
    expect(new Set(labels).size).toBe(labels.length);
    expect(values).toContain(DEFAULT_BACKGROUND);
    expect(values).toContain("custom");
    for (const option of BACKGROUND_OPTIONS) expect(option.preview.length).toBeGreaterThan(0);
  });

  it("接受所有内置背景，缺失或未知值回落到默认背景", () => {
    for (const option of BACKGROUND_OPTIONS) expect(resolveBackground(option.value)).toBe(option.value);
    expect(resolveBackground(null)).toBe(DEFAULT_BACKGROUND);
    expect(resolveBackground("")).toBe(DEFAULT_BACKGROUND);
    expect(resolveBackground("neon")).toBe(DEFAULT_BACKGROUND);
  });

  it("resolveHexColor 规整为小写 #rrggbb 并回落到默认颜色", () => {
    expect(resolveHexColor(" #ABCDEF ", "#000000")).toBe("#abcdef");
    expect(resolveHexColor("#e8f0fb", "#000000")).toBe("#e8f0fb");
    expect(resolveHexColor(undefined, "#123456")).toBe("#123456");
    expect(resolveHexColor("#abc", "#123456")).toBe("#123456");
    expect(resolveHexColor("red", "#123456")).toBe("#123456");
    expect(resolveHexColor("#gggggg", "#123456")).toBe("#123456");
  });

  it("buildCustomBackground 起止色相同为纯色，不同为斜向渐变", () => {
    expect(buildCustomBackground("#ffffff", "#ffffff")).toBe("#ffffff");
    expect(buildCustomBackground("#e8f0fb", "#f3e8ff")).toBe(
      "linear-gradient(135deg, #e8f0fb 0%, #f3e8ff 100%)",
    );
    expect(DEFAULT_CUSTOM_BG_FROM).not.toBe(DEFAULT_CUSTOM_BG_TO);
  });
});
