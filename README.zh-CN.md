<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  Vialo 是一款轻量级 Markdown 编辑器，适用于日常写作、笔记整理和技术文档编写。
</p>

<p align="center">
  <img alt="最新版本" src="https://img.shields.io/github/v/release/Marimo-z/Vialo?color=222222" />
  <img alt="Windows / macOS" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-404040" />
  <img alt="GitHub Stars" src="https://img.shields.io/github/stars/Marimo-z/Vialo?style=flat&amp;logo=github&amp;color=e3b341" />
</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://vialo.marimo.top/zh/">官网</a> ·
  <a href="#下载与安装">下载</a> ·
  <a href="CHANGELOG.zh-CN.md">更新日志</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">反馈</a> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#本地开发">本地开发</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/product-dark.png" />
  <img alt="Vialo 编辑界面" src="docs/screenshots/product-light.png" />
</picture>

## 下载与安装

| 平台 | 版本 | 下载 |
| --- | --- | --- |
| Windows x64 | 1.8.0 | [安装版（EXE）](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-setup.exe) · [便携版（免安装 ZIP）](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-portable.zip) |
| macOS · Apple Silicon / Intel | 1.6.0 | [通用版（DMG）](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal.dmg) |

[SHA-256 校验值](CHANGELOG.zh-CN.md#downloads) · [全部版本](https://github.com/Marimo-z/Vialo/releases)

- **Windows 安装版**　运行 EXE 安装程序，按提示完成安装。
- **Windows 便携版**　解压 ZIP 压缩包后运行 `Vialo.exe`，无需安装。
- **macOS**　打开 DMG，将 Vialo 拖入「应用程序」。

> [!IMPORTANT]
> 此 macOS 安装包未经 Apple 公证。若 macOS 阻止打开，请先核对[安装包校验值](CHANGELOG.zh-CN.md#downloads)。确认来源可信后，在「系统设置 → 隐私与安全性」中找到 Vialo，选择「仍要打开」。

**版本更新**　自 Windows x64 安装版 1.7.0 修订版起，检测到更高版本时可选择「直接升级」或「前往 GitHub」。安装包下载并通过签名验证后，确认安装即可自动升级并重启。若使用原版 1.7.0，可直接下载 1.8.0 安装包覆盖安装。Windows 便携版和 macOS 版仍通过 [GitHub Releases](https://github.com/Marimo-z/Vialo/releases) 手动更新。

### Windows 便携版（免安装）

便携版可从本地磁盘或移动存储设备运行。请将 ZIP 压缩包完整解压至可写目录，保留与 `Vialo.exe` 位于同一目录的 `portable.flag`。缺少该文件时，程序将使用当前 Windows 用户的常规配置。

| 项目 | 说明 |
| --- | --- |
| 应用数据 | 设置、工作区记录、草稿和版本历史保存在程序目录下的 `data/` 中。首次启动时不会自动导入安装版的配置。 |
| 文档与附件 | 建议将文档和图片另存于同一驱动器上的独立目录，使用相对路径引用附件。盘符更改后，工作区记录会自动适配，文档中的绝对路径保持不变。 |
| 版本升级 | 退出 Vialo，备份 `data/`、文档和附件后再替换程序文件。保留 `portable.flag`、`data/` 和已配置的 `runtime/` 目录。 |

<details>
<summary>WebView2 运行环境与移动存储设备使用说明</summary>

Vialo 优先使用系统中的 Microsoft Edge WebView2 运行时。如需在未安装该运行时的离线设备上运行，请提前下载 [WebView2 固定版本运行时（x64）](https://developer.microsoft.com/microsoft-edge/webview2/)，完整解压至 `runtime/`，并确认 `runtime/msedgewebview2.exe` 存在。

WebView2 缓存和离线运行组件会占用系统临时目录。程序异常退出后，部分缓存可能保留。使用移动存储设备时，请在 Vialo 完全退出后再安全弹出设备。

详见[便携版使用说明](scripts/windows-portable/README.txt)。

</details>

## 核心功能

| 功能 | 说明 |
| --- | --- |
| Markdown 编辑 | 支持实时预览、源码模式和分栏预览。分栏视图可同步滚动编辑区与预览区。 |
| 长文写作 | 通过文档大纲定位章节，使用专注模式或打字机模式编辑正文，并查看字数统计。 |
| 工作区管理 | 支持固定常用目录、多标签页编辑和工作区切换。移动或重命名文件时，可预览受影响的链接并选择是否更新。 |
| 全文搜索 | 搜索范围包括尚未保存的修改。可限定搜索目录、区分大小写或使用正则表达式。 |
| 文档关联 | 支持 YAML 元数据、标签检索、相对路径补全和反向链接。 |
| 表格与图片 | 可将 Markdown 表格或 Excel 单元格区域粘贴为可编辑表格，保留单元格内的换行和引号。拖放插入的图片可使用相对路径。 |
| 技术文档 | 支持任务列表、代码语法高亮、KaTeX 数学公式和 Mermaid 图表。 |

点击段落或标题首行左侧的标记，可在正文与一至六级标题之间切换。默认快捷键为 `Ctrl+G`（跳转到指定行）、`Ctrl+Shift+L`（切换工作区）和 `Ctrl+Shift+E`（导出）。

### 分屏写作（Windows 1.8.0）

打开草稿，把参考文档从文件树拖到正文左半边。松手后，点击左侧窗格的锁形按钮，就可以在右边写作、在左边翻阅资料。拖到标签栏则在该窗格打开文件。

- 按 `Ctrl+Alt+L` 选择布局，最多四个窗格。拖动分隔线调整大小，双击恢复均分。
- 按 `F6` 或 `Shift+F6` 切换窗格，按 `Ctrl+Alt+M` 最大化或还原当前窗格。
- 在空窗格的「已打开」中选取同一篇文档，可同时查看不同段落。各视图共享修改和撤销历史。关闭或移走最后一个标签时，窗格自动收起。
- 在「偏好设置 → 通用」中可关闭工作区布局记忆。

### 版本历史与文件冲突

- **自动恢复点**　在常规保存时，每篇文档每 5 分钟最多生成一个恢复点。
- **命名版本**　可随时为当前文档创建命名版本，包含尚未保存的修改。命名版本不受自动清理策略影响。
- **比较与恢复**　可将历史版本与当前文档进行比较，或将历史版本恢复为独立草稿。
- **外部修改**　其他应用更改了正在编辑的文件时，可先查看差异，再选择保留当前内容、另存副本或从磁盘重新载入。

### 拼写检查与 AI 辅助写作

英文拼写检查默认关闭。可在状态栏启用「智能检查」或选择已安装的英语词典。右键点击标有波浪线的单词，可替换拼写、忽略当前匹配项、在本文中全部忽略或加入个人词典。在「偏好设置 → 编辑器」中可管理个人词典。

在「偏好设置 → AI配置」中配置模型后，可翻译选中文本、逐段审阅润色建议，或引用多篇文档。发送请求前可查看并编辑引用片段。

### 导出与打印

选择「文件 → 导出」可直接导出当前文档，包括尚未保存的修改。

| 格式 | 导出选项 |
| --- | --- |
| PDF | 预览分页效果，调整纸张大小、页边距、页眉页脚、字体和行距。预览中的调整仅对本次导出生效。 |
| HTML | 支持保留样式或导出无样式 HTML。本地图片可嵌入页面或复制到独立的资源目录。 |
| PNG | 默认生成一张完整长图，也可分页导出并按顺序编号。 |

在「偏好设置 → 导出」中设置默认导出选项。选择「文件 → 打印」可打开系统打印对话框。

<details>
<summary>通过 Pandoc 导出其他格式</summary>

Pandoc 提供 Word、ODT、RTF、EPUB、LaTeX、MediaWiki、reStructuredText、Textile 和 OPML 共 9 种导出格式。

在「偏好设置 → 导出 → 通用」中自动检测或手动指定 Pandoc 可执行文件。Windows x64 版支持按需下载并校验 [Pandoc 官方发行包](https://github.com/jgm/pandoc/releases/tag/3.8.3)。便携版将 Pandoc 保存在 `data/tools/pandoc/`。

格式转换在本地完成。不同格式对公式、图表和图片的支持有所差异。分发文档前请检查转换结果，并附上导出时生成的资源目录。

</details>

## 数据存储与隐私

文档编辑、全文搜索和版本恢复均在本地完成。草稿和历史版本可能包含完整的文档内容，备份或转移应用数据时请妥善保管。

使用 AI 功能时，Vialo 会将指令、选中文本和引用片段发送至指定的模型服务提供商。安装版通过操作系统的凭据管理服务保存 API 密钥。Windows 便携版仅在当前会话的内存中保留密钥，退出后需重新输入。

## 外观与语言

![Vialo 内置主题](docs/screenshots/logo-theme.png)

Vialo 内置三款浅色主题（暖纸、素白、松墨）和三款深色主题（暮色、深海、墨黑）。可分别指定浅色与深色主题，并跟随系统外观自动切换。

在「偏好设置 → 外观」中可选择系统字体、导入 TTF 或 OTF 字体文件，并调整字号、行距和正文宽度。支持自定义 CSS，界面缩放范围为 80% 至 150%。

界面语言包括简体中文、繁体中文、英语、日语和韩语，也可导入自定义语言包。

---

## 本地开发

桌面端基于 Tauri 2 和 Rust，前端使用 React 19、TypeScript、Vite 和 Zustand。编辑器基于 CodeMirror 6，Markdown 渲染使用 markdown-it。

### 环境要求

- **通用**　[Node.js](https://nodejs.org/)（`^20.19.0 || >=22.12.0`）和 [Rust 稳定版](https://rustup.rs/)
- **Windows**　WebView2、MSVC Build Tools
- **macOS**　Xcode Command Line Tools

### 启动与构建

在仓库根目录安装依赖并启动桌面应用。

```bash
npm ci
npm run tauri dev
```

运行 `npm run dev` 可单独启动前端开发服务器。运行 `npm run tauri build` 可构建桌面应用安装包。

<details>
<summary>维护者指南：发布 Windows x64 应用内更新</summary>

1. 确认项目各配置文件中的版本号一致后，在 Windows x64 环境中运行 `npm run tauri -- build --bundles nsis`。如需对安装包进行 Windows 代码签名，请在生成更新签名前完成。
2. 运行 `npm run update:windows` 生成并验证更新签名。默认密钥文件为 `~/.tauri/vialo/updater.key` 和 `updater.key.pub`。请安全备份两者，切勿提交或上传私钥。可用 `TAURI_SIGNING_PRIVATE_KEY_PATH` 指定私钥路径，对应的公钥文件应与私钥位于同一目录，文件名为私钥文件名加 `.pub` 后缀。
3. 验证通过后，将 `src-tauri/target/release/bundle/nsis/` 下的 `latest.json` 和签名时使用的 `Vialo_<版本>_x64-setup.exe` 一同上传到 GitHub Release `v<版本>`。安装包变动后必须重新签名。

</details>

<details>
<summary>项目结构</summary>

| 路径 | 内容 |
| --- | --- |
| [src/app/](src/app/) | 应用启动与主界面 |
| [src/features/](src/features/) | 按功能组织的界面、逻辑与测试 |
| [src/shared/ui/](src/shared/ui/) | 共享界面组件 |
| [src/features/editor/](src/features/editor/) | 编辑器与实时预览 |
| [src/features/export/](src/features/export/) | 内置导出和 Pandoc 转换 |
| [src/themes/](src/themes/) | 主题注册与样式 |
| [src-tauri/src/](src-tauri/src/) | 文件操作、设置与系统集成 |
| [website/](website/) | 官网 |

</details>

## 参与贡献

如计划提交较大改动，请先在 [GitHub Issues](https://github.com/Marimo-z/Vialo/issues) 中讨论设计方案。提交 Pull Request 前请运行以下检查。

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## GitHub Star 增长趋势

<a href="https://www.star-history.com/#Marimo-z/Vialo&amp;Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Marimo-z/Vialo&amp;type=Date&amp;theme=dark" />
    <img alt="Vialo 的 GitHub Star 数量变化趋势" src="https://api.star-history.com/svg?repos=Marimo-z/Vialo&amp;type=Date" width="100%" />
  </picture>
</a>

## 许可证

Vialo 采用 [MIT 许可证](LICENSE)。
