# 编辑器增强共享组件（typora / obsidian 两线通用）

两个项目的 `app.js` 出自同一引擎内核（同一 IIFE 结构、同一 `handleVisualKeydown` /
`handleKeydown` / `collectVisualCode` 锚点），以下增强在 obsidian-uwp 分支实现并验证，
typora 线可直接采用相同锚点移植。patch 文件见本目录（若有）。

## 1. 快速补全（括号/引号自动配对）

视觉编辑器（`handleVisualKeydown`）与源码编辑器（`handleKeydown`）各一份实现：

- 输入 `(` `[` `{` `"` `'`：有选区 → 包裹选区；无选区 → 插入成对符号，光标落中间
- 输入关闭符 `)` `]` `}` `"` `'`：若光标下一个字符恰好是同一关闭符 → 跳过（type-over）
- 空对之间按 Backspace → 整对删除
- 引号防误配：前后任一是字母/汉字时不配对（`don't` 安全）
- 代码块/行内代码/frontmatter 内不配对（视觉侧用 closest 守卫）

obsidian 线函数名：`runVisualAutoPair` / `runVisualAutoPairBackspace`（视觉）、
`handleSourceAutoPair` / `handleSourceAutoPairTypeOver` / `handleSourceAutoPairBackspace`（源码）。

## 2. 视觉代码块行为修复（写作模式铺平行结构）

解析器把围栏代码块渲染为 `pre > code > span.code-row`（每行行号+内容 span），
contenteditable 下在块内打字/回车会产生落在 .code-row 结构之外的内容，序列化时丢失。
写作模式下调用 `flattenVisualCodeRows()` 把行 span 摊平为纯文本节点：

- `collectVisualCode` 的 textContent 回退路径天然兼容
- Enter 显式处理：插入 `\n` 文本节点（contenteditable pre 原生换行）
- Tab 显式处理：插入 4 空格
- 读模式保留行号行（不受影响）；`.md-diagram/.md-math/.md-html-block` 内的 pre 不摊平

## 3. ``` + Enter 围栏快捷键

`runVisualFenceShortcut`：写作模式光标所在段落文本为 ```` ``` ```` / ```` ~~~ ````（可带
语言后缀如 ```js）时按 Enter，替换为代码块并把语言写入
`data-lang` + `data-md-code-info-source`（走 encodeDataAttr，与序列化器 decode 一致）。

## 4. highlight.js 共享（typora 线已 vendor）

`vendor/highlight/highlight.min.js`（v9.18.5 UMD/ES5，EdgeHTML 安全）两个项目共用同一
文件。obsidian 线计划在读模式与分屏列接入（写模式摊平为纯文本编辑，不做 token 着色）。
typora 线接入时注意：渲染出的 .code-row 行号 span 会进入 hljs 的 token 流，接入前需
按行拆分或去掉行号结构。

## 5. hljs 语法高亮集成（typora 线已在 vendor，obsidian 线已接入读模式）

- hljs 9.18.5 的 API 签名是 `hljs.highlight(language, code, ignoreIllegals)`——语言在前；
  10/11 的 `highlight(code, {language})` 对象签名会报 Unknown language: <代码本身>
- 渲染出的 .code-row 行号 span 会进入 hljs 的 token 流；obsidian 线的解法是写作模式摊平
  行结构、读模式对每个 .code-line 逐行独立高亮（跨行 token 为已知近似）
- 懒加载：script 标签注入 + onload 回调（参考 ensureMermaidReady 模式），缓存键
  data-hljs-src = source + \u0000 + language 防重复
- token 配色用 CSS 变量（--hljs-keyword 等）按主题定义，不用 hljs 官方主题 CSS

## 锚点核对清单（typora 线移植时逐一确认存在）

- `handleVisualKeydown` 内 `event.key === " " && runVisualMarkdownShortcut()` 触发行
- `handleKeydown`（源码）起始 `var mod = event.ctrlKey || event.metaKey;`
- `collectVisualCode` 的 `.code-line` 分支与 textContent 回退
- `markdownFragmentToVisual("```text\n\n```")` 代码块工厂
- `applyVisualCodeLanguage` 的 data 属性写法（data-lang / data-md-code-info-source）
