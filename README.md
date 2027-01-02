<p align="center">
  <img src="src/assets/brand/vialo-icon.svg" alt="Vialo" width="88" />
</p>

<h1 align="center">Vialo</h1>

<p align="center">
  Vialo is a lightweight Markdown editor for writing, note-taking, and technical documentation.
</p>

<p align="center">
  <img alt="Latest release" src="https://img.shields.io/github/v/release/Marimo-z/Vialo?color=222222" />
  <img alt="Windows / macOS" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2c2c2c" />
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-404040" />
  <img alt="GitHub Stars" src="https://img.shields.io/github/stars/Marimo-z/Vialo?style=flat&amp;logo=github&amp;color=e3b341" />
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<p align="center">
  <a href="https://vialo.marimo.top/en/">Website</a> ·
  <a href="#installation">Download</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/Marimo-z/Vialo/issues">Issues</a> ·
  <a href="#features">Features</a> ·
  <a href="#development">Development</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/product-dark.png" />
  <img alt="Vialo Markdown editor" src="docs/screenshots/product-light.png" />
</picture>

## Installation

| Platform | Version | Download |
| --- | --- | --- |
| Windows x64 | 1.8.0 | [Installer (.exe)](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-setup.exe) · [Portable (.zip)](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-portable.zip) |
| macOS · Apple Silicon / Intel | 1.6.0 | [Universal disk image (.dmg)](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal.dmg) |

