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
