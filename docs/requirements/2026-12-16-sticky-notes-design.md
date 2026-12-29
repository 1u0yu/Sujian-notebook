# 素笺（Sujian）桌面便签应用 — 设计文档

- 日期：2026-12-16
- 状态：已实现（见文末「实现备注」）
- 参考项目：[Achilng/floral-notepaper](https://github.com/Achilng/floral-notepaper)（花笺，仅借鉴其技术路线与视觉气质，不复制其代码）；[themiskang/margin-study](https://github.com/themiskang/margin-study)（MarginStudy，脑图与卡片化整理思路的参考）

## 1. 目标与范围

做一个轻量、简洁、低占用的跨平台桌面便签工具：

- 便签管理：新建、编辑、删除、置顶、搜索、标签分类、自动保存
- Markdown 编辑与预览（GFM）
- 插入图片：工具栏选图、粘贴截图、拖入图片文件；图片复制到应用数据目录
- 托盘图标 + 全局快捷键（默认 `Ctrl+Space`）呼出快捷便签小窗
- 磁贴/置顶小窗：把某条便签固定为桌面小窗，随时查看
- 深色模式（浅色 / 深色 / 跟随系统）
- 导入/导出 `.md` 文件（导出时带上引用的图片）

不在本期范围：云同步、多端同步、富文本所见即所得、数学公式/图表、多语言、自动更新、手机端。

## 2. 技术选型

| 层 | 选型 | 理由 |
| --- | --- | --- |
| 桌面壳 | Tauri 2（系统 WebView2，不打包 Chromium） | 安装包约 5–10 MB，空闲内存远低于 Electron |
| 前端 | React 19 + TypeScript + Vite | 与参考项目一致，生态成熟 |
| 样式 | 原生 CSS + CSS 变量（不引入 Tailwind / UI 库） | 减少依赖与构建复杂度，样式体积小 |
| Markdown | react-markdown + remark-gfm + rehype-sanitize | 满足 GFM，安全过滤；按需懒加载 |
| 字体 | 系统字体栈（不打包中文字体） | 中文字体动辄数 MB，直接省掉 |
| 状态 | React Hooks，无状态库 | 应用规模小，避免额外运行时 |
| 存储 | 本地文件（每条便签一个 JSON + 图片资源目录） | 无需数据库，透明可备份，单条写入不重写全库 |

## 3. 架构

### 3.1 目录

```text
sujian/
├── index.html                     前端入口
├── package.json / tsconfig.json / vite.config.ts
├── src/                           前端（React + TS）
│   ├── main.tsx                   入口：按窗口类型挂载
│   ├── App.tsx                    主窗口
│   ├── QuickNote.tsx              快捷便签小窗
│   ├── TileNote.tsx               磁贴/置顶小窗
│   ├── pages/MainWindow.tsx       主界面（侧栏 + 列表 + 编辑器）
│   ├── components/                通用组件（编辑器、预览、图标、弹窗等）
│   ├── features/
│   │   ├── notes/                 便签 API 封装、类型、工具函数
│   │   ├── settings/              设置与主题
│   │   ├── markdown/              预览渲染、图片路径解析
│   │   └── images/                插入图片逻辑
│   ├── styles/                    全局样式与主题变量
│   └── lib/                       通用小工具（防抖、时间格式化等）
├── src-tauri/                     Rust 后端（Tauri 约定目录）
│   ├── Cargo.toml / build.rs / tauri.conf.json
│   ├── capabilities/default.json
│   ├── icons/
│   └── src/
│       ├── main.rs / lib.rs       入口、命令注册、托盘与快捷键
│       ├── store.rs               便签/图片/导入导出的纯逻辑（不依赖 Tauri，可单测）
│       ├── settings.rs            应用设置读写
│       ├── windows.rs             主窗/快捷小窗/磁贴窗口的创建与控制
│       └── error.rs               统一错误类型
├── tests/unit/                    前端单元测试（Vitest）
├── docs/requirements/             本设计文档
├── scripts/                       辅助脚本
└── assets/                        应用图标源文件等
```

### 3.2 数据存储

应用数据目录（Tauri `app_data_dir`，Windows 为 `%APPDATA%\com.sujian.app`）：

```text
<data_dir>/
├── notes/<note-id>.json     每条便签一个文件
├── assets/<note-id>/        该便签插入的图片（uuid 命名，不删原图不影响）
└── settings.json            主题、快捷键、关闭到托盘等设置
```

便签 JSON 结构：

```json
{
  "id": "uuid",
  "title": "标题",
  "content": "Markdown 正文",
  "tags": ["工作", "灵感"],
  "pinned": false,
  "created_at": "2026-12-16T09:00:00Z",
  "updated_at": "2026-12-16T09:05:00Z"
}
```

- Markdown 中的图片使用相对路径引用：`![alt](assets/<note-id>/<file>.png)`。
- 渲染时前端把相对路径解析为 `<data_dir>/<src>`，经 Tauri asset 协议（`convertFileSrc`）加载。
- 列表接口只返回元数据（标题、标签、置顶、时间、摘要、字数），不返回正文，避免整库内容常驻内存。

### 3.3 数据流

- 前端通过 `invoke` 调用 Rust 命令；Rust 只做文件读写、图片拷贝、导入导出、窗口管理。
- 写操作完成后，Rust 广播 `notes-changed` 事件（带便签 id 与变更类型），主窗口、快捷小窗、磁贴窗口各自刷新；因此多个窗口始终一致。
- 编辑器自动保存：输入后防抖 600ms 保存；切换便签、失焦、窗口关闭前立即保存。

### 3.4 Rust 命令清单

| 命令 | 说明 |
| --- | --- |
| `notes_list()` | 返回所有便签元数据（按 updated_at 倒序） |
| `notes_get(id)` | 读取单条便签全文 |
| `notes_create()` | 新建空便签 |
| `notes_save(id, patch)` | 保存标题/正文/标签/置顶，更新 updated_at |
| `notes_delete(id)` | 删除便签及其图片目录 |
| `notes_save_image_bytes(note_id, bytes, ext)` | 保存粘贴/拖入的图片，返回相对路径 |
| `notes_import_image(note_id, source_path)` | 拷贝本地图片到数据目录，返回相对路径 |
| `notes_import_markdown(path)` | 从 `.md` 导入为便签，顺带拷贝同目录相对路径图片 |
| `notes_export_markdown(id, dest_path)` | 导出 `.md`，并把引用图片拷到 `<标题>_assets/` 后重写链接 |
| `notes_data_dir()` | 返回数据目录绝对路径（前端拼图片地址用） |
| `settings_get()` / `settings_set(settings)` | 读写设置；变更快捷键时同步重新注册 |
| `open_tile_window(note_id)` / `close_tile_window(note_id)` | 打开/关闭磁贴小窗（已满或已存在则聚焦） |
| `toggle_quick_window()` | 显示/隐藏快捷便签小窗（托盘与全局快捷键共用） |
| `show_main_window()` / `quit_app()` | 托盘菜单使用 |

## 4. 窗口设计

| 窗口 | label | 形态 |
| --- | --- | --- |
| 主窗口 | `main` | 1180×760（最小 900×600），无系统边框、自绘标题栏；关闭按钮默认最小化到托盘（可在设置改为退出） |
| 快捷便签 | `quick` | 360×420，无边框、置顶、不占任务栏；`Ctrl+Space` 呼出/收起，Esc 收起；每次呼出新建一条便签，自动保存，空便签关闭时自动清理 |
| 磁贴 | `tile-<note-id>` | 300×260 左右，无边框、置顶、可拖动可缩放；显示该便签的 Markdown 预览；记录位置与大小以便下次恢复 |

- 所有窗口共用同一份前端产物，启动时读取 `getCurrentWindow().label` 决定渲染哪个根组件。
- 单实例：再次启动时唤起已有主窗口。

## 5. 前端界面（简洁风）

- 主界面三栏：左侧导航（全部、置顶、标签列表、设置入口）+ 中间便签列表（搜索框在列表顶部）+ 右侧编辑区。
- 编辑区：标题输入框、标签编辑行、工具栏（编辑/预览切换、插入图片、置顶为磁贴、更多：导出、删除），下方为文本域或 Markdown 预览。
- 视觉：暖纸色底（`#f7f5f0` 附近）+ 墨色文字 + 单一竹绿色强调色；圆角、细边框、留白为主；深色模式对应深灰暖黑底；过渡动画控制在 150ms 左右。字体使用系统字体栈。
- 图标：内联 SVG 组件，不引图标库。

## 6. 性能优化策略

1. Tauri 2 + 系统 WebView，无 Chromium 运行时。
2. 依赖极简：不引入 UI 库、状态库、i18n、图标库、KaTeX、内置字体。
3. Markdown 预览组件用 `React.lazy` 懒加载，只看编辑态时不解析预览依赖。
4. 列表项用 `memo`；列表只取元数据；搜索防抖（200ms）。
5. 自动保存防抖（600ms），单条便签单文件写入，不重写全库。
6. Rust release 配置：`opt-level = "s"`、`lto = true`、`codegen-units = 1`、`strip = true`、`panic = "abort"`。
7. 空闲时无轮询定时器；窗口隐藏时无渲染活动。

## 7. 错误处理

- Rust 命令统一返回 `Result<T, AppError>`，`AppError { code, message }`，前端封装 `invoke` 并在界面用轻量 Toast 提示。
- 文件损坏/缺失：列表跳过并记录，不阻塞其余便签加载。
- 图片文件过大：前端限制单张不超过 20 MB，超过给出提示。
- 导入文件非 Markdown/读取失败：提示失败原因，不改变现有数据。

## 8. 测试策略

- 前端：Vitest 单元测试覆盖纯函数（标题/摘要/字数、图片路径解析、搜索过滤、时间格式化、导入导出路径重写辅助）。
- Rust：`store.rs` 与 Tauri 解耦，`cargo test` 覆盖便签 CRUD、持久化、图片拷贝、导入导出重写。
- 手工验收：`npm run tauri dev` 后逐项验证主要流程（便签 CRUD、自动保存、插图三种方式、托盘快捷键、磁贴、深色模式、导入导出）。
- 静态检查：`tsc --noEmit`、`vite build`；Rust `cargo clippy` / `cargo fmt`（在安装 Rust 的机器上执行）。

## 9. 构建环境要求（用户本机）

- Node.js 20.19+ / 22.12+（已有 Node 22）
- Rust 工具链（rustup）
- Windows：Visual Studio C++ Build Tools + WebView2（Windows 11 已内置）
- 命令：`npm install` → `npm run tauri dev` / `npm run tauri build`

## 10. 实现备注（2026-12-16）

实现时与上文略有出入或补充的细节：

- **拖入图片**：Windows/Linux 上 WebView2/WebKitGTK 的拖放由 Tauri 接管（`dragDropEnabled: true`），前端收不到 HTML5 `drop` 事件；改为订阅 Tauri 的 `onDragDropEvent`，拿到文件路径后调用 `notes_import_image` 拷贝到 `assets/<id>/`。`MainWindow` 与 `QuickNote` 在编辑态接收拖放。粘贴截图与工具栏选图仍走 `notes_save_image_bytes`（raw payload 直传）。
- **搜索**：为避免「只取元数据」原则被破坏，新增后端命令 `notes_search(query)` 在 Rust 侧扫描标题/标签/正文，只返回命中的 id 集合；前端输入 180ms 防抖后刷新筛选。
- **快捷便签**：窗口首次通过 `Ctrl+Space` 创建（`label = "quick"`）；再次呼出若当前仍是空白便签则复用，否则新建。空便签在收起或卸载时自动删除（删除事件带 `source: "quick"`，快捷便签自身忽略，避免误判为外部删除而重建）。
- **磁贴**：`label = "tile-<noteId>"`，创建时从 `tiles.json` 恢复位置/大小；移动/缩放事件节流 300ms 写回，关闭时再保存一次。删除便签时后端同步关闭对应磁贴。
- **设置**：`settings_set` 先尝试重新注册全局快捷键，注册失败则回滚并返回错误（界面 Toast 提示），保证内存状态与磁盘一致；变更成功后广播 `settings-changed` 给所有窗口。
- **退出**：托盘「退出」或关闭到托盘关闭时，后端发 `flush-and-quit` 让各窗口立即落盘，1.2s 后退出兜底。
- **命令清单变化**：`notes_create` 增加 `source` 参数；`notes_save` 改为 `notes_save(id, patch, source)`；新增 `notes_search`、`notes_import_image`；移除未使用的 `close_tile_window` / `toggle_quick_window` / `show_main_window` / `quit_app`（窗口命令仅保留 `open_tile_window`、`hide_quick_window`、`quit_now`）。
- **测试现状**：后端 `cargo test --lib` 20 项通过；前端 `vitest run` 38 项通过；`tsc --noEmit` 与 `vite build` 通过（MarkdownPreview 独立 chunk 约 174 KB，主 chunk 约 277 KB）。沙箱内用 Xvfb + 真实 Tauri 二进制做了界面冒烟：主窗口 CRUD/自动保存/预览切换/设置弹窗/深色模式、全局快捷键呼出快捷便签与空便签清理、磁贴窗口、图片 asset 协议加载、删除确认均已验证；Windows 上的打包、托盘点击、真实窗口焦点/快捷键需在本机 `npm run tauri dev` 复验。


## 11. 迭代记录（2026-12-16 晚）

用户反馈后追加的三项改动：

1. **编辑态即时预览（Typora 式图片）+ 快捷便签 UI 重做**
   - 引入 CodeMirror 6（`@codemirror/state|view|commands|language` + `@lezer/markdown` + `@lezer/highlight`，不再依赖 `@codemirror/lang-markdown` 以免带入 html/css/js 解析器），编辑器与 Markdown 预览各自拆成独立 chunk 懒加载（主包约 279 KB / gzip 86 KB，编辑器 chunk 约 324 KB / gzip 106 KB，预览 chunk 约 174 KB / gzip 53 KB）。
   - `MarkdownEditor` 通过 `ViewPlugin` 解析语法树里的 `Image` 节点：光标不在该节点范围内时用 `Decoration.replace` 显示自定义 widget（图片 + 下方显示原始 `![alt](路径)` 文本）；点击图片把光标置入该位置，立即恢复原始 Markdown 供修改；解析用纯函数 `parseMarkdownImage`（有单测）。
   - 快捷便签工具栏改为图标按钮（预览/编辑 `IconEye`/`IconEdit`、插入图片 `IconImage`、收起 `IconClose`），品牌标识与主窗口标题栏一致（圆点 + 「快捷便签」）；快捷便签的输入区同样换成 `MarkdownEditor`。
2. **关闭主窗口直接退出 bug**
   - 根因：主窗口前端调用了 `getCurrentWindow().onCloseRequested()`；Tauri JS API 在回调未 `preventDefault()` 时会 `destroy()` 窗口——即使 Rust 端 `api.prevent_close()` 生效，窗口仍被 JS 销毁。
   - 修复：移除前端 `onCloseRequested`；Rust 端在 `WindowEvent::CloseRequested { api }` 里统一 `prevent_close()`，按 `closeToTray` 隐藏或退出，并广播 `flush-notes` 事件让编辑器立刻落盘。
3. **自定义存储位置**
   - `Settings` 新增可选 `dataDir`（settings.json 永远保存在默认应用数据目录，避免自引用）；`AppState` 的 `data_dir`/`store` 改为 `Mutex` 可在运行时切换。
   - 设置面板新增「存储位置」：显示当前路径（`notes_data_dir`）、「打开」按钮（`revealItemInDir`）、「更改…」目录选择框、「恢复默认目录」（`data_dir_default` 命令用于展示默认路径）。
   - `settings_set` 切换目录时：若目标是自定义目录先探测可写；`store::migrate_data_dir` 把当前目录的 notes/assets/tiles.json 复制到新目录（跳过 settings.json，拒绝把新目录选到当前目录内部）；成功后更新 `asset_protocol_scope` 并广播 `data-dir-changed`，各窗口重新加载。


## 12. 迭代记录（2026-12-17）：脑图式自由组合

按「数据层扩展 → 脑图画布与单编辑器核心 → 桌面迷你树联动与性能优化」三阶段实现：

1. **数据层扩展**
   - 新增 `src-tauri/src/board.rs`（纯逻辑可单测）：`Board { version, viewport, nodes: HashMap<noteId, BoardNode{x,y,parentId,collapsed,pinned}>, edges: Vec<BoardEdge{id,from,to}>, treeTile{rootId} }`，文件 `<数据目录>/board.json`（原子写入）；提供 `load_board / save_board / normalize_board / sanitize_board / remove_note_from_board / would_create_cycle / merge_nodes_in_board / default_position`（FNV-1a → 5×4 网格，与前端一致）。
   - `store.rs` 新增 `merge_notes(source_id, target_id)`：合并标签、正文以 `---` 分隔追加并带上源标题，拷贝并重写源便签图片路径，删除源便签。
   - `lib.rs`：`AppState.board: Mutex<Board>`；命令 `notes_merge`、`board_get`、`board_save`、`board_sanitize`、`board_set_collapsed`、`open_tree_tile`、`close_tree_tile`、`focus_note_in_board`；`notes_delete`/`notes_merge` 同步清理拓扑并广播 `board-changed`；切换数据目录时重新载入 board。
   - 桌面单便签磁贴开关与节点 `pinned` 双向同步（`desktop.rs::set_node_pinned`）。
2. **脑图画布与单编辑器核心**
   - 主窗口标题栏中间新增「便签｜脑图」切换；`BoardWorkspaceLazy` 懒加载 `BoardWorkspace`（独立 chunk 约 24–28 KB / gzip ~9–10 KB）。
   - `layout.ts`：默认坐标、子节点排序、可见性（折叠）、成环检测、tidy 树形重排（`layoutTrees` 保持根锚点 / `layoutForest` 全图整理）、视口裁剪、命中/重叠检测、贝塞尔路径（树边父底中→子顶中、自由边侧边中点）、边列表构建、节点同步。
   - `EdgeLayer.tsx`：单张 SVG，viewBox 跟随可见世界矩形，`vector-effect: non-scaling-stroke`；拖动时经 ref 只更新与拖动节点关联的 path。
   - `BoardCard.tsx`：`memo` 卡片，`transform: translate3d` 定位、`contain: layout paint style`；缩放 `< 0.6` 时不渲染正文/标签（LOD）。
   - `BoardWorkspace.tsx`：拖卡片（含子树）用 pointer 事件直接改 DOM transform，松手时若与另一张卡片重叠则挂为其子节点并 `layoutTrees` 重排；自由连线把手、右键菜单、合并选择模式、删除确认、空白拖动平移、`Ctrl+滚轮` 缩放、`fitAll`、视口持久化（防抖 500ms，带回声抑制）。
   - `EditorOverlay.tsx`：双击卡片时在卡片位置覆盖挂载唯一 `MarkdownEditor`；点击外部（document pointerdown 捕获）或 `Esc`、或焦点移出时保存并卸载；懒加载编辑器 focus 用轮询重试。
   - `useBoardState.ts`：加载/与便签列表对齐/防抖 300ms 写盘/订阅 `board-changed` 后先落盘再重读；便签列表未加载完成前不做节点删除推断（`notesReady`）。
3. **桌面迷你树磁贴与性能优化**
   - `desktop.rs`：`open_tree_tile` 复用唯一 `tile-tree` 窗口（280×360，置顶、无边框、不占任务栏，bounds 存 tiles.json `"tree"` 键）；关闭时清空 `treeTile.rootId`；`handle_window_event` 处理 `tile-tree` 关闭。`App.tsx` 先把 `tile-tree` 路由到 `TreeTileNote`，再匹配 `tile-<noteId>`。
   - `TreeTileNote.tsx`：树形列表（缩进引导线、折叠箭头、色条、桌面钉选标记），折叠调用 `board_set_collapsed` 只改单节点并写盘；监听 `board-changed`/`tree-tile-root-changed`/`notes-changed`；双击调用 `focus_note_in_board` 显示主窗口并广播 `tree-tile-focus-note`，主窗口切到脑图并居中该节点。
   - 冒烟验证（Xvfb + release 二进制）：切脑图自动适配视口并持久化、双击卡片编辑失焦保存卸载、拖拽吸附 + 树形重排、右键菜单、钉为迷你树磁贴（窗口创建/折叠写回 board.json/双击定位主窗口）、合并卡片（正文/标签/图片/拓扑）全部通过。


## 13. 迭代记录（2026-12-17 下午）：问题修复 + 分组

1. **编辑模式滚动条**：`.content-editor`/`.cm-editor-host` 补 `flex:1; min-height:0; overflow:hidden` 的 flex 高度约束，`.cm-scroller` 恢复滚动；快捷便签 `.quick-body .cm-editor-host` 同步修正。
2. **预览保留换行**：新增 `preserveSoftLineBreaks`（`noteUtils.ts`，有单测）：渲染前把段内单换行转成行尾双空格硬换行；空行、围栏代码块、标题、分隔线、表格保持原样。`MarkdownPreview` 使用它，主窗口预览 / 快捷便签预览 / 磁贴同时生效。
3. **拖到桌面**：新增 `useDragToDesktop`（列表卡片）与 `BoardWorkspace` 的拖出检测：指针拖出窗口外（clientX/Y 超出 innerWidth/Height）松手时用 `cursorPosition()` 取物理坐标，调用 `open_tile_window_at` 在该位置创建磁贴；列表右键菜单「固定到桌面磁贴」；`open_tile_window_at` 将磁贴左上角放在鼠标左上方并写入 `tiles.json` 记忆位置。能力文件新增 `core:window:allow-cursor-position`。
4. **Windows 磁贴/窗口卡死**：根因是同步 Tauri 命令里直接 `WebviewWindowBuilder::build()` 在 Windows 上创建 WebView2 窗口会阻塞主线程（Tauri 文档明确要求窗口创建用 async 命令/独立线程）。修复：`open_tile_window`、`open_tile_window_at`、`open_tree_tile` 改为 `async fn`；`dispatch_toggle_quick` 改为在独立线程调用 `toggle_quick_window`。这样磁贴/迷你树/快捷便签窗口创建不再阻塞事件循环。
5. **分组**：
   - 新增 `groups.rs`（`groups.json`：`{version, groups:[{id,name,createdAt}]}`，含规范化与 3 项单测）；`store.rs` 的 `Note/NoteMeta` 增加 `groupId: Option<String>`（serde default 兼容旧数据），`NotePatch` 不变，新增 `create_in_group / set_note_group / set_group_for_notes`（含单测）。
   - 分组脑图：`board.rs` 新增 `boards/<groupId>.json` 路径与 `load_board_for / save_board_for / remove_board_for`；`AppState.board` 改为 `boards: Mutex<HashMap<String, Board>>`（key 空串 = 未分组），启动/切换数据目录时 `load_all_boards` 载入全部分组并按组内便签清理；`board_get/save/sanitize` 增加 `group` 参数；`notes_set_group` 在切换分组时同步把节点从旧组脑图移到新组脑图；`notes_merge` 跨组合并只移除源节点；`groups_delete` 把组内便签移回未分组并删除分组脑图文件。
   - 前端：MainWindow 增加 `groups` 状态、侧栏「分组」区（未分组 + 各分组 + 新建分组，右键重命名/删除）、`PromptDialog` 输入弹窗；当前分组过滤便签列表与标签；脑图使用 `group={activeGroup}` 且 `key` 使切换分组时重挂载重新加载 board；编辑区标签行左侧「所属分组」下拉；便签列表右键菜单「固定到桌面磁贴 / 移动到分组」；迷你树磁贴改为 `tree_tile_get` 读取当前钉选根所在分组，双击聚焦事件带 `group` 使主窗口切到对应分组脑图。
   - 冒烟验证（Xvfb + release）：新建分组 `PCB notes` → 新建便签自动归属该分组 → 切到脑图后生成 `boards/<groupId>.json` 并自动适配视口；编辑器滚动与预览换行截图确认。


## 14. 迭代记录（2026-12-17 晚）：磁贴可编辑、多快捷便签、脑图快捷入口

1. **桌面磁贴可编辑**（`TileNote.tsx`）：标题栏新增「编辑/预览」切换、插入图片、在脑图中打开按钮；编辑态渲染标题输入 + 懒加载 `MarkdownEditor`，500ms 防抖 `saveNote(id, {title, content}, "tile")` 自动保存，失焦/切换预览/关闭/退出前立即落盘；`notes-changed` 仅在无未保存修改时回读，避免覆盖正在输入的内容；支持粘贴/拖入图片。窗口尺寸小，编辑态 CSS 约束 `.tile-editor` 高度让编辑器内部滚动。
2. **多快捷便签**（`desktop.rs` / `QuickNote.tsx` / `App.tsx` / capabilities）：
   - `QUICK_LABEL="quick"` 改为前缀 `QUICK_PREFIX="quick-"`；`open_quick_window` 用 `AtomicU64` 序号生成唯一 label（`quick-1`、`quick-2`…），先广播 `flush-notes` 让桌面已有的快捷便签立即落盘（默认分组 `groupId=null` 未分组），新窗口相对上一个快捷窗口向右下错开 28px；窗口仍为 360×420、无边框、置顶、不占任务栏。
   - 所有快捷键/托盘「新建快捷便签」每次都是新建，不再隐藏/复用旧窗口；`quick` 标签保留兼容。
   - 关闭：Rust 拦截 `CloseRequested`（`is_quick_label`）→ `prevent_close` 并全局广播 `quick-close-requested`（载荷为窗口 label）；前端比对 label 后 `flushSave` → 空便签 `deleteNote` → `getCurrentWindow().destroy()`（销毁而非 close，避免再次触发关闭拦截）。`Esc`/×/点空白行为一致；监听 `flush-notes`/`sujian:flush` 保存。空便签清理仍带 `source:"quick"`，其它快捷窗口被外部删除时直接销毁自身。
   - 能力文件 `windows` 增加 `"quick-*"`；`App.tsx` 将 `label === "quick" || label.startsWith("quick-")` 路由到 `QuickNote`（窗口内通过 `getCurrentWindow().label` 区分）。
3. **快捷到达脑图**：`lib.rs` 新增 `open_board_view(note_id?)`：显示主窗口；有 noteId 时复用 `focus_note_in_board`（切分组 + 聚焦），否则广播 `open-board`。入口：快捷便签/磁贴标题栏 `IconBoard` 按钮（带当前便签 id）；主窗口便签右键菜单「在脑图中打开」；编辑工具栏 `IconBoard` 按钮；侧栏当前分组下「本组脑图」；`Ctrl+B` 切换便签/脑图；托盘菜单「打开脑图」（`tray-board`）。
4. **冒烟验证**（Xvfb + release）：Ctrl+Space 两次生成两个 `快捷便签` 窗口（位置 460,190 与 488,218，几何互不重叠），分别输入后两条便签均保存为 `groupId=null` 且互不覆盖；再次输入第一个窗口内容仍可编辑并保存；点 × 关闭有内容窗口 → 窗口消失、内容保留；关闭空窗口 → 窗口消失、便签被删除；连续 3 次开/关循环后仍可正常呼出；快捷便签点「在脑图中打开」→ 主窗口显示并切到脑图并聚焦该便签（卡片可见）；磁贴点编辑按钮进入编辑态，输入后 500ms 自动写入便签 JSON，再点切回预览显示新内容。


## 15. 迭代记录（2026-12-21）：数据可靠性加固 + 主题色

### 15.1 数据可靠性（`dcdf21b`）

1. **原子写入**（`src-tauri/src/atomic.rs`）：`write_bytes_atomic` 统一为「同目录唯一临时文件（进程号 + 序号）→ `sync_all` → rename 替换」，失败清理临时文件、原文件保持原样；便签、图片、设置、分组、脑图、磁贴布局全部改走该函数。
2. **乐观并发校验**：`notes_save` 新增可选 `expectedUpdatedAt`，与磁盘 `updatedAt` 不一致时返回 `code = "conflict"`，不静默覆盖其他窗口刚保存的内容；`updatedAt` 严格递增；主窗口 / 快捷便签 / 磁贴 / 脑图编辑覆盖层均携带版本号。
3. **保存串行化**（`src/features/notes/saveQueue.ts`）：定时保存与失焦/关闭/切换前保存排成串行队列；保存进行中产生的新编辑会继续保存至最新内容；保存失败保留未落盘标记并阻止关闭窗口、切换便签/分组、打开磁贴/导出/导入等操作。
4. **退出与切换数据目录握手**（`flushRegistry.ts` + Rust `flush_all_windows`）：后端向所有窗口发 `flush-request` 并等待 `flush_ack`，任一失败或 4 秒超时即取消；退出时等确认保存成功后再退出；切换数据目录在 `settings_set` 内先握手、失败自动回滚；快捷便签/磁贴在数据目录切换后关闭，避免旧内容写入新目录。
5. **磁贴/快捷便签关闭不再丢最后输入**：关闭请求由后端拦截，先让前端保存，成功才销毁窗口，失败保持打开。
6. **损坏便签隔离**：启动/切换目录时把无法解析的便签移入 `corrupt/<时间戳>-<文件名>`，`data_health` 命令告知前端提示；读取失败（如文件被占用）不误隔离。
7. **数据目录迁移可回滚**：staging + 备份流程（先完整复制到目标临时目录，再备份被覆盖条目后逐个就位，失败回滚；跳过 `settings.json`、`trash/`、`corrupt/` 与迁移临时目录；目标目录已有且源里没有的文件保留）。
8. **回收站**：删除便签时把便签 JSON 与图片目录整体移入 `trash/<时间戳>-<短id>/`；主窗口侧栏底部新增「回收站」（`TrashDialog.tsx`），可逐条恢复（同 id 便签仍在时拒绝覆盖）或二次确认后清空；新增命令 `notes_trash_list / notes_trash_restore / notes_trash_empty`。
9. **测试**：Rust 单测 44 项（+9，含原子写入、冲突校验、回收站、迁移回滚等）；前端单测 62 项（+6，新增 `saveQueue.test.ts`）。

### 15.2 主题色（`d615417`）

- 设置 → 外观新增「主题色」：海蓝（新默认）、紫藤、青碧、莓红、琥珀、松绿（原色），设置面板以色点 + 名称展示。
- 每套分别适配浅色 / 深色（强调色、悬停色、柔底、选中行底色）；`settings.json` 新增 `accent` 字段（旧配置缺省回落 `blue`，非法值规整为 `blue`），所有窗口经 `settings-changed` 同步；`index.html` 首帧脚本从 localStorage 读取 `data-accent` 避免闪烁。
- 新增 `tests/unit/theme.test.ts`（3 项）。

### 15.3 当前测试状态（2026-12-22）

- `cargo test --lib`：44 项通过
- `npx vitest run`：7 个文件 62 项通过
- `npx tsc --noEmit`：无错误

## 16. 迭代记录（2026-12-26 ~ 12-27）：整库备份、圆角窗口、标题栏拖拽与脑图增强

1. **整库备份与恢复**（`src-tauri/src/backup.rs`、`src/features/backup/`）：设置 → 备份与恢复导出单个 zip（便签、图片、分组、脑图、磁贴布局与去掉 `dataDir` 的设置）；恢复校验清单/路径/体积后先快照当前数据到 `backups/pre-restore-<时间>` 再整体换入并支持回滚；每日自动备份（`autoBackup` 设置，`backups/auto` 保留 5 份）；新增 `backup_export / backup_inspect / backup_restore / backup_dir` 命令。
2. **浮动窗口圆角**：快捷便签、磁贴与迷你树磁贴窗口启用 `.transparent(true)`（macOS 开启 `macos-private-api` 与 `macOSPrivateApi`），`main.tsx` 在 `<html>` 上标记 `data-window-kind`，浮动窗口 body 透明，`.quick-shell` 使用 `--radius-lg`，磁贴既有 10px 圆角与阴影生效。
3. **主窗口标题栏拖拽**：根因是 `.titlebar-center` 以 `flex: 1` 占满中间整行且拦截了 mousedown，只有左侧品牌区能触发 `startDragging()`。改为 `.titlebar-center { pointer-events: none }`、子控件 `pointer-events: auto`，并在双击处理中忽略控件区域。
4. **脑图增强**：
   - `BoardNode` 新增可选 `color` 字段（`board::NODE_COLORS` 校验，非法值清空），前端 `cardColor(noteId, custom)` 解析；右键菜单顶部提供配色选择行。
   - `BoardWorkspace` 维护撤销/重做栈（上限 50），拓扑与配色操作统一走 `commitWithHistory`；外部重读（`useBoardState.externalEpoch`）或组内便签集合变化时清空。
   - 右键「新建子卡片」/ 选中后 `Tab`：创建便签并挂为子节点、展开父节点、树形重排，列表刷新后自动进入编辑器；`Enter` 编辑选中卡片、`Delete`/`Backspace` 删除选中卡片。
   - 工具栏新增「折叠全部 / 展开全部」（`setAllCollapsed`）与撤销/重做按钮。
   - 测试：`cargo test --lib` 50 项；`vitest` 9 个文件 71 项；`tsc`/`vite build`/`clippy`/`fmt` 通过。

## 17. 迭代记录（2026-12-28）：现代配色、背景主题与浮动窗口轮廓

1. **快捷便签 / 磁贴轮廓**：透明窗口贴边渲染时四边描边（尤其右侧）容易被裁切或与浅色背景混淆。浮动窗口 body 增加 `padding: 2px` 透明内边距，`.quick-shell` / `.tile-shell` 使用跟随主题色的 1px 细描边（不再加投影），圆角 14px / 12px，轮廓清晰且不突兀。（初版曾用 6px 内边距 + 投影，投影在透明窗口边缘被裁成暗带，已改回细描边方案。）
2. **现代配色**：默认浅色从暖纸色改为冷灰蓝中性色（`--text: #0f172a`、`--bg-elevated: #ffffff` 等），深色改为冷深灰（`--bg-elevated: #202430`）；`--bg-sidebar / --bg-list / --bg-hover / --bg-input / --border` 改为半透明 rgba，使面板可叠在 `--app-bg` 之上；编辑器与脑图画布透明露出应用背景。
3. **背景主题**：新增 `--app-bg`（纯色或渐变），`data-bg` 选预设：`cloud`（默认）、`warm`、`mist`、`mint`、`blush`、`lavender`、`sunrise`、`aurora`、`coast` 与 `custom`；每套浅色 / 深色分别取值。自定义用 `--custom-bg`（起始色 = 结束色为纯色，否则 135° 渐变）。
4. **设置与持久化**：`settings.json` 新增 `background / customBackgroundFrom / customBackgroundTo`（后端校验预设白名单与 `#rrggbb`）；`theme.ts` 新增 `BACKGROUND_OPTIONS / resolveBackground / resolveHexColor / buildCustomBackground / applyBackground`；`index.html` 首帧脚本读取 localStorage 避免闪烁；设置面板新增背景主题网格与自定义起止色选择（180ms 防抖）。
5. **测试状态**：`cargo test --lib` 50 项；`vitest` 9 个文件 75 项；`tsc` / `vite build` / `clippy` / `fmt` 通过。
6. **浮动窗口跟随主题配色（同日调整）**：`--window-border` 改为随六套强调色取对应的半透明同色系值（浅色 alpha 0.45、深色 alpha 0.5）；快捷便签 `.quick-shell`、磁贴与迷你树磁贴 `.tile-shell` 表面统一使用 `var(--app-bg)`（随背景主题 / 自定义渐变同步变化；曾用 `--accent-soft` 渐隐，会与粉紫等背景主题冲突而改为沿用应用背景），`.quick-header` / `.tile-header` 透明，`.quick-brand` 文字改用 `--accent`，选中工具按钮改为 `--bg-elevated` 底 + `--accent` 字。
7. **控件风格统一（同日调整）**：编辑区分组下拉从原生 `<select>` 改为 `.group-picker` 胶囊按钮 + `.menu-pop.group-menu` 自定义菜单（当前项 `--accent-soft` 高亮 + `IconCheck`，点击外部 / Esc 关闭，定位与右键菜单一致）；新增 `--bg-track`（浅色 rgba(15,23,42,0.06)、深色 rgba(0,0,0,0.3)），`.mode-switch`（编辑/预览与标题栏视图切换）与 `.segmented`（设置分段）统一为 9px 圆角轨道 + 6px 圆角浮起选中块（`--bg-elevated`、主题色文字、`0 1px 2px` 投影 + 1px `--border` 描边）。

## 18. 迭代记录（2026-12-28）：编辑增强（格式命令、快捷键与格式栏）

1. **格式命令纯函数**（`src/features/editor/format.ts`）：`applyFormat(doc, from, to, action)` 返回新文档与新选区，不依赖 CodeMirror；覆盖加粗/斜体/删除线/行内代码（选区内外标记均可反向取消，斜体与粗体 `**` 歧义按星号层数判断）、链接（选中文字作标签，占位「链接地址」选中待替换）、H1～H6（同级再次切换取消、不同级替换）、引用、无序/有序列表（有序列表自动编号）与代码块（整块围栏包裹/解包，空行插入模板）。
2. **编辑器接入**（`MarkdownEditor.tsx`）：句柄新增 `applyFormat`；格式快捷键经 `keymap` 优先于默认键位注册（`Ctrl+B/I/Shift+X/E/K`、`Ctrl+1..6`、`Ctrl+Shift+Q/8/7/K`），`view.composing` 时不拦截；通过最小 diff 派发变更并设置新选区，保留撤销历史与图片即时预览。
3. **界面**（`FormatBar.tsx`、`MainWindow.tsx`、`QuickNote.tsx`、`global.css`）：主窗口编辑模式在工具栏下方显示横向格式栏（`--bg-track` 轨道 + 1px 描边）；快捷便签编辑模式在右侧显示竖排格式栏（`.quick-format-rail`，同样使用 `--bg-track` 半透明轨道 + 细描边、无投影，按钮图标使用主题色 `--accent`；默认 0.55 透明度、悬停便签升至 0.8、悬停格式栏展开为 1，可滚动，预览模式不渲染），正文右侧预留 42px 内边距；按钮 `onMouseDown` 阻止默认以保持编辑器焦点与选区；格式按钮悬停为 `--bg-elevated` 浮起块 + 主题色文字与细描边，按下为 `--accent-soft` 淡底（与分段控件选中态同语言）。
4. **测试状态**：`vitest` 10 个文件 91 项通过（新增 `format.test.ts` 16 项）；`tsc --noEmit` 与 `vite build` 通过；桌面窗口内的实际交互尚未目视确认。

## 19. 迭代记录（2026-12-28）：第二阶段——即时预览升级（编辑器侧）

1. **即时预览插件**（`src/features/editor/livePreview.ts`）：CM6 `ViewPlugin` 根据选区计算「活动行」（光标与选区覆盖的所有行）；活动行保持原始 Markdown，其余行用 `Decoration.replace` 隐藏标记、`Decoration.mark` 添加样式、`Decoration.line` 添加整行样式：
   - 标题：隐藏 `HeaderMark`（ATX 开头的 `#` + 后随空格、结尾 `#` + 前导空格；Setext 下划线随标题整块判断活动态）；字号在 `markdownHighlight` 中调整为 1.6 / 1.35 / 1.18 / 1.06em。
   - 行内：隐藏 `EmphasisMark`、`StrikethroughMark`、`InlineCode` 的 `CodeMark`（内部加 `.cm-inline-code` 淡底圆角）、`Link` 的 `LinkMark`/`URL`（标签文本加 `.cm-link-text` 主题色下划线，`Ctrl+点击` 经 `openUrl` 打开 http/https/mailto）；`Image` 子树跳过，避免与既有图片即时预览插件冲突。
   - 块级：`Blockquote` 行加 `.cm-quote-line`（主题色左边框 + `--accent-soft` 淡底），非活动行隐藏 `QuoteMark`；`BulletList` 的 `ListMark` 替换为圆点 widget，任务列表隐藏 `-` 并把 `TaskMarker` 替换为可点击复选框 widget（`dispatch` 切换 `[ ]`/`[x]`），有序列表编号加 `.cm-list-number`；`HorizontalRule` 替换为横线 widget（点击恢复源码）；`FencedCode` 行加 `.cm-codeblock-line`（首尾围栏 `.cm-codeblock-fence`/`-open`/`-close`，内部行圆角与等宽字体）。
2. **代码着色**（`src/features/editor/codeHighlight.ts`）：`tokenizeCodeLine(line, offset, language)` 单行扫描注释（按语言区分 `//`、`/* */` 与 `#`）、字符串（单/双/反引号，支持转义）、数字与常见关键字；编辑态对围栏代码块内部行逐行添加 `.cm-code-*` mark，预览端 `MarkdownPreview.tsx` 的 `code` 组件复用同一函数渲染 `tok-*` span；新增 `--code-keyword / --code-string / --code-number / --code-comment` 主题变量。
3. **测试状态**：`vitest` 11 个文件 96 项通过（新增 `codeHighlight.test.ts` 5 项）；`tsc --noEmit` 与 `vite build` 通过；编辑器与预览的实际交互尚未目视确认。公式（KaTeX）依赖安装被权限拦截，Mermaid 图表与大纲侧栏留待第二阶段后续迭代。

## 20. 迭代记录（2026-12-28）：第二阶段收尾——大纲、公式与图表

1. **大纲侧栏**：`src/features/markdown/outline.ts` 的 `extractOutline` 逐行扫描（支持 ATX 与 Setext 标题、跳过 ``` / ~~~ 围栏代码块、清理行内标记、记录 `index/level/text/line/offset`），`tests/unit/outline.test.ts` 5 项。`MainWindow` 在编辑区右侧渲染 `.editor-outline`（宽 172px、独立滚动、层级缩进），工具栏新增 `IconOutline` 开关并持久化到 `localStorage("sujian-outline")`；点击条目时编辑态调用 `MarkdownEditorHandle.goToOffset`（定位到标题行首并聚焦），预览态按标题序号滚动到对应 `h1`～`h6`。
2. **KaTeX 公式**：安装 `remark-math`、`rehype-katex`、`katex`。`MarkdownPreview` 增加 `remarkMath` 与 `rehypeKatex`（在 `rehypeSanitize` 之后执行）并引入 `katex.min.css`；`preserveSoftLineBreaks` 对 `$$ ... $$` 块不再补硬换行。编辑态 `livePreview.ts` 的 `MathWidget` 用 `katex.renderToString` 渲染非活动行的 `$...$` 与单行 `$$...$$`，点击 widget 还原源码；公式区间与已有语法标记重叠或位于代码块内时跳过。`math.ts` 的 `findInlineMath` 排除货币金额（`$5 和 $10`）、转义 `\$`、空公式与开头/结尾空白的 `$`，附 5 项单测。
3. **Mermaid 图表**：安装 `mermaid`（动态 `import("mermaid")`，构建后拆分为多个懒加载 chunk）。`MarkdownPreview` 的 `pre` 组件识别 `language-mermaid` 子节点并渲染 `MermaidDiagram`：`initialize({ startOnLoad: false, securityLevel: "strict", theme })`，用 `MutationObserver` 监听 `data-theme` 随主题重绘，`mermaid.render` 生成 SVG 写入容器，失败展示 `.mermaid-error` 与源码；清理临时节点时只移除 `d<id>`，避免误删渲染出的 `<svg id="<id>">`。
4. **Widget 点击修复**：实测发现 `ignoreEvent() === true` 的 widget 会让 CodeMirror 跳过插件级 `eventHandlers`，因此图片、公式与分隔线的 `mousedown` 监听改挂在 widget `toDOM` 内（`view.posAtDOM` 定位后派发选区并聚焦），图片点击还原编辑同步修复。
5. **浏览器实测**（临时 Vite 页面挂载 `MarkdownEditor` + `MarkdownPreview`）：非活动行隐藏标记、引用行样式、圆点/复选框/分隔线/代码块行样式、行内公式 widget、任务复选框点击写回、公式与分隔线点击还原、预览端 KaTeX 行内/块级公式、Mermaid SVG、代码着色 token 均正常，无运行时错误。
6. **测试状态**：`vitest` 13 个文件 107 项通过（新增 `outline.test.ts` 5 项、`math.test.ts` 5 项、`preserveSoftLineBreaks` 公式块 1 项）；`tsc --noEmit` 与 `vite build` 通过（`MarkdownEditor` 懒加载 chunk 因 KaTeX 增至约 599 KB，`MarkdownPreview` 约 453 KB，mermaid 按需分块加载）；主窗口大纲侧栏与整体界面尚未在 Tauri 桌面窗口内目视确认。

## 21. 迭代记录（2026-12-28）：第三阶段——`.md` 文件打开器

1. **后端外部文件模块**（`src-tauri/src/external.rs`，8 项单测）：`ExternalFileInfo { path, name, dir, content, eol, encoding, modifiedAt, size }`、`ExternalSaveResult`、`ExternalStat`；`is_markdown_path` 支持 `.md / .markdown / .mdown / .mkd`；`read_file` 限制 50 MB 并返回统一 `\n` 的文本、原换行符与编码；`decode_bytes` 识别 UTF-8 BOM、合法 UTF-8，否则用 `chardetng` 猜测并经 `encoding_rs` 解码（中文常见 GBK / GB18030）；`save_file` 把内容转回原换行符与原编码（BOM 写回 `EF BB BF`）后经 `write_bytes_atomic` 原子替换，非强制保存时比对 `modifiedAt`，不一致返回 `code = "conflict"`；`stat_file` 返回存在性、修改时间与大小；`find_markdown_arg` 忽略 `-` 选项并按 `cwd` 解析相对路径。`store.rs::import_markdown` 改用 `read_text_auto`，导入便签同样支持 GBK 等编码。
2. **Tauri 集成**：`lib.rs` 增加 `mod external`、`AppState.pending_file` 与命令 `external_open / external_save / external_stat / external_take_pending`；`external_open` 调用 `asset_protocol_scope().allow_directory(info.dir, true)` 允许加载外部文档同目录图片；单实例插件回调中解析新实例参数，写入 `pending_file` 并 `emit("external-open-file", path)` 后显示主窗口；启动时从 `std::env::args().skip(1)` 解析 `.md` 参数存入 `pending_file`。`tauri.conf.json` 的 `bundle.fileAssociations` 注册 `md` / `markdown`（名称「Markdown 文档」，role Editor，mimeType `text/markdown`）；`Cargo.toml` 新增 `encoding_rs` 与 `chardetng`。
3. **前端外部文档视图**（`src/features/external/`）：`api.ts` 封装四个命令与 `externalErrorCode`；`recent.ts` 用 `localStorage("sujian-recent-files")` 维护最多 8 条最近文件；`useMarkdownFileDrop.ts` 订阅原生拖放并筛选 Markdown 文件；`FileDocument.tsx` 作为全宽文档视图，提供返回便签、文件名/路径与同步状态、编辑/预览切换、保存按钮、大纲开关与导入为便签，内部维护 `content` / `savedContent` 脏状态、`docRef` 与 `savedContentRef` 供异步保存读取最新值，`saveDoc(force)` 返回 `saved / noop / conflict / error`，冲突时显示覆盖确认；未保存修改通过 `pending`（切换 / 退出 / 重新载入）三按钮弹窗处理，取消切换时通过 `onPathChange` 把主窗口标题栏路径恢复为实际文件；外部修改检测在窗口 `focus` 与 3 秒轮询时比对 `modifiedAt` / `size` / `exists` 并显示重新载入提示条；注册 `registerFlushHandler` 并监听 `flush-notes` 以在退出/关闭前保存；支持 `Ctrl+S`、编辑态自动聚焦与大纲跳转。
4. **主窗口接入**（`MainWindow.tsx`）：状态 `externalPath / externalSeq / openMenuAnchor / recentFiles`；`requestOpenExternal(path)` 先落盘便签再切换到外部视图并递增 `openSeq`；侧栏底部新增文件按钮（弹出「打开 Markdown 文件…」与最近打开列表，可清除记录）；`Ctrl+O` 打开文件对话框；监听 `external-open-file` 事件并在挂载时调用 `external_take_pending` 处理启动参数；`useMarkdownFileDrop` 接入拖放；外部视图激活时替换标题栏中间视图切换为「外部文档 · 文件名」、屏蔽便签快捷键（`Ctrl+N/S/F/B`）与图片拖放、忽略托盘打开脑图与树磁贴定位事件；导入为便签后归入当前分组、刷新列表并选中新便签；`onExit` 清空 `externalPath` 返回便签。
5. **图片与样式**：`resolveImageSrc(src, dataDir, convertFileSrc, baseDir?)` 支持 `baseDir`（相对路径与盘符绝对路径按文件目录解析，协议 URL 保持原样），`MarkdownEditor` 通过 `baseDirFacet / baseDirCompartment` 传入并响应 prop 变化，`MarkdownPreview` / `MarkdownPreviewLazy` 透传 `baseDir`；`Icons.tsx` 新增 `IconFile`；`global.css` 新增 `.file-doc`、`.file-doc-header`、`.file-back-btn`、`.file-banner`、`.file-doc-titlebar`、最近文件菜单等样式，沿用主题变量。
6. **浏览器实测**（临时 Vite 配置别名 mock Tauri 命令/事件/对话框/窗口，挂载真实 `MainWindow`；测试后已删除 harness）：打开菜单与最近记录、`Ctrl+O`、打开 UTF-8 CRLF 与 GBK LF 文件、编辑后 `Ctrl+S` 保存（编码/换行保留）、外部修改提示条与重新载入、冲突覆盖确认、预览端相对图片解析为文件目录 asset URL、导入为便签并归组、未保存退出/切换三按钮弹窗与取消恢复标题栏、放弃修改后切换、`flush-notes` 保存、缺失文件报错返回便签均通过。
7. **测试状态**：`vitest` 14 个文件 111 项通过（新增 `recent.test.ts` 2 项、`imageSrc.test.ts` 2 项）；`tsc --noEmit` 与 `vite build` 通过；`cargo test --lib` 58 项、`cargo clippy --all-targets -- -D warnings` 与 `cargo fmt --check` 通过。安装包的文件关联注册与真实系统双击打开尚未在 Windows 桌面环境验证。

## 22. 迭代记录（2026-12-28）：文件打开器界面适配与脑图卡片大纲

1. **头部与侧栏小修**：外部文档头部「返回便签」改为与「导入为便签」一致的 `.btn` 透明描边按钮；返回便签、编辑/预览切换、保存、大纲与导入统一为 30px 高度；侧栏底部移除「素笺 v0.1」版本文字，四个功能图标改为 `space-around` 均匀分布。
2. **保存按钮对比度**：`.btn.primary:disabled` 不再使用半透明（`opacity: 0.45`）导致白字淡蓝难辨，改为 `--bg-track` 轨道底 + `--border` 描边 + `--text-secondary` 文字且保持不透明；可点击时仍为主题色主按钮。
3. **文档自适应**：`.content-editor` 与 `.content-preview` 统一 `max-width: 1000px` 居中，宽窗口下正文不再横跨整屏；预览卡片内边距调整为 `24px 28px`；编辑态 `.cm-image-embed img` 取消 `max-width: min(100%, 520px); max-height: 380px` 限制，改为 `max-width: 100%; height: auto`，2060×1457 的示例原理图在 1000px 内容列中按列宽显示为约 957px；预览 `.markdown-body img` 同样等比自适应并加 1px 描边。
4. **提示块**：`MarkdownPreview` 新增 `remarkCallouts` 插件识别 `> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`，移除标记并给 `blockquote` 添加 `callout callout-<kind>` 类（`sanitizeSchema` 允许 `blockquote` 的 `className`），CSS 用 `::before` 显示「注意/提示/重要/警告/小心」与对应配色（深色模式单独调亮）；编辑态 `livePreview.ts` 新增 `CalloutBadgeWidget`，非活动行把 `[!NOTE]` 等替换为同色系标签，整段引用行按类型着色。
5. **脑图卡片标题大纲**：`store.rs` 新增 `NoteHeading { level, text }` 与 `extract_headings`（ATX 标题、忽略围栏代码块、清理行内标记、最多 12 条），`NoteMeta` 增加 `headings` 字段（2 项单测：`extracts_headings_skipping_code_and_markup`、`meta_includes_headings`）；前端 `types.ts` 同步 `NoteHeading` / `headings`；`BoardCard` 用 `useLayoutEffect` 比较 `.board-card-body` 的 `scrollHeight/clientHeight` 判定摘要是否被 4 行截断，溢出且存在标题时改为显示最多 3 条单行省略的标题大纲（带 `#` 级别标记与层级缩进），短便签仍显示摘要。
6. **浏览器实测**（临时 Vite harness + 真实示例笔记与图片，测试后已清理）：1000px 内容列居中；编辑态与预览态原理图分别约 957px / 935px 宽且完整自适应；保存按钮禁用态为中性可读样式；预览提示块显示「注意」标题与蓝色左边框，编辑态显示「注意」徽标；脑图长便签卡片显示 3 条标题大纲且无溢出，短便签卡片仍显示摘要。
7. **测试状态**：`vitest` 14 个文件 111 项通过；`tsc --noEmit` 与 `vite build` 通过；`cargo test --lib` 60 项通过，`cargo clippy --all-targets -- -D warnings` 与 `cargo fmt --check` 通过。
8. **全屏顶部功能栏居中（同日调整）**：`FileDocument` 头部增加 `.file-doc-header-inner`（`max-width: 1000px; margin: 0 auto`），格式栏改为居中，底栏增加 `.file-doc-footer-inner`；根节点在大纲可见时加 `.has-outline`，对头部、格式栏、底栏统一追加 `padding-right: 208px`（大纲 172px + 间距 12px + 原 24px），使全屏 1800px 下四者与正文列同为 1000px 且中轴完全一致（实测中心均为 808px），收起大纲后中心为 900px；900px 最小宽度下头部 `scrollWidth === clientWidth` 无溢出。

## 23. 迭代记录（2026-12-29）：预览缩放、编辑器右键菜单与性能检查

1. **预览区 Ctrl+滚轮缩放**：新增 `src/features/markdown/previewZoom.ts`（`clampPreviewZoom` 限制 0.6～2.4，`nextPreviewZoom` 每次 ±0.1 并四舍五入消除浮点漂移，3 项单测）与 `usePreviewZoom(active)`：在 `.content-preview` 容器上以 `{ passive: false }` 监听 `wheel`，按住 `Ctrl`/`Cmd` 时 `preventDefault()` 阻止 WebView 页面缩放，仅给 `.markdown-body` 设置行内 `zoom`（不补偿宽度，避免缩小后出现横向溢出）；`MarkdownPreview` / `MarkdownPreviewLazy` 增加 `style` 透传，主窗口与外部文档预览均接入，缩放非 100% 时底栏显示当前比例。浏览器实测 60%～240% 缩放正常、无横向滚动，`Ctrl+滚轮` 事件默认行为被阻止。
2. **编辑器选区右键菜单**：`FormatBar` 导出 `FORMAT_GROUPS` 复用格式定义；新增 `src/components/EditorContextMenu.tsx`（React Portal 渲染 `.menu-pop.editor-context-menu`，自动按视口边界校正位置，点击外部 / 按键 / 失焦 / 缩放关闭，`mousedown` 阻止抢焦点保留选区），包含剪切 / 复制 / 粘贴 / 全选与三组格式按钮；`MarkdownEditor` 在 `EditorView.domEventHandlers.contextmenu` 中仅当选区非空时阻止系统菜单并弹出，剪贴板操作优先 `navigator.clipboard`（失败回退 `execCommand`），格式操作复用 `applyFormatToView`，因此所有使用 `MarkdownEditor` 的窗口自动生效。浏览器实测全选后右键弹出菜单、点击加粗后内容变为 `**hello world\nsecond line**` 且菜单关闭。
3. **性能检查与优化**：`MarkdownPreview` 将 remark/rehype 插件数组与 `components` 对象提升为模块常量 / `useMemo([dataDir, baseDir])`，避免父组件重渲染时 `ReactMarkdown` 重新解析或重挂预览 DOM；`MainWindow` 与 `FileDocument` 字数改为 `useMemo`；`FileDocument` 外部修改 3 秒轮询在 `document.hidden` 时跳过，并在 `visibilitychange` 重新可见时立即检查；其余检查显示大模块（编辑器、预览、Mermaid）已懒加载，画布视口用 rAF 合并并用 `transform` 定位，未发现常驻忙循环；构建产物主入口约 333 KB（gzip 约 111 KB），编辑器 chunk 约 603 KB、预览 chunk 约 454 KB（含 KaTeX），Mermaid 按需分块，总 dist 约 5.6 MB（含 KaTeX 字体）。
4. **测试状态**：`vitest` 15 个文件 114 项通过；`tsc --noEmit` 与 `vite build` 通过。

## 24. 迭代记录（2026-12-29）：棱镜液态玻璃界面与对比度加固

1. **视觉方案**：界面整体改为「棱镜流光液态玻璃 + 自适应极光弥散渐变」。
   - 色彩与背景：主字 / 次字固定为 `#18181B` / `#64646D`（深色 `#F4F4F6` / `#9899A2`）；背景是 135° 柔和底色叠加三团大半径 `radial-gradient` 弥散光斑，浅色为粉彩强度（`--glow-a: 0.16`），深色为低饱和氛围光（`--glow-a: 0.15`，饱和度 0.35 / 明度 0.3）；不使用 `backdrop-filter`。
   - 玻璃质感：表面 = 135° 对角微染色 + 半透明底（`--surface-*`）；折射内高光边 = 四层 `inset box-shadow`（`--edge-glass`）；环境漫射阴影为左右双色微光 + 轻度中性贴地阴影。
   - 控件层级：玻璃坞（Dock，图标在上、两字标签在下，选中态为凸透镜）、微凹玻璃槽 + 选中态凸透镜（Trough + Lens）、胶囊玻璃（Pill）；悬浮层底色不透明度 97%。
   - 布局：侧边栏与大纲扁平化，只留 1px 极淡分割线；标题与标签精简为 2～3 字，共性状态上提到标题栏；数值启用 `tabular-nums`；格式栏在窄窗口下按容器宽度换行。
2. **对比度加固**：`theme.ts` 导出 `contrastRatio` / `ambientHex` / `compositeHex` / `isCustomBackgroundLowContrast` 与全部预设表；`global.css` 的令牌段、`index.html` 首帧脚本、后端 `settings.rs` 的取值由单测校验一致。强调色拆成填充档 `--accent` 与文字档 `--accent-text`；浅色悬停底由压暗改为提亮，另设 `--bg-hover-raised` 给弹层 / 菜单 / 卡片；提示块标签色、危险文字色、代码注释色各调一档；引用块与提示块里的行内代码改为主字色 + 提亮底；深色自定义背景压暗比例由 0.1 调整为 0.08。
3. **测试**：`tests/helpers/backgroundModel.ts` 按 `global.css` 的实际背景几何估算窗口内任意位置的底色与玻璃表面颜色；`theme.test.ts` 遍历样式表里出现的每种「表面 × 填充 × 文字色」组合（9 套背景 × 6 套主题色 × 浅色 / 深色）复核 AA。
4. **测试状态**：`vitest` 15 个文件 134 项通过；`tsc --noEmit` 与 `vite build` 通过。
