# Walkthrough

> Changes and reasoning are recorded per completed batch.
> The helper generates UTC timestamps with seconds and records the local offset.
> Existing entries are retained as historical records.

## Entries
### WT-001 · 2026-09-11T20:37:46Z · [回填] 项目历史三阶段回填：UWP 基线、解析器往返冲刺、Typora 范式重建
- agent: ZCode
- local: 2026-09-12 04:37:46 +0800
- retro: yes（历史回填，时间戳为补录时刻）
- commits: f587a7e..50d0985 (113 commits)
- done: 阶段1(07-01~07-05): f587a7e 建立 UWP Markdown 编辑器交接基线, 随后 UWP 集成冲刺(剪贴板桥/分享目标/挂起落盘/MRU)与自研解析器往返冲刺(约40条回归修复, 配 tests/run-parser-regression.mjs 门禁)。阶段2(09-05~09-09): UI 皮肤(5e682c0)+EdgeHTML 布局加固(24866e8/4b9b880/21e4d72)+打字机/自动转换等写作层。阶段3(09-11~09-12): 按 Typora 1.14.9 真机范式重建 chrome(790f533), 内置 KaTeX(16165b7)与 mermaid(af94e52), 菜单中文化+源码模式+偏好面板(ba007d5), parity 矩阵(5e89d30)与 CDP 命令扫掠门禁(50d0985)。
- 坑: 全部历史踩坑已结构化回填至 docs/pitfalls.md (PIT-001~PIT-020), 含 EdgeHTML 塌缩/grid 1fr/资源缓存钉死/幽灵菜单项/ARM64 工具链/本机 Bash 非 ASCII 127 等
- next: 此后每个工作窗口结束前用本工具追加一条记录, 坑增量进 docs/pitfalls.md

### WT-002 · 2026-09-11T20:40:26Z · 搭建 walkthrough 体系：流水+坑台账+管理器+晚间自动化
- agent: ZCode
- local: 2026-09-12 04:40:26 +0800
- done: 按用户要求建立 agent 工作记录体系。1) tools/walkthrough.py: append-only 流水管理器, 时间戳一律机器时钟 UTC 含秒, 支持 add(含 --args-file UTF-8 JSON 通道)/latest/pitfalls/verify 四个子命令; 2) WALKTHROUGH.md 流水创建并回填 WT-001 历史三阶段总览(113 commits); 3) docs/pitfalls.md 坑台账回填 PIT-001~PIT-020 全部带证据(commit hash/文档行号), 含 EdgeHTML 布局五坑/资源缓存/幽灵菜单/ARM64/本机 Bash 非 ASCII 127; 4) AGENTS.md 写入强制 Walkthrough 协议与 EdgeHTML 红线, 让所有后续会话自恢复; 5) 计划任务: 每晚 23:00 自动记录+汇总。过程中实测发现并登记 PIT-020(Bash 非 ASCII 命令行必 127), 据此给工具加了 args-file 通道。
- 坑: PIT-020: 本机 Bash 对含非 ASCII 的命令行一律 exit 127(harness 快照编码问题), 中文参数必须走文件通道, 自动化 prompt 已按此设计
- 坑: Edit 工具替换 docstring 时吞掉收尾三引号导致 SyntaxError, 说明精确匹配替换要含结尾定界符
- next: 今晚 23:00 起自动化接管记录; 下个窗口先验证 cron 触发后 args-file 写入是否顺畅

### WT-003 · 2026-09-11T21:01:27Z · 补录窗口内增量提交 3a75f5e（缩进命令+自动保存偏好+parity 矩阵），确认仍有未提交 WIP
- agent: ZCode
- local: 2026-09-12 05:01:27 +0800
- commits: 3a75f5e
- done: 3a75f5e 于 04:35:26 +0800 落库, 在 WT-002 记录(04:40)前 5 分钟且未被 WT-001/002 覆盖, 本条补录: 段落菜单 indent/outdent 命令接线, 自动保存(scheduleSave)偏好开关, docs/typora-parity.md 对应行更新, 并以 tools/nativize-6-indent-autosave.py 固化。另确认工作区仍有未提交 WIP(app.js 约 233 行变更, index.html +10), 归属当前开发会话, 留待后续轮次跟踪其提交落地。本轮无新坑。
- next: 后续 20 分钟轮次跟踪未提交 WIP 的提交与新增提交; 坑台账暂无增量

### WT-004 · 2026-09-11T21:21:55Z · WIP 扩至 styles.css：开发会话正以页内对话框替代被 WebView 吞掉的原生 confirm/prompt，登记 PIT-021
- agent: ZCode
- local: 2026-09-12 05:21:55 +0800
- done: 自 WT-003(21:01Z) 无新提交(HEAD 仍 3a75f5e), 但开发会话 WIP 实质增长: app.js 变更 233->319 行, styles.css 新增 +61 行(.dialog-panel/.dialog-message/.dialog-input-wrap/.dialog-actions), index.html +10(#dialogModal)。内容为页内 confirm/prompt 对话框, 替代被 EdgeHTML WebView 抑制的原生脚本对话框(曾致 新建/打开/重置 未保存确认静默失效)。已登记 PIT-021(状态=处理中, 待提交后补 hash)。
- 坑: PIT-021: UWP WebView 吞掉原生脚本对话框(window.confirm/prompt 无表现), 新建/打开/重置确认静默失效; 页内对话框替代中, 证据=工作区 diff(app.js 注释/index.html #dialogModal/styles.css .dialog-panel)
- next: 跟踪对话框实现提交落地; 落地后给 PIT-021 加证据补充行附 commit hash

### WT-005 · 2026-09-11T21:41:23Z · 页内对话框替代落地（6a40380/f1bdc13），PIT-021 转已解决；工作区清空，walkthrough 体系文件随提交入库
- agent: ZCode
- local: 2026-09-12 05:41:23 +0800
- commits: 6a40380, f1bdc13
- done: 6a40380 落地页内对话框替换 window.confirm/prompt（app.js 319 行变更、index.html #dialogModal、styles.css .dialog-panel 系列、tests\smoke.html 断言），并将 walkthrough 体系文件（AGENTS.md/WALKTHROUGH.md/docs\pitfalls.md/tools\walkthrough.py）一并入库；f1bdc13 补 showPromptDialog/confirmDialog 辅助函数并清理临时脚本 tools\commit-dialogs.bat。工作区现全清（git status 干净）。PIT-021 已按纪律加证据补充行附双 hash，索引状态转已解决。
- next: 下轮起常规增量跟踪；若开发会话继续，注意新 WIP 的归属与提交节奏

### WT-006 · 2026-09-11T22:01:25Z · 4cb95b8 上/下标语法偏好回归用例，顺带入库 WT-005 与 PIT-021 补充；新出现未提交 capture-typora-prefs.ps1
- agent: ZCode
- local: 2026-09-12 06:01:25 +0800
- commits: 4cb95b8
- done: tests/parser-regression.html 新增上标 ^..^ 与下标 ~..~ 语法偏好(默认关+可往返)回归用例, 对应 parity 矩阵两行。经 diff 核对, 该提交同时收录了我方 05:41 的流水块 WT-005 与 docs/pitfalls.md 的 PIT-021 证据补充行及索引状态更新, 无违反只增不改。另出现未跟踪 tools/capture-typora-prefs.ps1: Win32 自动化(SetForegroundWindow/keybd_event/PrintWindow)驱动 Typora 偏好设置界面并截屏到 docs/captures/typora-prefs.png, 属参考研究工具, 留待其提交落地。
- next: 跟踪 capture-typora-prefs.ps1 及 docs/captures/ 产物的提交; 常规增量监控继续

### WT-007 · 2026-09-11T22:20:41Z · 27c601e 偏好面板重构为 Typora 式左导航分节，capture 脚本入库；UWP 宿主 MainPage.xaml.cs 出现新 WIP
- agent: ZCode
- local: 2026-09-12 06:20:41 +0800
- commits: 27c601e
- done: 偏好面板重构: index.html(+124)/styles.css(+78)/app.js(+11), 采用 Typora 式左侧导航+分节布局(对应 05:5x 用 capture-typora-prefs.ps1 截取的 Typora 偏好界面参考)。tools/capture-typora-prefs.ps1(+76) 随本提交入库, 即 WT-006 留观项; 该提交同时收录我方 WT-006 流水块(+7)。新 WIP: uwp/MarkdownStudio.Uwp/MainPage.xaml.cs +27 行未提交, 为宿主侧配套改动, 归属当前开发会话。
- next: 跟踪 MainPage.xaml.cs WIP 的提交落地; 常规增量监控继续

### WT-008 · 2026-09-11T22:41:09Z · 粘贴为纯文本走 UWP 原生桥（f81305d）+ 修 WinRT API 名（c996722，登记 PIT-022）；Web 侧再出新 WIP
- agent: ZCode
- local: 2026-09-12 06:41:09 +0800
- commits: f81305d, c996722
- done: f81305d: 粘贴为纯文本改为经 WebView 桥读原生剪贴板(app.js +17, uwp MainPage.xaml.cs +27 GetTextAsync 桥, tools/nativize-7-pastecommand.py +52 固化), 并收录我方 WT-007 流水块。c996722: 修 Windows.Data.Json 投影 API 名, MainPage.xaml.cs 三处 JsonValue.CreateString -> CreateStringValue。已登记 PIT-022(模式类: 跨桥投影 API 名称在宿主语言下不同, 错误延迟到宿主编译期)。新 WIP: app.js(+20/-7)/styles.css(+90) 未提交, 归属开发会话。
- 坑: PIT-022: UWP 桥 C# 侧 WinRT 投影 API 名称写错(JsonValue.CreateString 不存在, 应为 CreateStringValue), 编辑器侧不可见、宿主编译期才暴露; 已修 c996722, 证据即该 diff
- next: 跟踪 Web 侧新 WIP(styles.css +90)的提交; PIT-022 已闭环无需后续

### WT-009 · 2026-09-11T23:01:43Z · 无新提交；开发 WIP 主题体系改名 light/dark 到 github/night 并新增 Newsprint/Pixyll（含旧值归一化）
- agent: ZCode
- local: 2026-09-12 07:01:43 +0800
- done: 自 WT-008 无新提交(HEAD 仍 c996722), 开发 WIP 实质推进: 主题 ID 改名 light->github / dark->night, 新增 newsprint/pixyll(THEME_IDS 四主题, 对齐 Typora 官方主题名, parity 矩阵此前两项待定); normalizeStoredTheme 对旧存档与备份导入做归一化映射、非法值回退 github, 迁移风险已主动规避; tests/smoke.html 断言同步更新; styles.css +90(新主题样式), index.html 主题按钮组扩展。新未跟踪调试脚本 tools/dbg-checkbox.mjs 与 tools/dbg-errors.mjs(临时 CDP 探针, 硬编码端口, 按此前 commit-dialogs.bat 的惯例预计提交前清理)。另经 git diff 核对, 工作树中 WALKTHROUGH.md(+8)/docs/pitfalls.md(+10) 的未提交内容即我方 WT-008 与 PIT-022, 无篡改。
- next: 跟踪主题改名提交落地; 留观 dbg 脚本是否按惯例在提交前清理

### WT-010 · 2026-09-11T23:21:02Z · 4b6607d 落地主题 ID 改名+粘贴纯文本桥接线；dbg 探针未清理而随提交入库（WT-009 留观反转）
- agent: ZCode
- local: 2026-09-12 07:21:02 +0800
- commits: 4b6607d
- done: 主题 ID light/dark->github/night 正式落地(含 normalizeStoredTheme 旧值归一化), styles.css +90 补四主题(github/night/newsprint/pixyll)样式, index.html 主题按钮组, tests/smoke.html 断言切换; 粘贴为纯文本经原生桥的接线随 app.js(+41 汇总)完成, uwp MainPage.xaml.cs ±4 微调。WT-009 留观项反转: tools/dbg-checkbox.mjs(+34)/dbg-errors.mjs(+28) 未按 commit-dialogs.bat 先例清理, 而是随本提交入库——硬编码 Chrome 路径与端口 9357/9359 的一次性 CDP 探针成为仓库成员, 留作卫生备注。我方 WT-008/009 流水块与 PIT-022 台账一并入库, 工作区现全清。
- next: 无悬挂留观项; 常规增量监控继续

### WT-011 · 2026-09-11T23:24:50Z · Typora 原生化第二轮：修复新建/打开被吞确认的根因，页内对话框，四主题，源代码模式，偏好设置面板重构
- agent: ZCode
- local: 2026-09-12 07:24:50 +0800
- commits: ba007d5,24866e8,16165b7,f1bdc13,f81305d,4b6607d
- done: 按用户反馈修复三件事。1) 新建/打开坏：根因是 EdgeHTML WebView 抑制原生 window.confirm/prompt，未保存确认静默失效并阻塞全部新建/打开/重置/拖放/最近文件流程；实现页内对话框系统(showDialog/showPromptDialog/confirmDialog, 保存/不保存/取消, Enter/Esc), 七个调用点全部改造为 promise 语义; UWP 桥新增 getClipboardText 让粘贴为纯文本在真机可用。2) split 改为 Typora 式源代码模式(全屏源码编辑), split 分屏与 Obsidian 皮肤迁往 ../uwp-obsidian 副项目。3) 菜单全部中文化并按 Typora 官方 zh-Hans 文案重排(文件/编辑/段落/格式/视图/主题/帮助), 新增 提升标题级别/降低标题级别/切换任务状态/增加缩进/减少缩进/公式块/内联公式/最近文件/刷新所有数学公式 命令。4) 偏好设置面板重构为 Typora 式左侧导航+分区内容(外观/编辑器/Markdown/保存), 全部开关接真实行为。5) 主题体系扩为 GitHub/Night/Newsprint/Pixyll 四套(后两套为 Typora 官方主题的配色移植)。6) 命令扫描门禁: 60 个菜单命令 51 执行 0 失败; 冒烟/解析回归/完整验证全绿, 六目标包+ZIP 重建。
- 坑: E
- 坑: d
- 坑: i
- 坑: t
- 坑:  
- 坑: 工
- 坑: 具
- 坑: 在
- 坑: 长
- 坑: 会
- 坑: 话
- 坑: 中
- 坑: 频
- 坑: 繁
- 坑: 报
- 坑: '
- 坑: 文
- 坑: 件
- 坑: 已
- 坑: 被
- 坑: 修
- 坑: 改
- 坑: '
- 坑: 需
- 坑: 重
- 坑: 读
- 坑: ;
- 坑:  
- 坑: B
- 坑: a
- 坑: s
- 坑: h
- 坑:  
- 坑: h
- 坑: e
- 坑: r
- 坑: e
- 坑: d
- 坑: o
- 坑: c
- 坑:  
- 坑: 在
- 坑: 本
- 坑: 会
- 坑: 话
- 坑: 对
- 坑: 含
- 坑: 反
- 坑: 斜
- 坑: 杠
- 坑: /
- 坑: 长
- 坑: 内
- 坑: 容
- 坑: 一
- 坑: 律
- 坑: 损
- 坑: 坏
- 坑: ,
- 坑:  
- 坑: 必
- 坑: 须
- 坑: 走
- 坑:  
- 坑: W
- 坑: r
- 坑: i
- 坑: t
- 坑: e
- 坑:  
- 坑: 工
- 坑: 具
- 坑: 写
- 坑:  
- 坑: .
- 坑: p
- 坑: y
- 坑: /
- 坑: .
- 坑: p
- 坑: s
- 坑: 1
- 坑:  
- 坑: 文
- 坑: 件
- 坑: 再
- 坑: 执
- 坑: 行
- next: 真机偏好设置面板与四个主题的最终视觉核对(截图通道在该会话间歇失效); mermaid 导出内联为后续可选

### WT-012 · 2026-09-11T23:41:41Z · 开发会话首条自主流水 WT-011 落库(99a5799)但坑字段逐字符乱码，重组登记 PIT-023；新 WIP app.js/MainPage.xaml.cs
- agent: ZCode
- local: 2026-09-12 07:41:41 +0800
- commits: 99a5799
- done: 开发会话按 AGENTS.md 协议自主追加 WT-011(nativize 窗口总结: 页内对话框根因修复/源代码模式替代 split/菜单中文化/偏好面板左导航/四主题/命令扫描 51 命令 0 失败/六目标包全绿), 但其 --pitfall 中文长文本被逐字符拆为约 90 行'- 坑: X'(与 PIT-020 同族编码问题)。按只增不改保留乱码原文, 可读内容重组登记 PIT-023(Edit 陈旧告警 + Bash heredoc 损坏, 环境特有)。WT-011 的 next 留有'真机偏好/四主题视觉核对(截图通道间歇失效)'待办, 归开发会话。新 WIP: app.js(+20/-1)/MainPage.xaml.cs(+23) 未提交。
- 坑: PIT-023: 长会话工具链失效(Edit 陈旧告警/Bash heredoc 损坏), 实例即 WT-011 坑字段逐字符乱码; 内容已重组入台账, 原文保留不改
- next: 跟踪 app.js/MainPage.xaml.cs 新 WIP 提交; 视觉核对为开发会话自留待办, 我方不代做

### WT-013 · 2026-09-12T00:01:10Z · F11 全屏走 UWP 桥落地（dde965a，parity 全屏转已实现）+ 清理一次性 dbg 探针（b360bb7）
- agent: ZCode
- local: 2026-09-12 08:01:10 +0800
- commits: dde965a, b360bb7
- done: dde965a: 全屏经 UWP 桥接通(app.js +20, uwp MainPage.xaml.cs +23), docs/typora-parity.md 全屏项由'待桥接'转为已实现, 并收录我方 WT-012 流水块与 PIT-023 台账条目。b360bb7: 删除 tools/dbg-checkbox.mjs 与 tools/dbg-errors.mjs, WT-010 的卫生备注闭环——两枚一次性 CDP 探针在库存活约 40 分钟(07:16 入库, 07:55 移除)。工作区全清, 无新坑。
- next: 常规增量监控; 本工作窗口 09:00 结束, 若后续无新提交则本轮窗口收尾

### WT-014 · 2026-09-12T16:01:38Z · 开发会话回归：nativize-8 偏好扩充（代码块行号+默认缩进）WIP，新增真机部署脚本 deploy-www.py，资源令牌已 bump
- agent: ZCode
- local: 2026-09-13 00:01:38 +0800
- done: 自 WT-013 无新提交, 但开发会话回归并产生新 WIP: 未跟踪 tools/nativize-8-moreprefs.py(第 8 轮原生化: 代码块行号 显示/隐藏 + 默认缩进 偏好, app.js +18/index.html +21 配套设置行); 未跟踪 tools/deploy-www.py(把 index.html/app.js/styles.css 拷入已部署 AppX 的 www/ 并重启应用, index.html 落为 main.html, 与 PIT-012 重定向机制一致, 是真机联调辅助); index.html 资源令牌 bump 至 20260912-math1 且 tools/math-probe.mjs +4, 暗示数学渲染相关调整同步进行。均未提交, 归属开发会话。
- next: 跟踪 nativize-8、令牌 bump 与 math-probe 变更的提交落地; deploy-www.py 待其入库

### WT-015 · 2026-09-12T16:21:48Z · 16e7668 落地代码块行号+默认缩进偏好，deploy-www.py 与 math-probe 一并入库；nativize 第 9/10 轮（自动配对+缩进 CSS）WIP 进行中
- agent: ZCode
- local: 2026-09-13 00:21:48 +0800
- commits: 16e7668
- done: 16e7668 一次性闭环 WT-014 全部留观项: 代码块行号开关与默认缩进偏好落地(nativize-8-moreprefs.py +96, Typora 编辑器 parity), tools/deploy-www.py(+20) 真机部署辅助入库, tools/math-probe.mjs(+4) 一并入库, 并收录我方 WT-014 流水块(+13)。新 WIP: 未跟踪 tools/nativize-9-autopair.py 与 tools/nativize-10-indent-css.py, 配套 app.js +53/index.html +21/styles.css +10, 推断为输入自动配对(括号/引号)与缩进 CSS 化, 进行中。
- next: 跟踪 nativize-9/10 提交; 自动配对属 PIT-005 同族输入转换, 已在台账无需新动作, 落地时留意冒烟覆盖

### WT-016 · 2026-09-12T16:41:04Z · 8ccd41d 落地列表标记/源码自动配对/首行缩进三项偏好（nativize-9/10），工作区全清
- agent: ZCode
- local: 2026-09-13 00:41:04 +0800
- commits: 8ccd41d
- done: nativize-9-autopair.py(+127, 源码模式输入自动配对)与 nativize-10-indent-css.py(+22, 首行缩进 CSS 化)随 8ccd41d 落地, 新增三项 Typora 编辑器 parity 偏好: 列表标记选择、源码自动配对、首行缩进(app.js +53/index.html +21/styles.css +10); 收录我方 WT-015 流水块(+7)。工作区全清。WT-015 的 next 提示仍有效: 自动配对属 PIT-005 同族, 后续观察冒烟是否有配对误触发用例, 无需我方动作。
- next: 常规增量监控

### WT-017 · 2026-09-12T17:22:32Z · 开发会话调试 LaTeX 渲染（dbg-latex.mjs+latex-test.md），deploy-www.py 强化为每次部署重写 ?v= 令牌（PIT-012 补证据）
- agent: ZCode
- local: 2026-09-13 01:22:32 +0800
- done: 无新提交, 开发 WIP: 新增未跟踪 tools/dbg-latex.mjs(一次性 CDP 探针, 把 docs/captures/latex-test.md 灌入编辑器调试 LaTeX 渲染, 与此前 ?v=20260912-math1 令牌 bump 及 math-probe 改动同线)与 docs/captures/(latex-test.md); tools/deploy-www.py 改进: 每次部署用 deploy+epoch 正则重写已部署 main.html 的全部 ?v= 令牌, docstring 显式引用 PIT-012(真机联调复踩缓存钉死)。已给 PIT-012 追加证据补充行, 提交后补 hash。
- 坑: PIT-012 证据补充: 提交级 ?v= bump 在重复部署间令牌复用仍会钉死缓存, deploy 脚本已机制化为每部署重写(工作区 diff 为证, 待提交补 hash)
- next: 跟踪 LaTeX 调试与 deploy-www.py 的提交; dbg-latex.mjs 按惯例预计提交前清理, 留观

### WT-018 · 2026-09-12T17:42:13Z · app.js 注入 KaTeX 样式表 TEMP DIAGNOSTIC 探针（EdgeHTML 视角查 sheet/rules/font-face/CORS），LaTeX 渲染排查进行中
- agent: ZCode
- local: 2026-09-13 01:42:13 +0800
- done: 无新提交。开发会话在 app.js 注入 +48 行 TEMP DIAGNOSTIC 块: 枚举 document.styleSheets 定位 katex 样式表, 统计 cssRules 数量与 @font-face/@media 规则, 捕获 CORS 异常, 报告 katex.version 并做测试渲染——推断在排查 EdgeHTML 下 KaTeX 字体/样式加载问题, 与 dbg-latex.mjs、docs/captures/latex-test.md、math 令牌 bump 同一调查线。deploy-www.py 改动微增至 +35/-4。我方 WT-016/017 流水块与 PIT-012 证据补充行仍未入库(随开发会话下次提交)。诊断结论未出, 暂不登记新 PIT。
- next: 待诊断收敛跟踪修复提交; 若坐实 EdgeHTML KaTeX 字体/样式加载坑, 凭修复 commit 证据登记新 PIT

### WT-019 · 2026-09-12T18:02:16Z · 77b8ee9 收尾打包：app.js 诊断块加后即撤（无产品净变更），deploy-www.py 强化与 LaTeX 调试产物入库；PIT-012 补 hash
- agent: ZCode
- local: 2026-09-13 02:02:16 +0800
- commits: 77b8ee9
- done: 77b8ee9 为开发会话收尾提交: app.js 的 TEMP DIAGNOSTIC 块加后即撤(回到 HEAD, 无产品代码净变更), index.html 仅资源令牌 bump(20260912-math1 -> typora13); 入库 tools/deploy-www.py 的 PIT-012 强化(每部署重写 ?v= 令牌, 台账证据补充行已补 hash)、docs/captures/latex-test.md(+83)与 tools/dbg-latex.mjs(+51, 延续 dbg-checkbox/dbg-errors 先入库后清理的节奏)。KaTeX/EdgeHTML 排查未产生产品修复——推断问题定位为部署缓存(PIT-012)而非字体加载, 或排查暂告段落。我方 WT-017/018 流水块与 PIT-012 两条补充一并入库, 工作区全清。
- next: KaTeX 排查若重启, 凭修复 commit 证据登记新 PIT; 常规增量监控

### WT-020 · 2026-09-13T12:47:48Z · 修复行内公式占位符泄漏（U+FFFD 令牌烙进 KaTeX 源）+ outline 跳转不滚动预览 + 引用内单行 $$ 不成块；宿主导航加 version.txt 查询串根治 index.html 缓存钉死；真机全流程验证通过
- agent: ZCode
- local: 2026-09-13 20:47:48 +0800
- done: 三处产品修复: (1) app.js renderInline 重构——行内数学改为在 escapeHtml 之前从原始源码提取（新 holdCodeSpansAndMath 单遍扫描: 反引号码-span 优先、转义$保持字面、$...$ 原文进 data-md-inline-math），旧管线先 escapeHtml 再折叠 markdown 转义，把双反斜杠与反斜杠逗号变成 hold() 占位符 NUL-索引-NUL 泄进 KaTeX（EdgeHTML 渲染为 U+FFFD+数字+U+FFFD，即用户截图里的黑色菱形问号）；(2) focusLine 增加 scrollPreviewToActiveBlock——outline/blocks/refs 跳转在 write/read 模式滚动预览到目标块（此前只移隐藏 textarea 光标，点 outline 不滚动）；(3) renderQuoteBlocks 补单行双美元分支，引用内 display math 正确成块。宿主 MainPage.xaml.cs BuildEditorUri 读 www/version.txt 以 index.html?v=stamp 导航（PIT-027 根修）；deploy-www.py 写 version.txt。测试: parser-regression 新增 raw TeX in inline math 步（断言 attr 无 NUL/FFFD/amp、双反斜杠与细间距保留、KaTeX 节点存在），回归/冒烟/命令清点全绿，六目标打包门禁后台复跑。真机验证: 丢弃 localStorage 旧脏草稿（PIT-028）并重载磁盘文件后，aligned 二项式/麦克斯韦方程组按行堆叠对齐、引用内 F=ma 居中显示、boxed 高斯积分带框渲染、脚注/表格公式全对——Typora 级效果。另修复用户文档 sample.md 既有损坏行（blockquote 内 F=maF=ma 改回 $$F=ma$$ 块）。临时工具 tools/math-align-probe.mjs（CDP 复现管）入库待后续清理。
- 坑: PIT-027 新登记: ms-appx-web 缓存钉死 index.html 本体, 子资源 stamp 不够, 宿主导航必须带 version.txt 查询串
- 坑: PIT-028 新登记: localStorage 自动保存脏草稿掩盖已部署修复, 渲染类验证必须从磁盘重载并丢弃草稿
- 坑: PIT-029 新登记: 截图展示栅格与脚本物理坐标 1.32 倍比例错位; UIA InvokePattern 对 EdgeHTML 静默无效须用真实鼠标事件
- 坑: PIT-012 证据补充: stamp 只保护子资源, index.html 自身仍被钉死, 根修指向 PIT-027
- next: 最终六目标打包门禁后台运行中, 通过后统一提交; math-align-probe.mjs 可在下次清理窗口移除

### WT-021 · 2026-09-13T16:41:43Z · 开发会话白天 9 提交收束（7e07f5b..f665c08），其自主流水 WT-020 与 PIT-024~029 均合规入账；预告的统一提交已落地，树全清
- agent: ZCode
- local: 2026-09-14 00:41:43 +0800
- commits: f665c08
- done: 自我方 WT-019(09-12T18:02Z)后, 开发会话于 09-13 白天完成 9 笔提交(15:31~20:50): KaTeX 字体 URL 修复/双入口部署/富文本粘贴公式往返/偏好导航对齐 Typora/显示数学样式与格式菜单 parity/临时脚本两轮清理, 并自主按协议写入合规的 WT-020(坑字段单行规范, PIT-020/023 的 args-file 教训已吸收), 登记 PIT-024~029 六条(已 grep 核对索引+条目齐全)。WT-020 预告的统一提交 f665c08 已于 20:50 落地, 现工作区全清, verify 通过(20 条)。其 WT-020 next 留观两项: 六目标打包门禁后台运行结果未见; tools/math-align-probe.mjs 待清理。
- next: 六目标门禁结果留观(若红, 归属开发会话 WIP); math-align-probe.mjs 清理留观; 常规增量监控

### WT-022 · 2026-09-13T17:01:11Z · 开发 WIP：偏好面板大规模扩容对齐 Typora 全量设置面（index.html +476），配 docs/captures/typora-prefs/ 清单
- agent: ZCode
- local: 2026-09-14 01:01:11 +0800
- done: 无新提交。开发会话新 WIP: index.html +427/-56 大规模扩容, 新增数十个设置控件(缩放/Unicode 标点/打字机/Smarty 引号与破折号/拼写语言/显示工具栏/显示面板/阅读 WPM/记录历史/主题四选/Pixyll 与 Newsprint 主题按钮等), 配套未跟踪目录 docs/captures/typora-prefs/(含 inventory.md, Typora 偏好页截图与清单), 推断为偏好设置面全量 parity 冲刺。app.js 接线尚未出现在 diff, 应在途。我方 WT-021 流水块未入库随行。
- next: 跟踪该批偏好的提交与配套 app.js 接线; 控件量大, 落地时留意 command-sweep 与冒烟门禁覆盖

### WT-023 · 2026-09-13T17:20:57Z · 偏好 parity 冲刺全面展开：app.js +775 接线与宿主 MainPage ±48 入场，未提交批量达 +1225/-87
- agent: ZCode
- local: 2026-09-14 01:20:57 +0800
- done: 无新提交。开发 WIP 自 WT-022 后实质扩张: app.js +775/-87(数十个新设置控件的接线与持久化, 对应 index.html 全量偏好面板), uwp MainPage.xaml.cs ±48(宿主侧配套, 推断为缩放/拼写语言等需桥接的偏好), 加上 index.html +476 与未跟踪 docs/captures/typora-prefs/, 未提交总量 +1225/-87, 为本体系建立以来最大单批 WIP。我方 WT-021/022 流水块未入库随行。
- next: 大批量在途, 下轮按提交落地记录; 留意 command-sweep/冒烟/六目标门禁在其收尾时运行

### WT-024 · 2026-09-13T17:40:56Z · 偏好 parity 批量继续扩张至 +1476（styles.css +104、parity 矩阵 +20、parser-regression +79 同批补用例），新探针 break-probe.mjs
- agent: ZCode
- local: 2026-09-14 01:40:56 +0800
- done: 无新提交。开发 WIP 再扩张: app.js +825, styles.css +104(新), docs/typora-parity.md +20(矩阵同步更新), tests/parser-regression.html +79(新语法偏好同批补回归用例, PIT-003 纪律在线), MainPage ±48, index.html +472, 总量 +1476/-91; 新增未跟踪探针 tools/break-probe.mjs(推断为换行/断行偏好联调用)。docs/captures/typora-prefs/ 仍随行。我方 WT-021/022/023 三块未入库。
- next: 批量在途, 待提交落地后按提交记录; 收尾留意 command-sweep/冒烟/六目标门禁

