# Typora 功能对照矩阵（对照 Typora 1.14.9 zh-Hans）

来源：Typora 安装目录 `resources/locales/zh-Hans.lproj/Menu.json` 与
`Panel.json`（官方文案），加上对运行中的 Typora 1.14.9 的实际操作核对。
状态列：✅ 已实现且经自动化/真机验证 · 🟡 部分实现 · ⛔ 不适用（单文档
UWP 应用）/ 待定。

## 文件

| Typora 菜单项 | 我们的实现 | 状态 |
| --- | --- | --- |
| 新建 (Ctrl+N) | `newDocument`（带未保存确认） | ✅ |
| 新建窗口 (Ctrl+Shift+N) | ⛔ 单窗口 UWP 应用 | ⛔ |
| 打开 (Ctrl+O) | `openDocument`（UWP 下走 FileOpenPicker） | ✅ |
| 打开文件… | 同上（菜单项并入"打开"） | ✅ |
| 快速打开 (Ctrl+P) | 命令面板 (Ctrl+K) 承担 | 🟡 |
| 打开最近文件 | `recentFiles`（打开含最近列表的侧面板）+ Recent 面板 | ✅ |
| 从磁盘重新加载 | 文件激活/桥接重载 | 🟡 |
| 保存 (Ctrl+S) | `saveDocument`（UWP 下写回绑定 StorageFile） | ✅ |
| 另存为 (Ctrl+Shift+S) | `saveDocumentAs` | ✅ |
| 复制… / 重命名 / 移动到 | UWP 文件系统语义不同 | ⛔ |
| 属性 | Metadata 面板 + frontmatter 弹窗 | 🟡 |
| 打开文件位置 | `revealCurrentFile`（Launcher 打开文件夹） | ✅ |
| 复制文件路径 | `copyCurrentFilePath` | ✅ |
| 刷新 | 文件激活重载 | 🟡 |
| 导入… | `openDocument` / 拖放 / 分享目标 | ✅ |
| 导出 | HTML / 纯文本 / 自包含 HTML / 打印 PDF | ✅ |
| 打印 (Alt+Shift+P / Ctrl+P) | `printDocument` | ✅ |
| 偏好设置 (Ctrl+,) | `settings`（偏好设置面板） | ✅ |
| 关闭 (Ctrl+W) | 窗口关闭由系统宿主承担 | ⛔ |

## 编辑

| 菜单项 | 实现 | 状态 |
| --- | --- | --- |
| 撤消 / 重做 | 内部历史栈 `undo` / `redo` | ✅ |
| 剪切 / 复制 / 粘贴 | 系统编辑行为 + 粘贴增强（HTML→MD、图片→data URL、URL→链接） | ✅ |
| 复制为 Markdown / HTML / 纯文本 | `copyMarkdown` / `copyHtml` / `copyPlainText`（UWP 原生剪贴板） | ✅ |
| 粘贴为纯文本 | `pastePlainText` | ✅ |
| 全选 | 系统行为 | ✅ |
| 查找 (Ctrl+F) / 替换 (Ctrl+H) / 查找下一个 / 上一个 | 搜索面板 + 高亮 + 正则/大小写/全词 | ✅ |
| 跳转到行 (Ctrl+G) | `goToLine` | ✅ |
| 数学工具→刷新所有数学公式 | `refreshMath` | ✅ |
| 拼写检查 | 偏好设置开关（textarea spellcheck + 预览属性） | ✅ |

## 段落

| 菜单项 | 实现 | 状态 |
| --- | --- | --- |
| 段落 (Ctrl+0) / 标题 1-6 (Ctrl+1..6) | `paragraph` / `h1..h6`（源码与可视化双路径） | ✅ |
| 提升标题级别 / 降低标题级别 | `headingLevelUp` / `headingLevelDown` | ✅ |
| 表格 | 表格选择器（斜杠菜单/命令面板/菜单）+ 右键行列操作 | ✅ |
| 代码块 | `codeblock` | ✅ |
| 公式块 | `mathblock`（插入 `$$…$$`） | ✅ |
| 引用 (Ctrl+Shift+Q) | `quote` | ✅ |
| 无序 / 有序 / 任务列表 | `bullet` / `ordered` / `task` | ✅ |
| 切换任务状态 | `toggleTaskStatus` | ✅ |
| 列表缩进（增加缩进 / 减少缩进） | 段落菜单 `indentLines` / `outdentLines` + 可视化编辑器 Tab / Shift+Tab | ✅ |
| 脚注 | `footnote` | ✅ |
| 水平分割线 | `hr` | ✅ |
| 内容目录 | `insertToc` / `copyToc`（Unicode 锚点） | ✅ |
| YAML Front Matter | `frontmatter` + 可视化编辑 | ✅ |
| 上移/下移/副本/删除块 | `moveUp` / `moveDown` / `duplicate` / `deleteBlock` | ✅ |

## 格式

