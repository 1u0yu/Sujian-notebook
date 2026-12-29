import { describe, expect, it } from "vitest";
import {
  AA_CONTRAST,
  ACCENT_OPTIONS,
  type AccentPreset,
  AMBIENT_LIGHTNESS,
  AMBIENT_SATURATION,
  BACKGROUND_OPTIONS,
  DARK_BASE_FROM,
  DARK_BASE_MIX,
  DARK_BASE_TO,
  DARK_GLOW_ALPHA,
  DEFAULT_ACCENT,
  DEFAULT_BACKGROUND,
  DEFAULT_CUSTOM_BG_FROM,
  DEFAULT_CUSTOM_BG_TO,
  GLOW_CORNER_FACTOR,
  LIGHT_GLOW_ALPHA,
  TEXT_DARK,
  TEXT_LIGHT,
  TEXT_SECONDARY_DARK,
  TEXT_SECONDARY_LIGHT,
  ambientHex,
  buildCustomBackground,
  compositeHex,
  contrastRatio,
  customBackgroundVars,
  hexToChannels,
  isCustomBackgroundLowContrast,
  mixHex,
  resolveAccent,
  resolveBackground,
  resolveHexColor,
} from "../../src/features/settings/theme";
import { readProjectFile } from "../helpers/projectFile";
import {
  backgroundAt,
  contrastOf,
  cssBlocks,
  fillOver,
  glassOver,
  hslToHex,
  luminance,
  parseChannels,
  parseGlassSurface,
  parseGlowGeometry,
  parseGradientStops,
  parseHex,
  parsePlainFill,
  toHex,
  type Rgb,
} from "../helpers/backgroundModel";

const globalCss = readProjectFile("../../src/styles/global.css");
const boardCss = readProjectFile("../../src/features/board/board.css");
const indexHtml = readProjectFile("../../index.html");
const settingsRs = readProjectFile("../../src-tauri/src/settings.rs");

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

