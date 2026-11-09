# 坑台账（Pitfalls Ledger）

> Technical observations and previous fixes are retained below as historical evidence.
> The active process is [editor-acceptance-workflow.md](editor-acceptance-workflow.md).
> Historical instructions about schedules, locks, agent roles or fixed acceptance quotas do not govern new work.
> Add useful findings with enough context to reproduce and explain them; this ledger does not impose a separate skill workflow.

## 索引

| ID | 一句话 | 类型 | 状态 |
| --- | --- | --- | --- |
| PIT-001 | 自动保存数据损坏无兜底会白屏丢稿 | 模式 | 已解决 |
| PIT-002 | UWP 挂起先于自动保存落盘，进程冻结丢改动 | 项目特有 | 已解决 |
| PIT-003 | 自研解析器：每个语法都要定"渲染 vs 原样保留"，否则破坏往返 | 模式 | 已固化为回归门禁 |
| PIT-004 | 深色皮肤正文颜色继承失败（无根 ink 变量） | 项目特有 | 已解决 |
| PIT-005 | 可视化输入自动转换：`**` 在第一个闭合星就误转斜体 | 模式 | 已解决 |
| PIT-006 | contenteditable 预览上整段 innerHTML 替换 → 整页塌缩为零高 | 项目特有 | 已固化 withPreviewEditingSuspended |
| PIT-007 | 原生窗口标题重复：UWP caption 自带应用名，不能再拼产品后缀 | 项目特有 | 已解决 |
| PIT-008 | 专注模式隐藏工具条导致 grid 行位移、工作区跳行 | 项目特有 | 已解决 |
| PIT-009 | EdgeHTML 下 grid `1fr` 主骨架行高算错，状态栏被推出窗口 | 项目特有 | 已固化：骨架用 flexbox |
| PIT-010 | EdgeHTML 不支持 min()/max()/var()嵌套/flex gap/place-items/minmax/inset/color-mix | 项目特有 | 已固化：plain-value 基线 + @supports |
| PIT-011 | EdgeHTML 布局视口陈旧：宿主窗口尺寸变化后不重排 | 项目特有 | 已解决：启动时先跑 handleHostResize |
| PIT-012 | WebView 资源缓存钉死旧版编辑器，更新后用户还在跑旧代码 | 项目特有 | 已固化：?v= 令牌 + main.html?v=Date.now() |
| PIT-013 | mermaid 异步渲染 + 懒加载库，同步假设会拿到空图 | 项目特有 | 已规避 |
| PIT-014 | 自包含 HTML 导出丢渲染后的数学（只带源码） | 项目特有 | 部分解决（数学已内联 79fc98f，mermaid 待办） |
| PIT-015 | KaTeX 重复渲染同一公式导致输入卡顿 | 模式 | 已解决：按公式源缓存 |
| PIT-016 | 亮/暗主题切换后 mermaid 图仍用旧主题配色 | 项目特有 | 已解决 1a21a20 |
| PIT-017 | 菜单项/快捷键标签存在但未接线（幽灵入口），无门禁就静默腐化 | 模式 | 已解决 + command-sweep 门禁 |
| PIT-018 | ARM64 出不了包：MSBuild 18 缺 UWP WindowsXaml targets；VS 安装器需管理员启动 | 项目特有 | 已知限制，有预检门禁 |
| PIT-019 | 测试证书签名的包侧载前必须先信任证书 | 项目特有 | 已知限制，Install.ps1 已处理 |
| PIT-020 | 本机 Bash 对含非 ASCII 字符的命令行一律 exit 127（harness 快照编码） | 环境特有 | 已规避：中文参数走 --args-file 文件通道 |
| PIT-021 | UWP WebView 吞掉原生 confirm/prompt，未保存确认静默失效 | 项目特有 | 已解决（页内对话框替代，6a40380/f1bdc13） |
| PIT-022 | WinRT 投影 API 名称写错（CreateString→CreateStringValue），宿主编译期才暴露 | 模式 | 已解决（c996722） |
| PIT-023 | 长会话工具链失效：Edit 陈旧告警 / Bash heredoc 损坏，流水坑字段曾逐字符乱码 | 环境特有 | 已规避（内容以本条为准） |
| PIT-024 | 部署只写 main.html，宿主实际加载 index.html（资源更新"不生效"假象） | 项目特有 | 已解决（7e07f5b 双入口部署+版本化文件名） |
| PIT-025 | 用户文档内容损坏被误判为渲染 bug（"文本汤"假象） | 模式 | 已解决（定性：先验输入源码再疑管线） |
| PIT-026 | 富文本粘贴丢公式：KaTeX/MathML 未还原为 LaTeX | 模式 | 已解决（7e07f5b） |
| PIT-027 | ms-appx-web 缓存钉死 index.html 本身：子资源 stamp 不够，宿主导航需带 ?v= | 项目特有 | 已解决（version.txt 宿主查询串） |
| PIT-028 | localStorage 自动保存的脏草稿掩盖已部署修复（修了代码没修数据） | 模式 | 已解决（从磁盘重载的验证流程） |
| PIT-029 | 截图展示栅格与脚本物理坐标比例不一致，点击落点错位 | 环境特有 | 已规避（工具坐标规范） |
| PIT-030 | 偏好面板不能滚动/各页宽度不一：min() 函数 + grid 隐式行两个 EdgeHTML 陷阱叠加 | 项目特有 | 已解决（纯值+calc 两段式，block 布局，3720834） |
| PIT-031 | selectionchange 驱动 UI 状态机三坑：结构化块误转换 / 合成操作光标竞态 / 游离节点拼接 | 模式 | 已解决（白名单+hold 窗口+contains 校验，6228378） |
| PIT-032 | IIFE 内 init() 前置：下半部顶层 var 在加载期全部未初始化，应用呈半可用假象 | 模式 | 已解决（init() 移至 IIFE 末尾，8736403） |
| PIT-033 | walkthrough args-file 的 pitfall 传字符串而非列表：for 迭代逐字符拆行 | 模式 | 已定位（@obs 待补勘误；建议工具加类型防御） |
| PIT-034 | 即时渲染 v2 点击路径整体失效：状态引用原元素 + 点击串发瞬态提交 + 冷却锚死新元素 | 模式 | 已解决（跟踪替换后 span + 按下抑制/抬起评估 + 手势清冷却，本次提交） |
| PIT-035 | 锁屏桌面 GUI 自动化：GDI 截屏与注入全废，PrintWindow + PostMessage 到渲染子窗口可用 | 环境特有 | 已验证（真机 Typora 全程实操取证，本次提交） |
| PIT-036 | 旧默认值随存档持久化，吞掉新默认值：设置默认翻转对老用户无效 | 模式 | 已解决（settingsVersion 一次性迁移，本次提交） |
| PIT-037 | Acceptance runners can pass after zero assertions or signal termination | 模式 | Fixed with fail-closed checks and negative controls |
| PIT-038 | An empty caret destination may look correct while the next insertion moves to another paragraph | 模式 | Fixed with stable editable leaves and insertion probes |
| PIT-039 | Flushing an unedited visual document can mark a newly seeded note dirty | 模式 | Fixed by flushing only pending visual input |
| PIT-040 | Immediate redo can overwrite a fresh branch of pending input | 模式 | Fixed by flushing redo history boundaries |
| PIT-041 | A space after inline code lets later native typing inherit its formatting | 模式 | Fixed by retaining outside typing ownership |
| PIT-042 | Editing one block or saving a mode change normalizes unrelated source | 模式 | Source intervals and pending-input save guard verified |
| PIT-043 | Visual indentation and table navigation can hide incorrect DOM and transaction behavior | 模式 | Implemented and browser verified; broader cross-item, continuation and deletion coverage remains open. |
| PIT-044 | Write/read transitions can normalize soft lines and destroy empty code editing leaves | 模式 | Obsidian browser parser, input, syntax, mode roundtrip and HTML export checks passed. |
| PIT-045 | A parent list item's empty body and pretty-print whitespace can misplace restored input | 模式 | Parent insertion and exact-document history verified in Chromium; native EdgeHTML observation not run. |
| PIT-046 | DevToolsActivePort existence does not establish that its port is readable | 模式 | Regression controls and both final broad gates passed. |

