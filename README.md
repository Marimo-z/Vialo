<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="96" />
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
  <img alt="Version" src="https://img.shields.io/badge/version-1.0.0-informational" />
</p>

<p align="center">
  <a href="https://vialo.marimo.top">官网</a> ·
  <a href="#screenshots">截图</a> ·
  <a href="#features">功能特性</a> ·
  <a href="#download--installation">下载与安装</a> ·
  <a href="#technology-stack">技术栈</a> ·
  <a href="#development">开发指南</a> ·
  <a href="#project-structure">项目结构</a> ·
  <a href="#security--privacy">安全与隐私</a> ·
  <a href="#contributing">参与贡献</a> ·
  <a href="#license">许可证</a>
</p>

---

## Overview

Vialo is a lightweight Markdown desktop editor for Windows and macOS, built to make writing clear, focused, and effortless. It brings editing, reading, and document organization together in one streamlined workspace.

Its live preview keeps documents readable as you write, while the syntax at the caret is available for direct editing whenever you need it. Folder-based workspaces and a local-first workflow keep your documents as files on your own device.

Vialo 是一款面向 Windows 和 macOS 的轻量 Markdown 桌面编辑器，专注于提供简洁、流畅的写作体验，将文档编辑、阅读与管理整合在一个清晰的工作空间中。

编辑过程中，文档始终保持实时排版效果，光标所在位置则显示对应的 Markdown 源码，方便随时进行精确编辑。通过文件夹工作区和本地优先的设计，文档以文件形式保存在自己的设备上。

## Screenshots

<p align="center">
  <img src="docs/screenshots/product-light.png" alt="Vialo light theme" />
</p>

<p align="center">
  <em>Light theme · 浅色主题</em>
</p>

<p align="center">
  <img src="docs/screenshots/product-dark.png" alt="Vialo dark theme" />
</p>

<p align="center">
  <em>Dark theme · 深色主题</em>
</p>

## Features

| Feature | 中文 | English |
| --- | --- | --- |
| **Live Preview** | 实时渲染标题、强调、链接、图片、任务列表、代码块和表格；光标所在位置显示 Markdown 源码。 | Renders headings, emphasis, links, images, task lists, code blocks, and tables. Markdown syntax is revealed around the caret. |
| **Workspace** | 以文件夹作为工作区，支持文件树、多标签页、文档大纲、正文 `[TOC]` 和跨笔记标题跳转。 | Folder-based workspaces with a file tree, tabs, document outline, live `[TOC]`, and heading links across notes. |
| **Saving & Recovery** | 支持手动保存和自动保存；写入失败时可重试或另存。异常退出后可恢复为独立草稿，不覆盖原文件。 | Manual and automatic saving, retry and Save As on write failure, and crash recovery to separate drafts without overwriting original files. |
| **Writing Tools** | 提供查找替换、工作区全文搜索、字数统计、格式工具栏，以及专注、打字机和只读模式。 | Includes find and replace, workspace-wide search, word count, formatting toolbar, and focus, typewriter, and read-only modes. |
| **Image Handling** | 另存文档时可复制相对路径图片。导出 HTML 时，小图片可内嵌；较大的图片保存在同级 `assets/` 目录中。 | Relative-path images can be copied when saving a document elsewhere. HTML export embeds small images and stores larger ones in a sibling `assets/` directory. |
| **PDF Export** | 通过打印功能导出 PDF，可选择“另存为 PDF”或系统 PDF 打印机。导出的文本可搜索，长表格支持跨页重复表头。 | Export PDFs through the print workflow using Save as PDF or a system PDF printer. Text remains searchable, and table headers repeat across pages. |
| **Appearance** | 支持浅色、深色和跟随系统主题；可调整字号与正文行宽，并提供中英文界面。 | Light, dark, and system themes; adjustable font size and reading width; Chinese and English interface. |
| **Math & Diagrams** | 支持 KaTeX 数学公式和按需加载的 Mermaid 图表。 | Supports KaTeX math expressions and Mermaid diagrams loaded on demand. |
| **AI Assistance** | 可选的多供应商流式文本润色功能，由用户配置 API。API 密钥保存在系统钥匙串中。 | Optional streaming writing assistance from multiple providers. Configure your own API credentials; keys are stored in the operating system's keychain. |

## Download & Installation

