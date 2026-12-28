import { describe, expect, it } from "vitest";
import { extractOutline } from "../../src/features/markdown/outline";

describe("extractOutline", () => {
  it("extracts ATX headings with levels, cleaned text and offsets", () => {
    const doc = "# 标题一\n正文\n## **加粗** 标题 ##\n### `code`";
    const items = extractOutline(doc);
    expect(items).toEqual([
      { index: 0, level: 1, text: "标题一", line: 1, offset: 0 },
      { index: 1, level: 2, text: "加粗 标题", line: 3, offset: 9 },
      { index: 2, level: 3, text: "code", line: 4, offset: 25 },
    ]);
  });

  it("ignores headings inside fenced code blocks", () => {
    const doc = "# 外部\n```md\n# 代码里的标题\n```\n~~~\n## 也是代码\n~~~\n## 末尾";
    const items = extractOutline(doc);
    expect(items.map((item) => item.text)).toEqual(["外部", "末尾"]);
    expect(items.map((item) => item.index)).toEqual([0, 1]);
  });

  it("supports setext headings and keeps heading order", () => {
    const doc = "一级\n===\n普通段落\n二级\n---\n#### 四级";
    const items = extractOutline(doc);
    expect(items.map((item) => [item.level, item.text, item.line])).toEqual([
      [1, "一级", 1],
      [2, "二级", 4],
      [4, "四级", 6],
    ]);
  });

  it("cleans links and images and falls back for empty headings", () => {
    const doc = "# [链接](https://a.b) ![图](a.png)\n## ";
    const items = extractOutline(doc);
    expect(items[0].text).toBe("链接 图");
    expect(items).toHaveLength(2);
    expect(items[1].text).toBe("（无标题）");
  });

  it("handles CRLF line endings and offsets", () => {
    const doc = "# 甲\r\n正文\r\n## 乙";
    const items = extractOutline(doc);
    expect(items.map((item) => [item.text, item.offset])).toEqual([
      ["甲", 0],
      ["乙", 9],
    ]);
  });
});