## 条目

### PIT-001 · 自动保存数据损坏无兜底
- 发现: 2026-07-02
- 现象: 本地草稿自动存档一旦不可读或格式非法，启动时无可用文档。
- 根因: 只写了"写"路径，没设计"读不到"路径；存储层被视为永远可靠。
- 对策: 读取失败回退到 Welcome 样例文档，并把恢复诊断信息暴露在 About 与工作区备份里。
- 证据: 2fbe5ca；docs/project-status.md L13
- 类型: 模式
- 状态: 已解决

### PIT-002 · UWP 挂起先于自动保存落盘
- 发现: 2026-07-03
- 现象: Windows 冻结 UWP 进程时，WebView 内未落盘的改动直接丢失。
- 根因: 应用生命周期事件不等人；没有在 suspension 路径上主动 flush。
- 对策: suspension 时取 lifecycle deferral，先让 WebView 编辑器 flush 待保存改动，再放行冻结。
- 证据: 5d0c6b9；docs/project-status.md L14
- 类型: 项目特有
- 状态: 已解决

### PIT-003 · 自研解析器往返：渲染 vs 原样保留
- 发现: 2026-07-03 ~ 2026-07-05（约 40 条连续修复）
- 现象: 同一段 Markdown 渲染后再序列化，源码悄悄变形：intraword 下划线被斜体化、表格内转义竖线/行内代码竖线被切列、波浪线围栏信息串丢失、原始 HTML/注释/实体被转义、thematic break/行内标记被改写。
- 根因: 解析器默认"能不能渲染"而不是"用户写的是什么"；每个语法都要先回答"渲染还是原样保留"，漏答就破坏往返。
- 对策: 建立写模式往返回归矩阵 tests/run-parser-regression.mjs（渲染 + 序列化比对），每修一个语法先加用例；安全类（原始 HTML/URL）单独加净化断言。
- 证据: 6be704e, 7969f66, a5ed120, 574fbcf, 0da8396, d509f58, b130ec4 等 7 月初提交串；tests/parser-regression.html
- 类型: 模式
- 状态: 已固化为回归门禁

### PIT-004 · 深色皮肤正文颜色继承失败
- 发现: 2026-09-05
- 现象: 换深色 UI 皮肤后部分正文仍是浅色文字色，深底浅字对比异常。
- 根因: `.app-shell` 没有落 `color: var(--ink)`，深层节点继承了默认前景色而不是主题 ink。
- 对策: 在 shell 根节点统一落 themed ink 变量。
- 证据: 92d95d7；docs/project-status.md L27
- 类型: 项目特有
- 状态: 已解决

### PIT-005 · 可视化自动转换的 pending 配对卫兵
- 发现: 2026-09-06
- 现象: 输入 `**bold**` 时，第一个闭合星就把开头的 `**` 当成斜体转换。
- 根因: 行内标记自动转换只看"闭合分隔符出现"，没有区分同一字符既是 opener 又是 closer 的配对歧义。
- 对策: 加 pending guard 记录未决 opener，成对闭合才转换；冒烟覆盖 bold/italic/code/strike/mark/math 与非折叠选区。
- 证据: 7253044；docs/project-status.md L26
- 类型: 模式
- 状态: 已解决

### PIT-006 · contenteditable 预览整段 innerHTML 替换导致整页塌缩
- 发现: 2026-09-08
- 现象: 全量预览重渲染后，EdgeHTML 里整个文档塌缩成零高盒子。
- 根因: Windows 10 UWP WebView（EdgeHTML）在预览处于 contenteditable 时做整段 innerHTML 替换，布局引擎直接坏掉。
- 对策: 所有预览重渲染经 `setPreviewHtml`/`withPreviewEditingSuspended` 在交换前后挂起/恢复编辑态；可视化就地编辑（append/execCommand/popover）保留 contenteditable 路径。包内容校验里有专门断言。
- 证据: 21e4d72；docs/project-status.md L22；docs/typora-paradigm-notes.md L82-83
- 类型: 项目特有
- 状态: 已固化（新渲染路径必须走该机制）

### PIT-007 · 原生窗口标题重复
- 发现: 2026-09-08
- 现象: UWP 窗口标题出现两份应用名/产品名。
- 根因: UWP caption 会自动追加应用显示名，编辑器又把浏览器风格的产品后缀拼进同步给宿主的标题。
- 对策: 发给 UWP 宿主的 native title 只含"文档名 + 未保存 `*` 标记"，不带产品后缀。
- 证据: 21e4d72；docs/project-status.md L35
- 类型: 项目特有
- 状态: 已解决

### PIT-008 · 专注模式 grid 行位移
- 发现: 2026-09-08
- 现象: 进入专注模式（隐藏格式条）或关状态栏后，工作区跳到错误的行高上。
- 根因: shell 子元素没有显式 grid 行，隐藏某个条后整列 track 重新分配。
- 对策: shell 子元素声明显式 grid 行；冒烟断言正常/专注两种模式下弹性行保持不变。
- 证据: ad0d2a8；docs/project-status.md L20
- 类型: 项目特有
- 状态: 已解决

### PIT-009 · EdgeHTML 下 grid `1fr` 主骨架算错
- 发现: 2026-09-09（范式重建期间实测）
- 现象: 工作区 stage 塌缩到内容宽（约 220px）；`grid-template-rows: 40px 1fr 28px` 在 768px 视口把 1fr 行算成 728px，状态栏被推出窗外。
- 根因: EdgeHTML 对大骨架 grid `1fr` track 的尺寸计算不可靠。
- 对策: shell/workspace/stage 主骨架一律 flexbox；grid 只用于已验证过的小组件布局（搜索网格、popover 行）。
- 证据: docs/typora-paradigm-notes.md "EdgeHTML layout rules learned the hard way"；24866e8, 790f533
- 类型: 项目特有
- 状态: 已固化（骨架禁 grid 1fr）

