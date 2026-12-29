import { useEffect, useRef, useState, type CSSProperties } from "react";
import { nextPreviewZoom } from "./previewZoom";

/**
 * 预览区 Ctrl+滚轮缩放：在容器上以 passive: false 监听 wheel，
 * 阻止 WebView 默认缩放，只缩放正文内容。
 */
export function usePreviewZoom(active: boolean) {
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!active || !el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const next = nextPreviewZoom(zoomRef.current, event.deltaY);
      if (next === zoomRef.current) return;
      zoomRef.current = next;
      setZoom(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [active]);

  const style: CSSProperties | undefined = zoom === 1 ? undefined : { zoom };

  return { containerRef, zoom, style };
}
