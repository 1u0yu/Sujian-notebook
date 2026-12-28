export interface OutlineItem {
  /** 在文档标题中的序号（从 0 开始），与预览端渲染出的标题节点顺序一致 */
  index: number;
  /** 标题级别 1～6 */
  level: number;
  /** 去除行内 Markdown 标记后的标题文字 */
  text: string;
  /** 1 起始的行号 */
  line: number;
  /** 标题行首在文档中的字符偏移，用于编辑态定位 */
  offset: number;
}

function cleanInline(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/\\([\\`*_{}\[\]()#+\-.!])/g, "$1")
    .trim();
}

/**
 * 从 Markdown 文本提取标题大纲：支持 ATX（#）与 Setext（===/---）标题，
 * 忽略围栏代码块（``` / ~~~）中的内容。
 */
export function extractOutline(markdown: string): OutlineItem[] {
  const lines = markdown.split("\n");
  const items: OutlineItem[] = [];
  let offset = 0;
  let fence: { char: string; len: number } | null = null;
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const lineStart = offset;
    offset += raw.length + 1;
    const line = raw.replace(/\r$/, "");

    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.char &&
        fenceMatch[1].length >= fence.len &&
        line.slice(fenceMatch[0].length).trim() === ""
      ) {
        fence = null;
      }
      i++;
      continue;
    }
    if (fenceMatch) {
      fence = { char: fenceMatch[1][0], len: fenceMatch[1].length };
      i++;
      continue;
    }

    const atx = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*$/.exec(line);
    if (atx) {
      const text = cleanInline(atx[2].replace(/[ \t]+#+[ \t]*$/, "").trim()) || "（无标题）";
      items.push({ index: items.length, level: atx[1].length, text, line: i + 1, offset: lineStart });
      i++;
      continue;
    }

    if (i + 1 < lines.length && line.trim() !== "" && !/^ {0,3}([>#]|[-*+]\s|\d+\.\s)/.test(line)) {
      const next = lines[i + 1].replace(/\r$/, "");
      const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(next);
      if (underline) {
        const text = cleanInline(line.trim()) || "（无标题）";
        items.push({
          index: items.length,
          level: underline[1][0] === "=" ? 1 : 2,
          text,
          line: i + 1,
          offset: lineStart,
        });
        offset += lines[i + 1].length + 1;
        i += 2;
        continue;
      }
    }
    i++;
  }

  return items;
}