### PIT-010 · EdgeHTML CSS 特性缺口清单
- 发现: 2026-09-09
- 现象: 用了新语法的样式在 UWP WebView 里整条失效。
- 根因: EdgeHTML 不支持/不可靠：`min()`/`max()`、`max-width` 里的 `var()`、flexbox `gap`、`place-items` 简写、`minmax()`、`color-mix()`、`inset`。
- 对策: 样式表保留 plain-value 基线（行宽像素帽、margin 替代 gap、grid-gap 双写、对齐长写），现代语法关进 `@supports (width: min(1px, 1%))`；行宽/字号设置由 `applyShellContentMetrics`/`applyInlineContentMetrics` 镜像成内联样式。
- 证据: 4b9b880；docs/project-status.md L21；docs/typora-paradigm-notes.md L55-58
- 类型: 项目特有
- 状态: 已固化（新 CSS 先对照清单）

### PIT-011 · EdgeHTML 布局视口陈旧
- 发现: 2026-09-09
- 现象: 宿主窗口尺寸变化后页面布局仍按旧视口计算。
- 根因: EdgeHTML 在宿主窗口变化后保留陈旧的 layout viewport。
- 对策: `handleHostResize()` 除监听 resize 外必须在启动时手动跑一次；resize 处理器按上报 inner size 钉住 shell。
- 证据: docs/typora-paradigm-notes.md L62-63；docs/project-status.md L21
- 类型: 项目特有
- 状态: 已解决

### PIT-012 · WebView 资源缓存钉死旧版
- 发现: 2026-09-09
- 现象: 更新编辑器资源后，UWP WebView 仍服务旧的 HTML/JS，改了等于没改。
- 根因: WebView 资源缓存以 URL 为键，`index.html`/`app.js` 路径不变就一直命中旧缓存。
- 对策: 生成 `main.html?v=Date.now()` 重定向器防止旧 HTML 壳；所有打包资源 URL 带 `?v=` 构建令牌，发版 bump。
- 证据: 4551917；docs/typora-paradigm-notes.md L64-65；docs/project-status.md L22
- 类型: 项目特有
- 状态: 已固化（改 shell 记得 bump 令牌）
- 证据补充: 2026-09-13 01:21 真机联调复踩——提交级 bump 的令牌字符串在重复部署间被复用，WebView 依旧钉死旧资源；开发会话将 tools/deploy-www.py 强化为每次部署用 `deploy+epoch` 正则重写已部署 main.html 的全部 `?v=` 令牌（docstring 显式引用 PIT-012）。证据为工作区未提交 diff，提交后补 hash。
- 证据补充: 上述 deploy-www.py 强化已随 77b8ee9 提交入库（同笔含 docs/captures/latex-test.md 与 tools/dbg-latex.mjs，app.js 诊断块加后即撤、无产品净变更）。
- 证据补充: 2026-09-13 stamp 只保护子资源——index.html 自身 URL 不变仍被钉死（旧 stamp 文件已删除仍命中缓存）；根修见 PIT-027（宿主导航带 version.txt 查询串）。

### PIT-013 · mermaid 异步渲染 + 懒加载库
- 发现: 2026-09-11
- 现象: 图表代码块只出源码面板不出 SVG；直接同步调用可能拿到空结果。
- 根因: mermaid UMD 库是懒加载的，且渲染本身异步；渲染管线若按同步公式渲染假设写会踩空。
- 对策: 懒加载打包的 mermaid 8.x（UMD/ES5），在预览渲染钩子里走异步分支；大 innerHTML 交换配合 PIT-006 的挂起编辑机制。
- 证据: af94e52；docs/typora-paradigm-notes.md "Known gaps"
- 类型: 项目特有
- 状态: 已规避

### PIT-014 · 自包含导出丢渲染数学
- 发现: 2026-09-11
- 现象: 导出的自包含 HTML 里数学公式还是 `$...$` 源码。
- 根因: 导出管线只拼源码，没把渲染产物（KaTeX markup + CSS）内联进去。
- 对策: `buildStandaloneHtmlExport` 内联渲染后的 KaTeX 标记与样式；mermaid 导出仍待办。
- 证据: 79fc98f；docs/typora-paradigm-notes.md L85-86
- 类型: 项目特有
- 状态: 部分解决

### PIT-015 · KaTeX 重复渲染卡顿
- 发现: 2026-09-11
- 现象: 输入时预览里同一批公式反复重排，明显卡顿。
- 根因: 每次重渲染都对每个公式源重新跑 KaTeX。
- 对策: 按公式源字符串缓存 KaTeX 输出，源不变直接复用。
- 证据: 31a8902
- 类型: 模式
- 状态: 已解决

### PIT-016 · 主题切换后 mermaid 不跟随
- 发现: 2026-09-12
- 现象: 亮/暗主题切换后，已渲染的 mermaid 图仍是旧主题配色。
- 根因: 主题切换只改 CSS 变量，不会重跑 mermaid 渲染；图表配色在渲染时烙进 SVG。
- 对策: 亮/暗切换后用匹配主题重新渲染 mermaid 图。
- 证据: 1a21a20
- 类型: 项目特有
- 状态: 已解决

### PIT-017 · 幽灵菜单项 / 未接线快捷键
- 发现: 2026-09-12
- 现象: 菜单里存在"最近文件"入口但点了没反应；快捷键面板里列着没有实现的内联数学标签。
- 根因: 菜单/快捷键是声明式生成的，声明与真实 handler 之间没有一致性校验，入口会静默腐化。
- 对策: 接线 `recentFiles`；删除无绑定的快捷键标签（宁可少列不虚列）；新增 CDP 命令扫掠工具 `tools/command-sweep.mjs` 逐个点击全部菜单命令并报告失败，作为门禁。
- 证据: b33c33f, 50d0985
- 类型: 模式
- 状态: 已解决 + 门禁固化

### PIT-018 · ARM64 工具链缺口
- 发现: 2026-07（release audit 起）
- 现象: 本机 MSBuild 18 存在但出不了 ARM64 UWP 包。
- 根因: 缺少配套的 UWP `WindowsXaml` targets；且 Visual Studio 安装器必须从管理员 PowerShell 启动才能补工作负载。
- 对策: `tools/check-uwp-arm64-toolchain.ps1` 预检（可加 `-FailOnMissing` 作硬门禁），validation 把 built/skipped 写入 artifacts/toolchain-report.json；ARM64 目前在发布说明中显式标注不支持。
- 证据: docs/release-audit.md L100；d34c2e8
- 类型: 项目特有
- 状态: 已知限制（有预检门禁）

