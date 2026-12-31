use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::files::{self, BytesDto, DirEntryDto, LineEnding, NoteDto};
use crate::resources::{write_bundle, Format, ImageEdit};
use crate::settings::{self, SessionPatch, Settings};
use crate::state::AppState;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedNote {
    pub path: String,
    pub root: String,
    pub root_changed: bool,
    pub text: String,
    pub line_ending: String,
    pub encoding: String,
    pub large: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedNote {
    pub path: String,
    pub root: String,
    pub root_changed: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub image_paths: Vec<String>,
}

fn file_path(file: FilePath) -> Result<PathBuf, String> {
    match file {
        FilePath::Path(path) => Ok(path),
        FilePath::Url(url) => url.to_file_path().map_err(|_| "bad-path".to_string()),
    }
}

/// Run a native file dialog without blocking the UI / async runtime.
/// `blocking_*` dialogs can freeze the webview on Windows after Cancel.
pub(crate) async fn await_dialog_path<F>(enqueue: F) -> Result<Option<PathBuf>, String>
where
    F: FnOnce(mpsc::Sender<Option<FilePath>>) + Send + 'static,
{
    let (tx, rx) = mpsc::channel();
    enqueue(tx);
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv())
        .await
        .map_err(|error| error.to_string())?
        .map_err(|_| "dialog".to_string())?;
    match picked {
        Some(file) => Ok(Some(file_path(file)?)),
        None => Ok(None),
    }
}

fn owning_root(state: &AppState, path: &Path) -> Result<Option<PathBuf>, String> {
    let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
    Ok(roots
        .iter()
        .filter(|root| path.starts_with(root))
        .max_by_key(|root| root.components().count())
        .cloned())
}

pub(crate) fn authorize(_app: &AppHandle, state: &AppState, root: &Path) -> Result<PathBuf, String> {
    let canonical = dunce::canonicalize(root).map_err(|error| error.to_string())?;
    if !canonical.is_dir() {
        return Err("not-folder".into());
    }
    {
        let mut roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        if !roots.iter().any(|item| item == &canonical) {
            roots.push(canonical.clone());
        }
    }
    Ok(canonical)
}

fn place_note(
    current: Option<&str>,
    app: &AppHandle,
    state: &AppState,
    path: &Path,
) -> Result<(PathBuf, PathBuf), String> {
    if let Some(active) = current.map(PathBuf::from) {
        let mut roots = state.roots.lock().map_err(|_| "lock")?;
        if roots.contains(&active) {
            if let Ok(file) = files::resolve_under_root(&active, path) {
                return Ok((file, active));
            }
            // Grant the selected file only. Its parent is not a new workspace.
            let parent = dunce::canonicalize(path.parent().ok_or("bad-path")?)
                .map_err(|e| e.to_string())?;
            let file = parent.join(path.file_name().ok_or("bad-path")?);
            if file.is_symlink() || file.is_dir() {
                return Err("bad-path".into());
            }
            if !roots.contains(&file) {
                roots.push(file.clone());
            }
            drop(roots);
            if file.is_file() {
                crate::watcher::watch_external(state, &file);
            }
            return Ok((file, active));
        }
    }
    let parent = path.parent().ok_or_else(|| "bad-path".to_string())?;
    let root = authorize(app, state, parent)?;
    let name = path.file_name().ok_or_else(|| "bad-path".to_string())?;
    Ok((root.join(name), root))
}

fn root_changed(current_root: Option<&str>, root: &Path) -> bool {
    match current_root {
        Some(current) if !current.is_empty() => !settings::paths_equal(current, root),
        _ => true,
    }
}

#[tauri::command]
pub async fn pick_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
) -> Result<Option<String>, String> {
    let picked = await_dialog_path({
        let app = app.clone();
        move |tx| {
            app.dialog().file().set_title(title).pick_folder(move |file| {
                let _ = tx.send(file);
            });
        }
    })
    .await?;
    let Some(path) = picked else {
        return Ok(None);
    };
    let root = authorize(&app, &state, &path)?;
    Ok(Some(files::path_string(&root)))
}

