<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  <strong>轻量、专注的 Markdown 写作与编辑体验</strong><br />
  <em>A lightweight Markdown editor designed for focused writing.</em>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-e0620d" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-brightgreen" />
  <img alt="Version" src="https://img.shields.io/badge/version-1.3.0-informational" />
</p>

<p align="center">
  <a href="https://vialo.marimo.top">官网 · Website</a> ·
  <a href="https://github.com/Marimo-z/Vialo/releases">下载 · Download</a> ·
  <a href="CHANGELOG.md">更新日志 · Changelog</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">反馈 · Issues</a> ·
  <a href="LICENSE">MIT License</a>
</p>

---

## 概览 · Overview

文字是思绪的落脚处，也是时间留下的痕迹。Vialo 为写作留一方安静的空间，让零散的灵感渐渐成篇，让值得记录的事物，拥有长久的归处。

Words give our thoughts a place to rest and bear the traces of time. Vialo offers a quiet space to write, where scattered ideas gradually come together and the things worth remembering find a lasting home.

## 界面截图 · Screenshots

<p align="center">
  <img src="docs/screenshots/product-light.png" alt="Vialo 浅色界面 · Vialo in light mode" />
</p>

<p align="center">
  <em>浅色界面 · Light interface</em>
</p>

<p align="center">
  <img src="docs/screenshots/product-dark.png" alt="Vialo 深色界面 · Vialo in dark mode" />
</p>

<p align="center">
  <em>深色界面 · Dark interface</em>
</p>


## 功能 · Features

| 中文 | English |
| --- | --- |
| **编辑与阅读** — 即时渲染、源码编辑、分栏预览，均支持只读模式。 | **Editing and reading** — Live rendering, source editing, and split preview, each with a read-only mode. |
| **工作区** — 文件树、多标签页、章节大纲、跨文档搜索与高亮。 | **Workspace** — File tree, tabs, document outline, and full-text search with highlighted matches. |
| **写作工具** — 查找替换、字数统计、专注模式和打字机模式。 | **Writing tools** — Find and replace, word count, focus mode, and typewriter mode. |
| **Markdown** — 表格、任务列表、代码高亮、KaTeX 公式和 Mermaid 图表。 | **Markdown** — Tables, task lists, syntax highlighting, KaTeX math, and Mermaid diagrams. |
| **保存与恢复** — 可选自动保存，异常退出后可将未保存内容恢复为独立草稿。 | **Saving and recovery** — Optional autosave and crash recovery to separate drafts. |
| **导出** — 支持 HTML 和 PDF。PDF 通过系统打印导出，保留可搜索文本。 | **Export** — Save as HTML or use the system print dialog to create a searchable PDF. |
| **AI 辅助** — 修改选区或章节正文，对照原文与建议稿后确认写回。 | **AI assistance** — Revise a selection or section and review changes before applying them. |

## 主题 · Themes

<p align="center">
  <img src="docs/screenshots/logo-theme.png" alt="Vialo 六款内置主题 · Six built-in Vialo themes" />
</p>

<p align="center">
  <strong>浅色 · Light</strong>　暖纸 Paper　·　素白 Pure　·　松墨 Sage<br />
  <strong>深色 · Dark</strong>　暮色 Dusk　·　深海 Ocean　·　墨黑 Ink
</p>

可分别设置浅色和深色主题，随系统自动切换。支持自定义 CSS、字体、行距和正文宽度。

Choose separate light and dark palettes that switch with your system. Customize fonts, line spacing, text width, or CSS.

## 安装 · Installation

从 [GitHub Releases](https://github.com/Marimo-z/Vialo/releases) 下载对应安装包。<br />
Download the installer for your platform from GitHub Releases.

| 平台 · Platform | 中文 | English |
| --- | --- | --- |
| Windows x64 | 运行 `-setup.exe` 安装程序。 | Run the installer ending in `-setup.exe`. |
| [macOS Universal 1.3.0](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg) | 打开 `.dmg`，将 Vialo 拖入「应用程序」。 | Open the `.dmg` and drag Vialo into Applications. |

> **macOS** — 当前版本未经 Apple 公证。若首次启动被拦截，请先确认下载来源，再到「系统设置 → 隐私与安全性」选择「仍要打开」。<br />
> The build is not notarized by Apple. If macOS blocks the first launch, verify the download source before choosing **Open Anyway** in **System Settings → Privacy & Security**.

界面语言 · Interface languages: 简体中文、繁體中文、English、日本語、한국어

## 隐私 · Privacy

文档以本地 Markdown 文件保存。AI 功能可选，发送请求时，指令和附带的正文会传给你配置的服务商。API 密钥保存在系统钥匙串中。

Documents are stored locally as Markdown files. Optional AI requests send your prompt and attached text to the provider you configure. API keys are stored in the system keychain.

## 开发 · Development

**技术栈 · Stack** — Tauri 2, Rust, React 19, TypeScript, Vite, Zustand, CodeMirror 6, markdown-it

**环境要求 · Prerequisites**

- [Node.js](https://nodejs.org/) 20+ · [Rust](https://rustup.rs/) stable
- Windows — WebView2, MSVC Build Tools
- macOS — Xcode Command Line Tools

| 操作 · Task | 命令 · Command |
| --- | --- |
| 安装依赖 · Install dependencies | `npm ci` |
| 启动桌面端 · Run desktop app | `npm run tauri dev` |
| 仅启动前端 · Run frontend only | `npm run dev` |
| 构建桌面端 · Build desktop app | `npm run tauri build` |

### 项目结构 · Project structure

| 路径 · Path | 内容 · Contents |
| --- | --- |
| [src/components/](src/components/) | 界面组件 · UI components |
| [src/editor/](src/editor/) | 编辑器与即时渲染 · Editor and live rendering |
| [src/export/](src/export/) | HTML 与 PDF 导出 · HTML and PDF export |
| [src/themes/](src/themes/) | 主题注册与样式 · Palette registry and styles |
| [src-tauri/src/](src-tauri/src/) | 文件操作、设置与系统集成 · File operations, settings, and native integration |
| [website/](website/) | 官网 · Website |

### 参与贡献 · Contributing

重大改动建议先通过 [Issue](https://github.com/Marimo-z/Vialo/issues) 讨论。提交 Pull Request 前请运行以下检查。<br />
For substantial changes, open an issue first. Run these checks before submitting a pull request.

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 许可证 · License

Vialo is licensed under the [MIT](LICENSE).
