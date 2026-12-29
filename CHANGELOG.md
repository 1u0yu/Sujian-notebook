# 变更日志

本项目所有重要变更都记录在此文件。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Added
- 预览区 Ctrl+滚轮缩放：外部文档与主窗口便签预览按住 `Ctrl`（macOS 可用 `Cmd`）滚动滚轮，每次 10% 在 60%～240% 之间缩放正文并阻止 WebView 默认页面缩放，底栏显示当前缩放比例；新增 `previewZoom.ts`、`usePreviewZoom.ts` 与 `tests/unit/previewZoom.test.ts`（3 项）
- 编辑器选区右键菜单：选中文字后右键显示常用剪贴板操作（剪切 / 复制 / 粘贴 / 全选）与完整文字格式栏（H1～H3、加粗、斜体、删除线、行内代码、链接、引用、无序 / 有序列表、代码块），覆盖主窗口、外部文档、快捷便签、磁贴与脑图编辑覆盖层；未选中文字时保留系统默认菜单

### Changed
- 性能与轻量化：预览组件缓存 remark / rehype 插件与自定义组件，避免父组件重渲染时预览 DOM 重挂；主窗口与外部文档字数按内容缓存；外部文档修改轮询在窗口隐藏时跳过，重新可见时立即检查；格式栏分组导出供右键菜单复用
- 界面整体改为「棱镜流光液态玻璃 + 自适应极光弥散渐变」：
  - **色彩与背景**：主字 / 次字固定为 `#18181B` / `#64646D`（深色 `#F4F4F6` / `#9899A2`）；背景为 135° 柔和底色叠加三团大半径 `radial-gradient` 弥散光斑，浅色为通透粉彩，深色为低饱和氛围光；全程不使用 `backdrop-filter`
  - **玻璃质感**：玻璃表面由「135° 对角微染色 + 半透明底」构成，棱镜折射内高光边用四层 `inset box-shadow`（顶部亮白、左侧起始色、右侧尾色、底部极淡收口），外加左右双色环境漫射阴影
  - **控件层级**：快捷操作区改为圆角玻璃坞（Dock，图标在上、两字标签在下，选中态为高光凸透镜）；分段切换器改为微凹玻璃槽 + 选中态凸透镜；状态标签与主按钮改为胶囊玻璃；悬浮层沿用同色系棱镜渐变与高光边，底色不透明度提高到 97%
  - **布局与文案**：侧边栏与大纲扁平化，仅保留 1px 极淡分割线；标题与标签精简为 2～3 字（「分组 / 视图 / 标签」「打开 / 导入 / 回收 / 设置」「折叠 / 展开」等），共性状态上提到标题栏；数值统一启用 `tabular-nums`；窄窗口下格式栏按容器宽度自动换行
- 文字对比度加固（WCAG AA）：强调色拆成填充档 `--accent` 与文字档 `--accent-text`；浅色悬停底由压暗改为提亮，另设 `--bg-hover-raised` 供弹层 / 菜单 / 卡片使用；提示块标签色、危险文字色、代码注释色各加深或提亮一档；引用块与提示块里的行内代码改为主字色 + 提亮底；深色自定义背景压暗比例由 0.1 调整为 0.08
- `theme.ts` 的预设表改为颜色单一来源：`global.css` 令牌段、`index.html` 首帧脚本与后端 `settings.rs` 的取值由 `tests/unit/theme.test.ts` 校验一致

### Fixed
- 自定义背景在浅色模式下偏深时，设置面板现在按最浅一级文字的对比度提示（原先只看主字，会漏报次级文字读不清的配色）

## [0.1.1] - 2026-12-28

