## Vialo 1.3.0 · Windows x64 / macOS Universal

本次更新加入选区翻译、Windows 拼写检查和编辑位置导航，并改进文件冲突处理与工作区搜索。

### 更新内容

- **选区翻译**：选中单词或句子，点击「翻译」即可在浮卡中阅读结果。需要配置 AI 模型。默认目标语言跟随系统，可在「偏好设置 → AI 配置」修改。
- **拼写检查**：点击状态栏的 A✓ 选择已安装的 Windows 词典。右键点击标记的单词可替换并撤销。检查时跳过代码、网址和邮箱。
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

### 下载与校验 · Downloads

Windows x64 · `Vialo_1.3.0_x64-setup.exe`

SHA-256 · `f09aaa05b847cd93ffbc2c62bd53ac79794216e83cc912d90ca3ba5ee078b025`

[macOS Universal · 1.3.0](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg)

SHA-256 · `a198afa7a624a88bc8d908f808f704d34fdd17115000fdb78288173ef6bc0804`

支持 Apple Silicon 和 Intel。Windows 词典选择仅适用于 Windows，Mac 使用系统拼写检查。两个 Mac 安装包均为临时签名，未经 Apple 公证。

Both Mac builds support Apple Silicon and Intel. macOS uses system spell checking. Dictionary selection is Windows-only. Both builds are ad-hoc signed and have not been notarized by Apple.

## Vialo 1.2.0 · macOS Universal

[macOS Universal · 1.2.0](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_universal.dmg) · `1b29b79`

此构建与更新后的 Windows 1.2.0 使用相同源码，包含工作区收藏、标签、反向引用、历史版本对比与恢复，以及 AI 引用和润色改进。

Rebuilt from the same source as the updated Windows 1.2.0 release, with favorites, tags, backlinks, version comparison and recovery, and improved AI references and polishing.

SHA-256 · `973a6a706dde3412e22ce562a4a9b232f309639a734d3ac2a74161eec5827f70`
