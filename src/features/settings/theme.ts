import type { AccentOption, BackgroundOption, Settings, ThemeOption } from "../../types";

const THEME_KEY = "sujian-theme";
const ACCENT_KEY = "sujian-accent";
const BACKGROUND_KEY = "sujian-bg";
const BACKGROUND_FROM_KEY = "sujian-bg-from";
const BACKGROUND_TO_KEY = "sujian-bg-to";

/** 合法的 #rrggbb（规整后的小写形式）。须在 BACKGROUND_OPTIONS 之前声明：预设表在模块加载时就会用到它。 */
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/;

export const DEFAULT_ACCENT: AccentOption = "blue";
export const DEFAULT_BACKGROUND: BackgroundOption = "cloud";
export const DEFAULT_CUSTOM_BG_FROM = "#e8f0fb";
export const DEFAULT_CUSTOM_BG_TO = "#f3e8ff";

/** 正文与背景的最低对比度（WCAG AA）。 */
export const AA_CONTRAST = 4.5;

/** 界面文字色（与 global.css 的 --text / --text-secondary 一致）。 */
export const TEXT_LIGHT = "#18181b";
export const TEXT_SECONDARY_LIGHT = "#64646d";
export const TEXT_DARK = "#f4f4f6";
export const TEXT_SECONDARY_DARK = "#9899a2";

/** 弥散光斑的不透明度（与 global.css 的 --glow-a 一致）：浅色为粉彩强度，深色为低饱和氛围光。 */
export const LIGHT_GLOW_ALPHA = 0.16;
export const DARK_GLOW_ALPHA = 0.15;
/** 右下角那团光斑的不透明度系数（global.css 里是 calc(var(--glow-a) * 0.85)）。 */
export const GLOW_CORNER_FACTOR = 0.85;

/** 深色模式氛围色：保留色相，饱和度 / 明度固定为这两档（与 global.css 预设里的取值一致）。 */
export const AMBIENT_SATURATION = 0.35;
export const AMBIENT_LIGHTNESS = 0.3;

/**
 * 深色模式下自定义底色的压暗比例：把自定义色按 DARK_BASE_MIX 混进深色底，保留一点色相，
 * 同时保证浅色文字（含次级文字 #9899a2）对比度 >= 4.5:1。
 * 取 0.08 而不是更大：最亮的黄色自定义底色在超宽屏右上角（光斑中心）次级文字约 4.75:1，
 * 取 0.1 时为 4.49:1，不满足 AA（tests/unit/theme.test.ts 按 global.css 的实际背景几何校验）。
 * 修改这些常量时同步修改 index.html 首帧脚本里的同名取值（同一组测试会校验）。
 */
export const DARK_BASE_MIX = 0.08;
export const DARK_BASE_FROM = "#0f1014";
export const DARK_BASE_TO = "#16131a";

export interface AccentPreset {
  value: AccentOption;
  label: string;
  /** 设置面板色点与填充用的强调色（浅色模式）。 */
  color: string;
  /** 文字用的强调色（浅色模式）：比 color 更深一档，叠上光斑后仍满足 AA。 */
  text: string;
  /** 浅色模式的强调色淡底（标签底色）。 */
  soft: string;
  /** 深色模式的强调色 / 文字色 / 淡底。 */
  darkColor: string;
  darkText: string;
  darkSoft: string;
  /** 棱镜起始色（左上）/ 尾色（右下）。 */
  prism: [string, string];
}

