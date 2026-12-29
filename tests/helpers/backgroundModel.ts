/**
 * 背景与玻璃表面的颜色模型：按 global.css 的 --app-bg 与 --surface-* 的实际写法，
 * 估算窗口内任意位置的底色，用来在单测里复核文字对比度（WCAG AA）。
 *
 * 计算方式与浏览器一致：渐变在 sRGB 通道上插值，alpha 预乘（transparent 不会把颜色带向黑），
 * 多层背景自上而下依次叠加。模型只覆盖令牌层的几何，不含文字抗锯齿等渲染细节。
 */

export type Rgb = readonly [number, number, number];

export interface ColorStop {
  color: Rgb;
  /** 0–1 */
  position: number;
}

export interface GlowGeometry {
  /** 第几团光斑（1–3），对应 --glow-N-c */
  index: number;
  /** 椭圆半径，占窗口宽 / 高的比例 */
  rx: number;
  ry: number;
  /** 圆心位置，占窗口宽 / 高的比例 */
  cx: number;
  cy: number;
  /** 圆心处与 48% 处的颜色强度系数（再乘以 --glow-a） */
  peak: number;
  mid: number;
}

export interface GlassSurface {
  /** 半透明玻璃底的不透明度 */
  glassAlpha: number;
  /** 135° 对角染色：起始色（左上）与尾色（右下）的不透明度 */
  tintAAlpha: number;
  tintBAlpha: number;
}

export interface PlainFill {
  color: Rgb;
  alpha: number;
}

export function parseHex(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** "56 189 248" 或 "255, 255, 255" → 通道值。 */
export function parseChannels(value: string): Rgb {
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 3 || parts.some((c) => !Number.isFinite(c) || c < 0 || c > 255)) {
    throw new Error(`不是合法的通道值：${value}`);
  }
  return [parts[0], parts[1], parts[2]];
}

/** WCAG 2.x 相对亮度。 */
export function luminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** 已知文字亮度时，文字与背景的对比度。 */
export function contrastOf(textLuminance: number, background: Rgb): number {
  const backgroundLuminance = luminance(background);
  return (Math.max(textLuminance, backgroundLuminance) + 0.05) / (Math.min(textLuminance, backgroundLuminance) + 0.05);
}

function over(background: Rgb, foreground: Rgb, alpha: number): Rgb {
  return [
    background[0] + (foreground[0] - background[0]) * alpha,
    background[1] + (foreground[1] - background[1]) * alpha,
    background[2] + (foreground[2] - background[2]) * alpha,
  ];
}

/** HSL（h 为角度，s / l 为 0–1）→ #rrggbb。 */
export function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * 把样式表拆成「选择器 → 属性 → 值」。同名的选择器（如 `:root` 与主题色块里的 `:root`）
 * 按出现顺序合并属性，与 CSS 的层叠结果一致。
 */
export function cssBlocks(css: string): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selectorText, body] of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const declarations = new Map<string, string>();
    for (const declaration of body.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon < 0) continue;
      declarations.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
    }
    for (const selector of selectorText.split(",")) {
      const key = selector.trim().replace(/\s+/g, " ");
      if (!key) continue;
      const props = blocks.get(key) ?? new Map<string, string>();
      for (const [name, value] of declarations) props.set(name, value);
      blocks.set(key, props);
    }
  }
  return blocks;
}

