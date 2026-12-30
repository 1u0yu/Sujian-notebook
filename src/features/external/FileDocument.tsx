import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useToast } from "../../components/Toast";
import { ConfirmDialog } from "../../components/Dialog";
import { FormatBar } from "../../components/FormatBar";
import { IconChevron, IconEdit, IconEye, IconOutline } from "../../components/Icons";
import { MarkdownEditor, type MarkdownEditorHandle } from "../editor/MarkdownEditorLazy";
import { MarkdownPreviewLazy } from "../markdown/MarkdownPreviewLazy";
import { usePreviewZoom } from "../markdown/usePreviewZoom";
import { extractOutline, type OutlineItem } from "../markdown/outline";
import { countWords } from "../notes/noteUtils";
import { errorMessage, importMarkdown } from "../notes/api";
import { registerFlushHandler } from "../settings/flushRegistry";
import {
  externalErrorCode,
  openExternalFile,
  saveExternalFile,
  statExternalFile,
  type ExternalFileInfo,
} from "./api";
import { addRecentFile } from "./recent";
import type { Note, ViewMode } from "../../types";

type PendingAction =
  | { kind: "switch"; path: string }
  | { kind: "exit" }
  | { kind: "reload" };

type SaveOutcome = "saved" | "noop" | "conflict" | "error";

export interface FileDocumentProps {
  path: string;
  openSeq: number;
  dataDir?: string;
  onExit: () => void;
  onImported: (note: Note) => void;
  onPathChange?: (path: string) => void;
}

function pendingTitle(action: PendingAction): string {
  if (action.kind === "switch") return "切换文件";
  if (action.kind === "exit") return "返回便签";
  return "重新载入";
}

function pendingDiscardLabel(action: PendingAction): string {
  if (action.kind === "switch") return "放弃并打开";
  if (action.kind === "exit") return "放弃并返回";
  return "放弃并重新载入";
}

function pendingSaveLabel(action: PendingAction): string {
  if (action.kind === "switch") return "保存并打开";
  if (action.kind === "exit") return "保存并返回";
  return "保存并重新载入";
}

/**
 * 外部 Markdown 文件编辑视图：直接读写磁盘文件（保留原编码与换行符），
 * 支持编辑/预览切换、格式栏、大纲、Ctrl+S 保存、外部修改提示与导入为便签。
 */
