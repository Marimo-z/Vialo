# Vialo

轻量、专注写作的 Markdown 桌面编辑器。面向 Windows / macOS，用「同一份 Markdown 源码」做实时预览与源码编辑，体验接近 Typora，但完全自研、可开源。

> Lightweight Markdown desktop editor for Windows & macOS. One buffer for live preview and source mode — Typora-like, built from scratch.

<p align="center">
  <img src="logo.svg" alt="Vialo" width="72" />
</p>

## 特性 · Features

- **实时预览**：标题、强调、链接、图片、任务列表、代码块、表格等，光标所在处露出源码
- **文件夹工作区**：侧栏文件树、多标签、最近打开、大纲跳转
- **可靠保存**：自动保存、原子写入、UTF-8、外部修改冲突提示
- **写作辅助**：查找替换、跨文件搜索、字数统计、格式工具栏、专注模式、打字机模式
- **图片**：粘贴 / 拖放写入 `assets`，导出自包含 HTML
- **外观**：浅色 / 深色 / 跟随系统，可调字号与行宽，中英界面
- **公式与图**：KaTeX 数学公式、Mermaid 流程图（按需加载）

### 已完成

| 模块 | 说明 |
|------|------|
| 编辑核心 | CodeMirror 6 + GFM，Compartment 切换预览 / 源码 |
| 工作区 | 打开文件夹、标签会话恢复、侧栏拖拽宽度 |
| 表格 / 代码 | 可视化表格编辑、围栏语言高亮与选择 |
| 公式与图 | KaTeX、Mermaid（按需加载） |
| 导出 | 自包含 HTML（内联小资源） |
| 测试 | Vitest（前端）+ Rust 路径测试 |

### 规划中

- PDF / 富文本导出
- `[[wikilink]]` 与链接补全
- 安装包发布与自动更新

## 技术栈 · Stack

| 层 | 技术 |
|----|------|
| 壳 | [Tauri 2](https://tauri.app/)（Rust） |
| UI | React 19 · TypeScript · Vite · Zustand |
| 编辑 | CodeMirror 6 · Lezer Markdown / GFM |
| 导出 | markdown-it |

品牌色取自项目 Logo：`#2c2c2c` / `#e0620d`。

## 环境要求 · Requirements

- Node.js 20+
- Rust stable（[rustup](https://rustup.rs/)）
- Windows：WebView2 + MSVC Build Tools  
- macOS：Xcode Command Line Tools

## 快速开始 · Getting Started

```bash
# 安装依赖
npm install

# 开发（启动 Vite + Tauri 窗口）
npm run tauri dev

# 仅前端
npm run dev

# 测试
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# 构建安装包
npm run tauri build
```

## 项目结构 · Layout

```
Vialo/
├── src/                 # React 前端
│   ├── components/      # 菜单、侧栏、工具栏、状态栏等
│   ├── editor/          # CodeMirror、实时预览、格式化
│   ├── export/          # HTML 导出
│   └── workspace.ts     # 工作区与会话逻辑
├── src-tauri/           # Tauri / Rust
│   └── src/             # 文件 IO、设置、目录监听
├── logo.svg             # 品牌标识
└── package.json
```

## 安全说明 · Security

本地文件访问受 Tauri capability 与路径沙箱约束：仅在用户打开的工作区根目录内读写；图片与导出走受控命令，避免任意路径访问。

## 贡献 · Contributing

欢迎 Issue 与 PR。建议先开 Issue 讨论较大改动。提交前请跑通：

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 许可 · License

计划以 **MIT** 开源。正式发布前将补充 `LICENSE` 文件。

---

**Vialo** — write freely, stay light.