### PIT-019 · 测试证书侧载信任
- 发现: 2026-07
- 现象: sideload 安装报证书不受信。
- 根因: 包用本地测试证书签名，目标机默认不信任。
- 对策: `Install.ps1` 从提权 PowerShell 信任匹配证书后安装；支持 `-VerifyOnly`/`-SkipHashCheck`；哈希校验有无 `Get-FileHash` 时的 .NET 回退。
- 证据: docs/release-audit.md L101、Installability 节
- 类型: 项目特有
- 状态: 已知限制（分发需换正式证书）

### PIT-020 · 本机 Bash 非 ASCII 命令行 exit 127
- 发现: 2026-09-12（搭建 walkthrough 体系时）
- 现象: 任何 Bash 调用只要命令行参数里含中文等非 ASCII 字符，一律 exit 127，命令根本不执行；纯 ASCII 命令正常。
- 根因: ZCode harness 的 shell 快照机制把命令写进启动脚本再 source，非 ASCII 破坏编码；harness 层问题，绕不开。
- 对策: 中文/非 ASCII 内容一律通过 UTF-8 文件传递——`python tools/walkthrough.py add --args-file <json>`；命令行本身保持纯 ASCII。
- 证据: 本次会话复现（`python -c "print(sys.argv)" 中文` → 127）；tools/walkthrough.py --args-file
- 类型: 环境特有
- 状态: 已规避（晚间自动化必须走 args-file 通道）
- 证据补充: 2026-09-16 01:0x 我方复踩一次——巡检 grep 模式里含"状态"两字仍写进命令行致 127；对策升级为"凡模式/参数含中文一律改用 Read 工具直读文件或文件通道，grep 只用纯 ASCII 模式"。

### PIT-021 · UWP WebView 吞掉原生脚本对话框，确认/输入静默失效
- 发现: 2026-09-12 05:20 轮（开发会话 WIP 中暴露）
- 现象: `window.confirm`/`window.prompt` 在 UWP 宿主里无任何表现，新建/打开/重置等带未保存确认的流程静默失效。
- 根因: 经典 XAML WebView（EdgeHTML）默认抑制原生脚本对话框，不渲染也不回调。
- 对策: 页内对话框替代——index.html 新增 `#dialogModal`（消息/输入/动作区），app.js 新增 `showDialog`/`finishDialog` 桥接（Promise 语义），styles.css 新增 `.dialog-panel` 系列样式。
- 证据: 工作区未提交 diff（2026-09-12 05:20 实测）：app.js 注释 "In-page dialogs replace window.confirm/prompt: the EdgeHTML WebView suppresses native script dialogs, which silently broke 新建/打开/重置."；index.html L459 起 `#dialogModal`；styles.css L2118 起 `.dialog-panel`。提交落地后补 hash。
- 类型: 项目特有
- 状态: 处理中（替代实现 WIP 未提交）
- 证据补充: 2026-09-12 05:31/05:38 落地提交 6a40380（替换 window.confirm/prompt 为页内对话框，含 index.html/styles.css 与 tests\smoke.html 断言）与 f1bdc13（showPromptDialog/confirmDialog 辅助函数，清理临时脚本 commit-dialogs.bat）；状态 处理中→已解决。

### PIT-022 · WinRT 投影 API 名称写错，宿主编译期才暴露
- 发现: 2026-09-12 06:30（c996722 修复时暴露）
- 现象: WebView 桥 C# 侧调用 `JsonValue.CreateString(...)`，MSBuild 编译失败/该桥功能整体不可用；JS 侧直觉命名的 API 在宿主语言投影里不存在。
- 根因: Windows.Data.Json 的静态工厂在 C# 投影里叫 `CreateStringValue`/`CreateBooleanValue`/`CreateNumberValue`，`CreateString` 是直觉拼法；这类错误在编辑器（JS）侧完全不可见，延迟到宿主编译期才暴露。
- 对策: 桥代码以 WinRT 官方投影命名为准；nativize 脚本生成宿主代码后必须过 MSBuild 六目标门禁（`node tests\run-validation.mjs`）再交付。
- 证据: c996722（MainPage.xaml.cs 三处 CreateString→CreateStringValue，随 f81305d 粘贴为纯文本桥引入）
- 类型: 模式
- 状态: 已解决（c996722）

### PIT-023 · 长会话工具链失效：Edit 陈旧告警 / Bash heredoc 损坏（流水坑字段逐字符乱码事故）
- 发现: 2026-09-12 07:24（WT-011 会话自述；07:40 轮汇总时发现乱码）
- 现象: 1) Edit 工具在长会话中频繁报"文件已被修改"要求重读；2) Bash heredoc 对含反斜杠/长内容一律损坏。后果实例：开发会话用 `walkthrough.py add` 传 `--pitfall` 中文长文本时被逐字符拆成约 90 行 `- 坑: X`，WT-011 的坑字段实际不可读（已随 99a5799 入库）。
- 根因: 均为 harness/工具链在长会话与特殊内容下的编码/状态问题，与 PIT-020 同族——非 ASCII/特殊字符走命令行传递不可靠。
- 对策: 中文/长文本/含反斜杠内容一律先 Write 写文件再引用（`--args-file` 通道）；禁用 heredoc 传内容；Edit 报陈旧即重读后再改。
- 证据: 99a5799（WALKTHROUGH.md WT-011 的逐字符 `- 坑:` 行，文件可见）；另注：本条为第二手自述重组，未独立复现。
- 类型: 环境特有
- 状态: 已规避（对策落地；WT-011 乱码原文按只增不改保留，内容以本条为准）


### PIT-024 · 部署只写 main.html，宿主实际加载 index.html（资源更新"不生效"假象）
- 发现: 2026-09-12（用户连续反馈公式渲染"还是不对"，部署验证却全绿）
- 现象: 每轮 dev 部署后真机仍渲染旧代码；桌面 Chrome 打包页一切正常。最终设备诊断（页面内 overlay）确认 WebView 加载的是未版本化的旧资源链。
- 根因: 宿主 `MainPage` 导航到 `ms-appx-web:///www/index.html`，而 MSBuild Debug 构建会把工程 `index.html`（未版本化资源链接）覆盖拷贝到 `www/index.html`。dev 部署脚本只写了 `main.html`（stamp 版），宿主根本没加载它；且 WebView 对 ms-appx-web 资源的缓存会钉死同名文件，旧 `katex.min.css`（vendor 链接无版本）持续命中。
- 对策: `tools/deploy-www.py` 把 stamp 页面**同时写入 index.html 与 main.html**；app.js/styles.css/vendor katex 全部使用**版本化文件名**（新 URL 天然绕过缓存）；katex.min.css 额外内联进页面。MSBuild 重建会再次覆盖 index.html，因此"构建后必须重跑 deploy-www.py"。
- 证据: 7e07f5b（deploy-www.py 双入口 + 版本化文件名 + 内联 katex css）；设备 overlay 数据 `sheets:["(inline)=251",...],"katexDisplayRule":true` 证明 stamp 资源链生效。
- 类型: 项目特有
- 状态: 已解决（7e07f5b）