| 菜单项 | 实现 | 状态 |
| --- | --- | --- |
| 加粗 (Ctrl+B) / 斜体 (Ctrl+I) | `bold` / `italic` | ✅ |
| 下划线 | `<u>` 包裹（可视化渲染 + 往返） | ✅ |
| 删除线 (Ctrl+Shift+X) / 高亮 (Ctrl+Shift+H) | `strike` / `mark` | ✅ |
| 代码 (Ctrl+E) / 注释 (Ctrl+/) | `code` / `comment` | ✅ |
| 内联公式 | `inlineMath`（$ 包裹 + KaTeX 渲染） | ✅ |
| 上标 / 下标 | `superscript` / `subscript`（语法偏好开关，默认关，开启后解析 ^..^ 和 ~..~ 并可往返） | ✅ |
| 超链接 (Ctrl+L) / 图像 | `link` / `image` | ✅ |
| 清除样式 | `clearFormat`（选区内剥离行内标记） | ✅ |

## 视图

| 菜单项 | 实现 | 状态 |
| --- | --- | --- |
| 源代码模式 | `data-mode="source"`（全屏源码编辑，可选行号） | ✅ |
| 只读模式 | `data-mode="read"` | ✅ |
| 专注模式 (Ctrl+Shift+F) | 隐藏侧栏与状态栏 | ✅ |
| 打字机模式 (Ctrl+Alt+T) | 滚动保持光标在中部 | ✅ |
| 显示／隐藏侧边栏 | `ribbonFilesBtn` / 偏好设置 / 视图菜单 | ✅ |
| 大纲 | Outline 面板（点击跳转、当前标题高亮） | ✅ |
| 状态栏 | 偏好设置开关 | ✅ |
| 放大 / 缩小 / 实际大小 (Ctrl+=, Ctrl+-) | `fontLarger` / `fontSmaller` / `fontReset` | ✅ |
| 全屏 (F11) | UWP 桥接 `toggleFullScreen`（ApplicationView.TryEnterFullScreenMode）+ 浏览器回退 | ✅ |
| 文档列表 / 文件树侧边栏 | Recent 面板（单文档应用无文件夹树） | 🟡 |

## 主题

| Typora 主题 | 我们的实现 | 状态 |
| --- | --- | --- |
| GitHub（日间默认） | github 主题（github.css 参照） | ✅ |
| Night（夜间） | night 主题（night.css 参照） | ✅ |
| Newsprint / Pixyll | 内置配色移植（报纸暖纸 / 杂志大字衬线） | ✅ |
| Whitey / 自定义 CSS | 未实现 | ⛔ 待定 |

## 帮助

| 菜单项 | 实现 | 状态 |
| --- | --- | --- |
| 键盘快捷键 (Ctrl+/) | `shortcuts` 面板 | ✅ |
| 关于 | `about` 面板 | ✅ |
| 检查更新 | ⛔ 商店/侧载分发 | ⛔ |

## 偏好设置（全部已接真实行为）

| 设置 | 生效路径 | 验证 |
| --- | --- | --- |
| 外观→主题 GitHub/Night | `data-theme`（浅/深全套配色） | ✅ 冒烟 |
| 外观→字体大小 | 预览字号内联样式 | ✅ 冒烟 |
| 外观→编辑区宽度 | 预览列宽内联样式 | ✅ 冒烟 |
| 外观→默认显示侧边栏 | `data-panels` | ✅ 冒烟 |
| 外观→显示状态栏 | `data-status` | ✅ 冒烟 |
| 编辑器→拼写检查 | textarea/预览 spellcheck | ✅ 冒烟 |
| 编辑器→打字机模式 | 滚动锚定 | ✅ 冒烟 |
| 编辑器→源代码行号 | 行号槽（滚动同步） | ✅ 冒烟 |
| Markdown→上标 ^2^ | 解析开关（默认关）+ 往返 | ✅ 冒烟 |
| Markdown→下标 H~2~O | 解析开关（默认关）+ 往返 | ✅ 冒烟 |
| 保存→自动保存 | `scheduleSave` 偏好开关（关闭后状态栏仍提示未保存，Ctrl+S 手动保存） | ✅ 冒烟 |

## 刻意不做（保持 Typora 纯度）

- Split 左右分屏、Obsidian 皮肤：已迁往 `../uwp-obsidian`。
- 无悬浮工具条：全部交互走菜单 / 右键 / 快捷键 / 命令面板。

## 2026-09-13 全量抄录：Typora 偏好设置七页逐项对照

真机 UIA 抓取的完整控件清单见 docs/captures/typora-prefs/inventory.md。本轮新增实现（均为可用功能）：