/** 解析 :root 的 --app-bg：三团大半径光斑 + 底色渐变。 */
export function parseGlowGeometry(css: string): GlowGeometry[] {
  const value = cssBlocks(css).get(":root")?.get("--app-bg");
  if (!value) throw new Error("global.css 缺少 :root { --app-bg }");
  if (!/var\(--bg-base\)\s*$/.test(value)) throw new Error("--app-bg 须以 var(--bg-base) 收尾");
  const layers = value.split("radial-gradient(").slice(1);
  if (layers.length !== 3) throw new Error(`--app-bg 须有三团光斑，实际 ${layers.length} 团`);

  const geometry = layers.map((layer): GlowGeometry => {
    const head = /^\s*([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%/.exec(layer);
    if (!head) throw new Error(`无法解析光斑的尺寸与位置：${layer}`);
    if (!/transparent\s+100%/.test(layer)) throw new Error(`光斑须在 100% 处收为 transparent：${layer}`);
    const stop = (position: string) => {
      const match = new RegExp(
        `rgb\\(var\\(--glow-(\\d)-c\\)\\s*\\/\\s*(?:calc\\(var\\(--glow-a\\)\\s*\\*\\s*([\\d.]+)\\)|var\\(--glow-a\\))\\)\\s*${position}%`,
      ).exec(layer);
      if (!match) throw new Error(`光斑缺少 ${position}% 处的色标：${layer}`);
      return { index: Number(match[1]), factor: match[2] ? Number(match[2]) : 1 };
    };
    const start = stop("0");
    const mid = stop("48");
    if (start.index !== mid.index) throw new Error(`同一团光斑的色标引用了不同的颜色：${layer}`);
    return {
      index: start.index,
      rx: Number(head[1]) / 100,
      ry: Number(head[2]) / 100,
      cx: Number(head[3]) / 100,
      cy: Number(head[4]) / 100,
      peak: start.factor,
      mid: mid.factor,
    };
  });

  const indexes = geometry.map((g) => g.index).sort();
  if (indexes.join("") !== "123") throw new Error(`光斑须依次引用 --glow-1-c / 2 / 3，实际为 ${indexes.join(" / ")}`);
  return geometry.sort((a, b) => a.index - b.index);
}

/** 解析 135° 底色渐变的色标。 */
export function parseGradientStops(value: string): ColorStop[] {
  const match = /linear-gradient\(\s*135deg\s*,([\s\S]*)\)\s*$/.exec(value.trim());
  if (!match) throw new Error(`底色须为 135° 线性渐变：${value}`);
  return match[1].split(",").map((part) => {
    const stop = /^(#[0-9a-f]{6})\s+([\d.]+)%$/.exec(part.trim());
    if (!stop) throw new Error(`无法解析渐变色标：${part.trim()}`);
    return { color: parseHex(stop[1]), position: Number(stop[2]) / 100 };
  });
}

/** 解析 --surface-*：半透明玻璃底 + 两端染色。 */
export function parseGlassSurface(value: string): GlassSurface {
  const glass = /rgba\(var\(--glass-w\),\s*([\d.]+)\)/.exec(value);
  const tintA = /rgb\(var\(--tint-a-rgb\)\s*\/\s*([\d.]+)\)\s*0%/.exec(value);
  const tintB = /rgb\(var\(--tint-b-rgb\)\s*\/\s*([\d.]+)\)\s*100%/.exec(value);
  if (!glass || !tintA || !tintB) throw new Error(`无法解析玻璃表面：${value}`);
  return { glassAlpha: Number(glass[1]), tintAAlpha: Number(tintA[1]), tintBAlpha: Number(tintB[1]) };
}

/**
 * 135° 线性渐变在窗口内 (u, v) 处的颜色；u / v 为 0–1 的归一化坐标，aspect 为窗口宽高比。
 * 渐变线从左上角（t = 0）到右下角（t = 1），t = (u·宽 + v·高) / (宽 + 高)。
 */
export function gradientAt(stops: ColorStop[], aspect: number, u: number, v: number): Rgb {
  const t = (u * aspect + v) / (aspect + 1);
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1].position) i++;
  const from = stops[i];
  const to = stops[i + 1];
  const k = Math.min(1, Math.max(0, (t - from.position) / (to.position - from.position)));
  return over(from.color, to.color, k);
}

/** 窗口内 (u, v) 处的背景色：三团光斑叠在底色渐变上。 */
export function backgroundAt(
  geometry: GlowGeometry[],
  base: ColorStop[],
  glows: Rgb[],
  glowAlpha: number,
  aspect: number,
  u: number,
  v: number,
): Rgb {
  let color = gradientAt(base, aspect, u, v);
  for (let i = geometry.length - 1; i >= 0; i--) {
    const glow = geometry[i];
    const d = Math.hypot((u - glow.cx) / glow.rx, (v - glow.cy) / glow.ry);
    if (d >= 1) continue;
    const strength = d <= 0.48 ? glow.peak + (glow.mid - glow.peak) * (d / 0.48) : glow.mid * (1 - (d - 0.48) / 0.52);
    color = over(color, glows[i], strength * glowAlpha);
  }
  return color;
}

/**
 * 玻璃表面叠在背景上。corner = "start" 取元素左上角（起始色满强度），
 * "end" 取右下角（尾色满强度）；两端各算一次即为该元素上的最坏情况。
 */
export function glassOver(
  background: Rgb,
  surface: GlassSurface,
  glass: Rgb,
  tintA: Rgb,
  tintB: Rgb,
  corner: "start" | "end",
): Rgb {
  const withGlass = over(background, glass, surface.glassAlpha);
  return corner === "start" ? over(withGlass, tintA, surface.tintAAlpha) : over(withGlass, tintB, surface.tintBAlpha);
}

/** 解析纯色填充：#rrggbb（不透明）或 rgba(r, g, b, a)。 */
export function parsePlainFill(value: string): PlainFill {
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return { color: parseHex(trimmed), alpha: 1 };
  const match = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(trimmed);
  if (!match) throw new Error(`无法解析纯色填充：${value}`);
  return { color: [Number(match[1]), Number(match[2]), Number(match[3])], alpha: Number(match[4]) };
}

export function fillOver(background: Rgb, fill: PlainFill): Rgb {
  return over(background, fill.color, fill.alpha);
}

/** 通道值（四舍五入）→ 小写 #rrggbb。 */
export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}
