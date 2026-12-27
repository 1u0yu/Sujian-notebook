import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import "./styles/global.css";

// 标记窗口类型：浮动窗口（快捷便签/磁贴）需要透明背景才能显示圆角
try {
  const label = getCurrentWindow().label;
  const kind =
    label === "quick" || label.startsWith("quick-")
      ? "quick"
      : label === "tile-tree"
        ? "tree"
        : label.startsWith("tile-")
          ? "tile"
          : "main";
  document.documentElement.dataset.windowKind = kind;
} catch {
  // 非 Tauri 环境忽略
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
