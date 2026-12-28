import { syntaxTree } from "@codemirror/language";
import type { Range, Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { openUrl } from "@tauri-apps/plugin-opener";
import katex from "katex";
import "katex/dist/katex.min.css";
import { tokenizeCodeLine } from "./codeHighlight";
import { findInlineMath } from "./math";

class BulletWidget extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-list-bullet";
    span.textContent = "•";
    return span;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class TaskCheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly from: number,
    readonly to: number,
  ) {
    super();
  }
  eq(other: TaskCheckboxWidget): boolean {
    return other.checked === this.checked && other.from === this.from && other.to === this.to;
  }
  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "cm-task-checkbox";
    input.checked = this.checked;
    input.setAttribute("aria-label", this.checked ? "标记为未完成" : "标记为已完成");
    input.addEventListener("mousedown", (event) => event.preventDefault());
    input.addEventListener("click", (event) => {
      event.preventDefault();
      view.dispatch({
        changes: { from: this.from, to: this.to, insert: this.checked ? "[ ]" : "[x]" },
        userEvent: "input.toggle",
      });
      view.focus();
    });
    return input;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class HrWidget extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-hr-widget";
    span.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const pos = view.posAtDOM(span);
      view.dispatch({ selection: { anchor: pos } });
      view.focus();
    });
    return span;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class CalloutBadgeWidget extends WidgetType {
  constructor(readonly kind: string) {
    super();
  }
  eq(other: CalloutBadgeWidget): boolean {
    return other.kind === this.kind;
  }
  toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-callout-badge";
    span.textContent = CALLOUT_LABELS[this.kind] ?? this.kind;
    span.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const pos = view.posAtDOM(span);
      view.dispatch({ selection: { anchor: pos } });
      view.focus();
    });
    return span;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

const CALLOUT_LABELS: Record<string, string> = {
  note: "注意",
  tip: "提示",
  important: "重要",
  warning: "警告",
  caution: "小心",
};

class MathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
  ) {
    super();
  }
  eq(other: MathWidget): boolean {
    return other.tex === this.tex && other.display === this.display;
  }
  toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = this.display ? "cm-math cm-math-display" : "cm-math";
    try {
      span.innerHTML = katex.renderToString(this.tex, {
        displayMode: this.display,
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      span.textContent = this.display ? `$$${this.tex}$$` : `$${this.tex}$`;
    }
    span.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const pos = view.posAtDOM(span);
      view.dispatch({ selection: { anchor: pos } });
      view.focus();
    });
    return span;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

function activeLines(state: EditorView["state"]): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const start = state.doc.lineAt(range.from).number;
    const end = state.doc.lineAt(range.to).number;
    for (let n = start; n <= end; n++) lines.add(n);
  }
  return lines;
}

function touchesActive(doc: Text, active: Set<number>, from: number, to: number): boolean {
  const start = doc.lineAt(from).number;
  const end = doc.lineAt(Math.max(from, to - 1)).number;
  for (let n = start; n <= end; n++) {
    if (active.has(n)) return true;
  }
  return false;
}

function linkUrlAt(view: EditorView, pos: number): string | null {
  const tree = syntaxTree(view.state);
  let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, 1);
  while (node) {
    if (node.name === "Link") {
      const url = node.getChild("URL");
      return url ? view.state.sliceDoc(url.from, url.to) : null;
    }
    node = node.parent;
  }
  return null;
}

function buildDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const active = activeLines(state);
  const ranges: Range<Decoration>[] = [];
  const lineClasses = new Map<number, Set<string>>();
  const seen = new Set<string>();
  const occupied: Array<{ from: number; to: number }> = [];

  const addLineClass = (lineFrom: number, className: string) => {
    let classes = lineClasses.get(lineFrom);
    if (!classes) {
      classes = new Set();
      lineClasses.set(lineFrom, classes);
    }
    classes.add(className);
  };
  const addReplace = (from: number, to: number, deco?: Decoration) => {
    if (to <= from) return;
    ranges.push((deco ?? Decoration.replace({})).range(from, to));
    occupied.push({ from, to });
  };
  const addMark = (from: number, to: number, className: string) => {
    if (to > from) {
      ranges.push(Decoration.mark({ class: className }).range(from, to));
      occupied.push({ from, to });
    }
  };
  const firstTime = (name: string, from: number, to: number): boolean => {
    const key = `${name}:${from}:${to}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };

  for (const { from: visFrom, to: visTo } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from: visFrom,
      to: visTo,
      enter(node) {
        const name = node.name;
        if (name === "Image") return false;

        if (name === "FencedCode") {
          if (!firstTime(name, node.from, node.to)) return false;
          const marks = node.node.getChildren("CodeMark");
          const openMark = marks[0];
          const closeMark = marks.length > 1 ? marks[marks.length - 1] : null;
          const info = node.node.getChild("CodeInfo");
          const language = info ? doc.sliceString(info.from, info.to) : "";
          const firstLine = doc.lineAt(node.from).number;
          const lastLine = doc.lineAt(Math.max(node.from, node.to - 1)).number;
          occupied.push({ from: doc.line(firstLine).from, to: doc.line(lastLine).to });
          const openLine = openMark ? doc.lineAt(openMark.from).number : firstLine;
          const closeLine = closeMark ? doc.lineAt(closeMark.from).number : lastLine + 1;
          for (let n = firstLine; n <= lastLine; n++) {
            const line = doc.line(n);
            addLineClass(line.from, "cm-codeblock-line");
            if (n === openLine) {
              addLineClass(line.from, "cm-codeblock-fence");
              addLineClass(line.from, "cm-codeblock-open");
              continue;
            }
            if (n === closeLine) {
              addLineClass(line.from, "cm-codeblock-fence");
              addLineClass(line.from, "cm-codeblock-close");
              continue;
            }
            if (n === openLine + 1) addLineClass(line.from, "cm-codeblock-first");
            if (n === closeLine - 1) addLineClass(line.from, "cm-codeblock-last");
            for (const token of tokenizeCodeLine(line.text, line.from, language)) {
              addMark(token.from, token.to, `cm-code-${token.kind}`);
            }
          }
          return false;
        }

        if (name === "Blockquote") {
          if (firstTime(name, node.from, node.to)) {
            const firstLine = doc.lineAt(node.from).number;
            const lastLine = doc.lineAt(Math.max(node.from, node.to - 1)).number;
            const marker = /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.exec(doc.line(firstLine).text);
            const kind = marker ? marker[1].toLowerCase() : null;
            for (let n = firstLine; n <= lastLine; n++) {
              const line = doc.line(n);
              addLineClass(line.from, "cm-quote-line");
              if (kind) addLineClass(line.from, `cm-callout-${kind}`);
            }
            if (marker && kind && !active.has(firstLine)) {
              const line = doc.line(firstLine);
              const from = line.from + marker.index;
              let to = from + marker[0].length;
              if (to < line.to && doc.sliceString(to, to + 1) === " ") to += 1;
              addReplace(from, to, Decoration.replace({ widget: new CalloutBadgeWidget(kind) }));
            }
          }
          return;
        }

        if (name === "HeaderMark") {
          if (!firstTime(name, node.from, node.to)) return;
          const parent = node.node.parent;
          const isSetext = parent?.name.startsWith("SetextHeading") ?? false;
          const revealed =
            isSetext && parent
              ? touchesActive(doc, active, parent.from, parent.to)
              : active.has(doc.lineAt(node.from).number);
          if (revealed) return;
          const line = doc.lineAt(node.from);
          let from = node.from;
          let to = node.to;
          if (!isSetext) {
            if (node.from === line.from) {
              if (to < line.to && /\s/.test(doc.sliceString(to, to + 1))) to += 1;
            } else if (from > line.from && /\s/.test(doc.sliceString(from - 1, from))) {
              from -= 1;
            }
          }
          addReplace(from, to);
          return;
        }

        if (name === "EmphasisMark" || name === "StrikethroughMark") {
          if (active.has(doc.lineAt(node.from).number)) return;
          addReplace(node.from, node.to);
          return;
        }

        if (name === "InlineCode") {
          if (touchesActive(doc, active, node.from, node.to)) return false;
          const marks = node.node.getChildren("CodeMark");
          if (marks.length >= 2) {
            for (const mark of marks) addReplace(mark.from, mark.to);
            addMark(marks[0].to, marks[marks.length - 1].from, "cm-inline-code");
          }
          return false;
        }

        if (name === "Link") {
          if (firstTime(name, node.from, node.to) && !touchesActive(doc, active, node.from, node.to)) {
            const marks = node.node.getChildren("LinkMark");
            if (marks.length >= 2) {
              addMark(marks[0].to, marks[1].from, "cm-link-text");
            }
          }
          return;
        }

        if (name === "LinkMark" || name === "URL") {
          const parent = node.node.parent;
          if (parent?.name !== "Link") return;
          if (active.has(doc.lineAt(node.from).number)) return;
          addReplace(node.from, node.to);
          return;
        }

        if (name === "ListMark") {
          if (!firstTime(name, node.from, node.to)) return;
          const item = node.node.parent;
          const list = item?.parent;
          const line = doc.lineAt(node.from);
          if (list?.name === "BulletList") {
            if (active.has(line.number)) return;
            if (item?.getChild("Task")) {
              let to = node.to;
              if (to < line.to && doc.sliceString(to, to + 1) === " ") to += 1;
              addReplace(node.from, to);
            } else {
              addReplace(node.from, node.to, Decoration.replace({ widget: new BulletWidget() }));
            }
            return;
          }
          if (list?.name === "OrderedList") {
            addMark(node.from, node.to, "cm-list-number");
          }
          return;
        }

        if (name === "TaskMarker") {
          if (!firstTime(name, node.from, node.to)) return;
          if (active.has(doc.lineAt(node.from).number)) return;
          const checked = /x/i.test(doc.sliceString(node.from, node.to));
          addReplace(
            node.from,
            node.to,
            Decoration.replace({ widget: new TaskCheckboxWidget(checked, node.from, node.to) }),
          );
          return;
        }

        if (name === "QuoteMark") {
          if (!firstTime(name, node.from, node.to)) return;
          const line = doc.lineAt(node.from);
          if (active.has(line.number)) return;
          let to = node.to;
          if (to < line.to && doc.sliceString(to, to + 1) === " ") to += 1;
          addReplace(node.from, to);
          return;
        }

        if (name === "HorizontalRule") {
          if (!firstTime(name, node.from, node.to)) return;
          if (active.has(doc.lineAt(node.from).number)) return;
          addReplace(node.from, node.to, Decoration.replace({ widget: new HrWidget() }));
          return;
        }
      },
    });
  }

  // 行内公式（$...$ / 单行 $$...$$）：仅渲染非活动行且不与已有标记冲突的区间
  const visibleLines = new Set<number>();
  for (const { from: visFrom, to: visTo } of view.visibleRanges) {
    const startLine = doc.lineAt(visFrom).number;
    const endLine = doc.lineAt(visTo).number;
    for (let n = startLine; n <= endLine; n++) visibleLines.add(n);
  }
  for (const n of visibleLines) {
    if (active.has(n)) continue;
    const line = doc.line(n);
    if (!line.text.includes("$")) continue;
    for (const match of findInlineMath(line.text)) {
      const from = line.from + match.from;
      const to = line.from + match.to;
      if (occupied.some((range) => from < range.to && to > range.from)) continue;
      addReplace(from, to, Decoration.replace({ widget: new MathWidget(match.tex, match.display) }));
    }
  }

  for (const [lineFrom, classes] of lineClasses) {
    ranges.push(Decoration.line({ class: [...classes].join(" ") }).range(lineFrom));
  }
  return Decoration.set(ranges, true);
}

/**
 * Typora 式即时预览：非光标所在行隐藏 Markdown 标记并渲染排版效果
 * （标题、加粗/斜体/删除线、行内代码、链接、引用、列表、任务复选框、代码块、分隔线）；
 * 光标或选区进入某行时恢复该行原始 Markdown，便于编辑。
 */
export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
    eventHandlers: {
      mousedown(event, view) {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        if ((event.ctrlKey || event.metaKey) && target.closest?.(".cm-link-text")) {
          const pos =
            view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.posAtDOM(target);
          const url = linkUrlAt(view, pos);
          if (url && /^(https?:|mailto:)/i.test(url)) {
            event.preventDefault();
            void openUrl(url).catch(() => {});
            return true;
          }
        }
        return false;
      },
    },
  },
);
