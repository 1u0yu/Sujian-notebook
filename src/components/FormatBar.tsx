import { Fragment, type ComponentType } from "react";
import type { FormatAction } from "../features/editor/format";
import {
  IconBold,
  IconCode,
  IconCodeBlock,
  IconItalic,
  IconLink,
  IconList,
  IconOrderedList,
  IconQuote,
  IconStrikethrough,
} from "./Icons";

export interface FormatItem {
  action: FormatAction;
  title: string;
  label?: string;
  Icon?: ComponentType<{ size?: number }>;
}

export const FORMAT_GROUPS: FormatItem[][] = [
  [
    { action: "heading1", title: "一级标题 (Ctrl+1)", label: "H1" },
    { action: "heading2", title: "二级标题 (Ctrl+2)", label: "H2" },
    { action: "heading3", title: "三级标题 (Ctrl+3)", label: "H3" },
  ],
  [
    { action: "bold", title: "加粗 (Ctrl+B)", Icon: IconBold },
    { action: "italic", title: "斜体 (Ctrl+I)", Icon: IconItalic },
    { action: "strikethrough", title: "删除线 (Ctrl+Shift+X)", Icon: IconStrikethrough },
    { action: "inlineCode", title: "行内代码 (Ctrl+E)", Icon: IconCode },
    { action: "link", title: "链接 (Ctrl+K)", Icon: IconLink },
  ],
  [
    { action: "quote", title: "引用 (Ctrl+Shift+Q)", Icon: IconQuote },
    { action: "bulletList", title: "无序列表 (Ctrl+Shift+8)", Icon: IconList },
    { action: "orderedList", title: "有序列表 (Ctrl+Shift+7)", Icon: IconOrderedList },
    { action: "codeBlock", title: "代码块 (Ctrl+Shift+K)", Icon: IconCodeBlock },
  ],
];

export interface FormatBarProps {
  onFormat: (action: FormatAction) => void;
  variant?: "horizontal" | "vertical";
  className?: string;
}

/** Markdown 格式按钮栏：主窗口编辑区横向排列，快捷便签右侧隐式竖排。 */
export function FormatBar({ onFormat, variant = "horizontal", className = "" }: FormatBarProps) {
  const renderButton = (item: FormatItem) => {
    const Icon = item.Icon;
    return (
      <button
        key={item.action}
        type="button"
        className="format-btn"
        title={item.title}
        aria-label={item.title}
        // 阻止按钮抢走编辑器焦点，保证对选区生效
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onFormat(item.action)}
      >
        {item.label ? <span className="format-h-label">{item.label}</span> : Icon ? <Icon size={15} /> : null}
      </button>
    );
  };

  const classes = ["format-bar", variant === "vertical" ? "vertical" : "", className].filter(Boolean).join(" ");
  return (
    <div className={classes} role="toolbar" aria-label="文本格式">
      {FORMAT_GROUPS.map((group, groupIndex) => (
        <Fragment key={groupIndex}>
          {groupIndex > 0 && <span className="format-sep" aria-hidden="true" />}
          {group.map(renderButton)}
        </Fragment>
      ))}
    </div>
  );
}
