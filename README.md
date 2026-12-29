# 素笺 Sujian

[![CI](https://github.com/1u0yu/Sujian-notebook/actions/workflows/ci.yml/badge.svg)](https://github.com/1u0yu/Sujian-notebook/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/1u0yu/Sujian-notebook?display_name=tag&sort=semver)](https://github.com/1u0yu/Sujian-notebook/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app)

轻量、简洁、低占用的本地优先桌面便签工具。基于 Tauri 2 + React + TypeScript 构建，支持 Markdown 编辑与预览、插入图片、托盘与全局快捷键、磁贴置顶小窗、深色模式、标签搜索、Markdown 导入导出、`.md` 文件打开器，以及「便签捕获 + 脑图整理」双态自由组合。

所有数据都保存在本机，不联网、不上传。

> A lightweight, local-first desktop sticky notes app built with Tauri 2 + React + TypeScript — Markdown live-preview editor, quick-capture windows (`Ctrl+Space`), editable desktop tiles, groups, and a free-form mind-map board. See [English](#english).

## 截图

| 主窗口 · 便签（即时预览） | 主窗口 · 脑图 |
| --- | --- |
| ![主窗口 · 便签](docs/images/main-notes.png) | ![主窗口 · 脑图](docs/images/main-board.png) |

| 快捷便签（可同时开多条） | 主窗口 · 浅色模式 |
| --- | --- |
| ![快捷便签](docs/images/quick-note.png) | ![主窗口 · 浅色模式](docs/images/light-mode.png) |

| 外部文档打开器（`.md` 文件） | 设置（主题、背景与备份） |
| --- | --- |
| ![外部文档打开器](docs/images/file-document.png) | ![设置](docs/images/theme-colors.png) |

> 截图位于 `docs/images/`，录制说明见 [docs/images/README.md](docs/images/README.md)。

## 功能特点

- **便签管理**：新建、编辑、删除、置顶；自动保存（输入防抖 600ms，失焦/切换/退出前立即落盘）
- **数据可靠性**：所有写盘改为「同目录唯一临时文件 → fsync → 原子替换」，断电/崩溃不留半截文件；保存带版本号校验，多个窗口同时编辑同一便签时后写不会静默覆盖先写（提示冲突并保留当前窗口内容）；定时/失焦/切换/关闭保存串行化，保存失败时不关闭窗口、不切换便签；退出与切换数据目录前后端会请求所有窗口落盘并等待回执，任一窗口失败或超时即取消退出/切换；删除便签与图片先进入回收站（侧栏底部可恢复或清空）；启动时无法解析的便签文件会隔离到 `corrupt/` 并提示；切换数据目录采用 staging + 备份的可回滚迁移
- **Markdown 编辑与预览**：Typora 式即时预览——光标或选区所在行显示原始 Markdown，其余行隐藏 `#`、`**`、`*`、`~~`、反引号、链接语法等标记并直接呈现标题字号、加粗/斜体/删除线、行内代码与可点击链接（`Ctrl+点击` 用系统浏览器打开）；引用块显示主题色左边框，无序列表显示圆点、有序列表编号高亮，任务列表 `[ ]` / `[x]` 渲染为可点击勾选的复选框，分隔线渲染为横线，围栏代码块显示背景卡片并按语言做关键字/字符串/数字/注释着色；行内公式 `$...$` 与单行块级公式 `$$...$$` 在非光标行用 KaTeX 渲染（点击还原源码）；可切换纯预览，支持 GFM 表格、任务列表、删除线、代码块、KaTeX 行内/块级公式（`$...$`、`$$...$$`），```` ```mermaid ```` 代码块按需渲染为 SVG 图表（跟随深浅色主题，失败回退源码）；预览区支持 `Ctrl+滚轮` 缩放，选中文字右键可呼出格式与剪贴板菜单；编辑器与预览组件均按需懒加载
- **大纲侧栏**：主窗口编辑区右侧自动显示当前便签的标题大纲（支持 `#` 与 `===`/`---` 标题，忽略代码块内标题，去除行内标记并按层级缩进）；点击条目在编辑态把光标定位到标题行、在预览态滚动到对应标题；工具栏大纲按钮可显示/隐藏（状态保存在本机）
- **Markdown 格式快捷编辑**：主窗口编辑模式提供横向格式工具栏（H1～H3、加粗、斜体、删除线、行内代码、链接、引用、无序/有序列表、代码块），快捷便签编辑模式在右侧以低透明度隐式显示竖排格式栏（悬停展开、切到预览即隐藏）；选中文字后点击按钮或按快捷键即可应用/取消对应格式（标题、引用、列表、代码块按整行/整块切换）；同一套快捷键在主窗口、快捷便签、磁贴与脑图编辑覆盖层均可用
- **Markdown 文件打开器（Typora 风格）**：安装版关联 `.md` / `.markdown` 文件，双击文件、命令行传入、把 `.md` 拖入窗口、`Ctrl+O` 或侧栏底部文件按钮（含最近打开记录）即可打开外部文件；应用单实例运行，再次用素笺打开文件会交给已运行窗口；独立文档视图支持编辑/预览切换、格式栏与大纲侧栏，图片按文件所在目录解析；`Ctrl+S`、退出或关闭前保存，保留原文件 UTF-8 / UTF-8 BOM / GBK 等编码与 CRLF / LF 换行；窗口聚焦与定时检测外部修改并提示重新载入，保存遇到外部改动会询问是否覆盖；切换文件或返回便签前提示未保存修改；可一键「导入为便签」复制进便签库（归入当前分组）
- **插入图片**：工具栏选图 / 粘贴截图（`Ctrl+V`）/ 拖入图片文件；图片复制到应用数据目录 `assets/<便签id>/`，原图删除不影响便签
- **搜索与标签**：标题 / 标签 / 正文全文检索；侧栏标签列表自动汇总
- **快捷便签**：`Ctrl+Space` 随时呼出小窗，每次呼出都新开一条（可同时保留多条在桌面，旧便签自动保存到「未分组」），空便签关闭自动清理
- **磁贴小窗**：把便签固定为桌面置顶小窗，可拖动、可缩放、记住位置与大小；支持预览/编辑切换，编辑自动保存；快捷便签、磁贴与迷你树磁贴均为透明圆角无边框窗口，表面沿用应用背景主题（随背景主题与自定义渐变同步变化），带跟随主题色的 1px 细描边，浅色 / 深色背景下轮廓清晰
- **快捷到达脑图**：快捷便签 / 磁贴标题栏的脑图按钮、主窗口右键「在脑图中打开」、侧栏「本组脑图」、`Ctrl+B` 或托盘「打开脑图」
- **托盘**：关闭主窗口默认最小化到托盘（可在设置改为退出）
- **深色模式**：浅色 / 深色 / 跟随系统
- **主题色**：设置 → 外观提供海蓝（默认）、紫藤、青碧、莓红、琥珀、松绿（原色）六套强调色，每套分别适配浅色 / 深色，并同步到主窗口、快捷便签、磁贴与脑图；快捷便签品牌文字与浮动窗口描边也随主题色变化
- **背景主题与自定义背景**：设置 → 外观提供 9 套背景预设——云白（默认）、暖沙、雾蓝、薄荷、樱粉、暮紫、日出渐变、极光渐变、海岸渐变，每套分别适配浅色 / 深色；也可选「自定义」用起始色与结束色调配纯色背景或斜向渐变；侧栏、便签列表等面板以半透明表面叠在背景之上，所有窗口同步生效，首帧从 localStorage 读取避免闪烁
- **导入导出**：导入 `.md` 自动拷贝同目录引用的图片；导出 `.md` 时把引用图片拷到 `<文件名>_assets/` 并重写链接
- **整库备份与恢复**：设置 → 备份与恢复可把全部便签、图片、分组、脑图、磁贴布局与外观设置导出为单个 `.zip`；恢复前先校验清单、条目路径与解压体积，再把当前数据自动快照到 `backups/pre-restore-*` 后整体换入（任一步失败自动回滚），恢复后自动隔离损坏便签并保留当前存储位置与可用快捷键；支持每日自动备份（启动时距上次超过 24 小时才生成，`backups/auto` 保留最近 5 份）
- **分组**：侧栏「分组」区可按主题拆分便签；不同分组有独立便签列表与独立脑图（`groups.json` + `boards/<groupId>.json`），右键分组可重命名/删除，右键便签可移动到分组
- **拖到桌面**：按住便签列表卡片（或在脑图里拖动卡片）拖出应用窗口松手，即在鼠标位置生成桌面磁贴（也可右键「固定到桌面磁贴」）
- **脑图式自由组合**：主窗口标题栏中间可在「便签｜脑图」间切换；脑图模块按需懒加载（独立 chunk）
  - 画布平移（拖空白 / 滚轮 / Shift+滚轮）与缩放（`Ctrl+滚轮` / 工具栏），视口位置持久化
  - 卡片用 `transform: translate3d` 定位、连线由单张 SVG 贝塞尔曲线绘制；拖动时只重绘关联边，并有视口裁剪与缩放 `< 60%` 的 LOD 降级（只保留标题与色条）
  - 把卡片拖到另一张卡片上松开 → 自动吸附为子节点并触发树形重排；卡片可折叠/展开（含工具栏「折叠全部 / 展开全部」）、解除父子关系、一键树形整理
  - 自由连线：拖卡片右侧「＋」把手到另一张卡片；双击连线删除
  - 卡片右键菜单：设置卡片颜色（6 套预设或自动配色）、编辑、新建子卡片、折叠/展开、解除父子、钉为迷你树磁贴、钉到桌面磁贴、合并到另一张卡片（合并正文/标签/图片并整理拓扑）、删除
  - 撤销 / 重做：工具栏按钮或 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`，覆盖拖动、吸附、折叠、解除父子、自由连线、整理与配色（外部改写时自动清空）
  - 选中卡片后可直接 `Enter` 编辑、`Delete` 删除、`Tab` 新建子卡片并自动打开编辑器
  - 双击卡片弹出全局唯一的编辑器覆盖层（复用同一个 CodeMirror 实例），点击外部或 `Esc` 保存并立即卸载
- **桌面迷你树磁贴**：全应用仅一个「分支磁贴」窗口（label `tile-tree`，不会为每张卡片开独立窗口），以可折叠树形列表展示某个分支；折叠态写回 `board.json` 并与主窗口脑图双向同步；双击节点在主窗口脑图中定位
- **拓扑索引 `board.json`**：与便签正文分离，仅记录节点坐标、`parentId` 父子嵌套、`collapsed` 折叠态、可选卡片颜色 `color`、自由连线 `edges`、`pinned` 桌面钉选（与桌面磁贴双向同步）和画布视口

## 下载安装

到 GitHub 仓库的 [Releases](https://github.com/1u0yu/Sujian-notebook/releases) 页面下载最新版本：

- **Windows 安装包**：`Sujian_x.y.z_x64-setup.exe`，双击安装（简体中文界面，按当前用户安装，无需管理员权限，会自动创建快捷方式并支持卸载）。
- **Windows 免安装版**：`Sujian-x.y.z-win-x64-portable.zip`，解压后运行 `Sujian.exe`（请保留同目录的 `WebView2Loader.dll`）。免安装版不注册文件关联，可通过 `Ctrl+O`、拖入 `.md` 文件或命令行 `Sujian.exe 文件.md` 打开外部文件。

如果系统缺少 WebView2 运行时（部分旧版 Windows 10），安装包内置的引导程序会自动联网安装。

> 安装包目前未做代码签名，首次运行若出现 Windows SmartScreen 提示，点击「更多信息 → 仍要运行」即可。
>
> 目前主要验证的是 Windows 版本；macOS / Linux 可按下方「快速开始」自行构建。当前尚未提交 Linux / macOS 的预设安装包。

## 快速开始

### 环境要求

- [Node.js](https://nodejs.org/) 20.19+ 或 22.12+
- [Rust](https://www.rust-lang.org/tools/install) 工具链（stable）
- Windows：Visual Studio C++ Build Tools、WebView2（Windows 11 已内置）
- macOS：Xcode Command Line Tools
- Linux：`libwebkit2gtk-4.1-dev`、`libgtk-3-dev`、`libsoup-3.0-dev`、`librsvg2-dev`、`libayatana-appindicator3-dev`

### 命令

```bash
git clone https://github.com/1u0yu/Sujian-notebook.git
cd Sujian-notebook

npm install          # 安装前端依赖（首次会下载 Tauri CLI）

npm run tauri dev    # 启动开发版
npm run tauri build  # 构建安装包（产物在 src-tauri/target/release/bundle/）

npm run build        # 仅构建前端（tsc + vite build）
npm run test         # 前端单元测试（Vitest）
```

Windows 上也可以直接运行根目录的 `dev.cmd`（PowerShell 中执行 `.\dev.cmd`，或双击运行）启动开发版：脚本会自动把 Rust 工具链目录 `%USERPROFILE%\.cargo\bin` 加入 PATH，缺少 `node_modules` 时先安装依赖，再把参数透传给 `npm run tauri dev`。

后端测试与检查：

```bash
cd src-tauri
cargo test --lib                             # 后端单元测试（存储 / 设置 / 快捷键解析等）
cargo clippy --all-targets -- -D warnings
cargo fmt --check
```

### 打包与发布

在 Windows 本机执行 `npm run tauri build`，产物：

- 安装包：`src-tauri/target/release/bundle/nsis/Sujian_0.1.1_x64-setup.exe`（NSIS，简体中文，按用户安装，无需管理员权限）
- 免安装版：`src-tauri/target/release/sujian.exe`（与同目录的 `WebView2Loader.dll` 放在一起即可直接运行）

推送到 `v*` 标签（例如 `git tag v0.1.1 && git push origin v0.1.1`）时，GitHub Actions 的 [Release 工作流](.github/workflows/release.yml) 会自动构建并创建草稿 Release，可在 GitHub 上检查后手动发布。各版本的详细发布说明保存在 `docs/releases/`（本版：[v0.1.1](docs/releases/v0.1.1.md)）。

### 默认快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl+Space` | 新建一个快捷便签小窗（可在设置中修改，留空则关闭） |
| `Ctrl+N` | 新建便签（主窗口） |
| `Ctrl+O` | 打开 Markdown 文件（外部文件编辑视图） |
| `Ctrl+S` | 立即保存当前便签；外部文件视图中保存当前文件到磁盘 |
| `Ctrl+F` | 聚焦搜索框 |
| `Ctrl+B` | 便签视图 / 脑图视图切换 |
| `Ctrl+B`（编辑区） | 加粗选中文字 |
| `Ctrl+I` | 斜体 |
| `Ctrl+Shift+X` | 删除线 |
| `Ctrl+E` | 行内代码 |
| `Ctrl+K` | 插入链接 |
| `Ctrl+1` ～ `Ctrl+6` | 一级 ～ 六级标题（再次按同级取消） |
| `Ctrl+Shift+Q` | 引用 |
| `Ctrl+Shift+8` / `Ctrl+Shift+7` | 无序列表 / 有序列表 |
| `Ctrl+Shift+K` | 代码块 |
| `Ctrl+点击链接` | 编辑态：用系统默认浏览器打开链接 |
| `Ctrl+Z` | 脑图：撤销上一步拓扑/配色操作 |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 脑图：重做 |
| `Enter` | 脑图：编辑选中的卡片 |
| `Delete` | 脑图：删除选中的卡片 |
| `Tab` | 脑图：为选中卡片新建子卡片 |
| `Esc` | 保存并关闭快捷便签 / 关闭弹窗 / 取消脑图连线或合并 |

## 数据存储

所有数据保存在本机应用数据目录（不联网、不上传）。可在「设置 → 存储位置」中查看当前目录、打开目录或更改为任意自定义文件夹（切换时会复制现有便签与图片，原目录保留）：

| 平台 | 路径 |
| --- | --- |
| Windows | `%APPDATA%\com.sujian.app` |
| macOS | `~/Library/Application Support/com.sujian.app` |
| Linux | `~/.local/share/com.sujian.app` |

```text
<数据目录>/
├── notes/<便签id>.json     每条便签一个文件（id、标题、正文、标签、置顶、分组、时间戳）
├── assets/<便签id>/        该便签的图片（uuid 命名）
├── trash/<时间戳>-<短id>/  回收站：note.json 与被删除的 assets/（可在侧栏底部恢复或清空）
├── corrupt/                启动时隔离的损坏便签文件（原样保留，供手工排查）
├── backups/                备份文件夹：auto/ 为每日自动备份，pre-restore-* 为恢复前的安全快照
├── board.json              未分组的脑图拓扑索引（节点坐标 / parentId / collapsed / edges / pinned / 视口）
├── boards/<groupId>.json   各分组的脑图拓扑索引
├── groups.json             分组信息（id、名称、创建时间）
├── settings.json           主题、主题色（accent）、背景主题（background / customBackgroundFrom / customBackgroundTo）、快捷键、关闭到托盘、自动备份等
└── tiles.json              磁贴窗口的位置与大小（迷你树磁贴为 "tree" 键）
```

Markdown 正文里的图片以相对路径引用：`![alt](assets/<便签id>/<文件>.png)`。

## 目录结构

```text
sujian/
├── index.html                 前端入口（含首帧主题脚本）
├── dev.cmd                    Windows 开发模式启动脚本（自动补充 Rust 工具链 PATH）
├── package.json / tsconfig.json / vite.config.ts
├── src/                       前端（React + TS）
│   ├── main.tsx / App.tsx     入口；按窗口 label 挂载主窗口 / 快捷便签 / 磁贴
│   ├── types.ts               与 Rust 端结构体对应的共享类型
│   ├── pages/                 MainWindow、QuickNote、TileNote、TreeTileNote（迷你树磁贴）窗口页面
│   ├── components/            Titlebar、NoteCard、SettingsPanel、FormatBar、Dialog、Toast、TrashDialog、Icons
│   ├── features/
│   │   ├── notes/             Tauri 命令封装、工具函数、保存合并、串行保存队列、拖到桌面
│   │   ├── images/            插入图片（选图/粘贴）、原生文件拖放
│   │   ├── editor/            CodeMirror 6 即时预览编辑器（懒加载）：MarkdownEditor、livePreview（隐藏标记/任务勾选/代码块/公式）、codeHighlight（代码着色）、math（公式识别）、format（格式命令）
│   │   ├── markdown/          预览渲染、图片路径解析、outline（标题大纲提取）
│   │   ├── external/          外部 Markdown 文件打开器：FileDocument 文档视图、api、recent（最近文件）、useMarkdownFileDrop（拖入 .md）
│   │   ├── board/             脑图画布（懒加载）：layout 纯计算、BoardWorkspace、EdgeLayer、BoardCard、EditorOverlay、useBoardState、useViewport、api、types、board.css
│   │   ├── groups/            分组命令封装
│   │   ├── backup/            整库备份导出/恢复命令封装与文件名/大小格式化工具
│   │   └── settings/          主题、主题色、设置状态，以及窗口落盘握手（flushRegistry）
│   └── styles/global.css      主题变量与全部样式（原生 CSS）
├── src-tauri/                 后端（Tauri 约定目录）
│   ├── Cargo.toml / tauri.conf.json / capabilities/
│   ├── icons/                 应用图标
│   └── src/
│       ├── main.rs / lib.rs   入口、状态、命令注册
│       ├── store.rs           便签/图片/回收站/导入导出/合并/迁移（不依赖 Tauri，可单测）
│       ├── external.rs        外部 Markdown 文件读写：编码识别、换行保留、原子保存、冲突与外部修改检测（可单测）
│       ├── atomic.rs          原子写盘（临时文件 + fsync + rename）
│       ├── backup.rs          整库备份导出、校验恢复（安全快照 + 回滚）与每日自动备份（可单测）
│       ├── board.rs           脑图拓扑索引 board.json / boards/<group>.json 读写与清理/合并逻辑（可单测）
│       ├── groups.rs          分组元数据 groups.json
│       ├── settings.rs        设置与磁贴布局持久化
│       ├── shortcut.rs        全局快捷键字符串解析
│       ├── desktop.rs         托盘、快捷键、各窗口创建与窗口事件
│       └── error.rs           统一错误类型
├── tests/
│   ├── unit/                  前端单元测试（Vitest）
│   └── helpers/               测试辅助：backgroundModel（按 global.css 的实际背景几何估算任意位置的底色与玻璃表面）
├── docs/
│   ├── requirements/          设计与迭代文档
│   └── images/                README 截图
├── .github/                   CI / Release 工作流、Issue 模板、Dependabot
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

## 开发约定

- `src/` 只放生产代码；前端测试在 `tests/unit/`，后端单元测试内联在 `src-tauri/src/*.rs` 的 `#[cfg(test)]` 中。
- 样式用原生 CSS 变量（不引入 Tailwind / UI 库 / 状态库），图标为内联 SVG。
- 性能优先：预览与编辑器等大模块按需懒加载，保存做防抖，Rust release 开启 LTO 与 `opt-level = "s"`。
- 本项目不包含任何密钥或网络服务配置；应用数据全部保存在本机用户数据目录。
- 构建产物写 `dist/` 或 `src-tauri/target/`，运行输出写 `output/`，都不要提交到 Git。
- 新增目录或改变结构时，同步更新本 README 的目录结构。

## 开发流程

1. 从 `main` 拉分支：`feature/<简述>` 或 `fix/<简述>`。
2. 提交前运行测试与静态检查（`npm run test`、`npm run build`、`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test --lib`）。
3. 通过 Pull Request 合并，并在 `CHANGELOG.md` 的 `[Unreleased]` 记录变更。

更多细节见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 贡献

欢迎提交 Issue 和 Pull Request！报 Bug 请使用 Issue 模板；安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 致谢

- [Achilng/floral-notepaper](https://github.com/Achilng/floral-notepaper)（花笺）—— 本项目的灵感来源，借鉴了其技术路线与视觉气质，未复制其代码。
- [themiskang/margin-study](https://github.com/themiskang/margin-study)（MarginStudy）—— 脑图与卡片化整理思路的参考之一，同样未复制其代码。
- [Tauri](https://tauri.app/)、[React](https://react.dev/)、[CodeMirror](https://codemirror.net/)、[remark](https://github.com/remarkjs)、[Vite](https://vite.dev/) 等优秀的开源项目。
- 开发过程中使用了 AI 编程助手辅助（DeepSeek V4.1 Flash 1214），代码均经人工审阅与测试。

## License

[MIT](LICENSE) © 2026 19642

## English

**Sujian** is a lightweight, local-first desktop sticky notes app built with Tauri 2, React and TypeScript. All data stays on your device.

- Markdown editing with live preview (images render in place, Typora-style) and GFM support
- Open and edit external `.md` files directly (file association, single instance, recent files, drag-and-drop, preserves encoding and line endings)
- Quick-capture note windows via a global shortcut (`Ctrl+Space`) — multiple can stay on the desktop at once
- Pinned desktop tiles (draggable, resizable, preview/edit toggle) and a collapsible tree tile
- Groups, each with its own notes list and free-form mind-map board (drag cards to nest, free links, merge)
- Dark mode, six accent colors, tags and full-text search, import/export `.md` with images
- Reliable storage: atomic writes, save conflict detection, trash bin, corrupt-file isolation
- Full-library zip backup and restore (validated, auto-snapshotted before replacing, rollback on failure) with optional daily auto-backup

Downloads are available in the repository's [Releases](https://github.com/1u0yu/Sujian-notebook/releases) page. See the [Chinese README](#素笺-sujian) above for build instructions, shortcuts and data paths.

Licensed under the [MIT License](LICENSE).
