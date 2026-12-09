<p align="center">
  <img src="src/assets/brand/vialo-mark.svg" alt="Vialo" width="96" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  <strong>轻量 · 专注 · 可开源的 Markdown 桌面编辑器</strong><br />
  <em>A lightweight, focused Markdown desktop editor — Typora-like, built from scratch.</em>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-e0620d" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT%20(planned)-brightgreen" />
  <img alt="Version" src="https://img.shields.io/badge/version-0.1.0-informational" />
</p>

<p align="center">
  <a href="#features--特性">Features</a> ·
  <a href="#stack--技术栈">Stack</a> ·
  <a href="#getting-started--快速开始">Getting Started</a> ·
  <a href="#project-layout--项目结构">Layout</a> ·
  <a href="#contributing--贡献">Contributing</a>
</p>

---

## Why Vialo · 为什么做 Vialo

**中文**  
同一份 Markdown 源码同时支撑实时预览与源码编辑：光标所在处自然露出语法，其余保持排版阅读体验。本地优先、文件夹工作区、中英界面，面向长时间写作。

**English**  
One Markdown buffer powers both live preview and source mode. Syntax peeks through where the caret sits; everywhere else stays readable. Local-first folder workspace with zh/en UI, built for long writing sessions.

Brand colors from the logo: `#2c2c2c` · `#e0620d`.

---

## Features · 特性

| | 中文 | English |
| --- | --- | --- |
| **Live preview** | 标题、强调、链接、图片、任务列表、代码块、表格等；光标处露源码 | Headings, emphasis, links, images, tasks, fences, tables; reveal source under the caret |
| **Workspace** | 文件夹树、多标签、大纲、正文 `[TOC]` 与跨笔记章节跳转 | Folder tree, tabs, outline, live `[TOC]` and cross-note heading links |
| **Save** | 手动 / 自动保存；写入失败可重试或另存。异常退出后恢复最近的本地草稿，不覆盖原文件 | Manual / auto-save, retry or Save As on failure, and crash recovery into separate drafts |
| **Writing aids** | 查找替换、跨文件搜索、字数、格式工具栏、专注 / 打字机 / 只读 | Find & replace, workspace search, counts, format bar, focus / typewriter / read-only |
| **Images** | 跨目录另存随文复制相对图片。导出 HTML 时，小图内嵌；大图保存在同级 `assets/`，交付时一并带走 | Relative images travel with Save As. HTML embeds small local images; distribute its `assets/` folder for large ones. |
| **PDF** | 文件菜单或命令面板 → 导出 PDF（打印）→ 选择“另存为 PDF”或 PDF 打印机。正文可搜索，长表跨页重复表头。 | File menu or command palette → Export PDF (Print) → choose Save as PDF or a PDF printer. Text stays searchable and table headers repeat. |
| **Appearance** | 浅色 / 深色 / 跟随系统，字号与行宽可调，中英界面 | Light / dark / system, tunable size & measure, zh/en |
| **Math & diagrams** | KaTeX、Mermaid（按需加载） | KaTeX & Mermaid (lazy-loaded) |
| **AI assist** | 多供应商流式润色（可选，密钥存系统钥匙串） | Optional multi-provider streaming polish (keys in OS keyring) |

### Roadmap · 规划

- Word / rich-text export · Word / 富文本导出
- `[[wikilink]]` completion · 双链补全  
- Installer releases & auto-update · 安装包发布与自动更新  

---

## Stack · 技术栈

| Layer · 层 | Tech · 技术 |
| --- | --- |
| Shell · 壳 | [Tauri 2](https://tauri.app/) (Rust) |
| UI | React 19 · TypeScript · Vite · Zustand |
| Editor · 编辑 | CodeMirror 6 · Lezer Markdown / GFM |
| Export · 导出 | markdown-it |

---

## Getting Started · 快速开始

### Requirements · 环境

- Node.js **20+**
- Rust **stable**（[rustup](https://rustup.rs/)）
- **Windows**: WebView2 + MSVC Build Tools  
- **macOS**: Xcode Command Line Tools  

### Commands · 命令

```bash
# Install · 安装依赖
npm install

# Dev (Vite + Tauri window) · 开发
npm run tauri dev

# Frontend only · 仅前端
npm run dev

# Tests · 测试
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# Installer · 打包安装包
npm run tauri build
```

---

## Project Layout · 项目结构

```text
Vialo/
├── src/                      # React frontend · 前端
│   ├── assets/brand/         # Brand assets · 品牌资源
│   │   ├── vialo-icon.*      # App icon (with background) · 有底图标
│   │   └── vialo-mark.*      # UI mark (transparent) · 透明标识
│   ├── components/           # Chrome UI · 界面组件
│   ├── editor/               # CodeMirror · live preview · format
│   ├── export/               # HTML export · HTML 导出
│   └── workspace.ts          # Workspace & session · 工作区会话
├── src-tauri/                # Tauri / Rust
│   ├── icons/                # Generated from vialo-icon · 由图标源生成
│   └── src/                  # File IO, settings, watchers
├── samples/                  # Sample notes · 示例笔记
└── package.json
```

---

## Security · 安全

Local file access is gated by Tauri capabilities and path sandboxing: reads/writes stay under the workspace the user opened; images and export go through controlled commands.

本地文件访问受 Tauri capability 与路径沙箱约束：仅在用户打开的工作区根内读写；图片与导出走受控命令。

---

## Contributing · 贡献

Issues and PRs are welcome. Please open an issue first for larger changes. Before submitting:

欢迎 Issue 与 PR。较大改动建议先开 Issue。提交前请跑通：

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## License · 许可

Planned **MIT**. A `LICENSE` file will be added before a formal release.  
计划以 **MIT** 开源；正式发布前将补充 `LICENSE`。

---

<p align="center"><strong>Vialo</strong> — write freely, stay light.</p>