### PIT-025 · 用户文档内容损坏被误判为渲染 bug（"文本汤"假象）
- 发现: 2026-09-12（用户 latex 测试文档显示为无样式文本汤）
- 现象: 同一 md 文件在 Typora 正常、在本应用显示为 KaTeX 展平文本；反复排查渲染管线无果。
- 根因: 设备诊断显示 `dollar:"none-in-input"`、preview 0 个 .md-math、87 个纯文本段落——**文件源码里根本没有 `$$`**。该文件曾从某个渲染视图复制/保存，公式早已被拍平成文本；应用如实渲染。渲染管线无 bug（Chrome probe: 9 数学节全渲染、CSS 251 规则完整、设备 katexDisplayRule:true）。
- 对策: 先用页面内诊断确认输入源码内容再怀疑渲染管线；向用户提供"从 Typora 复制公式保留"的正向修复（PIT-026）。判断"渲染坏了"前必须区分"源文件内容已损坏"。
- 证据: 设备 overlay JSON `mdMathCount:0,dollar:"none-in-input"`；Chrome probe `katexBlocks:13,...,katexCssApplied:true`（docs/captures/latex-test.md）。
- 类型: 模式
- 状态: 已解决（定性）

### PIT-026 · 富文本粘贴丢公式：KaTeX/MathML 未还原为 LaTeX
- 发现: 2026-09-12（用户从 Typora/渲染视图复制公式到本应用丢失公式）
- 现象: 从 Typora 或任何 KaTeX 渲染界面复制公式粘贴，得到渲染汤文本或丢失公式；Typora 自身粘贴保留 `$..$`。
- 根因: htmlToMarkdown 未处理 KaTeX DOM（.katex-mathml 的 MathML annotation 携带原始 LaTeX 源码，纯文本 fallback 则完全丢失公式）。
- 对策: walk() 命中 .katex-mathml/.katex-display/MathJax annotation 时还原为 `$...$` / `$$ 块 $$`；.katex-html 渲染汤直接丢弃；纯文本已含 `$$` 块或 `$..$` 时逐字保留。冒烟新增 katex paste round-trip 用例。
- 证据: 7e07f5b（app.js htmlToMarkdown + tests/smoke.html "katex paste round-trip" 断言 `$E = m^2$` 与 `$$\frac{a+b}{c+d}$$` 还原）
- 类型: 模式
- 状态: 已解决（7e07f5b）

### PIT-027 · ms-appx-web 缓存钉死 index.html 本身：子资源 stamp 不够，宿主导航需带 ?v=
- 发现: 2026-09-13（真机反复渲染旧管线：app.1789302179.js 已含修复、旧 stamp 已清理，设备仍显示旧渲染）
- 现象: deploy 写入新 stamp 的 app.js 并删除旧文件后，冷启动重启真机仍按旧管线渲染（对齐公式仍出 U+FFFD 令牌）；headless Chrome 同一批文件全绿。
- 根因: PIT-012/PIT-024 的 stamp 只作用于"子资源"；宿主导航 URL `ms-appx-web:///www/index.html` 永不变化，WebView 把 index.html 本身（连同其引用链）钉死在缓存。旧 stamp 文件虽已从 AppX 删除，缓存的旧 index.html 引用它时仍可命中缓存副本。
- 对策: `tools/deploy-www.py` 每次部署写 `www/version.txt`（stamp）；宿主 `MainPage.BuildEditorUri()` 读取后以 `index.html?v=<stamp>` 导航，HTML 本体随部署失效。
- 证据: 加 version.txt+宿主查询串重建部署后，同一修复立即在真机生效（丢弃草稿重载后对齐/麦克斯韦/引用内公式全部正确渲染）；见本次提交 MainPage.xaml.cs 与 deploy-www.py diff。
- 类型: 项目特有
- 状态: 已解决（本次提交）

### PIT-028 · localStorage 自动保存的脏草稿掩盖已部署修复（修了代码没修数据）
- 发现: 2026-09-13（真机部署修复后 tofu 依旧，headless 同码全绿）
- 现象: 新代码部署+冷启动后，旧 bug 生成的 U+FFFD 字符仍出现在公式渲染里；磁盘 sample.md 已确认 0 个 FFFD；窗口标题带星号脏标记。
- 根因: saveNow() 把整篇 markdown 连同脏标记存入 localStorage，启动 loadStored() 恢复"自动保存"——旧渲染管线把 `backslash-u-0000-N-backslash-u-0000` 占位符烙进草稿文本，随每次启动复活；代码修复只拦新增损坏，不清洗存量数据。
- 对策: 验证渲染类修复必须"从磁盘重载文档"：recent 列表点文档 → 页面内"是否保存"对话框选"不保存"丢弃草稿；诊断顺序加入一步——先核对标题脏标记与源码内容，再怀疑代码。
- 证据: 真机 recent 点 sample.md → 不保存 → 公式内 U+FFFD 全部消失；修复 blockquote 内 F=maF=ma 损坏行后重载，引用内 `$$F=ma$$` 以居中显示公式渲染。
- 类型: 模式
- 状态: 已解决（验证流程对策）

### PIT-029 · 截图展示栅格与脚本物理坐标比例不一致，点击落点错位
- 发现: 2026-09-13（状态栏药丸/最近列表点击多次"点了没反应"）
- 现象: Read 工具展示的窗口截图被降采样（1929 宽 → 约 1456），点击脚本按物理像素接受 -RelX/-RelY；把展示图上估读的坐标直接传脚本，落点整体缩水约 1.32 倍，点进内容区而非目标控件。
- 根因: 真机窗口 1929x1419 物理像素与预览展示栅格两套坐标系混用。
- 对策: 传给脚本的坐标一律按物理栅格量取（展示图估算需乘 1929/1456≈1.325）；优先 UIA BoundingRectangle+窗口偏移换算（一次命中 outline 项）。注意 UIA InvokePattern 对 EdgeHTML WebView 内容静默无效（outline/menubar 均如此），必须用真实鼠标事件点击。
- 证据: rel(195,1070)、rel(1660,519) 两次落空；换算后 rel(1690,573) 一次命中 recent 卡片、rel(1108,318) 命中对话框"不保存"。
- 类型: 环境特有
- 状态: 已规避（工具坐标规范）

### PIT-030 · 偏好面板不能滚动/各页宽度不一：min() 函数 + grid 隐式行两个 EdgeHTML 陷阱叠加
- 发现: 2026-09-13（用户反馈"设置界面不是全屏、宽度每个tab都不一样、不能翻页"）
- 现象: 偏好设置面板被内容撑到视口之外（真机 904px 视口里面板高 1889px），prefs-content 永不溢出因此无法滚动；面板宽度塌成内容宽，七个 tab 宽度各不相同。
- 根因: 其一，.prefs-panel 的 max-height/width 用了 min(A, calc(B))——EdgeHTML 不支持 min()/max() 函数（PIT-010 同族），整条声明被丢弃，容器高度无上限；其二，改用 height:100% 后 .modal 是 display:grid，隐式行按内容自适应，百分比高度参照循环退化，height:100% 解析为 auto，面板仍被内容撑开。
- 对策: 尺寸基线一律用纯值/calc（width: Xpx + max-width: calc(...) 两段式）；全屏面板容器用 display:block + 子级 width/height:100%（避免 grid 隐式行），并给滚动容器显式 min-height:0 + overflow-y:auto；styles.css 全库清理无兜底的 min()/max()（@supports 守卫的增强块除外）。CDP 探针取证: contentScroll 1889 > clientHeight 904、scrollable:true（tools/prefs-scroll-probe.mjs）。
- 证据: 本次提交 styles.css diff + docs/captures/prefs/prefs-scroll-bottom.png（滚动到底的 Markdown 页全屏截图）。
- 类型: 项目特有
- 状态: 已解决（本次提交）

