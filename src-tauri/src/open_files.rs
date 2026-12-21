use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, Url};

use crate::files;

#[derive(Default)]
pub struct PendingOpenFiles(pub Mutex<Vec<String>>);

pub fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| {
            let lower = ext.to_ascii_lowercase();
            lower == "md" || lower == "markdown"
        })
        .unwrap_or(false)
}

#[derive(Default)]
pub struct PendingDrop(Mutex<Vec<PathBuf>>);

pub fn handle_drop(window: &tauri::Window, event: &tauri::WindowEvent) {
    use tauri::{DragDropEvent, WindowEvent};
    let phase = match event {
        WindowEvent::DragDrop(DragDropEvent::Enter { .. }) => "enter",
        WindowEvent::DragDrop(DragDropEvent::Leave) => "leave",
        WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
            if let Ok(mut pending) = window.state::<PendingDrop>().0.lock() {
                pending.clone_from(paths);
            }
            "drop"
        }
        _ => return,
    };
    let _ = window.emit("workspace-drop", phase);
}

#[derive(Default, serde::Serialize)]
pub struct DroppedItems {
    folder: Option<String>,
    notes: Vec<String>,
    skipped: usize,
    images: Vec<files::BytesDto>,
}

fn classify_drop(paths: Vec<PathBuf>) -> Result<DroppedItems, String> {
    let mut items = DroppedItems::default();
    let mut total = 0;
    for path in paths {
        if path.is_dir() {
            if items.folder.is_some() {
                return Err("multiple-folders".into());
            }
            items.folder = Some(files::path_string(&path));
        } else if is_markdown(&path) && path.is_file() {
            items.notes.push(files::path_string(&path));
        } else if path.is_file()
            && matches!(
                files::mime_for(&path).as_str(),
                "image/png" | "image/jpeg" | "image/webp" | "image/gif" | "image/bmp"
            )
        {
            total += path.metadata().map_err(|_| "bad-image")?.len();
            if total > 20 * 1024 * 1024 {
                return Err("too-large".into());
            }
            items.images.push(files::read_bytes_at(&path)?);
        } else {
            items.skipped += 1;
        }
    }
    Ok(items)
}

// Only native drag events can supply a new workspace path.
#[tauri::command]
pub async fn take_drop(app: AppHandle) -> Result<DroppedItems, String> {
    let paths = std::mem::take(&mut *app.state::<PendingDrop>().0.lock().map_err(|_| "lock")?);
    let mut items = classify_drop(paths)?;
    if let Some(folder) = &items.folder {
        let root = crate::commands::authorize(&app, &app.state(), Path::new(folder))?;
        items.folder = Some(files::path_string(&root));
    }
    Ok(items)
}

#[test]
fn drop_handles_mixed_paths_and_rejects_ambiguous_roots() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().to_owned();
    let note = root.join("test.MD");
    let other = root.join("other.markdown");
    let folder = root.join("folder.md");
    std::fs::create_dir(&folder).unwrap();
    for file in [&note, &other, &root.join("image.png")] {
        std::fs::write(file, "").unwrap();
    }
    let items = classify_drop(vec![
        note.clone(),
        folder.clone(),
        root.join("image.png"),
        other.clone(),
    ])
    .unwrap();
    assert_eq!(
        items.notes,
        vec![files::path_string(&note), files::path_string(&other)]
    );
    assert_eq!(items.folder, Some(files::path_string(&folder)));
    assert_eq!(items.images.len(), 1);
    assert!(classify_drop(vec![folder, root]).is_err());
}

pub fn parse_open_arg(arg: &str) -> Option<PathBuf> {
    let trimmed = arg.trim().trim_matches('"');
    if trimmed.is_empty() || trimmed.starts_with('-') {
        return None;
    }
    if trimmed.contains("://") {
        let url = Url::parse(trimmed).ok()?;
        if url.scheme() != "file" {
            return None;
        }
        return url.to_file_path().ok();
    }
    Some(PathBuf::from(trimmed))
}

pub fn paths_from_args<I, S>(args: I) -> Vec<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter()
        .filter_map(|arg| parse_open_arg(arg.as_ref()))
        .filter(|path| is_markdown(path))
        .collect()
}

pub fn collect_cli_files() -> Vec<PathBuf> {
    paths_from_args(std::env::args().skip(1))
}

fn normalize_path(path: PathBuf) -> Option<String> {
    let resolved = dunce::canonicalize(&path).unwrap_or(path);
    if !resolved.is_file() {
        return None;
    }
    Some(files::path_string(&resolved))
}

/// Buffer paths for cold start and notify a running frontend.
pub fn deliver(app: &AppHandle, paths: Vec<PathBuf>) {
    let strings: Vec<String> = paths.into_iter().filter_map(normalize_path).collect();
    if strings.is_empty() {
        return;
    }

    if let Ok(mut pending) = app.state::<PendingOpenFiles>().0.lock() {
        for path in &strings {
            if !pending.iter().any(|item| item == path) {
                pending.push(path.clone());
            }
        }
    }

    let _ = app.emit("open-files", &strings);

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn take_pending_open_files(app: AppHandle) -> Vec<String> {
    app.state::<PendingOpenFiles>()
        .0
        .lock()
        .map(|mut pending| std::mem::take(&mut *pending))
        .unwrap_or_default()
}
