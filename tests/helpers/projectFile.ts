import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * 读取仓库里的文本文件（相对 tests/helpers/），供跨文件一致性测试使用。
 * 不用 `import.meta.glob(..., { query: "?raw" })`：vitest 会把 CSS 请求清空，读不到样式表内容。
 */
export function readProjectFile(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}