/** 主题色选项；与 global.css 的 [data-accent] 块一一对应（tests/unit/theme.test.ts 会校验）。 */
export const ACCENT_OPTIONS: AccentPreset[] = [
  { value: "blue", label: "海蓝", color: "#2563eb", text: "#1d4ed8", soft: "#eef4ff", darkColor: "#7aa2ff", darkText: "#7aa2ff", darkSoft: "#1e2a47", prism: ["#38bdf8", "#a78bfa"] },
  { value: "violet", label: "紫藤", color: "#7c3aed", text: "#6d28d9", soft: "#efe7fd", darkColor: "#b197fc", darkText: "#b197fc", darkSoft: "#2d2445", prism: ["#a78bfa", "#f472b6"] },
  { value: "teal", label: "青碧", color: "#0f766e", text: "#115e59", soft: "#d9f1ee", darkColor: "#5ecfc5", darkText: "#5ecfc5", darkSoft: "#173432", prism: ["#2dd4bf", "#38bdf8"] },
  { value: "rose", label: "莓红", color: "#be185d", text: "#9d174d", soft: "#fce7f3", darkColor: "#f472b6", darkText: "#f472b6", darkSoft: "#3b2130", prism: ["#f472b6", "#fdba74"] },
  { value: "amber", label: "琥珀", color: "#c2410c", text: "#9a3412", soft: "#fef0e6", darkColor: "#f59e5b", darkText: "#f59e5b", darkSoft: "#3d2a1d", prism: ["#fbbf24", "#f472b6"] },
  { value: "green", label: "松绿", color: "#2f6b4a", text: "#24573b", soft: "#e2efe7", darkColor: "#5fb884", darkText: "#5fb884", darkSoft: "#22362a", prism: ["#34d399", "#38bdf8"] },
];

const ACCENT_VALUES = new Set<string>(ACCENT_OPTIONS.map((option) => option.value));

/** 把来自设置文件 / 本地存储的任意值规整为合法的主题色。 */
export function resolveAccent(value: string | null | undefined): AccentOption {
  return value && ACCENT_VALUES.has(value) ? (value as AccentOption) : DEFAULT_ACCENT;
}

export interface BackgroundPreset {
  value: BackgroundOption;
  label: string;
  /** 135° 底色的色标（2 或 3 个），浅色模式。 */
  base: string[];
  /** 135° 底色的色标，深色模式。 */
  darkBase: string[];
  /** 三团弥散光斑的色相（左上 / 右上 / 右下）；深色模式会转成低饱和氛围色。 */
  glows: [string, string, string];
  /** 设置面板里的色块预览（浅色模式）。 */
  preview: string;
}

function gradient(stops: string[]): string {
  const positions = stops.length === 2 ? ["0%", "100%"] : ["0%", "52%", "100%"];
  return `linear-gradient(135deg, ${stops.map((stop, i) => `${stop} ${positions[i]}`).join(", ")})`;
}

function preview(base: string[], glow: string): string {
  const [r, g, b] = parseHex(glow);
  return `radial-gradient(120% 130% at 0% 0%, rgba(${r}, ${g}, ${b}, 0.55), transparent 62%), ${gradient(base)}`;
}

function preset(
  value: BackgroundOption,
  label: string,
  base: string[],
  darkBase: string[],
  glows: [string, string, string],
): BackgroundPreset {
  return { value, label, base, darkBase, glows, preview: preview(base, glows[0]) };
}

/** 背景主题选项；与 global.css 的 [data-bg] 块一一对应（tests/unit/theme.test.ts 会校验）。 */
export const BACKGROUND_OPTIONS: BackgroundPreset[] = [
  preset("cloud", "云白", ["#f6f8fc", "#f4f2fb", "#faf3f7"], ["#0f1014", "#121318", "#16131a"], ["#38bdf8", "#a78bfa", "#f472b6"]),
  preset("warm", "暖沙", ["#fdf8f1", "#fbf3ea"], ["#17140f", "#1c1812"], ["#fbbf24", "#fb923c", "#f472b6"]),
  preset("mist", "雾蓝", ["#f1f6fd", "#eef4fc"], ["#0e1420", "#121b2c"], ["#38bdf8", "#60a5fa", "#a78bfa"]),
  preset("mint", "薄荷", ["#effaf5", "#ebf8f2"], ["#0c1a16", "#10231e"], ["#34d399", "#2dd4bf", "#38bdf8"]),
  preset("blush", "樱粉", ["#fdf1f6", "#fcf1f6"], ["#1f1218", "#291620"], ["#f472b6", "#fb7185", "#c4b5fd"]),
  preset("lavender", "暮紫", ["#f5f1fd", "#f4f0fe"], ["#15111f", "#1d1730"], ["#a78bfa", "#c084fc", "#f472b6"]),
  preset("sunrise", "日出", ["#fff1e3", "#ffeef3", "#f6f1ff"], ["#221712", "#241623", "#1b1830"], ["#fdba74", "#f472b6", "#a78bfa"]),
  preset("aurora", "极光", ["#e6faf4", "#eef4ff", "#f7f2ff"], ["#0c1f1c", "#0f1c30", "#1b1630"], ["#2dd4bf", "#38bdf8", "#a78bfa"]),
  preset("coast", "海岸", ["#e8f6ff", "#f0f4ff", "#f8f2ff"], ["#0d1a26", "#111830", "#1c1630"], ["#38bdf8", "#818cf8", "#f0abfc"]),
  // 自定义：起止色即底色；深色底与光斑由 customBackgroundVars() 按同一组常量派生，CSS 里的回退值与此一致
  preset(
    "custom",
    "自定义",
    [DEFAULT_CUSTOM_BG_FROM, DEFAULT_CUSTOM_BG_TO],
    [mixHex(DARK_BASE_FROM, DEFAULT_CUSTOM_BG_FROM, DARK_BASE_MIX), mixHex(DARK_BASE_TO, DEFAULT_CUSTOM_BG_TO, DARK_BASE_MIX)],
    [DEFAULT_CUSTOM_BG_FROM, mixHex(DEFAULT_CUSTOM_BG_FROM, DEFAULT_CUSTOM_BG_TO, 0.5), DEFAULT_CUSTOM_BG_TO],
  ),
];

