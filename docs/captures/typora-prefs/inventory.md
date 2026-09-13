# Typora 偏好设置完整控件清单（真机 UIA 树逐页抓取）

- 抓取方式: computer-use UIA (Chrome Legacy Window accessibility tree), Typora 1.x 中文版, pid 35648
- 抓取时间: 2026-09-13 晚（本会话）
- 抓取范围: 七个 tab 全部（文件/编辑器/图像/Markdown/导出/外观/通用），每页整页控件含折叠项
- 顺序说明: 页内分区按 Typora 自上而下顺序整理

## 文件
- 启动选项: combobox = 打开新文件
- 大纲: checkbox 允许折叠和展开侧边栏的大纲视图
- 默认文件类型 / 扩展名: combobox = Markdown (.md)
- 保存 & 恢复:
  - checkbox 自动保存
  - checkbox 切换文件时自动保存对上个文件的更改
  - button 恢复未保存的草稿
  - text 最近使用的目录
  - checkbox 记录历史文件和文件夹
  - button 清除历史文件记录 (link: File-Management#recent-files)
- 当拖入文件/文件夹至 Typora 窗口时:
  - 当拖入 Markdown 文件时: combobox = 在 Typora 中打开
  - 当拖入可被导入的文件时: combobox = 导入文件
  - 当拖入文件夹时: combobox = 在 Typora 中打开
- 文件树 / 文件库（选择文件树和文件库中显示哪些文件）:
  - checkbox 显示隐藏的文件夹 / 文件
  - 文件树: combobox = 支持的文件（Markdown 和纯文本）
  - 文件库: combobox = 支持的文件（Markdown 和纯文本）

## 编辑器（一些选项需要重启 Typora 后生效）
- 默认缩进（只对通过菜单栏或快捷键生成的引用和列表有效）: checkbox 对齐缩进 + combobox = 2（预览示例 "> Quote - List item 1. sub-bullet line2"）
- 使用成对的符号:
  - checkbox 匹配括号和引号
  - checkbox 匹配 Markdown 字符
- 自动补全: checkbox 开启 Emoji 自动补全
- 即时渲染: checkbox 显示当前块元素的 Markdown 源码 （支持标题等块元素）
- 默认复制行为 (ctrl+c):
  - checkbox 当复制纯文本时复制 Markdown 源码
  - checkbox 复制或剪切时，若没有文字被选中，则复制或剪切光标所在的一整行
- 默认换行符（新文件的默认换行符）: radio LF (Unix Style) / radio CRLF (Windows Style)
- 拼写检查 (默认的拼写检查选项): combobox = 自动检测语言
- 打字机模式:
  - checkbox 在打字机模式下， 始终保证光标在屏幕中间
  - button 关闭 打字机模式 / 专注模式

## 图像
- 插入图片时… (link: Images/#when-insert-images): combobox = 无特殊操作
  - checkbox 对本地位置的图片应用上述规则
  - checkbox 对网络位置的图片应用上述规则
  - checkbox 允许根据 YAML 设置自动上传图片
- 图片语法偏好 (link: Images/#preferred-image-syntax):
  - checkbox 优先使用相对路径
  - checkbox 为相对路径添加 ./ （disabled，依赖相对路径开关）
  - checkbox 插入时自动转义图片 URL
- 上传服务设定 (link: Upload-Image): combobox 上传服务 = 无

## Markdown（下面选项将在 Typora 重启后生效）
- Markdown 语法偏好（只对通过菜单栏或快捷键生成的引用和列表有效）(link: Strict-Mode):
  - checkbox 严格模式
  - 标题样式: combobox = atx (#)
  - 无序列表: combobox = -
  - 有序列表: combobox = 1. ⋯ 2. ⋯ 3. ⋯
- Markdown 扩展语法:
  - checkbox 自动识别链接 （例: https://typora.io）
  - checkbox 内联公式 （例： $\LaTeX$）
  - checkbox 下标 （例： H~2~O）
  - checkbox 上标 （例： X^2^）
  - checkbox 高亮 （例： ==key==）
  - checkbox 图表 （序列图、流程图 和 Mermaid 图） + button 图表选项
  - checkbox Github 风格警报框
- 智能标点 (link: SmartyPants):
  - combobox = 输入时转换
  - checkbox 智能引号 + 两个引号样式 combobox 'abc' / "abc"（未启用时 disabled）
  - checkbox 智能破折号
  - checkbox 解析 Markdown 时允许并转化 Unicode 标点
- 代码块 (link: Code-Fences#default-code-language):
  - checkbox 显示行号
  - checkbox 代码块自动换行
  - checkbox 使用 Shift+Tab 自动调整所选代码的缩进
  - 代码缩进: combobox = 4
  - 默认的代码块语言: textfield = (空)
  - 以下情况自动添加代码块语言: combobox = 当通过Markdown代码插入代码块
- 公式 (link: Math):
  - checkbox 内联公式 （例： $\LaTeX$）
  - checkbox LaTeX Math Delimiter \( \) \[ \]
  - checkbox Code Block Math (```math 代码块)
  - checkbox 启用 physics 包
  - checkbox 使用旧版行内公式解析（兼容模式）
  - 自动添加序号: combobox = 不启用公式的自动编号 (link: Math#auto-numbering)
  - 当复制或导出为 无格式的HTML 时: combobox 使用 SVG = 使用 SVG
  - button 开启内联公式和代码块公式
- 空格与换行 (link: Line-Break):
  - combobox = 保留连续的空格与单个换行（输入时）
  - checkbox 显示 <br/>
  - 编辑时: checkbox 首行缩进
- 导出与打印:
  - combobox = 保留连续的空格与单个换行（导出时）

## 导出
- Export 格式列表（button 添加/删除/重命名/上移/下移）:
  - 通用; PDF; HTML; HTML (without Styles); Image; Word (.docx); OpenOffice; RTF; Epub; LaTeX; Media Wiki; reStructuredText; Textile; OPML
- 默认的导出文件夹: combobox = 自动
- Pandoc 路径 (link: Install-and-Use-Pandoc): textfield = (自动检测) + button 选择
- 导出后: checkbox 打开导出文件所在目录

## 外观
- 窗口样式 （重启 Typora 后生效）: radio 经典 / radio 一体化
- 字体大小: radio 自动（推荐） / radio 自定义
- 缩放: combobox = 100% + button 重置
- checkbox 按住 Ctrl 时使用鼠标滑轮缩放
- 状态栏: checkbox 显示状态栏
- 字数统计:
  - 阅读速度: textfield = 382 词每分钟 + button 重置
- 工具栏: checkbox 显示编辑器工具栏
- 主题 (link: About-Themes):
  - 主题: combobox = Github
  - checkbox 在深色模式下使用独立的主题
  - button 打开主题文件夹
  - button 获取主题

## 通用
- 语言 （重启 Typora 后生效）: combobox = 系统语言
- 更新: button 检查更新; checkbox 自动检查更新; checkbox 更新至开发版
- 许可证信息: text 您的 Typora 尚未激活 + button 购买 + button 输入序列号
- 快捷键: button 自定义快捷键
- 操作系统: button 向 Windows 资源管理器的 "新建" 菜单项中添加 "Markdown" 选项 / 对应删除 button (link: New-File-in-Context)
- 对话框: button 重置全部警告提示对话框
- 高级设置: checkbox 开启调试模式; checkbox 发送匿名使用数据; button 打开高级设置; button 重置高级设置
- Typora 服务器: checkbox Typora 服务使用国内服务器
