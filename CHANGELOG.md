# Changelog

<p align="center">
  <strong>English</strong> · <a href="CHANGELOG.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

[Back to README](README.md) · [Downloads and checksums](#downloads)

<a id="v180"></a>
## Vialo 1.8.0 · Windows x64

- Edit documents side by side in up to four panes. Each pane has its own tabs and read-only toggle. Vialo remembers the layout for each workspace by default.
- Drop a file or tab onto a document to split the view, or onto the tab bar to open it there. Views of the same document share edits and undo history while scrolling independently.
- Sidebar, layout and AI controls stay in place in read-only mode and move to the tab bar when the toolbar is hidden.
- Improved pasting tables from web pages, shortcut settings and tooltips. Added a full-screen button and fixed relative image paths and theme-aware images in Markdown tables.

[Windows SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-SHA256SUMS.txt)

<a id="v170"></a>
## Vialo 1.7.0 · Windows x64

- The Windows x64 installer now supports in-app updates. After the download and signature check, confirm installation to update and restart Vialo. GitHub downloads remain available. If you installed the original 1.7.0 build, run the revised installer manually once.
- Use the View menu or command palette to toggle full screen (F11) or open developer tools in a separate window (Shift+F12).
- Ctrl+Shift+E opens File → Export. Added long and paginated PNG, separate HTML choices and per-format preferences.
- Added nine Pandoc formats with automatic detection, manual selection and on-demand download on Windows x64.
- Customize shortcuts, startup and window behavior. Back up and restore preferences.
- Navigate the outline with arrow keys. Clear the search query and folder independently and get feedback on invalid regular expressions.
- Fixed layout shifts when selecting across headings and paragraphs, leaving quotes and alerts, and moving through blank code lines.
- Paste Markdown and Excel tables as editable data, preserving line breaks and quotes in cells.

[Windows SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.7.0/Vialo_1.7.0_x64-SHA256SUMS.txt)

<a id="v160"></a>
## Vialo 1.6.0 · Windows x64 / macOS Universal

- Drag a file, image or folder into another folder in the same workspace. Before moving or renaming, review affected Markdown links and choose to update them, keep them unchanged or cancel. Dropping an image into the editor still inserts it.
- Copy links relative to the active Markdown document from the tree or tabs, close tabs to the left and find images in Quick Open when visible in the tree.
- Switch pinned workspaces with Ctrl/Cmd + Shift + L and go to a line with Ctrl/Cmd + G. Aligned HTML source padding with code blocks, serialized workspace writes and improved draft recovery after deletion.
- Restore the active note first, open other saved tabs on demand, and remember expanded folders and tree position. Locate offline workspaces from the switcher.
- Load history lists in batches and protect checkpoints with independent temporary files.
- Pin folders and switch workspaces from the sidebar. Keep tabs, reading positions and drafts per workspace. External files open in the current workspace.
- Use the file menu to view backlinks on demand. Tags stay in Markdown and legacy favorites remain accessible in the folder menu.
- Move files and folders to the system trash only. Review local snapshots and restore history as a draft from Preferences → Files.
- Windows portable mode isolates profiles and instances, follows USB drive-letter changes and supports an optional offline WebView2 runtime. AI keys last for the session. Temporary caches are cleaned up on normal exit.
- Stabilized the editor scrollbar. Long tables scroll with the document and wide tables still scroll horizontally.
- Simplified file context menus, refined the backlinks panel and aligned shortcuts across menus with arrow-key navigation.

[macOS DMG](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal.dmg) · [macOS SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal-SHA256SUMS.txt) · [Windows SHA-256](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-SHA256SUMS.txt)

<a id="v150"></a>

## Vialo 1.5.0 · Windows x64 / macOS Universal

- Fixed an issue on macOS that could generate blank PDF pages indefinitely. PDF previews now fill the available page area.
- Preview PDFs separately from system printing. Adjust paper, margins, headers, footers and typography before saving. Fix dark page edges and incorrect warnings when exporting outside the workspace.
- Use square table borders, repeat headers across pages and group wide Markdown tables by columns with a shared first column. Wrap long code lines while preserving indentation and highlighting.
- Choose system fonts or import TTF and OTF files. Improve font search and scrollbar dragging.
- Change heading levels using line markers. Preserve supported structure on rich paste. Improve code indentation, language detection and syntax highlighting.

- Expand Replace from the Find bar, or press Ctrl+H on Windows or Option+Command+F on macOS. Search highlights follow the current palette. Undo Replace All in a single step.
- Improve two-way scrolling in split preview for documents with images and tables.
- Fade between themes unless reduced motion is enabled. Desktop and installer icons now use grayscale, while in-app icons retain their theme colors.
- Browse neighboring images with the arrow keys or toolbar buttons. The preview reuses its tab. Copy workspace-relative paths from the file pane, tab menu or image preview.
- Keep the sidebar and AI switches in the tab strip. Narrow windows use one panel at a time and a more compact status bar. The editor leaves less empty space below the last line.
- Select the filename without the extension when renaming. Keep unsaved edits as drafts when deleting files or folders. Reopen recently closed files with Ctrl+Shift+T or Shift+Command+T.
- Reduce repeated file sorting and skip Markdown decoration scans in large plain paragraphs until a structural edit.
- Preview PNG, JPG, JPEG, WebP, GIF, SVG and BMP files from the sidebar or double-click local images in a note. Zoom, pan, copy or drag a file into a saved Markdown note to insert a link. Hide images under Image preferences.

- Markdown remains the default. Right-click an empty area in the file pane to create a note, TXT file or folder. The tree, list and tabs use a shared document outline with different symbols for each format.
- Edit TXT without Markdown rendering or automatic list continuation. Use undo, find, history, draft recovery and workspace search. Save a copy as Markdown or TXT without converting the text.
- Preserve the original encoding and line endings across 12 encodings. Choose a default for new files and a fallback in File preferences. Preview legacy text before opening and use the status bar to reopen or convert a file. If a character cannot be saved, autosave pauses for that document and you can save a UTF-8 copy.
- Open LOG, JSON, YAML, YML and INI manually as read-only snapshots. They stay out of the file tree, workspace search and session restore. New text formats prompt above 10 MiB and are limited to 30 MiB.

| Release | Published (UTC) | Highlights |
| --- | --- | --- |
| [1.8.0](#v180) | 2027-01-02 | Multi-pane editing, independent locks, drag to split and table improvements |
| [1.7.0](#v170) | 2027-01-01 | Export options, custom shortcuts, table paste and selection fixes |
| [1.6.0](#v160) | 2026-12-30 | Independent workspaces, drag-and-drop moves, link updates and USB mode |
| [1.5.0](#v150) | 2026-12-29 | PDF preview, custom fonts, structured paste and code editing |
| [1.4.0](#v140) | 2026-12-26 | Version comparison, English spelling and table editing |
| [1.3.0](#v130) | 2026-12-21 | Translation, navigation and conflict review |
| [1.2.0](#v120) | 2026-12-18 | Palettes, linked notes and local history |
| [1.1.0](#v110) | 2026-12-17 | AI tools, Markdown guide and safer exits |
| [1.0.0](#v100) | 2026-12-10 | First stable release |

Dates refer to the original GitHub releases. Each section includes subsequent builds published under the same version number.

<a id="v140"></a>

## Vialo 1.4.0 · Windows x64 / macOS Universal

**Windows and macOS rebuild · 2026-12-27**　The toolbar now includes Undo and Redo. On Mac, press ⌘Z to undo and ⇧⌘Z to redo. On Windows, press Ctrl+Shift+Z to redo. Enter steps out of nested lists one level at a time. Backspace clears an empty item in one step. Editing or pasting tables preserves list and quote nesting. If you already use 1.4.0, download the updated DMG, Windows installer or portable ZIP. [Build source](https://github.com/Marimo-z/Vialo/commit/0c326ebf5117cbf9d92e956deda9398b69fb3407)

- **Local history**. Name important versions and compare changes line by line. Vialo groups automatic restore points and lets you retry history migration after renaming a file.
- **Live editing**. Table cells handle wrapping, pasting and saving more reliably. Lists align more consistently, selections near images stay stable, and the context menu offers more copy formats.
- **English spelling**. Check prose with native dictionaries and switch dictionaries from the status bar or preferences.
- **Interface and security**. The welcome screen and preferences are simpler. This release tightens HTML filtering and local image access and updates dependencies.

On Windows x64, run the EXE installer or extract the ZIP and launch `Vialo.exe`. The no-install build requires WebView2 and keeps settings and history in your Windows user profile.

[Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.4.0) · [Compare](https://github.com/Marimo-z/Vialo/compare/v1.3.0...v1.4.0)

<a id="v130"></a>

## Vialo 1.3.0 · Windows x64 / macOS Universal

**macOS 1.3.0 rebuild** — Fixed overlapping lines in paragraphs following horizontal rules or HTML blocks.

- Translate a selection in a floating card using your configured AI model. Set a default target language or change it for one translation.
- **Windows and macOS rebuild** — Improved drag selection, HTML and image editing, and scroll stability when switching previews. Updated the five alert icons and reorganized preferences.
- English spell checking is off by default. Enable it from the status bar or preferences. Right-click a marked word to correct it, ignore it or add it to your personal dictionary.
- Navigate between editing positions with Alt + Left / Right and reveal the active note in the file tree. The file tree can follow the active document automatically.
- Drop notes, folders or images into Vialo. Search by folder, case or regular expression, including unsaved edits.
- Compare external changes with your draft before keeping, saving as a copy or reloading.
- Adjust interface zoom from 80% to 150%, customize language packs and identify saved API keys by masked previews.

[Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.3.0) · [Compare](https://github.com/Marimo-z/Vialo/compare/v1.2.0...v1.3.0)

<a id="v120"></a>

## Vialo 1.2.0 · Windows x64 / macOS Universal

### Initial release

- Choose from six light and dark palettes. The app and installers share a refreshed icon. The app also has a new launch animation. AI settings moved to the panel’s More menu.
- Search highlights matches in snippets and the editor. Heading spacing is consistent. Click a table cell twice to edit its Markdown. Wide tables scroll horizontally in HTML exports.

### Updated builds

Both installers were rebuilt from [`1b29b79`](https://github.com/Marimo-z/Vialo/commit/1b29b79). If you downloaded 1.2.0 earlier, use the checksums below to identify the refreshed installers.

- Complete Markdown links, update references, save favorites per workspace, edit properties, navigate tags and inspect highlighted backlinks. Search results update as you type.
- Compare local snapshots, restore a draft and preview history cleanup before applying a retention policy. Tabs track save status independently. External file synchronization is more reliable.
- Review excerpts from multiple notes before sending them to AI. Reference conflicts, cancellation, empty selections, retries and polishing have clearer controls. Translation accepts a custom target language.
- Large documents defer parsing. Editing handles IME composition, mixed Markdown and escaped table cells more reliably. Image resolution avoids duplicate work. PDF output and export fallback notices were improved.
- Menus, dialogs, icons and tab actions now follow consistent patterns. Workspace, history and writing tools gained translations in all five languages. The bilingual site now shows localized previews.

[Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.2.0) · [Compare](https://github.com/Marimo-z/Vialo/compare/v1.1.0...v1.2.0)

<a id="v110"></a>

## Vialo 1.1.0 · Windows x64 / macOS Universal

- Summarize, suggest titles, check logic and generate outlines. Review diffs and apply inline edits with chapter context. AI settings, source tracking and cancellation were improved.
- Press F1 for the Markdown guide and practice document. Heading markers remain visible until you leave the line. Formatting shortcuts, read-only protection and table actions were refined.
- Split panes scroll together in either direction. Outline navigation and the back-to-top button were improved. Incremental preview updates and fewer text copies speed up editing and search.
- Drag tabs to reorder them, reopen closed files and pin the window. Closing and quitting share save-all and discard-all prompts. Edits made during a save are preserved.
- Sidebar, find, toolbar and tooltip refinements accompany five-language translations, the MIT license, screenshots and installation guides.

[Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.1.0) · [Compare](https://github.com/Marimo-z/Vialo/compare/v1.0.0...v1.1.0)

<a id="v100"></a>

## Vialo 1.0.0 · Windows x64 / macOS Universal

- Work with local folders, a file tree, tabs, an outline and full-text search. Live preview reveals syntax around the caret. Focus, typewriter and read-only modes are included.
- Format headings, lists, tables, code, KaTeX math, Mermaid diagrams and GitHub alerts. Export HTML or save a PDF through the system print dialog.
- Autosave, separate recovery drafts, update checks and optional streaming AI polishing are included. Open Markdown files directly from the operating system.
- Light, dark and system appearance modes support five interface languages. The Windows installer includes a language selector. The Mac build supports Apple Silicon and Intel.
- Follow-up builds fixed unintended workspace closures on macOS and refined the About dialog, project links, toolbar and folder actions. The bilingual website and Mac launch instructions were added.

[Release](https://github.com/Marimo-z/Vialo/releases/tag/v1.0.0)

<a id="downloads"></a>

## Downloads and checksums

These checksums refer to the current GitHub assets. Mac builds are ad-hoc signed and have not been notarized by Apple. Match the full filename before verifying.

| Installer | SHA-256 |
| --- | --- |
| [Vialo_1.8.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-setup.exe) | `051c3ab30a9842004af2a8238011301135b1d954fa6b7324cdb37c6558981e4a` |
| [Vialo_1.8.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.8.0/Vialo_1.8.0_x64-portable.zip) | `585c4fdd6fda0ec4161699680f150a3e8534a09091b983b1b08a4ea68e23e8d4` |
| [Vialo_1.7.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.7.0/Vialo_1.7.0_x64-setup.exe) | `50d3af414bd073872cd6cce3aa5b523c82c14b5678c0b274efe7252e9cdc049b` |
| [Vialo_1.7.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.7.0/Vialo_1.7.0_x64-portable.zip) | `10e88014d8df984ed638788d0f38dc525f529dfe0d8b41b0f54a02cf8e1fe053` |
| [Vialo_1.6.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_universal.dmg) | `c1e55569025b0b2c51dcccfc79524e7e51f74fb549d330ac1865554b94af97a1` |
| [Vialo_1.6.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-setup.exe) | `69c43dcaa96d272d010f17596878390ba752b3f939f454dc926aff343a7aedb6` |
| [Vialo_1.6.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.6.0/Vialo_1.6.0_x64-portable.zip) | `ca60c9c3735b0fc8b915b4e07f438b11e10cfe25bbd57f81e89d1435a139102b` |
| [Vialo_1.5.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_universal.dmg) | `2633decbb173fa5a5be16e43f3564b48b8a43fc7cbc907dda88ce40388f66c53` |
| [Vialo_1.5.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_x64-setup.exe) | `de3b3474f872706ec3a149dd4b6d34fd35541ad32d3dfce8031b9b6c01686c94` |
| [Vialo_1.5.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.5.0/Vialo_1.5.0_x64-portable.zip) | `5a1ac753f1ba3db8f75f677da2135e4f75940ddd17ef54f7372b11fa2a967721` |
| [Vialo_1.4.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.4.0/Vialo_1.4.0_universal.dmg) | `56a82d17e32b50e3dc7a9c3261e4d3ddba07ad86d9c6dba9853fd72467d328c1` |
| [Vialo_1.4.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.4.0/Vialo_1.4.0_x64-setup.exe) | `3095917faa663627be0e09e088626378b373f5a979072f7e6e78d65ad5028f14` |
| [Vialo_1.4.0_x64-portable.zip](https://github.com/Marimo-z/Vialo/releases/download/v1.4.0/Vialo_1.4.0_x64-portable.zip) | `4ceeb9f0f41d189f672a24b9ba0317f0d19fa81f6ab0c6cea086c69879f9ec48` |
| [Vialo_1.3.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_universal.dmg) | `efdcdefdaa2e413da67f34aea1fd8537cc55e32b221fde53a9f679df78f92872` |
| [Vialo_1.3.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.3.0/Vialo_1.3.0_x64-setup.exe) | `ac505d36db350c575f86e1ae95ca588accb775a15d962c032ad5ceaa543c3295` |
| [Vialo_1.2.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_universal.dmg) | `973a6a706dde3412e22ce562a4a9b232f309639a734d3ac2a74161eec5827f70` |
| [Vialo_1.2.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_x64-setup.exe) | `2dc32e5d360ab519f0f4167bc377d3635d8ea495ffc43ef54ea1e00e2dc31f50` |
| [Vialo_1.2.0_x64_en-US.msi](https://github.com/Marimo-z/Vialo/releases/download/v1.2.0/Vialo_1.2.0_x64_en-US.msi) | `2ba804909c9f56877efdeb808c0ad423d3d6bcbe1246ca25b6d721bf6e3361d1` |
| [Vialo_1.1.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_universal.dmg) | `b7739a77d329ce21cb1a6c7d4c9dcc091f5373516a7c94bef1eec2f22b78fc08` |
| [Vialo_1.1.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_x64-setup.exe) | `cfcd7e0c90ededc94f86647c3187e2b9ff9f1098baa2c34969a7e9d542b8c2a8` |
| [Vialo_1.1.0_x64_en-US.msi](https://github.com/Marimo-z/Vialo/releases/download/v1.1.0/Vialo_1.1.0_x64_en-US.msi) | `4eb8ca2f83add2493762ded6232e231d8dd9fdec7e631b296640f7a6ab516dce` |
| [Vialo_1.0.0_universal.dmg](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_universal.dmg) | `a6e8127e4f1332414f41f7cf12a15feaf722bf43b5993ecb1d0d2f271b0a9ac8` |
| [Vialo_1.0.0_x64-setup.exe](https://github.com/Marimo-z/Vialo/releases/download/v1.0.0/Vialo_1.0.0_x64-setup.exe) | `87d9cc0bb35b7c164e482289fb1ee57ce60eab9bce9068fc6c0d95ba68aae348` |