#[tauri::command]
pub fn open_known_root(
    app: AppHandle,
    state: State<AppState>,
    path: String,
) -> Result<String, String> {
    let candidate = PathBuf::from(&path);
    if !candidate.exists() {
        return Err("missing-folder".into());
    }
    let canonical = dunce::canonicalize(&candidate).map_err(|error| error.to_string())?;
    let settings = settings::load(&app)?;
    let already = state
        .roots
        .lock()
        .map_err(|_| "lock".to_string())?
        .iter()
        .any(|root| root == &canonical);
    if !already && !settings::is_known_root(&settings, &canonical) && !crate::spaces::pinned(&app,&canonical)? {
        return Err("unknown-root".into());
    }
    let root = authorize(&app, &state, &canonical)?;
    Ok(files::path_string(&root))
}

#[tauri::command]
pub async fn pick_markdown_file(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    current_root: Option<String>,
    preferred: Option<String>,
) -> Result<Option<OpenedNote>, String> {
    let directory = current_root
        .as_ref()
        .filter(|root| !root.is_empty())
        .map(PathBuf::from);
    let picked = await_dialog_path({
        let app = app.clone();
        move |tx| {
            let mut dialog = app
                .dialog()
                .file()
                .set_title(title)
                .add_filter("Markdown & Text", &["md", "markdown", "txt", "log", "json", "yaml", "yml", "ini"]);
            if let Some(root) = directory {
                dialog = dialog.set_directory(root);
            }
            dialog.pick_file(move |file| {
                let _ = tx.send(file);
            });
        }
    })
    .await?;
    let Some(picked) = picked else {
        return Ok(None);
    };
    let (path, root) = place_note(current_root.as_deref(), &app, &state, &picked)?;
    if !files::supported(&path) { return Err("unsupported-file".into()); }
    let note = files::read_with_encoding(&path, files::is_markdown(&path), preferred.as_deref(), None)?;
    Ok(Some(OpenedNote {
        path: files::path_string(&path),
        root_changed: root_changed(current_root.as_deref(), &root),
        root: files::path_string(&root),
        text: note.text,
        line_ending: note.line_ending,
        encoding: note.encoding,
        large: note.large,
    }))
}

/// Open a Markdown file passed by the OS (Open With / double-click).
#[tauri::command]
pub fn open_external_note(
    preferred: Option<String>,
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
    current_root: Option<String>,
) -> Result<OpenedNote, String> {
    let candidate = PathBuf::from(&path);
    if !candidate.exists() {
        return Err("missing-file".into());
    }
    if !files::supported(&candidate) {
        return Err("not-markdown".into());
    }
    let (path, root) = place_note(current_root.as_deref(), &app, &state, &candidate)?;
    if !files::supported(&path) { return Err("unsupported-file".into()); }
    let note = files::read_with_encoding(&path, files::is_markdown(&path), preferred.as_deref(), None)?;
    Ok(OpenedNote {
        path: files::path_string(&path),
        root_changed: root_changed(current_root.as_deref(), &root),
        root: files::path_string(&root),
        text: note.text,
        line_ending: note.line_ending,
        encoding: note.encoding,
        large: note.large,
    })
}

#[tauri::command]
pub fn list_dir(state: State<AppState>, path: String) -> Result<Vec<DirEntryDto>, String> {
    let directory = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&path))?
    };
    files::list_children(&directory)
}

#[tauri::command]
pub fn read_note(state: State<AppState>, path: String, preferred: Option<String>, forced: Option<String>) -> Result<NoteDto, String> {
    let file = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&path))?
    };
    if !files::supported(&file) { return Err("unsupported-file".into()); }
    files::read_with_encoding(&file, files::is_markdown(&file), preferred.as_deref(), forced.as_deref())
}

