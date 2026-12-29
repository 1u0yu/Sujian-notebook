import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FormatAction } from "../features/editor/format";
import { FORMAT_GROUPS } from "./FormatBar";

export interface EditorContextMenuProps {
  x: number;
  y: number;
  onFormat: (action: FormatAction) => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onSelectAll: () => void;
  onClose: () => void;
}

interface MenuPosition {
  left: number;
  top: number;
}

const VIEWPORT_PADDING = 8;

/** 编辑器选区右键菜单：保留常用剪贴板操作，并提供与顶部格式栏一致的格式功能。 */
export function EditorContextMenu({
  x,
  y,
  onFormat,
  onCut,
  onCopy,
  onPaste,
  onSelectAll,
  onClose,
}: EditorContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<MenuPosition>({ left: x, top: y });

  useLayoutEffect(() => {
    const rect = menuRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      left: Math.max(VIEWPORT_PADDING, Math.min(x, window.innerWidth - rect.width - VIEWPORT_PADDING)),
      top: Math.max(VIEWPORT_PADDING, Math.min(y, window.innerHeight - rect.height - VIEWPORT_PADDING)),
    });
  }, [x, y]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = () => {
      onClose();
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const run = (callback: () => void) => () => {
    onClose();
    callback();
  };

  const clipboardItems = [
    { label: "剪切", shortcut: "Ctrl+X", action: onCut },
    { label: "复制", shortcut: "Ctrl+C", action: onCopy },
    { label: "粘贴", shortcut: "Ctrl+V", action: onPaste },
    { label: "全选", shortcut: "Ctrl+A", action: onSelectAll },
  ];

  return createPortal(
    <div
      ref={menuRef}
      className="menu-pop editor-context-menu"
      role="menu"
      aria-label="文字编辑"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
    >
      {clipboardItems.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className="menu-item editor-context-item"
          onClick={run(item.action)}
        >
          <span>{item.label}</span>
          <span className="context-menu-shortcut">{item.shortcut}</span>
        </button>
      ))}
      {FORMAT_GROUPS.map((group, groupIndex) => (
        <Fragment key={groupIndex}>
          <div className="editor-context-sep" aria-hidden="true" />
          <div className="editor-context-row" role="group">
            {group.map((item) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.action}
                  type="button"
                  role="menuitem"
                  className="format-btn"
                  title={item.title}
                  aria-label={item.title}
                  onClick={run(() => onFormat(item.action))}
                >
                  {item.label ? (
                    <span className="format-h-label">{item.label}</span>
                  ) : Icon ? (
                    <Icon size={15} />
                  ) : null}
                </button>
              );
            })}
          </div>
        </Fragment>
      ))}
    </div>,
    document.body,
  );
}
