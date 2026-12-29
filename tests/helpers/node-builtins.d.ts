// 测试在 Node 环境（vitest）运行，但 tsconfig 没有引入 @types/node：
// 这里只声明跨文件一致性测试用到的两个内置模块，避免为测试给整个前端工程引入 Node 全局类型。
declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
}

declare module "node:url" {
  export function fileURLToPath(url: string | URL): string;
}