#[tauri::command]
pub fn write_note(
    app: AppHandle,
    expected: Option<String>,
    source_encoding: Option<String>,
    encoding: Option<String>,
    skip_history: Option<bool>,
    force_history: Option<bool>,
    state: State<AppState>,
    path: String,
    text: String,
    line_ending: String,
) -> Result<(), String> {
    crate::portable::check(Path::new(&path))?;
    let file = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&path))?
    };
    let _guard = crate::history::WRITE.lock().map_err(|_| "lock")?;
    if !files::editable(&file) { return Err("readonly".into()); }
    let encoded = files::encode_note(&text, LineEnding::parse(&line_ending), encoding.as_deref().unwrap_or("utf8"))?;
    if !files::is_markdown(&file) && encoded.len() > 30 * 1024 * 1024 { return Err("text-too-large".into()); }
    crate::history::protect(
        &app, &file, expected.as_deref(), skip_history.unwrap_or(false),
        text.trim().is_empty() || force_history.unwrap_or(false), source_encoding.as_deref().or(encoding.as_deref()),
    )?;
    files::atomic_write(&file, &encoded)
}

#[tauri::command]
pub fn create_entry(
    state: State<AppState>,
    parent: String,
    name: String,
    is_dir: bool,
    encoding: Option<String>,
) -> Result<String, String> {
    crate::portable::check(Path::new(&parent))?;
    files::validate_name(&name)?;
    let parent = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&parent))?
    };
    let file_name = if is_dir {
        name
    } else {
        files::ensure_markdown_name(&name)
    };
    let destination = parent.join(&file_name);
    if destination.exists() {
        return Err("exists".into());
    }
    let destination = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, &destination)?
    };
    if is_dir {
        fs::create_dir(&destination).map_err(|error| error.to_string())?;
    } else {
        files::atomic_write(&destination, &files::encode_note("", LineEnding::Lf, encoding.as_deref().unwrap_or("utf8"))?)?;
    }
    Ok(files::path_string(&destination))
}

#[tauri::command]
pub fn rename_path(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    new_name: String,
    destination_dir: Option<String>,
) -> Result<(String, bool), String> {
    crate::portable::check(Path::new(&path))?;
    files::validate_name(&new_name)?;
    let source = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&path))?
    };
    let image = files::is_image_path(&source) && source.is_file();
    if !source.is_dir() && !files::editable(&source) && !image { return Err("readonly".into()); }
    if source != Path::new(&path) || fs::symlink_metadata(&path).map_err(|_| "missing")?.is_symlink() {
        return Err("bad-path".into());
    }
    if source.is_dir() && owning_root(&state, &source)?.as_deref() == Some(source.as_path()) {
        return Err("bad-name".into());
    }
    let parent = source.parent().ok_or_else(|| "bad-path".to_string())?;
    let target_dir = if let Some(dir) = destination_dir {
        let resolved = {
            let roots = state.roots.lock().map_err(|_| "lock")?;
            files::resolve_allowed(&roots, Path::new(&dir))?
        };
        if resolved != Path::new(&dir) || !resolved.is_dir() || resolved.starts_with(&source)
            || owning_root(&state, &source)? != owning_root(&state, &resolved)? {
            return Err("outside".into());
        }
        resolved
    } else { parent.to_owned() };
    if image && !files::is_image_path(Path::new(&new_name)) { return Err("bad-name".into()); }
    let file_name = if source.is_dir() || image {
        new_name
    } else {
        if !files::is_markdown(&source) && !files::editable(Path::new(&new_name)) {
            format!("{new_name}.txt")
        } else { files::ensure_markdown_name(&new_name) }
    };
    let destination = target_dir.join(file_name);
    if fs::symlink_metadata(&destination).is_ok() {
        return Err("exists".into());
    }
    let destination = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, &destination)?
    };
    let _guard = crate::history::WRITE.lock().map_err(|_| "lock")?;
    if destination.parent() != Some(target_dir.as_path()) || fs::symlink_metadata(&destination).is_ok() {
        return Err("exists".into());
    }
    let pending = crate::history::rename_with_history(&app, &source, &destination)?;
    Ok((files::path_string(&destination), pending))
}

