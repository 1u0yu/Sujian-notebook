import { useEffect, useRef } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown|mdown|mkd)$/i.test(path);
}

/** 订阅原生文件拖放：把拖入窗口的 Markdown 文件交给外部文件打开器（与图片拖放互不影响）。 */
export function useMarkdownFileDrop(onFile: (path: string) => void) {
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      try {
        const off = await getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type !== "drop") return;
          const path = (event.payload.paths ?? []).find((candidate) => isMarkdownPath(candidate));
          if (path) onFileRef.current(path);
        });
        if (cancelled) off();
        else unlisten = off;
      } catch {
        // 非 Tauri 环境忽略
      }
    })();
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);
}
