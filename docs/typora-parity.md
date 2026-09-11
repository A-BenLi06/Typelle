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