#[tauri::command]
pub fn delete_path(app: AppHandle, state: State<AppState>, path: String) -> Result<bool, String> {
    crate::portable::check(Path::new(&path))?;
    let target = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&path))?
    };
    if !target.is_dir() && !files::editable(&target) { return Err("readonly".into()); }
    if target.is_dir() && owning_root(&state, &target)?.as_deref() == Some(target.as_path()) {
        return Err("bad-name".into());
    }
    if target != Path::new(&path) || fs::symlink_metadata(&path).map_err(|e| e.to_string())?.is_symlink() {
        return Err("bad-path".into());
    }
    let _guard = crate::history::WRITE.lock().map_err(|_| "lock")?;
    crate::history::recycle_with_history(&app, &target)
}

#[tauri::command]
pub fn reveal_path(state: State<AppState>, path: String) -> Result<(), String> {
    let target = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&path))?
    };
    files::reveal_in_file_manager(&target)
}

#[tauri::command]
pub fn write_image(
    state: State<AppState>,
    note_path: String,
    bytes_b64: String,
    ext: String,
) -> Result<String, String> {
    let note = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, Path::new(&note_path))?
    };
    if !files::is_markdown(&note) { return Err("readonly".into()); }
    let bytes = files::decode_base64(&bytes_b64)?;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err("too-large".into());
    }
    let parent = note.parent().ok_or_else(|| "bad-path".to_string())?;
    let extension = files::clean_image_ext(&ext);
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let name = format!("img-{millis}.{extension}");
    let destination = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_allowed(&roots, &parent.join("assets").join(&name))?
    };
    files::atomic_write(&destination, &bytes)?;
    Ok(format!("assets/{name}"))
}

/// Canonicalize a local image and open it for the asset protocol so the webview can load it.
#[tauri::command]
pub fn preview_image(app: AppHandle, state: State<AppState>, path: String, external: bool) -> Result<(String, u64), String> {
    let file = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_image_file(&roots, Path::new(&path))?
    };
    let size = fs::metadata(&file).map_err(|e| e.to_string())?.len();
    if external {
        use tauri_plugin_opener::OpenerExt;
        app.opener().open_path(files::path_string(&file), None::<&str>).map_err(|e| e.to_string())?;
    } else {
        files::check_preview_size(&file, size)?;
        app.asset_protocol_scope().allow_file(&file).map_err(|e| e.to_string())?;
    }
    Ok((files::path_string(&file), size))
}

#[tauri::command]
pub fn expose_image(
    app: AppHandle,
    state: State<AppState>,
    path: String,
) -> Result<String, String> {
    let file = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_image_file(&roots, Path::new(&path))?
    };
    app.asset_protocol_scope()
        .allow_file(&file)
        .map_err(|error| error.to_string())?;
    Ok(files::path_string(&file))
}