- 文件：启动选项（新文件/上次文件）、大纲折叠开关、默认扩展名（新建文档命名 + 另存为对话框默认扩展名）、切换文件自动保存（切换前静默保存当前文档）、记录历史开关、草稿重置按钮、拖入行为（Markdown 打开或按纯文本导入，可导入文件反之）
- 编辑器：对齐缩进（Enter 自动续接列表/引用标记）、匹配括号引号/匹配 Markdown 字符（拆分自自动配对，新增 $ * _ ~ 成对）、Emoji 自动补全（:name: → emoji，内置常用 60+ 映射）、复制 Markdown 源码、无选中复制/剪切整行、LF/CRLF 单选、拼写检查语言、Tab 缩进步进接入默认缩进设置
- 图像：本地/网络规则开关、相对路径 ./ 前缀、URL 转义（作用于 htmlToMarkdown 图片输出）
- Markdown：严格模式（菜单/快捷键生成引用与列表时阻止冲突转换）、标题样式 atx/setext（H1/H2 菜单转换输出 setext）、自动识别链接开关、图表开关（关闭时 mermaid/sequence/vega 渲染为代码块）、Github 风格警报框开关、智能标点（输入时/粘贴与输入/关闭 + 智能引号含弯直样式 + 智能破折号 + 解析时 Unicode 标点转化，代码行除外）、代码块自动换行、Shift+Tab 缩进开关、代码缩进（围栏内 Tab 步进）、默认代码块语言（插入代码块命令生效）、自动添加语言时机、LaTeX 定界符 \( \) \[ \]、```math 代码块公式、physics 包宏（grad/div/curl/laplacian/abs/norm/order）、公式自动编号（按文档顺序，导出/序列化剥离）、空格保留/合并、显示 br（单换行渲染为换行，Typora 默认）、导出时换行
- 导出：导出 HTML（无样式）、导出 Word (.doc)（文件菜单新增）；默认导出文件夹（自动=选取器记忆位置 / 文档库=固定从文档库起步）；导出时换行（合并模式把段内软换行输出为空格）；导出后打开所在目录（revealLastExport 桥接）
- 外观：字号自动/自定义、缩放 75%-200% + 重置 + Ctrl+滑轮缩放、阅读速度（词每分钟，默认 382，状态栏阅读时长按此计算）、编辑器工具栏（格式按钮一排，设置开关）、深色模式独立主题（跟随系统深色切换到指定主题）
- 通用：自定义快捷键入口（快捷键面板）、调试模式开关（开启后 Ctrl+Alt+Shift+T 运行文件自检）
- 编辑器→即时渲染：光标所在块显示 Markdown 源码（2026-09-15 实现，见上）；链接 raw 态隐藏方括号显示 label(href)（2026-09-18 真机对照）；行内数学 raw 态上方浮黑色 tooltip 显示渲染公式（2026-09-18）；LaTeX 定界符 \( \) 与 \[ \] 默认开启（2026-09-19 settingsVersion=2 一次性迁移，旧存档显式 false 视为遗留默认而非用户选择）；\[ \] 块级显示数学解析并语法保真往返（不做 $$ 改写，单行/多行开闭形态均保留）；display 数学居中渲染（2026-09-19 真机对照勘误：Typora 的 $$/\[ 块居中，单 $ 段落才是左对齐随文排版）；大纲条目剥离数学定界符显示裸 TeX
- 代码块语法高亮：vendored highlight.js v9.18.5（ES5 IIFE，EdgeHTML 兼容），围栏语言别名映射（C++→cpp、C#→cs、js/py/ts/rust/go 等 40+），主题感知 token 调色板（light/night），导出 HTML 含高亮配色；逐行拆分保留行号/行高亮结构，多行注释字符串跨行着色；序列化按 textContent 不受影响；懒加载 + 200 条渲染缓存 + 失败回落纯文本（2026-09-15）

刻意不做（架构差异，非缺失）：

- 文件树/文件库侧栏、上传服务（PicGo/YAML 上传）、Pandoc 导出（Epub/LaTeX/MediaWiki/图片导出等）、主题文件夹、窗口样式（经典/一体化）、语言切换、检查更新/许可证/匿名数据、资源管理器"新建"菜单集成、导出格式列表管理按钮（仅内置 PDF/HTML/HTML无样式/Word）、最近使用的目录展示（UWP 选取器自行记忆位置）、图表选项对话框（统一由 Mermaid 渲染，无独立参数）、重置全部警告提示对话框（页面内对话框无"不再提示"记忆）、打开/重置高级设置（无外部配置文件） —— 单窗口单文档 UWP 沙盒 + 本地应用无外部服务依赖。
- "即时渲染：显示当前块元素的 Markdown 源码"：已于 2026-09-15 实现（编辑器偏好可关）——光标塌缩进入段落/标题/公式块时该块就地显示原始 Markdown（等宽 pre-wrap），移开/失焦/切模式自动重渲染，编辑实时拼回源码；表格/列表/代码块/警报框保留结构化编辑器不参与，粘贴包裹/任务勾选等合成操作有 450ms 抑制窗口防止误触发。
- "使用旧版行内公式解析（兼容模式）"：Typora 内部兼容开关，无用户可见语义差异。
- "使用 SVG（复制为 HTML 时）"：KaTeX 现行渲染输出为 HTML+CSS，无 SVG 输出路径。