### Added
- 第三阶段：`.md` 文件打开器（Typora 风格）
  - **后端外部文件读写**：新增 `src-tauri/src/external.rs`（8 项单测）：`.md / .markdown / .mdown / .mkd` 校验与 50 MB 上限；`decode_bytes` 自动识别 UTF-8（含 BOM）与 GBK / GB18030 等编码（新增依赖 `encoding_rs`、`chardetng`）；保留原文件换行符（CRLF / LF）与编码写回；`save_file` 校验文件修改时间，外部有改动时返回 `code = "conflict"`（除非强制覆盖）；`stat_file` 供外部修改检测；`find_markdown_arg` 从命令行 / 单实例参数解析待打开文件
  - **Tauri 集成**：新增命令 `external_open / external_save / external_stat / external_take_pending`；`external_open` 自动把文件所在目录加入 asset 协议作用域以加载相对路径图片；`tauri-plugin-single-instance` 收到新实例的 `.md` 参数时写入待打开状态并向主窗口广播 `external-open-file`；启动参数中的 `.md` 文件通过 `external_take_pending` 取出；`tauri.conf.json` 的 `bundle.fileAssociations` 注册 `.md` / `.markdown`（安装版生效）；便签导入改用自动编码识别，支持导入 GBK 等编码的 Markdown
  - **外部文档视图**（`src/features/external/FileDocument.tsx`）：全宽编辑/预览切换、格式栏与大纲侧栏、按文件目录解析相对图片、字数与编码/换行状态栏；`Ctrl+S` 与退出/关闭前保存；未保存修改在返回便签、切换文件或重新载入前弹窗询问（保存 / 放弃 / 取消）；定时轮询与窗口聚焦检测外部修改并显示「重新载入」提示条；保存遇到外部改动时询问是否覆盖；「导入为便签」把当前文件复制进便签库并归入当前分组
  - **入口与最近文件**：侧栏底部新增打开文件按钮与最近打开菜单（`src/features/external/recent.ts`，`localStorage` 保存最近 8 条、支持清除记录）；`Ctrl+O` 打开文件对话框；`useMarkdownFileDrop` 接收拖入窗口的 `.md` 文件；主窗口标题栏显示当前外部文档名；外部视图激活时屏蔽便签快捷键与图片拖放
  - **图片相对路径**：`resolveImageSrc`、`MarkdownEditor`、`MarkdownPreview` / `MarkdownPreviewLazy` 支持 `baseDir`，外部文档中的相对路径与绝对路径图片按文件所在目录解析；新增 `tests/unit/imageSrc.test.ts` 2 项与 `tests/unit/recent.test.ts` 2 项
  - **实测**（临时 Vite + 浏览器挂载主窗口并 mock Tauri 命令）：打开文件、编辑与 Ctrl+S 保存（保留 CRLF/UTF-8 与 LF/GBK）、外部修改提示与重新载入、冲突覆盖确认、预览端相对图片解析、导入为便签、最近文件菜单与 Ctrl+O、未保存退出/切换询问（含取消后标题栏恢复）、拖放/系统事件入口与 `flush-notes` 保存均通过