### PIT-031 · selectionchange 驱动的 UI 状态机三坑：结构化块误转换 / 合成操作光标竞态 / 游离节点拼接
- 发现: 2026-09-15（实现 Typora 即时渲染"光标块显示源码"，冒烟连抓三个回归）
- 现象: 其一，表格单元格间移动光标把整张表拍平成源码，Tab 加行等结构化操作被破坏；其二，粘贴包裹链接后处理器设置的塌缩光标触发 selectionchange，源码化 innerHTML 重写把刚插入的链接抹掉；其三，updateAll 重建 DOM 后追踪的块节点游离，下次转换把游离节点 innerText 当作用户编辑拼进文档造成内容损坏。
- 根因: selectionchange 在合成 DOM 操作、选区扩展的中间态都会连发；块级 data-md-line 包装节点在整页重渲染后必然换新，旧引用即刻失义。
- 对策: (1) 块类型白名单——只对 paragraph/heading/math 塌缩光标源码化，表格/列表/代码/警报框/引用保留结构化编辑器；(2) 非塌缩选区（拖选/双击/粘贴覆盖）不触发 + 合成操作设 450ms sourceViewHoldUntil 抑制窗口；(3) 任何拼接前 preview.contains 校验，setPreviewHtml 后清理游离追踪。冒烟既有断言"tab past the last cell"、"pasting a URL over a selection"、"enter inside a quote"三例正好构成回归闸。
- 证据: 本次提交 app.js（state.sourceBlock 族 + 三闸）与 tools/live-render-probe.mjs 全链路取证（进入→raw 显示、编辑、移开→重渲染且源码同步）。
- 类型: 模式
- 状态: 已解决（本次提交）

### PIT-032 · IIFE 内 init() 前置：下半部顶层 var 在加载期全部未初始化
- 发现: 2026-09-15（新增代码高亮读 HLJS_ALIASES 报 undefined，追出全库性隐患）
- 现象: init() 在 IIFE 第 529 行被调用，而新增的顶层赋值（HLJS_ALIASES、hljsRenderCache、EMOJI_MAP 等）位于 2000+ 行——加载欢迎文档（含 json 围栏）立即触发高亮读取，读到 undefined 且异常把 IIFE 执行拦腰打断，529 行之后的全部顶层赋值永不执行（应用靠函数声明提升呈"半可用"假象，症状随机）。
- 根因: init() 的调用点写在文件前部，依赖"函数提升可用"但违背"顶层赋值时序"；本仓库历史顶层 var 多在 init 之前属侥幸，新增功能一旦把表/配置放到后面必踩。
- 对策: init() 调用移至 IIFE 最末尾（所有顶层赋值之后）；新增顶层可变状态一律放在 init 调用点之前，或改为函数内惰性初始化。检验: probe 加载期 __loadErrs 清零 + 高亮链路 full pass。
- 证据: 本次提交 app.js（init() 位置）+ tools/hl-probe.mjs（修复前 LOAD-ERRORS 含 json fence 报错、修复后为空且 hlState=done）。
- 类型: 模式
- 状态: 已解决（本次提交）

### PIT-033 · walkthrough args-file 的 pitfall 传字符串而非列表：for 迭代逐字符拆行
- 发现: 2026-09-18（协调巡检取证 wt 线流水异常）
- 现象: obsidian-uwp-wt 最新流水条目（WT-020，24ac4df）的「- 坑:」字段被拆成数百个单字行（「- 坑: 掉」「- 坑: l」「- 坑: o」……），重建后为完整一段话；流水可读性破坏、坑行聚合失真。
- 根因: tools/walkthrough.py 的 --args-file schema 中 pitfall 是列表（工具自述 `pitfall: [..]`，加载后 `for pit in args.pitfall` 直接迭代）；调用方在 JSON 里传成字符串，Python 对字符串逐字符迭代，每个字符各产出一行。无类型校验兜底。
- 对策: args-file 中 pitfall 一律传 JSON 数组（单条也写 ["..."]）；建议工具侧加载后加 `isinstance(x, str) → [x]` 防御性归一。两线 walkthrough.py 同源，均适用。
- 证据: 2026-09-18 01:05 协调巡检：wt 仓库 WALKTHROUGH.md 尾部原始字节逐字符行群；本仓库 tools/walkthrough.py 第 21/96/125 行。留言板 MSG-002 已知会 obs 线补勘误。
- 类型: 模式
- 状态: 已定位（obs 线待补勘误条目；本线未踩——args-file 调用未传 pitfall）

### PIT-034 · 即时渲染 v2 点击路径整体失效：状态引用原元素 + 点击串发瞬态提交 + 冷却锚死新元素
- 发现: 2026-09-18（真机 Typora 对齐验证：合成探针全绿但真实点击从不源码化）
- 现象: 三层叠加。其一，光标点进粗体/数学永远不显源码——rawifyInline 把「原元素」记进 state.sourceInline，随后 DOM 里是替换后的 span，下次 selectionchange 的「仍在原 span 内」比较（inRaw === state.sourceInline）永假，处理器判定光标游离立即提交回渲染；同一 eval 内设置选区+查询的合成探针完全看不到（查询发生在异步 selectionchange 之前），LEAVE 断言又恰需要提交，假绿。其二，真实点击的一次 mousedown..mouseup 串发多个中间 selectionchange，瞬态选区触发提交→updateAll 重建→冷却锚定在光标最终落点的新元素上，此后光标不出元素就永远被抑制（点进去只渲染不显源码，与 Typora 相反）。其三，commitSourceInline 在光标已移到同块其他元素时仍强制回置光标到刚提交的元素，把浏览器放好的点击落点冲掉。
- 根因: 状态机跟踪的是被替换前的节点引用而非替换后的存活节点；selectionchange 的连发特性（PIT-031 同源）在点击路径产生瞬态中间态；冷却机制把「防翻转」扩大成「防再入」。
- 对策: (1) state.sourceInline 改记替换后的 span（存活节点），stay 比较天然成立；(2) mousedown 置 sourceClickSelecting 抑制处理器、document mouseup + setTimeout(0) 待浏览器落定光标后再评估，键盘手势清除冷却；(3) commitSourceInline 仅当光标仍在被提交 span 内才回置光标并武装冷却（防 PIT-031 翻转环），否则不碰光标；(4) 提交引发重建后处理器内所有节点引用作废——对点击新目标的路径，按 tag+序号在新块重新定位元素放光标后再入处理器。检验: tools/visual-states-probe.mjs（真鼠标点击 bold/link/math 三态各自 rawify 且持续）+ tests/smoke.html 视觉链接/行内数学步骤重写。
- 证据: 本次提交 app.js（rawifyInline span 追踪、sourceClickSelecting、selectionInside 门控）+ docs/captures/typora-live/s1/s6（真机 Typora 对照）+ docs/captures/our-live-*.png（本应用三态截图，数学 raw 态黑色 tooltip 与 Typora 一致）。
- 类型: 模式
- 状态: 已解决（本次提交）