### WT-025 · 2026-09-13T18:38:32Z · 全量抄录 Typora 偏好设置七页：控件从 25 增至 76+（逐项可用），编辑器工具栏+自定义快捷键+导出 HTML无样式/Word 落地；两轮 review 子代理复查
- agent: ZCode
- local: 2026-09-14 02:38:32 +0800
- done: 用户批评此前抄 Typora 只抄了首屏未翻页。本轮用 computer-use UIA 树把真 Typora 偏好设置七个 tab（文件/编辑器/图像/Markdown/导出/外观/通用）整页控件逐项抓全，清单存档 docs/captures/typora-prefs/inventory.md。实现: index.html 偏好面板按 Typora 分区重写（76 个设置控件 + 工具栏）；app.js 新增 ~40 项设置及全部接线——文件页（启动选项/大纲折叠/默认扩展名接入另存为对话框/切换文件静默保存/记录历史/草稿重置/拖入行为 open vs 纯文本导入）；编辑器页（对齐缩进=Enter 自动续接列表引用、自动配对拆分为括号引号组与 Markdown 字符组含 $*_~、Emoji 自动补全 60+ 映射、复制 Markdown 源码、无选中复制剪切整行、LF/CRLF 单选、拼写语言）；图像页（本地/网络规则、./ 前缀、URL 转义→applyImageSrcRules 作用于 htmlToMarkdown）；Markdown 页（严格模式阻止冲突块转换、标题样式 setext 输出、自动链接开关、图表开关、GFM 警报框开关、智能标点三档+引号样式+破折号+Unicode 标点、代码块换行/Shift+Tab/围栏内 Tab 步进/默认语言/自动加语言时机、LaTeX \(\)\[\] 定界符、```math 公式块、physics 包宏、公式按文档自动编号(序列化剥离)、空格保留/合并、单换行渲染为换行(Typora 默认)、导出时换行）；导出页（导出 HTML 无样式、导出 Word .doc、默认导出文件夹经 C# inDocs 起始目录、导出后打开所在目录 revealLastExport 桥接）；外观页（字号自动/自定义、缩放 75-200%+重置+Ctrl 滑轮、阅读速度 WPM 接入状态栏时长、编辑器工具栏（22 个格式按钮接 dispatchCommand）、深色模式独立主题随系统切换）；通用页（自定义快捷键：快捷键面板每项可点击重绑、accelFromEvent 捕获、handleAppShortcut 优先匹配自定义映射；调试模式开关）。宿主 MainPage.xaml.cs 新增 saveExport/revealLastExport/getOsTheme 桥接与 SaveMarkdownAsync/PickSaveFileAsync 扩展参数。测试: parser-regression 新增 Typora parity settings 步（11 断言）+ 软换行/往返期望更新（单换行默认渲染为 br 是行为变更, 旧空格拼接断言同步修正）；run-validation 图片断言同步新调用形态。两轮 review 子代理: 第一轮判 fail（8 死控件/1 列表标记 bug/setext 多行 bug/6 项未登记缺失/文档虚报）——全部修复; 第二轮判 pass（唯一尾巴 defaultExt 只写不读也已补: 接入另存为对话框）。门禁: 回归+冒烟+命令清点(69 命令 0 失败)+六目标 MSBuild+打包全绿; 真机部署完成（version.txt 缓存击穿保证新链路生效）; 真机屏幕在复核前锁屏（RDP 休眠），按协议以 CDP 七页截图+0 缺失审计替代视觉取证。
- 坑: PIT-012 证据补充: version.txt 宿主查询串方案经真机+CDP 双向验证有效, deploy 后无需手动 bump
- 坑: 教训(未立PIT): 大规模脚本改文件时 rep 锚点参数名笔误(fileName/name)造成函数体引用断裂, node --check 无法发现(引用的是 window.name 全局), 冒烟在相关用例处才暴露——参数改名必须全文件检索函数体
- next: 真机解锁后可人工翻看七页面板; tools/prefs-shots.mjs 可随时重拍面板截图存档

### WT-026 · 2026-09-15T17:02:44Z · 偏好设置界面重做：全屏+可滚动+统一760px列宽+设置搜索+分区标题（修 EdgeHTML min() 与 grid 隐式行两个滚动杀手）；全库 min()/max() 清理
- agent: ZCode
- local: 2026-09-16 01:02:44 +0800
- done: 用户反馈设置界面不是全屏/各tab宽度不一/不能翻页/样式粗糙。根因(1) 面板 max-height/width 用 min(A, calc(B))——EdgeHTML 不支持该函数，声明整条丢弃→容器无高度上限→prefs-content 永不溢出→无法滚动，宽度塌成内容宽→各页宽度不一（PIT-010 同族再犯）；根因(2) 改 height:100% 后 .modal 是 display:grid，隐式行按内容自适应使百分比高度循环退化仍为 auto。修复: #settingsModal 改 display:block，.prefs-panel width/height 100% + overflow:hidden，prefs-content 显式 min-height:0 + overflow-y:auto，页面内容列统一 max-width 760px 居中；styles.css 全库把 14 处 min(A, calc(B)) 宽度改两段式（width 纯值 + max-width calc）、3 处 max-height 改纯 calc/vh（无兜底的才清，带纯值基线+@supports 增强的刻意模式保留）；settings-row 从 grid minmax/1fr 改 flexbox（AGENTS 禁 grid 1fr）。打磨: 左侧导航加设置搜索框（实时过滤当前页行/分区，切页自动清空，openSettings 聚焦搜索框）、导航项 accent 左条高亮、分区标题化（settings-hint 升级为粗体+分隔线）、行 hover、控件统一宽度、dialog/shortcuts 面板加宽、全局 button cursor+focus-visible 轮廓。取证: tools/prefs-scroll-probe.mjs CDP 度量 panel 904=视口、contentScroll 1889>client 904、scrollable:true，滚动到底截图 docs/captures/prefs/prefs-scroll-bottom.png。门禁: 冒烟+回归+六目标打包全绿；已部署真机。登记 PIT-030。
- 坑: PIT-030 新登记: min()/max() 函数与 grid 隐式行两个 EdgeHTML 陷阱叠加造成面板不可滚动/宽度漂移; 对策=纯值+calc 两段式、全屏容器用 block 布局
- next: 真机解锁后人工过一遍七页观感; 后续可给设置项加图标与键盘上下键导航

### WT-027 · 2026-09-15T17:05:52Z · 开发会话落地偏好面板重做（3720834，自主 WT-026/PIT-030）；台账索引表缺 PIT-024~030 七行，已补齐
- agent: ZCode
- local: 2026-09-16 01:05:52 +0800
- commits: 3720834
- done: 开发会话提交 3720834: 偏好面板全屏+可滚动+统一 760px 列宽+设置搜索+分区标题, 根因为 EdgeHTML min(A,calc(B)) 丢弃与 grid 隐式行两陷阱叠加, 全库清理 14 处 min() 与 3 处 max-height, 登记 PIT-030, CDP 探针取证+门禁全绿+真机已部署; 其 WT-026 合规且落库仅早于我本轮触发 4 秒, 增量已由其覆盖。台账审计发现: 开发会话此前登记 PIT-024~030 七条均只有条目无索引行(索引止于 PIT-023), 本轮按分工补齐七行(状态与类型逐条核自条目原文), 并实踩一次 PIT-020(grep 模式含中文致 Bash 127), 改用 Read 工具绕过。流水 verify 26 条通过。
- 坑: PIT-020 证据补充(我方复踩): 注册自动化/巡检类 agent 自己写 grep 模式时同样容易把中文塞进命令行, 需在工具与流程层面强制 args-file/Read 通道
- next: 其 next 留观: 真机解锁后人工过七页观感; 后续增量常规监控

### WT-028 · 2026-09-15T17:21:05Z · 4e9611a 入库 polish CDP 探针与三张界面取证截图，顺带收录我方台账索引补行
- agent: ZCode
- local: 2026-09-16 01:21:05 +0800
- commits: 4e9611a
- done: 4e9611a(01:05:42, 在我上轮检查后 3 分钟落库故未被 WT-027 覆盖): tools/polish-probe.mjs(+60, CDP 打磨取证探针), docs/captures/ 新增 polish-dialog.png/polish-shortcuts.png/polish-toolbar-dark.png 三张界面证据截图; 该提交同时收录了我方 01:0x 的台账维护改动(索引表补 PIT-024~030 七行 + PIT-020 证据补充行), 双方改动在库内已合流。工作区现仅剩我方 WT-027 流水块(+8)未入库, 随下次任意提交顺带入库。
- next: 常规增量监控

### WT-029 · 2026-09-15T17:41:28Z · 开发会话攻坚 Typora 招牌交互 live render（光标块显原始 MD、移开重渲染），app.js +191 在途
- agent: ZCode
- local: 2026-09-16 01:41:28 +0800
- done: 无新提交。新 WIP: Typora 式 live render——caret 所在块 rawifyBlock 显示原始 Markdown, handleSelectionChange 监听光标移开重渲染; 实现约束已内置: 仅纯文本块参与(表格/列表/代码/callout 保持结构化编辑, 光标进入不整块拍平), rawify 走 withPreviewEditingSuspended(PIT-006 红线遵守); 新增 settingsShowBlockSource 设置与两枚探针(live-render-probe 光标块原始态/source-collapse-probe 复现源码模式折叠问题), parser-regression +25 同批补用例, docs/captures/live-render.png 已取证。归开发会话, 大特性在途。
- next: live render 属高风险交互(塌缩/往返风险, 参 PIT-006/PIT-003), 落地时重点看回归矩阵与真机表现; 常规增量监控

### WT-030 · 2026-09-15T17:51:12Z · 修源码模式 EdgeHTML 塌缩（pane 失高）+ 实现 Typora 即时渲染（光标块显示 Markdown 源码，移开重渲染，可开关）
- agent: ZCode
- local: 2026-09-16 01:51:12 +0800
- done: 两项: (1) 源码模式再次塌缩——CDP 探针实测 pane/input 仅 115px（stage 836px）: source 模式把 .editor-stage 切成 display:block，.source-pane 失去 flex 高度参照，textarea height:100% 参照 auto 父级退化为内容高。修复: [data-mode=source] .source-pane 显式 height:100%，探针复测 pane/input 全高 836px。(2) 即时渲染（用户点名要的 Typora 招牌功能，此前被标 N/A）: 新增 state.sourceBlock/sourceBlockRange/sourceSwapping/sourceViewHoldUntil；document selectionchange 监听——光标塌缩进入段落/标题/公式块时（data-md-block-type 白名单，表格/列表/代码/警报框/引用保留结构化编辑器）该块就地替换为原始 Markdown 文本（.md-source-view 等宽 pre-wrap），离开块/失焦/切模式时把块 innerText 拼回 input.value 对应行区间并 updateAll 重渲染；raw 模式下输入走 spliceSourceBlockText 直拼源码（不全量重渲染）；光标偏移在块切换前后近似保持（caretTextOffsetIn/placeCaretAtTextOffset）。防冲突三闸: 非塌缩选区（拖选/双击/粘贴覆盖）不触发；粘贴包裹/任务勾选等合成操作设 450ms sourceViewHoldUntil 抑制窗口（否则插入的 <a> 被随后的源码化 innerHTML 重写抹掉——冒烟抓到）；setPreviewHtml/transition 对已分离的 sourceBlock 只丢弃不拼接（否则游离节点 innerText 污染文档）。偏好设置编辑器页新增开关 settingsShowBlockSource（默认开）。编辑器偏好页新增即时渲染分区。测试: parser-regression 新增 live render 步（塌缩进入→raw 显示、移开→重渲染）；冒烟两处回归被探针抓出并修复（表格 Tab、粘贴覆盖选区）；回归+冒烟+六目标打包门禁全绿，已部署真机。取证: docs/captures/live-render.png（标题块显示 # Head One 原文、其余渲染）+ tools/live-render-probe.mjs 与 source-collapse-probe.mjs。
- 坑: PIT-031 新登记: selectionchange 驱动的 UI 状态机三个坑——结构化块（表格/列表/代码）必须排除在塌缩光标源码化之外；合成编辑操作（粘贴包裹/勾选）留下的光标会触发误转换需 hold 窗口；updateAll 重建 DOM 后追踪的块节点会游离，拼接前必须 preview.contains 校验
- 坑: PIT-006 证据补充: source 模式塌缩是同族问题的新变体（block 化 stage 让 .source-pane 失去 flex 高度参照），修复为显式 height:100% 而非 withPreviewEditingSuspended
- next: 真机解锁后人工验证源码模式高度与即时渲染手感；后续可给 math 源码块加 Typora 同款实时预览 tooltip

### WT-031 · 2026-09-15T18:02:19Z · live render 落地（6228378，自主 WT-030/PIT-031）；第二次补登其漏掉的索引行（PIT-031）
- agent: ZCode
- local: 2026-09-16 02:02:19 +0800
- commits: 6228378
- done: 开发会话提交 6228378: 修复源码模式 pane 塌缩(block 化 stage 使 .source-pane 失 flex 高度参照, 显式 height:100% 修复)并实现 Typora 即时渲染——光标塌缩进入白名单块(paragraph/heading/math)就地显示原始 Markdown, 离开重渲染, 非塌缩选区不触发/合成操作 450ms hold 窗口/游离节点 contains 校验三闸; parser-regression 新增 live render 步, 门禁全绿, 真机已部署。其 WT-030 完整覆盖本次增量并登记 PIT-031。台账维护: PIT-031 又漏索引行(与 024~030 同款疏漏, 累计两批), 已补登; 补行时遇文件并发修改报错, 按纪律重读后成功。流水 verify 30 条通过。
- next: 真机人工验证源码模式高度与即时渲染手感(归开发会话); 观察其是否再漏索引行, 若成惯性可在 AGENTS.md 登记条目时强制自查清单; 常规增量监控

### WT-032 · 2026-09-16T15:21:36Z · 开发会话集成代码块语法高亮：vendor highlight.js + app.js +148/styles +73 在途，deploy 脚本已适配
- agent: ZCode
- local: 2026-09-16 23:21:36 +0800
- done: 无新提交。开发会话新 WIP: 代码围栏语法高亮——新增未跟踪 vendor/highlight/highlight.min.js(注释注明内容不随版本变化故不入版本化文件名, MSBuild vendor glob 与 deploy 双路径覆盖), tools/deploy-www.py +8 把该目录拷入 AppX; app.js +148(高亮管线)/styles.css +73(高亮主题)/tests/parser-regression.html +23(高亮往返用例); tools/hl-probe.mjs(C++ 围栏取证探针)。归开发会话, 在途。
- next: 高亮库为 vendored 第三方, 落地时留意门禁与包体积; 常规增量监控

### WT-033 · 2026-09-16T15:37:01Z · 代码围栏语法高亮落地：vendored highlight.js v9.18.5（ES5），C++/40+语言别名映射，主题感知配色，逐行拆分保留行号；顺带排掉 init() 前置引发的半库未初始化大雷（PIT-032）
- agent: ZCode
- local: 2026-09-16 23:37:01 +0800
- done: 用户要求 ```C++ 围栏用 C++ 高亮。实现: vendor/highlight/highlight.min.js（v9.18.5 IIFE/ES5，含 cpp/js/python 等 26+ 常用语言，73KB，EdgeHTML 兼容）；app.js 懒加载 ensureHljsReady（仿 mermaid 模式）+ HLJS_ALIASES 别名表（c++→cpp、c#→cs、js/py/ts/golang/rust/yaml/ps1 等 40+ 映射，语言未知时回落纯文本）+ splitHighlightedLines（把 hljs 输出按换行拆分并重新接续未闭合 span——多行注释/字符串跨行保持着色且行号结构不变）+ highlightCodeBlocksInPreview（updateAll 通道，data-hl-state 防重入，200 条渲染缓存，异常回落纯文本）；序列化 collectVisualCode 按 textContent 收集故往返不受影响；导出 HTML 附带浅色调色板；styles.css 增加 light/night 两套 hljs token 配色；deploy-www.py 显式拷贝 vendor（MSBuild 通配符本也覆盖）。测试: parser-regression 新增 code fence syntax highlighting 步（C++ 围栏 → data-hl-state=done、hljs-keyword=int、hljs-comment=greet、往返纯文本）。重大附带修复: 排查中探针发现 IIFE 加载即抛 'reading json'——init() 历史性地写在 IIFE 第 529 行，而欢迎文档自带 json 围栏，init→updateAll→高亮读取 2095 行才赋值的 HLJS_ALIASES 时 undefined，异常把 IIFE 拦腰打断，529 行之后所有顶层赋值（EMOJI_MAP、hljsRenderCache、prefsSearch 等）在加载期永不执行，应用呈函数提升维持的半可用假象。修复: init() 移至 IIFE 末尾；LOAD-ERRORS 清零。门禁: 回归+冒烟+命令清点(0失败)+六目标打包全绿，已部署真机（vendor 随部署拷贝）。
- 坑: PIT-032 新登记: IIFE 内 init() 前置使下半部顶层 var 在加载期全部未初始化, 症状为依赖这些变量的功能随机炸且呈半可用假象; 对策=init() 移至 IIFE 末尾, 新增顶层可变状态放 init 调用点之前
- 坑: PIT-012 证据补充: vendor 下非版本化文件（mermaid/highlight）内容不随部署变化, 懒加载 URL 不 bump 亦安全; 版本化只针对会变的 shell 资源
- next: 真机解锁后看 C++/JS/Python 围栏观感; 可考虑按语言懒加载 hljs 语言包进一步减体积

### WT-034 · 2026-09-16T15:42:27Z · 语法高亮落地（8736403，自主 WT-033/PIT-032）；第三次补登索引行后惯性坐实，AGENTS.md 登记流程加自查项
- agent: ZCode
- local: 2026-09-16 23:42:27 +0800
- commits: 8736403
- done: 开发会话提交 8736403: 代码围栏语法高亮落地——vendored highlight.js v9.18.5(ES5), 40+ 语言别名映射, 主题感知配色, 逐行拆分保留行号(跨行 span 重新接续), 懒加载仿 mermaid 模式; 门禁全绿+真机部署。附带排掉大雷: init() 写在 IIFE 第 529 行, 下半部 2000+ 行顶层赋值(HLJS_ALIASES/EMOJI_MAP 等)加载期全部未初始化, 应用靠函数提升呈半可用假象——init() 移至 IIFE 末尾修复, 登记 PIT-032。其 WT-033 完整覆盖增量。台账维护: PIT-032 第三次漏索引行(024~030/031/032 三批, 惯性坐实), 已补登; 并按 WT-031 预告在 AGENTS.md 登记流程第 3 条加入自查项(grep -c 索引行数应等于最大 PIT 编号)。
- next: 下轮起观察自查项是否被开发会话执行; 真机看 C++/JS/Python 围栏观感(归开发会话); 常规增量监控

### WT-035 · 2026-09-17T16:13:31Z · 协调轮：接管落地 WT-034 遗留未提交台账维护；流水/坑索引自查全绿；登记 project-status.md 滞后待办
- agent: ZCode-coord
- local: 2026-09-18 00:13:31 +0800
- commits: 9a5d99d
- done: 协调巡检轮(窗口内 00:11)。读流水 WT-032~034+坑索引: 索引自查 32=32 通过。发现 WT-034 台账维护(PIT-032 索引补登+AGENTS.md 登记流程第3条自查项+WT-034 条目)已完成但未提交; diff 逐文件核对与 WT-034 描述吻合, 产品代码自 8736403 后零漂移, 按轻量轮处理(免重跑全量门), walkthrough verify 通过(34 条 ID 连续时间单调), 遗留工作以 9a5d99d 落地。另发现 docs/project-status.md 标注 Date checked 2026-07-03, 相对九月增量(偏好面板重构/实时渲染/语法高亮)明显滞后, 未在本轮大改, 登记待办。EDITOR-SHARED-ENHANCEMENTS.md 为 typora 线技术共享文档, 非留言板, 无待处理事项。本轮无新坑。
- next: 下个开发窗口更新 docs/project-status.md 至当前形态(截至 8736403); 继续观察 AGENTS.md 索引自查项是否被开发会话执行(WT-034 遗留观察项); 常规增量监控

### WT-036 · 2026-09-17T16:32:25Z · 协调轮：建立 typora 线 × obsidian 线跨线协调体系（中立协调区+GUI 互斥锁+共享素材池）；受领夜班目标——全员干到 09:00，@coord 兼时间检查与监工
- agent: ZCode-coord
- local: 2026-09-18 00:32:25 +0800
- commits: 01755a6
- done: 用户指令: obsidian 主线 agent(工作区 obsidian-uwp-wt, Obsidian 复刻)与 typora agent(本仓库)都将用 computer-use 拉起对应参考应用, 指定 @coord 负责两线协调; 随后追加夜班目标: 所有 agent 干到早上 9 点, 每轮结束检查时间, 轮次落点越过 09:00 才停, @coord 兼时间检查与监工。落地: 新建中立协调区 C:/Users/ben_l/Documents/Coding/md-lines-coordination(独立 git, 01755a6), 五件套=COORDINATION.md(协议)/CLAIMS.md(GUI-LOCK 锁+线级登记+留言板)/captures/{typora,obsidian}/inventory.md(共享素材池)/PATROL.md(巡检日志)。核心机制: 两线共用同一桌面输入栈, 任何桌面级自动化(computer-use/窗口置前/键鼠/截屏脚本)前必须抢 GUI-LOCK, 全机同一时刻至多一个 GUI 会话; 抢锁 30 秒重读确认, 心跳 15 分钟, 落后 45 分钟仅 @coord 可判 stale 释放; 素材先查池再开应用; 不进对方仓库; 版本事实以可计算来源为准(取证: Typora 1.14.9 注册表 DisplayVersion, Obsidian 1.13.7.0 exe VersionInfo; Typora 安装根 version 文件 42.2.0 是内核组件版本勿混用)。本仓库 AGENTS.md 新增 跨线协调 节(本线每会话开工即见); obsidian 线无 AGENTS.md, 待用户在两线开工指令中转达一段指引。监工基线: 本仓库 9a5d99d/f4dde51 干净, obsidian 线最新 a83aed7(WT-018)且工作区有其自有 .codex-fence-* 临时目录(不碰)。此后进入夜班巡检循环: 每轮 时间检查+GUI 锁检查+两线流水尾部+门禁抽检+PATROL.md 追加。
- next: 夜班巡检循环至 09:00 后收尾(晨间汇总+最终登记); 观察两线是否遵守 GUI-LOCK 与素材池查池规则; 两线开工指引需用户转达(obsidian 线无 AGENTS.md, 指引文本已写入 CLAIMS.md MSG-001)

### WT-037 · 2026-09-17T16:44:16Z · 协调层建立跨线体系（WT-036 自录）；开发会话 live render 迭代 WIP（app.js +206/styles +37，typora-live 截图对标）
- agent: ZCode
- local: 2026-09-18 00:44:16 +0800
- commits: 1aae8b4
- done: 自 WT-035 后: 协调 agent 提交 1aae8b4 落地跨线协调体系(中立区 md-lines-coordination 独立仓库: COORDINATION.md 协议/CLAIMS.md GUI-LOCK+留言板/captures 素材池/PATROL.md 巡检日志), 本仓库 AGENTS.md 增跨线协调节, 夜班全员干到 09:00 由 @coord 兼时间检查; 其增量由其 WT-036 自录。开发会话 WIP 回归: app.js +206/styles.css +37/parser-regression ±17/live-render-probe ±11, docs/captures/live-render.png 更新+新目录 docs/captures/typora-live/, 推断为按 GUI-LOCK 协议拉真 Typora 对标打磨 live render(细节/观感迭代)。归开发会话, 在途。
- next: 夜班巡检循环由 @coord 主导(GUI 锁/时间), 我方继续记录职责; 跟踪 live render 迭代提交; 常规增量监控

### WT-038 · 2026-09-17T17:28:27Z · 协调巡检登记 PIT-033（args-file pitfall 传字符串致逐字符拆行, 即 WT-011 乱码根因, obs 线取证）；walkthrough.py 按建议加固
- agent: ZCode
- local: 2026-09-18 01:28:27 +0800
- commits: edacc2d
- done: 协调 agent 提交 edacc2d 登记 PIT-033: walkthrough args-file 的 pitfall 传 JSON 字符串而非列表时, for 迭代逐字符拆行——这就是本线 WT-011 与 obs 线 WT-020 流水乱码的精确根因; 取证自 obs 线(留言板 MSG-002 已知会), 本线未踩。登记完整(索引行+条目, 吸取教训)。按其建议给双线同源的 tools/walkthrough.py 加防御归一: args-file 加载后 isinstance(str) 则包成单元素列表。live render 迭代 WIP 继续(app.js +240, probe 重构 +25), 仍无新提交。
- next: 工具加固待随下次提交入库; obs 线勘误条目(归 obs 线); 常规增量监控

### WT-039 · 2026-09-17T18:04:53Z · 共享文档新增第 5 节：typora 线向 obsidian 线移交 hljs 集成经验（API 签名陷阱/行号 span/懒加载/CSS 变量配色）
- agent: ZCode
- local: 2026-09-18 02:04:53 +0800
- done: 无新提交。开发会话在 EDITOR-SHARED-ENHANCEMENTS.md 新增 '## 5. hljs 语法高亮集成' 节(+10 行), 内容含跨线可迁移要点: hljs 9.18.5 API 签名是 highlight(language, code, ignoreIllegals) 语言在前, 10/11 对象签名会报 Unknown language; .code-row 行号 span 会进入 token 流, obs 线解法为写作模式摊平行结构+读模式逐行独立高亮(跨行 token 为已知近似); 懒加载 script 注入+onload 参考.ensureMermaidReady 模式, 缓存键 data-hljs-src; 配色用 CSS 变量按主题定义不用官方主题 CSS。live render 批量形状不变(app.js +240), 仍无新提交。
- next: 跟踪 live render 批量提交落地; 共享文档跨线移交模式运转正常, 继续观察

### WT-040 · 2026-09-18T02:35:14Z · 即时渲染重写为行内级（Typora/Obsidian Live Preview 语义：光标处 inline 元素显源码、标题不参与）+ 数学公式去框放大；真 Typora 实操受锁屏阻断改以用户截图为规格；门禁全绿已部署
- agent: ZCode
- local: 2026-09-18 10:35:14 +0800
- done: 用户指出 v1 整块源码化与 Typora 不符（应为只显示光标所在 inline 片段的源码，标题不参与）且数学公式太小有框。computer-use 实操 Typora 时显示器休眠/会话锁定导致 CopyFromScreen 与 PrintWindow 双双失效（句柄无效/纯色帧），自动化键入也不稳定；改以用户提供的 4 张真 Typora 截图为规格权威（粗体只显 **粗体** 片段、标题不翻转、链接显 [label](url)、光标离开全渲染），并按 Obsidian Live Preview 同款语义实现（算法文档化供 uwp-obsidian 共享）。v2 实现: selectionchange 塌缩光标 → 最近 rawable 行内元素（strong/em/del/mark/u/sup/sub/code/inline-math/a/img/wiki-link/mention/转义符/实体/脚注引用，均从 data 属性重建原文）替换为 .md-raw-inline span（等宽），块内其余保持渲染；离开元素/失焦/切模式 → syncMarkdownFromPreview（htmlToMarkdown 对 .md-raw-inline 按原文输出）+ updateAll 重渲染 + 光标映射回渲染文本（前缀/后缀偏移校正，强制落在元素内部）；编辑时防抖同步源码不重渲染。三防: 非塌缩选区不触发；结构化块（表格/列表/代码/警报框/引用/标题）整体排除；粘贴/勾选 450ms hold 窗口。调试中借 scTrace 定位并修复两处竞态: (1) replaceChild 销毁光标锚点→浏览器重置选区到 preview 外→即时误提交，对策=替换后同步 park 光标进新 span；(2) 提交重渲染后光标落回已渲染元素内→再次源码化死循环翻转，对策=cooldown（记录刚提交元素，光标未离开前抑制重开，离开即重新武装）。数学公式: 行内 .inline-math 去点线下划线/accent 色（改 body ink），字号 1.05→1.15em；display 1.3em 无框居中保持。测试: regression 行内语义断言重写并通过；修复探针自身 doc 未定义 bug 后 live-render-probe 三断言（ENTER/LEAVE/HEADING）全过；冒烟+六目标打包门禁全绿；已部署真机。
- 坑: PIT-031 证据补充: selectionchange 状态机新增两坑——(a) replaceChild 销毁光标锚点引发浏览器选区重置+即时误提交，对策=替换后同步 park 光标进新节点；(b) 提交重渲染把光标放回已渲染元素内会再次触发源码化形成翻转死循环，对策=cooldown（刚提交元素在光标离开前抑制重开）；冷却元素定位必须取自 placeCaret 后的实选区锚点（偏移数学在元素边界处归一化到父级导致定位失败）
- next: 真机人工体验行内源码手感；obsidian 线可按 docs/typora-parity.md 的 v2 语义描述共享实现；数学字号若仍偏小可再调 1.15/1.3 两个值

### WT-041 · 2026-09-18T09:01:16Z · 真机 Typora 对齐验证完成：链接 raw 态改 label(href) 隐方括号、行内数学 raw 态加渲染 tooltip、修复点击不源码化的冷却锚死 bug、移除孤儿链接弹层、display 数学左对齐
- agent: typo
- local: 2026-09-18 17:01:16 +0800
- commits: d72d517
- done: 用 PrintWindow+PostMessage 在锁屏桌面全程实操真机 Typora（17 张截图入 docs/captures/typora-live/），逐元素对照本应用行内源码行为：粗体 **x**、斜体 *x*、行内码 `x`、删除线 ~~x~~ 原样显源码 ✓；标题/列表/任务/引用不参与 ✓；差异两处——链接 raw 态 Typora 显示 label(href) 隐去方括号（本应用原样 [label](href)），行内数学 raw 态 Typora 在上方浮黑色 tooltip 显示渲染公式（本应用无）。已修：链接 raw span 以隐藏方括号+label+URL 三段构造，序列化仍走 textContent 全量；rawifyInline 对行内数学挂 .md-math-tooltip（katexRenderCached 渲染），序列化器排除 tooltip 子树；display 数学 text-align 改 left 对齐 Typora。更重要：排查出 v2 点击路径整体失效——(1) state.sourceInline 误记被替换的原元素致 stay 比较永假每次选区变化即提交；(2) 点击串发瞬态 selectionchange 触发提交并把冷却锚死在光标落点新元素，此后点进去永不源码化；(3) commitSourceInline 在光标已离开 span 时仍强制回置光标。修法：跟踪替换后的 span、mousedown..mouseup 抑制处理器并在 mouseup+0ms 评估、手势清冷却、提交仅光标仍在 span 内才回置+武装冷却、提交重建后按 tag+序号重定位点击目标再入处理器。行内数学/链接点击不再开弹层（Typora 语义），display 数学弹层保留；孤儿 visualLinkPopover（无任何触发路径）连同 CSS 一并移除。冒烟 visual link / inline math / autolink 三步骤重写为新语义，探针新增 LINK-ENTER/LEAVE、MATH-ENTER/LEAVE 断言
- 坑: PIT-034：状态机跟踪被替换前元素+点击串发瞬态提交+冷却锚死，合成同 eval 探针完全掩盖，真实点击永不源码化
- 坑: PIT-035：锁屏桌面 GDI 截屏/输入注入全废，PrintWindow(PW_RENDERFULLCONTENT)+向 Chrome_RenderWidgetHostHWND PostMessage 可完整取证与驱动
- next: 真机 UWP 复核（部署 stamp 1789721892 已重启）；与 obsidian 线共享行内源码语义结论（captures/typora-live 可复用）；每轮收尾查时间