- 第二阶段收尾：大纲侧栏、公式与图表
  - **大纲侧栏**：新增 `src/features/markdown/outline.ts`（`extractOutline` 提取 ATX 与 Setext 标题、忽略围栏代码块、清理行内标记并记录行号/字符偏移）与 `tests/unit/outline.test.ts`（5 项）；主窗口编辑区右侧新增 `.editor-outline` 面板（层级缩进、标题过长省略、`localStorage` 记忆开关 `sujian-outline`、无标题时不显示），工具栏新增大纲按钮；点击条目编辑态经 `MarkdownEditorHandle.goToOffset` 定位光标，预览态滚动到对应标题
  - **KaTeX 公式**：新增依赖 `remark-math`、`rehype-katex`、`katex`；预览端支持行内 `$...$` 与块级 `$$...$$` 公式；编辑态对非活动行渲染行内公式与单行 `$$...$$`（KaTeX widget，点击还原源码），多行 `$$` 块保持源码；新增 `src/features/editor/math.ts`（`findInlineMath` 识别公式并排除货币金额与转义 `\$`）与 `tests/unit/math.test.ts`（5 项）；`preserveSoftLineBreaks` 跳过 `$$` 公式块并补 1 项单测
  - **Mermaid 图表**：新增依赖 `mermaid`（仅在存在 `mermaid` 代码块时动态加载）；预览端将 ```` ```mermaid ```` 代码块渲染为 SVG（`securityLevel: "strict"`，随深浅色主题重新渲染，失败时回退源码并提示）；编辑态仍以代码块形式显示
  - **修复**：即时预览中的图片、公式与分隔线 widget 点击还原源码改为在 widget `toDOM` 内监听 `mousedown`（CodeMirror 会忽略 `ignoreEvent() === true` 的 widget 上的插件级事件处理器），修复图片点击编辑不生效的问题
- 即时预览升级（Typora 式编辑态渲染）：
  - 新增 `src/features/editor/livePreview.ts`（CodeMirror 6 ViewPlugin）：光标或选区所在行显示原始 Markdown，其余行隐藏语法标记并呈现排版效果——标题 `#`（含尾部/前导空格与 Setext 下划线）、加粗/斜体/删除线标记、行内代码反引号、链接 `[]()` 与 URL；引用块隐藏 `>` 并显示主题色左边框与淡底；无序列表把 `-` 渲染为圆点、有序列表编号使用主题色；任务列表 `[ ]`/`[x]` 渲染为可点击复选框（点击就地切换并写回文档）；分隔线渲染为横线（点击恢复源码）；围栏代码块显示背景卡片并按语言着色关键字/字符串/数字/注释；链接在编辑态 `Ctrl+点击` 用系统浏览器打开；中文输入法组合态与跨行选区不隐藏当前行标记
  - 新增 `src/features/editor/codeHighlight.ts` 轻量单行代码着色纯函数与 `tests/unit/codeHighlight.test.ts`（5 项单测）；预览端 `MarkdownPreview.tsx` 复用同一着色函数渲染围栏代码块（`tok-*` 类），编辑态与预览端颜色一致（新增 `--code-keyword / --code-string / --code-number / --code-comment` 浅色/深色变量）
  - 编辑器标题字号调整为 H1 1.6em / H2 1.35em / H3 1.18em / H4 1.06em，H5/H6 使用次级文字色
- Markdown 格式快捷编辑：
  - 新增 `src/features/editor/format.ts`：纯函数实现加粗、斜体、删除线、行内代码、链接、H1～H6 标题、引用、无序/有序列表与代码块的添加与取消（选区包裹/反向取消、行前缀整行切换、代码块整块包裹/解包，保持选区与光标位置），`tests/unit/format.test.ts` 16 项单测
  - `MarkdownEditor` 句柄新增 `applyFormat`，注册格式快捷键（`Ctrl+B/I/Shift+X/E/K`、`Ctrl+1..6`、`Ctrl+Shift+Q/8/7/K`），输入法组合态不拦截；主窗口、快捷便签、磁贴与脑图编辑覆盖层通用
  - 新增 `src/components/FormatBar.tsx`：主窗口编辑模式在工具栏下方显示横向格式栏；快捷便签编辑模式在右侧以低透明度隐式显示竖排格式栏（悬停/聚焦展开、预览模式不渲染，正文右侧预留内边距避免遮挡）；点击按钮不夺走编辑器焦点，对当前选区直接生效
