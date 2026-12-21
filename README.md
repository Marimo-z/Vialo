<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  <strong>A lightweight Markdown editor for focused writing.</strong>
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-e0620d" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-brightgreen" />
  <img alt="Version" src="https://img.shields.io/badge/version-1.3.0-informational" />
</p>

<p align="center">
  <a href="https://vialo.marimo.top/en/">Website</a> ·
  <a href="https://github.com/Marimo-z/Vialo/releases/latest">Download</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">Issues</a> ·
  <a href="LICENSE">MIT License</a>
</p>

## Overview

Open a folder on Windows or macOS and start writing. Vialo keeps your notes as plain Markdown files on your computer. As you write, the syntax appears near the cursor while the rest of the page stays formatted.

## Installation

| Platform | Download 1.3.0 | Instructions |
| --- | --- | --- |
| Windows x64 | [EXE](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_x64-setup.exe) | Run the installer, choose a language and follow the prompts. |
| macOS · Apple Silicon / Intel | [DMG](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg) | Open the disk image and drag Vialo into Applications. |

<a id="macos"></a>

> **First launch on macOS** — This build is not notarized by Apple. If macOS blocks it, check the [installer checksum](CHANGELOG.md#downloads). If you trust the source, find Vialo in **System Settings → Privacy & Security** and choose **Open Anyway**.

The interface is available in Simplified Chinese, Traditional Chinese, English, Japanese and Korean.

## Screenshots

<p align="center">
  <img src="docs/screenshots/product-light.png" alt="Vialo in light mode" />
</p>

<p align="center">
  <img src="docs/screenshots/product-dark.png" alt="Vialo in dark mode" />
</p>

## Features

- **Editing and reading** — Live rendering, source editing, and split preview, each with a read-only mode.
- **Workspace** — File tree, tabs, document outline, and full-text search with highlighted matches.
- **Writing tools** — Find and replace, word count, focus mode, and typewriter mode.
- **Markdown** — Tables, task lists, syntax highlighting, KaTeX math, and Mermaid diagrams.
- **Saving and recovery** — Optional autosave and crash recovery to separate drafts.
- **Export** — Save as HTML or use the system print dialog to create a searchable PDF.
- **AI assistance** — Revise a selection or section and review changes before applying them.
- **Linked notes** — Organize notes with favorites, tags and backlinks. Compare local snapshots and restore a draft.
- **Translation** — Configure an AI model to translate selected text in a floating card.

## Themes

<p align="center">
  <img src="docs/screenshots/logo-theme.png" alt="Six built-in Vialo themes" />
</p>

- **Light** — Paper · Pure · Sage
- **Dark** — Dusk · Ocean · Ink

Choose separate light and dark palettes that switch with your system. Customize fonts, line spacing, text width, or CSS.

<a id="security--privacy"></a>

## Privacy

Documents are stored locally as Markdown files. Optional AI requests send your prompt and attached text to the provider you configure. API keys are stored in the system keychain.

## Development

**Stack** — Tauri 2, Rust, React 19, TypeScript, Vite, Zustand, CodeMirror 6, markdown-it

### Prerequisites

- [Node.js](https://nodejs.org/) `^20.19.0 || >=22.12.0` · [Rust](https://rustup.rs/) stable
- Windows — WebView2, MSVC Build Tools
- macOS — Xcode Command Line Tools

| Task | Command |
| --- | --- |
| Install dependencies | `npm ci` |
| Run desktop app | `npm run tauri dev` |
| Run frontend only | `npm run dev` |
| Build desktop app | `npm run tauri build` |

### Project structure

| Path | Contents |
| --- | --- |
| [src/components/](src/components/) | UI components |
| [src/editor/](src/editor/) | Editor and live rendering |
| [src/export/](src/export/) | HTML and PDF export |
| [src/themes/](src/themes/) | Palette registry and styles |
| [src-tauri/src/](src-tauri/src/) | File operations, settings, and native integration |
| [website/](website/) | Website |

### Contributing

For substantial changes, open an [issue](https://github.com/Marimo-z/Vialo/issues) first. Run these checks before submitting a pull request.

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## License

Vialo is licensed under the [MIT License](LICENSE).
