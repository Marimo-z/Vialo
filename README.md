<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  A lightweight Markdown editor for focused writing.<br />Write intuitively, keep your documents portable, and give every idea room to take shape.
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-404040" />
  <img alt="GitHub release" src="https://img.shields.io/github/v/release/Marimo-z/Vialo?color=222222" />
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<p align="center">
  <a href="https://vialo.marimo.top/en/">Website</a> ·
  <a href="https://github.com/Marimo-z/Vialo/releases/latest">Download</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">Issues</a> ·
  <a href="#features">Features</a> ·
  <a href="#development">Development</a>
</p>

![Vialo in light mode](docs/screenshots/product-light.png)

![Vialo in dark mode](docs/screenshots/product-dark.png)

## Installation

**Vialo 1.6.0** · [Checksums](CHANGELOG.md#downloads) · [All releases](https://github.com/Marimo-z/Vialo/releases)

| Platform | Architecture | Installer |
| --- | --- | --- |
| Windows | x64 | [EXE](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-setup.exe) · [Portable ZIP](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-portable.zip) |
| macOS | Apple Silicon / Intel | [DMG 1.5.0](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_universal.dmg) · 1.6.0 coming later |

On Windows, run the installer. On macOS, open the disk image and drag Vialo into Applications.

> [!IMPORTANT]
> Apple has not notarized this build. If macOS blocks it, verify the [installer checksum](CHANGELOG.md#downloads) first. If you trust the source, find Vialo under **System Settings → Privacy & Security** and choose **Open Anyway**.

## Features

Drag files and folders in the tree and review Markdown link updates before moving them. Press Ctrl + Shift + L to switch workspaces or Ctrl + G to jump to a line.

| Area | Capabilities |
| --- | --- |
| Editing | Live preview, source mode, and split view with synchronized scrolling |
| Long-form writing | Document outline, focus mode, typewriter mode, and word counts |
| Formatting | Tables, task lists, drag-and-drop images, and relative image paths |
| Technical writing | Syntax highlighting, KaTeX equations, and Mermaid diagrams |
| Navigation | Local folders, tabs, quick open, and navigation between editing positions |
| Workspaces | Pin folders, switch between sessions, and recover drafts and deleted-note history |
| Linked notes | YAML front matter, searchable tags, relative link completion, and on-demand backlinks |
| Full-text search | Folder filters, case sensitivity, and regular expressions, including unsaved edits |
| Export | PDF, styled and unstyled HTML, PNG, 9 Pandoc formats and printing |

### Editing and exporting

- Click the marker beside the first line of a paragraph or heading to switch between body text and heading levels 1–6. Pasted content keeps supported headings, lists and tables while adopting editor typography.
- In Preferences → Appearance, choose a system font or import a TTF or OTF file. Body font settings apply to all documents.
- Press Ctrl+Shift+E for File → Export. Use the arrow keys and Enter to export the current buffer. HTML can copy or embed local images. PNG defaults to a long image. Multiple pages are numbered and saved in a new folder.
- Word, ODT, RTF, EPUB, LaTeX, MediaWiki, reStructuredText, Textile and OPML use Pandoc. Detect or select a local executable in Preferences → Export → General. Windows x64 can also download and verify the [official Pandoc package](https://github.com/jgm/pandoc/releases/tag/3.8.3) on demand. Portable builds store it under data/tools/pandoc. Conversion runs locally. Check equations, diagrams and images in the target format and include any generated asset folder when sharing.
- Choose File → Export → PDF to preview pages. Adjust paper size, margins, headers, footers, fonts, text size and line spacing before choosing a destination. Preview adjustments apply only to this export.
- Set defaults in Preferences → Export. PDFs inherit editor typography and omit titles, dates and page numbers by default. Choose File → Print for the system print dialog.

### Version history and conflicts

Create named versions of the current text, including unsaved edits. Regular saves keep at most one automatic restore point per note every five minutes. Named versions are exempt from automatic cleanup. Compare either kind with the current text or restore it as a separate draft. If another app changes a file while you edit it, review the differences before keeping your draft, saving a copy, or reloading from disk.

### Proofreading and translation

English spell checking is off by default. On Windows and macOS, enable it in the status bar and choose an installed English dictionary or Smart check. Right-click a marked word to replace it, ignore it once or throughout the open document, or add it to your local dictionary. Manage saved words in Editor settings.

Connect a model in **Preferences → AI Settings** to translate selections, review suggested revisions, or reference multiple documents. You can edit excerpts before sending them.

## Data and privacy

Editing, search, and version recovery run locally. AI requests send your instructions, selected text, and attached excerpts to your chosen provider. The installed edition uses the system keychain. Windows portable mode in 1.6.0 keeps AI keys in memory for the session.

### Windows USB mode (1.6.0)

Extract the full 1.6.0 ZIP to a writable drive and keep `portable.flag` next to `Vialo.exe`. Settings, drafts, history and workspaces live in a separate `data/` folder. Keep notes in their own folder on the same drive. Workspace records follow drive-letter changes. Absolute paths in Markdown are unchanged.

Vialo prefers the system WebView2. For offline PCs without it, extract [Microsoft's x64 Fixed Version](https://developer.microsoft.com/microsoft-edge/webview2/) into `runtime/`. The host needs writable temporary storage. A crash can leave caches behind. Back up and retain `data/` and your notes when upgrading. Exit before safely ejecting. See the [portable guide](scripts/windows-portable/README.txt).

## Appearance and languages

![Six built-in Vialo themes](docs/screenshots/logo-theme.png)

- **Light** · Paper · Pure · Sage
- **Dark** · Dusk · Ocean · Ink

Choose a palette for each system appearance. Adjust the font, text size, line spacing, and column width, or use custom CSS. Interface zoom ranges from 80% to 150%.

Vialo includes English, Simplified Chinese, Traditional Chinese, Japanese, and Korean interfaces. You can also import a custom language pack.

---

## Development

Vialo uses Tauri 2 and Rust for the desktop shell, with React 19, TypeScript, Vite, and Zustand on the frontend. CodeMirror 6 powers the editor and markdown-it renders Markdown.

- **All platforms** · [Node.js](https://nodejs.org/) (`^20.19.0 || >=22.12.0`) and [stable Rust](https://rustup.rs/)
- **Windows** · WebView2 and MSVC Build Tools
- **macOS** · Xcode Command Line Tools

Run these commands from the repository root.

```bash
npm ci
npm run tauri dev
```

Run `npm run dev` for the frontend alone or `npm run tauri build` to build a desktop installer.

<details>
<summary>Project structure</summary>

| Path | Contents |
| --- | --- |
| [src/app/](src/app/) | Application startup and shell |
| [src/features/](src/features/) | Feature modules with their UI, logic and tests |
| [src/shared/ui/](src/shared/ui/) | Shared UI components |
| [src/features/editor/](src/features/editor/) | Editor and live rendering |
| [src/features/export/](src/features/export/) | Built-in exports and Pandoc conversion |
| [src/themes/](src/themes/) | Palette registry and styles |
| [src-tauri/src/](src-tauri/src/) | File operations, settings, and native integration |
| [website/](website/) | Website |

</details>

## Contributing

For substantial changes, open an [issue](https://github.com/Marimo-z/Vialo/issues) first. Run these checks before submitting a pull request.

```bash
npx tsc --noEmit
npm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## License

Vialo is licensed under the [MIT License](LICENSE).