- 整库备份与恢复：设置 → 备份与恢复支持导出单个 `.zip`（含全部便签、图片、分组、脑图、磁贴布局与去掉 `dataDir` 的外观设置）；恢复前校验 `manifest.json` 格式版本、拒绝路径穿越/符号链接/非受管条目并限制条目数与解压体积（4 GiB），解压到 staging 校验后先把当前数据移入 `backups/pre-restore-<时间>` 安全快照再整体换入，失败自动回滚；恢复后重新载入便签/分组/脑图、隔离损坏便签、关闭迷你树磁贴并广播刷新，保留当前存储位置，快捷键冲突时沿用原快捷键
- 每日自动备份：`settings.json` 新增 `autoBackup` 字段（默认开启，旧配置缺省为 true）；启动时后台线程检查距上次自动备份是否超过 24 小时，自动在 `<数据目录>/backups/auto/` 生成备份并保留最近 5 份；设置面板提供「每日自动备份」开关与「打开备份文件夹」
- 新增后端命令 `backup_export / backup_inspect / backup_restore / backup_dir` 与 `src-tauri/src/backup.rs`（5 项单测）；新增 `src/features/backup/api.ts`、`backupUtils.ts` 与 `tests/unit/backupUtils.test.ts`（4 项）
- 数据目录迁移跳过 `backups/` 与恢复临时目录
- 脑图增强：
  - 撤销 / 重做：工具栏撤销/重做按钮与 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`，覆盖拖动、吸附为子节点、折叠、解除父子、自由连线增删、一键整理与卡片配色；外部改写（迷你树折叠、桌面磁贴、合并、便签增删）时自动清空撤销栈
  - 卡片配色：右键卡片菜单顶部可选 6 套预设色或「自动」配色；`board.json` 节点新增可选 `color` 字段（非法值在规范化时清为 `None`），卡片色条与编辑器覆盖层同步生效
  - 新建子卡片：右键菜单「新建子卡片」或选中卡片按 `Tab`，创建便签并挂到父节点下（自动展开父节点并树形重排），列表刷新后自动打开编辑器
  - 工具栏新增「折叠全部 / 展开全部」按钮；选中卡片后支持 `Enter` 编辑、`Delete`/`Backspace` 删除
  - 新增纯函数 `setAllCollapsed`、`cardColor` 自定义色支持与对应单测；后端新增 `NODE_COLORS` 与规范化测试
- 快捷便签窗口改为透明圆角窗口（14px 圆角）；磁贴与迷你树磁贴同步启用透明背景，使既有 10px 圆角与阴影生效；macOS 开启 `macOSPrivateApi` 以支持透明窗口
- 新增 Windows 开发启动脚本 `dev.cmd`：自动把 `%USERPROFILE%\.cargo\bin` 加入 PATH，缺少 `node_modules` 时先执行 `npm install`，再运行 `npm run tauri dev` 并透传参数
- 现代化配色与背景主题：
  - 刷新默认浅色 / 深色调色板：冷灰蓝中性色替换原本偏黄的暖纸色，侧栏、便签列表等表面改为半透明叠加在应用背景 `--app-bg` 之上，阴影统一为冷色调
  - 设置 → 外观新增「背景主题」：云白（默认）、暖沙、雾蓝、薄荷、樱粉、暮紫、日出渐变、极光渐变、海岸渐变 9 套预设，每套分别适配浅色 / 深色；选「自定义」可用起始色 / 结束色调配纯色或斜向渐变，带实时预览与恢复默认
  - `settings.json` 新增 `background / customBackgroundFrom / customBackgroundTo` 字段（非法值规整为默认预设 / 默认起止色）；`index.html` 首帧脚本读取 `sujian-bg` 与自定义色避免闪烁；新增 `theme.test.ts` 背景主题 4 项单测

### Changed
- 外部文档头部控件风格统一：返回便签改为与导入按钮一致的透明描边按钮，返回便签、编辑/预览切换、保存、大纲与导入控件统一为 30px 高度；侧栏底部移除「素笺 v0.1」版本文字，仅保留打开文件、导入、回收站、设置四个图标并均匀分布
- 文档页面自适应（编辑与预览共用）：内容列最大宽度 1000px 居中，宽窗口下不再把正文拉成超长行；编辑态内嵌图片取消 520×380 尺寸上限，随内容列宽等比缩放；预览图片按内容列宽自适应并加细描边；支持 GitHub / Typora 风格提示块 `> [!NOTE] / [!TIP] / [!IMPORTANT] / [!WARNING] / [!CAUTION]`（预览显示类型标题与配色，编辑态非活动行显示「注意/提示/警告…」徽标并保留源码可编辑）
- 外部文档全屏布局：顶部功能栏（返回便签 / 文件名与操作按钮）、格式栏与底栏统一约束到 1000px 居中内容列，与正文保持同一中轴；大纲展开时同步让出右侧 208px，窗口缩至 900px 仍不溢出
- 脑图卡片标题大纲：`NoteMeta` 新增 `headings` 字段（后端 `extract_headings` 提取 ATX 标题、忽略围栏代码块、清理行内标记，最多 12 条，新增 2 项单测）；卡片摘要被 4 行截断时自动改用最多 3 条单行标题大纲展示，短便签仍显示摘要
- 统一格式栏视觉风格：快捷便签右侧格式栏由白色浮起卡片改为与主窗口分段控件一致的半透明凹陷轨道（`--bg-track`）+ 细描边，去掉投影，按钮使用主题色 `--accent`（默认低透明度，悬停便签或格式栏时渐显）；主窗口与快捷便签的格式按钮悬停时改为 `--bg-elevated` 浮起块 + 主题色文字与细描边，按下为主题色淡底
- 主窗口标题栏中间区域的空白处现在也可拖动窗口/双击最大化：`.titlebar-center` 空白部分事件穿透到标题栏，仅其中的视图切换控件拦截鼠标事件；修复双击视图切换按钮误触发最大化
- 统一控件风格：
  - 编辑区「所属分组」由原生 `<select>` 改为胶囊按钮 + 应用风格下拉菜单（`.group-menu` 复用 `.menu-pop` / `.menu-item`，当前分组淡主题色高亮 + 对勾，支持点击外部 / Esc 关闭）
  - 新增 `--bg-track` 凹陷轨道色（浅色半透明灰、深色半透明黑），编辑 / 预览切换、标题栏「便签 / 脑图」切换与设置面板分段控件统一为圆角 9px 轨道 + 圆角 6px 浮起选中块（`--bg-elevated` 底、主题色文字、细描边轻投影）

### Fixed
- 保存按钮禁用态偏白看不清：`.btn.primary:disabled` 改为中性轨道底 + 细描边 + 次级文字色并保持不透明，与可点击时的主题色主按钮区分清晰
- 快捷便签 / 磁贴右侧缺少轮廓、易与背景混淆：透明窗口四周留出 2px 透明内边距，去掉投影，改用跟随主题色的 1px 细描边（`--window-border` 对应到六套主题色的半透明色，浅色 / 深色分别取值）；快捷便签、磁贴与迷你树磁贴表面直接沿用应用背景 `--app-bg`（随所选背景主题 / 自定义渐变同步变化），顶栏透明、品牌文字与描边使用主题色，浮动窗口与主窗口整体配色一致

## [0.1.0] - 2026-12-25

### Added
- 主题色切换：设置 → 外观新增「主题色」，内置海蓝（新默认）、紫藤、青碧、莓红、琥珀、松绿（原色）六套强调色；每套分别适配浅色 / 深色（强调色、悬停色、柔底与选中行底色），设置面板以色点 + 名称展示；`settings.json` 新增 `accent` 字段（旧配置缺省回落 `blue`，非法值规整为 `blue`），所有窗口通过 `settings-changed` 同步；`index.html` 首帧脚本从 localStorage 读取 `data-accent` 避免闪烁；新增 `tests/unit/theme.test.ts`
- 回收站：删除便签时把便签 JSON 与图片目录整体移入 `trash/`；主窗口侧栏底部新增「回收站」，可逐条恢复（同 id 便签仍在时拒绝覆盖）或二次确认后清空；新增命令 `notes_trash_list / notes_trash_restore / notes_trash_empty`
- 数据可靠性：
  - 写盘改为「同目录唯一临时文件（进程号 + 序号）→ `sync_all` → rename 原子替换」，便签、图片、设置、分组、脑图、磁贴布局统一走 `atomic.rs::write_bytes_atomic`；失败自动清理临时文件，原文件保持原样
  - 便签保存增加乐观并发校验：`notes_save` 接受可选 `expectedUpdatedAt`，与磁盘 `updatedAt` 不一致时返回 `code = "conflict"`，不静默覆盖其他窗口刚保存的内容；`updatedAt` 保证严格递增；主窗口/快捷便签/磁贴/脑图编辑覆盖层均携带版本号
  - 保存串行化：主窗口、快捷便签、磁贴的定时保存与失焦/关闭/切换前保存排成串行队列，保存进行中产生的新编辑会继续保存到最新内容；保存失败保留未落盘标记并阻止关闭窗口、切换便签/分组、打开磁贴/导出/导入等操作
  - 退出与切换数据目录握手：后端 `flush_all_windows` 向所有窗口发 `flush-request` 并等待 `flush_ack`（任一失败或 4 秒超时则取消）；退出现在等待确认保存成功后再退出，失败时取消退出并提示；切换数据目录在 `settings_set` 中先握手、迁移失败自动回滚；快捷便签/磁贴在数据目录切换后关闭，避免把旧内容写进新目录
  - 磁贴关闭请求由后端拦截后先让前端保存，成功才销毁窗口（失败保持打开）；磁贴/快捷便签在未落盘状态收到关闭请求时不再直接关闭
  - 损坏便签启动/切换目录时自动移入 `corrupt/<时间戳>-<文件名>`，并通过 `data_health` 命令告知前端提示用户；读取失败（如文件被占用）不误隔离
  - 数据目录迁移改为 staging + 备份的可回滚流程：先完整复制到目标目录临时目录，再把被覆盖条目移入备份后逐个就位，任一步失败回滚；跳过 `settings.json`、`trash/`、`corrupt/` 与迁移临时目录；目标目录已有且源里没有的文件保留
- 新增 `src/features/settings/flushRegistry.ts`（窗口落盘处理函数登记与 `flushAllWindows()`）、`src/features/notes/saveQueue.ts`（串行保存队列）及对应单测

- 桌面磁贴可切换「预览 / 编辑」：从主窗口/脑图拖出到桌面的便签磁贴标题栏新增编辑（预览）切换、插入图片、在脑图中打开按钮；编辑模式带标题输入与 CodeMirror 即时预览，500ms 防抖自动保存，空磁贴也可直接填写
- 快捷便签支持同时呼出多个：每次按快捷键（或托盘「新建快捷便签」）都新开一个独立窗口（label `quick-1`、`quick-2`…，依次向右下错开 28px）；已在桌面的快捷便签保持显示并自动保存到默认分组（未分组），可同时编辑多条；关闭时保存并销毁窗口，空便签自动清理
- 快捷到达脑图的入口：快捷便签与桌面磁贴标题栏新增「在脑图中打开」按钮；主窗口便签右键菜单新增「在脑图中打开」、编辑工具栏新增脑图按钮、侧栏新增「本组脑图」入口、`Ctrl+B` 切换便签/脑图；托盘菜单新增「打开脑图」；`open_board_view` 命令（可带 noteId，切到该便签所在分组并聚焦）
- 便签分组：侧栏新增「分组」区，可新建/右键重命名/删除分组；不同分组拥有独立的便签列表与独立脑图（未分组用 `board.json`，分组用 `boards/<groupId>.json`，分组元数据存 `groups.json`，便签 JSON 增加 `groupId` 字段，旧数据默认未分组）
  - 在某个分组下「新建便签」/导入会自动归属该分组；编辑区标签行左侧可切换便签所属分组；便签列表右键菜单支持「移动到分组」「固定到桌面磁贴」
  - 删除分组时组内便签移回「未分组」，该分组脑图文件删除；迷你树磁贴可钉住任意分组的节点，双击后主窗口自动切到对应分组脑图并定位
- 拖到桌面：按住主窗口便签列表中的卡片（或脑图中拖动卡片）移出应用窗口后松手，会在鼠标位置生成桌面磁贴；也可通过列表右键「固定到桌面磁贴」。
- 后端新增 `groups_list / groups_create / groups_rename / groups_delete`、`notes_set_group`、`open_tile_window_at`、`tree_tile_get`；`board_get / board_save / board_sanitize` 增加 `group` 参数

- 脑图式自由组合（「便签｜脑图」双态）：
  - 数据层：新增 `board.json` 拓扑索引（节点坐标、`parentId`、`collapsed`、自由连线 `edges`、`pinned`、视口），与便签正文存储解耦；新增命令 `notes_merge`、`board_get`、`board_save`、`board_sanitize`、`board_set_collapsed`、`open_tree_tile`、`close_tree_tile`、`focus_note_in_board`，广播 `board-changed` 事件；桌面单便签磁贴与 `pinned` 状态双向同步；删除/合并便签时自动清理拓扑
  - 脑图画布（`src/features/board/`，懒加载独立 chunk）：平移/缩放、卡片 `translate3d` 定位 + 单张 SVG 贝塞尔连线（拖动时只重绘关联边）、视口裁剪、缩放 `< 60%` 时 LOD 降级、拖动卡片吸附为子节点并自动树形重排、折叠/展开、解除父子、自由连线（双击删除）、一键树形整理、卡片右键菜单、合并卡片
  - 全局唯一编辑器覆盖层：双击卡片挂载 `MarkdownEditor`，点击外部或 `Esc` 保存并卸载
  - 桌面迷你树磁贴（`tile-tree` 单窗口）：以可折叠树形列表展示分支，折叠态写回 `board.json` 并与主窗口双向同步；双击节点在主窗口脑图中定位；支持记忆位置大小
- 后端单元测试 31 项（新增 `board` 模块与 `store::merge_notes` 用例）；前端单元测试 52 项（新增 `boardLayout.test.ts` 11 项）

- 初始化标准项目结构。
- 素笺便签应用（Tauri 2 + React + TypeScript）：
  - 便签增删改查、置顶、自动保存；侧栏导航与标签汇总
  - Markdown 编辑 / 预览（GFM，预览组件懒加载）
  - 插入图片：工具栏选图、粘贴截图、拖入图片文件；图片存入应用数据目录 `assets/<便签id>/`
  - 全文搜索（标题 / 标签 / 正文）
  - 系统托盘 + 全局快捷键（默认 `Ctrl+Space`）呼出快捷便签小窗，空便签自动清理
  - 磁贴置顶小窗：固定便签到桌面，可拖动缩放并记忆位置
  - 深色模式（浅色 / 深色 / 跟随系统）
  - 导入 / 导出 `.md`，同步拷贝并重写引用图片的路径
  - Rust 存储层单元测试 20 项、前端单元测试 38 项

### Changed
- 设置面板精简：移除主题色、存储位置、快捷键、最小化到托盘下的冗长说明文字；快捷键输入改为直接按下组合键录制（点击输入框后按下如 `Ctrl+Alt+K` 即填入，Esc 退出录制，Backspace / Delete 清空），新增 `src/features/settings/shortcut.ts` 与 `tests/unit/shortcut.test.ts`
- 脑图卡片连线把手：由被卡片裁剪的圆形「＋」改为悬停 / 选中时从卡片右侧滑出的蓝色半圆按钮，修复「＋」只显示一半的问题；移除画布底部常驻的玩法说明文字
- 打包分发：`tauri.conf.json` 增加 `bundle.windows.webviewInstallMode = embedBootstrapper`，NSIS 安装包自动检测并引导安装 WebView2；`output/` 下提供 `Sujian_0.1.0_x64-setup.exe` 安装包与 `Sujian-0.1.0-win-x64-portable.zip` 免安装版

- 编辑态改为即时预览编辑器（CodeMirror 6）：图片在未聚焦时直接渲染为「图片 + 路径」（Typora 式），光标移入后恢复原始 Markdown 编辑；编辑器与预览分别懒加载，主包体保持轻量
- 快捷便签窗口工具栏重做：改为风格统一的图标按钮（预览/编辑、插入图片、收起），品牌标识与主窗口一致
- 设置中新增「存储位置」：显示当前数据目录，可打开目录、选择自定义文件夹或恢复默认；切换时自动复制便签与图片

### Fixed
- 编辑模式没有滚动条：为 `.content-editor / .cm-editor-host` 补齐 flex 约束高度，`.cm-scroller` 正常滚动
- 预览模式把便签里的段内换行全部折叠成了一整段：渲染前把段内单换行转为 Markdown 硬换行（空行、代码块、标题、表格、列表保持原样），磁贴预览同样生效
- 桌面迷你树磁贴内双击节点、快捷便签呼出时在 Windows 上创建 WebView2 窗口可能阻塞主线程导致卡死的问题：窗口创建/打开类命令改为 `async` 命令，全局快捷键呼出快捷便签改在独立线程执行
- 点击主窗口「固定到桌面磁贴」卡死/拖不动关不掉：根因同上是同步命令里创建 WebView2 窗口导致主线程死锁，现已改为 async
- 编辑器内嵌图片（Typora 式图片 + 路径）补齐样式（此前缺少样式导致图片与路径排版异常）

- 修复主窗口点「关闭」直接退出而不是隐藏到托盘：移除前端 `onCloseRequested` 对关闭事件的抢占，统一由 Rust 端拦截并按「关闭到托盘」设置处理，同时通过 `flush-notes` 事件让编辑器立即落盘

<!--
变更类型：Added（新增）/ Changed（变更）/ Deprecated（废弃）/ Removed（移除）/ Fixed（修复）/ Security（安全）
-->
