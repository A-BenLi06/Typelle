# EdgeHTML 共享输入内核重整与验收方案

## 1. 目标与依据

参考 [Typedown/Muya 源码](https://github.com/byxiaozhi/Typedown/tree/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib)，完善自有内核，保留现有解析器和 EdgeHTML/UWP 宿主。两款产品共用输入、选区、事务和历史机制，通过行为配置分别对齐 Typora 与 Obsidian。

已确认的范围：

- 本轮统一修改、提交和验收两个 worktree。
- 真机门槛为本机 Windows 10 22H2；其他架构执行现有构建检查。
- 参考版本固定为本机 Typora 1.14.9、Obsidian 1.13.7，记录相关编辑设置。
- 延续 ZCode「obsidian uwp」「typora uwp」会话中的要求，覆盖光标、换行、语法转换、公式及数据保真。

当前两线解析回归均通过，但交互验收存在缺口：列表 Enter 没有按光标切分内容、缺少输入法合成管理、历史记录遗漏可视选区，以及部分测试断言参数颠倒、零用例仍成功退出。

## 2. 共享内核改造

**共享方式**

在 `shared/editor-core/` 建立独立模块，以当前主工作区为维护源，两条分支保存同版本副本，通过同步工具和内容哈希校验一致性。两个产品均能独立构建；产品外壳、文件管理和快捷键差异留在适配层。

**统一状态与接口**

- 以 Markdown 文档状态为权威数据，DOM 是编辑视图。为现有解析器补充块、可编辑叶节点及原始源码区间，保留未修改片段。
- 选区保存为 anchor、focus、方向及边界归属；位置使用稳定节点 ID 和 UTF-16 偏移，明确处理换行、代理对和组合字符。
- 共享入口采用 `EditorCore.create({ root, sourceAdapter, parserAdapter, profile, onCommit })`，提供 `dispatch`、`flush`、`snapshot`、`dispose`。
- 每个文档维护内容、版本和历史；每个视图维护选区、滚动和合成状态，防止 Obsidian 标签、分屏之间互相覆盖。

**输入事务**

统一采用“事件归一化 → 编辑意图 → 内容变更 → 局部绘制 → 选区恢复 → 历史及保存通知”的流程。

- Enter、删除、缩进、格式转换、粘贴及菜单命令进入同一事务入口。
- 普通原生输入通过 `input` 回读受影响区域；`beforeinput` 仅作能力增强，缺失时仍完整工作。
- 管理 `compositionstart/update/end`，兼容 `isComposing` 和 229 键码；候选确认不触发换行或 Markdown 快捷转换，合成结束只提交一次。
- 保存、撤销、切换模式或文档、挂起前统一处理待提交输入，消除不同计时器之间的竞争。

**光标与所见即所得**

- 建立源码与 DOM 的显式位置映射；隐藏标记、复选框、行号、公式渲染和提示层分别标记，装饰内容不计入正文偏移。
- 块转换、拆分、合并明确返回变更后的选区，取消依赖行号、同类标签序号及“统一移到块尾”的恢复方式。
- 普通编辑只更新受影响区域；空尾段保持稳定。整段 HTML 替换继续使用 `withPreviewEditingSuspended`。
- 用事务版本和输入手势状态处理 `selectionchange`，替代固定冷却时间。异步数学或图表结果必须校验文档、节点和版本。
- 撤销记录内容与选区。结构操作、粘贴和一次中文合成各为完整操作；单纯源码标记显隐不制造撤销记录。

## 3. 行为契约

具体显隐与按键差异以对应原版的固定测试配置为准，写入产品行为配置和预期结果。

| 场景 | 必须满足的结果 |
|---|---|
| 标题触发 | 单独输入 `#` 不跳行；`# ` 至 `###### ` 转换后，后续字符进入当前标题正文。 |
| 列表触发 | `1.`、`2.`、`-`、`+`、`*` 及任务列表触发后光标留在当前项；保留起始编号和标记语义。 |
| Enter / Shift+Enter | 覆盖行首、行中、行尾、空行及选区替换；正确区分分段、行内换行、续项和退出。列表中间 Enter 必须保留左右两部分。 |
| 嵌套与删除 | 空项退出按层级处理；Backspace、Delete、Tab、Shift+Tab 正确合并、拆分和调整层级，不吞后续内容。 |
| 代码与表格 | 围栏创建后进入代码正文；换行、缩进不丢文本。表格导航、增行、单元格换行保持正确落点与序列化。 |
| 行内所见即所得 | 粗体、斜体、代码、链接、数学等在输入、点击、方向键进入或离开时正确切换；未闭合语法保留可编辑文本。 |
| 输入法与 Unicode | 中文候选确认、取消、连续输入及中英文切换不重复提交、不误换行；emoji 和组合字符不被截断。 |
| 复杂 Markdown | 引用、callout、脚注、wikilink、图片、frontmatter、原始 HTML、数学定界符及嵌套语法保持原有能力和保真规则。 |
| 跨操作连续性 | 编辑后立即撤销、保存、切换模式或标签，内容和选区仍正确；后台视图更新不抢焦点。 |

## 4. 验收流程与方法

### 第一层：先验证测试工具可信

修复断言参数颠倒、只打印不判断、固定服务端口及零用例成功退出等问题。启动失败、脚本异常、超时、进程异常结束和必测项未执行均不得返回通过。

加入反向验证：故意提供错误文本、偏移一位的光标和空用例集，确认验收工具确实失败。

### 第二层：建立统一用例与原版基准

每条用例保存：

- 初始 Markdown、模式、设置和初始选区；
- 按键、鼠标、粘贴或输入法操作序列；
- 每一步预期文本、选区、块结构和撤销结果；
- Reference observations when needed to resolve behavior differences; screenshots or recordings where useful.

覆盖矩阵按“产品 × 模式 × 语法 × 操作 × 光标边界 × 选区类型 × 输入方式”登记适用组合。嵌套和连续操作增加固定种子的生成测试，不用用例数量代替覆盖说明。

### 第三层：模型及浏览器自动回归

- 纯逻辑测试验证拆分、合并、位置映射和历史还原。
- Chromium 通过 CDP 输入回放验证 DOM 集成，保留两线现有解析与冒烟回归。
- 每步检查完整 Markdown 和选区两端；另设继续输入指定字符的检查，确认字符实际落点，避免只依赖内核自己的位置映射。
- 覆盖连续快速输入、鼠标拖选期间更新、延迟数学渲染、长文档及模式切换。

### 第四层：EdgeHTML 真机对照

在两个实际 UWP 包中回放同一批用例：

- Choose a suitable Windows input tool. Use actual input-method composition when checking candidate behavior; pasted text alone does not demonstrate composition.
- Debug 宿主通过 `InvokeScriptAsync`／`ScriptNotify` 提供测试准备和只读观察接口。交互步骤不直接调用被测编辑函数。
- Inspect text, selection and scrolling in the relevant app. Collect events, screenshots or recordings when they explain a discrepancy; recording every run is optional.
- 验证部署包和共享内核哈希，使用隔离测试文档及草稿，避免旧资源或旧草稿影响结论。
- Run device comparisons on demand. No work-hour restriction, external reservation or skill-specific workflow applies. Report which checks actually ran.

### 放行条件

- Verify the affected behavior in both products. Use focused repetition where a timing or continuity risk warrants it; a fixed run count is not a blanket completion requirement.
- Check text and actual insertion destinations; inspect visible selection and scrolling when those behaviors change.
- Run relevant parser, smoke and command checks. Verify packages when editor assets or host code change, and use the architecture matrix where warranted. Report actual toolchain availability separately.
- Release 包完成关键输入、保存重开和资源版本复核；两包共享内核内容一致。
- Resolve relevant failures and report implementation scope accurately. Optional recordings or unrelated checks do not delay a completed fix.

## 5. 实施顺序与交付

按以下顺序形成可回归的提交批次：

1. 修复验收工具，建立问题复现和原版行为基准。
2. 提取共享状态、位置映射、事务及观察接口。
3. 修复标题、列表、换行、删除、代码和表格。
4. 接入所见即所得、输入法、历史及多视图适配。
5. 完成双线真机验收、打包、缓存版本更新和验收报告。

每阶段替换对应旧处理入口，确保同一输入只处理一次。同步更新 UWP 资源收集、部署和包校验，让共享模块进入实际安装包。

交付包含共享内核、两线适配、可重复执行的用例、覆盖矩阵、录屏与事件证据、包版本及剩余问题清单。新增项目文档和测试描述默认英文。

Commit completed batches as **A-BenLi06 <ben_li06@outlook.com>** and record changes and reasoning in the root walkthrough with machine UTC and local offset. Use focused checks appropriate to the change.

