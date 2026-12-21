<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  <strong>轻量、专注的 Markdown 编辑器</strong>
</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-e0620d" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-brightgreen" />
  <img alt="Version" src="https://img.shields.io/badge/version-1.3.0-informational" />
</p>

<p align="center">
  <a href="https://vialo.marimo.top/zh/">官网</a> ·
  <a href="https://github.com/Marimo-z/Vialo/releases/latest">下载</a> ·
  <a href="CHANGELOG.zh-CN.md">更新日志</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">反馈</a> ·
  <a href="LICENSE">MIT 许可证</a>
</p>

## 概览

在 Windows 或 macOS 上打开一个文件夹，就能用 Vialo 写作。笔记以普通 Markdown 文件保存在本地。写作时，光标附近显示语法，其他段落保留排版。

## 安装

| 平台 | 下载 1.3.0 | 安装方法 |
| --- | --- | --- |
| Windows x64 | [EXE](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_x64-setup.exe) | 运行安装程序，选择语言并按提示完成安装。 |
| macOS · Apple Silicon / Intel | [DMG](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg) | 打开磁盘映像，将 Vialo 拖入「应用程序」。 |

<a id="macos"></a>

> **macOS 首次启动**　安装包未经 Apple 公证。如果系统拦截，请先核对[安装包校验值](CHANGELOG.zh-CN.md#downloads)。确认来源可信后，前往「系统设置 → 隐私与安全性」，找到 Vialo，选择「仍要打开」。

支持简体中文、繁體中文、English、日本語和 한국어。

## 界面截图

<p align="center">
  <img src="docs/screenshots/product-light.png" alt="Vialo 浅色界面" />
</p>

<p align="center">
  <img src="docs/screenshots/product-dark.png" alt="Vialo 深色界面" />
</p>

## 功能

- **编辑与阅读** — 即时渲染、源码编辑、分栏预览，均支持只读模式。
- **工作区** — 文件树、多标签页、章节大纲、跨文档搜索与高亮。
- **写作工具** — 查找替换、字数统计、专注模式和打字机模式。
- **Markdown** — 表格、任务列表、代码高亮、KaTeX 公式和 Mermaid 图表。
- **保存与恢复** — 可选自动保存，异常退出后可将未保存内容恢复为独立草稿。
- **导出** — 支持 HTML 和 PDF。PDF 通过系统打印导出，保留可搜索文本。
- **AI 辅助** — 修改选区或章节正文，对照原文与建议稿后确认写回。
- **笔记关联** — 使用收藏、标签和反向引用整理文档，查看历史快照并恢复为草稿。
- **选区翻译** — 配置 AI 模型后，选中文字即可在浮卡中查看译文。

## 主题

<p align="center">
  <img src="docs/screenshots/logo-theme.png" alt="Vialo 六款内置主题" />
</p>

- **浅色**　暖纸 · 素白 · 松墨
- **深色**　暮色 · 深海 · 墨黑

可分别设置浅色和深色主题，随系统自动切换。支持自定义 CSS、字体、行距和正文宽度。

<a id="security--privacy"></a>

## 隐私

文档以本地 Markdown 文件保存。AI 功能可选，发送请求时，指令和附带的正文会传给你配置的服务商。API 密钥保存在系统钥匙串中。

## 开发

**技术栈** — Tauri 2, Rust, React 19, TypeScript, Vite, Zustand, CodeMirror 6, markdown-it

### 环境要求

- [Node.js](https://nodejs.org/) `^20.19.0 || >=22.12.0` · [Rust](https://rustup.rs/) stable
- Windows — WebView2, MSVC Build Tools
- macOS — Xcode Command Line Tools

| 操作 | 命令 |
| --- | --- |
| 安装依赖 | `npm ci` |
| 启动桌面端 | `npm run tauri dev` |
| 仅启动前端 | `npm run dev` |
| 构建桌面端 | `npm run tauri build` |

### 项目结构

| 路径 | 内容 |
| --- | --- |
| [src/components/](src/components/) | 界面组件 |
| [src/editor/](src/editor/) | 编辑器与即时渲染 |
| [src/export/](src/export/) | HTML 与 PDF 导出 |
| [src/themes/](src/themes/) | 主题注册与样式 |
| [src-tauri/src/](src-tauri/src/) | 文件操作、设置与系统集成 |
| [website/](website/) | 官网 |

### 参与贡献

重大改动建议先通过 [Issue](https://github.com/Marimo-z/Vialo/issues) 讨论。提交 Pull Request 前请运行以下检查。

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 许可证

Vialo 采用 [MIT 许可证](LICENSE)。
