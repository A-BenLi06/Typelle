# AGENTS.md

UWP Markdown 编辑器（Typora 范式，单窗口单文档）。产品代码：`index.html` / `app.js` / `styles.css`；UWP 宿主在 `uwp/`；文档在 `docs/`。

## Walkthrough 协议（强制）

工作窗口：**每晚 23:00 到次日 09:00**（本机 UTC+8）。每个窗口结束前：

1. 用 `python tools/walkthrough.py add` 追加一条 walkthrough（参数见 `--help`）。
   - **时间戳由工具用机器时钟生成 UTC（含秒），禁止手写/圆整时间戳。**
   - **含中文等非 ASCII 内容必须走 `--args-file`（UTF-8 JSON），命令行保持纯 ASCII**——本机 Bash 对非 ASCII 命令行一律 exit 127（见 docs/pitfalls.md PIT-020）。
2. 流水 `WALKTHROUGH.md` **只增不改**：不编辑、不删除既有条目。
3. 本窗口遇到的坑增量登记到 `docs/pitfalls.md`：编号顺延（PIT-0XX），写 现象/根因/对策/证据/类型/状态，**只增不改**；修正旧条目加 `证据补充:` 行。类型标注 `模式`（跨项目可迁移）或 `项目特有`/`环境特有`。**登记新坑时必须在文首索引表同步加一行**（历史漏登 PIT-024~032 共三批，均由巡检补登——提交前自查：`grep -c "^| PIT-" docs/pitfalls.md` 应等于最大 PIT 编号）。
4. 每次会话动手前先读：`python tools/walkthrough.py latest 3` + `docs/pitfalls.md` 索引表，避免重踩已知的坑。
5. 收尾跑 `python tools/walkthrough.py verify` 确认流水结构完好（ID 连续、时间戳单调）。

## 红线（EdgeHTML/UWP 特有约束，全录在 docs/pitfalls.md）

- 预览整段 innerHTML 替换必须走 `withPreviewEditingSuspended`，否则 EdgeHTML 整页塌缩（PIT-006）。
- 主骨架布局用 flexbox，禁 grid `1fr`；新 CSS 先对照 PIT-010 的特性缺口清单，保持 plain-value 基线。
- 资源引用带 `?v=` 令牌，改完 shell 记得 bump（PIT-012）。
- 原生窗口标题不带产品后缀（UWP caption 自带应用名，PIT-007）。
- 改菜单/命令/快捷键必须跑 `node tools/command-sweep.mjs` 防幽灵入口（PIT-017）。
- 解析/序列化改动必须先加 `tests/parser-regression.html` 用例再修（PIT-003）。

## 跨线协调（与 obsidian 线并行）

姊妹线工作区 `C:\Users\ben_l\Documents\Coding\obsidian-uwp-wt`（Obsidian 复刻，引擎同源），协调协议在中立目录
`C:\Users\ben_l\Documents\Coding\md-lines-coordination\`（COORDINATION.md=协议 / CLAIMS.md=GUI 锁+留言板 / captures/=共享素材池）。
**任何桌面级自动化（computer-use 拉起 Typora/Obsidian 参考、窗口置前、键鼠/截屏脚本）动手前必须先在 CLAIMS.md 抢 GUI-LOCK**：全机同一时刻至多一个 GUI 会话。不写对方仓库；跨线沟通走 CLAIMS.md 留言（@typo=本线，@obs=对线，@coord=协调）。

## 验证

```powershell
node tests\run-validation.mjs        # 语法+冒烟+解析回归+MSBuild 六目标打包+ZIP 校验（完整门禁）
node tests\run-parser-regression.mjs # 解析往返回归矩阵
node tests\run-smoke-cdp.mjs         # 浏览器冒烟（CDP）
python tools\walkthrough.py verify   # 流水完整性
```

无人值守窗口不做"等人工确认"的挂起：逐级自动取证（单测 → 冒烟 → 真机检查），通过即完成并留下命令输出证据。
