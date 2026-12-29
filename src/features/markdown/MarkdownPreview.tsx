import {
  Fragment,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Root, RootContent } from "mdast";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { convertFileSrc } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import "katex/dist/katex.min.css";
import { resolveImageSrc } from "./imageSrc";
import { preserveSoftLineBreaks } from "../notes/noteUtils";
import { tokenizeCodeLine } from "../editor/codeHighlight";

/**
 * 允许常见 Markdown 扩展（表格、删除线、任务列表、图片 title 等），
 * 并关闭原始 HTML 与危险协议；链接仍只允许 http/https/mailto。
 */
const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "del", "input"],
  attributes: {
    ...defaultSchema.attributes,
    input: ["type", "checked", "disabled"],
    code: [...(defaultSchema.attributes?.code ?? []), "className"],
    blockquote: [...(defaultSchema.attributes?.blockquote ?? []), "className"],
    img: ["src", "alt", "title", "width", "height"],
    a: ["href", "title"],
    th: ["align"],
    td: ["align"],
  },
  protocols: { ...defaultSchema.protocols, src: ["http", "https", "data", "asset", "https"] },
};

const CALLOUT_PATTERN = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i;

type MarkdownProps = ComponentProps<typeof ReactMarkdown>;
const REMARK_PLUGINS: NonNullable<MarkdownProps["remarkPlugins"]> = [remarkGfm, remarkMath, remarkCallouts];
const REHYPE_PLUGINS: NonNullable<MarkdownProps["rehypePlugins"]> = [
  [rehypeSanitize, sanitizeSchema],
  rehypeKatex,
];

/** 把 GitHub / Typora 风格的 `> [!NOTE]` 提示块转换为带类型样式的 blockquote。 */
function remarkCallouts() {
  return (tree: Root) => {
    const visit = (node: Root | RootContent) => {
      if (node.type === "blockquote" && node.children.length > 0) {
        const first = node.children[0];
        if (first.type === "paragraph" && first.children.length > 0) {
          const head = first.children[0];
          if (head.type === "text") {
            const match = CALLOUT_PATTERN.exec(head.value);
            if (match) {
              const kind = match[1].toLowerCase();
              head.value = head.value.slice(match[0].length);
              if (!head.value) first.children.shift();
              while (first.children.length > 0) {
                const next = first.children[0];
                if (next.type === "break" || (next.type === "text" && next.value.trim() === "")) {
                  first.children.shift();
                } else {
                  break;
                }
              }
              node.data = {
                ...node.data,
                hProperties: {
                  ...(node.data?.hProperties ?? {}),
                  className: ["callout", `callout-${kind}`],
                },
              };
            }
          }
        }
      }
      if ("children" in node) {
        for (const child of node.children) visit(child);
      }
    };
    visit(tree);
  };
}

interface MarkdownPreviewProps {
  content: string;
  dataDir?: string;
  /** 外部 Markdown 文件所在目录：相对路径图片按该目录解析 */
  baseDir?: string;
  className?: string;
  style?: CSSProperties;
}

function highlightCodeBlock(text: string, language: string): ReactNode[] {
  const lines = text.replace(/\n$/, "").split("\n");
  return lines.map((line, lineIndex) => {
    const tokens = tokenizeCodeLine(line, 0, language);
    const parts: ReactNode[] = [];
    let cursor = 0;
    tokens.forEach((token, tokenIndex) => {
      if (token.from > cursor) parts.push(line.slice(cursor, token.from));
      parts.push(
        <span key={tokenIndex} className={`tok-${token.kind}`}>
          {line.slice(token.from, token.to)}
        </span>,
      );
      cursor = token.to;
    });
    if (cursor < line.length) parts.push(line.slice(cursor));
    return (
      <Fragment key={lineIndex}>
        {parts}
        {lineIndex < lines.length - 1 ? "\n" : null}
      </Fragment>
    );
  });
}