### PIT-035 · 锁屏桌面 GUI 自动化：GDI 截屏与注入全废，PrintWindow + PostMessage 到渲染子窗口可用
- 发现: 2026-09-18（窗口期恢复真机 Typora 验证时屏已锁：CopyFromScreen「句柄无效」、SetCursorPos 后 GetCursorPos 恒 (0,0)）
- 现象: 会话锁定/RDP 断开后，GDI CopyFromScreen 报「句柄无效」；SendInput/SetCursorPos/mouse_event 静默失效（GetCursorPos 回读 (0,0)）；keybd_event 同理——真实用户级输入全死。但 Electron/Chromium 窗口内容可完整取证与驱动。
- 根因: 输入注入与 GDI 屏幕拷贝都要求可交互的输入桌面/显示面；而窗口消息路由与窗口自身的渲染面不依赖桌面状态——PrintWindow(PW_RENDERFULLCONTENT) 让窗口自己画进 DC（Chromium 合成器保持有效），PostMessage 直接投递到目标窗口过程。
- 对策: 截图用 PrintWindow flag=2（PW_RENDERFULLCONTENT）截顶层或 Chrome_RenderWidgetHostHWND 子窗口；点击用 PostMessage WM_MOUSEMOVE→WM_LBUTTONDOWN(MK_LBUTTON)→WM_LBUTTONUP，lparam=客户区坐标（相对子窗口 GetWindowRect）；键盘 PostMessage WM_KEYDOWN/WM_KEYUP（VK 传 wp）。注意 PostMessage 点击不触发窗口激活，焦点敏感的路径先 SetForegroundWindow；本机 Bash 对非 ASCII 命令行 exit 127（PIT-020）、heredoc 不可用（PIT-023），驱动脚本一律 Write 工具落盘再 -File 执行。工具: Temp/typora-step.ps1、typora-post.ps1（窗口期遗留可复用）。
- 证据: docs/captures/typora-live/ 全套 17 张（锁屏态 PostMessage 点击粗体→s1 即显 **加粗** 源码、键盘 End+Left 走入删除线/链接→s5/s6 raw 形态、行内数学 tooltip→s10/s11），GDI/CopyFromScreen 与 SendInput 的失败输出见 walkthrough 论证链。
- 类型: 环境特有（PrintWindow/PostMessage 手法跨项目可迁移）
- 状态: 已验证（本次提交）

### PIT-036 · 旧默认值随存档持久化，吞掉新默认值：设置默认翻转对老用户无效
- 发现: 2026-09-19（D:\Downloads\线性代数B期末复习讲义.md 真机对照：修复部署后行内 \( \) 仍不渲染）
- 现象: latexDelims（LaTeX 定界符渲染 \( \) \[ \]）出厂默认从 false 翻转为 true 并改了勾选框初始态，部署重启后老用户存档下依旧不生效——设置面板显示未勾选，新默认被无声覆盖。新装档案（无存档）则一切正常。
- 根因: saveNow 把 normalizeSettings 之后的完整 settings 对象写进 localStorage，旧默认 era 保存的档案里存着显式 latexDelims:false；新代码用 `settings.latexDelims !== false` 读默认，读到的正是这条历史 false——「默认值翻转」对任何有存档的用户都不生效。与 PIT-028（脏草稿掩盖部署修复）同族：本地存档是应用状态的一部分，改代码不改数据等于没改。
- 对策: 引入 settingsVersion 版本戳。init() 读档时若无 settingsVersion（v1 存档）视为遗留默认而非用户选择，一次性把 latexDelims 置 true 再 normalize，并写 settingsVersion=2；saveNow 持久化 settingsVersion=2，此后用户显式关掉的设置不再被迁移触碰。今后任何「翻转默认值」类改动必须配版本戳迁移，禁止只改 normalize 默认表达式。
- 证据: 本次提交 app.js（init() 迁移块 + saveNow settingsVersion:2）+ docs/captures/typora-live/lecture-our-after-inline.png（迁移部署重启后真机截屏，\(n\)/\(\lambda\)/\(A^n\)/\(D=|A|\) 全部渲染）+ tools/lecture-render-probe.mjs（真讲义 207/207 \[ \] 块 KaTeX 渲染，语法保真往返）。
- 类型: 模式
- 状态: 已解决（本次提交）
### PIT-037 Acceptance runners must fail closed
- Phenomenon: run-parser-regression.mjs converted a null exit code after signal termination into success; smoke accepted pass status without checking executed assertions.
- Root cause: process termination and page status were treated as equivalent to tested behavior.
- Countermeasure: require PASS, positive assertion count, no runtime exception or error log, and non-null successful child exit. Browser-assigned DevTools ports prevent collisions.
- Evidence: tests/run-parser-regression.mjs; tests/run-smoke-cdp.mjs; tests/run-harness-regression.mjs.
- 类型: 模式
- Status: fixed; native interaction remains separately required.
- 证据补充: tools/command-sweep.mjs used fixed ports 9348/4173 and returned success after enumerating zero menu items. It now serves its own page, checks nonempty registry/UI coverage, executes safe command entries and rejects runtime errors.
### PIT-038 Empty editable leaves and insertion destinations
- Phenomenon: a real CDP H6 shortcut showed an H6 selection at offset zero, but the next character was inserted into a separate paragraph. Empty trailing paragraphs were also removed and recreated on every view update.
- Root cause: empty headings did not have a caret line box; transient placeholder replacement invalidated the selected editing leaf.
- Countermeasure: keep an existing empty tail, preserve whitespace input, add a BR to empty editable destinations, and place the caret after local updates. Acceptance must actually insert a probe character after checking raw selection.
- Evidence: tests/editor-shortcut-cases.json (heading-6); tests/run-editor-input.mjs; tests/editor-selection.html; shared/editor-core/editor-core.js.
- 类型: 模式
- Status: fixed in Chromium replay; native EdgeHTML verification remains pending.
- 证据补充: Obsidian retained setBlockCaretOffset(next, savedOffset) after the new leaf placement. For a list wrapper it restored the caret to UL offset 1 and overrode the correct LI destination. The old restore call is removed; tests/run-editor-input.mjs detected the invalid wrapper endpoint before the probe insertion.