#[tauri::command]
pub fn read_bytes(state: State<AppState>, path: String) -> Result<BytesDto, String> {
    let file = {
        let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
        files::resolve_image_file(&roots, Path::new(&path))
            .or_else(|_| files::resolve_allowed(&roots, Path::new(&path)))?
    };
    files::read_bytes_at(&file)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveNoteRequest {
    encoding: Option<String>,
    title: String,
    text: String,
    line_ending: String,
    suggested_name: String,
    current_root: Option<String>,
    note_path: Option<String>,
    images: Vec<ImageEdit>,
}

#[tauri::command]
pub async fn save_note_as(
    app: AppHandle,
    state: State<'_, AppState>,
    request: SaveNoteRequest,
) -> Result<Option<SavedNote>, String> {
    let SaveNoteRequest {
        encoding,
        title,
        text,
        line_ending,
        suggested_name,
        current_root,
        note_path,
        images,
    } = request;
    let file_name = if suggested_name.is_empty() {
        "untitled.md".into()
    } else {
        files::ensure_markdown_name(&suggested_name)
    };
    let directory = current_root
        .as_ref()
        .filter(|root| !root.is_empty())
        .map(PathBuf::from);
    let picked = await_dialog_path({
        let app = app.clone();
        move |tx| {
            let mut dialog = app
                .dialog()
                .file()
                .set_title(title);
            dialog = if file_name.to_ascii_lowercase().ends_with(".txt") {
                dialog.add_filter("TXT", &["txt"]).add_filter("Markdown", &["md", "markdown"])
            } else {
                dialog.add_filter("Markdown", &["md", "markdown"]).add_filter("TXT", &["txt"])
            }.set_file_name(file_name);
            if let Some(root) = directory {
                dialog = dialog.set_directory(root);
            }
            dialog.save_file(move |file| {
                let _ = tx.send(file);
            });
        }
    })
    .await?;
    let Some(picked) = picked else {
        return Ok(None);
    };
    let picked = if files::editable(&picked) {
        picked
    } else {
        let name = picked
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("untitled.md");
        picked.with_file_name(files::ensure_markdown_name(name))
    };
    crate::portable::check(&picked)?;
    // Choosing an output folder must not broaden the sandbox used to read source images.
    let roots = state.roots.lock().map_err(|_| "lock")?.clone();
    let (path, root) = place_note(current_root.as_deref(), &app, &state, &picked)?;
    let _guard = crate::history::WRITE.lock().map_err(|_| "lock")?;
    if !files::editable(&path) { return Err("readonly".into()); }
    if text.contains('\0') { return Err("binary-file".into()); }
    if note_path.as_deref().is_some_and(|src| settings::paths_equal(src, &path))
        && path.exists() && files::read_note_at(&path)?.encoding != encoding.as_deref().unwrap_or("utf8") {
        return Err("external-conflict".into());
    }
    if !files::is_markdown(&path) && files::encode_newlines(&text, LineEnding::parse(&line_ending)).len() > 30 * 1024 * 1024 { return Err("text-too-large".into()); }
    crate::history::protect(&app, &path, None, false, true, None)?;
    let images = if files::is_markdown(&path) { images } else { vec![] };
    let image_paths = write_bundle(
        &roots,
        note_path.as_deref().map(Path::new),
        &path,
        &text,
        &images,
        Format::Note(LineEnding::parse(&line_ending), encoding.as_deref().unwrap_or("utf8")),
    )?;
    if !path.starts_with(&root) {
        crate::watcher::watch_external(&state, &path);
    }
    Ok(Some(SavedNote {
        image_paths,
        path: files::path_string(&path),
        root_changed: root_changed(current_root.as_deref(), &root),
        root: files::path_string(&root),
    }))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    path: String,
    reveal_failed: bool,
}

// Only use the destination returned by the native save dialog after the write
// succeeds. Exporting must not grant workspace access to its parent folder.
pub(crate) fn finish_export(app: &AppHandle, path: &Path, reveal: &str) -> ExportResult {
    use tauri_plugin_opener::OpenerExt;
    let failed = match reveal {
        "folder" => files::reveal_in_file_manager(path).is_err(),
        "file" => app.opener().open_path(files::path_string(path), None::<&str>).is_err(),
        _ => false,
    };
    ExportResult {
        path: files::path_string(path),
        reveal_failed: failed,
    }
}

#[tauri::command]
pub async fn export_html(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    html: String,
    suggested_name: String,
    note_path: Option<String>,
    images: Vec<ImageEdit>,
    reveal: String,
) -> Result<Option<ExportResult>, String> {
    let name = if suggested_name.to_ascii_lowercase().ends_with(".html") {
        suggested_name
    } else {
        format!("{suggested_name}.html")
    };
    let destination = await_dialog_path({
        let app = app.clone();
        move |tx| {
            app.dialog()
                .file()
                .set_title(title)
                .add_filter("HTML", &["html"])
                .set_file_name(name)
                .save_file(move |file| {
                    let _ = tx.send(file);
                });
        }
    })
    .await?;
    let Some(destination) = destination else {
        return Ok(None);
    };
    if !destination.extension().is_some_and(|e| e.eq_ignore_ascii_case("html")) { return Err("Expected .html".into()); }
    let roots = state.roots.lock().map_err(|_| "lock")?.clone();
    write_bundle(
        &roots,
        note_path.as_deref().map(Path::new),
        &destination,
        &html,
        &images,
        Format::Html,
    )?;
    Ok(Some(finish_export(&app, &destination, &reveal)))
}

#[tauri::command]
pub fn search_notes(
    state: State<AppState>,
    root: String,
    query: String,
    options: Option<files::SearchOptions>,
) -> Result<Vec<files::SearchHit>, String> {
    use std::sync::atomic::Ordering;

    let roots = state.roots.lock().map_err(|_| "lock".to_string())?;
    let path = files::resolve_allowed(&roots, Path::new(&root))?;
    if !path.is_dir() {
        return Err("not-folder".into());
    }
    let generation = state.search_generation.fetch_add(1, Ordering::SeqCst) + 1;
    let path = path.clone();
    drop(roots);
    files::search_with_options(&path, &query, 200, options.unwrap_or_default(), || {
        state.search_generation.load(Ordering::SeqCst) == generation
    })
}

#[tauri::command]
pub fn load_settings(app: AppHandle) -> Result<Settings, String> {
    settings::load(&app)
}

#[tauri::command]
pub fn save_session(app: AppHandle, patch: SessionPatch) -> Result<(), String> {
    settings::save_session(&app, patch).map(|_| ())
}

#[tauri::command]
pub fn load_ai_config(app: AppHandle) -> Result<crate::ai_config::AiConfig, String> {
    crate::ai_config::load(&app)
}

#[tauri::command]
pub fn save_ai_config(app: AppHandle, config: crate::ai_config::AiConfig) -> Result<(), String> {
    crate::ai_config::store(&app, &config)
}

#[tauri::command]
pub async fn ai_chat_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    request: crate::ai_chat::AiChatRequest,
) -> Result<u64, String> {
    crate::ai_chat::chat_stream(app, state, request).await
}

