# 更新日志

<p align="center">
  <a href="CHANGELOG.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

[返回项目说明](README.zh-CN.md) · [安装包与校验值](#downloads)

<a id="v180"></a>
## Vialo 1.8.0 · Windows x64

- 在同一窗口并排查看和编辑最多四个窗格。每个窗格都有独立标签组，可单独锁定。工作区默认记住布局。
- 将文件或标签拖到正文即可分屏，拖到标签栏可在该窗格打开。多处打开同一篇文档时，内容与撤销历史同步，滚动位置独立。
- 编辑工具栏集中显示侧栏、布局和 AI 控件。只读时保留布局，隐藏工具栏时控件移至标签栏。
- 改进网页表格粘贴、快捷键设置与悬停提示，增加全屏按钮。修复表格内相对路径图片的显示，并支持随主题切换图片。

[Windows SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-SHA256SUMS.txt)

<a id="v170"></a>
## Vialo 1.7.0 · Windows x64

- Windows x64 安装版新增应用内更新。下载并验证签名后，确认安装即可自动升级并重启。仍可前往 GitHub 手动下载。已安装原版 1.7.0 的用户需手动覆盖安装本次修订版。
- 在“视图”菜单或命令面板中切换全屏（F11）、打开开发者工具（Shift+F12）。开发者工具在独立窗口中打开。
- Ctrl+Shift+E 打开「文件 → 导出」子菜单。新增 PNG 长图与分页图片，分开提供两种 HTML，并可为各格式保存独立设置。
- 新增 9 种 Pandoc 导出格式，支持自动检测、手动选择和 Windows x64 按需下载。

- 支持自定义快捷键、启动与窗口行为，支持备份和恢复偏好设置。
- 大纲支持方向键导航。侧栏搜索可单独清空关键词和目录，并提示无效正则表达式。
- 修复跨标题和段落拖选时的正文抖动、引用和警告退出异常，以及代码块空行高度变化。
- 改进 Markdown 和 Excel 表格粘贴，优先使用可编辑数据，保留单元格内的换行和引号。

[Windows SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.7.0/Vialo_1.7.0_x64-SHA256SUMS.txt)

<a id="v160"></a>
## Vialo 1.6.0 · Windows x64 / macOS Universal

- 在文件树内拖动单个文件、图片或文件夹到其他目录。移动或重命名前检查 Markdown 引用，可更新、保留原引用或取消。拖图片到正文仍然插入图片。
- 文件树和标签页可复制相对于当前 Markdown 文档的链接，标签页可关闭左侧标签。快速打开支持按设置显示图片。
- 使用 Ctrl/Cmd + Shift + L 切换固定工作区，Ctrl/Cmd + G 跳转到指定行。调整 HTML 源码内边距，改善工作区保存顺序和删除后的草稿恢复。
- 优先恢复当前文章，其他已保存标签按需读取。记忆目录展开状态与滚动位置，支持直接重新定位离线工作区。
- 历史列表分批显示，草稿与文件写入使用独立临时文件。
- 从侧栏固定和切换工作区，分别保留标签页、阅读位置及草稿。外部文件在当前工作区打开。
- 文件右键按需查看引用。标签保留在 Markdown 中，旧版收藏可从目录菜单查阅。
- 文件和目录仅移入系统回收站或废纸篓。在「偏好设置 → 文件 → 本地存储」查看快照并将历史恢复为草稿。
- Windows 便携版支持独立数据和实例、U 盘盘符变化及可选离线 WebView2。AI 密钥仅在本次会话使用。正常退出时清理本机临时缓存。
- 正文滚动条更稳定，长表格随正文滚动，宽表格仍可横向滚动。
- 精简文件右键菜单，调整引用面板布局，统一顶栏菜单的快捷键对齐和方向键导航。

[macOS DMG](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal.dmg) · [macOS SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal-SHA256SUMS.txt) · [Windows SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-SHA256SUMS.txt)

<a id="v150"></a>

## Vialo 1.5.0 · Windows x64 / macOS Universal

- 修复 macOS 导出 PDF 时可能持续生成空白页、预览内容过小的问题。
- PDF 导出与系统打印分开。预览时可调整纸张、四边页边距、标题、日期、页码和排版，确认后保存预览文件。修复深色主题黑边和导出到工作区外的误提示。
- PDF 表格统一为直角细边框，跨页重复表头，过宽的 Markdown 表格按列分组并保留首列。代码块保留缩进与语法高亮，超长代码行自动折行。
- 正文字体支持系统字体与本地 TTF、OTF 文件。优化字体选择器、搜索和滚动条拖动。
- 点击行首标记切换标题层级。粘贴富文本保留支持的文档结构并统一排版。增强代码块缩进、语言识别和高亮。

- 查找栏可展开替换，也可按 Windows 的 Ctrl+H 或 macOS 的 ⌥⌘F 直接打开。匹配高亮跟随主题，全部替换可一次撤销。
- 优化分栏预览双向同步滚动，减少图文和表格混排时的重复定位。
- 切换主题时平滑过渡，遵循系统的减少动态效果设置。桌面和安装器图标统一为黑白灰，应用内图标保留主题色。
- 图片预览支持使用左右方向键或工具栏按钮浏览同目录图片，复用预览标签。文件栏、标签页和图片预览右键菜单支持复制相对于工作区的路径。
- 侧栏和 AI 开关固定在标签栏两端。窄窗口下左右面板自动切换，状态栏精简显示。减少文章末尾的滚动留白。
- 重命名文件时默认只选中文件名。删除文件或文件夹时保留未保存的修改为草稿。可用 Ctrl+Shift+T 或 ⇧⌘T 重新打开最近关闭的文件。
- 减少文件列表重复排序。大篇幅纯文字在首次输入 Markdown 结构前跳过装饰扫描。
- 文件树和列表支持 PNG、JPG、JPEG、WebP、GIF、SVG、BMP。点击图片或双击文章中的本地图片可预览，支持缩放、平移和复制。拖入已保存的 Markdown 文章可插入图片链接。在偏好设置的「图像」中可隐藏图片。

- 默认新建 Markdown。右键单击文件栏空白处可新建笔记、TXT 或文件夹。文件树、列表和标签页采用统一的文档轮廓，通过内部符号区分格式。
- TXT 保留原文，回车不会自动续号。支持撤销、查找、历史版本、草稿恢复和工作区搜索，可与 Markdown 互相另存为。
- 支持 12 种文本编码，保存时保留原编码及换行方式。在「偏好设置 → 文件」中选择新建文件编码和兼容编码优先级。打开旧编码时先预览，点击状态栏编码可重新打开或确认转换保存。遇到无法编码的字符时，暂停该文件的自动保存，可另存为 UTF-8 副本。
- 手动打开 LOG、JSON、YAML、YML、INI 时提供只读快照，不加入文件树、工作区搜索或启动恢复。新增格式超过 10 MiB 时提示，超过 30 MiB 时拒绝打开。

| 版本 | 首发日期 (UTC) | 主要变化 |
| --- | --- | --- |
| [1.8.0](#v180) | 2027-01-02 | 多文档分屏、独立锁定、拖放打开与表格改进 |
| [1.7.0](#v170) | 2027-01-01 | 导出选项、快捷键设置、表格粘贴和拖选修复 |
| [1.6.0](#v160) | 2026-12-30 | 独立工作区、文件拖动与链接更新、U 盘便携模式 |
| [1.5.0](#v150) | 2026-12-29 | PDF 分页预览、自定义字体、结构化粘贴与代码编辑 |
| [1.4.0](#v140) | 2026-12-26 | 版本对比、英文拼写检查与表格编辑 |
| [1.3.0](#v130) | 2026-12-21 | 选区翻译、编辑导航与冲突对比 |
| [1.2.0](#v120) | 2026-12-18 | 六套主题、笔记关联与本地历史 |
| [1.1.0](#v110) | 2026-12-17 | AI 写作工具、语法指南与退出保护 |
| [1.0.0](#v100) | 2026-12-10 | 首个正式版 |

日期按 GitHub 首次发布记录。同版本重新打包的变化归入对应版本。

<a id="v140"></a>

## Vialo 1.4.0 · Windows x64 / macOS Universal

**Windows 和 macOS 修订版 · 2026-12-27**　工具栏新增撤销和重做按钮，Mac 上按 ⌘Z 撤销、⇧⌘Z 重做，Windows 上可按 Ctrl+Shift+Z 重做。嵌套列表按回车逐级退出，退格可一次清除空项。在列表和引用里编辑或粘贴表格时保留原有层级。已安装 1.4.0 的用户请重新下载对应平台的安装包或 Windows 免安装版。[构建源码](https://github.com/Marimo-z/Vialo/commit/0c326ebf5117cbf9d92e956deda9398b69fb3407)

- **本地历史**。为重要版本命名，逐行查看改动。连续的自动恢复点会合并，重命名后未同步的历史可以重试迁移。
- **实时编辑**。改进表格单元格的换行、粘贴和保存，优化列表缩进、图片附近的选区和预览滚动。右键菜单新增按格式复制选项。
- **英文拼写检查**。使用系统词典检查英文，在状态栏或偏好设置中切换词典。
- **界面与安全**。简化欢迎页和偏好设置，加强 HTML 预览过滤，限制本地图片访问范围，并更新依赖。

Windows x64 用户可运行 EXE 安装包，或解压 ZIP 后直接运行 `Vialo.exe`。免安装版需要 WebView2，设置和历史记录仍保存在当前用户目录中。

[版本发布](https://github.com/Marimo-z/Vialo/releases/tag/v1.4.0) · [对比改动](https://github.com/Marimo-z/Vialo/compare/v1.3.0...v1.4.0)

<a id="v130"></a>

## Vialo 1.3.0 · Windows x64 / macOS Universal

**macOS 1.3.0 修订版**　修复了分隔线或 HTML 区块后的长段落换行时文字重叠的问题。

本次更新加入选区翻译、Windows 和 macOS 英文拼写检查和编辑位置导航，并改进文件冲突处理与工作区搜索。

- **选区翻译**：选中单词或句子，点击「翻译」即可在浮卡中阅读结果。需要配置 AI 模型。默认目标语言跟随系统，可在「偏好设置 → AI 配置」修改。
- **Windows 和 macOS 修订版**：优化框选、HTML 和图片源码编辑，减少预览切换时的页面跳动。统一五种警告框的线性图标，调整偏好设置布局。
- **英文拼写检查**：默认关闭，可在状态栏或偏好设置中开启。中英文混排时只检查英文单词，支持右键纠错、忽略和个人词典。
- **阅读与导航**：使用 Alt + ← / → 在已打开文档的编辑位置之间跳转。文件树支持定位当前文档和自动跟随。
- **工作区**：支持拖入 Markdown 文件、文件夹和图片。全局搜索支持区分大小写、正则表达式和限定目录，也会检查未保存的修改。
- **文件冲突**：文档被外部程序修改时，可对比本地草稿和磁盘版本，选择保留、另存或重新载入。
- **界面与设置**：新增 80%–150% 界面缩放、自定义语言包和模型密钥脱敏提示，优化偏好设置、主题 CSS 和悬停提示。

[发布页](https://github.com/Marimo-z/Vialo/releases/tag/v1.3.0) · [代码变更](https://github.com/Marimo-z/Vialo/compare/v1.2.0...v1.3.0)

<a id="v120"></a>

## Vialo 1.2.0 · Windows x64 / macOS Universal

### 首发

- **主题与品牌**　新增 Paper、Pure、Sage 三套浅色主题和 Dusk、Ocean、Ink 三套深色主题。更新应用和安装包图标、启动动画及欢迎页。AI 设置移入面板的更多菜单。
- **搜索与预览**　工作区搜索在结果摘要和编辑器中高亮命中词，长行也能看到匹配上下文。统一标题间距，表格单元格首次点击保留排版，再次点击进入编辑。导出的宽表格支持横向滚动。

### 同版本更新

Windows 和 macOS 安装包均基于 [`1b29b79`](https://github.com/Marimo-z/Vialo/commit/1b29b79)。已安装早期 1.2.0 的用户可通过文末校验值辨别新包。

- **笔记关联**　支持 Markdown 链接补全、更新引用、按工作区保存收藏、编辑文档属性、按标签导航，以及查看高亮的反向引用上下文。搜索结果可随输入更新。
- **保存与恢复**　覆盖文件前保留本地历史。可对比快照、恢复为草稿、预览保留策略将清理的版本。各标签页单独显示保存状态，改进外部文件同步。
- **AI 写作**　可选择多篇参考笔记，发送前检查实际引用的片段。改进引用冲突、取消、空选、润色和重试流程。翻译目标语言可自由输入。
- **编辑与导出**　改进大文档解析、输入法组合输入、混合 Markdown 排版和表格转义字符处理。减少重复图片解析，优化 PDF 输出并提示导出回退情况。
- **界面与语言**　统一下拉菜单、弹窗关闭按钮、图标和主题反馈，按需显示标签页操作。补齐工作区、历史版本和写作工具的五语言提示，更新双语官网的产品预览。

[发布页](https://github.com/Marimo-z/Vialo/releases/tag/v1.2.0) · [代码变更](https://github.com/Marimo-z/Vialo/compare/v1.1.0...v1.2.0)

<a id="v110"></a>

## Vialo 1.1.0 · Windows x64 / macOS Universal

- **AI 写作**　新增摘要、标题建议、逻辑检查和提纲生成。可按章节提供上下文、对比修改差异并在正文中应用。改进来源追踪、取消请求和独立设置面板。
- **写作与预览**　按 F1 打开内置 Markdown 指南和练习文档。改进格式快捷键、只读保护、表格操作和标题编辑。输入标题时保留标记，光标离开该行后再渲染。
- **导航与性能**　双栏预览支持双向同步滚动，改进大纲跳转，支持配置回到顶部按钮。实时预览只更新受影响的区域，减少工作区搜索中的文本复制。
- **窗口与退出**　支持拖动标签排序、重新打开已关闭的文件和窗口置顶。统一关闭与退出提示，可全部保存或放弃，并保护保存期间新增的修改。
- **界面与文档**　优化侧栏、查找、工具栏和提示，补齐新功能的五语言文案。补充 MIT 许可证、产品截图和安装指南。

[发布页](https://github.com/Marimo-z/Vialo/releases/tag/v1.1.0) · [代码变更](https://github.com/Marimo-z/Vialo/compare/v1.0.0...v1.1.0)

<a id="v100"></a>

## Vialo 1.0.0 · Windows x64 / macOS Universal

- **本地写作**　以文件夹为工作区，提供文件树、多标签、大纲和全文搜索。实时预览在光标附近显示 Markdown 源码，支持专注、打字机和只读模式。
- **排版与导出**　支持标题、列表、表格、代码块、KaTeX 公式、Mermaid 图表及 GitHub 风格提示块。可导出 HTML 或通过系统打印保存 PDF。
- **保存与集成**　支持自动保存、崩溃后恢复为独立草稿、检查更新及可选的多服务商 AI 流式润色。支持通过系统打开 `.md` 和 `.markdown` 文件。
- **外观与安装**　提供浅色、深色和跟随系统模式，支持简体中文、繁体中文、英语、日语和韩语。Windows 安装向导可选语言，macOS 通用包支持 Apple Silicon 和 Intel。
- **后续修订**　修复 macOS 文件监听误关闭工作区的问题，增加关于对话框和项目链接，优化格式工具栏及文件夹操作面板。上线中英文官网并补充 Mac 首次启动说明。

[发布页](https://github.com/Marimo-z/Vialo/releases/tag/v1.0.0)

<a id="downloads"></a>

## 安装包与校验值

以下为 GitHub 当前发布附件。Mac 安装包使用临时签名，未经 Apple 公证。请按完整文件名核对 SHA-256。

| 安装包 | SHA-256 |
| --- | --- |
| [Vialo_1.8.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-setup.exe) | `051c3ab30a9842004af2a8238011301135b1d954fa6b7324cdb37c6558981e4a` |
| [Vialo_1.8.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-portable.zip) | `585c4fdd6fda0ec4161699680f150a3e8534a09091b983b1b08a4ea68e23e8d4` |
| [Vialo_1.7.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.7.0/Vialo_1.7.0_x64-setup.exe) | `50d3af414bd073872cd6cce3aa5b523c82c14b5678c0b274efe7252e9cdc049b` |
| [Vialo_1.7.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.7.0/Vialo_1.7.0_x64-portable.zip) | `10e88014d8df984ed638788d0f38dc525f529dfe0d8b41b0f54a02cf8e1fe053` |
| [Vialo_1.6.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal.dmg) | `c1e55569025b0b2c51dcccfc79524e7e51f74fb549d330ac1865554b94af97a1` |
| [Vialo_1.6.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-setup.exe) | `69c43dcaa96d272d010f17596878390ba752b3f939f454dc926aff343a7aedb6` |
| [Vialo_1.6.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-portable.zip) | `ca60c9c3735b0fc8b915b4e07f438b11e10cfe25bbd57f81e89d1435a139102b` |
| [Vialo_1.5.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_universal.dmg) | `2633decbb173fa5a5be16e43f3564b48b8a43fc7cbc907dda88ce40388f66c53` |
| [Vialo_1.5.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_x64-setup.exe) | `de3b3474f872706ec3a149dd4b6d34fd35541ad32d3dfce8031b9b6c01686c94` |
| [Vialo_1.5.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_x64-portable.zip) | `5a1ac753f1ba3db8f75f677da2135e4f75940ddd17ef54f7372b11fa2a967721` |
| [Vialo_1.4.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.4.0/Vialo_1.4.0_universal.dmg) | `56a82d17e32b50e3dc7a9c3261e4d3ddba07ad86d9c6dba9853fd72467d328c1` |
| [Vialo_1.4.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.4.0/Vialo_1.4.0_x64-setup.exe) | `3095917faa663627be0e09e088626378b373f5a979072f7e6e78d65ad5028f14` |
| [Vialo_1.4.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.4.0/Vialo_1.4.0_x64-portable.zip) | `4ceeb9f0f41d189f672a24b9ba0317f0d19fa81f6ab0c6cea086c69879f9ec48` |
| [Vialo_1.3.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg) | `efdcdefdaa2e413da67f34aea1fd8537cc55e32b221fde53a9f679df78f92872` |
| [Vialo_1.3.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_x64-setup.exe) | `ac505d36db350c575f86e1ae95ca588accb775a15d962c032ad5ceaa543c3295` |
| [Vialo_1.2.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_universal.dmg) | `973a6a706dde3412e22ce562a4a9b232f309639a734d3ac2a74161eec5827f70` |
| [Vialo_1.2.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_x64-setup.exe) | `2dc32e5d360ab519f0f4167bc377d3635d8ea495ffc43ef54ea1e00e2dc31f50` |
| [Vialo_1.2.0_x64_en-US.msi](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_x64_en-US.msi) | `2ba804909c9f56877efdeb808c0ad423d3d6bcbe1246ca25b6d721bf6e3361d1` |
| [Vialo_1.1.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_universal.dmg) | `b7739a77d329ce21cb1a6c7d4c9dcc091f5373516a7c94bef1eec2f22b78fc08` |
| [Vialo_1.1.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_x64-setup.exe) | `cfcd7e0c90ededc94f86647c3187e2b9ff9f1098baa2c34969a7e9d542b8c2a8` |
| [Vialo_1.1.0_x64_en-US.msi](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_x64_en-US.msi) | `4eb8ca2f83add2493762ded6232e231d8dd9fdec7e631b296640f7a6ab516dce` |
| [Vialo_1.0.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_universal.dmg) | `a6e8127e4f1332414f41f7cf12a15feaf722bf43b5993ecb1d0d2f271b0a9ac8` |
| [Vialo_1.0.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_x64-setup.exe) | `87d9cc0bb35b7c164e482289fb1ee57ce60eab9bce9068fc6c0d95ba68aae348` |