describe("颜色工具", () => {
  it("hexToChannels 输出 rgb() 可用的通道值", () => {
    expect(hexToChannels("#e8f0fb")).toBe("232 240 251");
    expect(hexToChannels("#000000")).toBe("0 0 0");
    expect(hexToChannels("#ffffff")).toBe("255 255 255");
  });

  it("mixHex 线性混合并规整为小写 #rrggbb", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#102030", "#ffffff", 0)).toBe("#102030");
    expect(mixHex("#102030", "#ffffff", 1)).toBe("#ffffff");
    // 超出 0～1 的比例被夹紧
    expect(mixHex("#102030", "#ffffff", 7)).toBe("#ffffff");
    expect(mixHex("#102030", "#ffffff", -3)).toBe("#102030");
  });

  it("compositeHex 叠色：alpha 为 0 得到底色，为 1 得到前景色", () => {
    expect(compositeHex("#102030", "#ffffff", 0)).toBe("#102030");
    expect(compositeHex("#102030", "#ffffff", 1)).toBe("#ffffff");
    expect(compositeHex("#000000", "#ffffff", 0.5)).toBe(mixHex("#000000", "#ffffff", 0.5));
    expect(compositeHex("#102030", "#ffffff", 9)).toBe("#ffffff");
  });

  it("ambientHex 保留色相并压低饱和度与明度，灰色保持中性", () => {
    // 与 global.css 深色预设里的光斑取值一致（见下方同步测试）
    expect(hexToChannels(ambientHex("#38bdf8"))).toBe("50 87 103");
    expect(hexToChannels(ambientHex("#a78bfa"))).toBe("63 50 103");
    expect(hexToChannels(ambientHex("#f472b6"))).toBe("103 50 78");
    // 灰色没有色相：只压明度，不会被染上 0.35 的饱和度
    expect(ambientHex("#808080")).toBe("#4d4d4d");
    expect(ambientHex("#ffffff")).toBe("#4d4d4d");
  });

  it("contrastRatio 符合 WCAG 定义", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // 对称
    expect(contrastRatio("#18181b", "#f6f8fc")).toBeCloseTo(contrastRatio("#f6f8fc", "#18181b"), 10);
  });

  it("isCustomBackgroundLowContrast 以次级文字为准判断浅色自定义底色", () => {
    expect(isCustomBackgroundLowContrast(DEFAULT_CUSTOM_BG_FROM, DEFAULT_CUSTOM_BG_TO)).toBe(false);
    expect(isCustomBackgroundLowContrast("#ffffff", "#ffffff")).toBe(false);
    expect(isCustomBackgroundLowContrast("#e8e8e8", "#e8e8e8")).toBe(false);
    // 主字仍可读（#767676 对 #18181b 为 4.54:1），但次字只有 1.3:1
    expect(isCustomBackgroundLowContrast("#767676", "#767676")).toBe(true);
    expect(isCustomBackgroundLowContrast("#d0d0d0", "#d0d0d0")).toBe(true);
    // 只要有一端偏深就提示
    expect(isCustomBackgroundLowContrast("#e8f0fb", "#767676")).toBe(true);
    expect(isCustomBackgroundLowContrast("#767676", "#e8f0fb")).toBe(true);
  });

  it("customBackgroundVars：浅色直接用起止色，深色压暗并转成低饱和氛围色", () => {
    const from = "#e8f0fb";
    const to = "#f3e8ff";
    const mid = mixHex(from, to, 0.5);
    const vars = customBackgroundVars(from, to);
    expect(Object.keys(vars).sort()).toEqual([
      "--custom-from",
      "--custom-from-d",
      "--custom-glow-1",
      "--custom-glow-1-d",
      "--custom-glow-2",
      "--custom-glow-2-d",
      "--custom-glow-3",
      "--custom-glow-3-d",
      "--custom-to",
      "--custom-to-d",
    ]);
    expect(vars["--custom-from"]).toBe(from);
    expect(vars["--custom-to"]).toBe(to);
    expect(vars["--custom-from-d"]).toBe(mixHex(DARK_BASE_FROM, from, DARK_BASE_MIX));
    expect(vars["--custom-to-d"]).toBe(mixHex(DARK_BASE_TO, to, DARK_BASE_MIX));
    [from, mid, to].forEach((glow, index) => {
      expect(vars[`--custom-glow-${index + 1}`]).toBe(hexToChannels(glow));
      expect(vars[`--custom-glow-${index + 1}-d`]).toBe(hexToChannels(ambientHex(glow)));
    });
    // 纯黑、纯白、纯红绿这类极端自定义色：深色版本仍是可读的深色底
    for (const [extremeFrom, extremeTo] of [["#000000", "#000000"], ["#ffffff", "#ffffff"], ["#ff0000", "#00ff00"]]) {
      const extreme = customBackgroundVars(extremeFrom, extremeTo);
      for (const name of ["--custom-from-d", "--custom-to-d"]) {
        expect(contrastRatio(TEXT_DARK, extreme[name])).toBeGreaterThanOrEqual(AA_CONTRAST);
        expect(contrastRatio(TEXT_SECONDARY_DARK, extreme[name])).toBeGreaterThanOrEqual(AA_CONTRAST);
      }
    }
  });
});