#[tauri::command]
pub fn ai_cancel(state: State<'_, AppState>, request_id: u64) -> Result<(), String> {
    crate::ai_chat::cancel(&state, request_id)
}

#[tauri::command]
pub fn clear_recent_roots(app: AppHandle) -> Result<(), String> {
    settings::clear_recent_roots(&app).map(|_| ())
}

#[tauri::command]
pub fn open_themes_folder(app: AppHandle) -> Result<(), String> {
    settings::open_themes_folder(&app)
}

#[tauri::command]
pub fn read_custom_theme(app: AppHandle) -> Result<String, String> {
    settings::read_custom_theme(&app)
}

#[cfg(test)]
mod tests {
    use super::SaveNoteRequest;

    #[test]
    fn save_as_accepts_editor_request_with_image_offsets() {
        let request: SaveNoteRequest = serde_json::from_value(serde_json::json!({
            "title": "Save As",
            "text": "![a](plot.png)",
            "lineEnding": "crlf",
            "suggestedName": "n.md",
            "currentRoot": null,
            "notePath": "C:/old/n.md",
            "images": [{"from": 5, "to": 13, "source": "plot.png"}]
        }))
        .unwrap();
        assert_eq!(request.note_path.as_deref(), Some("C:/old/n.md"));
        assert_eq!(request.line_ending, "crlf");
        assert_eq!(request.images.len(), 1);
    }
}