Vialo is available for **Windows** and **macOS**. Download from the [official website](https://vialo.marimo.top/#download) or [GitHub Releases](https://github.com/Marimo-z/Vialo/releases/latest).

Vialo 已提供 Windows 和 macOS 版本。请前往[官网](https://vialo.marimo.top/#download)或 [GitHub Releases](https://github.com/Marimo-z/Vialo/releases/latest) 下载对应安装包。

### Windows

1. Download [`Vialo_1.0.0_x64-setup.exe`](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_x64-setup.exe) and run it.
2. The setup wizard starts with a language selector (简体中文 / 繁體中文 / English / 日本語 / 한국어).

下载 [`Vialo_1.0.0_x64-setup.exe`](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_x64-setup.exe) 并运行；安装向导会先让你选择界面语言。

### macOS

1. Download [`Vialo_1.0.0_universal.dmg`](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_universal.dmg).
2. Open the DMG and drag **Vialo** into **Applications**.
3. On first launch, if macOS blocks the app, open **System Settings → Privacy & Security** and choose **Open Anyway**. On older macOS releases you can also Control-click **Vialo** and choose **Open**.

下载 [`Vialo_1.0.0_universal.dmg`](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_universal.dmg)，打开后将 **Vialo** 拖入 **应用程序**。首次启动若被拦截，请打开 **系统设置 → 隐私与安全性** 并选择「仍要打开」；较旧版本的 macOS 也可以按住 Control 点击应用选择「打开」。

> **macOS first launch:** the build is ad-hoc signed and not Apple-notarized, so macOS may block it with “Apple cannot verify…”. Open **System Settings → Privacy & Security**, find the Vialo entry and choose **Open Anyway**. On older macOS releases you can also Control-click the app and choose *Open*.
>
> **macOS 首次启动：** 当前为临时签名、尚未 Apple 公证，系统可能提示“无法验证”。请打开 **系统设置 → 隐私与安全性**，找到 Vialo 并选择 **仍要打开**；较旧版本也可按住 Control 点击应用选择“打开”。

## Roadmap

The following items are planned:

- Word and rich-text export · Word 与富文本导出
- `[[wikilink]]` completion · 双链补全
- Installer improvements and automatic updates · 安装体验优化与自动更新

## Technology Stack

| Layer | Technology |
| --- | --- |
| Desktop runtime | [Tauri 2](https://tauri.app/) · Rust |
| Frontend | React 19 · TypeScript · Vite · Zustand |
| Editor | CodeMirror 6 · Lezer Markdown / GFM |
| Markdown export | markdown-it |

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) **20 or later**
- [Rust](https://www.rust-lang.org/tools/install) **stable** (via [rustup](https://rustup.rs/))
- **Windows:** WebView2 and MSVC Build Tools
- **macOS:** Xcode Command Line Tools

### Install dependencies

```bash
npm install
```

### Run in development

Start the desktop application:

```bash
npm run tauri dev
```

Start the frontend only:

```bash
npm run dev
```

### Run tests

```bash
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

### Build

Build the desktop application for the current platform:

```bash
npm run tauri build
```

## Project Structure

```text
Vialo/
├── src/                      # React frontend
│   ├── assets/brand/         # Brand assets
│   │   ├── vialo-icon.*      # App icon with background
│   │   └── vialo-mark.*      # Transparent brand mark
│   ├── components/           # UI components
│   ├── editor/               # CodeMirror editor, live preview, formatting
│   ├── export/               # HTML export
│   └── workspace.ts          # Workspace and session management
├── src-tauri/                # Tauri application and Rust backend
│   ├── icons/                # App icons generated from vialo-icon
│   └── src/                  # File I/O, settings, and file watchers
├── docs/screenshots/         # Product screenshots for README
├── website/                  # Official static website (GitHub Pages)
├── samples/                  # Sample Markdown documents
└── package.json
```

## Security & Privacy

Vialo applies Tauri capabilities and path sandboxing to local file access. Read and write operations are restricted to the workspace opened by the user. Image handling and export are performed through controlled application commands.

Vialo 通过 Tauri capabilities 和路径沙箱限制本地文件访问。文件读写操作限定在用户主动打开的工作区范围内，图片处理与导出则通过受控的应用命令执行。

For the optional AI writing feature, users configure their own provider API credentials. API keys are stored in the operating system's keychain.

AI 润色功能为可选功能，需要用户自行配置服务商 API。API 密钥保存在操作系统钥匙串中。

## Contributing

Issues and pull requests are welcome. For substantial changes, please open an issue first to discuss the proposal.

Before submitting a pull request, run the following checks:

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

欢迎提交 Issue 和 Pull Request。对于较大的功能调整，建议先通过 Issue 讨论方案。

提交 Pull Request 前，请运行以上检查，确保 TypeScript 检查、前端测试和 Rust 测试通过。

## License

Vialo is licensed under the [MIT License](LICENSE).

Vialo 基于 [MIT License](LICENSE) 开源。完整许可条款请参阅仓库中的 `LICENSE` 文件。