const BACKGROUND_VALUES = new Set<string>(BACKGROUND_OPTIONS.map((option) => option.value));

/** 把来自设置文件 / 本地存储的任意值规整为合法的背景主题。 */
export function resolveBackground(value: string | null | undefined): BackgroundOption {
  return value && BACKGROUND_VALUES.has(value) ? (value as BackgroundOption) : DEFAULT_BACKGROUND;
}

/** 把颜色规整为小写 #rrggbb；缺失或非法时回落到 fallback。 */
export function resolveHexColor(value: string | null | undefined, fallback: string): string {
  const normalized = value?.trim().toLowerCase() ?? "";
  return HEX_COLOR_RE.test(normalized) ? normalized : fallback;
}

/** 起止色相同 → 纯色；不同 → 135° 斜向渐变。 */
export function buildCustomBackground(from: string, to: string): string {
  return from === to ? from : `linear-gradient(135deg, ${from} 0%, ${to} 100%)`;
}

/** #rrggbb → [r, g, b]；非法值按黑色处理（调用方应先用 resolveHexColor 规整）。 */
function parseHex(hex: string): [number, number, number] {
  const normalized = hex.trim().toLowerCase();
  if (!HEX_COLOR_RE.test(normalized)) return [0, 0, 0];
  const n = parseInt(normalized.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** #rrggbb → "r g b" 通道串，供 CSS 的 rgb(var(--x) / a) 使用。 */
export function hexToChannels(hex: string): string {
  return parseHex(hex).join(" ");
}

/** 两个 #rrggbb 按 ratio 线性混合（0 = 全 a，1 = 全 b），结果为小写 #rrggbb。 */
export function mixHex(a: string, b: string, ratio: number): string {
  const from = parseHex(a);
  const to = parseHex(b);
  const t = Math.min(1, Math.max(0, ratio));
  return toHex([
    Math.round(from[0] + (to[0] - from[0]) * t),
    Math.round(from[1] + (to[1] - from[1]) * t),
    Math.round(from[2] + (to[2] - from[2]) * t),
  ]);
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

function hslToRgb([h, s, l]: [number, number, number]): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgb.map((v) => Math.round((v + m) * 255)) as [number, number, number];
}

/** 深色模式的氛围色：保留色相，把饱和度 / 明度压到固定档位；灰色没有色相，保持中性。 */
export function ambientHex(hex: string): string {
  const [h, s] = rgbToHsl(parseHex(hex));
  return toHex(hslToRgb([h, s === 0 ? 0 : AMBIENT_SATURATION, AMBIENT_LIGHTNESS]));
}

/** 叠在底色上的半透明色：alpha 为 0 得到底色，为 1 得到前景色。 */
export function compositeHex(background: string, foreground: string, alpha: number): string {
  return mixHex(background, foreground, Math.min(1, Math.max(0, alpha)));
}

/**
 * 自定义背景写入根元素的 CSS 变量：
 * 浅色直接用起止色作底；深色把起止色混进深色底（保留色相、保证浅色文字可读），
 * 光斑在深色下同样转成低饱和氛围色。三团光斑取起始色 / 中段混色 / 尾色。
 * 变量名与 global.css 的 [data-bg="custom"] 对应；index.html 首帧脚本写入同一组变量。
 */
export function customBackgroundVars(from: string, to: string): Record<string, string> {
  const mid = mixHex(from, to, 0.5);
  const glows = [from, mid, to];
  const vars: Record<string, string> = {
    "--custom-from": from,
    "--custom-to": to,
    "--custom-from-d": mixHex(DARK_BASE_FROM, from, DARK_BASE_MIX),
    "--custom-to-d": mixHex(DARK_BASE_TO, to, DARK_BASE_MIX),
  };
  glows.forEach((glow, index) => {
    vars[`--custom-glow-${index + 1}`] = hexToChannels(glow);
    vars[`--custom-glow-${index + 1}-d`] = hexToChannels(ambientHex(glow));
  });
  return vars;
}

/**
 * 浅色模式下自定义底色是否偏深到文字对比度不足 AA。
 * 以最浅一级的次级文字为准（它对底色最敏感）；只看底色本身（不含玻璃表面与光斑），
 * 设置面板据此提示用户换色或改用深色主题。
 */
export function isCustomBackgroundLowContrast(from: string, to: string): boolean {
  return contrastRatio(TEXT_SECONDARY_LIGHT, from) < AA_CONTRAST || contrastRatio(TEXT_SECONDARY_LIGHT, to) < AA_CONTRAST;
}

/** WCAG 2.x 相对亮度（#rrggbb）。 */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 两种颜色的对比度（1～21）；正文与背景需 >= 4.5 才满足 WCAG AA。 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 应用背景主题：预设写入 data-bg，自定义起止色写入 CSS 变量，并缓存到 localStorage 供首帧读取。 */
export function applyBackground(
  settings: Pick<Settings, "background" | "customBackgroundFrom" | "customBackgroundTo">,
): void {
  const root = document.documentElement;
  const background = resolveBackground(settings.background);
  const from = resolveHexColor(settings.customBackgroundFrom, DEFAULT_CUSTOM_BG_FROM);
  const to = resolveHexColor(settings.customBackgroundTo, DEFAULT_CUSTOM_BG_TO);
  if (root.getAttribute("data-bg") !== background) {
    root.classList.add("theme-transition");
    root.setAttribute("data-bg", background);
    window.setTimeout(() => root.classList.remove("theme-transition"), 260);
  }
  const vars = customBackgroundVars(from, to);
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  try {
    localStorage.setItem(BACKGROUND_KEY, background);
    localStorage.setItem(BACKGROUND_FROM_KEY, from);
    localStorage.setItem(BACKGROUND_TO_KEY, to);
  } catch {
    // 忽略存储失败
  }
}

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

export function resolveTheme(option: ThemeOption): "light" | "dark" {
  if (option === "system") return systemPrefersDark() ? "dark" : "light";
  return option;
}

export function applyTheme(option: ThemeOption): void {
  const resolved = resolveTheme(option);
  const root = document.documentElement;
  if (root.getAttribute("data-theme") !== resolved) {
    root.classList.add("theme-transition");
    root.setAttribute("data-theme", resolved);
    window.setTimeout(() => root.classList.remove("theme-transition"), 260);
  }
  try {
    localStorage.setItem(THEME_KEY, option);
  } catch {
    // 忽略存储失败
  }
}

export function applyAccent(option: AccentOption): void {
  const accent = resolveAccent(option);
  const root = document.documentElement;
  if (root.getAttribute("data-accent") !== accent) {
    root.classList.add("theme-transition");
    root.setAttribute("data-accent", accent);
    window.setTimeout(() => root.classList.remove("theme-transition"), 260);
  }
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // 忽略存储失败
  }
}

/** 跟随系统主题变化；返回取消监听函数。 */
export function watchSystemTheme(option: ThemeOption): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const listener = () => {
    if (option === "system") applyTheme("system");
  };
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
