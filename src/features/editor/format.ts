export type FormatAction =
  | "bold"
  | "italic"
  | "strikethrough"
  | "inlineCode"
  | "link"
  | "heading1"
  | "heading2"
  | "heading3"
  | "heading4"
  | "heading5"
  | "heading6"
  | "quote"
  | "bulletList"
  | "orderedList"
  | "codeBlock";

export interface FormatSelection {
  from: number;
  to: number;
}

export interface FormatResult {
  value: string;
  selection: FormatSelection;
}

interface LineInfo {
  start: number;
  end: number;
  text: string;
}

const INLINE_MARKERS: Partial<Record<FormatAction, [string, string]>> = {
  bold: ["**", "**"],
  italic: ["*", "*"],
  strikethrough: ["~~", "~~"],
  inlineCode: ["`", "`"],
};

const HEADING_RE = /^(#{1,6})\s+/;
const QUOTE_RE = /^>\s?/;
const BULLET_RE = /^[-*+]\s+/;
const ORDERED_RE = /^\d+\.\s+/;

function clampRange(doc: string, from: number, to: number): FormatSelection {
  let start = Math.max(0, Math.min(from, doc.length));
  let end = Math.max(0, Math.min(to, doc.length));
  if (start > end) [start, end] = [end, start];
  return { from: start, to: end };
}

function toggleInline(doc: string, from: number, to: number, open: string, close: string): FormatResult {
  if (from === to) {
    // 光标位于成对标记之间：再次触发即移除
    const before = doc.slice(from - open.length, from);
    const after = doc.slice(to, to + close.length);
    const partOfBold = open === "*" && doc[from - 2] === "*";
    if (before === open && after === close && !partOfBold) {
      return {
        value: doc.slice(0, from - open.length) + doc.slice(to + close.length),
        selection: { from: from - open.length, to: from - open.length },
      };
    }
    return {
      value: doc.slice(0, from) + open + close + doc.slice(to),
      selection: { from: from + open.length, to: from + open.length },
    };
  }

  const selected = doc.slice(from, to);

  if (open === "*") {
    // 斜体：两端连续星号数量相同且为奇数（1 或 3）时，去掉一层星号
    let lead = 0;
    while (selected[lead] === "*") lead++;
    let trail = 0;
    while (selected[selected.length - 1 - trail] === "*") trail++;
    if (lead === trail && (lead === 1 || lead === 3) && selected.length > lead + trail) {
      const inner = selected.slice(1, -1);
      return {
        value: doc.slice(0, from) + inner + doc.slice(to),
        selection: { from, to: from + inner.length },
      };
    }
    let leadBefore = 0;
    while (from - 1 - leadBefore >= 0 && doc[from - 1 - leadBefore] === "*") leadBefore++;
    let trailAfter = 0;
    while (to + trailAfter < doc.length && doc[to + trailAfter] === "*") trailAfter++;
    if (leadBefore === trailAfter && (leadBefore === 1 || leadBefore === 3)) {
      return {
        value: doc.slice(0, from - 1) + selected + doc.slice(to + 1),
        selection: { from: from - 1, to: to - 1 },
      };
    }
    const wrapped = "*" + selected + "*";
    return {
      value: doc.slice(0, from) + wrapped + doc.slice(to),
      selection: { from: from + 1, to: to + 1 },
    };
  }

  // 标记包含在选区内部：**text** -> text
  if (
    selected.length >= open.length + close.length &&
    selected.startsWith(open) &&
    selected.endsWith(close)
  ) {
    const inner = selected.slice(open.length, selected.length - close.length);
    return {
      value: doc.slice(0, from) + inner + doc.slice(to),
      selection: { from, to: from + inner.length },
    };
  }

  // 标记位于选区外侧：**|text|** -> text
  if (
    doc.slice(from - open.length, from) === open &&
    doc.slice(to, to + close.length) === close
  ) {
    return {
      value: doc.slice(0, from - open.length) + selected + doc.slice(to + close.length),
      selection: { from: from - open.length, to: to - open.length },
    };
  }

  const wrapped = open + selected + close;
  return {
    value: doc.slice(0, from) + wrapped + doc.slice(to),
    selection: { from: from + open.length, to: to + open.length },
  };
}

function applyLink(doc: string, from: number, to: number): FormatResult {
  const urlPlaceholder = "链接地址";
  if (from === to) {
    const label = "链接文字";
    const inserted = `[${label}](${urlPlaceholder})`;
    return {
      value: doc.slice(0, from) + inserted + doc.slice(to),
      selection: { from: from + 1, to: from + 1 + label.length },
    };
  }
  const selected = doc.slice(from, to);
  const inserted = `[${selected}](${urlPlaceholder})`;
  const urlStart = from + selected.length + 3;
  return {
    value: doc.slice(0, from) + inserted + doc.slice(to),
    selection: { from: urlStart, to: urlStart + urlPlaceholder.length },
  };
}

/** 取出与选区相交的整行（选区恰好止于下一行行首时不包含下一行）。 */
function linesInRange(doc: string, from: number, to: number): LineInfo[] {
  const blockStart = doc.lastIndexOf("\n", from - 1) + 1;
  let effectiveTo = to;
  if (to > from && doc[to - 1] === "\n") effectiveTo = to - 1;
  let blockEnd = doc.indexOf("\n", effectiveTo);
  if (blockEnd === -1) blockEnd = doc.length;

  const lines: LineInfo[] = [];
  let pos = blockStart;
  for (;;) {
    const nl = doc.indexOf("\n", pos);
    const end = nl === -1 || nl > blockEnd ? blockEnd : nl;
    lines.push({ start: pos, end, text: doc.slice(pos, end) });
    if (end >= blockEnd) break;
    pos = end + 1;
  }
  return lines;
}

function transformLines(
  doc: string,
  from: number,
  to: number,
  transform: (line: string, index: number, all: string[]) => string,
): FormatResult {
  const lines = linesInRange(doc, from, to);
  const all = lines.map((line) => line.text);
  const nextLines = all.map((line, index) => transform(line, index, all));
  const blockStart = lines[0].start;
  const blockEnd = lines[lines.length - 1].end;

  const shifts = lines.map((line, index) => ({
    start: line.start,
    delta: nextLines[index].length - line.text.length,
  }));
  const mapPos = (pos: number) => {
    let out = pos;
    for (const shift of shifts) {
      if (shift.start <= pos) out += shift.delta;
    }
    return out;
  };

  return {
    value: doc.slice(0, blockStart) + nextLines.join("\n") + doc.slice(blockEnd),
    selection: { from: mapPos(from), to: mapPos(to) },
  };
}

function applyHeading(doc: string, from: number, to: number, level: number): FormatResult {
  const lines = linesInRange(doc, from, to);
  const prefix = "#".repeat(level) + " ";
  const allSame = lines.every((line) => {
    const match = HEADING_RE.exec(line.text);
    return match !== null && match[1].length === level;
  });
  return transformLines(doc, from, to, (line) => {
    const match = HEADING_RE.exec(line);
    if (allSame) return match ? line.slice(match[0].length) : line;
    if (match) return prefix + line.slice(match[0].length);
    return prefix + line;
  });
}

function applyQuote(doc: string, from: number, to: number): FormatResult {
  const lines = linesInRange(doc, from, to);
  const allQuoted = lines.every((line) => QUOTE_RE.test(line.text));
  return transformLines(doc, from, to, (line) =>
    allQuoted ? line.replace(QUOTE_RE, "") : line.startsWith(">") ? line : `> ${line}`,
  );
}

function applyBulletList(doc: string, from: number, to: number): FormatResult {
  const lines = linesInRange(doc, from, to);
  const allBullet = lines.every((line) => BULLET_RE.test(line.text));
  return transformLines(doc, from, to, (line) => {
    if (allBullet) return line.replace(BULLET_RE, "");
    const withoutOrdered = line.replace(ORDERED_RE, "");
    return BULLET_RE.test(withoutOrdered) ? withoutOrdered : `- ${withoutOrdered}`;
  });
}

function applyOrderedList(doc: string, from: number, to: number): FormatResult {
  const lines = linesInRange(doc, from, to);
  const allOrdered = lines.every((line) => ORDERED_RE.test(line.text));
  return transformLines(doc, from, to, (line, index) => {
    const stripped = line.replace(BULLET_RE, "").replace(ORDERED_RE, "");
    return allOrdered ? stripped : `${index + 1}. ${stripped}`;
  });
}

function applyCodeBlock(doc: string, from: number, to: number): FormatResult {
  if (from === to) {
    const line = linesInRange(doc, from, to)[0];
    if (line.text.trim() === "") {
      const value = doc.slice(0, line.start) + "```\n\n```" + doc.slice(line.end);
      return { value, selection: { from: line.start + 4, to: line.start + 4 } };
    }
    const value = doc.slice(0, line.start) + "```\n" + line.text + "\n```" + doc.slice(line.end);
    const cursor = line.start + 4 + line.text.length;
    return { value, selection: { from: cursor, to: cursor } };
  }

  const lines = linesInRange(doc, from, to);
  const blockStart = lines[0].start;
  const blockEnd = lines[lines.length - 1].end;
  const texts = lines.map((line) => line.text);

  if (texts.length >= 2 && /^```/.test(texts[0]) && /^```\s*$/.test(texts[texts.length - 1])) {
    const inner = texts.slice(1, -1).join("\n");
    const value = doc.slice(0, blockStart) + inner + doc.slice(blockEnd);
    const selFrom = Math.min(from, blockStart);
    const selTo = Math.min(to, blockStart + inner.length);
    return { value, selection: { from: selFrom, to: selTo } };
  }

  const block = texts.join("\n");
  const value = doc.slice(0, blockStart) + "```\n" + block + "\n```" + doc.slice(blockEnd);
  return {
    value,
    selection: { from: blockStart + 4, to: blockStart + 4 + block.length },
  };
}

/**
 * 对文档的选区应用 Markdown 格式操作，返回新文档与新的选区。
 * 纯函数，不依赖 CodeMirror，便于单测。
 */
export function applyFormat(doc: string, from: number, to: number, action: FormatAction): FormatResult {
  const range = clampRange(doc, from, to);
  const start = range.from;
  const end = range.to;

  const markers = INLINE_MARKERS[action];
  if (markers) return toggleInline(doc, start, end, markers[0], markers[1]);
  if (action === "link") return applyLink(doc, start, end);
  if (action === "quote") return applyQuote(doc, start, end);
  if (action === "bulletList") return applyBulletList(doc, start, end);
  if (action === "orderedList") return applyOrderedList(doc, start, end);
  if (action === "codeBlock") return applyCodeBlock(doc, start, end);

  const level = Number(action.slice("heading".length));
  return applyHeading(doc, start, end, level);
}
