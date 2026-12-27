import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { cursorPosition } from "@tauri-apps/api/window";
import type { NoteMeta } from "../../types";
import { ConfirmDialog } from "../../components/Dialog";
import {
  IconBoard,
  IconClose,
  IconFit,
  IconLink,
  IconMinus,
  IconPlus,
  IconRedo,
  IconUndo,
} from "../../components/Icons";
import {
  createNote,
  deleteNote,
  errorMessage,
  openTileWindow,
  openTileWindowAt,
} from "../notes/api";
import { registerFlushHandler } from "../settings/flushRegistry";
import { displayTitle } from "../notes/noteUtils";
import { BoardCard } from "./BoardCard";
import { EdgeLayer, type EdgeLayerHandle } from "./EdgeLayer";
import { EditorOverlay } from "./EditorOverlay";
import { mergeNotes, openTreeTile } from "./api";
import {
  CARD_COLORS,
  CARD_H,
  CARD_W,
  LOD_ZOOM,
  applyPositions,
  buildEdgeList,
  cardColor,
  computeVisibleIds,
  cullNodes,
  freeEdgePath,
  hitTestCard,
  isOverlap,
  layoutForest,
  layoutTrees,
  makeNode,
  rootOf,
  setAllCollapsed,
  wouldCreateCycle,
} from "./layout";
import type { Point } from "./layout";
import type { Board } from "./types";
import { BOARD_SOURCE, useBoardState } from "./useBoardState";
import { boundsOfPoints, useViewport } from "./useViewport";

export interface BoardWorkspaceProps {
  /** 当前脑图所属分组（null = 未分组）；组内便签列表由 MainWindow 过滤后传入 */
  group: string | null;
  notes: NoteMeta[];
  /** 便签列表是否已完成首次加载（未就绪时不与便签对齐，避免把节点当成已删除清掉） */
  notesReady: boolean;
  dataDir?: string;
  /** 重新加载便签列表（保存/合并/删除后同步卡片标题与摘要） */
  reloadNotes: () => Promise<void>;
  /** 在脑图里新建一条便签 */
  onCreateNote: () => void;
  /** 迷你树磁贴双击请求聚焦的便签 */
  focusNoteId?: string | null;
  onFocusHandled?: () => void;
  onError: (message: string) => void;
  onToast: (message: string) => void;
}

interface DragState {
  id: string;
  subtree: string[];
  startClientX: number;
  startClientY: number;
  startPoints: Record<string, Point>;
  moved: boolean;
  lastDx: number;
  lastDy: number;
}

const INITIAL_VIEWPORT = { x: 0, y: 0, zoom: 1 };
const ZOOM_STEP = 1.2;
const HISTORY_LIMIT = 50;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sameViewport(a: { x: number; y: number; zoom: number }, b: { x: number; y: number; zoom: number }): boolean {
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.zoom - b.zoom) < 0.001;
}

function escapeId(id: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(id) : id;
}

/**
 * 脑图画布工作区（懒加载）：单窗口内的自由画布 + 单编辑器覆盖层。
 * - 卡片用 transform: translate3d 定位；连线由单张 SVG 绘制
 * - 拖拽卡片到另一张卡片上 → 吸附为子节点并触发树形重排
 * - 双击卡片 → 挂载唯一编辑器覆盖层，失焦保存后卸载
 */