describe("theme.ts 与 global.css 保持一致", () => {
  const blocks = cssBlocks(globalCss);

  function token(selector: string, name: string): string {
    const value = blocks.get(selector)?.get(name);
    if (value === undefined) throw new Error(`global.css 缺少 ${selector} { ${name} }`);
    return value;
  }

  it("文字色与光斑强度", () => {
    expect(token(":root", "--text")).toBe(TEXT_LIGHT);
    expect(token(":root", "--text-secondary")).toBe(TEXT_SECONDARY_LIGHT);
    expect(token(":root", "--text-muted")).toBe(TEXT_SECONDARY_LIGHT);
    expect(token(':root[data-theme="dark"]', "--text")).toBe(TEXT_DARK);
    expect(token(':root[data-theme="dark"]', "--text-secondary")).toBe(TEXT_SECONDARY_DARK);
    expect(token(':root[data-theme="dark"]', "--text-muted")).toBe(TEXT_SECONDARY_DARK);

    expect(Number(token(":root", "--glow-a"))).toBe(LIGHT_GLOW_ALPHA);
    expect(Number(token(':root[data-theme="dark"]', "--glow-a"))).toBe(DARK_GLOW_ALPHA);
    // 右下角那团光斑的强度系数
    expect(parseGlowGeometry(globalCss)[2].peak).toBe(GLOW_CORNER_FACTOR);
  });

  it("主题色：填充色 / 文字色 / 淡底 / 棱镜色 / 表面染色", () => {
    for (const accent of ACCENT_OPTIONS) {
      const light = `:root[data-accent="${accent.value}"]`;
      const dark = `:root[data-theme="dark"][data-accent="${accent.value}"]`;
      expect(token(light, "--accent"), accent.value).toBe(accent.color);
      expect(token(light, "--accent-text"), accent.value).toBe(accent.text);
      expect(token(light, "--accent-soft"), accent.value).toBe(accent.soft);
      expect(token(light, "--accent-rgb"), accent.value).toBe(hexToChannels(accent.color));
      expect(token(light, "--prism-a-rgb"), accent.value).toBe(hexToChannels(accent.prism[0]));
      expect(token(light, "--prism-b-rgb"), accent.value).toBe(hexToChannels(accent.prism[1]));

      expect(token(dark, "--accent"), accent.value).toBe(accent.darkColor);
      expect(token(dark, "--accent-text"), accent.value).toBe(accent.darkText);
      expect(token(dark, "--accent-soft"), accent.value).toBe(accent.darkSoft);
      expect(token(dark, "--accent-rgb"), accent.value).toBe(hexToChannels(accent.darkColor));
      // 深色表面染色用同色相的低饱和版本
      expect(token(dark, "--tint-a-rgb"), accent.value).toBe(hexToChannels(ambientHex(accent.prism[0])));
      expect(token(dark, "--tint-b-rgb"), accent.value).toBe(hexToChannels(ambientHex(accent.prism[1])));
    }
  });

  it("背景预设：底色与三团光斑", () => {
    const stops = (value: string) => parseGradientStops(value).map((stop) => toHex(stop.color));
    for (const preset of BACKGROUND_OPTIONS) {
      if (preset.value === "custom") continue;
      const light = `:root[data-bg="${preset.value}"]`;
      const dark = `:root[data-theme="dark"][data-bg="${preset.value}"]`;
      expect(stops(token(light, "--bg-base")), preset.value).toEqual(preset.base);
      expect(stops(token(dark, "--bg-base")), preset.value).toEqual(preset.darkBase);
      preset.glows.forEach((glow, index) => {
        expect(token(light, `--glow-${index + 1}-c`), preset.value).toBe(hexToChannels(glow));
        expect(token(dark, `--glow-${index + 1}-c`), preset.value).toBe(hexToChannels(ambientHex(glow)));
      });
    }
  });

  it("自定义背景：CSS 回退值与 customBackgroundVars 的默认值一致", () => {
    const vars = customBackgroundVars(DEFAULT_CUSTOM_BG_FROM, DEFAULT_CUSTOM_BG_TO);
    const fallback = (value: string, name: string) => {
      const match = new RegExp(`var\\(${name},\\s*([^)]+)\\)`).exec(value);
      if (!match) throw new Error(`缺少 ${name} 的回退值：${value}`);
      return match[1].trim();
    };
    const lightBase = token(':root[data-bg="custom"]', "--bg-base");
    const darkBase = token(':root[data-theme="dark"][data-bg="custom"]', "--bg-base");
    expect(fallback(lightBase, "--custom-from")).toBe(vars["--custom-from"]);
    expect(fallback(lightBase, "--custom-to")).toBe(vars["--custom-to"]);
    expect(fallback(darkBase, "--custom-from-d")).toBe(vars["--custom-from-d"]);
    expect(fallback(darkBase, "--custom-to-d")).toBe(vars["--custom-to-d"]);
    for (let index = 1; index <= 3; index++) {
      expect(fallback(token(':root[data-bg="custom"]', `--glow-${index}-c`), `--custom-glow-${index}`)).toBe(
        vars[`--custom-glow-${index}`],
      );
      expect(
        fallback(token(':root[data-theme="dark"][data-bg="custom"]', `--glow-${index}-c`), `--custom-glow-${index}-d`),
      ).toBe(vars[`--custom-glow-${index}-d`]);
    }
  });
});

