# 更新日志 · Changelog

| 版本 · Release | 首发日期 · Published (UTC) | 主要变化 · Highlights |
| --- | --- | --- |
| [1.3.0](#v130) | 2026-12-21 | 选区翻译、编辑导航与冲突对比 · Translation, navigation and conflict review |
| [1.2.0](#v120) | 2026-12-18 | 六套主题、笔记关联与本地历史 · Palettes, linked notes and local history |
| [1.1.0](#v110) | 2026-12-17 | AI 写作工具、语法指南与退出保护 · AI tools, Markdown guide and safer exits |
| [1.0.0](#v100) | 2026-12-10 | 首个正式版 · First stable release |

日期按 GitHub 首次发布记录。同版本重新打包的变化归入对应版本。[安装包与校验值 · Downloads and checksums](#downloads)

Dates refer to the original GitHub releases. Each section includes subsequent builds published under the same version number.

<a id="v130"></a>

## Vialo 1.3.0 · Windows x64 / macOS Universal

本次更新加入选区翻译、Windows 拼写检查和编辑位置导航，并改进文件冲突处理与工作区搜索。

### 更新内容

- **选区翻译**：选中单词或句子，点击「翻译」即可在浮卡中阅读结果。需要配置 AI 模型。默认目标语言跟随系统，可在「偏好设置 → AI 配置」修改。
- **拼写检查**：Windows 用户可点击状态栏的 A✓ 选择已安装的词典，右键点击标记的单词可替换并撤销。检查时跳过代码、网址和邮箱。macOS 使用系统拼写检查。
- **阅读与导航**：使用 Alt + ← / → 在已打开文档的编辑位置之间跳转。文件树支持定位当前文档和自动跟随。
- **工作区**：支持拖入 Markdown 文件、文件夹和图片。全局搜索支持区分大小写、正则表达式和限定目录，也会检查未保存的修改。
- **文件冲突**：文档被外部程序修改时，可对比本地草稿和磁盘版本，选择保留、另存或重新载入。
- **界面与设置**：新增 80%–150% 界面缩放、自定义语言包和模型密钥脱敏提示，优化偏好设置、主题 CSS 和悬停提示。

### English

- Translate a selection in a floating card using your configured AI model. Set a default target language or change it for one translation.
- Choose an installed Windows dictionary from the status bar and right-click a marked word for corrections.
- Navigate between editing positions with Alt + Left / Right and reveal the active note in the file tree.
- Drop notes, folders or images into Vialo. Search by folder, case or regular expression, including unsaved edits.
- Compare external changes with your draft before keeping, saving as a copy or reloading.
- Adjust interface zoom from 80% to 150%, customize language packs and identify saved API keys by masked previews.

- Windows supports dictionary selection and undoable corrections. macOS uses system spell checking. The file tree can automatically follow the active document.

[发布页 · Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.3.0) · [代码变更 · Compare](https://github.com/Marimo-z/Vialo/compare/v1.2.0...v1.3.0)

<a id="v120"></a>

## Vialo 1.2.0 · Windows x64 / macOS Universal

### 首发 · Initial release

- **主题与品牌**　新增 Paper、Pure、Sage 三套浅色主题和 Dusk、Ocean、Ink 三套深色主题。更新应用和安装包图标、启动动画及欢迎页。AI 设置移入面板的更多菜单。
- **搜索与预览**　工作区搜索在结果摘要和编辑器中高亮命中词，长行也能看到匹配上下文。统一标题间距，表格单元格首次点击保留排版，再次点击进入编辑。导出的宽表格支持横向滚动。
- Choose from six light and dark palettes. The app and installers share a refreshed icon. The app also has a new launch animation. AI settings moved to the panel’s More menu.
- Search highlights matches in snippets and the editor. Heading spacing is consistent. Click a table cell twice to edit its Markdown. Wide tables scroll horizontally in HTML exports.

### 同版本更新 · Updated builds

Windows 和 macOS 安装包均基于 [`1b29b79`](https://github.com/Marimo-z/Vialo/commit/1b29b79)。已安装早期 1.2.0 的用户可通过文末校验值辨别新包。

Both platforms were rebuilt from `1b29b79`. If you downloaded 1.2.0 earlier, use the checksums below to identify the refreshed installers.

- **笔记关联**　支持 Markdown 链接补全、更新引用、按工作区保存收藏、编辑文档属性、按标签导航，以及查看高亮的反向引用上下文。搜索结果可随输入更新。
- **保存与恢复**　覆盖文件前保留本地历史。可对比快照、恢复为草稿、预览保留策略将清理的版本。各标签页单独显示保存状态，改进外部文件同步。
- **AI 写作**　可选择多篇参考笔记，发送前检查实际引用的片段。改进引用冲突、取消、空选、润色和重试流程。翻译目标语言可自由输入。
- **编辑与导出**　改进大文档解析、输入法组合输入、混合 Markdown 排版和表格转义字符处理。减少重复图片解析，优化 PDF 输出并提示导出回退情况。
- **界面与语言**　统一下拉菜单、弹窗关闭按钮、图标和主题反馈，按需显示标签页操作。补齐工作区、历史版本和写作工具的五语言提示，更新双语官网的产品预览。
- Complete Markdown links, update references, save favorites per workspace, edit properties, navigate tags and inspect highlighted backlinks. Search results update as you type.
- Compare local snapshots, restore a draft and preview history cleanup before applying a retention policy. Tabs track save status independently. External file synchronization is more reliable.
- Review excerpts from multiple notes before sending them to AI. Reference conflicts, cancellation, empty selections, retries and polishing have clearer controls. Translation accepts a custom target language.
- Large documents defer parsing. Editing handles IME composition, mixed Markdown and escaped table cells more reliably. Image resolution avoids duplicate work. PDF output and export fallback notices were improved.
- Menus, dialogs, icons and tab actions now follow consistent patterns. Workspace, history and writing tools gained translations in all five languages. The bilingual site now shows localized previews.

[发布页 · Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.2.0) · [代码变更 · Compare](https://github.com/Marimo-z/Vialo/compare/v1.1.0...v1.2.0)

<a id="v110"></a>

## Vialo 1.1.0 · Windows x64 / macOS Universal

- **AI 写作**　新增摘要、标题建议、逻辑检查和提纲生成。可按章节提供上下文、对比修改差异并在正文中应用。改进来源追踪、取消请求和独立设置面板。
- **写作与预览**　按 F1 打开内置 Markdown 指南和练习文档。改进格式快捷键、只读保护、表格操作和标题编辑。输入标题时保留标记，光标离开该行后再渲染。
- **导航与性能**　双栏预览支持双向同步滚动，改进大纲跳转，支持配置回到顶部按钮。实时预览只更新受影响的区域，减少工作区搜索中的文本复制。
- **窗口与退出**　支持拖动标签排序、重新打开已关闭的文件和窗口置顶。统一关闭与退出提示，可全部保存或放弃，并保护保存期间新增的修改。
- **界面与文档**　优化侧栏、查找、工具栏和提示，补齐新功能的五语言文案。补充 MIT 许可证、产品截图和安装指南。
- Summarize, suggest titles, check logic and generate outlines. Review diffs and apply inline edits with chapter context. AI settings, source tracking and cancellation were improved.
- Press F1 for the Markdown guide and practice document. Heading markers remain visible until you leave the line. Formatting shortcuts, read-only protection and table actions were refined.
- Split panes scroll together in either direction. Outline navigation and the back-to-top button were improved. Incremental preview updates and fewer text copies speed up editing and search.
- Drag tabs to reorder them, reopen closed files and pin the window. Closing and quitting share save-all and discard-all prompts. Edits made during a save are preserved.
- Sidebar, find, toolbar and tooltip refinements accompany five-language translations, the MIT license, screenshots and installation guides.

[发布页 · Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.1.0) · [代码变更 · Compare](https://github.com/Marimo-z/Vialo/compare/v1.0.0...v1.1.0)

<a id="v100"></a>

## Vialo 1.0.0 · Windows x64 / macOS Universal

- **本地写作**　以文件夹为工作区，提供文件树、多标签、大纲和全文搜索。实时预览在光标附近显示 Markdown 源码，支持专注、打字机和只读模式。
- **排版与导出**　支持标题、列表、表格、代码块、KaTeX 公式、Mermaid 图表及 GitHub 风格提示块。可导出 HTML 或通过系统打印保存 PDF。
- **保存与集成**　支持自动保存、崩溃后恢复为独立草稿、检查更新及可选的多服务商 AI 流式润色。支持通过系统打开 `.md` 和 `.markdown` 文件。
- **外观与安装**　提供浅色、深色和跟随系统模式，支持简体中文、繁体中文、英语、日语和韩语。Windows 安装向导可选语言，macOS 通用包支持 Apple Silicon 和 Intel。
- **后续修订**　修复 macOS 文件监听误关闭工作区的问题，增加关于对话框和项目链接，优化格式工具栏及文件夹操作面板。上线中英文官网并补充 Mac 首次启动说明。
- Work with local folders, a file tree, tabs, an outline and full-text search. Live preview reveals syntax around the caret. Focus, typewriter and read-only modes are included.
- Format headings, lists, tables, code, KaTeX math, Mermaid diagrams and GitHub alerts. Export HTML or save a PDF through the system print dialog.
- Autosave, separate recovery drafts, update checks and optional streaming AI polishing are included. Open Markdown files directly from the operating system.
- Light, dark and system appearance modes support five interface languages. The Windows installer includes a language selector. The Mac build supports Apple Silicon and Intel.
- Follow-up builds fixed unintended workspace closures on macOS and refined the About dialog, project links, toolbar and folder actions. The bilingual website and Mac launch instructions were added.

[发布页 · Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.0.0)

<a id="downloads"></a>

## 安装包与校验值 · Downloads and checksums

以下为 GitHub 当前发布附件。Mac 安装包使用临时签名，未经 Apple 公证。请按完整文件名核对 SHA-256。

These checksums refer to the current GitHub assets. Mac builds are ad-hoc signed and have not been notarized by Apple. Match the full filename before verifying.

| 安装包 · Installer | SHA-256 |
| --- | --- |
| [Vialo_1.3.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg) | `a198afa7a624a88bc8d908f808f704d34fdd17115000fdb78288173ef6bc0804` |
| [Vialo_1.3.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_x64-setup.exe) | `f09aaa05b847cd93ffbc2c62bd53ac79794216e83cc912d90ca3ba5ee078b025` |
| [Vialo_1.2.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_universal.dmg) | `973a6a706dde3412e22ce562a4a9b232f309639a734d3ac2a74161eec5827f70` |
| [Vialo_1.2.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_x64-setup.exe) | `2dc32e5d360ab519f0f4167bc377d3635d8ea495ffc43ef54ea1e00e2dc31f50` |
| [Vialo_1.2.0_x64_en-US.msi](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_x64_en-US.msi) | `2ba804909c9f56877efdeb808c0ad423d3d6bcbe1246ca25b6d721bf6e3361d1` |
| [Vialo_1.1.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_universal.dmg) | `b7739a77d329ce21cb1a6c7d4c9dcc091f5373516a7c94bef1eec2f22b78fc08` |
| [Vialo_1.1.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_x64-setup.exe) | `cfcd7e0c90ededc94f86647c3187e2b9ff9f1098baa2c34969a7e9d542b8c2a8` |
| [Vialo_1.1.0_x64_en-US.msi](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_x64_en-US.msi) | `4eb8ca2f83add2493762ded6232e231d8dd9fdec7e631b296640f7a6ab516dce` |
| [Vialo_1.0.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_universal.dmg) | `a6e8127e4f1332414f41f7cf12a15feaf722bf43b5993ecb1d0d2f271b0a9ac8` |
| [Vialo_1.0.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_x64-setup.exe) | `87d9cc0bb35b7c164e482289fb1ee57ce60eab9bce9068fc6c0d95ba68aae348` |
