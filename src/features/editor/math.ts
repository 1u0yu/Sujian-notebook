export interface MathMatch {
  from: number;
  to: number;
  tex: string;
  display: boolean;
}

function isEscaped(line: string, index: number): boolean {
  let count = 0;
  for (let i = index - 1; i >= 0 && line[i] === "\\"; i--) count++;
  return count % 2 === 1;
}

/**
 * 在单行文本中查找行内公式 `$...$` 与单行块级公式 `$$...$$`。
 * 规则：`$` 后不能紧跟空白，闭合 `$` 前不能是空白；忽略转义 `\$`，避免把 "$5 和 $10" 误判为公式。
 */
export function findInlineMath(line: string): MathMatch[] {
  const matches: MathMatch[] = [];
  const len = line.length;
  let i = 0;

  while (i < len) {
    if (line[i] !== "$" || isEscaped(line, i)) {
      i++;
      continue;
    }

    if (line[i + 1] === "$") {
      const start = i;
      let j = i + 2;
      let close = -1;
      while (j < len - 1) {
        if (line[j] === "$" && line[j + 1] === "$" && !isEscaped(line, j)) {
          close = j;
          break;
        }
        j++;
      }
      if (close > start + 2) {
        const tex = line.slice(start + 2, close).trim();
        if (tex) {
          matches.push({ from: start, to: close + 2, tex, display: true });
          i = close + 2;
          continue;
        }
      }
      i += 2;
      continue;
    }

    const start = i;
    if (i + 1 >= len || /\s/.test(line[i + 1])) {
      i++;
      continue;
    }
    let j = i + 1;
    let close = -1;
    while (j < len) {
      if (line[j] === "$" && !isEscaped(line, j) && !/\s/.test(line[j - 1])) {
        close = j;
        break;
      }
      j++;
    }
    if (close !== -1) {
      matches.push({ from: start, to: close + 1, tex: line.slice(start + 1, close), display: false });
      i = close + 1;
      continue;
    }
    i++;
  }

  return matches;
}