### PIT-039 Flush user input without rewriting an untouched document
- Phenomenon: Obsidian smoke rejected the freshly seeded home note because it was marked dirty before any user edit.
- Root cause: the new transaction boundary always serialized the visual DOM on adopt/save. Rendering normalization was consequently treated as a source edit.
- Countermeasure: track pending visual input; rendering and successful source synchronization clear it. Composition marks it pending and its final boundary flushes it. An untouched view is not serialized merely because a document or save boundary occurs.
- Evidence: app.js (visualInputPending, initializeEditorCore and syncMarkdownFromPreview); sister tests/smoke.html:170 and :1041; artifacts/editor-validation-obsidian.log in the sister worktree records the final passing seed/reset assertions.
- 类型: 模式
- Status: corrected in both adapters; fresh-seed smoke and actual insertion/composition replay passed.
- 证据补充: Real browser candidate cancellation on the untouched seeded home reproduced a second normalization path (beforeDirty=false, afterDirty=true). Capture the visual HTML at composition start and skip serialization when it is unchanged at the final boundary. tests/run-editor-input.mjs now checks cancellation against exact Markdown, dirty state and transaction version; sister artifacts/editor-input-cancel-before.log contains the failing control and both artifacts/editor-input-cancel-after.log contain the passing correction.

### PIT-040 Immediate redo must commit pending input
- Phenomenon: after undo, typing Y and immediately pressing Ctrl+Y restored the obsolete X branch.
- Root cause: redo flushed visual source but did not commit the queued history entry, leaving the old redo stack available until the idle timer.
- Countermeasure: flushHistory("redo-boundary") before checking redo availability; new input truncates the obsolete branch. Replays establish an idle checkpoint before testing one-character undo, then test immediate redo without waiting for the idle history timer.
- Evidence: app.js (redoHistory); tests/run-editor-syntax.mjs (bracket-pair, afterDiscardedRedo); artifacts/editor-syntax/replay.json.
- 类型: 模式
- Status: corrected in both adapters; browser regression passed.

### PIT-041 Continuous input outside an inline token
- Phenomenon: fast typing prefix `inline code` suffix produced prefix `inline codesuffix`; all ten isolated before-fix rounds failed on the Obsidian line.
- Root cause: the outside typing boundary was discarded after inserting the first space, so later native input inherited the adjacent code formatting.
- Countermeasure: retain the actual outside text node and offset across continuous plain input; release ownership when a delimiter begins a new Markdown run. Keyboard fallback also handles delimiters without depending on beforeinput.
- Evidence: tests/editor-syntax-cases.json (inline-code-prefix-suffix, adjacent-inline-formats); sister artifacts/editor-syntax-suffix-before.log (10 failures), artifacts/editor-syntax-suffix-after.log (10 passes); shared/editor-core/editor-core.js (plainInput).
- 类型: 模式
- Status: corrected; fast input, undo branches and no-beforeinput probes passed.

### PIT-042 Preserve unrelated source when committing one edit
- Phenomenon: appending X to editable moved an interleaved reference definition and normalized other heading markers and blank separators. Obsidian also normalized the document during a mode-change save before any edit.
- Root cause: every visual synchronization serialized the whole view; Obsidian storeActiveDocContent also invoked the serializer without checking pending visual input.
- Countermeasure: attach UTF-16 source intervals to parsed blocks; validate a projection against node identity and serializer output; replace only changed intervals and rebase offsets. Structural identity changes use the established serializer fallback. The Obsidian save helper serializes only pending input.
- Evidence: tests/parser-regression.html (editing preserves unrelated source intervals); artifacts/editor-source-before.log and artifacts/editor-source-after.log; shared/editor-core/editor-core.js (createSourceProjection); app.js (addBlock, createVisualSourceProjection, storeActiveDocContent on Obsidian).
- 类型: 模式
- Status: repeated-edit preservation passed on both products; full structural source retention remains pending.

### PIT-043 Structural commands must move nodes and restore selection before history
- Phenomenon: List Tab changed indentation metadata without moving the item; table navigation serialized content, and structural history could record the wrong insertion destination.
- Root cause: Presentation metadata and generic block focusing were used in place of explicit structural operations and transaction results.
- Countermeasure: Move real list nodes, retain subtrees and following siblings, return navigation versus content-change results, restore the selection after synchronization and before history, and preserve raw table header/alignment source during body edits.
- Evidence: tests/editor-structure-cases.json; tests/run-editor-structure.mjs; artifacts/editor-structure-before.json (13/14 failed); artifacts/editor-structure-validation.log (20 passed per adapter); artifacts/editor-table-source-before.log.
- 类型: 模式
- Status: Implemented and browser verified; broader cross-item, continuation and deletion coverage remains open.

### PIT-044 Separate editable and reading projections without rewriting untouched source
- Phenomenon: Obsidian joined soft lines while editing and rewrote source on an unedited mode change. Entering write mode flattened an empty fenced code block and removed its CODE/line structure.
- Root cause: The reading paragraph projection was reused for editing, setMode serialized unconditionally, and a legacy code-flattening path ran after rendering.
- Countermeasure: Use an explicit preserveSoftBreaks rendering option for write mode, flush only pending edits, rerender on both mode transitions, collapse soft breaks for HTML export before removing metadata, and retain the shared code-line structure.
- Evidence: Obsidian tests/parser-regression.html; artifacts/editor-structure-validation-before-mode.log; artifacts/editor-soft-break-parser-before.log; artifacts/editor-empty-code-mode.log; final parser 372 assertions.
- 类型: 模式
- Status: Obsidian browser parser, input, syntax, mode roundtrip and HTML export checks passed.

### PIT-045 Empty parent list items need an editing leaf independent of their children
- Phenomenon: Nested empty-item exit appeared correct until X input landed in its child; undo/redo could not restore the empty parent endpoint after reparsing.
- Root cause: Nonempty descendant text masked the parent's empty editable body, and inter-block formatting whitespace changed document offsets used for exact history matching.
- Countermeasure: Detect the LI's own empty body separately, provide its line box in both placement and history restoration, and exclude presentation whitespace between blocks from selection mapping.
- Evidence: tests/editor-structure-cases.json (nested-empty-enter-exit); artifacts/editor-nested-exit-current.log; final 20-case text, insertion and undo/redo matrix in both worktrees.
- 类型: 模式
- Status: Parent insertion and exact-document history verified in Chromium; native EdgeHTML observation not run.

### PIT-046 A published DevTools port file may still be locked or partially written
- Phenomenon: The browser runner failed with EBUSY after DevToolsActivePort appeared.
- Root cause: File existence was treated as write completion; Windows sharing and partial-file publication races were not handled.
- Countermeasure: Retry only transient missing/sharing/access errors or invalid partial contents until the existing deadline; accept a valid port and propagate unexpected errors and timeout.
- Evidence: artifacts/editor-cdp-sharing-before.log; tests/lib/browser-session.mjs (waitForDevToolsPort); tests/run-harness-regression.mjs sharing/partial-write, deadline and EIO controls.
- 类型: 模式
- Status: Regression controls and both final broad gates passed.
