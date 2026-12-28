/** Markdown 图片地址解析（纯函数，便于测试）。 */

export type FileSrcConverter = (path: string) => string;

const ASSET_PREFIX = "assets/";

/**
 * 把正文中的图片地址解析为 webview 可加载的地址：
 * - 站外/协议地址（http、https、data 等）原样返回；
 * - 传入 `baseDir`（外部 Markdown 文件所在目录）时，相对路径按该目录解析、绝对路径直接转换；
 * - 否则以 `assets/` 开头的相对路径拼接数据目录后经 `convertFileSrc` 转为 asset 协议地址；
 * - 没有对应目录信息时原样返回。
 */
export function resolveImageSrc(
  src: string | undefined,
  dataDir: string | undefined,
  convertFileSrc: FileSrcConverter,
  baseDir?: string,
): string {
  if (!src) return "";
  const normalized = src.replace(/\\/g, "/");
  const isDriveAbsolute = /^[A-Za-z]:\//.test(normalized);
  const isAbsolute = isDriveAbsolute || normalized.startsWith("/");
  const isProtocol = !isDriveAbsolute && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized);
  if (isProtocol || normalized.startsWith("//")) return normalized;

  if (baseDir) {
    if (isAbsolute) return convertFileSrc(normalized);
    const base = baseDir.replace(/\\/g, "/").replace(/\/+$/, "");
    return convertFileSrc(`${base}/${normalized.replace(/^\.\//, "")}`);
  }
  if (isAbsolute) return normalized;
  if (!dataDir || !normalized.startsWith(ASSET_PREFIX)) return normalized;
  const base = dataDir.replace(/\\/g, "/").replace(/\/+$/, "");
  return convertFileSrc(`${base}/${normalized}`);
}

/** 判断是否为可插入的图片文件（按 MIME 或扩展名兜底）。 */
export function isImageFile(file: { type?: string; name?: string }): boolean {
  if (file.type && file.type.startsWith("image/")) return true;
  const name = (file.name ?? "").toLowerCase();
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(name);
}

/** 为无标题图片生成可读的 alt 文本。 */
export function imageAlt(name: string | undefined): string {
  const base = (name ?? "").replace(/\.[^.]+$/, "").trim();
  return base || "图片";
}