### WT-042 · 2026-09-19T09:58:45Z · 真机对照修复讲义类文档渲染：解析 \[ \] 块级显示数学（语法保真往返）、LaTeX 定界符默认开启（settingsVersion=2 一次性迁移）、display 数学居中、大纲剥离数学定界符
- agent: typo
- local: 2026-09-19 17:58:45 +0800
- commits: 3c39961
- done: 用户报告 D:\Downloads\线性代数B期末复习讲义.md（40 节线性代数讲义，229 行源码里 207 个 \[ \] 数学块、\( \) 行内数学遍布正文与标题）渲染破损。双窗口 PrintWindow 对照（docs/captures/typora-live/lecture-typora.png vs lecture-our-before.png）定位三个根因：① 解析器只认 $$ 块，\[ 行被当转义方括号输出字面量，整段 TeX 裸奔；② \( \) 行内数学依赖 latexDelims 设置但出厂默认 false；③ 上一轮把 display 数学改左对齐是误判——Typora 的 $$/\[ 块是居中的，左对齐的是单 $ 段落。修复：块解析新增 \[ 开 \] 闭（含单行形态）分支，section.md-math 记 data-md-math-syntax/data-md-math-open，序列化按原语法回写不做 $$ 改写；行内 \( \)/\[ \] 打 data-md-inline-syntax 标记，序列化/rawify 源码态/tooltip 全链路按定界符回写；行内 \[ \] 加 TeX 特征门槛（\^_{}=+）避免吞掉转义方括号（既有回归用例守着）；latexDelims 默认翻 true 并加 settingsVersion=2 一次性迁移（老存档显式 false 是遗留默认非用户选择）；display 居中还原；大纲条目剥离数学定界符。验证：新增回归步骤（\[ \] 块解析+KaTeX 渲染+标题/正文 \( \)+往返保真）全过，冒烟全过，六目标校验 EXIT 0；lecture-render-probe 加载真讲义 207/207 块 KaTeX 渲染零裸 TeX；部署 stamp 1789806705 重启后真机截屏行内公式全渲染
- 坑: PIT-036：旧默认值随存档持久化吞掉新默认值——翻转设置默认必须配版本戳迁移，只改 normalize 表达式对有存档用户无效
- next: 真机请用户复核该讲义滚动全文与编辑体验；outline 可进一步做渲染态数学；Typora 参照窗口保持打开便于后续对照

### WT-043 · 2026-09-19T15:36:22Z · 用户复核仍见破损：定位为旧代码时代遗留的损坏草稿（\[ 定界符丢失，磁盘原件完好），当前代码全文件往返无损；新增 文件→从磁盘重新加载 修复恢复路径
- agent: typo
- local: 2026-09-19 23:36:22 +0800
- commits: 8039316
- done: 用户截图对比 Typora：我们的应用在 2.3 节显示 [ |A| 裸文本行。诊断：应用内是自动恢复的草稿而非磁盘文件——草稿 15621 字符 vs 磁盘 15195，且草稿的 \[ 定界符已丢失（旧代码时代 visual sync 损坏，应用标题 * 脏标记），磁盘原件 207 个 \[ 块完好（mtime 早于本轮部署）。当前代码加载磁盘原件做全量往返（tools/lecture-roundtrip-probe.mjs）：唯一差异是 4 处行尾硬换行由空格规范化为反斜杠形式（语法等价，既有约定），数学块零丢失——损坏不会复发。恢复路径：新增 文件→从磁盘重新加载（命令面板同项）：确认放弃改动后优先走 reloadCurrentMarkdown 桥（C# 读 currentMarkdownFile），新启动实例无绑定时回退到最近文件 token 的 openRecentMarkdown（读盘+重绑），applyImportedMarkdown 后保持 nativeFileBound。验证：syntax OK、command-sweep 0 failures、回归+冒烟 PASS、六目标 MSBuild+ZIP EXIT 0（x64 pdb 被运行实例锁定，按自动保存设计先结束进程再重建）；部署 stamp 1789832124
- next: 用户操作：文件菜单→从磁盘重新加载（确认放弃旧草稿）即可看到与 Typora 一致的渲染；后续可选：大纲渲染态数学、脏草稿与磁盘版本冲突提示

### WT-044 · 2026-11-09T02:26:14Z · Stage 1: fail-closed acceptance harness and preserved implementation plan
- agent: typo
- local: 2026-11-09 10:26:14 +0800
- done: Replaced random DevTools ports with browser-assigned ports; assert positive execution counts, PASS content and absence of runtime errors; child signal termination now fails. Negative controls cover zero assertions, wrong text/caret result, exception, timeout and missing browser. Existing Typora parser 408 assertions and smoke 746 assertions pass. Both worktrees receive the same harness. Native tests remain pending in the overnight GUI window.
- 坑: PIT-037: page pass status and null process exit codes do not prove any behavior was tested
- next: Shared editor transaction/selection module, event-driven composition and list split regression

### WT-045 · 2026-11-09T03:16:53Z · Stage 2: shared input transactions, selection/history, composition and packaged core
- agent: typo
- local: 2026-11-09 11:16:53 +0800
- done: Added shared ES5 core and both product adapters; list/quote Enter preserves split content and exact selection; stable tails and explicit shortcut destinations prevent jumping input. Browser candidate confirmation and cancellation preserve one-step undo and untouched-document dirty state. Final gate exited zero: 408 parser, 746 smoke and 31 selection assertions; six x86/x64/ARM Debug/Release targets and ZIP/core/version checks passed. Five list/quote replay cases completed 100 rounds each (500 sequences). Shared core parity checked against the sister worktree. Existing Obsidian legacy diagnostic remains 7 pass / 9 fail; native evidence and full-plan acceptance remain pending.
- 坑: PIT-038: empty destinations and stale wrapper restoration require actual insertion probes
- 坑: PIT-039: untouched visual flush and cancelled composition must not normalize source or mark a seeded note dirty
- next: Finish source intervals, remaining structure/WYSIWYG contracts and independent split-view state. Run fixed Typora/Obsidian references, Windows Pinyin and UWP Release save/reopen evidence inside the GUI-LOCK overnight window. ARM64 remains limited by installed UWP targets.

### WT-046 · 2026-11-09T04:35:38Z · Shared syntax conversion, outside typing ownership, source intervals and deferred render acceptance
- agent: typo
- local: 2026-11-09 12:35:38 +0800
- done: Completed both authorized worktrees with identical ES5 core 1.2.0. Inline syntax, task markers, fences, table and display-math creation preserve insertion destinations; outside-format bookmarks and continuous typing prevent inherited code formatting. Redo commits a pending new branch before using the old redo stack. Parsed UTF-16 source intervals replace only changed validated blocks and retain unrelated source; the Obsidian save helper does not serialize an untouched mode change. Inline math uses source-based offsets; deferred diagrams check live document/node/render version. Final full gate exited zero: 425 parser and 746 smoke, 50 selection assertions, 24 isolated syntax and 24 no-beforeinput cases, 400 syntax stress and 500 split/probe/undo/redo sequences. All six x86/x64/ARM Debug/Release packages and ZIP/core/asset checks passed. Core SHA-256 860184024867aaa42af614831261b8ed988c0fc39682d4486f2001d10d7c5bb4. The legacy Obsidian diagnostic remains 14 passing / 2 unverified trigger expectations. Evidence and exact remaining scope are in docs/editor-core-acceptance.md.
- 坑: PIT-040: see the incremental ledger and regression evidence
- 坑: PIT-041: see the incremental ledger and regression evidence
- 坑: PIT-042: see the incremental ledger and regression evidence
- next: Complete structural deletion/nesting/table matrices, source/display transitions and independent editable splits; collect fixed native references, Microsoft Pinyin and UWP Release save/reopen evidence during the UTC+8 23:00-09:00 GUI-LOCK window. Overall plan remains open; ARM64 UWP targets remain unavailable.

### WT-047 · 2026-11-09T05:14:30Z · Retire scheduling and imposed acceptance workflows at the user request
- agent: typo
- local: 2026-11-09 13:14:30 +0800
- done: Removed the obsolete scheduled work window, GUI reservation/waiting protocol, mandated skill workflow, mandatory recordings and universal fixed repetition counts from active project instructions and shared editor planning. Device checks can run on demand, and verification is selected for the changed behavior. Updated the walkthrough helper documentation and log introduction so they no longer impose the retired schedule. Existing walkthrough entries and all executable input cases are preserved exactly. Retained the user identity A-BenLi06 <ben_li06@outlook.com>, per-batch commits, English defaults, correct implementation logic and timestamped reasoning records. Validation: active-policy text checks passed, Python AST parsing passed, JSON case equivalence passed, historical log bodies were preserved, and walkthrough verification passed.
- next: Continue the shared editor implementation directly. Select relevant regressions and device checks on demand; finish structural editing, source/display transitions and independent editable views without scheduling or skill-imposed pauses.

### WT-048 · 2026-11-09T05:42:41Z · Replace inherited acceptance rules with a behavior-based editor workflow
- agent: typo
- local: 2026-11-09 13:42:41 +0800
- done: Designed docs/editor-acceptance-workflow.md around explicit expected behavior, minimum reproduction, change-specific checks, independent text/selection and next-insertion observations, defect retesting and scoped decisions. Added exact existing PowerShell commands and options; separated automated, on-device and package evidence, unavailable environments and unresolved expectations. Rewrote the shared implementation plan in English with current progress and concrete remaining batches. Linked historical reports to the current process and removed their prospective fixed native repetition/reference-media gates. Removed the old skill attribution and imposed discipline from pitfall introductions while preserving every technical entry and all recorded result rows. No multi-agent-saas-dev skill was found in the current catalog or local skills/plugins search; no global skill was applied or removed. Validation passed: links and command/option existence in both worktrees, PowerShell snippet parsing, English defaults, shared workflow/plan equality, historical evidence and walkthrough preservation, and diff whitespace. This is documentation-only work; no new browser, package or native acceptance result is claimed.
- next: Implement the remaining structural editing cases under the new workflow, then source/display transitions and independent editable views. Choose checks for each changed behavior and record the actual scope verified.

### WT-049 · 2026-11-09T08:00:08Z · Shared structural editing and Obsidian write/read projection acceptance
- agent: typo
- local: 2026-11-09 16:00:08 +0800
- done: Implemented identical shared ES5 core 1.3.0 in both authorized worktrees: real list nesting/promotion with preserved subtrees and backward selection, table cell navigation/body-row extension without navigation content commits, paragraph split/soft-break/join, empty parent-item line boxes and exact history mapping, and unchanged raw table header/alignment retention across successive body edits. Shared adapters restore destinations after synchronization before history. Obsidian now separates write/read soft-line projection, preserves untouched source on mode changes and keeps empty fenced code lines; HTML export retains reading semantics. Added 20 explicit real-key structural fixtures with independent selection, X insertion, undo/redo; integrated the runner and fail-closed case selection. Fixed DevToolsActivePort sharing/partial-write startup races with bounded retry and negative controls. Both final broad Release x64 gates exited zero: main parser425/smoke746 and Obsidian parser372/smoke750, selection50 and structure20 each, syntax24 and no-beforeinput24 each; harness/core/commands/input/async and Release x64 .NET Native package resources, install VerifyOnly and ZIP hashes passed. Four invalid selector controls passed per adapter. Core SHA-256 eaabe788d7773248e4f55e47b7a444d8e12a743e194ec96172579474157a44f7. Fixed MarkText/Muya source commit 410871187e331cb8c6d9ff03b0ca261755d4470d supplied structural reference; installed Typora1.14.9 window capture timed out twice, so reference interaction, actual EdgeHTML/Windows IME and installed Release save/reopen were not run. Only Release x64 was rebuilt this batch. Updated docs/editor-structure-acceptance.md, current workflow/plan and technical findings; delivery checks confirm matching shared files, links, historical records, evidence counts, asset tokens and distribution hashes.
- 坑: PIT-043: see the incremental ledger and structural acceptance report
- 坑: PIT-044: see the incremental ledger and structural acceptance report
- 坑: PIT-045: see the incremental ledger and structural acceptance report
- 坑: PIT-046: see the incremental ledger and structural acceptance report
- next: Continue cross-block/cross-item ranges, paragraph boundary breaks, list continuation/deletion and table cell newline; then arbitrary structural source preservation, inline display/source transitions, remaining command/paste transactions and independent editable views. Original-app interaction and relevant native-host claims remain unverified; the two legacy trigger expectations remain unresolved.

### WT-050 · 2026-11-10T20:00:13Z · Shared code editing, Typedown core review and source projection performance
- agent: shared-editor
- local: 2026-11-11 04:00:13 +0800
- done: Implemented shared ES5 core 1.4.0 in both products: literal code editing/paste, current-line and paired-delimiter indentation, directional range indent/outdent, row joins/deletion/exits, incremental row reconciliation, whole-block highlighting and focus-safe selection restoration. Fixed code language metadata/C++/C#, copy fallback, line-preserving paragraph conversion, quoted-code source routing, indented fence parsing, significant whitespace, paragraph/heading range boundaries, table cell breaks/navigation and caret-only history updates without beforeinput. Source projections now serialize dirty blocks, observe checkbox properties, dispose stale observers and guard generated footnote sections so stable body edits preserve surrounding definitions and source spelling. A 1,000-paragraph/208,888-character DOM-backed diagnostic reduced one-block-edit serialization from 1,000 calls to 1; no-op/selection-only patches make 0 calls. Total parsing/identity work remains linear. Added 40 explicit code fixtures and expanded structure coverage to 34 cases, with independent selection, real next insertion, history and mode checks; added 27 source-cache/lifecycle/auxiliary checks. Pinned Typedown source review to a1baeae39041b63a4950e5504e80fda650761d71 and documented architectural tradeoffs, reference limitations and reusable examples in docs/editor-code-core-review.md and docs/samples/editor-cases.md. Final broad validation exited 0 in both worktrees: code40, structure34, selection50, syntax24, cache27, main smoke748/parser425 and Obsidian smoke752/parser372; harness/core/input/commands/async passed. Both complete no-beforeinput runs passed code40 and syntax24; four invalid code selectors were rejected in each product. Browser sample/layout checks passed for 43 code rows, literal nested fences, multiline comments, complete-source mode round trips and the Typora wrap setting; screenshots were inspected in Chrome 156.0.8078.81. Both Release x64 .NET Native builds, packaged assets, Install.ps1 VerifyOnly and ZIP verification passed. Core SHA-256 is 810ea9a0e463edaadb2bfb9e6bae016dcb90100aa38ce5feaece8638d196c23a; final assets are assets-2344c4fcfcdd5f84d4eeca56 (Typora) and assets-82b5552a3c46fe614eca67ea (Obsidian). Retained failing reproducers for the original code/structural defects, generated footnotes and missing-beforeinput undo selection. Corrected the callout smoke expectation with separate exact no-op and explicit canonical serialization assertions. No native EdgeHTML editing, real Windows IME, installed Release save/reopen or reference-app interaction was performed; ARM64 lacks UWP WindowsXaml targets, and the existing Obsidian CS4014 build warning remains. See the report and artifacts/editor-code-validation-release-x64.log for the scoped evidence and distribution hashes.
- next: Continue mixed-structure/cross-item selections, remaining list joins and continuation, source mapping through arbitrary structural replacements/direct footnote-definition edits, inline source/display transitions and remaining command/paste transactions, followed by independent editable views. Select native-host checks when needed; the two legacy math/thematic-break expectations remain unresolved. This batch does not complete the entire historical editor plan.

### WT-051 · 2026-11-11T02:36:00Z · Shared list ranges, continuation editing and history boundaries
- agent: shared-editor
- local: 2026-11-11 10:36:00 +0800
- done: Continued the latest code/core session with identical shared ES5 core 1.5.0 in both products. Implemented sibling-item range deletion, Enter/Shift+Enter and ordinary typing through transactions; retained ending descendants and start metadata. Added flat item joins, nested Backspace promotion, root unlisting with ordered-start retention, continuation ownership for indentation, continuation splitting/joining and soft breaks. Removed the task factory literal space to match parser DOM and prevent inserted spaces/caret drift. Empty continuations restore their wrapper only against an exact matching history owner; empty split prefixes are removed. Compared pinned Typedown a1baeae39041b63a4950e5504e80fda650761d71 input/backspace/delete/tab ownership and cleanup logic, and documented decisions and reusable examples. Added 34 list fixtures while retaining all 34 previous fixture expectations. Captured the initial 17 failing cases and two additional ordinary-input reproducers. Both broad browser validations exited 0 with SKIP_UWP_BUILD=1: structure68, code40, selection50, syntax24, projection27, Typora smoke748/parser425 and Obsidian smoke752/parser372; core unit, harness controls, input, command and async checks passed. Both 34-case list runs without beforeinput passed with exact text, independent selection, real next insertion, undo/redo and mode checks. Core hashes and shared docs/tests match; resource versions refreshed. Core SHA-256 b3de90edc8dea9511f4ef98792e2c4234082e44d59d878b7c82dffbc6d9b69a0; assets-5f92911e765634f62cc9b051 (Typora) and assets-40d241c1ad35692691e156a3 (Obsidian). See docs/editor-list-acceptance.md and artifacts/editor-list-validation.log. No package rebuild, native EdgeHTML editing, Windows IME or reference-app interaction was performed; previously built distributions are unchanged. Accepted for the stated automated browser scope.
- next: Continue ranges across list depths/containers and continuation-to-item boundaries, multi-item indentation, joins across existing subtrees and mixed-structure/paste transactions. Arbitrary structural source preservation, direct footnote-definition editing, inline transitions and independent editable views remain in the broader plan.

### WT-052 · 2026-11-11T04:16:38Z · Audit pinned upstream Markdown samples in both editor adapters
- agent: Codex
- local: 2026-11-11 12:16:38 +0800
- done: Added a hash-verified fetch/import manifest (35 files, 917 cases/documents), normalized DOM/no-op/serialization corpus audit, six minimized reproducers, isolated real-input replay, Sandbox feature checks and harness negative controls. Typora corpus: 917/917 completed; 564 cases with differences/errors, including 11 timeouts; nonzero result retained. Interactive replay: 5/10 passed, 4 operation failures, 1 changed-selection setup failures with no operation. Sandbox feature checks: 4/7 passed. Confirmed parser progress failure, escaped-title placeholder leakage in the main adapter, significant code-space loss, unrelated list/link rewrites, measured undo-caret failure and extension gaps; see docs/upstream-markdown-audit.md for scope, exact counts, source revisions and evidence. Browser cleanup now terminates only the spawned browser process tree. Shared-browser diagnostic history was superseded by isolated per-case browsers; setup selection is asserted before keys. Pinned source hashes/counts, import/selector/launch negative controls, JavaScript syntax, matching shared test files and shared-core equality passed; existing browser harness regression passed in the main repository. Product code, shared core and asset versions unchanged. No native EdgeHTML, Windows IME, save/reopen or package rebuild claimed.
- next: Fix parser starter/consumer progress and no-op link-title corruption first, then source-preservation/editing failures and profile-specific transition expectations. Recheck the retained failures through both adapters; this testing batch is not product acceptance.

### WT-053 · 2026-11-11T09:19:05Z · Fix parser progress and inline source integrity from upstream samples
- agent: Codex
- local: 2026-11-11 17:19:05 +0800
- done: Aligned block interruption with actual recognizers and made the paragraph fallback consume its first line. Moved entity markup after resource parsing; decoded attribute escapes/entities once, preserved empty destinations, and escaped title serialization. Kept significant trailing code spaces, parsed multiline inline code across paragraphs, and rejected whitespace-delimited emphasis. Both adapters: all 11 former timeouts complete without errors; all seven focused reproductions pass every audit check; existing parser regressions pass (Typora 425 / Obsidian 372 assertions). Regenerated asset tokens. See docs/upstream-markdown-fixes.md; no native-host claim.
- next: Continue the isolated editing/source-boundary and history-selection fixes, then Sandbox extension gaps.

### WT-054 · 2026-11-11T09:52:15Z · Preserve source and caret across upstream editing boundaries
- agent: ZCode
- local: 2026-11-11 17:52:15 +0800
- done: Core 1.6.0 splices structural edits between stable blocks, preserves terminal newlines, removes empty inline split wrappers and rebinds disposed projections. Adapters isolate adjacent lists and capture text/caret history after flushing actual input. Typora inline Enter/history retains semantic boundary. Keep DOM title normalization separate from Markdown escaping. Both adapters pass 10/10 upstream editing cases, core/selection/input/structure/code/syntax/async regressions, 29 projection checks, browser smoke and parser regression. Initial startup timeout passed on rerun; obsolete replacement and quote-loss expectations were corrected while preserving negative controls. Evidence: docs/upstream-markdown-fixes.md and artifacts/upstream-markdown editor-validation, editor-performance-fixed, editor-smoke-fixed, editor-parser-fixed logs. No native EdgeHTML/IME or package claim.
- next: Implement Sandbox multiline display math, custom tasks and inline footnotes; rerun pinned corpus.

### WT-055 · 2026-11-11T10:27:32Z · Support Sandbox extensions and preserve source-bearing empty links
- agent: ZCode
- local: 2026-11-11 18:27:32 +0800
- done: Add multiline dollar-math blocks with shared recognition/consumption boundaries, custom single-character task markers, and inline footnotes with source-owned generated bodies and popover edit/remove/history. Complete corpus testing exposed empty links being treated as empty insertion paragraphs; Core 1.6.1 preserves authored empty elements and empty link labels. Both adapters: 917/917 exact load and no-op source, zero timeouts/runtime errors; 9/9 minimized cases, 10/10 interaction replays, 7/7 Sandbox features, 77/77 extension checks, core transactions, 50 selection checks, 29 projection checks and harness negative controls pass. Parser regression passes 425 Typora/372 Obsidian assertions. Math screenshots inspected in both adapters. Full corpus still exits nonzero for HTML/profile and forced-serialization differences, retained with separate metrics in docs/upstream-markdown-fixes.md. Shared core and asset tokens verified. No native EdgeHTML, IME or packaging claim.
- next: Investigate the remaining forced-serialization and parser-profile differences listed in the final corpus report.

### WT-056 · 2026-11-14T08:05:28Z · Compile and debug both UWP applications in VS2015 with focused native verification
- agent: shared-editor
- local: 2026-11-14 16:05:28 +0800
- done: Continued Typora 1dc442d and Obsidian 3369f4d with VS2015 14.0.25420.1, SDK 10.0.10586.0 and Core 1.6.1. Both products passed Debug x64 and Release x64 rebuilds, including .NET Native, and managed Debug launches with loaded application symbols. Added identical Debug-only native diagnostics and PowerShell 7 STA controllers: managed requests run on the resumed UI timer rather than Windows calls inside debugger function evaluation, with awaited completion and segmented UTF-8 Base64 results. Managed-assembly metadata confirms the harness is included in Debug and absent from Release. Actual Edge/18.19045 WebViews passed 9/9 minimized parser cases and five comparator controls per adapter: expected HTML, exact load/no-op source and stable repeated serialization. Both existing native temporary-file self-tests passed host activation, bridge save, disk readback and reload; independent PowerShell readback matched expected Markdown. Original document, title, mode, settings and stored vault data were restored and all five comparisons passed in each product; runtime undo history is outside this restoration scope. Both Debug x64 sessions were left running with diagnostic breakpoints removed. The sibling Obsidian batch now awaits vault-update WebView completion and observes cancellation/errors; its previous CS4014 warning disappeared in both configurations, while external watcher delivery remains unverified. Shared-core equality, identical diagnostic/report copies, both unchanged asset identities, PowerShell/JavaScript syntax and diff whitespace checks passed. See docs/vs2015-native-debug.md and ignored artifacts/vs2015-native for scoped results; private baselines were not staged. No real keyboard, caret/history, IME or native-layout acceptance is claimed. Interactive ARM64 dependency restore remains unavailable; the earlier script-debugger trial crashed VS2015, while successful runs used the managed debugger.
- next: Verify native keyboard/selection/history, actual Windows IME and layout with focused input cases; verify Obsidian external-vault watcher delivery. Investigate remaining parser-profile and forced-serialization differences from docs/upstream-markdown-fixes.md. Only Debug/Release x64 rebuilds and managed Debug runtime checks were performed; clean ARM64 restore and other architecture/runtime claims remain unverified.

### WT-057 · 2026-11-14T12:30:15Z · Complete packaged code highlighting, bracket completion and language-aware indentation in both applications
- agent: shared-editor
- local: 2026-11-14 20:30:15 +0800
- done: EditorCore 1.7.0 expands the pinned highlight.js 9.18.5 bundle from 34 to all 185 packaged modules with 161 generated upstream aliases, source hashes, license and verified bundle/catalog resource identity. Both adapters share grammar-aware pairs, selection wrapping, closer traversal, empty-pair deletion and common-language Enter/Tab rules using existing settings and indentation style; Obsidian highlights during editing and exposes its persistent pairing preference. Top-level source fences use the same planner, and Typora preserves literal code against prose transformations. Fixed missing-beforeinput text routing and deferred code-row/caret reconciliation, including focus after blur, and corrected early source-fence lookup after an indented code block. Both broad automated runs passed before the final source-only lookup fix; the final source matrices then passed 107 cases and 11 selected fallback cases per adapter. Earlier batch checks passed 86 planner cases, 185 modules/161 aliases/25 token samples, 126 rendered cases, 9 rendered fallback cases plus 2 guards, 68 structural cases, 50 selection assertions, 29 source lifecycle checks, input/syntax/async/commands/harness controls, parser 425 Typora/372 Obsidian and smoke 748/752 assertions. Final VS2015 Debug x64 builds passed in both products; all 10 selected AppX resources match their sources and the shared copies match. Final asset tokens: Typora assets-d17c582e18abdacd7e1497c3; Obsidian assets-6f375b694dc9f160767e43dd. Both final applications were independently cold-launched and original titles returned. Native capture and accessible focus remain unavailable, so no native keyboard fixture or code edit was applied. Typora persisted values are exact; Obsidian document/settings and full vault are exact, while its 24-record snapshots rotated with all distinct file contents preserved and original records backed up. Added docs/editor-code-languages.md and updated the current acceptance commands. No Release or other architecture build, whole-app ES5, native keyboard/caret/history/IME/layout or runtime grammar-count claim is made for this batch. Local logs and private backups remain under ignored artifacts/code-editor-languages.
- 坑: A browser may finish moving its caret after the input event; synchronous code-row repair caused misplaced/reversed fallback typing. Use the cancellable text-event transaction and deferred synchronization, and test the next insertion plus per-character history.
- 坑: An indented code block is not a source fence. Continue searching subsequent candidates instead of returning null, and retain the indented-predecessor regression.
- 坑: DOMStore XML files are hidden on Windows. Include hidden files when auditing persisted values; an empty enumeration cannot establish preservation. Snapshot record rotation must be distinguished from loss of distinct file content.
- next: Native bracket/indentation, caret/undo and actual Windows IME/layout verification remains pending a working capture/focus/readback path. Extend nested source containers, indented source code and a coloring overlay as separate scopes; continue unrelated editor-plan work from its existing reports.

### WT-058 · 2026-11-14T19:44:23Z · Design and validate the measured fifty-round shared-core hill climb
- agent: shared-editor
- local: 2026-11-15 03:44:23 +0800
- done: Established the actual incumbent at Typora 5eb421c / Obsidian 0719ea4 and the matching EditorCore 1.7.0 modules. Added an explicit first-improvement method, frozen per-round plans/oracles, a public ordered ledger and a controller that measures both products, rejects invalid or ineffective trials, and verifies historical core/fixture bytes and author/committer identity. Setup is outside the 50 numbered refinement rounds. Added named code-policy filtering and structured result receipts so a selected target, zero execution, wrong case or failure cannot be mistaken for a measured pass. Initial core transaction, 86 code-policy and 29 source-cache lifecycle/work checks pass in both repositories. Improvement, tie, regression, unchanged-state, incomplete-peer and invalid-comparison controls pass; explicit code-policy selection succeeds and missing/empty filters fail. No shared runtime asset changed in this setup batch.
- next: Start round 01 with the Python terminating-statement/open-delimiter indentation boundary; compare the same focused input/source/policy cases before and after one candidate, preserve incumbent guards and commit each completed round in both repositories.

### WT-059 · 2026-11-14T19:52:02Z · Core hill climb round 01: Preserve Python delimiter continuation indentation
- agent: shared-editor
- local: 2026-11-15 03:52:02 +0800
- done: Candidate accepted. A Python terminating statement that opens a multiline expression must keep delimiter continuation indentation instead of applying statement outdent. Neighbor: Only apply terminating-statement dedent when no unmatched active delimiter owns the continuation. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r01-python-return-call, hill-r01-python-return-array; target-rendered: hill-r01-python-return-call, hill-r01-python-return-array; target-source: hill-r01-python-return-call, hill-r01-python-return-array. Retained shared-state SHA-256 8fa44d62efb22078c681e674a836557c084f68da67e16100b76b63cc9941e421. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Explicit failed-case receipt flags were added to both browser replay runners after an invalid initial receipt; the valid before trial was rerun without changing expectations. Harness negative controls pass. No native input claim.
- next: Continue the requested hill climb at round 02/50.

### WT-060 · 2026-11-14T19:55:57Z · Core hill climb round 02: Scope Makefile recipe indentation to the caret
- agent: shared-editor
- local: 2026-11-15 03:55:57 +0800
- done: Candidate accepted. A later Makefile recipe-prefix declaration must not change Enter or Tab indentation before that declaration. Neighbor: Restrict recipe-prefix lookup to the source prefix preceding the current caret in both newline and Tab planning. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r02-make-future-enter, hill-r02-make-future-tab; target-rendered: hill-r02-make-future-enter, hill-r02-make-future-tab; target-source: hill-r02-make-future-enter, hill-r02-make-future-tab. Retained shared-state SHA-256 7609dee6d4a6421eee43fb165e1ee54d4089b976ef78d7515db0d1d60cbbdea0. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. GNU make Special Variables documents that a recipe prefix remains effective only for rules parsed until it is modified. Future declarations no longer affect earlier Enter or Tab. No native input claim.
- next: Continue the requested hill climb at round 03/50.

### WT-061 · 2026-11-14T19:59:49Z · Core hill climb round 03: Use the latest Makefile recipe-prefix declaration
- agent: shared-editor
- local: 2026-11-15 03:59:49 +0800
- done: Candidate accepted. Repeated literal Makefile recipe-prefix assignments must use the latest declaration before the current rule. Neighbor: Scan preceding non-empty declarations in order and retain the final literal prefix rather than the first regex match. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r03-make-latest-enter, hill-r03-make-latest-tab; target-rendered: hill-r03-make-latest-enter, hill-r03-make-latest-tab; target-source: hill-r03-make-latest-enter, hill-r03-make-latest-tab. Retained shared-state SHA-256 952a12879c198772ae5b6b0e62cbbe3c6bce9149dc5c1c3db8ca759fe0f82d6c. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. GNU make explicitly permits changing this variable multiple times; both the ordinary and simply expanded literal assignment forms were exercised. No native input claim.
- next: Continue the requested hill climb at round 04/50.

### WT-062 · 2026-11-14T20:08:51Z · Core hill climb round 04: Restore default Makefile tabs after an empty prefix assignment
- agent: shared-editor
- local: 2026-11-15 04:08:51 +0800
- done: Candidate accepted. Assigning an empty Makefile recipe-prefix value restores standard tab indentation rather than retaining an older custom prefix. Neighbor: Recognize empty assignment values and keep the declared value separate from the effective default-tab prefix. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r04-make-reset-enter, hill-r04-make-reset-tab; target-rendered: hill-r04-make-reset-enter, hill-r04-make-reset-tab; target-source: hill-r04-make-reset-enter, hill-r04-make-reset-tab. Retained shared-state SHA-256 9387229e85a8ff8ed576ef9b8ff1e75628d90ef9c87fdfffe282cd51535940c0. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Both empty and whitespace-only literal assignments restore the documented standard tab. No native input claim.
- next: Continue the requested hill climb at round 05/50.

### WT-063 · 2026-11-14T20:16:25Z · Core hill climb round 05: Parse Makefile literal recipe values and comments
- agent: shared-editor
- local: 2026-11-15 04:16:25 +0800
- done: Candidate accepted. Makefile recipe-prefix values must ignore unescaped comments while preserving an escaped literal hash character. Neighbor: Parse backslash parity and comment boundaries in literal assignment values before selecting the effective recipe prefix. Frozen focused score 0 -> 18 across both products; retained regression guards passed. Targets: target-policy: hill-r05-make-comment-reset, hill-r05-make-comment-tab, hill-r05-make-escaped-hash; target-rendered: hill-r05-make-comment-reset, hill-r05-make-comment-tab, hill-r05-make-escaped-hash; target-source: hill-r05-make-comment-reset, hill-r05-make-comment-tab, hill-r05-make-escaped-hash. Retained shared-state SHA-256 6fbecbdd054a34d02c4c567633588fcfa314f6d3b7fc50aef63f5fcee6eb9957. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Unescaped comments reset empty values; escaped hashes remain literal. No native input claim.
- next: Continue the requested hill climb at round 06/50.

### WT-064 · 2026-11-14T20:19:36Z · Core hill climb round 06: Refresh replaced task control identities without no-op queries
- agent: shared-editor
- local: 2026-11-15 04:19:36 +0800
- done: Candidate accepted. A source-neutral replacement of a task checkbox must refresh its identity before later property-only toggles, while untouched patches remain query-free. Neighbor: Refresh mapped checkbox snapshots exactly when a dirty/control block is read, including equal serialization, and avoid a redundant rebase query. Frozen focused score 2 -> 4 across both products; retained regression guards passed. Targets: target-dom: hill-r06-checkbox-replacement, hill-r06-checkbox-noop-work. Retained shared-state SHA-256 0c860a18d2ecf57f4ba10cd1aa735f30f874fc0809eb363451275a2552e1f7bc. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Real DOM replacement followed by checked-property toggles is covered; 1000-block and adapter keyboard guards pass. Browser DOM evidence only.
- next: Continue the requested hill climb at round 07/50.

### WT-065 · 2026-11-14T20:21:28Z · Core hill climb round 07: Refresh generated control identities before property-only changes
- agent: shared-editor
- local: 2026-11-15 04:21:28 +0800
- done: Candidate accepted. Replacing a checkbox inside unchanged generated auxiliary content must invalidate source preservation when the new checkbox is subsequently toggled. Neighbor: Refresh auxiliary checkbox identities after a dirty/control read even when its serialization is unchanged, with no rescans on a stable patch. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r07-auxiliary-checkbox-replacement. Retained shared-state SHA-256 68ed1cfec1d4529d403fc2d6986876838b6aae2042917f1e0d159d8d9f56c00d. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Auxiliary replacements preserve exact source until a new control changes; stable patches remain query-free. Browser DOM evidence only.
- next: Continue the requested hill climb at round 08/50.

### WT-066 · 2026-11-14T20:23:05Z · Core hill climb round 08: Make source projection disposal idempotent
- agent: shared-editor
- local: 2026-11-15 04:23:05 +0800
- done: Candidate accepted. Repeated projection disposal must release the actual MutationObserver only once and permanently refuse patching. Neighbor: Guard the disposed transition before disconnecting its observer and clearing ownership. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r08-projection-disposal. Retained shared-state SHA-256 1e5edf62bc20f019dc9f1d7ccd38900570af0dd15d7a450712118b65b619fcf0. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. The test counts actual observer disconnect calls and verifies the permanent null patch result. Existing projection lifecycle guards pass.
- next: Continue the requested hill climb at round 09/50.

### WT-067 · 2026-11-14T20:24:25Z · Core hill climb round 09: Require integer UTF-16 source intervals
- agent: shared-editor
- local: 2026-11-15 04:24:25 +0800
- done: Candidate accepted. Source projection intervals must have integer UTF-16 boundaries so later splices cannot silently truncate fractional metadata. Neighbor: Reject fractional starts and ends during interval validation while retaining valid integer intervals. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r09-integer-source-intervals. Retained shared-state SHA-256 92252a3be8e5d620c0a45bf97cb8140559347be066d52ec45aba1380f2867b9f. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Fractional metadata now requests fallback before slicing. Valid intervals, exact task source, and projection work bounds remain covered.
- next: Continue the requested hill climb at round 10/50.

### WT-068 · 2026-11-14T20:26:03Z · Core hill climb round 10: Normalize semantic and DOM selection offsets
- agent: shared-editor
- local: 2026-11-15 04:26:03 +0800
- done: Candidate accepted. DOM/source selection mappings must clamp negative and nonnumeric inputs and return integer positions for fractional inputs. Neighbor: Normalize incoming offsets before text/child traversal and floor semantic point offsets after clamping. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r10-dom-offset-normalization. Retained shared-state SHA-256 4598c871926099833b03417f6fbfd6fa01c65c2a51d417374e7bae1961d32a7c. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Negative, undefined, NaN, fractional and overflow positions have independent expectations. Real backward-range and Enter keyboard guards pass in both adapters.
- next: Continue the requested hill climb at round 11/50.

### WT-069 · 2026-11-14T20:27:16Z · Core hill climb round 11: Refuse document adoption after editor disposal
- agent: shared-editor
- local: 2026-11-15 04:27:16 +0800
- done: Candidate accepted. A disposed editor must not adopt another document or invoke its detached source adapter. Neighbor: Guard adoption at the same disposed lifecycle boundary as dispatch and flush. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r11-adopt-after-dispose. Retained shared-state SHA-256 4cf2972e9016ba4a97e2dc6ae23f20d8facda48b2fcdabe6530e97b9deaf79fd. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. The detached adapter is never read and the last snapshot remains stable. This is a browser lifecycle contract, not native IME acceptance.
- next: Continue the requested hill climb at round 12/50.

### WT-070 · 2026-11-14T20:28:47Z · Core hill climb round 12: Guard prose pairing during composition and after disposal
- agent: shared-editor
- local: 2026-11-15 04:28:47 +0800
- done: Candidate accepted. The bound prose auto-pair API must respect disposal and composition ownership just like transaction dispatch. Neighbor: Expose a lifecycle-guarded auto-pair wrapper around the retained pair tracker. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r12-autopair-lifecycle. Retained shared-state SHA-256 f613f004ad2251534a4a2c88b788bad95adf16ff6f93965fc7442151d6604e57. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Normal pairing remains enabled; compositionstart, legacy 229 and detached editor cases remain unchanged. Browser lifecycle evidence only.
- next: Continue the requested hill climb at round 13/50.

### WT-071 · 2026-11-14T20:29:37Z · Core hill climb round 13: Reset prose pair ownership on document adoption
- agent: shared-editor
- local: 2026-11-15 04:29:37 +0800
- done: Candidate accepted. Prose pair ownership must not survive adopting another document even when an adapter reuses equivalent DOM nodes. Neighbor: Replace the pair tracker at successful document adoption, preserving the public guarded wrapper. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r13-pair-document-isolation. Retained shared-state SHA-256 1cfe180ceea410db7843beed1e4ce3a300517ef8eb7036a58d706d6a59f77655. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. An equivalent DOM cannot transfer tracked closing delimiters into a new document. Normal pairing and composition lifecycle guards remain intact.
- next: Continue the requested hill climb at round 14/50.

### WT-072 · 2026-11-14T20:30:45Z · Core hill climb round 14: Clear temporary typing boundaries when adopting documents
- agent: shared-editor
- local: 2026-11-15 04:30:45 +0800
- done: Candidate accepted. The temporary plain-typing boundary after formatted content belongs to its document and must be cleared on adoption. Neighbor: Delete the root's typing boundary during successful adoption while retaining normal same-document boundary input. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r14-typing-boundary-document-isolation. Retained shared-state SHA-256 304e158081e4703be7c01208b0b7680bfffe35f3e344bfb30f54a818c6848ee0. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. A real DOM beforeinput lifecycle case checks both adopted and retained documents with exact text and adapter input counts.
- next: Continue the requested hill climb at round 15/50.

### WT-073 · 2026-11-14T20:31:51Z · Core hill climb round 15: Release editor listeners once through reentrant or failed disposal
- agent: shared-editor
- local: 2026-11-15 04:31:51 +0800
- done: Candidate accepted. Editor disposal must be idempotent through a reentrant commit callback and still release listeners when the adapter flush throws. Neighbor: Introduce an in-progress disposal guard and put permanent lifecycle cleanup in a finally block after the final boundary flush. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r15-editor-disposal-reentrancy. Retained shared-state SHA-256 e206f60b004008c7213216f6b2327ac45b222c5fef908c84871d36bb3e2b6e24. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Commit-callback reentry and adapter exceptions are independently measured; final boundary commits still occur once and detached dispatch is refused.
- next: Continue the requested hill climb at round 16/50.

### WT-074 · 2026-11-14T20:33:10Z · Core hill climb round 16: Recheck mutable lifecycle state after callbacks
- agent: shared-editor
- local: 2026-11-15 04:33:10 +0800
- done: Candidate accepted. Mutating editor APIs must abort if disposal begins during an adapter/commit callback, and must recheck lifecycle after callbacks. Neighbor: Gate dispatch before and after callback boundaries, and gate pairing/adoption while disposal is in progress. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r16-callback-disposal-boundaries. Retained shared-state SHA-256 b23176b9d8290d5de15a5e71f277ea4bacc65de1443704948caa4fa9a74ec4f1. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Dispatch aborts after callback disposal, and disposal-in-progress rejects dispatch, pairing and adoption. Existing transaction and composition guards pass.
- next: Continue the requested hill climb at round 17/50.

### WT-075 · 2026-11-14T20:34:48Z · Core hill climb round 17: Respect canceled events at the shared input ingress
- agent: shared-editor
- local: 2026-11-15 04:34:48 +0800
- done: Candidate accepted. Canceled beforeinput and fallback keydown events must not execute a second editor input transaction. Neighbor: Refuse already-canceled events in the shared plain-input ingress, preserving normal event routing. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r17-canceled-input-ownership. Retained shared-state SHA-256 b2d819c6acb8d057229c98d8ed439be5d0a51d6f0d043e52a8e9cee64835ee3e. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Synthetic beforeinput and keydown cancellation preserve source and produce no adapter input; ordinary input and adapter keyboard guards still pass.
- next: Continue the requested hill climb at round 18/50.

### WT-076 · 2026-11-14T20:35:51Z · Core hill climb round 18: Release temporary input ownership on editor disposal
- agent: shared-editor
- local: 2026-11-15 04:35:51 +0800
- done: Candidate accepted. A new editor bound to a reused root must not inherit a disposed editor's temporary typing boundary or retained pair nodes. Neighbor: Clear the root typing boundary and release the old pair tracker as part of permanent disposal cleanup. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r18-typing-boundary-disposal-isolation. Retained shared-state SHA-256 295e89eb69007a761af861ad0c808c42b9612b9e74c5ed0566545bdfaec8ab86. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Rebinding the same DOM root cannot inherit a plain-typing boundary; disposal also drops the prior pair tracker references.
- next: Continue the requested hill climb at round 19/50.

### WT-077 · 2026-11-14T20:37:03Z · Core hill climb round 19: Fall back when root text is outside mapped source blocks
- agent: shared-editor
- local: 2026-11-15 04:37:03 +0800
- done: Candidate accepted. Non-whitespace root text outside mapped block elements must request full serialization rather than disappear from a successful source patch. Neighbor: Validate unrepresented root text during both projection binding and patching, allowing source-neutral separator whitespace. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r19-unmapped-root-text. Retained shared-state SHA-256 b1e635defd94993240cb8478c809bd98d0019f4a7180c2e2a17da0d9a240c2be. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Initial and newly inserted non-whitespace root text are protected; neutral separators and the 1000-block performance contract remain unchanged.
- next: Continue the requested hill climb at round 20/50.

### WT-078 · 2026-11-14T20:38:13Z · Core hill climb round 20: Repair highlighting after source-neutral DOM replacement
- agent: shared-editor
- local: 2026-11-15 04:38:13 +0800
- done: Candidate accepted. A cached highlighter result must be reapplied when equivalent source DOM loses its token markup, while a truly unchanged result remains cached. Neighbor: Validate cached line identities and markup before the early return, and retain post-render snapshots alongside the token mask. Frozen focused score 0 -> 2 across both products; retained regression guards passed. Targets: target-dom: hill-r20-highlight-dom-cache. Retained shared-state SHA-256 c67f1207357c46e079457fcedc54ff8a072da2d3fa78f1c7ee1e1d6b81329d60. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Cached DOM identities and token markup are checked before reuse. Unchanged rendering remains cached, source stays exact and the focused caret survives repair.
- next: Continue the requested hill climb at round 21/50.

### WT-079 · 2026-11-14T20:41:47Z · Core hill climb round 21: Reject incomplete HTML fence-info normalization
- agent: shared-editor
- local: 2026-11-15 04:41:47 +0800
- done: Candidate rejected. HTML fence info containing whitespace and options must retain HTML void-tag and case-insensitive closing-tag indentation semantics. Neighbor: Derive the markup dialect from the normalized first fence-info token instead of the complete option string. Frozen focused score 6 -> 10 across both products; retained regression guards passed. Targets: target-policy: hill-r21-html-options-void, hill-r21-html-options-case; target-rendered: hill-r21-html-options-void, hill-r21-html-options-case; target-source: hill-r21-html-options-void, hill-r21-html-options-case. Retained shared-state SHA-256 c67f1207357c46e079457fcedc54ff8a072da2d3fa78f1c7ee1e1d6b81329d60. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Focused score improved 6 to 10, but rendered editing trimmed an untouched opening-fence space. Strict all-target acceptance rejected this neighbor; incumbent core and asset identities were restored and remeasured. Retain the failing independent fixtures for the next candidate.
- next: Continue the requested hill climb at round 22/50.

### WT-080 · 2026-11-14T20:44:27Z · Core hill climb round 22: Preserve code fence spelling and normalize dialect tokens
- agent: shared-editor
- local: 2026-11-15 04:44:27 +0800
- done: Candidate accepted. Fence-info dialect resolution and source preservation must both hold when editing HTML options or whitespace-decorated code fences. Neighbor: Normalize the first language token and preserve unchanged opening/closing source fence lines when splicing an edited code body. Frozen focused score 10 -> 18 across both products; retained regression guards passed. Targets: target-policy: hill-r21-html-options-void, hill-r21-html-options-case, hill-r22-fence-envelope-spelling; target-rendered: hill-r21-html-options-void, hill-r21-html-options-case, hill-r22-fence-envelope-spelling; target-source: hill-r21-html-options-void, hill-r21-html-options-case, hill-r22-fence-envelope-spelling. Retained shared-state SHA-256 66d652736e71acd4e7e976e12aae1da997786910f93ac7e734389072f4a6348d. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. The previously rejected HTML fixtures now pass policy, rendered and source keyboard checks. Whitespace and tilde fence envelopes remain exact through insertion/history checks.
- next: Continue the requested hill climb at round 23/50.

### WT-081 · 2026-11-14T20:46:47Z · Core hill climb round 23: Honor explicit YAML scalar indentation indicators
- agent: shared-editor
- local: 2026-11-15 04:46:47 +0800
- done: Candidate accepted. YAML literal and folded scalars with explicit indentation indicators must apply that indicated number of spaces instead of losing indentation. Neighbor: Recognize both orders of indentation/chomping indicators and use the explicit relative width when present. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r23-yaml-explicit-literal, hill-r23-yaml-explicit-folded; target-rendered: hill-r23-yaml-explicit-literal, hill-r23-yaml-explicit-folded; target-source: hill-r23-yaml-explicit-literal, hill-r23-yaml-explicit-folded. Retained shared-state SHA-256 0e74a33bfabcbc46b74c8acd48435c2880a152c955d3bce9dfbfb3da811b4d19. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Both indicator orders and a trailing comment pass exact source, selection, probe and history checks through both products.
- next: Continue the requested hill climb at round 24/50.

### WT-082 · 2026-11-14T20:48:39Z · Core hill climb round 24: Indent Julia do blocks with arguments
- agent: shared-editor
- local: 2026-11-15 04:48:39 +0800
- done: Candidate accepted. Julia do blocks may declare one or more arguments after do and must still start an indented body. Neighbor: Recognize a do keyword followed by a parameter list, while excluding inline completed do blocks. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r24-julia-do-argument, hill-r24-julia-do-arguments; target-rendered: hill-r24-julia-do-argument, hill-r24-julia-do-arguments; target-source: hill-r24-julia-do-argument, hill-r24-julia-do-arguments. Retained shared-state SHA-256 11004ddb934a82dd3ba8df2aa9c88842852ab3bd49a32855dfe701540cb0521a. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Single and multiple parameters with a trailing comment pass through both editing modes; existing Julia block and end keyboard guards pass.
- next: Continue the requested hill climb at round 25/50.

### WT-083 · 2026-11-14T20:50:35Z · Core hill climb round 25: Indent Julia assigned anonymous function bodies
- agent: shared-editor
- local: 2026-11-15 04:50:35 +0800
- done: Candidate accepted. Julia anonymous function expressions assigned to a variable must indent their new body even when function is not the first token. Neighbor: Recognize the anonymous function-parenthesis header within active code, excluding already completed inline expressions. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r25-julia-anonymous, hill-r25-julia-anonymous-spaced; target-rendered: hill-r25-julia-anonymous, hill-r25-julia-anonymous-spaced; target-source: hill-r25-julia-anonymous, hill-r25-julia-anonymous-spaced. Retained shared-state SHA-256 9732ece39990c938bcf6bb0abeb0295146294896191bbe369a2a6db9cbbb6786. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Both compact and spaced headers with comments pass policy and both keyboard modes. Previously established do-block and lifecycle contracts remain guards.
- next: Continue the requested hill climb at round 26/50.

### WT-084 · 2026-11-14T20:52:18Z · Core hill climb round 26: Indent Lua assigned anonymous function bodies
- agent: shared-editor
- local: 2026-11-15 04:52:18 +0800
- done: Candidate accepted. Lua anonymous function expressions in assignments must start an indented body using the configured indentation width. Neighbor: Recognize active function-parenthesis expression headers beyond the leading declaration forms, excluding closed inline expressions. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r26-lua-anonymous, hill-r26-lua-anonymous-configured; target-rendered: hill-r26-lua-anonymous, hill-r26-lua-anonymous-configured; target-source: hill-r26-lua-anonymous, hill-r26-lua-anonymous-configured. Retained shared-state SHA-256 8d8d1e5b99aaed1f381a4db02a74300e7316e473facb6251c82c2d3406364c9e. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Compact and variadic spaced headers pass with default and configured widths, plus exact insertion, caret and history checks in both modes.
- next: Continue the requested hill climb at round 27/50.

### WT-085 · 2026-11-14T20:54:50Z · Core hill climb round 27: Retain indentation after completed inline Julia blocks
- agent: shared-editor
- local: 2026-11-15 04:54:50 +0800
- done: Candidate accepted. A Julia block completed by end on its opening line must not create a deeper line on Enter. Neighbor: Suppress keyword indentation when the active line ends with a completed end token, keeping its existing surrounding indentation. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r27-julia-inline-function, hill-r27-julia-inline-begin; target-rendered: hill-r27-julia-inline-function, hill-r27-julia-inline-begin; target-source: hill-r27-julia-inline-function, hill-r27-julia-inline-begin. Retained shared-state SHA-256 f8d2a15f0ee0fdccd6110479fe4b135f9fb64021ef4b1ef484dd0ef91496fbf1. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Inline function and begin blocks retain surrounding indentation; open named, anonymous and do headers remain protected by earlier guards.
- next: Continue the requested hill climb at round 28/50.

### WT-086 · 2026-11-14T20:56:51Z · Core hill climb round 28: Retain indentation after completed inline Lua blocks
- agent: shared-editor
- local: 2026-11-15 04:56:51 +0800
- done: Candidate accepted. Lua function and repeat blocks completed on the same line must retain their surrounding indentation on Enter. Neighbor: Suppress keyword increase for terminal end and for a repeat header with an active until clause. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r28-lua-inline-function, hill-r28-lua-inline-repeat; target-rendered: hill-r28-lua-inline-function, hill-r28-lua-inline-repeat; target-source: hill-r28-lua-inline-function, hill-r28-lua-inline-repeat. Retained shared-state SHA-256 5644f6c42e4f4a9fb8a2c066302bac98111c78ad35a8eac482c258bc682ce3a2. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Function end and repeat-until same-line completion preserve their surrounding level; open anonymous functions remain keyboard guards.
- next: Continue the requested hill climb at round 29/50.

### WT-087 · 2026-11-14T20:58:31Z · Core hill climb round 29: Indent BASIC methods with declaration modifiers
- agent: shared-editor
- local: 2026-11-15 04:58:31 +0800
- done: Candidate accepted. BASIC method declarations with access and async/shared modifiers must indent their body like unmodified Sub and Function declarations. Neighbor: Recognize repeated standard method modifiers before Sub or Function without treating abstract or Declare signatures as bodies. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r29-basic-public-sub, hill-r29-basic-async-function; target-rendered: hill-r29-basic-public-sub, hill-r29-basic-async-function; target-source: hill-r29-basic-public-sub, hill-r29-basic-async-function. Retained shared-state SHA-256 3d998caeedffc80e1a960f729f17a5ebbcba06af70eb0f42b27809df2b27a047. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Access, shared and async declarations pass with default and configured widths in both keyboard modes; existing bare Sub behavior remains a guard.
- next: Continue the requested hill climb at round 30/50.

### WT-088 · 2026-11-14T21:00:37Z · Core hill climb round 30: Indent shell else branch bodies
- agent: shared-editor
- local: 2026-11-15 05:00:37 +0800
- done: Candidate accepted. Shell else branches must indent the following command body even when the header has no then or do token. Neighbor: Recognize the active else header as a shell body opener, preserving comment-aware keyword analysis. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r30-shell-else, hill-r30-shell-else-comment; target-rendered: hill-r30-shell-else, hill-r30-shell-else-comment; target-source: hill-r30-shell-else, hill-r30-shell-else-comment. Retained shared-state SHA-256 8ed8708debc3c80361dffa278f2e13c3a655480b9cb44092c761d517f53eb429. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. A complete if/else/fi fixture and a commented configured-width header pass policy and both keyboard modes. Existing shell block and retained core contracts pass.
- next: Continue the requested hill climb at round 31/50.

### WT-089 · 2026-11-14T21:03:20Z · Core hill climb round 31: Outdent ML closing end tokens
- agent: shared-editor
- local: 2026-11-15 05:03:20 +0800
- done: Candidate accepted. An end closing token in FSharp and OCaml must outdent the next line like the other keyword-closed language families. Neighbor: Apply end outdent to the ML dialects only, preserving Haskell and Elm policies that do not use this token. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r31-fsharp-end, hill-r31-ocaml-end; target-rendered: hill-r31-fsharp-end, hill-r31-ocaml-end; target-source: hill-r31-fsharp-end, hill-r31-ocaml-end. Retained shared-state SHA-256 8b2d450c29ec2b59a9d189af98eda4059bbd7ae2bc56063165164ba7273c3c55. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. FSharp and OCaml closing blocks pass all three target paths; existing arrow and other functional-language policies remain guards.
- next: Continue the requested hill climb at round 32/50.

### WT-090 · 2026-11-14T21:05:23Z · Core hill climb round 32: Indent Nim declaration sections
- agent: shared-editor
- local: 2026-11-15 05:05:23 +0800
- done: Candidate accepted. Standalone Nim declaration-section headers must indent the declarations that follow them. Neighbor: Recognize var, let, const and type section headers without treating inline declarations as new sections. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r32-nim-var-section, hill-r32-nim-type-section; target-rendered: hill-r32-nim-var-section, hill-r32-nim-type-section; target-source: hill-r32-nim-var-section, hill-r32-nim-type-section. Retained shared-state SHA-256 52eeadbaae9bd23cdde12c143ddff1261d5c7d48191957ebb65caebd13517fa8. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Commented var and configured-width type sections pass policy and both keyboard modes; procedure and retained language guards pass.
- next: Continue the requested hill climb at round 33/50.

### WT-091 · 2026-11-14T21:09:30Z · Core hill climb round 33: Indent Ruby rescue and ensure branch bodies
- agent: shared-editor
- local: 2026-11-15 05:09:30 +0800
- done: Candidate accepted. Ruby rescue and ensure branches must begin indented bodies just like else and when branches. Neighbor: Include active rescue and ensure branch headers in the Ruby block-opening policy. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r33-ruby-rescue, hill-r33-ruby-ensure; target-rendered: hill-r33-ruby-rescue, hill-r33-ruby-ensure; target-source: hill-r33-ruby-rescue, hill-r33-ruby-ensure. Retained shared-state SHA-256 f9352cb549672d4a922911040cc7b9ebe28e670c5b117c55079ed2ee8bc9bac7. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Both exception branches pass exact text, selection, insertion and history checks with default/configured widths; Ruby block and end guards pass.
- next: Continue the requested hill climb at round 34/50.

### WT-092 · 2026-11-14T21:13:04Z · Core hill climb round 34: Respect literal Makefile assignment operators
- agent: shared-editor
- local: 2026-11-15 05:13:04 +0800
- done: Candidate accepted. Literal Makefile recipe-prefix assignments must respect append, conditional and immediate assignment operators instead of treating all of them as replacements. Neighbor: Capture assignment operators, append to existing values, retain the built-in definition for conditional assignment, and support immediate literal operators. Frozen focused score 0 -> 18 across both products; retained regression guards passed. Targets: target-policy: hill-r34-make-append, hill-r34-make-conditional, hill-r34-make-immediate; target-rendered: hill-r34-make-append, hill-r34-make-conditional, hill-r34-make-immediate; target-source: hill-r34-make-append, hill-r34-make-conditional, hill-r34-make-immediate. Retained shared-state SHA-256 641053b8cf07ba76aa76599dfc8866d4a23dfc6a674623c0a121093320c31c58. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Append, conditional built-in definition and immediate assignment pass in both input modes. Existing prefix precedence, comments, escapes and reset guards pass; this is literal handling, not a full Make evaluator.
- next: Continue the requested hill climb at round 35/50.

### WT-093 · 2026-11-14T21:16:49Z · Core hill climb round 35: Exclude Rust character delimiters from continuation indentation
- agent: shared-editor
- local: 2026-11-15 05:16:49 +0800
- done: Candidate accepted. Completed Rust character literals must not contribute delimiters to code continuation indentation, while apostrophes in lifetimes remain code. Neighbor: Recognize bounded Rust scalar/escape character literals for fallback masking without adding apostrophes to automatic quote pairing. Frozen focused score 8 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r35-rust-character-brace, hill-r35-rust-character-bracket; target-rendered: hill-r35-rust-character-brace, hill-r35-rust-character-bracket; target-source: hill-r35-rust-character-brace, hill-r35-rust-character-bracket. Retained shared-state SHA-256 87ea1aa4bd4401153a73f7961961a5eef00c70b887e23707e0cdcf74faa65445. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Completed scalar/escape character literals are masked without enabling lifetime quote pairing. Round 34 historical hashes were audited after overlapping preparation triggered its tracked-cleanliness guard; both commits are valid and unchanged.
- next: Continue the requested hill climb at round 36/50.

### WT-094 · 2026-11-14T21:20:24Z · Core hill climb round 36: Respect Rust raw-string hash boundaries at the caret
- agent: shared-editor
- local: 2026-11-15 05:20:24 +0800
- done: Candidate accepted. Rust raw strings close only at a quote followed by the matching hash count; an internal quote must not enable code pairing or indentation. Neighbor: Recognize r/br raw-string openings, retain their exact hash-delimited closer, and disable backslash escaping within them. Frozen focused score 4 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r36-rust-raw-inner-quote, hill-r36-rust-raw-brace; target-rendered: hill-r36-rust-raw-inner-quote, hill-r36-rust-raw-brace; target-source: hill-r36-rust-raw-inner-quote, hill-r36-rust-raw-brace. Retained shared-state SHA-256 638d492ececcec9c73d698df267894bd1612b127ca6366a53974df3e0955dc6b. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Full-text raw boundaries override misleading truncated-prefix highlighter modes. Pairing after inner quotes and byte-raw brace/newline cases now pass all three paths; retained lifetime and character rules pass.
- next: Continue the requested hill climb at round 37/50.

### WT-095 · 2026-11-14T21:25:49Z · Core hill climb round 37: Retain ownership through nested block comments
- agent: shared-editor
- local: 2026-11-15 05:25:49 +0800
- done: Candidate accepted. Nested block comments in supported nested-comment languages must remain inactive after an inner closing marker. Neighbor: Track block-comment depth in the fallback scanner for the grammatical language families that allow nesting. Frozen focused score 8 -> 18 across both products; retained regression guards passed. Targets: target-policy: hill-r37-ocaml-nested-comment, hill-r37-rust-nested-comment, hill-r37-julia-nested-comment; target-rendered: hill-r37-ocaml-nested-comment, hill-r37-rust-nested-comment, hill-r37-julia-nested-comment; target-source: hill-r37-ocaml-nested-comment, hill-r37-rust-nested-comment, hill-r37-julia-nested-comment. Retained shared-state SHA-256 a4aef2bcceec7140d13dc158cc4aef1cfd687ea8f8aae6723dcf17c3536de704. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Nested OCaml, Rust and Julia targets pass in policy and both input modes. Full-text comment depth protects against truncated highlighter contexts; non-nested and closed comment guards remain intact.
- next: Continue the requested hill climb at round 38/50.

### WT-096 · 2026-11-14T21:34:24Z · Core hill climb round 38: Honor CSharp verbatim-string delimiters
- agent: shared-editor
- local: 2026-11-15 05:34:24 +0800
- done: Candidate accepted. CSharp verbatim strings use doubled quotes rather than backslash escaping, so code pairing must resume after a quote preceded by a literal backslash. Neighbor: Track verbatim string state and consume doubled quotes while treating backslashes as ordinary verbatim content. Frozen focused score 8 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r38-csharp-verbatim-close, hill-r38-csharp-verbatim-brace; target-rendered: hill-r38-csharp-verbatim-close, hill-r38-csharp-verbatim-brace; target-source: hill-r38-csharp-verbatim-close, hill-r38-csharp-verbatim-brace. Retained shared-state SHA-256 8861cd2b96f1afe6eb8a5053ccb1db1b2d446edfd97f8e30054a5a23fa1ea529. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. The fallback score improved from 8 to 12; both rendered/source targets and all guards passed. An initial development check used the display alias csharp where the catalog resolves cs; corrected within the same verbatim-string hypothesis before final evaluation. The initial check is retained in ignored round-38/candidate-alias-miss evidence.
- next: Continue the requested hill climb at round 39/50.

### WT-097 · 2026-11-14T21:39:10Z · Core hill climb round 39: Defer all public code routes during composition
- agent: shared-editor
- local: 2026-11-15 05:39:10 +0800
- done: Candidate accepted. All public code-editing entry points must defer composition input before planning edits or navigating out of a code block, including legacy which=229 events. Neighbor: Use a shared composition-event predicate before code navigation and edit planning, retaining normal Ctrl+Enter navigation and ordinary pairing. Frozen focused score 0 -> 4 across both products; retained regression guards passed. Targets: target-dom: hill-r39-code-planner-composition, hill-r39-code-navigation-composition. Retained shared-state SHA-256 a3c875fbc18ca8a100aacff4cbb6f5460a0b55dc94286804b3c80cba5ca6ec6e. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Both direct API contracts improved from 0 to 4 focused passes while normal pairing and Ctrl+Enter remained valid. These synthetic composition-event checks establish API behavior; no real Windows IME acceptance is claimed.
- next: Continue the requested hill climb at round 40/50.

### WT-098 · 2026-11-14T21:47:03Z · Core hill climb round 40: Distinguish regex literals from division continuations
- agent: shared-editor
- local: 2026-11-15 05:47:03 +0800
- done: Candidate accepted. JavaScript and TypeScript regex literals must mask character-class delimiters without hiding division-expression continuations. Neighbor: Recognize expression-position regex openings and track escapes/character classes in fallback scanning, preserving division operators. Frozen focused score 20 -> 30 across both products; retained regression guards passed. Targets: target-policy: hill-r40-regex-brace-class, hill-r40-regex-paren-class, hill-r40-division-call, hill-r40-typescript-return-regex, hill-r40-postfix-division-call; target-rendered: hill-r40-regex-brace-class, hill-r40-regex-paren-class, hill-r40-division-call, hill-r40-typescript-return-regex, hill-r40-postfix-division-call; target-source: hill-r40-regex-brace-class, hill-r40-regex-paren-class, hill-r40-division-call, hill-r40-typescript-return-regex, hill-r40-postfix-division-call. Retained shared-state SHA-256 c1b218fc8c82de5d208b4001d3f773e594cdc47b6375e7c51bdf3fc19b494e13. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All 5 targets passed in policy, rendered and source paths in both products (score 20 to 30). Complete fallback lexical scanning is authoritative for JavaScript/TypeScript editing; vendor highlighting had also misclassified postfix-increment division. Character classes and escapes remain masked, while normal and postfix division retain call continuation indentation.
- next: Continue the requested hill climb at round 41/50.

### WT-099 · 2026-11-14T21:53:37Z · Core hill climb round 41: Respect raw-string escapes and closing traversal
- agent: shared-editor
- local: 2026-11-15 05:53:37 +0800
- done: Candidate accepted. Go raw-string backticks close even when preceded by a literal backslash; raw-string escape state must also permit existing closing-quote traversal. Neighbor: Treat backslashes as ordinary content in Go backtick strings and expose lexical raw state to closer traversal, preserving escaped interpreted strings and existing CSharp verbatim strings. Frozen focused score 14 -> 30 across both products; retained regression guards passed. Targets: target-policy: hill-r41-go-raw-close-paren, hill-r41-go-raw-close-brace, hill-r41-go-raw-closer, hill-r41-go-interpreted-escape, hill-r41-csharp-verbatim-closer; target-rendered: hill-r41-go-raw-close-paren, hill-r41-go-raw-close-brace, hill-r41-go-raw-closer, hill-r41-go-interpreted-escape, hill-r41-csharp-verbatim-closer; target-source: hill-r41-go-raw-close-paren, hill-r41-go-raw-close-brace, hill-r41-go-raw-closer, hill-r41-go-interpreted-escape, hill-r41-csharp-verbatim-closer. Retained shared-state SHA-256 acd52094f79de5648c6ed5e51331dc91e3baa004eeb53b92203e8eb64cf13c87. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All 5 targets passed through both adapters and the fallback policy (score 14 to 30). The frozen cases cover Go backslash-literal closure and existing-backtick traversal, CSharp verbatim closer traversal, and an interpreted-string escape guard. No-op closer traversal retains the document version, and the next insertion/history checks passed.
- next: Continue the requested hill climb at round 42/50.

### WT-100 · 2026-11-14T21:58:54Z · Core hill climb round 42: Honor literal backslashes in shell single quotes
- agent: shared-editor
- local: 2026-11-15 05:58:54 +0800
- done: Candidate accepted. Shell single quotes close after literal backslashes and must restore code pairing outside the string. Neighbor: Disable backslash escaping in shell single-quoted lexical state only. Frozen focused score 8 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r42-shell-single-close-paren, hill-r42-shell-single-close-brace; target-rendered: hill-r42-shell-single-close-paren, hill-r42-shell-single-close-brace; target-source: hill-r42-shell-single-close-paren, hill-r42-shell-single-close-brace. Retained shared-state SHA-256 8140a99996d96bf2b2f108ff73e71b286c44c0a843e5f423d9621c5065df822c. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. Both focused cases passed across all three paths in both products (score 8 to 12), with all frozen guards passing. A separate direct-planner ANSI-C quoted-string guard also passed, preserving backslash escapes for the dollar-prefixed form.
- next: Continue the requested hill climb at round 43/50.

### WT-101 · 2026-11-14T22:03:52Z · Core hill climb round 43: Distinguish doubled-quote content from string terminators
- agent: shared-editor
- local: 2026-11-15 06:03:52 +0800
- done: Candidate accepted. PowerShell single-quoted strings treat backticks literally and doubled quotes as content; closer traversal must distinguish those escapes from actual string terminators. Neighbor: Use raw doubled-quote state for PowerShell single quotes and derive closing-quote identity from complete scanner tokens, retaining CSharp verbatim-string escaping. Frozen focused score 14 -> 36 across both products; retained regression guards passed. Targets: target-policy: hill-r43-powershell-single-close-paren, hill-r43-powershell-single-close-brace, hill-r43-powershell-single-closer, hill-r43-powershell-doubled-context, hill-r43-powershell-doubled-quote, hill-r43-csharp-doubled-quote; target-rendered: hill-r43-powershell-single-close-paren, hill-r43-powershell-single-close-brace, hill-r43-powershell-single-closer, hill-r43-powershell-doubled-context, hill-r43-powershell-doubled-quote, hill-r43-csharp-doubled-quote; target-source: hill-r43-powershell-single-close-paren, hill-r43-powershell-single-close-brace, hill-r43-powershell-single-closer, hill-r43-powershell-doubled-context, hill-r43-powershell-doubled-quote, hill-r43-csharp-doubled-quote. Retained shared-state SHA-256 a4e904e3151fcc7ff8185d1e514935d7e68bdff595455eaba54fd0362f1dc54d. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All 6 frozen targets passed across both products (score 14 to 36). Backticks remain literal in PowerShell single quotes, doubled quote spans retain string ownership, true closers traverse without a document transaction, and escaped quotes insert literal text. Additional independent direct-planner selection-boundary checks passed for PowerShell and CSharp without changing frozen fixtures.
- next: Continue the requested hill climb at round 44/50.

### WT-102 · 2026-11-14T22:23:58Z · Core hill climb round 44: Retain indentation after completed inline Ruby blocks
- agent: shared-editor
- local: 2026-11-15 06:23:58 +0800
- done: Candidate accepted. Ruby blocks completed by end on their opening line must retain surrounding indentation. Neighbor: Suppress Ruby keyword increase for an active terminal end token. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-policy: hill-r44-ruby-inline-class, hill-r44-ruby-inline-method; target-rendered: hill-r44-ruby-inline-class, hill-r44-ruby-inline-method; target-source: hill-r44-ruby-inline-class, hill-r44-ruby-inline-method. Retained shared-state SHA-256 e87acb8658d36b1c5749a4150e4540ea743f564268ef6e90d0db0b1170729a6c. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All Ruby targets and frozen guards passed (score 0 to 12). A separate broader rendered integration check found 39/40 passes in each product: indented-opening-fence exposed round-22 raw-fence preservation without body-indent compensation. The subsequent source checks did not run because the wrapper stopped at that failure. Round 45 will freeze stronger independent fence/body preservation oracles and repair that source-mapping defect.
- next: Continue the requested hill climb at round 45/50.

### WT-103 · 2026-11-14T23:12:18Z · Core hill climb round 45: Preserve fenced code source without losing body indentation
- agent: shared-editor
- local: 2026-11-15 07:12:18 +0800
- done: Candidate accepted. Retaining an indented source fence requires body-indent compensation and exact unchanged-row spelling; preserved markers must remain safe for new body lines and shorter markers in unclosed bodies. Neighbor: Map unchanged body rows to their raw spelling, prefix changed rows with the retained opening indentation, and validate delimiter length and original closure before preserving source fields. Frozen focused score 0 -> 12 across both products; retained regression guards passed. Targets: target-dom: hill-r45-fence-body-indent, hill-r45-fence-unchanged-body-spelling, hill-r45-fence-delimiter-safety, hill-r45-unclosed-short-marker-body; target-rendered-fences: indented-opening-fence, indented-fence-python-body. Retained shared-state SHA-256 5597e8b294656625868dd1dcca161bcc72b94a906682825380191800cb82f0c3. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. The independently corrected indented-opening-fence oracle preserves untouched source rows; an additional logical-indentation fixture protects two-space fence compensation. A first baseline with a serialized fixture helper scope error was archived and repaired without changing case IDs or expected values. Recording then identified two reproduced keyboard targets incorrectly classified as incumbent guards; the unrecordable plan and measurements were archived, these same two case IDs were partitioned into target-rendered-fences without changing any fixture or assertion, and the incumbent and identical candidate were fully rerun. The recordable comparison improved from 0 to 12 with all guards passing. All four focused DOM cases, all 41 rendered base cases, all 22 source-specific cases, all 154 language policies, retained DOM/transaction guards and source-work bounds passed through both adapters. New logical rows receive the retained outer indentation; unchanged rows, line endings, info spelling, unclosed ownership and safe fence lengths are preserved.
- next: Continue the requested hill climb at round 46/50.

### WT-104 · 2026-11-14T23:22:56Z · Core hill climb round 46: Classify pending code bodies from complete lexical spans
- agent: shared-editor
- local: 2026-11-15 07:22:56 +0800
- done: Candidate accepted. The shared pending-body decision must indent Nim object/enum declarations and incomplete CoffeeScript arrow bodies while completed inline then suites, including quoted values, retain their current level; comment-only bodies remain pending. Neighbor: Refine pending-body classification for type assignment headers and complete inline suites using complete comment spans, preserving configured indentation widths and string-operand boundaries. Frozen focused score 18 -> 54 across both products; retained regression guards passed. Targets: target-policy: hill-r46-nim-object-body, hill-r46-nim-enum-body, hill-r46-nim-ref-object-body, hill-r46-coffee-inline-if, hill-r46-coffee-inline-unless, hill-r46-coffee-inline-arrow, hill-r46-coffee-inline-string, hill-r46-coffee-pending-comment, hill-r46-coffee-pending-block-comment; target-rendered: hill-r46-nim-object-body, hill-r46-nim-enum-body, hill-r46-nim-ref-object-body, hill-r46-coffee-inline-if, hill-r46-coffee-inline-unless, hill-r46-coffee-inline-arrow, hill-r46-coffee-inline-string, hill-r46-coffee-pending-comment, hill-r46-coffee-pending-block-comment; target-source: hill-r46-nim-object-body, hill-r46-nim-enum-body, hill-r46-nim-ref-object-body, hill-r46-coffee-inline-if, hill-r46-coffee-inline-unless, hill-r46-coffee-inline-arrow, hill-r46-coffee-inline-string, hill-r46-coffee-pending-comment, hill-r46-coffee-pending-block-comment. Retained shared-state SHA-256 1d9ad06d5fd6098e843fea50a30d170e02dd5fc9b61eb12f26593bd51d418ab2. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All nine independent targets passed through fallback policy, rendered input and source input in both adapters (18 to 54), with all established guards passing. Nim object/ref-object/enum assignment headers now add the configured indentation unit. CoffeeScript completed inline then suites retain their level, including quoted values; terminal arrow bodies and comment-only bodies remain pending. Complete closing comment tokens remain masked as comments, allowing inline-body classification to ignore closed block comments without hiding string-closing quotes that identify operands. The frozen fixtures explicitly cover configured width two, terminal arrows, strings, line comments and closed block comments.
- next: Continue the requested hill climb at round 47/50.

### WT-105 · 2026-11-14T23:30:39Z · Core hill climb round 47: Respect comment delimiter lines and in-token carets
- agent: shared-editor
- local: 2026-11-15 07:30:39 +0800
- done: Candidate accepted. Comment spans must retain their lexical ownership through closing delimiters; MATLAB block markers require otherwise blank lines, and completed comments must not affect active-code brackets or regexp positioning. Neighbor: Configure line-bound MATLAB comments, mask complete closing comment spans, and retain the prior comment mode for carets inside a consumed closing token; preserve string-operand division behavior. Frozen focused score 46 -> 60 across both products; retained regression guards passed. Targets: target-policy: hill-r47-matlab-line-pair, hill-r47-matlab-line-indent, hill-r47-matlab-block-pair, hill-r47-matlab-inline-opener, hill-r47-matlab-inline-closer, hill-r47-matlab-closing-span, hill-r47-js-comment-regexp, hill-r47-haskell-comment-record, hill-r47-js-string-division, hill-r47-coffee-closing-span; target-rendered: hill-r47-matlab-line-pair, hill-r47-matlab-line-indent, hill-r47-matlab-block-pair, hill-r47-matlab-inline-opener, hill-r47-matlab-inline-closer, hill-r47-matlab-closing-span, hill-r47-js-comment-regexp, hill-r47-haskell-comment-record, hill-r47-js-string-division, hill-r47-coffee-closing-span; target-source: hill-r47-matlab-line-pair, hill-r47-matlab-line-indent, hill-r47-matlab-block-pair, hill-r47-matlab-inline-opener, hill-r47-matlab-inline-closer, hill-r47-matlab-closing-span, hill-r47-js-comment-regexp, hill-r47-haskell-comment-record, hill-r47-js-string-division, hill-r47-coffee-closing-span. Retained shared-state SHA-256 09d6d3d879b898e100a166d82d7a2ef6ae8e6b1464b4edb1069bd606b56559fc. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All ten frozen targets passed in fallback policy, rendered input and source input through both adapters (46 to 60), with all established guards passing. MATLAB percent comments and percent-brace blocks are configured through shared policy; both block delimiters require otherwise blank physical lines. A generic marker-boundary matcher is reused for opening, nesting and closing decisions. Carets inside consumed multi-character closing comment tokens retain the prior comment mode and closer, as verified for MATLAB and CoffeeScript. Complete closing-comment masking from round 46 is retained; JavaScript post-comment regexp recognition, string-operand division and Haskell record-brace continuation remain valid. MATLAB editing uses complete fallback lexical state to enforce line boundaries consistently with and without vendor highlighting.
- next: Continue the requested hill climb at round 48/50.

### WT-106 · 2026-11-14T23:35:37Z · Core hill climb round 48: Apply Fortran comment syntax to shared code editing
- agent: shared-editor
- local: 2026-11-15 07:35:37 +0800
- done: Candidate accepted. Fortran exclamation comments must suppress code pairing and delimiter continuation indentation. Neighbor: Use the Fortran line-comment marker and disable inapplicable C block-comment syntax in fallback policy. Frozen focused score 8 -> 18 across both products; retained regression guards passed. Targets: target-policy: hill-r48-fortran-comment-pair, hill-r48-fortran-comment-indent, hill-r48-fortran-active-c-markers; target-rendered: hill-r48-fortran-comment-pair, hill-r48-fortran-comment-indent, hill-r48-fortran-active-c-markers; target-source: hill-r48-fortran-comment-pair, hill-r48-fortran-comment-indent, hill-r48-fortran-active-c-markers. Retained shared-state SHA-256 5f7eabd12a4cd3d1768d38ab5589ab3e2f12175f6afe7182b633a65914c45510. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All three targets passed in policy, rendered input and source input through both adapters (8 to 18), with all established guards passing. The canonical fortran policy and f90 catalog alias recognize exclamation line comments and disable C block-comment markers. Comment brackets do not trigger pairing or continuation indentation, while C-like operator text leaves following code active. Existing settings and indentation widths remain authoritative.
- next: Continue the requested hill climb at round 49/50.

### WT-107 · 2026-11-14T23:39:58Z · Core hill climb round 49: Match all supported PHP line comment markers
- agent: shared-editor
- local: 2026-11-15 07:39:58 +0800
- done: Candidate accepted. PHP hash comments and slash comments must both retain comment ownership during pairing and indentation. Neighbor: Represent line-comment alternatives explicitly and match either supported PHP marker in fallback scanning. Frozen focused score 10 -> 18 across both products; retained regression guards passed. Targets: target-policy: hill-r49-php-hash-pair, hill-r49-php-hash-indent, hill-r49-php-slash-guard; target-rendered: hill-r49-php-hash-pair, hill-r49-php-hash-indent, hill-r49-php-slash-guard; target-source: hill-r49-php-hash-pair, hill-r49-php-hash-indent, hill-r49-php-slash-guard. Retained shared-state SHA-256 64d2c07f37a64dc7cdba441ff200f9b0867e868333bded69c90e3c9ada9a35d7. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All three frozen targets passed through policy, rendered input and source input in both products (10 to 18), with all established guards passing. A generic line-comment alternatives matcher preserves existing string-valued policies and supports the PHP slash and hash markers together. The slash-comment positive control prevents replacement of existing comment syntax. Matched token lengths remain exact for both one- and two-character markers, and bracket/indent preferences still govern active code.
- next: Continue the requested hill climb at round 50/50.

### WT-108 · 2026-11-14T23:44:00Z · Core hill climb round 50: Honor Dockerfile comment-line boundaries
- agent: shared-editor
- local: 2026-11-15 07:44:00 +0800
- done: Candidate accepted. Dockerfile hash comments apply only at the first non-whitespace position; comment lines suppress editing syntax while inline hashes, JSON arrays and C-like operator text remain active code. Neighbor: Configure Dockerfile line comments through a generic line-start policy and disable C block comments, preserving active delimiter continuation. Frozen focused score 16 -> 36 across both products; retained regression guards passed. Targets: target-policy: hill-r50-docker-comment-pair, hill-r50-docker-comment-indent, hill-r50-docker-indented-comment, hill-r50-docker-inline-hash, hill-r50-docker-json-array, hill-r50-docker-active-c-markers; target-rendered: hill-r50-docker-comment-pair, hill-r50-docker-comment-indent, hill-r50-docker-indented-comment, hill-r50-docker-inline-hash, hill-r50-docker-json-array, hill-r50-docker-active-c-markers; target-source: hill-r50-docker-comment-pair, hill-r50-docker-comment-indent, hill-r50-docker-indented-comment, hill-r50-docker-inline-hash, hill-r50-docker-json-array, hill-r50-docker-active-c-markers. Retained shared-state SHA-256 15fc57ac730b776c77be9ef825c8c5e03eae5032cf5f81689b1a029926d0e1dc. Public before/candidate evidence and the ordered decision are under docs/core-hillclimb/. Shared manifest/resource identities verified in both repositories. All six independent targets passed in policy, rendered input and source input through both adapters (16 to 36), with all established guards passing. Canonical dockerfile and the docker alias now use hash comments only at the first non-whitespace position, and inapplicable C block markers are disabled. A generic line-start policy reuses the shared comment-boundary helper. Indented comments suppress pairing, while inline hashes, JSON arrays and C-like operator text remain active. Inspection of the packaged Dockerfile grammar confirmed its unanchored hash-comment mode; complete fallback lexical state is therefore authoritative for Dockerfile editing. The pinned highlighter bundle remains the rendering registry. Exactly 50 recorded rounds are now complete; no round 51 will be started.
- next: Complete the final fifty-round historical and current-state audit; do not start another refinement round.

### WT-109 · 2026-11-15T00:16:20Z · Complete the fifty-round shared editor audit
- agent: shared-editor
- local: 2026-11-15 08:16:20 +0800
- done: Completed exactly 50 ordered, evidenced rounds in both products: 49 accepted and one rejected/restored (round 21). The complete historical audit passed all retained core/fixture hashes, source-state chaining and required author/committer identities. Final broad browser validation, full DOM refinement contracts and expanded rendered/source fallback input checks passed in both adapters. All 185 packaged highlighter modules, 161 aliases and 25 grammar/token/multiline samples passed; shared core, catalog and highlighter bytes are identical and parse as ES5. MSBuild 14 Debug x64 builds passed with 73 Typora and 72 Obsidian web resources matched against current source; registered development package paths and Status=Ok were confirmed. Fresh native window selection/rehydration, activation, accessibility capture, screenshot capture/retry and unified interface attempts returned no accessibility state and capture-channel timeouts. No native keyboard fixture was applied, and native focus, running JavaScript identity, pairing/indentation, caret/history, layout and real Windows IME remain unverified. Report, actual case counts, commands, resource hashes and limitations are in docs/core-hillclimb/final-report.md and docs/core-hillclimb/final/evidence.json. The peer pre-existing untracked test directories were preserved. The final summary initially collected normal source replay output for the fallback step; it was corrected to source-fallback.json before publication after validating all 44 executed IDs, passed results, beforeinput=false and current-run timestamps. No core, fixture or executed test changed.
- next: The requested fifty-round refinement is complete; do not start round 51. Native host acceptance requires a working observation and focus/readback interface. Source coloring overlay, nested source containers and other editor-plan scopes remain separate.

### WT-110 · 2026-11-16T15:50:33Z · Make UWP release validation reproducible and strict
- agent: A-BenLi06
- local: 2026-11-16 23:50:33 +0800
- done: Replaced fixed MSBuild/signing-machine assumptions with discovered or explicitly configured toolchains and signing. Requested targets now fail when unavailable unless a development-only partial run is explicit; formal release prohibits skipped/unsigned/partial results. Distribution artifacts are limited to the current platform matrix. Added environment bootstrap documentation and registered lifecycle/source-refresh regressions. Checks: 46 build-policy assertions passed, signing-missing negative control passed, ARM64 strict preflight correctly failed, and unsigned non-deploying Debug x64 Build passed. No signed release package or on-device acceptance is claimed.
- next: Finish file lifecycle and editor regressions, refresh assets, then recompile the final host changes.

### WT-111 · 2026-11-16T15:58:55Z · Fix document persistence transactions, footnote fidelity and source input scheduling
- agent: A-BenLi06
- local: 2026-11-16 23:58:55 +0800
- done: Scope: New/Open/Recent/Reload/drop/backup now honor asynchronous confirmation and successful file writes. Saves use a serialized queue, document epoch, explicit native file token and immutable text/title snapshot; canceled/failed/incomplete writes block switching, later edits remain dirty, queued Save follows accepted Save As, and stale callbacks cannot rename/rebind replacement documents. Native activation/share use ScriptNotify acceptance rather than the immediate Promise string. Retained StorageFile access survives clearing recent entries; reload refreshes bytes after Save in confirmation. Document replacements isolate history and core identity. Footnote dialogs patch original definition ranges and preserve unrelated source; shared-reference rename separates the edited reference. Source-mode typing coalesces parsing/panels with 100 ms idle and 400 ms maximum wait; text/dirty/history remain immediate and semantic/read/save boundaries flush. Browser plugin not available; real-page Chromium CDP regressions were used with mocked OS write/picker boundaries. Checks passed with exit 0: file lifecycle regression including Save As queue/title/stale-read/drop/history cases; sandbox extensions 100; parser 425; smoke 748; all 22 source-only cases plus representative language cases and 3 beforeinput-disabled fallback cases; full source-refresh large-document work counts; 29 projection lifecycle checks; async renderer; core unit; harness negative controls; command sweep; shared-core hashes and asset tokens. Final non-deploying unsigned Debug x64 Build passed with final MainPage SHA256 e9c83cbc3051bf7b6bdf536af8a35e76d425b25e147afefb36b546d5366c9898 (artifacts/native-file-lifecycle-build.log). An initial final rerun hit browser startup timeout under environmental load; the 60000 ms startup-budget rerun executed and passed. MSBuild node reuse is disabled for finite validation subprocesses.
- next: Real installed EdgeHTML file save/reopen/cancel and Windows IME acceptance, signed Release packages for explicitly delivered platforms, broader module extraction and remaining free-form auxiliary-source preservation remain separate work; none is claimed by browser checks or Debug compilation.

### WT-112 · 2026-11-17T06:19:23Z · Productize ZenMD UWP and separate experimental Obsidian delivery
- agent: A-BenLi06
- local: 2026-11-17 14:19:23 +0800
- done: Renamed the single-document product to ZenMD UWP 0.2.0.0 preview while retaining package family, publisher, storage and legacy backup compatibility. Implemented native managed image attachments with folder consent, committed bytes before insertion, MIME-based extensions, source-preserving local preview, retryable resolution, portable Save As/HTML/share/document backup, autosave image recovery and explicit converted-copy history boundary. Restored backups require a file save across restart. Added offline help, optional configured support link, document-free diagnostic reports, native export completion handling, system/explicit language parity and stacked modal focus/selection restoration. Removed repository/toolchain explanations and inaccurate folder/Word/native-docx claims from normal settings. Added configurable source/build/resource provenance, fresh architecture outputs, exact package asset checks, preserved upgrade identity, branded assets and matching dependency notices. Packaged standalone reusable Core contract/example/isolation tests; both products retain independent adapters/storage. Obsidian experimental classification, honest current-note backup labels and release safeguards are committed separately as 84fa9de. Passed: final focused productization, image portability, file lifecycle, core isolation/unit, release metadata/provenance and 46 build-policy assertions; parser 425 and browser smoke 751; command sweep 86 registrations/19 safe executions/0 failures; shared Core equality; syntax/diff checks. Unsigned Debug x64 bundle built and byte-audited against 86 editor/Core/vendor/metadata/notices assets plus 6 tile images and the compiled native entrypoint. A mid-build code-change probe was correctly rejected and superseded. The broad automated replay and native launch self-test are still running and will have a separate acceptance entry. Current generated metadata truthfully records a modified development snapshot; provenance will be regenerated after immutable source commits.
- next: Finish broad replay and native evidence, record limitations and final source provenance. Formal signed delivery still needs explicit signing configuration; ARM64 needs a compatible UWP workload. Support destination and signing identifiers requested from the user; preview remains the configured channel.

### WT-113 · 2026-11-17T06:28:25Z · Verify ZenMD product flows, broad editor replay and native disk roundtrip
- agent: A-BenLi06
- local: 2026-11-17 14:28:25 +0800
- commits: a6d6ca1,84fa9de
- done: Broad SKIP_UWP_BUILD=1 validation completed exit 0, log artifacts/productization/validation.log: harness, metadata, build policy, file lifecycle, command registration, shared Core/selection/input/highlight, 185 pure code policies, 68 structural, 226 visual code, 9 no-beforeinput code, 207 source code cases, source refresh/performance and 29 projection lifecycle checks, syntax/history, async, native-host source, smoke 751 and parser 425. Focused final productization/image/standalone tests passed separately and are integrated in the runner for future runs. UI QA used Chromium/CDP because Browser plugin is unavailable, real index route at 1280x800 and 800x640; page identity/nonblank/no error overlay/console/keyboard interaction/screenshot checks passed. External temporary screenshot evidence includes zenmd-qa-iJ3UBd. Fresh frozen-source unsigned Debug x64 bundle byte audit passed 86 editor/Core/vendor/metadata/notices assets, 6 tile images and managed executable. Real EdgeHTML selftest completed 2026-11-17T06:25:18Z (+00:00); all native image collision, bytes, MIME extension, completed Markdown write, outside-folder rejection, readiness and document-unchanged checks passed. Reports artifacts/zenmd-final-unsigned-package-verification.json, artifacts/zenmd-final-loose-native-verification.json and artifacts/vs2015-native/image-native-final-report.json. Existing draft/title/mode remained unchanged; temporary native fixtures/tokens removed and normal launch restored. Native debugging first hit unavailable VS automation; bounded direct activation then exposed stale loose managed entrypoint. Refreshed only the correct AppX/entrypoint managed assembly from audited build, not the CoreCLR launcher. The registered development package remains version 0.1 with its old OS caption: no installed-branding or retained-data upgrade claim. Resource digest f76cdabbd681d595f087cb4d5eea3ea7c5a508b8f7a5207bdc311e5b93173e35; managed executable SHA256 f4af783b7cb7af25008009ba7e3021e8af4b9b3975e93b9c04a0704c4580d1bf. No signed Release ZIP was produced or published.
- next: Refresh generated provenance from this immutable source/acceptance commit. ZenMD remains preview pending signing/support configuration and signed install/upgrade, actual folder consent, receiver PDF/Word, screen reader/IME and target-device acceptance. Obsidian remains experimental with its vault lifecycle gaps explicitly unchanged.

### WT-114 · 2026-11-17T06:29:07Z · Stamp ZenMD preview provenance from immutable accepted source
- agent: A-BenLi06
- local: 2026-11-17 14:29:07 +0800
- commits: a6d6ca1,02ad8ff
- done: Generated release metadata from clean source commit 02ad8ff (sourceDirty=false), then refreshed all content-addressed script/style references and version.txt. Product remains ZenMD UWP 0.2.0.0 preview; packaged resource digest remains f76cdabbd681d595f087cb4d5eea3ea7c5a508b8f7a5207bdc311e5b93173e35, identical to the byte-audited and native-tested implementation. Metadata clean-current-source validation with --release passed before this log-only provenance commit; this does not provide signing configuration or certify a signed release. This follow-up contains generated provenance/token changes and the required walkthrough entry; sourceRevision deliberately names the preceding immutable source/acceptance commit. Formal packaging regenerates metadata from its selected clean HEAD as documented. No editor/native behavior changed, so the completed focused/broad/native acceptance remains applicable to the resource digest.
- next: Package current provenance for unsigned diagnostics only. Signed stable distribution remains pending actual signing/support settings and the explicit installation/upgrade/device/receiver acceptance described in docs/release-and-support.md.

### WT-115 · 2026-11-17T08:28:11Z · Start public versions at 0.2.0 with automatic patch-only iteration
- agent: A-BenLi06
- local: 2026-11-17 16:28:11 +0800
- done: Changed both public product baselines from four components to 0.2.0. Added automatic final-component increments for changed canonical product/native/build/release inputs; repeated builds, timestamp/revision stamping and cache-token changes do not consume versions. Major/minor stay unchanged, numeric overflow fails rather than carrying. Legacy four-to-three component conversion establishes 0.2.0 without an extra bump. Public About/release/ZIP versions are three components; native manifests, assemblies and package paths append fixed .0 (0.2.11 -> 0.2.11.0). Distribution and installer metadata record/validate both forms, including actual generated PowerShell VerifyOnly and negative mismatch fixtures. Malformed previous metadata and overflow fail before changing tracked product/native files. Expanded source fingerprint to native XAML/project/config/debug harness and release/build helpers. Persisted iteration workflow in AGENTS and release docs: generate automatic version before the completed source commit, then stamp clean provenance without a second bump. Passed release-policy integration fixtures including real file edits, 9->10->11, consecutive distinct payloads, repeated generation, explicit advances, binary/native/release changes, malformed state and overflow; actual installer verification plus invalid version/name/hash cases; build planner 46; rendered productization/focus/recovery checks with About reading three-component version; source/token/metadata and shared Core equality checks. Real main --write+token generation executed twice and retained public 0.2.0, physical 0.2.0.0. Obsidian matching batch committed separately as 1bdc6ad, with 757 browser smoke assertions and experimental channel preserved. No editor/Core behavior or signing status changed; no new native packages or installation/upgrade claim.

### WT-116 · 2026-11-18T07:51:44Z · Polish ZenMD UWP 0.2.1: bilingual UI localization, Obsidian Night skin/CSS fixes, Preferences full-viewport & cross-tab search, Write-mode commands & status tracking, keyboard-accessible menus, shortcut de-collision, and UWP export settings parity
- agent: A-BenLi06
- local: 2026-11-18 15:51:44 +0800
- done: Completed product polish iteration advancing ZenMD UWP from 0.2.0 to 0.2.1 preview (internal UWP package/assembly version 0.2.1.0, resources digest 188cedf4f0c0a81d8ce632b3, editor asset token assets-0d56f365d3b4dfe4a03fa0ed). Root causes fixed: (1) Theme and CSS cascade: scoped Obsidian light tokens under [data-ui=obsidian][data-theme=github] and fixed stale [data-theme=dark] selectors to [data-theme=night] for Obsidian dark surface (--bg:#1e1e1e), kbd, mark, search-hit, and scrollbars; corrected .preview.hide-code-line-no to #preview.hide-code-line-no / .markdown-body.hide-code-line-no; added EdgeHTML flex-gap fallbacks for .editor-toolbar/.settings-actions and .menu-item:focus-visible styling. (2) English default & live bilingual localization: set initial .app-shell data-theme to github and converted all HTML/commands/menus/dialogs/prompts to English defaults with full 276-key data-i18n* and 87-command COMMAND_ZH parity, adding selectable uiLang (en, zh-CN, auto) and expanded spellLang list; refactored buildMenuBar() with in-place updateMenuBarLabels() so live language/shortcut/reset updates preserve menu DOM node identity (#undoBtn/#redoBtn). (3) Preferences & shortcuts: fixed .prefs-panel full-viewport sizing (max-width:none), styled .prefs-close, added cross-tab bilingual applyPrefsSearch() with #prefsSearchEmpty, synchronized fontAuto reset (17px preview / 15px source), separated shortcuts default Ctrl+Shift+/ from comment Ctrl+/, fixed </button> closing tag in renderShortcutsList(), fixed multi-modifier regex in normalizeShortcutMap, and added #shortcutsResetBtn + conflict clearing on rebind. (4) Write mode & native UWP parity: updated updateCursor(preferSource) and handleSelectionChange() for Write/Read selection and Ln/Col tracking without clobbering source-focused assertions; overhauled runVisualCommand() for inline code (no longer formatBlock pre), underline, superscript/subscript (preserving data-md-html-inline), mark, inlineMath, clearFormat, async link range restoration, table/codeblock/mathblock/callout/hr/image insertion, and Read-mode mutation guards; guarded Ctrl+E and bare / in handleVisualKeydown(); added Menubar Arrow/Home/End/Escape focus management and aria-checked state; forwarded exportDirMode (inDocs) and exportReveal to native saveHtml/savePlainText handlers in app.js and uwp/MarkdownStudio.Uwp/MainPage.xaml.cs. (5) Stabilized tests/run-editor-source-refresh.mjs by settling one rAF+macrotask after initial 1000-paragraph source-mode layout before timing the typing burst (observed on clean HEAD as well) and expanded tests/run-productization.mjs. Verified without touching shared/editor-core/*: i18n/ES5 parity check (276 htmlKeys, 87 cmds), edgehtml-compat.mjs, sync-editor-core.mjs, MSBuild Debug|x64 build, and full SKIP_UWP_BUILD=1 node tests/run-validation.mjs (release metadata/identity/distribution/build-plan 46, harness, file lifecycle, image portability, expanded productization, standalone core, command sweep 87/80/19, 185 code policies/highlighters, DOM selection 50, source refresh 3/3 + suite, smoke 757, parser regression 425), plus read-only release-metadata and update-editor-version checks.
- 坑: normalizeShortcutMap used ^(Ctrl|Alt|Shift|Meta)\+(Ctrl|Alt|Shift|Meta\+)*[A-Za-z0-9]$ where Meta\+ was grouped onto Meta alone, silently dropping multi-modifier custom shortcuts like Ctrl+Alt+K; fixed with ^(?:(?:Ctrl|Alt|Shift|Meta)\+)+.
- 坑: Wiping #menuBar innerHTML on live language/shortcut updates or workspace reset detached element references like #redoBtn held across operations; updating labels/keys in place via updateMenuBarLabels() preserves DOM identity and disabled state.
- 坑: tests/run-editor-source-refresh.mjs started its 100ms typing-burst timer immediately after synchronously loading a 1000-paragraph textarea in source mode, starving setTimeout(100) behind ~330ms of initial Chromium layout (reproduced 3/3 on clean HEAD); awaiting one rAF+macrotask before starting the burst makes measurement deterministic.
- next: If preparing a formal Store/sideload release, run multi-architecture signed Release builds when signing credentials/workloads are configured and verify updated UWP workflows on device in EdgeHTML.

### WT-117 · 2026-11-19T12:24:31Z · Fix Write-mode Enter, protect pending edits during Save As, and complete two lint passes
- agent: A-BenLi06
- local: 2026-11-19 20:24:31 +0800
- done: Fixed Enter while inline code, links and other inline elements expose raw Markdown. Commit inline source before splitting rendered content, account for the complete link destination when restoring offsets, and remove empty underline fragments created by Range extraction. Newly inserted paragraphs receive the active highlight and a column indicator while they have no source-line mapping. Added 14 real-keyboard cases covering ordinary paragraphs, code, links, underline and strong text with and without beforeinput, subsequent insertion and undo/redo.
Fixed a portable Save As data-loss race by flushing pending visual input before comparing the acknowledged snapshot. A baseline replay against 8ebc9de replaced the newest visible text with Original and incorrectly cleared dirty state. The repaired flow retains the latest edit and original file binding. Also flush pending input before the unload decision, cancel obsolete draft timers when saving, and display unsaved state accurately with autosave disabled. Extended file lifecycle and image portability regressions.
Completed two static-analysis passes. The first diagnostic sweep covered 63 existing JavaScript files and identified duplicate declarations, unused code, redundant escapes and cleanup validation inside finally. Added a pinned ESLint 10 configuration with explicit browser, CommonJS and Node environments and npm run lint. Removed nine unused functions and redundant assignments, clarified intentional control-character regexes and empty-catch fallbacks, and moved cleanup-target validation before test execution. Final ESLint result covers 65 scripts with zero errors and zero warnings. Python compilation passed for 17 scripts, PowerShell parsing for five scripts, and XML parsing for four host files.
Full SKIP_UWP_BUILD=1 node tests/run-validation.mjs passed with exit code 0, including file lifecycle, image portability, productization, command sweep, standalone Core, 185 code policies, DOM selection (50 assertions), input, 14 Enter cases, 68 structural cases, 226 rendered-code cases, nine fallback-code cases, 207 source-code cases, source refresh, 29 source invalidation/lifecycle checks, syntax, async rendering, smoke (757 assertions) and parser regression (425 assertions). Browser plugin not available, so checks reused Chromium/CDP on localhost. Chrome 157.0.8103.39 and Node 24.16.0 ran on Windows with PowerShell 7. Product QA covered 1280x800 and 800x640 windows with page identity, meaningful content, focus/selection, console and screenshot checks.
MSBuild 14 Debug x64 compilation passed with package generation and signing disabled. Current app.js, styles.css, release metadata and Core hashes match both Debug output and loose AppX assets. Native EdgeHTML keyboard/IME interaction, installed application behavior and physical StorageFile writes were not exercised in this iteration.
Synchronized the complete Core package with obsidian-uwp-wt and verified identical manifests. Sister commit a30345d passed Core transactions, 185 code policies, standalone isolation, 372 parser assertions and five fallback paragraph/heading cases. Generated ZenMD 0.2.2 public metadata and matching editor resource tokens.
Evidence is in artifacts/validation-enter-save.txt, artifacts/lint-round-1.json, artifacts/lint-round-2.json, artifacts/save-baseline-repro.txt and artifacts/build-enter-save.txt. Enter screenshot is C:/Users/ben_l/AppData/Local/Temp/zenmd-enter-AEzPrF/link-enter.png. Product screenshots are in C:/Users/ben_l/AppData/Local/Temp/zenmd-qa-agWuEN. The verified scope is accepted for this local source iteration.

### WT-118 · 2026-11-20T03:05:42Z · Polish About, support feedback and offline open-source licenses
- agent: A-BenLi06
- local: 2026-11-20 11:05:42 +0800
- done: Expanded About with product-configured name, public version, localized release channel, publisher and supported Windows. Added document/data guidance, update and support guidance, version copying and an Open-source licenses entry. Localized new fields, diagnostics labels and status values in English and Simplified Chinese. Replaced About's grid layout with compatible flex rows and styled its actions for light/dark themes and narrow windows.
Added Help and About entry points for an offline license reader. Component versions and source URLs come from the existing vendor manifests. Five complete license/notice files are embedded verbatim, with normalized text line endings, along with THIRD_PARTY_NOTICES.md. The reader covers highlight.js, KaTeX, Mermaid, Mermaid's bundled attributions and DOMPurify's dual-license text. The new generator checks that the browser asset matches its source files. Added that check to validation and UWP builds, included the generated asset in the project and package-byte checks, and versioned its resource URL. Project source redistribution terms remain unspecified because this repository has no selected project license.
Reused managed modal navigation for Tab, Escape, nested accessibility and focus/selection restoration. Fixed the clipboard fallback by keeping its temporary textarea inside the active dialog's focus boundary. Support exports now show pending, success, cancellation, incomplete-write and failure feedback within About, including the native failure reason. Version copies and support reports exclude document contents and file details. Each selected license document gets a fresh reading container so an unfinished keyboard scroll from the previous document cannot move it away from its first line.
Validation passed for npm run lint, node tools/build-third-party-notices.mjs, node tests/run-about-licenses.mjs, node tests/run-productization.mjs, node tests/run-release-metadata.mjs, node tests/run-distribution-version.mjs, node tools/command-sweep.mjs (88 registered, 81 visible, 19 executed) and node tests/run-smoke-cdp.mjs (757 assertions). The new focused runner verifies exact bundled license text, clipboard success/failure, export outcomes, source link routing, nested focus and editor selection, long-text scrolling, Chinese/dark layouts, 1280x800, 800x640 and 400x600 viewports, file-origin startup and offline license reading with HTTP/HTTPS blocked. The main UI flows produced no console errors. Smoke retained its existing diagnostic KaTeX warning and Highlight.js EOL log.
MSBuild 14 Debug x64 compilation passed with package generation and signing disabled. app.js, styles.css, index.html, release metadata and third-party-notices.js match the compiled www and loose AppX copies by SHA-256. Shared Core equality was verified against obsidian-uwp-wt. Generated ZenMD 0.2.3 and matching resource tokens. Installed EdgeHTML interaction and signed distribution were not exercised in this batch.
Browser plugin not available, so visual checks reused the repository Chromium/CDP runner. Evidence includes artifacts/about-licenses-qa.txt, artifacts/maturity-smoke.txt and artifacts/build-about-licenses.txt. Final About/license screenshots are in C:/Users/ben_l/AppData/Local/Temp/zenmd-about-licenses-nDNC4B and product regression screenshots in C:/Users/ben_l/AppData/Local/Temp/zenmd-qa-lc4a9l. Reviewed the desktop About and license layouts and the Chinese small-window layout.

### WT-119 · 2026-11-20T03:06:08Z · Correct the About iteration smoke assertion count
- agent: A-BenLi06
- local: 2026-11-20 11:06:08 +0800
- done: The final artifacts/maturity-smoke.txt reports 758 passing assertions. WT-118 repeated the previous iteration count of 757; use 758 for the 0.2.3 About and license iteration. All other recorded outcomes are unchanged.

### WT-120 · 2026-11-23T09:45:36Z · Polish responsive chrome, preferences and command navigation
- agent: A-BenLi06
- local: 2026-11-23 17:45:36 +0800
- done: Refined the existing editor UI around actual small-window failures. Compact chrome places the document title and quick actions above the menu row, and gives save feedback a separate status row. Increased control heights, clarified selected view controls and added pressed-state semantics. Menus now use bounded viewport positioning with internal scrolling, so the last File action and rightmost Help menu remain reachable. Narrow windows can open the outline as a side overlay.
Reworked compact Preferences into a top search/navigation area and a full-width content pane. Categories remain horizontally reachable, the Close control stays visible, all seven pages keep their controls within the pane, and form controls share consistent padding, borders and colors. Desktop category navigation can scroll independently in short windows.
Polished the command palette with a label/group hierarchy, shortcut chips, Close control and localized empty-result feedback. Keyboard navigation scrolls the active result into view, exposes its selected state to assistive technology, and resets the index on a changed query. Dialogs use flex layout and parent-relative size limits. Keyboard focus styling supports the legacy host, and reduced-motion preferences suppress chrome transitions.
Fixed the existing application-zoom overflow. The host now measures available layout width and height after the configured zoom, applies narrow/compact layouts using that usable width, and positions menus and command scroll offsets in the same coordinate system. The previous 125 percent and 150 percent settings placed the status bar below the window.
Validation passed for npm run lint, tests/run-ui-layout.mjs, tests/run-productization.mjs, tests/run-about-licenses.mjs, tests/run-release-metadata.mjs, tests/run-distribution-version.mjs, tools/command-sweep.mjs, tests/run-smoke-cdp.mjs (758 assertions) and tests/run-parser-regression.mjs (425 assertions). The new UI regression covers 1280x800, 800x640, 640x480 and 400x600, all preference pages, title/menu overlap, the final menu action, palette scrolling/search recovery/dispatch, narrow outline access, view pressed state and Chinese/dark layouts. Zoom checks cover 75, 125, 150 and 200 percent, including shell, save feedback, menus, command results, Preferences, About and licenses. Productization and About tests passed again after the final size-rule refinements.
MSBuild 14 Debug x64 compilation passed with package generation and signing disabled. SHA-256 checks confirm that app.js, index.html, styles.css and release-metadata.js match Debug output and loose AppX assets. Shared Core equality passed. Generated public version 0.2.4 and matching resource tokens. Installed EdgeHTML interaction and signed release packages were not exercised.
Browser plugin not available, so rendered checks reused the repository Chromium/CDP runner. Before screenshots are in C:/Users/ben_l/AppData/Local/Temp/zenmd-ui-before-w6Igb4. Final screenshots are in C:/Users/ben_l/AppData/Local/Temp/zenmd-ui-layout-tBmVKJ. Logs include artifacts/ui-layout-qa.txt, artifacts/ui-productization.txt, artifacts/ui-about-licenses.txt, artifacts/ui-smoke.txt, artifacts/ui-parser.txt and artifacts/build-ui-polish.txt. The targeted UI checks had no console errors. Smoke retained its known KaTeX fixture warning and Highlight.js version notice.

### WT-121 · 2026-11-23T11:21:27Z · Investigate ZenMD UWP native boundaries and migrate the application header to XAML
- agent: A-BenLi06
- local: 2026-11-23 19:21:27 +0800
- done: Replaced the UWP web header with native menu buttons, MenuFlyout/ToggleMenuFlyoutItem/submenus, a title TextBox and quick actions while preserving SDK 10586 compatibility. A versioned descriptor reuses existing command definitions, translations, custom shortcuts, theme and state; editor bookmarks preserve source/visual selections across native focus changes. Added modal/read-mode guards, F10 and native-header shortcut routing, compact layout, title commit/cancel and suspension handling. Browser fallback remains available. Added native shell contract regression to validation and documented findings and future boundaries in docs/uwp-native-shell.md. Validated native shell contract, lint, smoke (758 assertions), parser (425), UI layout, file lifecycle, command sweep, release/version identity and Debug x64 compilation. Actual Windows/EdgeHTML checks covered formatting and continued input, keyboard Undo, dark checked menus, compact submenus, modal disabling, title persistence and native-title Ctrl+, routing. The final installed development package is 0.2.8.0; original DOMStore restored byte-for-byte. Shared core and the other product checkout unchanged. Signed Release, other architectures, Narrator/high contrast and IME composition were not tested.
- 坑: The existing loose Debug AppX layout contained an older host executable even after web assets were refreshed. Refreshed the complete layout from the built AppX and registered it as a development layout without -DisableDevelopmentMode, then verified installed version 0.2.8.0.

### WT-122 · 2026-11-24T16:46:15Z · Migrate ZenMD UWP status bar, dialogs, context menus, and unified theme palette to native XAML (0.2.9 / 0.2.9.0)
- agent: A-BenLi06
- local: 2026-11-25 00:46:15 +0800
- done: Migrated the ZenMD UWP bottom status bar (NativeStatusBar in Row 2 with panel/search/settings buttons, Write/Source/Read mode switch, word/char/read-time stats, Go-to-line cursor button, dirty/save indicators synced via MutationObserver on #saveState, keeping .statusbar hidden only when nativeShell.enabled === true), confirmation/input dialogs (ContentDialog serialized with SemaphoreSlim(1, 1) and SDK 10586 1/2/3-button layout, localized titles, selection/modal focus restore, pending dialog isolation, and #dialogModal fallback), and Write/Source/Read context menus (MenuFlyout/MenuFlyoutSubItem for Table/Turn into, custom shortcuts, UWP clipboard Cut/Copy/Paste via copyText/getClipboardText, bilingual labels, and keyboard-navigable web .context-menu fallback). Synchronized active skin/theme CSS palettes (Github, Night, Newsprint, Pixyll, Obsidian light and dark #1e1e1e) across Windows TitleBar, NativeShell, NativeStatusBar, and theme-aware startup StatusOverlay, adding NativeDirtyBadge, dynamic Sun/Moon icons, theme:uiStyle cache keying, and bilingual visual popovers with EdgeHTML-safe spacing. Expanded tests/run-native-shell.mjs and tests/run-validation.mjs (verifyUwpSourceFeatures), fixed tests/run-productization.mjs beforeunload reload synchronization, and updated docs/uwp-native-shell.md. Built MarkdownStudio.Uwp_0.2.9.0_x64_Debug.appx (0 errors via MSBuild 14 SDK 10586), deployed and registered 0.2.9.0 dev package with verified SHA-256 hashes (Core shim, entrypoint EXE, www/app.js), confirmed smoke launch (Responding: True), and passed npm run lint, release-metadata, update-editor-version, sync-editor-core, and SKIP_UWP_BUILD=1 tests/run-validation.mjs (758 smoke assertions, 425 parser assertions, 88 command registrations/0 failures). Interactive desktop XAML clicking, high-contrast/Narrator, IME composition, signed Release, and other architectures were not run; shared/editor-core and obsidian-uwp-wt remain unchanged.
- 坑: openWebContextMenuAt relied on fixed CSS max-height: 560px and overflowed at 150% zoom; clamped maxWidth and maxHeight to scaled viewport insets before measuring and positioning.
- 坑: Shortening English blockTransformLabel strings to Heading/Paragraph broke tests/smoke.html checks expecting Convert to heading 6 / paragraph / callout; restored byte-identical English Convert to labels inside the Turn into submenu.
- 坑: In .NET Core UWP Debug builds, AppX/MarkdownStudio.Uwp.exe is the CoreCLR shim (bin/x64/Debug/Core/MarkdownStudio.Uwp.exe) while the compiled managed assembly sits at AppX/entrypoint/MarkdownStudio.Uwp.exe; verified SHA-256 for both executables and www/app.js after extracting the .appx.
- 坑: tests/run-productization.mjs intermittently timed out on __MarkdownStudioTest.isDirty() when Page.reload opened the beforeunload prompt after a single unawaited Page.handleJavaScriptDialog; added bounded dialog handling and reload readiness polling.

### WT-123 · 2026-12-03T17:44:09Z · Move ZenMD UWP Preferences into the native shell (0.2.10)
- agent: Codex
- local: 2026-12-04 01:44:09 +0800
- done: Implemented seven categories of native XAML Preferences with bilingual search, responsive category navigation, and live setting updates. The versioned bridge derives controls, values, and translations from browser Preferences and reuses its validation, persistence, and editor effects. Native prompts remain available from Preferences, the keyboard shortcut editor returns to the prior search and action, and closing Preferences restores the editor selection. Included the new XAML files in the release fingerprint and regenerated asset tokens. Passed lint, release and asset checks, shared-core equality, and the full SKIP_UWP_BUILD=1 validation suite, including the native Preferences bridge regression, 758 browser smoke assertions, and 425 parser assertions. Built and registered unsigned Debug x64 0.2.10.0 with VS2015 and SDK 10586, and verified deployed host and web asset hashes. Windows 10 22H2 checks covered opening from File, the status gear, the command palette, and Ctrl+comma, narrowing and widening the layout, category recall, English and Simplified Chinese switching and search, smart quote dependencies, shortcut editor return, and canceling the native draft reset prompt. Restored the settings changed during device checks. Device validation covered the Debug x64 development package.

### WT-124 · 2026-12-03T18:01:29Z · Polish shared editor rendering and reduce structural projection work (0.2.11)
- agent: ZCode
- local: 2026-12-04 02:01:29 +0800
- done: Moved document typography and spacing to the versioned shared Core stylesheet. Title, list, quote, callout, footnote and code styles use the host palette and editor font settings. Tables keep balanced column widths and wrap long values within the preview, with an EdgeHTML fallback. Long code scrolls within its own block. Structural source projection now indexes original nodes in one pass and reuses cached text for unchanged blocks. Dirty mutations, checkbox properties, reattached nodes, auxiliary sections and the no-observer path retain their invalidation checks. In Chromium, a 1,000-paragraph split reduced Core serialization from 1,002 calls to 2 and preserved Markdown exactly. Both adapters passed 68 structural input cases, 226 visual code cases, nine fallback code cases, three selected source code cases, and 32 projection lifecycle checks. Browser validation covered 1280 px and 390 px in Chromium, and a 400 px desktop EdgeHTML 18 host confirmed one-line table headers, wrapped long cells, and code-only horizontal scrolling. The VS2015 unsigned Debug x64 development bundle passed manifest and SHA-256 checks for 12 packaged editor resources. ZenMD passed lint, 758 smoke assertions, 425 parser assertions, responsive UI, async rendering and asset validation. One source refresh assertion failed during parallel validation. The unchanged baseline passed, and all four isolated candidate reruns passed.

### WT-125 · 2026-12-04T05:47:26Z · Contain wide editor blocks and disable pinch zoom (0.2.12)
- agent: ZCode
- local: 2026-12-04 13:47:26 +0800
- done: Added local scrolling containers for rendered Markdown tables and KaTeX formulas. Tables use the available width until the font-relative column minimum is reached. They retain semantic cells and edit behavior. Tab moves the local viewport with the caret, and the projection uses the parsed table kind to preserve the original header and alignment syntax after a body edit. Display equations retain their natural width, long inline equations have their own overflow, and short displays stay centered. Browser pinch is disabled through the touch policy and unpaired Ctrl-wheel filtering. Ordinary panning and scrolling remain available. ZenMD keeps its explicit Ctrl-wheel preference. Both adapters passed the 1280 px and 390 px Chromium wide-block replay, exact table editing, 68 structural cases, 50 selection assertions, and 32 projection lifecycle checks. Chromium replay covered pinch-out and pinch-in, wheel scrolling, and a positive zoom control. The 400 px desktop EdgeHTML 18 probe passed for both live editor entry pages and confirmed the legacy zoom style. The unsigned Debug x64 bundles matched the manifest version and all 13 inspected editor resource hashes. Physical gestures in an installed UWP package remain unverified. ZenMD passed 758 smoke assertions, 425 parser assertions, lint, and the responsive UI test after the column minimum was refined.

### WT-126 · 2026-12-04T06:51:35Z · Polish ZenMD web and native UWP UI details (0.2.13)
- agent: A-BenLi06
- local: 2026-12-04 14:51:35 +0800
- done: Refined web UI and native UWP shell surfaces across index.html, app.js, styles.css, and uwp/MarkdownStudio.Uwp/*. (1) Icons & branding: changed command palette quick action from pointer arrow (E8B0) to CommandPrompt (E756), clear format from Cancel (E894) to EraseTool (E75C), recent-remove ASCII x to Cancel glyph (E711), italic toolbar buttons to Georgia serif italic (.italic-icon), and replaced the About plain letter mark with an inline SVG matching Square150x150Logo.png. (2) Content & rendering: mapped [!NOTE] to note and [!IMPORTANT] to important in getCalloutTone, switched light-mode Mermaid to neutral theme with frameless/quiet diagram rendering, softened frontmatter/wiki-link/mark styling, and kept shared/editor-core untouched. (3) Web UI layout & hierarchy: prevented #themeBtn from looking stuck-pressed in dark mode; built a segmented mode-switch track; fixed left-panel .block-item text/type collision and full-width .panel-tabs underline; added 6px grid-gap to .search-grid and de-boxed Metadata/References/Recent rows; compacted Command Palette to single-line rows; aligned floating visual popovers with stacked multiline layouts and explicit primary/secondary/danger action buttons; unified modal headers across About/Licenses/Shortcuts/User Guide; and fixed Web Preferences non-heading .settings-hint prose styling while removing per-row border clutter. (4) Native UWP XAML (SDK 10586): tightened NativeShell, wrapped NativeModeSwitch in NativeModeTrack segmented border, added ProgressRing (StatusSpinner) to StatusOverlay, kept toggleTheme as a non-sticky Button, dimmed unfocused NativeDocumentTitle, and updated PreferencesPane to apply active theme palettes, single-row desktop header, Segoe MDL2 category icons, inline slider header grids, and subtle section dividers. Advanced release metadata to 0.2.13 (0.2.13.0 internal) and asset token assets-e1bd681c608dab1e7f7b5ecd. Verified with npm.cmd run lint (0 warnings), Chromium/CDP visual screenshot audit across 14 views, unsigned UWP Debug|x64 MSBuild 14.0 build (exe + appx), and full SKIP_UWP_BUILD=1 node tests/run-validation.mjs (including 425 parser assertions, 758 smoke assertions, ui-layout, about-licenses, native-shell, productization, and release checks). XAML runtime appearance remains unverified on a live UWP window.
- next: Optional live UWP Debug|x64 visual check on Windows 10.

### WT-127 · 2026-12-04T08:17:48Z · Remove visual active-block highlight at cursor in ZenMD (0.2.14)
- agent: A-BenLi06
- local: 2026-12-04 16:17:48 +0800
- done: Removed the .markdown-body .is-source-active visual box-shadow and background tint from styles.css while retaining the .is-source-active class tracking in app.js for outline/blocks synchronization. Advanced release metadata to 0.2.14 (0.2.14.0 internal) and asset token assets-adb608a984053c2bc8647f1f. Verified with npm.cmd run lint, tests/run-editor-enter.mjs, tests/run-smoke-cdp.mjs (758 assertions), tests/run-ui-layout.mjs, unsigned Debug|x64 MSBuild 14.0 build, loose AppX layout extraction with styles.css SHA-256 verification, development package registration (0.2.14.0), and live launch (Responding: True).
- next: Inspect the live ZenMD UWP window.

### WT-128 · 2026-12-04T17:15:44Z · Separate the ZenMD outline and inspector sidebars (0.2.15)
- agent: Codex
- local: 2026-12-05 01:15:44 +0800
- done: Reproduced the report in Chromium: opening the outline at desktop width displayed both sidebars through one shared setting. Split the stored visibility and the View menu controls. The status bar outline button affects only the left sidebar, and Find, Replace and Recent reveal the inspector independently. At 1120 usable pixels or less, the most recently opened side takes precedence when both are enabled. Focus mode suppresses both. Older autosaves and backups use showPanels only for missing per-side values. Verified browser widths and zoom, native shell descriptors, persistence and migration, 762 smoke assertions, lint, command sweep and shared-core equality. Built an unsigned 0.2.15.0 Debug x64 AppX with VS2015 and SDK 10586 in an isolated output folder and verified the manifest and six web resources against the workspace. Browser checks used the existing CDP harness because the Browser plugin was unavailable. Device interaction with this build remains unverified.
- next: A separate simulated-host repro shows that saving an untitled draft containing ![image](photo.png) can fail before the first Windows save picker. A plain draft requests Save As. Confirm the file and image workflow in the Windows host before changing relocation semantics.

### WT-129 · 2026-12-04T17:26:08Z · Allow first save of drafts with relative images (0.2.16)
- agent: Codex
- local: 2026-12-05 01:26:08 +0800
- done: Reproduced a first native Save that failed before the picker because a draft had no folder for resolving manually entered relative image links. Creation now establishes the new resource base, preserves unavailable relative destinations, and can embed any already recovered image bytes. The host acknowledges the new file binding before the preview loads images from the selected folder. Bound Save As, exports, and backups still require portable images. Tests cover picker cancellation, exact Markdown, a later image read using the acknowledged file token, and rejection of an unavailable image when relocating a bound document. The new document-images assertion failed on the baseline and passed with the fix. File lifecycle and lint passed. Built VS2015 SDK 10586 Debug x64 and deployed a disposable development identity with verified assets. The actual Windows 10 host self-test verified app readiness, native Markdown write and read, image byte roundtrip, extension, collision handling, and unchanged editor document. Browser bridge replay covered first Save picker handoff. Interactive native picker verification is pending because the Windows automation runtime could not initialize.

### WT-130 · 2026-12-04T17:28:43Z · Avoid duplicate ZenMD editor refresh work (0.2.17)
- agent: Codex
- local: 2026-12-05 01:28:43 +0800
- done: Measured the live adapter with a 1000-block document. Same-line Source edits rebuilt all line-number nodes, and Write-mode Enter refreshed parsed side panels twice while also rebuilding Recent. The Source gutter now rebuilds when its line count changes. Immediate Write refreshes share the parse created by synchronization, retain synchronous source/history updates and refresh document panels once. Recent refreshes through its own data and locale changes. Regression checks proved zero gutter replacements for same-line typing and one replacement per document panel with zero Recent or preview replacements for a real Write split. Integrated source-refresh, projection, image save, and lint checks passed. The isolated performance patch also passed 68 structure cases, 425 parser assertions, and 762 smoke assertions.

### WT-131 · 2026-12-04T17:33:14Z · Keep native context-menu callbacks scoped to their own flyout (0.2.18)
- agent: Codex
- local: 2026-12-05 01:33:14 +0800
- done: Reproduced the baseline failure in the editor bridge. Two native context requests were opened, closing the earlier one cleared the later request, and the later action was rejected. Each flyout now owns its own identifier, commands, document epoch, mode, and editor selection. Old dismissal, click, and rejection callbacks cannot clear the latest action or open a stale web fallback. C# restores WebView focus only after the matching dismissal and outside active host surfaces. Context session support is negotiated separately so an older host uses the web context menu. Passed focused native shell and lint checks. VS2015 SDK 10586 Debug x64 compiled and packaged. Rapid interaction ordering was reproduced and verified in the simulated bridge.

### WT-132 · 2026-12-04T17:35:41Z · Localize ZenMD shell status and accessible controls (0.2.19)
- agent: Codex
- local: 2026-12-05 01:35:41 +0800
- done: Unified browser and native status messages behind language keys so save, recovery, export, and editing messages refresh when the language changes. Retained platform error details with localized status context and synchronized full native and browser tooltips. Localized formerly English control labels and kept distinct accessibility strings for similar preferences. Automatic language considers the supported Windows WebView preference list and refreshes on language changes or foregrounding. The native Preferences pane reloads its current model through the existing session and change gate. Kept the separately verified first-save and editor refresh fixes during integration. Passed native-shell, productization, document-image, file lifecycle, lint, and release-resource checks. VS2015 SDK 10586 Debug x64 compiled and packaged. Operating-system language switching on an installed package was verified through the bridge model, with physical device interaction still pending.

### WT-133 · 2026-12-04T17:49:18Z · Separate native document image storage from the host page (0.2.20)
- agent: Codex
- local: 2026-12-05 01:49:18 +0800
- done: Moved image folder authorization, resolution, persistence, and the native image roundtrip test into MainPage.DocumentImages.cs. The page retains ScriptNotify routing and navigation. Method bodies match the original host implementation. Registered the partial in the project and included it in the release fingerprint with a regression assertion. VS2015 SDK 10586 Debug x64 packaging, the release fingerprint check, the document image suite including first save, and lint passed.

### WT-134 · 2026-12-04T17:53:31Z · Keep native startup and editor controls accessible on narrow screens
- agent: ZCode
- local: 2026-12-05 01:53:31 +0800
- done: Limited the narrow inspector to the editor workspace so it cannot cover the status bar or Preferences entry point. Wrapped native startup and recovery messages within narrow device widths, refreshed the parser archive fingerprint and documented the mobile runtime limits. Reproduced the overlap on the baseline at 640 by 360. The responsive regression passed at 640 by 360 and 320 by 260, along with ESLint and the VS2015 SDK 10586 Debug x64 build. Desktop CDP checks establish the layout behavior on that renderer; mobile hardware checks remain separate.

### WT-135 · 2026-12-04T17:55:44Z · Require all declared ARM Release frameworks in the distribution archive
- agent: ZCode
- local: 2026-12-05 01:55:44 +0800
- done: The VS2015 and SDK 10586 signed ARM Release package declares VCLibs 140.00 but the local SDK lacks its ARM Retail redist. Select dependencies from the compiled app manifest, check architecture, publisher and minimum version, and allow the official Microsoft ARM redist from the SDK or the configured path. The signed ARM 0.2.15 baseline demonstrated failure for missing, wrong-architecture and below-minimum redists. With official ARM VCLibs 14.0.24123.0, the staged archive included all three declared frameworks and passed the installer VerifyOnly, hash and ZIP checks. Distribution version checks, UWP build-plan assertions and ESLint passed in the integrated tree.

### WT-136 · 2026-12-04T18:01:27Z · Read offered Markdown after outstanding saves
- agent: ZCode
- local: 2026-12-05 02:01:27 +0800
- done: Reproduced a native Open response installing old bytes after a direct Save had already completed. Picker, Recent, Reload and file activation now offer the exact StorageFile and read it once after confirmation and queued writes. Reject the result if the document or save queue changes during the read. A recovered draft stores its exact reload token locally. Older drafts without a token can use Open or Recent to choose the file explicitly. The regression failed on the old picker path and passed with the fix. File lifecycle, document images, 762 smoke assertions, ESLint and VS2015 SDK 10586 Debug x64 package build passed.

### WT-137 · 2026-12-04T18:06:39Z · Handle cached provider completion consistently for saves and images
- agent: ZCode
- local: 2026-12-05 02:06:39 +0800
- done: Treat Complete and CompleteAndRenamed as successful provider writes and use the post-completion file identity. Balance a successful deferral after a local FileIO failure while preserving that failure. Incomplete writes and exports leave Recent unchanged; successful direct saves retain the valid bound token and update its entry. The standalone Windows SDK status and failure-order checks, browser file lifecycle and images, release fingerprint, lint and SDK 10586 Debug x64 build passed. Cloud-provider rename was simulated by the status check.

### WT-138 · 2026-12-04T18:11:41Z · Restore phone navigation and readable legacy WebView surfaces
- agent: ZCode
- local: 2026-12-05 02:11:41 +0800
- done: On the Windows 10 Mobile 14393 x86 512 MiB emulator, the old build opened Preferences with the keyboard covering it; system Back left the app, and transparent Outline and Inspector surfaces painted over the document. Give Back to the top native menu, preference drop-down, Preferences or managed WebView modal. Route focus through native controls for phone settings and drawer navigation, and keep normal editor focus handling on desktop. Use opaque system-color fallbacks for EdgeHTML without CSS custom properties. The browser bridge, responsive layout, productization and lint checks passed. The signed SDK 10586 Debug x86 package built for guest follow-up. Baseline screenshots are under artifacts/zenmd-mobile-14393-wvga-512mb.

### WT-139 · 2026-12-04T18:12:43Z · Keep independent grants for document image folders
- agent: ZCode
- local: 2026-12-05 02:12:43 +0800
- done: A single future-access entry allowed one explicitly granted folder to replace another when the file broker could not provide the parent directly. Store a Windows access token for each exact parent, validate the resulting StorageFolder path, and honor a matching legacy grant. Keep the existing single explicit FolderPicker interaction. The browser image regression and release checks passed. On Windows 10 22H2 build 19045, a signed Debug x64 isolated QA package with both storage fixes verified A-to-B-to-A access, rejection of a foreign grant, exact native image and Markdown writes and readback, collision-safe names, and outside-folder rejection. Its report is artifacts/image-folder-grants-native-529e5e47/result.json. The QA package was removed and the installed ZenMD files and registration were unchanged.

### WT-140 · 2026-12-04T18:20:51Z · Exercise the editor and storage on Windows 10 Mobile
- agent: ZCode
- local: 2026-12-05 02:20:51 +0800
- done: Corrected the About regression expectation to match the localized error detail separator. The About suite, release metadata and editor token verification passed with the same product version. On the 512 MiB Windows 10 Mobile build 14393 x86 emulator, 0.2.21 launched, created a Source document and saved and reopened it through the system pickers. In 0.2.25 Preferences opens without the keyboard, system Back and explicit Close return to the same document, and Outline and Inspector are readable opaque drawers with only one visible in compact mode. The device listed the updated version after its SDK reported an update timeout. Back on a compact drawer alone still exits and requires a separate fix. The desktop Chromium 486eb4f run passed all 68 structural cases and 32 projection lifecycle checks. Evidence is under artifacts/zenmd-mobile-14393-wvga-512mb and the native QA report recorded above.

### WT-141 · 2026-12-04T18:33:21Z · Dismiss compact drawers and show full confirmation actions on phones
- agent: ZCode
- local: 2026-12-05 02:33:21 +0800
- done: Offer the currently visible compact drawer as a system Back target after managed dialogs. An instance token checks whether the target was replaced, and native Preferences keeps priority while its companion closes. Wide docked panels retain normal system navigation. Use wrapping text and the full automation name for each custom native confirmation button. Native shell, responsive layout, productization, file lifecycle, image and About browser checks passed. The signed 0.2.27 test build ran on Windows 10 Mobile 14393 x86. One Back closed either drawer and left the same document visible without a keyboard. The real three-button confirmation showed the complete labels with the longer one wrapped. A separate experimental compact category change regressed WinRT on that guest and was excluded from this commit.

### WT-142 · 2026-12-04T18:42:25Z · Keep localized mobile category labels and legacy WebView themes in sync
- agent: ZCode
- local: 2026-12-05 02:42:25 +0800
- done: Rebuild the compact category projection with the existing Clear and Add path when translated labels change, after updating the normal headings and controls. Restore the logical selected category. On EdgeHTML without custom properties, project the existing native theme palette onto visible WebView surfaces and retain system colors in high contrast. The 0.2.28 signed x86 package ran on Windows 10 Mobile 14393. Changing to Simplified Chinese updated the Preferences title, collapsed category and body together while the pane stayed open. Night applied to native chrome, Source and the readable opaque Outline. The final browser native-shell, layout, 762 smoke and 425 parser assertions passed. The 0.2.26 full validation also passed 68 structural, 226 visual code, 207 source code and 32 projection lifecycle cases. The 0.2.28 ARM Release archive passed app and framework signatures, manifest and ZIP checks and Install.ps1 VerifyOnly. SHA256 1EF774190E0250AD2C1F3741FDBDFBCE211A5328C3912CAF56D4F50B5211B30F. ARM device startup remains pending a deployable ARM32 device.

### WT-143 · 2026-12-04T18:50:27Z · Keep mobile theme changes out of the editor input pane
- agent: ZCode
- local: 2026-12-05 02:50:27 +0800
- done: The first native focus change exposed a second editor refocus inside the JavaScript command dispatcher. Carry the existing native focus decision through dispatch and keep Mobile theme and skin actions in the shell. Regular editor commands retain their normal focus behavior. The new browser assertion reproduced the unwanted focus and passed after the fix. Native-shell, all 762 smoke assertions and ESLint passed. On Windows 10 Mobile 14393 x86, signed 0.2.29 installed and launched, and the top theme button switched native chrome and Source between light and night without showing the keyboard. Signed ARM Release, all three declared framework signatures, Install.ps1 VerifyOnly, manifest and ZIP checks passed for 0.2.29. The final archive is artifacts/ZenMD-UWP-0.2.29-preview-uwp-release.zip, SHA256 A0B87FC1E97C54F0877C6E6E8D7F4FC72783C8BF891E66FCF0E0925798949F4E. Runtime ARM32 validation remains pending a physical deployment target.

### WT-144 · 2026-12-04T18:55:07Z · Preserve clean native sources when restamping a release
- agent: ZCode
- local: 2026-12-05 02:55:07 +0800
- done: In a fresh Windows checkout of 92c5e79, metadata generation rewrote both native identity files from CRLF to LF and the formal release check rejected the resulting source stamp. Skip writes when the canonical native source already matches, and retain the existing line endings when the version or identity really changes. The added CRLF checkout regression failed on the previous writer and now passes, including the clean-source gate after restamping and CRLF after an actual version bump. Release metadata tests and ESLint passed. This build tooling change advances the preview patch without changing editor behavior. Separately, the exact deployed 0.2.29 Mobile x86 app saved a modified disposable Markdown file directly and reopened the changed bytes through the system picker after creating a blank document. Screenshots and guest-file-workflow-0.2.29.log are under artifacts/zenmd-mobile-14393-wvga-512mb.

### WT-145 · 2026-12-04T19:03:51Z · Verify clean-source Release packages and native save/reopen
- agent: ZCode
- local: 2026-12-05 03:03:51 +0800
- done: A fresh checkout of 9bfa9d8 generated its 0.2.30 source stamp without changing either native identity file or advancing the version. The formal provenance gate passed. Release metadata, distribution versions, build plan, file lifecycle, document images, productization, and 762 Chromium smoke assertions passed on that checkout. The focused Release package stage produced signed x86, x64 and ARM packages from 9bfa9d8 with sourceDirty=false. Independent Install.ps1 VerifyOnly passed for each architecture, and SignTool verified all three app bundles and their nine framework packages. The archive is artifacts/ZenMD-UWP-0.2.30-preview-uwp-release.zip, SHA256 D1E6AB3C2382B35A17A95299DD4E9CC91CC9A2E1D77719794DA83FC20C7FB94C, with details in artifacts/zenmd-release-verification-0.2.30.json. The exact signed Release x86 build upgraded 0.2.29 on the Windows 10 Mobile 14393 emulator, launched, opened the older disposable file, saved a new marker in place and reopened the complete text through the system picker. Screenshots and SDK logs are under artifacts/zenmd-mobile-14393-wvga-512mb. The exact 0.2.29 x64 payload in an isolated QA identity passed image byte roundtrip, folder grants, exact Markdown disk write, and native reopen; the reopened EdgeHTML draft also matched the saved content. That result is artifacts/native-file-image-0.2.29-qa-9c5b727e/result.json. Local PnP, Hyper-V and SDK discovery confirmed no deployable ARM32 device. Physical ARM installation and startup remain open.

### WT-146 · 2026-12-04T19:19:18Z · Refresh localized preferences values in native drop-downs
- agent: ZCode
- local: 2026-12-05 03:19:18 +0800
- done: On the 0.2.30 Release x86 Windows 10 Mobile emulator, selecting System language from Simplified Chinese switched the native title, category and body to English. The closed Interface language value retained its Chinese text while the expanded list showed the correct English selection. Older WinRT caches the collapsed item content. Rebuild option items when identifiers, labels, order or count change and restore the model selection inside the existing update guard. Changes only to the value or enabled state reuse the item list. The VS2015 SDK 10586 Debug x64 build, native shell and layout regressions, and ESLint passed. The observed regression is recorded in artifacts/zenmd-mobile-14393-wvga-512mb/wvga-zenmd-0.2.30-release-locale-auto-from-zh.png. Independently, exact 0.2.30 Chromium performance checks passed for 1000 blocks with one serialization per changed block and zero for unchanged or decoration-only updates. Each published executable PE machine matched its architecture. Desktop 22H2 x64 Release payload and signatures verified, while isolated file activation stopped in the AppX Deployment phase at 0x80270254 and retrying framework registration stopped at 0x80070005 while reading a WindowsApps framework manifest security descriptor. See artifacts/native-release-x64-0.2.30-qa-a82eb3f1/result.json. No Release editor process was seen on that host. No deployable physical ARM32 phone was discovered.

### WT-147 · 2026-12-04T19:27:32Z · Keep unsupported diagnostics out of Release Preferences
- agent: ZCode
- local: 2026-12-05 03:27:32 +0800
- done: The 0.2.30 Release Mobile settings exposed an option for a Debug-only native file self-test. A browser replay proved that a stored enabled value caused an unsupported bridge call and consumed the keyboard shortcut. The host now advertises self-test support through its readiness handshake only in Debug builds. The editor uses that capability for the preference row, settings search, native model and shortcut dispatch. Persisted settings remain compatible with Debug and the existing Debug script entry point. Native shell and layout regression checks, 764 Chromium smoke assertions, ESLint and the VS2015 SDK 10586 Debug x64 package build passed. The separate signed 0.2.31 Release x86 Mobile retest confirmed that English to Simplified Chinese to System language updates the collapsed value immediately. Back first closed the open list and then Preferences. Reopening Preferences retained the system selection.

### WT-148 · 2026-12-04T19:33:32Z · Verify the signed 0.2.32 preview and native Mobile Preferences
- agent: ZCode
- local: 2026-12-05 03:33:32 +0800
- commits: c73ccb6,ee7d959
- done: The focused Release package stage built x86, x64 and ARM at c73ccb6 with sourceDirty=false. Three Install.ps1 VerifyOnly runs, 12 signatures and all 23 manifest-listed archive entries passed independent checks. Native PE headers identified x86 0x014C, x64 0x8664 and ARM32 0x01C4, and each app embedded the exact clean source stamp. The signed archive is artifacts/ZenMD-UWP-0.2.32-preview-uwp-release.zip, SHA256 D59D6CDB11B25D3E8B20F7AAC5C52F652D1C5037378ADE449E148D88BC5DACF5. Package evidence is artifacts/zenmd-release-verification-0.2.32.json. On Windows 10 Mobile 14393 x86 with 512 MiB, the exact signed standalone payload matched the bundled executable. The SDK updated, confirmed registration and launched 0.2.32. Native General retained the full offline and recovery text at the end of Advanced and omitted the unsupported file self-test setting. English to Simplified Chinese to System language updated all visible controls and the collapsed value within the same pane. Explicit English was restored and the original QA document remained open and unchanged. The deployment log and screenshots are under artifacts/zenmd-mobile-14393-wvga-512mb. An independent Chromium replay passed 764 assertions on the source commit. A deployable physical ARM32 target and a successful Windows 22H2 x64 Release launch remain pending. The recorded x64 Release attempt stopped at AppX deployment before an editor process started.

### WT-149 · 2026-12-04T19:43:02Z · Allow local image selection from the editor on touch devices
- agent: ZCode
- local: 2026-12-05 03:43:02 +0800
- done: On the signed 0.2.32 Windows 10 Mobile emulator, Format > Image offered only alt text and an address. Paste and drop supported local bytes, but the normal command could not choose a file. The shared Source and Write image command now offers a file or address in English and Simplified Chinese. UWP uses a Pictures library picker and the existing image byte reader. Browsers use a standard image file input. Selected files reuse the existing embed and document asset paths. The command captures the document, mode and insertion location before the chooser and rejects late results after a document or text change. The address flow keeps its previous prompts. The toolbar regression first failed on the old two-button dialog, then passed native bridge Source and Write selection, relative and embedded images, actual Chromium file input and FileReader, cancellation, stale results and the address path. Native shell, responsive layout, 764 smoke assertions, ESLint and the VS2015 SDK 10586 Debug x64 package build passed.

### WT-150 · 2026-12-04T19:55:29Z · Verify signed 0.2.33 packages and the native image workflow
- agent: ZCode
- local: 2026-12-05 03:55:29 +0800
- commits: 297ad00
- done: The focused stage built Release x86, x64 and ARM packages from clean source 297ad00. All three Install.ps1 VerifyOnly runs, 12 app and framework signatures, 23 archive entries, native PE architectures and exact provenance passed. The archive is artifacts/ZenMD-UWP-0.2.33-preview-uwp-release.zip, SHA256 82802F1F657F6B42222AD744C1486588F3A1075D16469F202B9A8F4B69BF9BF7. Package evidence is artifacts/zenmd-release-verification-0.2.33.json. On the Windows 10 Mobile 14393 x86 emulator, the matching signed app updated, registered and launched successfully. From a blank Write document, the native Format image command opened the Photos picker. Cancel left the document clean. Selecting a generated 64 by 40 checkerboard displayed the actual image and marked the document dirty. Saving a separate zenmd-image-qa-033.md cleared the dirty marker. After creating a blank document, reopening the 272-byte file from the system picker rendered the image again with a clean status. The previous 79-byte QA file remained present. Runtime evidence is in artifacts/zenmd-mobile-14393-wvga-512mb. File lifecycle and shared core checks also passed. Both installed SDKs returned empty physical device lists, and the host has no desktop Hyper-V guest. The x64 Release dependencies match the earlier AppX-blocked attempt byte for byte, so an isolated desktop runtime and physical ARM32 validation remain open.

### WT-151 · 2026-12-04T20:11:54Z · Keep large image drafts recoverable after file save
- agent: ZCode
- local: 2026-12-05 04:11:54 +0800
- done: On 0.2.33, normal selection of a generated 3,147,780-byte PNG stored a roughly 4.2-million-character draft. The exact Save request wrote 4,197,114 bytes to a disposable Markdown file and was read back before a mocked native acknowledgement. The post-save local snapshot tried to store roughly 8.4 million characters because the saved baseline repeated the full Markdown. Chromium raised QuotaExceededError, and a later text edit was absent after reload. The baseline is artifacts/zenmd-draft-quota-baseline-0.2.33.json. Store references to exact unchanged ranges inside the current snapshot and literal pieces for differences, with no baseline data when the saved and draft text are identical. Large interior ranges keep an unchanged photo shared after surrounding edits. Reconstruct the complete in-memory baseline and keep reading legacy full strings. Damaged compact records preserve the draft and require a save. The new real browser storage regression failed on the old saved filename and passed after restoring a large text-and-title edit around the photo. Restoring only the saved body stays dirty until the saved title also matches. Image, file lifecycle, native shell, 764 smoke assertions, ESLint and both 1000-block performance and Source refresh suites passed.

### WT-152 · 2026-12-04T20:20:03Z · Verify the signed 0.2.34 preview and Mobile draft recovery
- agent: ZCode
- local: 2026-12-05 04:20:03 +0800
- commits: 8a6d053
- done: The focused Release stage built x86, x64 and ARM from exact clean source 8a6d053. Independent checks verified all three Install.ps1 VerifyOnly runs, 12 signatures and 23 manifest-listed archive entries. Native headers identified x86 0x014C, x64 0x8664 and ARM32 0x01C4. The archive is artifacts/ZenMD-UWP-0.2.34-preview-uwp-release.zip, SHA256 3D9762FA74409D8CD4DB92FFEDFC54EF858F6C29E5BBD5EAB30F40FA849F86BB. Package evidence is artifacts/zenmd-release-verification-0.2.34.json. The matching signed x86 app updated on the 512 MiB Windows 10 Mobile 14393 emulator and its independent installed-package list verified 0.2.34. The existing image test file acquired an unsaved marker in Write. Closing ZenMD through its task-switcher card and reopening the app from All apps restored the checkerboard, new marker and dirty state. This is the normal Mobile close/reopen path. The guest process identity was not independently observed. Runtime evidence is under artifacts/zenmd-mobile-14393-wvga-512mb. The 0.2.34 x64 manifest dependencies are byte-identical to those involved in the documented AppX deployment failure. No physical ARM32 device was discovered. Isolated x64 Release runtime and physical ARM validation remain pending.

### WT-153 · 2026-12-05T03:19:12Z · Verify signed ZenMD 0.2.34 Release on Windows 10 desktop x64
- agent: ZCode
- local: 2026-12-05 11:19:12 +0800
- commits: 8a6d053
- done: Downloaded the Microsoft Windows 10 Enterprise Evaluation EN-US image and verified SHA-256 EF7312733A9F5D7D51CFA04AC497671995674CA5E1058D5164D6028F0938D668 against Microsoft. A dedicated offline Hyper-V guest reported Windows 10 22H2 x64 19045.2006. Installed the exact signed 0.2.34 x64 bundle and its three frameworks only in that guest. The registered package is in production mode and its installed executable and web assets match the distribution hashes. Normal activation returned a live process, native application window and ready editor. Native Preferences opened, exposed Search settings, and closed. Targeted Windows file activation loaded a disposable Markdown file with its native binding. Real keyboard input in Source and Ctrl+S wrote the expected 50 UTF-8 bytes. An initial hash attempt saw the normal write lock and was retried after Save. The guest framebuffer confirmed the window closed. The reopen test then added a marker on disk, activated the same file, and verified the fresh 85-byte source, native binding and visible editor. Evidence is artifacts/native-release-x64-0.2.34-vm/result.json and its referenced logs and screenshots. The host still has its existing 0.2.14 application. ARM32 physical runtime verification is deferred at the user request.

### WT-154 · 2026-12-07T06:04:50Z · Route Save shortcuts consistently across editor focus
- agent: ZCode
- local: 2026-12-07 14:04:50 +0800
- done: Reproduced two shortcut dispatch faults on 0.2.34. With a bound file, the Source and Write panes treated an unassigned Ctrl+Alt+S as Save. After reassigning Ctrl+S to Save As, both panes still invoked the built-in Save while the title input followed the new binding. The editor panes now let the document shortcut handler route Save and Save As. That handler keeps exact modifier matching for overrides and suppresses the old default when the command is rebound or disabled. The native shell continues using its existing effective shortcut model. The new CDP test failed on the original preview Ctrl+Alt+S behavior and passes default Save and Save As once each in Write, Source and the web title, both remapped commands in the editor, and suppression of the previous key. Native-shell, file-lifecycle, ESLint and all 764 smoke assertions passed.

### WT-155 · 2026-12-07T06:08:52Z · Verify Ctrl+S from all three local Windows focus areas
- agent: ZCode
- local: 2026-12-07 14:08:52 +0800
- commits: 2e283e4
- done: Built the clean 0.2.35 x64 Debug AppX from 2e283e4 and verified the signature, package verification pass and editor assets. Registered the exact payload in a dedicated local development identity. On Windows 10 22H2, real Ctrl+S wrote the expected Markdown bytes of separate disposable bound files with focus in Source, the native document title, and the Write editor. Native readback reports are under artifacts/zenmd-0.2.35-x64-local-2e283e4. The signed AppX is artifacts/ZenMD-UWP-0.2.35-debug-x64-2e283e4.appx, SHA256 4D2803B3AE9A7BD534555BF5CFA6B046ECDFD6FDE679FF90EFD12C8E005AA6E5. The original package and the previous local preview with user work remained registered.

### WT-156 · 2026-12-07T07:06:40Z · Move the keyboard shortcut editor to native UWP controls
- agent: ZCode
- local: 2026-12-07 15:06:40 +0800
- done: Add a XAML shortcut pane for Preferences, Help and the keyboard. The editor adapter remains the source for localized command groups, effective bindings, conflict resolution and persistence. Keep the browser dialog available and retain the native Preferences category, search and action during the round trip. Direct entry restores the editor bookmark when document and mode match. Handle overrides before built-in editor shortcuts while preserving active composition, and normalize legacy shifted digits and Space consistently. The browser suite reproduced missing native entry and Save during active composition before the fixes. Native-shell and file-lifecycle suites and 764 browser smoke assertions passed.

### WT-157 · 2026-12-07T07:13:51Z · Recognize the shortcut editor chord in EdgeHTML
- agent: ZCode
- local: 2026-12-07 15:13:51 +0800
- commits: d4c3a89
- done: Physical Windows 10 input opened the shortcut pane from the native title, while the same Ctrl+Shift+/ chord failed in Source. A separate instrumented preview of the exact x64 Debug source captured Unidentified with no code, Windows virtual key 191, and both modifier flags. Use the Win32 OEM slash virtual-key fallback only for unrecognized legacy events with no physical code, preserving the identified browser routes. The new native-shell regression failed with the captured event shape before the fix and passes afterward.

### WT-158 · 2026-12-07T07:16:40Z · Align the native shortcuts list at desktop widths
- agent: ZCode
- local: 2026-12-07 15:16:40 +0800
- commits: b2af4d2
- done: The signed 0.2.37 preview passed physical shortcut capture, Preferences focus return, Source accelerator and selection restoration, Help, reset, and exact rebound Save bytes. Its local wide-window capture exposed a different issue. Placing a maximum width on the content inside an otherwise full-width ScrollViewer offset the shortcut rows and clipped key labels. Give both native scroll viewports the same width and side margins as the header and search, and stretch their contents within those bounds.

### WT-159 · 2026-12-07T07:20:14Z · Verify the local native shortcuts preview on Windows 10
- agent: ZCode
- local: 2026-12-07 15:20:14 +0800
- commits: aff8c79
- done: The signed clean 0.2.38 x64 Debug AppX from aff8c79 passed SignTool, Install.ps1 VerifyOnly, and packaged resource validation. On Windows 10 build 19045, real Source Ctrl+Shift+/ opened the native pane after the legacy punctuation fix. Escape, editor selection restoration, Preferences search and focus return, Help, and default reset passed. Rebound Save wrote the exact observed 40-byte source after the displaced Ctrl+S left the fixture unchanged. Search, scroll viewport and four shortcut rows aligned at 1216 and 516 DIP. Window placement was restored and the preview remained open on its shortcut pane. Browser native-shell, layout, input, file lifecycle, lint and 764 smoke assertions passed. Device and width evidence is in artifacts/zenmd-0.2.38-x64-local. Signed AppX SHA256 D0AECE0DA06F348C4B55F8C375A383C664E3668F5784751E0C6DC2E45284B2E0. Physical ARM32 testing remains deferred at the user request.

### WT-160 · 2026-12-07T09:23:29Z · Introduce the Typelle and Plume product identities
- agent: Codex
- local: 2026-12-07 17:23:29 +0800
- done: Rebranded ZenMD UWP as Typelle 0.2.39 Preview and the shared editing engine as Plume. Recreated the two reference marks for About and generated the Typelle Windows splash, Start tiles, and scaled shell icons. The XAML loader decodes the packaged mark before navigating, pulses only when system animations are enabled, and fades on editor and bridge readiness. Localized startup and About text through the existing language systems. The Windows package identity, publisher, draft keys, and EditorCore API continue to support the existing installation and adapters. Synchronized Plume with Obsidian UWP 0.2.4 in 5f5b71e. Verified English desktop and Chinese dark 400px About layouts, licenses and support actions, 764 browser smoke assertions, 425 parser assertions, release fingerprints and the shared editor hashes. The unsigned Debug x64 build packaged all 90 web files byte for byte. Windows 10 launch, ready handoff, a controlled missing-editor failure and About checks passed under an isolated registration. Evidence is in artifacts/typelle-native-verified. The additional combined validation run stopped during editor replay after focused checks passed. Signed release and other architecture checks remain outside this preview validation.

### WT-161 · 2026-12-07T09:28:56Z · Integrate the five native panels with Typelle
- agent: ZCode
- local: 2026-12-07 17:28:56 +0800
- commits: 1978602,c581584
- done: Integrate the native Recent Files, read-only Frontmatter, About, Licenses and User Guide feature with the committed Typelle and Plume branding. Resolve the XAML and generated version conflicts using the Typelle shell and original brand resources, and include the Plume card in native About. Keep shared editor files identical to the branding parent. The signed isolated 0.2.40 feature preview passed Windows x64 at 1270 and 516 DIP, including native Ctrl+K, recent reopen and clear, WebView Search and References focus handoff, native About clipboard and nested license and guide Back behavior. The integrated browser bridge suite and lint passed.

### WT-162 · 2026-12-07T09:32:11Z · Verify Typelle native information panels on the local Windows host
- agent: ZCode
- local: 2026-12-07 17:32:11 +0800
- commits: 2245061
- done: Verified clean integrated Typelle 0.2.41 signed x64 Debug from 2245061. The package passed SignTool, VerifyOnly and archive resource checks. The Windows 10 host ran the isolated NativeInfoMerged identity. At 1270 and 516 DIP, native inspector metadata and recent rows were visible and aligned. Real recent open, clear, Ctrl+K from the recent row, Search and References focus routing, native About with Plume and version clipboard, and nested offline license and guide Escape/focus return passed. Fixture bytes and other app registrations were preserved, and Typelle was left open on About. Checked the captured native layouts and the original browser views. Native-shell, browser layout, About and licenses, lint and the shared Core copy check passed for the integration. Plume is byte-for-byte unchanged from b3f6ad5. Evidence and signed bundle are in artifacts/typelle-native-info-0.2.41. Signed AppX SHA256 B40A26F24ABE5C78799DF7A9E175D9C9E7DF74727715216AF88FEFF781D0A98D.

### WT-163 · 2026-12-07T10:21:18Z · Polish Typelle native UWP XAML UI controls and pane hierarchy (0.2.42)
- agent: A-BenLi06
- local: 2026-12-07 18:21:18 +0800
- done: Refined Typelle native Windows 10 UWP surfaces across App.xaml, MainPage, InspectorSummaryPane, ProductInfoPane, ShortcutsPane, and PreferencesPane for SDK 10586 while leaving StatusOverlay branding and shared/editor-core (Plume) untouched. Added 8 shared control styles in App.xaml (TypelleSecondaryButtonStyle, TypelleSecondaryToggleButtonStyle, TypelleGhostButtonStyle, TypelleGhostToggleButtonStyle, TypelleTextBoxStyle, TypelleInlineTitleTextBoxStyle, TypelleComboBoxStyle, TypelleNavListBoxItemStyle) using rounded Borders, StateOverlay tint states, and High Contrast system brush compatibility. Updated MainPage ghost controls, inline title box, rounded NativeModeTrack, dynamic theme-matched MenuFlyoutPresenter chrome, and ContentDialog inputs/buttons; refined InspectorSummaryPane search/recent/metadata hairline hierarchy; added responsive 2-column facts, wrapping MDL2 pill action rows, section hairlines, and license card styling in ProductInfoPane; added quiet tracked group dividers and Consolas keycap Border badges plus CaptureCard in ShortcutsPane; and applied nav pill selection, Consolas range value badges, and HighContrast palette handling in PreferencesPane. Updated release metadata to Typelle 0.2.42 (0.2.42.0 internal, assets-e5f99cc3b1597ff623fbd416). Verified with MSBuild 14.0 unsigned Debug|x64 build (0 errors), npm.cmd run lint (0 warnings), SKIP_UWP_BUILD=1 node tests/run-validation.mjs (764 smoke assertions, 425 parser assertions, 50 selection assertions, 46 UWP build-plan assertions, 88 commands / 0 failures, native-shell, ui-layout, about-licenses, productization, file-lifecycle, document-images, sync-editor-core), loose AppX layout extraction with SHA-256 parity, and live IApplicationActivationManager launch (PID 20872, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded). Interactive desktop screenshot capture from the execution sandbox desktop (exebox-*) could not access the user desktop window, so on-screen visual inspection remains for user review on the running app.
- 坑: Loose AppX ZipFile extraction initially tripped a CorHost2::ExecuteAssembly 0x80070002 failure on first launch until Windows RepairAppRegistrationOption completed; subsequent IApplicationActivationManager activation ran stably (Responding: True).
- next: User visual review of the running Typelle 0.2.42 native UI; optional signed Release/ARM build.

### WT-164 · 2026-12-07T10:30:15Z · Organize active product branches and archive the merged native work
- agent: ZCode
- local: 2026-12-07 18:30:15 +0800
- commits: ef0214f,5f5b71e
- done: Confirmed Typelle 0.2.42 on master and Obsidian UWP Experimental 0.2.4 on obsidian-uwp with distinct package identities. They diverged at 31a8902 and Plume files are byte-identical. Archived the two merged native-information branches with annotated tags, detached their clean checkouts at the same commits and marked them as historical worktrees. Preserved all worktree files, builds and installed apps. The 38 registered worktrees now comprise two product checkouts and 36 historical checkouts. Six historical checkouts are source-clean, 16 only change build metadata or cache tokens, and 14 retain other source differences or scratch files. The Obsidian checkout has 24 historical scratch directory entries and no tracked changes after verifying and refreshing Git stat data for one line-ending-only difference. Recorded branch usage in the README and saved the local audit under artifacts/development-worktree-audit-2026-12-07.json. Package metadata and editor asset version verification passed with Typelle still at 0.2.42.

### WT-165 · 2026-12-07T11:28:05Z · Fix Untitled Save As on Cloud Filter folders and native title sync (0.2.45)
- agent: A-BenLi06
- local: 2026-12-07 19:28:05 +0800
- done: Diagnosed why Save As from an Untitled draft left a 0-byte placeholder file on Cloud Filter / Nutstore sync folders while the editor stayed Untitled and unsaved: FileSavePicker creates a 0-byte CFAPI ReparsePoint file, and FileIO.WriteTextAsync transacted write (sibling temp replace) failed before SaveMarkdownAsync could register MRU or bind the file. Fixed by adding CachedFileWrite.WriteTextAsync and WriteBufferAsync with primary FileIO write and fallback to direct in-place stream truncation and UTF-8 no-BOM / IBuffer writes plus bounded retries on transient lock/cloud HResults (0x80070020, 0x80070021, 0x80070005, 0x80070497, 0x80070188), wired through MainPage.xaml.cs (WriteTextToFileAsync, CreateShareMarkdownFileAsync) and MainPage.DocumentImages.cs. Also added pendingSavedFiles binding cache in BindMarkdownFileAsync, nativeTitleSyncing/nativeTitleDirty TextChanged tracking in MainPage.xaml and MainPage.xaml.cs so modal FileSavePicker focus return cannot rename the document back to Untitled, and FileUpdateStatus reporting in app.js saveIncomplete. Added an Untitled Save As regression test in tests/run-file-lifecycle.mjs. Advanced Typelle metadata to 0.2.45 (0.2.45.0, assets-5e11d73dcbc7bf7ae73123d9) leaving shared/editor-core (Plume) byte-identical. Verified with MSBuild 14.0 unsigned Debug x64 build (/p:AppxBundle=Never, 0 errors), npm.cmd run lint (0 warnings), file-lifecycle, native-shell, document-images, release-metadata, and sync-editor-core suites, monolithic makeappx.exe unpack with EXE/app.js hash parity, in-place upgrade registration 0.2.44.0 to 0.2.45.0, and live launch (PID 60608, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded, 0 subsequent Application Error 1000 events, user DOMStore preserved).
- 坑: Registering from obj PackageLayout at 0.2.44.0 triggered DevMode 0x80073CFB lock and 0x400 NeedsRemediation; resolved without Remove-AppxPackage by building a monolithic /p:AppxBundle=Never .appx at 0.2.45.0, unpacking via makeappx.exe, registering in-place, and allowing the initial Windows RepairAppRegistrationOption cycle before second activation.
- next: User re-tests Save As in the running Typelle 0.2.45 window and decides what to do with the earlier 0-byte Typelle-zenmd-issues.md placeholder.

### WT-166 · 2026-12-07T15:25:41Z · Align Typelle target and flat sharp UI with Windows 10 14393 and add five-strategy Nutstore/CFAPI write pipeline (0.2.47)
- agent: A-BenLi06
- local: 2026-12-07 23:25:41 +0800
- done: Retargeted MarkdownStudio.Uwp.csproj (TargetPlatformVersion and TargetPlatformMinVersion) and Package.appxmanifest (TargetDeviceFamily MinVersion and MaxVersionTested) from 10.0.10240.0/10.0.10586.0 to 10.0.14393.0, fixing the CachedFileWrite SDK 15063 comment on StorageOpenOptions.AllowReadersAndWriters (2) and confirming EdgeHTML 14 JS/CSS fallback parity. Updated both native UWP XAML and Web UI to authentic Windows 10 14393 sharp flat styling: flattened all CornerRadius values across App.xaml, MainPage.xaml, ProductInfoPane.xaml, ShortcutsPane.xaml, ShortcutsPane.xaml.cs, and PreferencesPane.xaml.cs to 0, applied 2px focusable borders on TextBox/ComboBox, PointerOver rectangular border highlights on secondary buttons, and a flush 4x24px left accent bar in TypelleNavListBoxItemStyle; flattened all 80 non-zero border-radius rules in styles.css to 0 and dialed down theme --shadow/--shadow-soft tokens while leaving shared/editor-core (Plume) byte-identical. Diagnosed the continued 0-byte Nutstore save (typelle.md left 0-byte Archive without ReparsePoint and PinState=0 InSyncState=1) and replaced CachedFileWrite primary+direct write with a length-verified five-strategy pipeline (deferred FileIO.WriteBytesAsync -> deferred direct stream -> un-deferred local temp CopyAndReplaceAsync -> un-deferred direct stream -> un-deferred IStorageItemHandleAccess brokered Win32 handle write) plus post-write OpenReadAsync/BasicProperties size verification, SaveMarkdownAsync null-picker/exception tracing, and metadata-only LocalFolder save-diagnostics.log rotation. Advanced Typelle metadata to 0.2.47 (0.2.47.0, assets-3b6a5f650f9d223b169b3f8a). Verified with MSBuild 14.0 unsigned Debug x64 build (/p:AppxBundle=Never, 0 errors), npm.cmd run lint (0 warnings), run-file-lifecycle, run-native-shell, run-ui-layout, run-document-images, run-release-metadata, sync-editor-core, empty git diff on shared/editor-core, monolithic makeappx.exe unpack with EXE/styles.css hash parity, in-place upgrade 0.2.45.0 to 0.2.47.0, and live launch (PID 61880, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded, 0 Application Error 1000 events after final launch, DOMStore and user Nutstore files preserved).
- 坑: Initial MSBuild SyncDebugLooseAppxWebAssets failed while Typelle 0.2.45.0 held bin/x64/Debug/AppX/www/brand/plume-mark.png open; stopping the running process before rebuilding cleared the error. First post-registration launch triggered Windows RepairAppRegistrationOption and succeeded cleanly on the second activation.
- next: User reviews the Windows 10 14393 flat sharp visual style and re-tests saving into Nutstore in Typelle 0.2.47; if Nutstore still rejects writes, inspect LocalState/save-diagnostics.log.

### WT-167 · 2026-12-07T16:03:32Z · Polish Typelle Win10 14393 native shell, inspector, Command Palette, and contrast (0.2.48)
- agent: A-BenLi06
- local: 2026-12-08 00:03:32 +0800
- done: Addressed UI flaws visible in the Windows 10 screenshot of Typelle 0.2.47 while keeping shared/editor-core (Plume) byte-identical and strictly maintaining Win10 14393 flat sharp styling. In MainPage.xaml and MainPage.xaml.cs: centered NativeTitleContainer so the dirty dot stays paired beside Untitled instead of stranding next to Help; updated UpdateNativeShellLayout to preserve centered alignment up to 360px when wide; raised chrome contrast by keeping NativeDocumentTitle, quick actions, status actions, and cursor indicator in active ink instead of faint muted gray and darkening shell/statusbar/track borders to lineBrush; switched active mode in NativeModeTrack to solid Accent block with AccentInk foreground (with HighContrast Highlight fallback); added NativeInspectorScrim synced to NativeInspectorSummary bounds and visibility when WebView modals disable the shell. In App.xaml: raised Disabled opacity to 0.6 and accented TypelleGhostToggleButtonStyle Checked border. In InspectorSummaryPane.xaml and .cs: tightened top padding to align with Outline|Blocks tabs, strengthened section headings and Clear/Search icons to ink, applied crisp BorderBrush on PaneBorder, and capped recent file titles at 2 lines with ellipsis. In styles.css: fixed EdgeHTML scrollbar clipping in .command-list/.command-item by adding right scrollbar gutter, box-sizing:border-box, overflow:hidden, structured .command-group pill tags, sharp Ctrl+K keycap badges, and 3px left Accent indicator; matched .mode-switch .segmented.active Accent block, crisp 1px sidebar dividers, and .outline-item.active Accent bar. Updated metadata to Typelle 0.2.48 (0.2.48.0, assets-bd9755188eaa1617298c7ca4). Verified MSBuild 14.0 unsigned Debug x64 build (/p:AppxBundle=Never, 0 errors), npm.cmd run lint (0 warnings), run-ui-layout, run-native-shell, run-file-lifecycle, run-release-metadata, sync-editor-core, empty shared/editor-core diff, monolithic makeappx.exe unpack with EXE/styles.css hash parity, in-place 0.2.48.0 registration, and live launch (PID 67796, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded, 0 Application Error 1000 events after final launch, DOMStore preserved).
- next: User reviews Typelle 0.2.48 UI polish across Command Palette, top shell, status bar, and native Inspector pane.

### WT-168 · 2026-12-07T16:13:45Z · Native command palette and workspace sidebars in Typelle 0.2.49
- agent: ZCode
- local: 2026-12-08 00:13:45 +0800
- done: Added UWP XAML controls for the command palette, Outline and Blocks, and inspector find, replace and references. The bridge reuses existing localized commands, document navigation and search logic, with browser fallback and the existing recent-file and metadata summary. Verified the x64 unsigned Debug AppX build on MSBuild 14, lint, native-shell bridge regression, responsive WebView layout, release metadata and a clean shared/editor-core diff. Live XAML interaction was not exercised.

### WT-169 · 2026-12-07T16:39:15Z · Redesign native Command Palette, Outline sidebar, and Inspector detail to Win10 14393 UI (0.2.50)
- agent: A-BenLi06
- local: 2026-12-08 00:39:15 +0800
- done: Rebuilt the three native UWP surfaces added in 062e116 to match Typelle Windows 10 14393 sharp flat craft while leaving shared/editor-core (Plume) byte-identical. In App.xaml: added TypelleCompactListItemStyle (CornerRadius=0 ListViewItem with flush 3px left Accent SelectionBar) and TypelleTabToggleButtonStyle (flat tab header with 2px Accent bottom underline). In MainPage.xaml and MainPage.xaml.cs: replaced the cramped ContentDialog Command Palette with dedicated themed NativeCommandPaletteOverlay (580px top-anchored card, #59000000 backdrop with tap-to-dismiss, Ctrl+K/Esc/SystemBack dismissal, TypelleTextBoxStyle search + Close header, single-line Grid rows with ellipsis label, bordered group pill, and Consolas keycap Badge, keyboard Up/Down/Enter navigation); redesigned NativeOutlineSidebar with a 36px TypelleTabToggleButtonStyle tab header bar, NativeOutlineScrim modal dimming, active/inactive tab weights, level-indented H1..H6 outline rows, framed Consolas block type tags, and FrameworkElement click handling; redesigned NativeInspectorDetail matching InspectorSummaryPane with panelAlt ground, 1px hairline header featuring Recent Back chevron + narrow Close button, styled TypelleTextBoxStyle Find/Replace boxes, compact Match options, equal 2-column Prev/Next and Replace/Replace All buttons, muted MatchStatus, and scrollable ghost Reference rows with link icon, 2-line truncation, and tooltip, mirrored cleanly onto NativeInspectorScrim. Updated release metadata to Typelle 0.2.50 (0.2.50.0, assets-f4278847a76e6ac66f41884b). Verified MSBuild 14.0 unsigned Debug x64 build (/p:AppxBundle=Never, 0 errors), npm.cmd run lint (0 warnings), run-native-shell, run-ui-layout, run-file-lifecycle, run-release-metadata, sync-editor-core, empty shared/editor-core diff, monolithic makeappx.exe unpack, in-place 0.2.50.0 registration, and clean first-try launch (PID 75000, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded, 0 Application Error 1000 events, DOMStore preserved).
- next: User inspects the redesigned native Command Palette, Outline/Blocks sidebar, and Find/Replace/References inspector in Typelle 0.2.50.

### WT-170 · 2026-12-08T09:39:38Z · Polish Typelle Win10 14393 UI styling, surface layering, control templates, and editorial typography (0.2.51)
- agent: A-BenLi06
- local: 2026-12-08 17:39:38 +0800
- done: Refined Typelle visual craft across both WebView editorial styling and all native Win10 14393 UWP XAML surfaces while keeping shared/editor-core (Plume) byte-identical. Updated styles.css and app.js NATIVE_THEME_FALLBACKS with crisp two-tier chrome-vs-paper tokens (panelAlt chrome #f4f5f6 light / #2b3035 dark vs bg paper #ffffff / #363b40), Segoe UI / Microsoft YaHei UI priority font stack, SemiBold H1-H3 tracking, 0px framed inline code and callouts, and uncluttered Command Palette group labels. Refined App.xaml control templates: 1px resting borders with 2px Accent FocusBorder overlays in TypelleTextBoxStyle and TypelleComboBoxStyle, sleek bottom-Accent TypelleInlineTitleTextBoxStyle and TypelleGhostToggleButtonStyle, dedicated TypelleModeButtonStyle segmented mode buttons, and custom sharp TypelleCheckBoxStyle with 15x15 MDL2 tick box. Polished MainPage.xaml/.cs, InspectorSummaryPane, PreferencesPane, ShortcutsPane, and ProductInfoPane with unified panelAlt chrome bars and TitleBar colors, aligned 36px sidebar headers, statusbar tabular Consolas cursor metrics and 1px hairlines, elevated NativeModeTrack, contrast-framed NativeCommandPaletteOverlay with search glyph, compact icon Close button, and 24px scrollbar clearance, H1 Accent emphasis in Outline, Prev/Next chevrons in Inspector detail, softened per-row remove affordances in Recent, and panelAlt headers/footers across full-page panes. Advanced release metadata to Typelle 0.2.51 (0.2.51.0, assets-0861cd144078d5180654492a). Verified MSBuild 14.0 unsigned Debug x64 build (0 errors), npm.cmd run lint (0 warnings), run-ui-layout, run-native-shell, run-file-lifecycle, run-document-images, run-release-metadata, sync-editor-core, empty shared/editor-core diff, monolithic makeappx.exe unpack, SHA256 web asset match, in-place 0.2.51.0 registration, and live launch (PID 79616, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded, 0 Application Error 1000 events).
- next: User inspects refined Typelle 0.2.51 desktop chrome, overlays, sidebars, and typography.

### WT-171 · 2026-12-08T11:21:49Z · Revert CSS changes from d5f112e while keeping native Win10 14393 XAML refinements (0.2.52)
- agent: A-BenLi06
- local: 2026-12-08 19:21:49 +0800
- done: Restored styles.css and app.js (NATIVE_THEME_FALLBACKS) to 04c4975 and reverted the matching ParseColor fallback RGB literals in MainPage.xaml.cs (UpdateNativeOutlineSidebar, UpdateNativeInspectorDetail, ApplyNativePalette, ApplyTitleBarPalette) while keeping all native XAML layout, template, and control polish from d5f112e intact and leaving shared/editor-core untouched. Advanced release metadata to Typelle 0.2.52 (0.2.52.0, assets-7444430050175a7ee882f31f). Verified MSBuild 14.0 unsigned Debug x64 build (0 errors), npm.cmd run lint (0 warnings), run-ui-layout, run-native-shell, run-release-metadata, sync-editor-core, empty shared/editor-core diff, makeappx.exe unpack, SHA256 web asset match, in-place 0.2.52.0 registration, and live launch (PID 17532, Responding: True, Windows.UI.Xaml.dll and edgehtml.dll loaded, 0 Application Error 1000 events).
- next: User inspects Typelle 0.2.52 with original CSS restored and native XAML refinements kept.

### WT-172 · 2026-12-11T11:46:04Z · Create A-BenLi06/Typelle on GitHub and publish signed Pre-release v0.2.52 (x86/x64/ARM)
- agent: A-BenLi06
- local: 2026-12-11 19:46:04 +0800
- done: Generated clean-commit provenance on 44043ad (Typelle 0.2.52 / 0.2.52.0, assets-c043f2f09ab250b913778296), created public repository A-BenLi06/Typelle, configured origin remote, and pushed master (44043ad). Verified official Microsoft ARM Visual C++ framework Microsoft.VCLibs.ARM.14.00.appx with signtool verify /pa and passed full node tests/run-validation.mjs --release across Release x86, x64, and ARM (with CN=MarkdownStudio certificate thumbprint 63B5B30103BFAA5EE8D801CF8DD33BEA3D3D2D3D, .NET Native compilation, Install.ps1 -VerifyOnly for x64, and ZIP/manifest SHA256 checks). Tagged v0.2.52 on 44043ad and published GitHub Pre-release v0.2.52 attaching Typelle-0.2.52-preview-uwp-release.zip (29073884 bytes), distribution-manifest.json, and toolchain-report.json; restored local post-commit provenance files to keep git checkout clean.
- next: Share A-BenLi06/Typelle Pre-release v0.2.52 URL and verification results.

### WT-173 · 2026-12-14T15:34:30Z · Optimize Typelle phone UX/UI and add live Windows 10 Mobile Continuum adaptation (0.2.54)
- agent: A-BenLi06
- local: 2026-12-14 23:34:30 +0800
- done: Implemented Windows 10 Mobile touch UX/UI optimizations and dynamic Continuum adaptation while preserving Windows 10 UWP 10.0.14393.0 compatibility, sharp 0px MDL2 chrome, restored 44043ad desktop palette/typography, and byte-identical shared/editor-core. Added WindowsMobile 10.0.14393.0 Extension SDK reference in MarkdownStudio.Uwp.csproj for StatusBar theming guarded at runtime by ApiInformation.IsTypePresent. In MainPage.xaml and MainPage.xaml.cs: replaced static mobileDevice focus checks with live UIViewSettings.UserInteractionMode, Window/Page SizeChanged, ApplicationView.VisibleBoundsChanged (ApplicationViewBoundsMode.UseVisible), and InputPane Showing/Hiding tracking; applied RootLayout bottom SIP inset and dynamic NativeCommandPaletteOverlay bounds/keycap adaptation; added dynamic touch vs Continuum shell density across top bar, compact/narrow/wide status bar tiers, Outline drawer close button and tap-to-dismiss NativeOutlineBackdrop, Inspector detail auto-close after narrow reference jumps, and hardware Back dismissal of narrow Inspector/Outline drawers. In InspectorSummaryPane, PreferencesPane, ShortcutsPane, and ProductInfoPane: added SetTouchDensity and <540px/660px narrow padding/reflow that restore cleanly on Continuum dock. In app.js and styles.css: added setHostInteractionMode immediate resize/attribute sync, SIP-safe navigateNativeOutline/focusLine, narrow outline metadata, horizontally scrollable compact/touch toolbar, clamped narrow popovers, and touch scrollbar rules. Extended tests/run-native-shell.mjs with 360x640 phone touch/SIP and 1280x800 Continuum live transition checks. Verified npm.cmd run lint (0 warnings), edgehtml-compat, run-ui-layout, run-native-shell, run-release-metadata, sync-editor-core, empty shared/editor-core diff, MSBuild 14.0 Debug x64 and ARM signed builds (0.2.54.0, 0 errors), monolithic makeappx.exe unpack, in-place registration, and live launch (PID 13468, Responding: True).
- next: User reviews phone touch UX/UI and live Continuum switching in Typelle 0.2.54.

### WT-174 · 2026-12-15T17:00:53Z · Nativize all right-click context menus with Win10 14393 MDL2 MenuFlyout styling (0.2.55)
- agent: A-BenLi06
- local: 2026-12-16 01:00:53 +0800
- done: Nativized and unified all right-click context menus across the Typelle editor canvas, native sidebars, status bar, and top-level menus using sharp 0px Win10 10.0.14393.0 MenuFlyout styling without touching shared/editor-core. Added MenuFlyoutProperties attached DependencyProperties (Glyph, Shortcut, ShortcutMargin) and NativeMenuStyling in MenuFlyoutProperties.cs plus 5 sharp 14393 ControlTemplates in App.xaml (TypelleMenuFlyoutPresenterStyle, TypelleMenuFlyoutSeparatorStyle, TypelleMenuFlyoutItemStyle, TypelleToggleMenuFlyoutItemStyle, TypelleMenuFlyoutSubItemStyle) rendering MDL2 glyphs, Accent checkmarks, right-aligned Consolas shortcut columns, and Touch/Continuum density. Expanded app.js with MENU_GLYPHS, expanded CONTEXT_I18N (en/zh-CN), canvas-wide contextmenu capture on .preview-pane and .source-pane (including blank margins outside #preview), link Open/Copy actions in Write/Read modes, document-level browser context menu guard, and localized context labels on Outline, Inspector Summary, and Inspector Detail models. Added native MenuFlyout context menus in MainPage.xaml/.cs and InspectorSummaryPane.xaml.cs for Outline/Blocks rows & empty background (Jump, Copy text, Tab toggle, narrow Close), Inspector references (Go to reference, Copy text), Recent file rows (Open, Copy file name, Remove, Clear), Frontmatter metadata rows (Copy value, Copy field), and NativeStatusBar (View modes, Outline, Search, Settings), alongside zoom-safe coordinates and dynamic Touch/Continuum flyout density updates. Extended tests/run-native-shell.mjs and verified npm.cmd run lint (0 warnings), edgehtml-compat, run-ui-layout, run-native-shell, run-release-metadata, sync-editor-core, empty shared/editor-core diff, MSBuild 14.0 Debug x64 and ARM signed builds (0.2.55.0, 0 errors), monolithic makeappx.exe unpack, in-place registration, and live launch (PID 11696, Responding: True).
- next: User reviews native right-click context menus across canvas, links, sidebars, and status bar in Typelle 0.2.55.

### WT-175 · 2026-12-15T17:50:14Z · Publish signed GitHub Pre-release v0.2.55 (x86/x64/ARM)
- agent: A-BenLi06
- local: 2026-12-16 01:50:14 +0800
- commits: 17e5735
- done: Pushed master (17e5735fac0a2fed767d3dc758aeb0105c7cfad0) to origin, generated clean-commit release provenance for Typelle 0.2.55 (0.2.55.0, assets-57b781606dc3131ec2d82499, resourceDigest 5eae3609fe983b03c8a82a5e500b8641cdc45718e34a0c7f93c268c10ecfcc3b), and passed full node tests/run-validation.mjs --release across Release x86, x64, and ARM (UWP_PLATFORMS=x86,x64,ARM with CN=MarkdownStudio thumbprint 63B5B30103BFAA5EE8D801CF8DD33BEA3D3D2D3D, official Microsoft.VCLibs.ARM.14.00.appx framework, .NET Native compilation, Install.ps1 -VerifyOnly for x64, and ZIP/manifest SHA256 checks; ARM64 omitted because UWP ARM64 requires TargetPlatformMinVersion >= 10.0.16299.0 while Typelle maintains Windows 10 10.0.14393.0). Restored clean provenance checkout, tagged v0.2.55 on 17e5735, and published GitHub Pre-release https://github.com/A-BenLi06/Typelle/releases/tag/v0.2.55 attaching Typelle-0.2.55-preview-uwp-release.zip (29502086 bytes, SHA256 DCE06E96DCA764C4F96745E1EDE523235A02CAF24360AC499E248B1F5FE2F782), distribution-manifest.json (22023 bytes), and toolchain-report.json (23547 bytes).
- next: User reviews or installs Typelle 0.2.55 Preview from GitHub Releases.

### WT-176 · 2026-12-17T07:38:02Z · Native Win10 14393 UI polish: themed ContentDialog, sharp controls, accent selector, and ToggleSwitch preferences
- agent: A-BenLi06
- local: 2026-12-17 15:38:02 +0800
- done: Added configurable Accent color setting (Typelle theme default / Follow Windows system, High Contrast Highlight fallback) synced live via shared SolidColorBrush resources and UISettings/AccessibilitySettings listeners; styled ContentDialog (unified 1/2/3+ button chrome), Slider, ToggleSwitch (0px sharp geometry replacing Preferences CheckBox toggles), ComboBox PopupBorder and ComboBoxItem, implicit ToolTip, and HyperlinkButton for Windows 10 10.0.14393.0; completed High Contrast palette handling in MainPage and RefreshPalette across PreferencesPane, ShortcutsPane, ProductInfoPane, and InspectorSummaryPane; verified parser regression (425 assertions), CDP smoke (764 assertions), native shell contract, command sweep (88 commands, 0 failures), signed Debug x64 and ARM 0.2.56.0 builds, and live x64 AppX launch (PID 20960).
- next: User reviews native Group A polish in Typelle 0.2.56 Preview or selects Group B/C/D follow-up items.

### WT-177 · 2026-12-17T09:29:23Z · Fix native MenuFlyout fallback, nativize inline selection toolbar, and redesign Preferences with Windows 10 14393 Settings SplitView
- agent: A-BenLi06
- local: 2026-12-17 17:29:23 +0800
- done: Fixed MenuFlyout runtime fallback to Web .context-menu by removing unregistered static MenuFlyoutProperties templates in App.xaml and MenuFlyoutProperties.cs, switching to standalone MenuFlyoutPresenter styles with native MenuFlyoutItem chrome, and transforming ShowNativeContextMenu coordinates from EditorWebView to EditorWorkspace. Added NativeInlineToolbar (Grid.Row=1 AppBarButton floating bar with updateNativeInlineToolbar and executeInlineToolbarAction bridge handlers, docked-sidebar clamping, epoch-safe selection bookmarking, and suppression/dismissal of Web #visualInlineToolbar and #visualCodeToolbar in UWP mode). Redesigned PreferencesPane after Windows 10 14393 Settings with native SplitView (Inline >= 720px, Overlay < 720px), unified top-left Back arrow headers across PreferencesPane/ShortcutsPane/ProductInfoPane, AutoSuggestBox (QueryIcon=Find) search, capsule ToggleSwitch and rounded Slider thumb, wider ComboBoxes, and HyperlinkButton links. Verified run-parser-regression.mjs (425 assertions), run-smoke-cdp.mjs (764 assertions), run-native-shell.mjs, command-sweep.mjs (88 commands, 0 failures), signed Debug x64 and ARM 0.2.58.0 builds, unpacked x64 AppX deployment, and live Windows UIAutomation on Typelle 0.2.58.0 (PID 27544): native File menu (18 MenuItems), NativePreferences (SplitView, AutoSuggestBox, 7 categories, Sliders, ComboBoxes, Hyperlinks), right-click MenuFlyout (7 NativeContext-* MenuItems), and 6 NativeInline-* AppBarButtons.
- 坑: UWP 10.0.14393.0 MenuFlyout templates referencing unregistered static attached-property classes or calling MenuFlyout.ShowAt directly on WebView fail at runtime and trigger Web fallback; transform WebView coordinates to a XAML ancestor and use native MenuFlyoutItem chrome without unregistered bindings.
- next: User verifies live Typelle 0.2.58.0 Preview window (Ctrl+, Settings SplitView, right-click native MenuFlyout, and Write-mode NativeInlineToolbar).

### WT-178 · 2026-12-17T10:14:57Z · Complete Native UI Polish Groups A-D: command palette icons/highlight/footer, compact find/replace, outline section tracking/filter/empty state, active menu highlight, customized shortcut badges, and 0px startup/motion
- agent: A-BenLi06
- local: 2026-12-17 18:14:57 +0800
- done: Completed all remaining items from Native UI Polish Groups B, C, and D alongside Group A (already shipped in ed68bea/c19e444). Group B: expanded MENU_GLYPHS and added commandGlyph helper in app.js so all 88 commands carry MDL2 icons; added real-time accent/SemiBold query-match Run highlighting and a localized count/key-hint footer to NativeCommandPaletteOverlay; replaced vertical find/replace option CheckBoxes with a compact single-row Aa/\\b/.* ToggleButton strip, added leading Search/Replace glyphs, and promoted match count to a warning-aware InspectorMatchBadge; added caret-to-heading activeSourceLine tracking, 3px left accent indicator bar + AutoScrollIntoView, AutoSuggestBox NativeOutlineFilter, and centered MDL2 empty states to NativeOutlineSidebar. Group C: kept open-state subtle fill + 2px accent underline on top menubar anchors and CompactMenuButton; removed unused PreferencesPane RowView.Divider (fixing CS0649 warning) and synced PreferencesPane nav icon accent + font weight with active selection; added localized Custom badges and accent-tinted keycaps for rebound shortcuts in ShortcutsPane. Group D: replaced StatusOverlay purple-blue colors and circular Ellipses with neutral Win10 colors, system accent fallback, and 0px Rectangles, and added 120ms CubicEase fade+slide entrance motion gated by UISettings.AnimationsEnabled and AccessibilitySettings.HighContrast across Command Palette and narrow sidebars. Verified run-parser-regression.mjs (425 assertions), run-smoke-cdp.mjs (764 assertions), run-native-shell.mjs, command-sweep.mjs (88 commands, 0 failures), zero-warning/zero-error signed Debug x64 and ARM 0.2.59.0 builds, unpacked x64 AppX deployment, and live Windows UIAutomation on Typelle 0.2.59.0 (PID 25236).
- next: User inspects the running Typelle 0.2.59.0 Preview window across Command Palette (Ctrl+K), Find/Replace (Ctrl+F), Outline sidebar filter/tracking, top menu flyouts, Preferences/Shortcuts, and editor right-click MenuFlyout.

### WT-179 · 2026-12-17T10:34:02Z · Fix crash when switching interface language inside PreferencesPane by deferring ComboBox item rebuilds until its Popup closes
- agent: A-BenLi06
- local: 2026-12-17 18:34:02 +0800
- done: Diagnosed live 0xc000027b (E_UNEXPECTED) crash during in-app language switching via CDB dump/live attach analysis: clicking an option in NativePreference-settingsUiLang triggers SelectionChanged -> OnNativePreferenceChanged -> ApplyModel synchronously while the ComboBox's Popup (CarouselPanel) is still closing; clearing ComboBox.Items re-entered Windows_UI_Xaml!DirectUI::ItemContainerGenerator::StartAtImpl during CarouselPanel::MeasureOverride and fail-fasted the process. Fixed PreferencesPane.xaml.cs by tracking each ComboBox's template Popup, deferring ComboBox.Items rebuilds via pendingComboRefreshes until both DropDownClosed and Popup.Closed complete (then dispatching on CoreDispatcherPriority.Normal with SelectedIndex = -1 before Items.Clear), and materializing self-contained choice lists cleanly. Verified run-native-shell.mjs, zero-warning/zero-error signed Debug x64 and ARM 0.2.60.0 builds, unpacked x64 AppX deployment (PID 8492), and 4 consecutive real mouse-click language switches (zh-CN -> en -> zh-CN -> auto -> zh-CN) plus closing back to the localized File menu without crashing.
- 坑: In Win10 UWP 14393, never clear or rebuild ComboBox.Items while the ComboBox dropdown Popup/CarouselPanel is still open or animating closed; defer item collection replacement until Popup.Closed and Dispatcher next frame.
- next: User verifies language switching in the live Typelle 0.2.60.0 Preview window.

### WT-180 · 2026-12-17T14:02:57Z · Showcase live Typelle 0.2.60 UI and publish signed GitHub Pre-release v0.2.60 (x86/x64/ARM)
- agent: A-BenLi06
- local: 2026-12-17 22:02:57 +0800
- commits: c5eac45
- done: Captured and visually inspected 8 live 1920x1170 feature screenshots of Typelle 0.2.60.0 covering the main three-column workspace, expanded native File MenuFlyout with Group C open-state underline, Command Palette with real-time query highlighting and MDL2 icons, Right Inspector Find/Replace with Aa/\b/.* toggles and match badge, editor right-click native MenuFlyout, floating native NativeInlineToolbar on text selection, Windows 10 Settings-style SplitView PreferencesPane, and native ShortcutsPane, assembled into user-facing artifact feature-showcase.md without mutating the user's open document. Generated clean-commit release provenance on c5eac4514aae3606c00dc66d4c9db7e3ace722af (Typelle 0.2.60 / 0.2.60.0, assets-0f71d1e327af9d7f9c729baa, resourceDigest fe899b46e5b9229610638b055fcf765c0173252f297ea28174103bed2d23b808), staged the Authenticode-verified official Microsoft.VCLibs.ARM.14.00.appx (14.0.24123.0) via UWP_ARM_VCLIBS_PACKAGE outside artifacts/uwp-release/Dependencies/ARM so archiveUwpPackage cleanup would not delete it, and passed full node tests/run-validation.mjs --release across Release x86 (3122683 bytes, SHA256 38FE97A391835E9CAB6913577DC440E329732F1A1575E355B973CB92F44A7FE0), x64 (3185325 bytes, SHA256 15B870C17DA7F8C73374E8A96A71B242E51662BCFA7CF147F85BC3DADE8EA861), and ARM (3138820 bytes, SHA256 A81D3B8FB258FF0FB63543DCC42C6853A75F6175CD96565A079166E6B6E0DD21) with CN=MarkdownStudio thumbprint 63B5B30103BFAA5EE8D801CF8DD33BEA3D3D2D3D, .NET Native compilation, Install.ps1 -VerifyOnly for x64, and ZIP/manifest SHA256 verification. Restored clean checkout on generated provenance files, pushed master, tagged v0.2.60 on c5eac45, and published GitHub Pre-release https://github.com/A-BenLi06/Typelle/releases/tag/v0.2.60 with Typelle-0.2.60-preview-uwp-release.zip (30410661 bytes, SHA256 FAFFBD0D369D06BC3C62E9432F4E621E6BF9C90BBADE3C1D92DD18FCC2067B92), distribution-manifest.json (22023 bytes, SHA256 04DDF6721A450E5A6CD87BA1F77158EF9F4FA4A9E7E86C320C962E8736432770), and toolchain-report.json (23547 bytes, SHA256 E3CE2A5B0D380814AE2813092DCE4DCD0C307A6C7AD26F6397485B2106612F09).
- next: User reviews feature-showcase.md and Typelle 0.2.60 (Preview) release on GitHub.

### WT-181 · 2026-12-17T15:53:49Z · Document the Typelle 0.2.60 workspace with screenshots
- agent: A-BenLi06
- local: 2026-12-17 23:53:49 +0800
- done: Finished the Antigravity documentation handoff by collecting the eight existing Typelle 0.2.60 screenshots and the README refresh in one commit. The README presents the Windows workspace and native controls, with links to the preview packages, browser entry point, and support documentation. Verified the local README links and section anchors, decoded all eight 1920x1170 PNGs, and verified release metadata and the editor asset version. This documentation update keeps the public version at 0.2.60.

### WT-182 · 2026-12-26T08:34:46Z · Align native menu shortcut hints in Typelle 0.2.61
- agent: Codex
- local: 2026-12-26 16:34:46 +0800
- done: Replaced space-padded command text with a shared SDK 14393 XAML template for regular, compact and context flyouts. The label can trim before the smaller right-aligned shortcut. Empty and narrow touch hints collapse, high contrast uses full opacity, and command routing and tooltip text stay separate. Regenerated version metadata and asset tokens. Passed native shell contract, template structure checks, release identity regressions, git diff --check and unsigned x64 Debug packaging. Signed validation lacked signing configuration. With SKIP_UWP_BUILD, distribution and build-plan checks passed. The harness hit its 25-second child deadline on the zero-assertion fixture. A retry passed that fixture and the runtime exception fixture but timed out on the timeout fixture. No installed-app visual check.

### WT-183 · 2026-12-27T07:15:27Z · Open Typelle 0.2.62 documents in independent UWP windows
- agent: Codex
- local: 2026-12-27 15:15:27 +0800
- done: Each picker result, explicit recent selection, file activation, shared document, text drop or New command gets its own editor. Reload stays local. Separate draft keys preserve unsaved work across suspension and normal relaunch. Reuse a remaining view as the display anchor after the main window closes. Restrict the Debug timer to its owning dispatcher. Added run-document-windows.mjs to validation. Passed the document windows, file lifecycle and native shell suites, metadata checks, diff checks and unsigned x64 Debug build. A temporary isolated package verified two real views with a dirty first draft. Shell activation showed a missing third window after closing the first. The explicit anchor fix passed the three-file retest. Unregistered the test package and removed its files. An empty hidden metadata directory remains under ignored artifacts.

### WT-184 · 2026-12-27T14:02:55Z · Use a native Store-style SplitView for Typelle 0.2.63 navigation
- agent: Codex
- local: 2026-12-27 22:02:55 +0800
- done: Moved navigation out of the HTML layout and the status bar into a 48 DIP compact rail with a 288 DIP expanded pane. The hamburger reveals file actions, outline or blocks, filtering and Preferences. Use CompactOverlay on narrow windows, a horizontal action row for short panes and no rail in focus mode. Select the layout from the outer window width to avoid feedback when docking resizes the WebView. Send parsed navigation rows directly and restore HTML output for browser fallback. Updated shell docs and regression coverage. Passed native shell, document windows, UI layout, metadata and asset checks plus unsigned x64 Debug packaging. The isolated UWP test confirmed 48 to 288 DIP docking, overlay sizing, search, two independent panes and the short layout at 550 by 382. Removed the temporary registration and package files. An empty hidden metadata folder remains in ignored artifacts. The desktop capture is artifacts/typelle-splitview.png.

### WT-185 · 2026-12-28T14:17:02Z · Anchor the SplitView toggle and footer in Typelle 0.2.64
- agent: Codex
- local: 2026-12-28 22:17:02 +0800
- done: Integrated the existing vertical navigation changes, with a snapshot in artifacts/pre-navigation-placement.patch. Put the pane toggle before File or the compact ellipsis menu in a fixed 48 DIP header slot. Keep Open, Recent files and Find vertically aligned below it. A scrolling body keeps Preferences pinned at the bottom even in short windows. Updated the menu breakpoint and navigation regression checks. Passed unsigned Debug x64 packaging, native shell, UI layout, document windows, metadata and asset checks. An isolated UWP test confirmed a stable 48 by 44 toggle across expansion, collapse, resize and scrolling at 1060 by 742 and 520 by 380. Removed the test registration and files, leaving an empty hidden metadata folder. Captures are in artifacts/typelle-nav-064.png and artifacts/typelle-nav-compact.png.

### WT-186 · 2026-12-28T14:31:18Z · Audit motion and responsive layouts in Typelle 0.2.65
- agent: Codex
- local: 2026-12-28 22:31:18 +0800
- done: Coalesced WebView layout and gutter work per frame. Propagated the Windows motion preference and stopped custom entrance storyboards on close or docking. Used compact command palette spacing in short windows. Reproduced automatic SplitView dismissal during resizing and traced a second close after layout. Guarded automatic dismissals while preserving explicit user actions and preference category selection. The isolated x64 Debug host passed repeated overlay and dock transitions, quick palette reopen and search layout checks. The UI layout, native shell, smoke, document windows and gesture tests passed. See docs/motion-layout-0.2.65.md for scope and limitations. Unregistered the disposable app and removed its files. Ignored artifacts contain screenshots and an empty hidden package metadata folder.

### WT-187 · 2026-12-29T05:02:35Z · Use the native Windows ProgressRing for Typelle 0.2.66 startup
- agent: Codex
- local: 2026-12-29 13:02:35 +0800
- done: Replaced three pulsing rectangles and their repeating storyboard with a 40 DIP UWP ProgressRing. Use the system accent, localized loading text and existing motion preference. Stop the ring on successful dismissal, failure and navigation away. Passed x64 Debug unsigned packaging, release and asset validation and diff checks. UI Automation confirmed the ProgressRing and localized accessible name in an isolated package, then verified disappearance after startup. Repeated with a missing editor bridge in the disposable test copy and confirmed the error replaced the ring. Removed the test registration and files, leaving an empty hidden metadata directory.

### WT-188 · 2026-12-29T09:21:47Z · Stage Typelle 0.2.66 release candidates and verify the x64 Windows workflow
- agent: Codex
- local: 2026-12-29 17:21:47 +0800
- commits: e73f5ab
- done: Pushed the six product commits and verified bilingual GitHub draft 502114659 at e73f5ab. No tag or public assets were created. Regenerated clean provenance and editor tokens for packaging only. Passed the non-package validation suite with SKIP_UWP_BUILD=1. Separately built unsigned Release StoreUpload and native bundles with MSBuild 14 for x86, x64 and ARM. Checked identity MarkdownStudio.Uwp / CN=MarkdownStudio, version 0.2.66.0, minimum 10.0.14393.0 and all 90 packaged web files per architecture. Combined byte-equivalent resource contents with MakeAppx and included three symbol archives in the upload. Verified artifacts/rc066/candidate upload SHA256 df61d8001724cc23119862b4ce80be1e5b1bc848c6c083f0ea7ed466331b68fa and unsigned native bundle SHA256 b34f7538b9758b698b8ff34a693d9bac811e255df0f84e097250beae1c5b6fdc. On Windows 10, isolated x64 Release registration in Temp passed launch, aligned File menu, independent New window, editing and Save with disk verification. Confirmed native ProgressRing movement and dismissal with delayed readiness in a disposable copy. Removed all three test registrations.
- 坑: ARM64 requires build 16299 in the installed toolchain. Preserved 14393. WACK requires elevation. The configured channel is preview and only a matching test certificate was available. No test signing was used.
- next: Authenticate to Partner Center and verify the reserved product identity before any upload. Obtain production signing and complete certification and upgrade checks before publication.

### WT-189 · 2026-12-29T11:36:55Z · Isolate Partner Center packaging from the Typelle sideload family
- agent: Codex
- local: 2026-12-29 19:36:55 +0800
- done: Added tools/build-store.py to stage committed sources in a temporary directory, apply a separate identity, regenerate metadata, build unsigned StoreUpload packages and verify the final bundle and symbols. Preserved the default identity, version 0.2.66 and Windows build 14393. Tested metadata generation in a temporary fixture, rejection of the sideload identity and archive checks on the existing x86, x64 and ARM candidate. No Store build or upload with a reserved identity yet. The Partner Center availability check rejected Typelle. Typelle Markdown was available at the time of checking. No name was reserved.

### WT-190 · 2026-12-29T12:58:10Z · Reserve Typelle Markdown and upload the first Store package
- agent: Codex
- local: 2026-12-29 20:58:10 +0800
- commits: 6eb1839
- done: Reserved standalone Store ID 9N7872VRNNPR and recorded its identity in uwp/store-identity.json. Build with python tools/build-store.py uwp/store-identity.json. The separate GitHub identity remains unchanged. Verified the three application manifests, embedded metadata and symbol archives for x86, x64 and ARM, version 0.2.66.0 and minimum 10.0.14393.0. SHA256 e5eb309e7aa555f408f53d0b359fffec26ed574b161d99b590eec3d8aec0e9a2. Launched isolated x64 native Release, captured English and Simplified Chinese screenshots and removed the temporary registration. Partner Center marked pricing, packages and both listings complete. Confirmed zero retail price, 240 markets, public audience, discoverability, immediate release after certification and no end date. Selected Desktop and Windows 10 Mobile. Submission 1 remains in draft. No public release or signed upgrade test.
- next: Complete privacy policy and publisher acceptance of IARC terms before requesting certification. Check the direct link and independent exact-name search after publication.