export default function BoardWorkspace(props: BoardWorkspaceProps) {
  const { group, notes, notesReady, dataDir, reloadNotes, onCreateNote, focusNoteId, onFocusHandled, onError, onToast } = props;

  const canvasRef = useRef<HTMLDivElement>(null);
  const edgeLayerRef = useRef<EdgeLayerHandle>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [linkPoint, setLinkPoint] = useState<Point | null>(null);
  const [cardMenu, setCardMenu] = useState<{ noteId: string; x: number; y: number } | null>(null);
  const [mergeSource, setMergeSource] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);

  const callbacksRef = useRef({ onError, onToast, reloadNotes, onCreateNote, onFocusHandled });
  callbacksRef.current = { onError, onToast, reloadNotes, onCreateNote, onFocusHandled };

  const { board, loaded, commit, flush, reload, externalEpoch } = useBoardState(notes, notesReady, group, (message) => callbacksRef.current.onError(message));
  const boardRef = useRef(board);
  boardRef.current = board;

  // ---------------- 撤销 / 重做（只记录脑图拓扑与外观操作） ----------------
  const historyRef = useRef<{ past: Board[]; future: Board[] }>({ past: [], future: [] });
  const [historyFlags, setHistoryFlags] = useState({ canUndo: false, canRedo: false });
  const refreshHistoryFlags = useCallback(() => {
    setHistoryFlags((prev) => {
      const next = {
        canUndo: historyRef.current.past.length > 0,
        canRedo: historyRef.current.future.length > 0,
      };
      return prev.canUndo === next.canUndo && prev.canRedo === next.canRedo ? prev : next;
    });
  }, []);
  const commitWithHistory = useCallback(
    (updater: (prev: Board) => Board, opts?: { immediate?: boolean }) => {
      const prev = boardRef.current;
      if (!prev) return;
      const next = updater(prev);
      if (next === prev) return;
      const history = historyRef.current;
      history.past.push(prev);
      if (history.past.length > HISTORY_LIMIT) history.past.shift();
      history.future = [];
      refreshHistoryFlags();
      commit(() => next, opts);
    },
    [commit, refreshHistoryFlags],
  );
  const undo = useCallback(() => {
    const current = boardRef.current;
    const previous = historyRef.current.past.pop();
    if (!current || !previous) return;
    historyRef.current.future.push(current);
    refreshHistoryFlags();
    commit((prev) => ({ ...previous, viewport: prev.viewport }), { immediate: true });
    callbacksRef.current.onToast("已撤销");
  }, [commit, refreshHistoryFlags]);
  const redo = useCallback(() => {
    const current = boardRef.current;
    const next = historyRef.current.future.pop();
    if (!current || !next) return;
    historyRef.current.past.push(current);
    refreshHistoryFlags();
    commit((prev) => ({ ...next, viewport: prev.viewport }), { immediate: true });
    callbacksRef.current.onToast("已重做");
  }, [commit, refreshHistoryFlags]);
  // 外部改写（迷你树折叠、桌面磁贴、合并等）后旧快照已不可靠，清空撤销栈
  useEffect(() => {
    historyRef.current = { past: [], future: [] };
    refreshHistoryFlags();
  }, [externalEpoch, refreshHistoryFlags]);

  // 退出 / 切换数据目录前，后端会请求所有窗口落盘并等待本窗口回执（脑图拓扑的未落盘改动也参与）
  useEffect(() => registerFlushHandler(flush), [flush]);

  // 记录「最近一次由本组件写入/同步的 board.viewport」，用于区分外部改写（桌面磁贴/切换目录）与自己的保存回声
  const persistedViewportRef = useRef(INITIAL_VIEWPORT);
  const persistViewport = useCallback(
    (vp: { x: number; y: number; zoom: number }) => {
      persistedViewportRef.current = vp;
      commit((prev) => (sameViewport(prev.viewport, vp) ? prev : { ...prev, viewport: vp }));
    },
    [commit],
  );
  const { viewport, viewportRef, zoomAt, panBy, centerOn, fitAll, syncFrom } = useViewport(INITIAL_VIEWPORT, persistViewport);

  // ---------------- 尺寸 ----------------
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize((prev) => (prev.w === rect.width && prev.h === rect.height ? prev : { w: rect.width, h: rect.height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 初次载入：同步后端保存的视口；若为默认视口且有节点，等画布尺寸就绪后自动适配全部一次
  const initialSyncedRef = useRef(false);
  const autoFitDoneRef = useRef(false);
  const initialViewportRef = useRef(INITIAL_VIEWPORT);
  useEffect(() => {
    if (!board || initialSyncedRef.current) return;
    syncFrom(board.viewport);
    persistedViewportRef.current = board.viewport;
    initialViewportRef.current = board.viewport;
    initialSyncedRef.current = true;
  }, [board, syncFrom]);
  useEffect(() => {
    if (!board || !initialSyncedRef.current || autoFitDoneRef.current || size.w === 0) return;
    const vp = initialViewportRef.current;
    const isDefault = vp.x === 0 && vp.y === 0 && vp.zoom === 1;
    autoFitDoneRef.current = true;
    if (isDefault) {
      const ids = computeVisibleIds(board);
      const points = [...ids].map((id) => ({ x: board.nodes[id].x, y: board.nodes[id].y }));
      const bounds = boundsOfPoints(points);
      if (bounds) fitAll(bounds, size.w, size.h);
    }
  }, [board, size.w, size.h, fitAll]);

  // 外部改写（切换数据目录/桌面磁贴）导致 board.viewport 与本地最近写入值不同时，同步回视口
  useEffect(() => {
    if (!board || !initialSyncedRef.current) return;
    const vp = board.viewport;
    if (sameViewport(vp, persistedViewportRef.current)) return;
    persistedViewportRef.current = vp;
    syncFrom(vp);
  }, [board, syncFrom]);

  // ---------------- 派生数据 ----------------
  const visibleSet = useMemo(() => (board ? computeVisibleIds(board) : new Set<string>()), [board]);
  const visibleSetRef = useRef(visibleSet);
  visibleSetRef.current = visibleSet;

  const noteMap = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);

  // 组内便签集合变化（新建/删除）时旧快照的节点已过时，清空撤销栈
  const noteIdsKey = useMemo(() => notes.map((note) => note.id).sort().join(","), [notes]);
  const lastNoteIdsKeyRef = useRef(noteIdsKey);
  useEffect(() => {
    if (lastNoteIdsKeyRef.current === noteIdsKey) return;
    lastNoteIdsKeyRef.current = noteIdsKey;
    historyRef.current = { past: [], future: [] };
    refreshHistoryFlags();
  }, [noteIdsKey, refreshHistoryFlags]);

  // 新建子卡片后等便签列表刷新完再自动打开编辑器
  const pendingEditRef = useRef<string | null>(null);
  useEffect(() => {
    const pending = pendingEditRef.current;
    if (pending && noteMap.has(pending) && boardRef.current?.nodes[pending]) {
      pendingEditRef.current = null;
      setSelectedId(pending);
      setEditingId(pending);
    }
  }, [noteMap]);

  const points = useMemo(() => {
    const result: Record<string, Point> = {};
    if (board) {
      for (const id of visibleSet) {
        const node = board.nodes[id];
        result[id] = { x: node.x, y: node.y };
      }
    }
    return result;
  }, [board, visibleSet]);

  const lod = viewport.zoom < LOD_ZOOM;

  const culledIds = useMemo(
    () => (board && size.w > 0 ? cullNodes(board, visibleSet, viewport, size.w, size.h) : []),
    [board, visibleSet, viewport, size.w, size.h],
  );

  const renderIds = useMemo(() => {
    const set = new Set(culledIds);
    for (const id of [selectedId, editingId, draggingId]) {
      if (id && visibleSet.has(id) && board?.nodes[id]) set.add(id);
    }
    return [...set];
  }, [culledIds, selectedId, editingId, draggingId, visibleSet, board]);

  const edges = useMemo(() => (board ? buildEdgeList(board, visibleSet, points) : []), [board, visibleSet, points]);

  const edgeViewBox = useMemo(() => {
    const zoom = viewport.zoom;
    return { x: -viewport.x / zoom, y: -viewport.y / zoom, w: (size.w || 800) / zoom, h: (size.h || 600) / zoom };
  }, [viewport, size.w, size.h]);

  const childCount = useMemo(() => {
    const counts = new Map<string, number>();
    if (board) {
      for (const node of Object.values(board.nodes)) {
        if (node.parentId) counts.set(node.parentId, (counts.get(node.parentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [board]);

  // 是否存在有子节点且展开/折叠的卡片（用于工具栏的「折叠全部 / 展开全部」按钮）
  const parentStates = useMemo(() => {
    if (!board) return { anyExpanded: false, anyCollapsed: false };
    const parents = new Set<string>();
    for (const node of Object.values(board.nodes)) {
      if (node.parentId && board.nodes[node.parentId]) parents.add(node.parentId);
    }
    let anyExpanded = false;
    let anyCollapsed = false;
    for (const id of parents) {
      if (board.nodes[id].collapsed) anyCollapsed = true;
      else anyExpanded = true;
    }
    return { anyExpanded, anyCollapsed };
  }, [board]);

  // board 变化后把卡片的 transform 与连线重新对齐到权威数据（拖动过程会直接改 DOM）
  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (el && board) {
      for (const id of renderIds) {
        const node = board.nodes[id];
        const card = el.querySelector<HTMLElement>(`[data-note-id="${escapeId(id)}"]`);
        if (node && card) card.style.transform = `translate3d(${node.x}px, ${node.y}px, 0)`;
      }
    }
    edgeLayerRef.current?.reset();
  }, [board, renderIds]);

  useEffect(() => {
    if (editingId && (!board || !board.nodes[editingId] || !noteMap.has(editingId))) setEditingId(null);
  }, [board, noteMap, editingId]);

  // ---------------- 合并（提前声明：拖动处理器在合并选择模式下会调用它） ----------------
  const performMergeRef = useRef<(sourceId: string, targetId: string) => void>(() => {});
  const performMerge = useCallback(
    async (sourceId: string, targetId: string) => {
      setMergeSource(null);
      if (sourceId === targetId) return;
      try {
        await flush();
        await mergeNotes(sourceId, targetId, BOARD_SOURCE);
        setEditingId((current) => (current === sourceId ? null : current));
        setSelectedId((current) => (current === sourceId ? targetId : current));
        await callbacksRef.current.reloadNotes();
        await reload();
        callbacksRef.current.onToast("已合并到目标便签");
      } catch (err) {
        callbacksRef.current.onError(errorMessage(err));
      }
    },
    [flush, reload],
  );
  performMergeRef.current = performMerge;

  // 在卡片下新建子卡片：创建便签、挂到父节点下并展开重排，列表刷新后自动打开编辑器
  const createChild = useCallback(
    async (parentId: string) => {
      const current = boardRef.current;
      const parentNode = current?.nodes[parentId];
      if (!current || !parentNode) return;
      try {
        await flush();
        const created = await createNote(BOARD_SOURCE, group);
        const point = { x: parentNode.x, y: parentNode.y + CARD_H + 64 };
        commit((prev) => {
          const parent = prev.nodes[parentId];
          if (!parent) return prev;
          const nodes = {
            ...prev.nodes,
            [parentId]: { ...parent, collapsed: false },
            [created.id]: makeNode(point, parentId),
          };
          const next: Board = { ...prev, nodes };
          const root = rootOf(next, parentId);
          return applyPositions(next, layoutTrees(next, [root]));
        }, { immediate: true });
        setSelectedId(created.id);
        pendingEditRef.current = created.id;
        await callbacksRef.current.reloadNotes();
        callbacksRef.current.onToast("已新建子卡片");
      } catch (err) {
        callbacksRef.current.onError(errorMessage(err));
      }
    },
    [flush, commit, group],
  );

  const setCardColor = useCallback(
    (noteId: string, color: string | null) => {
      commitWithHistory(
        (prev) => {
          const node = prev.nodes[noteId];
          if (!node || (node.color ?? null) === color) return prev;
          return { ...prev, nodes: { ...prev.nodes, [noteId]: { ...node, color } } };
        },
        { immediate: true },
      );
    },
    [commitWithHistory],
  );

  // ---------------- 拖动 ----------------
  const dragRef = useRef<DragState | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  /** 拖动中指针是否已移出应用窗口（用于「拖到桌面 → 生成磁贴」） */
  const outsideRef = useRef(false);

  const handleCardPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, noteId: string) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      // 点击画布上的卡片/空白时让编辑器覆盖层失焦（触发保存并卸载）；卡片自身不是可聚焦元素，需手动 blur
      const active = document.activeElement as HTMLElement | null;
      if (active && active.closest(".board-editor-overlay")) active.blur();
      const currentBoard = boardRef.current;
      if (!currentBoard) return;
      // 合并选择模式：点击目标卡片直接合并
      if (mergeSource) {
        if (mergeSource !== noteId) void performMergeRef.current(mergeSource, noteId);
        return;
      }
      setCardMenu(null);
      setSelectedId(noteId);
      const node = currentBoard.nodes[noteId];
      if (!node) return;
      const subtree = [noteId, ...collectDescendants(currentBoard, noteId)];
      const startPoints: Record<string, Point> = {};
      for (const id of subtree) {
        const n = currentBoard.nodes[id];
        if (n) startPoints[id] = { x: n.x, y: n.y };
      }
      dragRef.current = {
        id: noteId,
        subtree,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startPoints,
        moved: false,
        lastDx: 0,
        lastDy: 0,
      };
      setDraggingId(noteId);
    },
    [mergeSource],
  );

  useEffect(() => {
    if (!draggingId) return;
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const el = canvasRef.current;
      const currentBoard = boardRef.current;
      if (!drag || !el || !currentBoard) return;
      const zoom = viewportRef.current.zoom;
      const rawDx = (event.clientX - drag.startClientX) / zoom;
      const rawDy = (event.clientY - drag.startClientY) / zoom;
      if (!drag.moved && Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY) < 4) return;
      drag.moved = true;
      drag.lastDx = rawDx;
      drag.lastDy = rawDy;
      const outside =
        event.clientX < 0 || event.clientY < 0 || event.clientX > window.innerWidth || event.clientY > window.innerHeight;
      if (outside !== outsideRef.current) {
        outsideRef.current = outside;
        el.classList.toggle("drag-outside", outside);
      }
      if (outside) return; // 指针在窗口外：卡片停在原处，松手即生成桌面磁贴
      for (const id of drag.subtree) {
        const start = drag.startPoints[id];
        if (!start) continue;
        const point = { x: start.x + rawDx, y: start.y + rawDy };
        const card = el.querySelector<HTMLElement>(`[data-note-id="${escapeId(id)}"]`);
        if (card) card.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
        edgeLayerRef.current?.moveNode(id, point);
      }
      // 命中检测：被拖卡片中心与哪张可见卡片重叠
      const draggedStart = drag.startPoints[drag.id];
      const probe = { x: draggedStart.x + rawDx, y: draggedStart.y + rawDy };
      const exclude = new Set(drag.subtree);
      let target: string | null = null;
      for (const id of visibleSetRef.current) {
        if (exclude.has(id)) continue;
        const n = currentBoard.nodes[id];
        if (!n) continue;
        if (isOverlap(probe, { x: n.x, y: n.y })) {
          target = id;
          break;
        }
      }
      if (target !== dropTargetRef.current) {
        dropTargetRef.current = target;
        setDropTargetId(target);
      }
    };

    const onUp = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      const target = dropTargetRef.current;
      dropTargetRef.current = null;
      const wasOutside = outsideRef.current;
      outsideRef.current = false;
      canvasRef.current?.classList.remove("drag-outside");
      setDraggingId(null);
      setDropTargetId(null);
      const currentBoard = boardRef.current;
      if (!drag || !currentBoard) return;
      if (!drag.moved) return;
      if (wasOutside) {
        // 拖出应用窗口：在鼠标位置生成桌面磁贴（等价于从这个便签「变回桌面便签」）
        edgeLayerRef.current?.reset();
        void (async () => {
          try {
            const pos = await cursorPosition();
            await openTileWindowAt(drag.id, pos.x, pos.y);
            callbacksRef.current.onToast("已拖到桌面生成磁贴");
          } catch (err) {
            callbacksRef.current.onError(errorMessage(err));
          }
        })();
        return;
      }
      const dx = drag.lastDx;
      const dy = drag.lastDy;
      if (target && !wouldCreateCycle(currentBoard, drag.id, target)) {
        commitWithHistory(
          (prev) => {
            const nodes = { ...prev.nodes };
            const dragged = nodes[drag.id];
            if (!dragged) return prev;
            nodes[drag.id] = { ...dragged, parentId: target };
            let next = { ...prev, nodes };
            const root = rootOf(next, target);
            next = applyPositions(next, layoutTrees(next, [root]));
            return next;
          },
          { immediate: true },
        );
        callbacksRef.current.onToast("已吸附为子节点");
      } else {
        commitWithHistory(
          (prev) => {
            const nodes = { ...prev.nodes };
            for (const id of drag.subtree) {
              const start = drag.startPoints[id];
              const node = nodes[id];
              if (node && start) nodes[id] = { ...node, x: start.x + dx, y: start.y + dy };
            }
            return { ...prev, nodes };
          },
          { immediate: true },
        );
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [draggingId, commitWithHistory, viewportRef]);

  // ---------------- 自由连线 ----------------
  const handleLinkHandleDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, noteId: string) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      const node = boardRef.current?.nodes[noteId];
      if (!node) return;
      setSelectedId(noteId);
      setLinkFrom(noteId);
      setLinkPoint({ x: node.x + CARD_W / 2, y: node.y + CARD_H / 2 });
    },
    [],
  );

  useEffect(() => {
    if (!linkFrom) return;
    const toWorld = (event: PointerEvent): Point | null => {
      const el = canvasRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const vp = viewportRef.current;
      return {
        x: (event.clientX - rect.left - vp.x) / vp.zoom,
        y: (event.clientY - rect.top - vp.y) / vp.zoom,
      };
    };
    const onMove = (event: PointerEvent) => {
      const point = toWorld(event);
      if (point) setLinkPoint(point);
    };
    const onUp = (event: PointerEvent) => {
      const point = toWorld(event);
      const currentBoard = boardRef.current;
      setLinkFrom(null);
      setLinkPoint(null);
      if (!point || !currentBoard) return;
      const hit = hitTestCard(currentBoard, [...visibleSetRef.current], point.x, point.y);
      if (!hit || hit === linkFrom) return;
      const exists = currentBoard.edges.some(
        (edge) => (edge.from === linkFrom && edge.to === hit) || (edge.from === hit && edge.to === linkFrom),
      );
      if (exists) return;
      const id = `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      commitWithHistory((prev) => ({ ...prev, edges: [...prev.edges, { id, from: linkFrom, to: hit }] }), { immediate: true });
      callbacksRef.current.onToast("已添加自由连线");
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [linkFrom, commitWithHistory, viewportRef]);

  // ---------------- 画布平移 / 滚轮 ----------------
  const panRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const handleCanvasPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    if ((event.target as HTMLElement).closest(".board-card, .board-editor-overlay, .board-toolbar, .board-hint")) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && active.closest(".board-editor-overlay")) active.blur();
    setCardMenu(null);
    setSelectedId(null);
    if (mergeSource) setMergeSource(null);
    panRef.current = { clientX: event.clientX, clientY: event.clientY };
    setPanning(true);
  };

  useEffect(() => {
    if (!panning) return;
    let last = panRef.current;
    const onMove = (event: PointerEvent) => {
      if (!last) return;
      const dx = event.clientX - last.clientX;
      const dy = event.clientY - last.clientY;
      last = { clientX: event.clientX, clientY: event.clientY };
      panRef.current = last;
      panBy(dx, dy);
    };
    const onUp = () => {
      panRef.current = null;
      setPanning(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [panning, panBy]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor);
      } else {
        const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
        const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
        panBy(-dx, -dy);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, panBy]);

  // Esc 取消合并/连线/菜单/编辑
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (cardMenu) setCardMenu(null);
      else if (mergeSource) setMergeSource(null);
      else if (linkFrom) {
        setLinkFrom(null);
        setLinkPoint(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cardMenu, mergeSource, linkFrom]);

  // 卡片菜单点击外部关闭
  useEffect(() => {
    if (!cardMenu) return;
    const close = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest(".board-card-menu")) return;
      setCardMenu(null);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [cardMenu]);

  // ---------------- 操作 ----------------
  const toggleCollapse = useCallback(
    (noteId: string) => {
      commitWithHistory(
        (prev) => {
          const node = prev.nodes[noteId];
          if (!node) return prev;
          return { ...prev, nodes: { ...prev.nodes, [noteId]: { ...node, collapsed: !node.collapsed } } };
        },
        { immediate: true },
      );
    },
    [commitWithHistory],
  );

  const detachParent = useCallback(
    (noteId: string) => {
      commitWithHistory(
        (prev) => {
          const node = prev.nodes[noteId];
          if (!node || !node.parentId) return prev;
          return { ...prev, nodes: { ...prev.nodes, [noteId]: { ...node, parentId: null, collapsed: false } } };
        },
        { immediate: true },
      );
      callbacksRef.current.onToast("已解除父子关系");
    },
    [commitWithHistory],
  );

  const performDelete = useCallback(
    async (noteId: string) => {
      try {
        await flush();
        if (editingId === noteId) setEditingId(null);
        await deleteNote(noteId, BOARD_SOURCE);
        if (selectedId === noteId) setSelectedId(null);
        await callbacksRef.current.reloadNotes();
        callbacksRef.current.onToast("已删除");
      } catch (err) {
        callbacksRef.current.onError(errorMessage(err));
      }
    },
    [flush, editingId, selectedId],
  );

  const handleDeleteFreeEdge = useCallback(
    (edgeId: string) => {
      commitWithHistory((prev) => ({ ...prev, edges: prev.edges.filter((edge) => edge.id !== edgeId) }), { immediate: true });
      callbacksRef.current.onToast("已删除连线");
    },
    [commitWithHistory],
  );

  const handlePinTile = async (noteId: string) => {
    try {
      await openTileWindow(noteId);
      callbacksRef.current.onToast("已钉到桌面");
    } catch (err) {
      callbacksRef.current.onError(errorMessage(err));
    }
  };

  const handlePinTree = async (noteId: string) => {
    try {
      await openTreeTile(noteId);
      callbacksRef.current.onToast("已钉为迷你树磁贴");
    } catch (err) {
      callbacksRef.current.onError(errorMessage(err));
    }
  };

  const handleTidyAll = () => {
    const current = boardRef.current;
    if (!current) return;
    const next = applyPositions(current, layoutForest(current));
    commitWithHistory(() => next, { immediate: true });
    const ids = computeVisibleIds(next);
    const bounds = boundsOfPoints([...ids].map((id) => ({ x: next.nodes[id].x, y: next.nodes[id].y })));
    if (bounds && size.w > 0) fitAll(bounds, size.w, size.h);
    callbacksRef.current.onToast("已一键整理布局");
  };

  const handleFit = () => {
    const current = boardRef.current;
    if (!current || size.w === 0) return;
    const ids = computeVisibleIds(current);
    const bounds = boundsOfPoints([...ids].map((id) => ({ x: current.nodes[id].x, y: current.nodes[id].y })));
    fitAll(bounds, size.w, size.h);
  };

  // 脑图快捷键：Ctrl+Z 撤销 / Ctrl+Shift+Z 或 Ctrl+Y 重做 / Enter 编辑 / Delete 删除 / Tab 新建子卡片
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true'], .board-editor-overlay")) return;
      const ctrl = event.ctrlKey || event.metaKey;
      if (ctrl && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (ctrl && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (confirmDelete || ctrl || event.altKey) return;
      const current = boardRef.current;
      const active =
        selectedId && current?.nodes[selectedId] && visibleSetRef.current.has(selectedId) ? selectedId : null;
      if (!active) return;
      if (event.key === "Enter") {
        event.preventDefault();
        setEditingId(active);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        setConfirmDelete(active);
      } else if (event.key === "Tab") {
        event.preventDefault();
        void createChild(active);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, selectedId, confirmDelete, createChild]);

  // 迷你树磁贴双击聚焦
  useEffect(() => {
    if (!focusNoteId || !board || size.w === 0) return;
    const node = board.nodes[focusNoteId];
    if (node) {
      centerOn(node.x + CARD_W / 2, node.y + CARD_H / 2, size.w, size.h, Math.max(viewportRef.current.zoom, 0.9));
      setSelectedId(focusNoteId);
    }
    callbacksRef.current.onFocusHandled?.();
  }, [focusNoteId, board, size.w, size.h, centerOn, viewportRef]);

  // ---------------- 编辑器覆盖层位置 ----------------
  let overlayRect: { left: number; top: number; width: number; height: number } | null = null;
  const editingNode = editingId && board ? board.nodes[editingId] : null;
  if (editingId && editingNode && size.w > 0) {
    const width = clamp(Math.max(CARD_W * viewport.zoom + 150, 340), 340, Math.min(560, Math.max(340, size.w - 16)));
    const height = clamp(Math.max(CARD_H * viewport.zoom + 220, 300), 300, Math.max(300, size.h - 16));
    const screenX = editingNode.x * viewport.zoom + viewport.x;
    const screenY = editingNode.y * viewport.zoom + viewport.y;
    overlayRect = {
      left: clamp(screenX, 8, Math.max(8, size.w - width - 8)),
      top: clamp(screenY, 8, Math.max(8, size.h - height - 8)),
      width,
      height,
    };
  }

  const menuNote = cardMenu ? noteMap.get(cardMenu.noteId) : undefined;
  const menuNode = cardMenu && board ? board.nodes[cardMenu.noteId] : undefined;
  const linkNode = linkFrom && board ? board.nodes[linkFrom] : undefined;

  return (
    <div className={`board-shell${panning ? " panning" : ""}`}>
      <div
        ref={canvasRef}
        className="board-canvas"
        onPointerDown={handleCanvasPointerDown}
        onContextMenu={(event) => event.preventDefault()}
      >
        {/* 连线层（单张 SVG，viewBox 跟随视口） */}
        <EdgeLayer ref={edgeLayerRef} edges={edges} points={points} viewBox={edgeViewBox} onFreeEdgeDoubleClick={handleDeleteFreeEdge} />

        {/* 自由连线拖拽预览 */}
        {linkFrom && linkNode && linkPoint && (
          <svg className="board-edges board-edges-temp" viewBox={`${edgeViewBox.x} ${edgeViewBox.y} ${edgeViewBox.w} ${edgeViewBox.h}`} preserveAspectRatio="none" aria-hidden="true">
            <path
              className="board-edge free temp"
              vectorEffect="non-scaling-stroke"
              d={freeEdgePath({ x: linkNode.x, y: linkNode.y }, { x: linkPoint.x - CARD_W / 2, y: linkPoint.y - CARD_H / 2 })}
            />
          </svg>
        )}

        {/* 卡片世界层：translate + scale；缩放 < 60% 时启用 LOD */}
        <div
          className={`board-world${lod ? " lod-low" : ""}`}
          style={{ transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})` }}
        >
          {board &&
            renderIds.map((id) => {
              const node = board.nodes[id];
              const note = noteMap.get(id);
              if (!node || !note) return null;
              return (
                <BoardCard
                  key={id}
                  note={note}
                  node={node}
                  color={cardColor(id, node.color)}
                  selected={selectedId === id || mergeSource === id}
                  editing={editingId === id}
                  lod={lod}
                  hasChildren={(childCount.get(id) ?? 0) > 0}
                  dropTarget={dropTargetId === id}
                  dragging={draggingId === id}
                  linking={linkFrom === id}
                  onPointerDown={handleCardPointerDown}
                  onDoubleClick={setEditingId}
                  onToggleCollapse={toggleCollapse}
                  onOpenMenu={(noteId, x, y) => setCardMenu({ noteId, x, y })}
                  onLinkHandleDown={handleLinkHandleDown}
                />
              );
            })}
        </div>

        {/* 编辑器覆盖层：全局唯一，仅在双击编辑时挂载，失焦保存后卸载 */}
        {editingId && overlayRect && (
          <EditorOverlay
            key={editingId}
            noteId={editingId}
            dataDir={dataDir}
            left={overlayRect.left}
            top={overlayRect.top}
            width={overlayRect.width}
            height={overlayRect.height}
            color={cardColor(editingId, board?.nodes[editingId]?.color)}
            onSaved={(meta) => {
              callbacksRef.current.reloadNotes();
              void meta;
            }}
            onClose={() => setEditingId(null)}
            onError={(message) => callbacksRef.current.onError(message)}
          />
        )}

        {/* 工具栏 */}
        <div className="board-toolbar">
          <button className="board-tool-btn" title="新建便签" onClick={() => onCreateNote()}>
            <IconPlus size={15} />
          </button>
          <span className="board-tool-sep" />
          <button className="board-tool-btn" title="缩小 (Ctrl+滚轮)" onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / ZOOM_STEP)}>
            <IconMinus size={15} />
          </button>
          <button className="board-tool-zoom" title="重置为 100%" onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / viewport.zoom)}>
            {Math.round(viewport.zoom * 100)}%
          </button>
          <button className="board-tool-btn" title="放大 (Ctrl+滚轮)" onClick={() => zoomAt(size.w / 2, size.h / 2, ZOOM_STEP)}>
            <IconPlus size={15} />
          </button>
          <button className="board-tool-btn" title="适配全部卡片" onClick={handleFit}>
            <IconFit size={15} />
          </button>
          <button className="board-tool-btn text" title="一键树形整理" onClick={handleTidyAll}>
            整理
          </button>
          <span className="board-tool-sep" />
          <button
            className="board-tool-btn text"
            title={parentStates.anyExpanded ? "折叠全部子节点" : "展开全部子节点"}
            disabled={!parentStates.anyExpanded && !parentStates.anyCollapsed}
            onClick={() =>
              commitWithHistory((prev) => setAllCollapsed(prev, parentStates.anyExpanded), { immediate: true })
            }
          >
            {parentStates.anyExpanded ? "折叠全部" : "展开全部"}
          </button>
          <span className="board-tool-sep" />
          <button className="board-tool-btn" title="撤销 (Ctrl+Z)" disabled={!historyFlags.canUndo} onClick={undo}>
            <IconUndo size={15} />
          </button>
          <button
            className="board-tool-btn"
            title="重做 (Ctrl+Shift+Z)"
            disabled={!historyFlags.canRedo}
            onClick={redo}
          >
            <IconRedo size={15} />
          </button>
        </div>

        {(mergeSource || linkFrom) && (
          <div className="board-hint">
            <IconBoard size={13} />
            <span>{mergeSource ? "点击要合并到的目标卡片 · Esc 取消" : "拖到另一张卡片上松开即可连线 · Esc 取消"}</span>
          </div>
        )}

        {loaded && notes.length === 0 && (
          <div className="board-empty">
            <IconBoard size={34} />
            <div className="board-empty-title">脑图还是空的</div>
            <div className="board-hint-text">先新建一条便签，它会成为画布上的第一张卡片</div>
            <button className="btn primary" onClick={() => onCreateNote()}>
              <IconPlus size={14} />
              新建便签
            </button>
          </div>
        )}
      </div>

      {/* 卡片右键/菜单 */}
      {cardMenu && menuNote && menuNode && (
        <div
          className="menu-pop board-card-menu"
          style={{ left: clamp(cardMenu.x, 8, Math.max(8, window.innerWidth - 190)), top: clamp(cardMenu.y, 8, Math.max(8, window.innerHeight - 360)) }}
        >
          <div className="board-color-row" aria-label="卡片颜色">
            <button
              type="button"
              className={`board-color-dot default${!menuNode.color ? " active" : ""}`}
              title="默认配色（按便签自动分配）"
              onClick={() => {
                setCardColor(cardMenu.noteId, null);
                setCardMenu(null);
              }}
            >
              自动
            </button>
            {CARD_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`board-color-dot${menuNode.color === color ? " active" : ""}`}
                style={{ background: color }}
                title="设置卡片颜色"
                onClick={() => {
                  setCardColor(cardMenu.noteId, color);
                  setCardMenu(null);
                }}
              />
            ))}
          </div>
          <button className="menu-item" onClick={() => { setEditingId(cardMenu.noteId); setCardMenu(null); }}>
            编辑内容
          </button>
          <button
            className="menu-item"
            onClick={() => {
              const parentId = cardMenu.noteId;
              setCardMenu(null);
              void createChild(parentId);
            }}
          >
            新建子卡片
          </button>
          {(childCount.get(cardMenu.noteId) ?? 0) > 0 && (
            <button className="menu-item" onClick={() => { toggleCollapse(cardMenu.noteId); setCardMenu(null); }}>
              {menuNode.collapsed ? "展开子节点" : "折叠子节点"}
            </button>
          )}
          {menuNode.parentId && (
            <button className="menu-item" onClick={() => { detachParent(cardMenu.noteId); setCardMenu(null); }}>
              解除父子关系
            </button>
          )}
          <button className="menu-item" onClick={() => { void handlePinTree(cardMenu.noteId); setCardMenu(null); }}>
            钉为迷你树磁贴
          </button>
          <button className="menu-item" onClick={() => { void handlePinTile(cardMenu.noteId); setCardMenu(null); }}>
            钉到桌面磁贴
          </button>
          <button className="menu-item" onClick={() => { setMergeSource(cardMenu.noteId); setCardMenu(null); }}>
            合并到另一张卡片…
          </button>
          <button className="menu-item danger" onClick={() => { setConfirmDelete(cardMenu.noteId); setCardMenu(null); }}>
            删除便签
          </button>
        </div>
      )}

      {mergeSource && (
        <div className="board-merge-bar">
          <IconLink size={14} />
          <span>合并「{displayTitle(noteMap.get(mergeSource) ?? { title: "", preview: "" })}」到：点击目标卡片</span>
          <button className="icon-btn" title="取消合并" onClick={() => setMergeSource(null)}>
            <IconClose size={14} />
          </button>
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="删除便签"
          message={`确定要删除「${displayTitle(noteMap.get(confirmDelete) ?? { title: "", preview: "" })}」吗？删除后无法恢复，便签里的图片也会一并删除。`}
          confirmText="删除"
          danger
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            void performDelete(target);
          }}
        />
      )}
    </div>
  );
}

/** 收集节点所有后代 id（含折叠隐藏的）。 */
function collectDescendants(board: NonNullable<ReturnType<typeof useBoardState>["board"]>, id: string): string[] {
  const out: string[] = [];
  const stack: string[] = [id];
  const seen = new Set<string>([id]);
  while (stack.length > 0) {
    const current = stack.pop() as string;
    for (const [nodeId, node] of Object.entries(board.nodes)) {
      if (node.parentId === current && !seen.has(nodeId)) {
        seen.add(nodeId);
        out.push(nodeId);
        stack.push(nodeId);
      }
    }
  }
  return out;
}