export function FileDocument({ path, openSeq, dataDir, onExit, onImported, onPathChange }: FileDocumentProps) {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const onImportedRef = useRef(onImported);
  onImportedRef.current = onImported;
  const onPathChangeRef = useRef(onPathChange);
  onPathChangeRef.current = onPathChange;

  const [doc, setDoc] = useState<ExternalFileInfo | null>(null);
  const docRef = useRef<ExternalFileInfo | null>(null);
  const [content, setContent] = useState("");
  const contentRef = useRef("");
  const [savedContent, setSavedContent] = useState("");
  const savedContentRef = useRef("");
  const [viewMode, setViewMode] = useState<ViewMode>("edit");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveHint, setSaveHint] = useState<"idle" | "saved">("idle");
  const [externalChanged, setExternalChanged] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [conflictOverwrite, setConflictOverwrite] = useState(false);
  const [importing, setImporting] = useState(false);
  const [showOutline, setShowOutline] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sujian-outline") !== "0";
    } catch {
      return true;
    }
  });

  const editorRef = useRef<MarkdownEditorHandle>(null);
  const editorMainRef = useRef<HTMLDivElement>(null);
  const handledSeqRef = useRef<number>(-1);

  const dirty = content !== savedContent;
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const outline = useMemo(() => extractOutline(content), [content]);
  const wordCount = useMemo(() => countWords(content), [content]);
  const previewZoom = usePreviewZoom(viewMode === "preview" && Boolean(doc));

  const loadFile = useCallback(async (targetPath: string) => {
    setLoading(true);
    try {
      const info = await openExternalFile(targetPath);
      docRef.current = info;
      contentRef.current = info.content;
      savedContentRef.current = info.content;
      setDoc(info);
      setContent(info.content);
      setSavedContent(info.content);
      setExternalChanged(false);
      setSaveHint("idle");
      addRecentFile(info.path, info.name);
      onPathChangeRef.current?.(info.path);
    } catch (err) {
      toastRef.current.error(errorMessage(err));
      onExitRef.current();
    } finally {
      setLoading(false);
    }
  }, []);

  // 打开/切换文件：有未保存修改时先询问
  useEffect(() => {
    if (handledSeqRef.current === openSeq) return;
    handledSeqRef.current = openSeq;
    if (docRef.current && dirtyRef.current) {
      setPending({ kind: "switch", path });
      return;
    }
    void loadFile(path);
  }, [path, openSeq, loadFile]);

  useEffect(() => {
    if (!doc || viewMode !== "edit") return;
    const timer = window.setTimeout(() => editorRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [doc, viewMode]);

  const updateContent = useCallback((value: string) => {
    contentRef.current = value;
    setContent(value);
    setSaveHint("idle");
  }, []);

  const saveDoc = useCallback(async (force = false): Promise<SaveOutcome> => {
    const current = docRef.current;
    if (!current) return "noop";
    if (contentRef.current === savedContentRef.current) return "noop";
    if (savingRef.current) return "noop";
    savingRef.current = true;
    setSaving(true);
    const snapshot = contentRef.current;
    try {
      const result = await saveExternalFile(
        current.path,
        snapshot,
        current.eol,
        current.encoding,
        current.modifiedAt,
        force,
      );
      const updated: ExternalFileInfo = {
        ...current,
        modifiedAt: result.modifiedAt,
        size: result.size,
      };
      docRef.current = updated;
      savedContentRef.current = snapshot;
      setDoc(updated);
      setSavedContent(snapshot);
      setExternalChanged(false);
      setSaveHint("saved");
      return "saved";
    } catch (err) {
      if (externalErrorCode(err) === "conflict" && !force) {
        setConflictOverwrite(true);
        return "conflict";
      }
      toastRef.current.error(errorMessage(err));
      return "error";
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

  const finishPending = useCallback(
    async (action: PendingAction, saveFirst: boolean) => {
      if (saveFirst) {
        const result = await saveDoc(false);
        if (result === "conflict" || result === "error") return;
      }
      setPending(null);
      if (action.kind === "switch") {
        void loadFile(action.path);
      } else if (action.kind === "exit") {
        onExitRef.current();
      } else {
        const current = docRef.current;
        if (current) void loadFile(current.path);
      }
    },
    [loadFile, saveDoc],
  );

  const requestExit = () => {
    if (dirtyRef.current) setPending({ kind: "exit" });
    else onExitRef.current();
  };

  const requestReload = () => {
    if (dirtyRef.current) setPending({ kind: "reload" });
    else if (docRef.current) void loadFile(docRef.current.path);
  };

  const cancelPending = () => {
    const action = pending;
    setPending(null);
    // 取消切换时把父级标题栏的路径恢复为当前实际打开的文件
    if (action?.kind === "switch" && docRef.current) onPathChangeRef.current?.(docRef.current.path);
  };

  const overwriteAndResume = async () => {
    setConflictOverwrite(false);
    const result = await saveDoc(true);
    if ((result === "saved" || result === "noop") && pending) {
      await finishPending(pending, false);
    }
  };

  const handleImport = async () => {
    const current = docRef.current;
    if (!current || importing) return;
    if (dirtyRef.current) {
      const result = await saveDoc(false);
      if (result === "conflict" || result === "error") return;
    }
    setImporting(true);
    try {
      const note = await importMarkdown(current.path, "external");
      onImportedRef.current(note);
    } catch (err) {
      toastRef.current.error(errorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const toggleOutline = () => {
    setShowOutline((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("sujian-outline", next ? "1" : "0");
      } catch {
        // 忽略存储不可用
      }
      return next;
    });
  };

  const jumpToOutline = (item: OutlineItem) => {
    if (viewMode === "edit") {
      editorRef.current?.goToOffset(item.offset);
      return;
    }
    const headings = editorMainRef.current?.querySelectorAll<HTMLElement>(
      ".content-preview .markdown-body h1, .content-preview .markdown-body h2, .content-preview .markdown-body h3, .content-preview .markdown-body h4, .content-preview .markdown-body h5, .content-preview .markdown-body h6",
    );
    headings?.[item.index]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Ctrl+S 保存当前文件
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveDoc();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveDoc]);

  // 退出应用 / 切换数据目录前，保存外部文件
  useEffect(
    () =>
      registerFlushHandler(async () => {
        const result = await saveDoc();
        return result === "saved" || result === "noop";
      }),
    [saveDoc],
  );

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void listen("flush-notes", () => {
      void saveDoc();
    })
      .then((off) => {
        if (cancelled) off();
        else unlisten = off;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [saveDoc]);

  // 外部修改检测：窗口获得焦点与定时轮询文件修改时间/大小
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    const check = async () => {
      // 后台隐藏时跳过轮询，避免不必要的磁盘 stat 与跨进程 IPC
      if (savingRef.current || document.hidden) return;
      try {
        const stat = await statExternalFile(doc.path);
        if (cancelled) return;
        if (!stat.exists || stat.modifiedAt !== doc.modifiedAt || stat.size !== doc.size) {
          setExternalChanged(true);
        }
      } catch {
        // 忽略检查失败
      }
    };
    const timer = window.setInterval(() => void check(), 3000);
    const onFocus = () => void check();
    const onVisibility = () => {
      if (!document.hidden) void check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [doc]);

  const outlineVisible = showOutline && outline.length > 0;

  return (
    <div className={`file-doc${outlineVisible ? " has-outline" : ""}`}>
      <div className="file-doc-header">
        <div className="file-doc-header-inner">
        <button type="button" className="btn file-back-btn" onClick={requestExit} title="返回便签列表">
          <IconChevron size={13} style={{ transform: "rotate(180deg)" }} />
          返回便签
        </button>
        <div className="file-doc-meta">
          <div className="file-doc-name-row">
            <span className="file-doc-name">{doc?.name ?? "打开中…"}</span>
            {doc && (
              <span className={`file-doc-state${dirty ? " dirty" : ""}`}>
                {dirty ? "● 未保存" : saving ? "保存中…" : saveHint === "saved" ? "已保存" : "已同步"}
              </span>
            )}
          </div>
          {doc && (
            <div className="file-doc-path" title={doc.path}>
              {doc.path}
            </div>
          )}
        </div>
        <div className="mode-switch" role="tablist">
          <button
            className={viewMode === "edit" ? "active" : ""}
            onClick={() => setViewMode("edit")}
            title="编辑 (Markdown)"
          >
            <IconEdit size={13} />
            编辑
          </button>
          <button
            className={viewMode === "preview" ? "active" : ""}
            onClick={() => setViewMode("preview")}
            title="预览"
          >
            <IconEye size={13} />
            预览
          </button>
        </div>
        <button
          type="button"
          className="btn primary file-save-btn"
          disabled={!dirty || saving || !doc}
          onClick={() => void saveDoc()}
          title="保存到文件 (Ctrl+S)"
        >
          {saving ? "保存中…" : "保存"}
        </button>
        <button
          type="button"
          className={`icon-btn${showOutline && outline.length > 0 ? " active" : ""}`}
          title={showOutline ? "隐藏大纲" : "显示大纲"}
          onClick={toggleOutline}
        >
          <IconOutline size={16} />
        </button>
        <button
          type="button"
          className="btn file-import-btn"
          disabled={!doc || importing}
          onClick={() => void handleImport()}
          title="把当前文件复制并导入到便签库"
        >
          {importing ? "导入中…" : "导入为便签"}
        </button>
        </div>
      </div>

      {externalChanged && (
        <div className="file-banner">
          <span>文件已被其他程序修改，当前内容可能已过期。</span>
          <button type="button" className="btn" onClick={requestReload}>
            重新载入
          </button>
        </div>
      )}

      {viewMode === "edit" && (
        <div className="editor-format-row">
          <FormatBar onFormat={(action) => editorRef.current?.applyFormat(action)} />
        </div>
      )}

      <div className="editor-content">
        <div className="editor-main" ref={editorMainRef}>
          {!doc ? (
            <div className="empty-state">
              <div className="hint">{loading ? "正在打开文件…" : "文件未打开"}</div>
            </div>
          ) : viewMode === "edit" ? (
            <div className="content-editor">
              <MarkdownEditor
                ref={editorRef}
                value={content}
                dataDir={dataDir}
                baseDir={doc.dir}
                placeholder="开始书写… 支持 Markdown、公式与 Mermaid；Ctrl+S 保存到文件"
                onChange={updateContent}
              />
            </div>
          ) : (
            <div className="content-preview" ref={previewZoom.containerRef}>
              {content.trim() ? (
                <MarkdownPreviewLazy content={content} dataDir={dataDir} baseDir={doc.dir} style={previewZoom.style} />
              ) : (
                <div className="empty-state" style={{ padding: 20 }}>
                  <div className="hint">还没有内容可以预览</div>
                </div>
              )}
            </div>
          )}
        </div>
        {outlineVisible && (
          <aside className="editor-outline" aria-label="大纲">
            <div className="outline-title">大纲</div>
            <nav className="outline-list">
              {outline.map((item) => (
                <button
                  key={`${item.line}-${item.index}`}
                  type="button"
                  className={`outline-item level-${item.level}`}
                  style={{ paddingLeft: 8 + (item.level - 1) * 12 }}
                  title={item.text}
                  onClick={() => jumpToOutline(item)}
                >
                  {item.text}
                </button>
              ))}
            </nav>
          </aside>
        )}
      </div>

      <div className="editor-footer file-doc-footer">
        <div className="file-doc-footer-inner">
          <span>{wordCount} 字</span>
          {viewMode === "preview" && previewZoom.zoom !== 1 && (
            <span>缩放 {Math.round(previewZoom.zoom * 100)}%</span>
          )}
          {doc && (
            <span>
              {doc.encoding.toUpperCase()} · {doc.eol === "\r\n" ? "CRLF" : "LF"}
            </span>
          )}
          <span className="save-state">
            {dirty ? "有未保存修改（Ctrl+S 保存）" : saveHint === "saved" ? "已保存到文件" : ""}
          </span>
        </div>
      </div>

      {pending && (
        <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && cancelPending()}>
          <div className="modal-card" style={{ maxWidth: 420 }} role="alertdialog">
            <div className="modal-header">
              <h2>{pendingTitle(pending)}</h2>
            </div>
            <div className="modal-body">
              <p className="confirm-text">当前文件「{doc?.name}」有未保存的修改。</p>
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={cancelPending}>
                取消
              </button>
              <button className="btn danger" onClick={() => void finishPending(pending, false)}>
                {pendingDiscardLabel(pending)}
              </button>
              <button className="btn primary" onClick={() => void finishPending(pending, true)}>
                {pendingSaveLabel(pending)}
              </button>
            </div>
          </div>
        </div>
      )}

      {conflictOverwrite && (
        <ConfirmDialog
          title="文件已被外部修改"
          message="磁盘上的文件已被其他程序修改。是否用当前编辑内容覆盖保存？"
          confirmText="覆盖保存"
          danger
          onCancel={() => setConflictOverwrite(false)}
          onConfirm={() => void overwriteAndResume()}
        />
      )}
    </div>
  );
}