let mermaidSeq = 0;

/** Mermaid 图表：按需动态加载 mermaid，随深浅色主题重新渲染，渲染失败时回退为源码。 */
function MermaidDiagram({ code }: { code: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(
    () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark",
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const observer = new MutationObserver(() => {
      setDark(document.documentElement.dataset.theme === "dark");
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError("");
    const render = async () => {
      const id = `sujian-mermaid-${++mermaidSeq}`;
      try {
        const mod = await import("mermaid");
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: dark ? "dark" : "default",
        });
        const { svg } = await mermaid.render(id, code);
        if (cancelled) return;
        if (hostRef.current) hostRef.current.innerHTML = svg;
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "图表渲染失败");
      } finally {
        // 只清理 mermaid 临时节点（前缀 d），不要按 id 查找——渲染出的 svg 本身带有该 id
        document.getElementById(`d${id}`)?.remove();
      }
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [code, dark]);

  if (error) {
    return (
      <div className="mermaid-error" title={error}>
        <div className="mermaid-error-title">Mermaid 图表渲染失败</div>
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    );
  }
  return (
    <div className="mermaid-diagram" ref={hostRef}>
      <span className="mermaid-loading">图表渲染中…</span>
    </div>
  );
}

export default function MarkdownPreview({ content, dataDir, baseDir, className, style }: MarkdownPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // 便签按行随手记录：段内单换行在 Markdown 里会被折叠成空格，渲染前补成硬换行以保留原本的行
  const rendered = useMemo(() => preserveSoftLineBreaks(content || ""), [content]);
  // 仅在目录变化时重建自定义组件，避免父组件重渲染时 ReactMarkdown 卸载重挂整个预览 DOM
  const components = useMemo<Components>(
    () => ({
      img({ src, alt, ...rest }) {
        const resolved = resolveImageSrc(typeof src === "string" ? src : "", dataDir, convertFileSrc, baseDir);
        return <img src={resolved} alt={alt ?? ""} loading="lazy" draggable={false} {...rest} />;
      },
      a({ href, children, ...rest }) {
        return (
          <a href={href} {...rest}>
            {children}
          </a>
        );
      },
      pre({ children, ...rest }) {
        const child = isValidElement<{ className?: string | string[]; children?: ReactNode }>(children)
          ? children
          : null;
        const childClass = child
          ? Array.isArray(child.props.className)
            ? child.props.className.join(" ")
            : (child.props.className ?? "")
          : "";
        if (/\blanguage-mermaid\b/.test(childClass)) {
          const raw = typeof child?.props.children === "string" ? child.props.children : "";
          return <MermaidDiagram code={raw.replace(/\n$/, "")} />;
        }
        return <pre {...rest}>{children}</pre>;
      },
      code({ className, children, ...rest }) {
        const text = typeof children === "string" ? children : Array.isArray(children) ? children.join("") : "";
        const langMatch = /language-([\w+-]+)/.exec(className ?? "");
        const isBlock = Boolean(langMatch) || text.includes("\n");
        if (!isBlock) {
          return (
            <code className={className} {...rest}>
              {children}
            </code>
          );
        }
        return (
          <code className={className} {...rest}>
            {highlightCodeBlock(text, langMatch?.[1] ?? "")}
          </code>
        );
      },
    }),
    [dataDir, baseDir],
  );

  // 外部链接交给系统浏览器/默认程序打开，禁止 webview 内部导航
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const onClick = (event: globalThis.MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest?.("a");
      if (!target) return;
      const href = target.getAttribute("href");
      if (!href) return;
      event.preventDefault();
      if (/^(https?:|mailto:)/i.test(href)) {
        void openUrl(href).catch(() => {});
      }
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, []);

  return (
    <div ref={containerRef} className={`markdown-body${className ? ` ${className}` : ""}`} style={style}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={components}
      >
        {rendered}
      </ReactMarkdown>
    </div>
  );
}