[SHA-256 checksums](CHANGELOG.md#downloads) · [All releases](https://github.com/Marimo-z/Vialo/releases)

- **Windows installer** — Run the EXE and follow the setup instructions.
- **Windows portable edition** — Extract the ZIP archive and run `Vialo.exe`.
- **macOS** — Open the DMG and drag Vialo into Applications.

> [!IMPORTANT]
> Apple has not notarized this build. If macOS blocks it, verify the [installer checksum](CHANGELOG.md#downloads) first. If you trust the source, find Vialo under **System Settings → Privacy & Security** and choose **Open Anyway**.

**Updates** — The revised Windows x64 installer for 1.7.0 lets you choose **Update now** or **Open GitHub** when a newer version is available. After the download and signature check, confirm installation to update and restart Vialo. If you have the original 1.7.0 build, run the 1.8.0 installer manually once. For Windows portable and macOS, download updates from [GitHub Releases](https://github.com/Marimo-z/Vialo/releases).

### Windows portable edition

The portable edition runs from a local or removable drive without installation. Extract the entire ZIP archive to a writable folder. Keep `portable.flag` beside `Vialo.exe`. Without this file, Vialo uses the standard profile for the current Windows account.

| Item | Details |
| --- | --- |
| Application data | Vialo stores settings, workspace records, drafts, and version history in `data/` alongside the executable. It does not import settings from the installed edition on first launch. |
| Documents and attachments | Keep documents and images in a separate folder on the same drive. Use relative paths for attachments. Workspace records adjust to drive letter changes, but absolute paths in documents remain unchanged. |
| Upgrades | Quit Vialo and back up `data/`, documents, and attachments before replacing the program files. Keep `portable.flag`, `data/`, and any existing `runtime/` folder. |

<details>
<summary>WebView2 requirements and removable drives</summary>

Vialo uses the system Microsoft Edge WebView2 Runtime when available. For offline computers without WebView2, download the [x64 Fixed Version Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) in advance. Extract the full package into `runtime/` and confirm that `runtime/msedgewebview2.exe` exists.

WebView2 caches and offline runtime components require writable temporary storage on the host computer. Some files may remain after an unexpected shutdown. Quit Vialo before ejecting a removable drive.

See the [portable edition guide](scripts/windows-portable/README.txt) for details.

</details>

## Features

| Feature | Description |
| --- | --- |
| Markdown editing | Switch between live preview, source mode, and a split view with synchronized scrolling. |
| Long-form writing | Navigate sections with the outline, track word counts, and use focus or typewriter mode. |
| Workspace management | Pin folders, edit documents in tabs, and switch workspaces. Review affected Markdown links before updating them when moving or renaming files. |
| Full-text search | Search unsaved changes alongside saved files. Limit results to a folder, match case, or use regular expressions. |
| Linked notes | Organize documents with YAML front matter and tags. Follow backlinks and use path completion for relative links. |
| Tables and images | Paste Markdown tables or Excel ranges as editable tables with line breaks and quotes preserved. Drag images into a document and reference them with relative paths. |
| Technical writing | Create task lists, syntax-highlighted code blocks, KaTeX equations, and Mermaid diagrams. |

Click the marker beside a paragraph or heading to switch between body text and heading levels 1–6. Default shortcuts include `Ctrl+G` to go to a line, `Ctrl+Shift+L` to switch workspaces, and `Ctrl+Shift+E` to export.

### Write side by side (Windows 1.8.0)

Open a draft and drag a reference file from the file tree onto the left half of the document. Click the lock in the left pane to keep the reference read-only while you write on the right. Drop a file on a tab bar to open it in that pane.

- Press `Ctrl+Alt+L` to choose a layout with up to four panes. Drag a divider to resize panes or double-click it to reset the split.
- Use `F6` or `Shift+F6` to switch panes and `Ctrl+Alt+M` to maximize or restore the active pane.
- Choose an open document in an empty pane to read two sections at once. Both views share edits and undo history. Closing or moving the last tab removes its pane.
- To stop restoring layouts per workspace, change the setting in Preferences → General.

### Version history and file conflicts

- **Automatic restore points** — Regular saves create at most one restore point per document every five minutes.
- **Named versions** — Capture the current document, including unsaved edits. Automatic cleanup preserves named versions.
- **Comparison and recovery** — Compare a previous version with the current document or restore it as a separate draft.
- **External changes** — If another application modifies an open file, review the differences before keeping your edits, saving a copy, or reloading from disk.

### Spell checking and AI writing assistance

English spell checking is off by default. Choose **Smart check** or an installed English dictionary from the status bar. Right-click an underlined word to replace it, ignore one or all occurrences in the document, or add it to your personal dictionary. Manage saved words in **Preferences → Editor**.

Configure a model in **Preferences → AI Settings** to translate selected text, review suggested revisions by paragraph, or reference multiple documents. You can review and edit excerpts before sending a request.

### Export and print

Choose **File → Export** to export the current document, including unsaved edits.

| Format | Options |
| --- | --- |
| PDF | Preview pages and adjust paper size, margins, headers, footers, fonts, and line spacing for the current export. |
| HTML | Include or omit styles. Embed local images in the page or copy them to a separate asset folder. |
| PNG | Save the document as one image by default or split it into numbered pages. |

Set defaults in **Preferences → Export**. Choose **File → Print** to open the system print dialog.

<details>
<summary>Additional export formats with Pandoc</summary>

Pandoc supports nine additional formats including Word, ODT, RTF, EPUB, LaTeX, MediaWiki, reStructuredText, Textile, and OPML.

Use **Preferences → Export → General** to detect Pandoc or select its executable manually. On Windows x64, Vialo can also download and verify the [official Pandoc package](https://github.com/jgm/pandoc/releases/tag/3.8.3). The portable edition stores Pandoc in `data/tools/pandoc/`.

Conversion runs locally. Support for equations, diagrams, and images varies by format. Review the output before sharing and include any generated asset folder.

</details>

## Data storage and privacy

Editing, full-text search, and version recovery run locally. Drafts and previous versions may contain entire documents. Protect these files when backing up or transferring application data.

AI requests include your instructions, selected text, and attached excerpts. Vialo sends them to the provider you configure. The installed edition stores API keys in the operating system’s credential manager. The Windows portable edition keeps keys in memory only for the current session.

## Appearance and languages

![Vialo themes](docs/screenshots/logo-theme.png)

Vialo includes three light themes (Paper, Pure, Sage) and three dark themes (Dusk, Ocean, Ink). Select a theme for each appearance and switch automatically with the system.

In **Preferences → Appearance**, select a system font, import a TTF or OTF file, or adjust text size, line spacing, and column width. Vialo supports custom CSS and interface scaling from 80% to 150%.

The interface is available in English, Simplified Chinese, Traditional Chinese, Japanese, and Korean. You can also import custom language packs.

---

## Development

Vialo uses Tauri 2 and Rust for the desktop shell, with React 19, TypeScript, Vite, and Zustand on the frontend. CodeMirror 6 powers the editor and markdown-it renders Markdown.

### Prerequisites

- **All platforms** · [Node.js](https://nodejs.org/) (`^20.19.0 || >=22.12.0`) and [stable Rust](https://rustup.rs/)
- **Windows** · WebView2 and MSVC Build Tools
- **macOS** · Xcode Command Line Tools

### Development server and builds

Install dependencies and start the desktop application from the repository root.

```bash
npm ci
npm run tauri dev
```

Run `npm run dev` for the frontend alone or `npm run tauri build` to build a desktop installer.

<details>
<summary>Publishing Windows x64 in-app updates</summary>

1. After bumping the version, run `npm run tauri -- build --bundles nsis` on Windows x64. Complete any Windows code signing before the next step.
2. Run `npm run update:windows` to sign and verify the update. Back up `~/.tauri/vialo/updater.key` and `updater.key.pub` securely. Never commit or upload the private key. To use a different location, set `TAURI_SIGNING_PRIVATE_KEY_PATH` and keep the matching public key beside it with the additional `.pub` suffix.
3. After verification, upload both `latest.json` and the exact signed `Vialo_<version>_x64-setup.exe` from `src-tauri/target/release/bundle/nsis/` to GitHub Release `v<version>`. Sign again if the installer changes.

</details>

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

## GitHub star history

<a href="https://www.star-history.com/#Marimo-z/Vialo&amp;Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Marimo-z/Vialo&amp;type=Date&amp;theme=dark" />
    <img alt="GitHub stars over time for Vialo" src="https://api.star-history.com/svg?repos=Marimo-z/Vialo&amp;type=Date" width="100%" />
  </picture>
</a>

## License

Vialo is licensed under the [MIT License](LICENSE).
