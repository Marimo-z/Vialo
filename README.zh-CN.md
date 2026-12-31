<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  一款轻量、专注的 Markdown 编辑器；<br />让写作保持直观，让文档保持自由，让每一个想法都能自然沉淀。
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-404040" />
  <img alt="GitHub release" src="https://img.shields.io/github/v/release/Marimo-z/Vialo?color=222222" />
</p>

<p align="center">
  <a href="README.md" lang="en">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://vialo.marimo.top/zh/">官网</a> ·
  <a href="https://github.com/Marimo-z/Vialo/releases/latest">下载</a> ·
  <a href="CHANGELOG.zh-CN.md">更新日志</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">反馈</a> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#本地开发">本地开发</a>
</p>

![Vialo 浅色界面](docs/screenshots/product-light.png)

![Vialo 深色界面](docs/screenshots/product-dark.png)

## 下载与安装

**Vialo 1.6.0** · [安装包校验值](CHANGELOG.zh-CN.md#downloads) · [全部版本](https://github.com/Marimo-z/Vialo/releases)

| 平台 | 架构 | 安装包 |
| --- | --- | --- |
| Windows | x64 | [EXE](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-setup.exe) · [免安装 ZIP](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-portable.zip) |
| macOS | Apple Silicon / Intel | [DMG 1.5.0](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_universal.dmg) · 1.6.0 稍后补充 |

Windows 用户运行安装程序即可。macOS 用户打开磁盘映像，将 Vialo 拖入「应用程序」。

> [!IMPORTANT]
> 当前版本未经 Apple 公证。若 macOS 阻止打开，请先核对[安装包校验值](CHANGELOG.zh-CN.md#downloads)。确认来源可信后，在「系统设置 → 隐私与安全性」中找到 Vialo，选择「仍要打开」。

## 核心功能

在文件树内拖动文件或文件夹，移动前可检查并选择是否更新 Markdown 链接。按 Ctrl + Shift + L 切换工作区，按 Ctrl + G 跳转到指定行。

| 场景 | 功能 |
| --- | --- |
| 写作 | 即时渲染、源码编辑、分栏预览与双向同步滚动 |
| 长文 | 章节大纲、专注模式、打字机模式、字数统计 |
| 排版 | 表格、任务列表、图片拖放与相对路径 |
| 技术文档 | 代码高亮、KaTeX 公式、Mermaid 图表 |
| 导航 | 本地文件夹、多标签页、快速打开、编辑位置回溯 |
| 工作区 | 固定目录、切换独立会话、恢复草稿及已删除文章的历史 |
| 文档关联 | YAML 元数据、标签搜索、相对链接补全、按需查看引用 |
| 全文检索 | 支持目录筛选、区分大小写和正则表达式，涵盖未保存的修改 |
| 导出 | PDF、HTML、无样式 HTML、PNG、9 种 Pandoc 格式和系统打印 |

### 编辑和导出

- 点击标题或段落首行左侧的标记，直接切换正文和一至六级标题。从网页或文档粘贴时，保留支持的标题、列表和表格结构，排版跟随编辑器。
- 在「偏好设置 → 外观」选择系统字体或导入 TTF、OTF 文件。正文字体设置对所有文档生效。
- 按 Ctrl+Shift+E 展开「文件 → 导出」，用上下键选格式，回车确认。可导出当前编辑内容，无需先保存。HTML 支持复制或内嵌本地图片。PNG 默认生成长图，超限可改为分页，多页图片保存在新建的编号图片目录中。
- Word、ODT、RTF、EPUB、LaTeX、MediaWiki、reStructuredText、Textile 和 OPML 需要 Pandoc。可在「偏好设置 → 导出 → 通用」检测或指定本机程序。Windows x64 还可按需从 [Pandoc 官方发布页](https://github.com/jgm/pandoc/releases/tag/3.8.3) 下载并校验组件。便携版保存在 data/tools/pandoc。转换在本机进行，公式、图表与图片的支持取决于格式，分享时请一并携带生成的资源目录。
- 选择「文件 → 导出 → PDF」，在预览中调整纸张大小、四边页边距、页眉页脚、字体、字号和行距。确认后选择保存位置。预览调整只影响本次导出。
- 在「偏好设置 → 导出」设置 PDF 默认排版。默认跟随编辑器，关闭标题、日期和页码。要使用系统打印机，请选择「文件 → 打印」。

### 版本与冲突

在「版本历史」中为当前正文创建命名版本，可包含未保存的修改。常规保存每篇文章每 5 分钟最多保留一个自动恢复点。命名版本不参与自动清理。两类记录都可以与当前正文对比，或恢复为独立草稿。若其他应用修改了正在编辑的文件，可对照差异，再选择保留当前稿、另存副本或重新载入。

### 校对与翻译

英文拼写检查默认关闭。在 Windows 和 macOS 上，可从状态栏手动开启「智能检查」或选择已安装的英语词典。中英文混排时只检查英文单词。右键点击波浪线标出的单词，可替换、忽略此处、在本文中全部忽略或添加到本机个人词典。可在编辑器设置中移除已保存的单词。

在 **偏好设置 → AI 配置** 中接入模型后，可翻译选区、逐段审阅润色建议，或引用多篇文档。发送前可编辑引用片段。

## 数据与隐私

编辑、检索和版本恢复均在本地完成。使用 AI 功能时，指令、所选正文及引用片段会发送至你指定的服务商。安装版使用系统凭据存储。1.6.0 Windows 便携版仅在当前会话中使用 AI 密钥。

### Windows U 盘便携模式（1.6.0）

1.6.0 便携版需完整解压至可写目录，保留 `Vialo.exe` 旁的 `portable.flag`。设置、草稿、历史和工作区独立保存在 `data/`。把笔记放在同一 U 盘的独立文件夹，使用相对链接。换电脑后可按新盘符恢复工作区，正文中的绝对路径不会被改写。

默认使用系统 WebView2。缺少运行时的离线电脑可提前准备[微软固定版 x64 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)，解压到 `runtime/`。电脑需要可写临时空间，异常退出后可能留下缓存。升级前备份并保留 `data/` 和笔记，正常退出后再安全弹出。参阅[便携版说明](scripts/windows-portable/README.txt)。

## 外观与语言

![六套内置主题](docs/screenshots/logo-theme.png)

- **浅色**　暖纸 · 素白 · 松墨
- **深色**　暮色 · 深海 · 墨黑

浅色与深色主题可独立设置，随系统切换。支持自定义字体、字号、行距、栏宽及 CSS，界面可缩放至 80%–150%。

内置简体中文、繁体中文、英语、日语和韩语界面，支持导入自定义语言包。

---

## 本地开发

桌面端基于 Tauri 2 和 Rust，前端使用 React 19、TypeScript、Vite 和 Zustand。编辑器基于 CodeMirror 6，Markdown 渲染使用 markdown-it。

- **通用**　[Node.js](https://nodejs.org/)（`^20.19.0 || >=22.12.0`）和 [Rust 稳定版](https://rustup.rs/)
- **Windows**　WebView2、MSVC Build Tools
- **macOS**　Xcode Command Line Tools

在仓库根目录运行以下命令，启动桌面开发版。

```bash
npm ci
npm run tauri dev
```

仅调试前端可运行 `npm run dev`。构建桌面安装包请运行 `npm run tauri build`。

<details>
<summary>项目结构</summary>

| 路径 | 内容 |
| --- | --- |
| [src/app/](src/app/) | 应用启动与主界面 |
| [src/features/](src/features/) | 按功能组织的界面、逻辑与测试 |
| [src/shared/ui/](src/shared/ui/) | 共享界面组件 |
| [src/features/editor/](src/features/editor/) | 编辑器与即时渲染 |
| [src/features/export/](src/features/export/) | 内置导出和 Pandoc 转换 |
| [src/themes/](src/themes/) | 主题注册与样式 |
| [src-tauri/src/](src-tauri/src/) | 文件操作、设置与系统集成 |
| [website/](website/) | 官网 |

</details>

## 参与贡献

重大改动建议先通过 [Issue](https://github.com/Marimo-z/Vialo/issues) 讨论。提交 Pull Request 前请运行以下检查。

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 许可证

Vialo 采用 [MIT 许可证](LICENSE)。