describe("index.html 首帧脚本与 theme.ts 保持一致", () => {
  it("主题色 / 背景白名单与默认颜色", () => {
    const list = (name: string) => {
      const match = new RegExp(`var ${name} = \\{([^}]*)\\}`).exec(indexHtml);
      if (!match) throw new Error(`index.html 缺少 ${name} 白名单`);
      return [...match[1].matchAll(/([a-z]+):/g)].map((entry) => entry[1]);
    };
    expect(list("allowed")).toEqual(ACCENT_OPTIONS.map((option) => option.value));
    expect(list("bgAllowed")).toEqual(BACKGROUND_OPTIONS.map((option) => option.value));
    expect(indexHtml).toContain(`from.toLowerCase() : "${DEFAULT_CUSTOM_BG_FROM}"`);
    expect(indexHtml).toContain(`to.toLowerCase() : "${DEFAULT_CUSTOM_BG_TO}"`);
  });

  it("深色压暗比例与氛围色档位", () => {
    expect(indexHtml).toContain(`mix(ch("${DARK_BASE_FROM}"), fa, ${DARK_BASE_MIX})`);
    expect(indexHtml).toContain(`mix(ch("${DARK_BASE_TO}"), ta, ${DARK_BASE_MIX})`);
    expect(indexHtml).toContain(`var s = d === 0 ? 0 : ${AMBIENT_SATURATION}, l = ${AMBIENT_LIGHTNESS};`);
  });

  it("写入的 CSS 变量与 customBackgroundVars 的键一致", () => {
    // 字面量写法只有起止色四个；光斑变量在循环里拼接名字
    const literal = [...indexHtml.matchAll(/style\.setProperty\("(--[a-z-]+)",/g)].map((match) => match[1]);
    expect(literal).toEqual(["--custom-from", "--custom-to", "--custom-from-d", "--custom-to-d"]);
    expect(indexHtml).toContain('style.setProperty("--custom-glow-" + (i + 1), glows[i].join(" "));');
    expect(indexHtml).toContain('style.setProperty("--custom-glow-" + (i + 1) + "-d", ambient(glows[i]).join(" "));');
    expect(indexHtml).toContain("for (var i = 0; i < glows.length; i++) {");
  });
});

describe("后端白名单与 theme.ts 保持一致", () => {
  it("settings.rs 接受的主题色 / 背景与前端选项相同", () => {
    const accentArm = /let accent = match self\.accent\.as_str\(\) \{([\s\S]*?)=> self\.accent/.exec(settingsRs)?.[1];
    if (!accentArm) throw new Error("settings.rs 缺少 accent 白名单");
    expect([...accentArm.matchAll(/"([a-z]+)"/g)].map((match) => match[1])).toEqual(
      ACCENT_OPTIONS.map((option) => option.value),
    );

    const presets = /pub const BACKGROUND_PRESETS: \[&str; \d+\] = \[([\s\S]*?)\];/.exec(settingsRs)?.[1];
    if (!presets) throw new Error("settings.rs 缺少 BACKGROUND_PRESETS");
    expect([...presets.matchAll(/"([a-z]+)"/g)].map((match) => match[1])).toEqual(
      BACKGROUND_OPTIONS.filter((option) => option.value !== "custom").map((option) => option.value),
    );

    expect(settingsRs).toContain(`"${DEFAULT_ACCENT}".into()`);
    expect(settingsRs).toContain(`pub const DEFAULT_BACKGROUND: &str = "${DEFAULT_BACKGROUND}";`);
    expect(settingsRs).toContain(`pub const DEFAULT_CUSTOM_BG_FROM: &str = "${DEFAULT_CUSTOM_BG_FROM}";`);
    expect(settingsRs).toContain(`pub const DEFAULT_CUSTOM_BG_TO: &str = "${DEFAULT_CUSTOM_BG_TO}";`);
  });
});

describe("文字对比度（WCAG AA）", () => {
  const blocks = cssBlocks(globalCss);

  function token(selector: string, name: string): string {
    const value = blocks.get(selector)?.get(name);
    if (value === undefined) throw new Error(`global.css 缺少 ${selector} { ${name} }`);
    return value;
  }

  type Theme = "light" | "dark";
  const root = (theme: Theme) => (theme === "light" ? ":root" : ':root[data-theme="dark"]');
  const accentSelector = (theme: Theme, value: string) => `:root${theme === "dark" ? '[data-theme="dark"]' : ""}[data-accent="${value}"]`;
  const tokenOf = (theme: Theme, name: string) => token(root(theme), name);
  const fillOf = (theme: Theme, name: string) => parsePlainFill(tokenOf(theme, name));
  const glassOf = (theme: Theme) => parseChannels(tokenOf(theme, "--glass-w"));
  const surfaceOf = (name: string) => parseGlassSurface(token(":root", `--surface-${name}`));

  const geometry = parseGlowGeometry(globalCss);
  /** 窗口宽高比：竖屏便签 → 方形 → 常见窗口 → 超宽屏 */
  const ASPECTS = [0.5, 1, 1.55, 3.6];
  /** 采样点：三团光斑的圆心、四个角、中心与中段。最坏点总在光斑圆心附近，不需要全网格 */
  const CORNERS: [number, number][] = [
    [0, 0], [1, 0], [0.86, 1], [0, 1], [1, 1], [0.5, 0.5], [0.45, 0.45], [0.45, 0], [0, 0.45], [0.3, 0.7], [0.7, 0.3],
  ];
  const POINTS = ASPECTS.flatMap((aspect) => CORNERS.map(([u, v]) => ({ aspect, u, v })));

  /** 自定义背景在窗口内各采样点的颜色。 */
  function customBackgrounds(vars: Record<string, string>, dark: boolean): Rgb[] {
    const suffix = dark ? "-d" : "";
    const base = parseGradientStops(
      `linear-gradient(135deg, ${vars[`--custom-from${suffix}`]} 0%, ${vars[`--custom-to${suffix}`]} 100%)`,
    );
    const glows = [1, 2, 3].map((index) => parseChannels(vars[`--custom-glow-${index}${suffix}`]));
    const alpha = dark ? DARK_GLOW_ALPHA : LIGHT_GLOW_ALPHA;
    return POINTS.map(({ aspect, u, v }) => backgroundAt(geometry, base, glows, alpha, aspect, u, v));
  }

  /** 预设背景在窗口内各采样点的颜色（浅色 / 深色）。 */
  const presetBackgroundCache = new Map<string, { light: Rgb[]; dark: Rgb[] }>();
  function presetBackgrounds(value: string) {
    const cached = presetBackgroundCache.get(value);
    if (cached) return cached;
    const lightBase = parseGradientStops(token(`:root[data-bg="${value}"]`, "--bg-base"));
    const darkBase = parseGradientStops(token(`:root[data-theme="dark"][data-bg="${value}"]`, "--bg-base"));
    const preset = BACKGROUND_OPTIONS.find((option) => option.value === value);
    if (!preset) throw new Error(`未知背景预设：${value}`);
    const lightGlows = preset.glows.map(parseHex);
    const darkGlows = preset.glows.map((glow) => parseHex(ambientHex(glow)));
    const backgrounds = {
      light: POINTS.map(({ aspect, u, v }) => backgroundAt(geometry, lightBase, lightGlows, LIGHT_GLOW_ALPHA, aspect, u, v)),
      dark: POINTS.map(({ aspect, u, v }) => backgroundAt(geometry, darkBase, darkGlows, DARK_GLOW_ALPHA, aspect, u, v)),
    };
    presetBackgroundCache.set(value, backgrounds);
    return backgrounds;
  }

  /** 文字在所有采样点（可再叠上表面 / 填充）上的最低对比度。 */
  function worst(text: string, backgrounds: Rgb[], over?: (background: Rgb) => Rgb[]): number {
    const textLuminance = luminance(parseHex(text));
    let lowest = Infinity;
    for (const background of backgrounds) {
      for (const candidate of over ? over(background) : [background]) {
        const ratio = contrastOf(textLuminance, candidate);
        if (ratio < lowest) lowest = ratio;
      }
    }
    return lowest;
  }

  const presets = BACKGROUND_OPTIONS.filter((option) => option.value !== "custom");
  const CALLOUTS = ["tip", "important", "warning", "caution"] as const;
  const calloutFill = (name: (typeof CALLOUTS)[number]) =>
    parsePlainFill(token(`.markdown-body blockquote.callout-${name}`, "--callout-bg"));

  interface Stack {
    name: string;
    /** 文字色；null 表示按主题色解析（「强调字」取文字档，「反白字」取 --accent-contrast） */
    texts: Record<string, string | null>;
    over: (background: Rgb, accent: AccentPreset, theme: Theme) => Rgb[];
  }

  /** 样式表里实际出现的「背景 → 表面 → 填充 → 文字色」组合。 */
  function stacks(theme: Theme): Stack[] {
    const dark = theme === "dark";
    const primary = tokenOf(theme, "--text");
    const secondary = tokenOf(theme, "--text-secondary");
    const plain = { 主字: primary, 次字: secondary };
    const accentText = { 强调字: null };
    const code = Object.fromEntries(
      ["keyword", "string", "number", "comment"].map((name) => [`代码-${name}`, tokenOf(theme, `--code-${name}`)]),
    );
    const danger = { 危险字: tokenOf(theme, "--danger") };
    const glass = glassOf(theme);
    // 染色在元素左上角（起始色）与右下角（尾色）最强，两端各算一次
    const onGlass = (name: string, background: Rgb, accent: AccentPreset) => {
      const tintA = parseHex(dark ? ambientHex(accent.prism[0]) : accent.prism[0]);
      const tintB = parseHex(dark ? ambientHex(accent.prism[1]) : accent.prism[1]);
      const surface = surfaceOf(name);
      return [
        glassOver(background, surface, glass, tintA, tintB, "start"),
        glassOver(background, surface, glass, tintA, tintB, "end"),
      ];
    };
    const soft = (accent: AccentPreset) => parseHex(dark ? accent.darkSoft : accent.soft);
    const selectionAlpha = (() => {
      const match = /([\d.]+)\)$/.exec(tokenOf(theme, "--selection-bg"));
      if (!match) throw new Error("无法解析 --selection-bg");
      return Number(match[1]);
    })();

    const list: Stack[] = [];
    const add = (name: string, texts: Stack["texts"], over: Stack["over"]) => list.push({ name, texts, over });

    // —— 直接铺在背景上 ——
    add("背景", { ...plain, ...accentText }, (background) => [background]);
    add("悬停底", { ...plain, ...accentText }, (background) => [fillOver(background, fillOf(theme, "--bg-hover"))]);
    add("坞悬停底", plain, (background) => [fillOver(background, fillOf(theme, "--dock-hover"))]);
    add("柔和填充", plain, (background) => [fillOver(background, fillOf(theme, "--fill-soft"))]);
    add("输入框填充", plain, (background) => [fillOver(background, fillOf(theme, "--fill-input"))]);
    add("浮起表面", plain, (background) => [fillOver(background, fillOf(theme, "--bg-elevated"))]);
    // 代码底上只放主字与代码高亮色（围栏标记用注释色，引用块里的行内代码用主字色）
    add("代码底", { 主字: primary, ...code }, (background) => [fillOver(background, fillOf(theme, "--code-bg"))]);
    add("高亮底", { 主字: primary }, (background) => [fillOver(background, fillOf(theme, "--mark-bg"))]);
    add("危险淡底", danger, (background) => [fillOver(background, fillOf(theme, "--danger-soft"))]);
    add("选中底", { 主字: primary }, (background, accent) => [
      fillOver(background, { color: parseHex(dark ? accent.darkColor : accent.color), alpha: selectionAlpha }),
    ]);

    // —— 强调色淡底（标签、引用、提示条）——
    add("强调色淡底", { ...plain, ...accentText }, (_background, accent) => [soft(accent)]);
    add("强调色淡底 + 行内代码底", { 主字: primary, ...code }, (_background, accent) => [
      fillOver(soft(accent), fillOf(theme, "--code-bg-tinted")),
    ]);
    add("强调色淡底 + 浮层悬停底", accentText, (_background, accent) => [
      fillOver(soft(accent), fillOf(theme, "--bg-hover-raised")),
    ]);

    // —— 提示块 ——
    for (const name of CALLOUTS) {
      add(`提示块 ${name}`, { 标签: tokenOf(theme, `--callout-${name}`), 主字: primary }, (background) => [
        fillOver(background, calloutFill(name)),
      ]);
      add(`提示块 ${name} + 行内代码底`, { 主字: primary, ...code }, (background) => [
        fillOver(fillOver(background, calloutFill(name)), fillOf(theme, "--code-bg-tinted")),
      ]);
    }

    // —— 玻璃表面 ——
    for (const name of ["dock", "trough", "sheet", "pill", "card", "lens", "pop"]) {
      add(`玻璃 ${name}`, { ...plain, ...accentText, ...(name === "pop" ? danger : {}) }, (background, accent) =>
        onGlass(name, background, accent),
      );
    }
    add("弹层 + 浮层悬停底", { ...plain, ...accentText }, (background, accent) =>
      onGlass("pop", background, accent).map((color) => fillOver(color, fillOf(theme, "--bg-hover-raised"))),
    );
    add("卡片 + 浮层悬停底", plain, (background, accent) =>
      onGlass("card", background, accent).map((color) => fillOver(color, fillOf(theme, "--bg-hover-raised"))),
    );
    add("弹层 + 柔和填充", plain, (background, accent) =>
      onGlass("pop", background, accent).map((color) => fillOver(color, fillOf(theme, "--fill-soft"))),
    );
    add("弹层 + 危险淡底", danger, (background, accent) =>
      onGlass("pop", background, accent).map((color) => fillOver(color, fillOf(theme, "--danger-soft"))),
    );
    add("弹层 + 遮罩", { ...plain, ...accentText }, (background, accent) =>
      onGlass("pop", fillOver(background, fillOf(theme, "--overlay")), accent),
    );

    // —— 编辑器自绘选区：--accent-soft 画在行背景之下，行背景半透明会透出来 ——
    add("编辑器选区", { 主字: primary }, (_background, accent) => [soft(accent)]);
    add("编辑器选区 + 代码行", { 主字: primary, ...code }, (_background, accent) => [
      fillOver(soft(accent), fillOf(theme, "--code-bg")),
    ]);
    for (const name of CALLOUTS) {
      add(`编辑器选区 + 提示块 ${name}`, { 主字: primary }, (_background, accent) => [
        fillOver(soft(accent), calloutFill(name)),
      ]);
    }

    // —— 纯色控件 ——
    add("主按钮", { 反白字: null }, (_background, accent) => [parseHex(dark ? accent.darkColor : accent.color)]);
    add("主按钮悬停", { 反白字: null }, (_background, accent) => [
      parseHex(token(accentSelector(theme, accent.value), "--accent-hover")),
    ]);
    add("危险按钮", { 反白字: tokenOf(theme, "--danger-contrast") }, () => [parseHex(tokenOf(theme, "--danger"))]);
    return list;
  }

  it("样式表里出现的每种「表面 × 填充 × 文字色」组合都满足 AA", () => {
    const failures: string[] = [];
    for (const theme of ["light", "dark"] as const) {
      for (const stack of stacks(theme)) {
        for (const accent of ACCENT_OPTIONS) {
          for (const [textName, text] of Object.entries(stack.texts)) {
            const colour =
              text ??
              (textName === "强调字"
                ? theme === "dark"
                  ? accent.darkText
                  : accent.text
                : token(accentSelector(theme, accent.value), "--accent-contrast"));
            let lowest = Infinity;
            let at = "";
            for (const preset of presets) {
              const ratio = worst(colour, presetBackgrounds(preset.value)[theme], (background) =>
                stack.over(background, accent, theme),
              );
              if (ratio < lowest) {
                lowest = ratio;
                at = preset.value;
              }
            }
            if (lowest < AA_CONTRAST) {
              failures.push(`${theme} ${stack.name} ${textName} ${accent.value}（${at}）${lowest.toFixed(2)}:1`);
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("强调色淡底上的文字（标签、引用块、提示条）", () => {
    for (const accent of ACCENT_OPTIONS) {
      expect(contrastRatio(accent.text, accent.soft), `${accent.value} 浅色标签`).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(TEXT_LIGHT, accent.soft), `${accent.value} 浅色提示条`).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(TEXT_SECONDARY_LIGHT, accent.soft), `${accent.value} 浅色引用块`).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(accent.darkText, accent.darkSoft), `${accent.value} 深色标签`).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(TEXT_DARK, accent.darkSoft), `${accent.value} 深色提示条`).toBeGreaterThanOrEqual(AA_CONTRAST);
      expect(contrastRatio(TEXT_SECONDARY_DARK, accent.darkSoft), `${accent.value} 深色引用块`).toBeGreaterThanOrEqual(AA_CONTRAST);
    }
  });

  it("脑图合并条：反白字叠在压暗的强调色上", () => {
    const rule = /\.board-merge-bar \.icon-btn:hover \{([^}]*)\}/.exec(boardCss);
    if (!rule) throw new Error("board.css 缺少 .board-merge-bar .icon-btn:hover");
    const fill = /background:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(rule[1]);
    if (!fill) throw new Error("无法解析合并条悬停底色");
    const dim = { color: [Number(fill[1]), Number(fill[2]), Number(fill[3])] as Rgb, alpha: Number(fill[4]) };
    for (const theme of ["light", "dark"] as const) {
      for (const accent of ACCENT_OPTIONS) {
        const background = fillOver(parseHex(theme === "dark" ? accent.darkColor : accent.color), dim);
        const text = token(accentSelector(theme, accent.value), "--accent-contrast");
        expect(contrastOf(luminance(parseHex(text)), background), `${theme} ${accent.value}`).toBeGreaterThanOrEqual(AA_CONTRAST);
      }
    }
  });

  it("自定义背景：深色模式在全色相下都满足 AA", () => {
    for (let h = 0; h < 360; h += 15) {
      for (const s of [0, 0.5, 1]) {
        for (const l of [0, 0.25, 0.5, 0.75, 1]) {
          const colour = hslToHex(h, s, l);
          const backgrounds = customBackgrounds(customBackgroundVars(colour, colour), true);
          expect(worst(TEXT_DARK, backgrounds), `${colour} 深色主字`).toBeGreaterThanOrEqual(AA_CONTRAST);
          expect(worst(TEXT_SECONDARY_DARK, backgrounds), `${colour} 深色次字`).toBeGreaterThanOrEqual(AA_CONTRAST);
        }
      }
    }
  });

  it("自定义背景：设置面板的偏深提示不会漏报", () => {
    // 提示只看起止色本身；这里复核：提示判定为「可读」时，叠上光斑后的实际背景也满足 AA
    for (let h = 0; h < 360; h += 30) {
      for (const s of [0, 1]) {
        for (const fromL of [0.5, 0.7, 0.9, 1]) {
          for (const toL of [0.5, 0.7, 0.9, 1]) {
            const from = hslToHex(h, s, fromL);
            const to = hslToHex((h + 180) % 360, s, toL);
            if (isCustomBackgroundLowContrast(from, to)) continue;
            const backgrounds = customBackgrounds(customBackgroundVars(from, to), false);
            expect(worst(TEXT_SECONDARY_LIGHT, backgrounds), `${from} → ${to}`).toBeGreaterThanOrEqual(AA_CONTRAST);
          }
        }
      }
    }
  });
});
