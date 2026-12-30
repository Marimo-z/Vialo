use std::path::Path;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::Duration;

use notify::{recommended_watcher, Event, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

use crate::files::path_string;
use crate::state::AppState;

pub fn watch_roots(
    app: &AppHandle,
    state: &AppState,
    roots: &[impl AsRef<Path>],
) -> Result<(), String> {
    let (tx, rx) = mpsc::channel::<notify::Result<Event>>();
    let mut watcher = recommended_watcher(move |result| {
        let _ = tx.send(result);
    })
    .map_err(|error| error.to_string())?;
    for root in roots {
        if root.as_ref().is_file() {
            let _ = watcher.watch(root.as_ref(), RecursiveMode::NonRecursive);
        } else {
            watcher
                .watch(root.as_ref(), RecursiveMode::Recursive)
                .map_err(|e| e.to_string())?;
        }
    }
    let active = roots.first().map(|r| r.as_ref().to_owned());
    let app = app.clone();
    std::thread::spawn(move || debounce_loop(rx, app, active));
    let mut slot = state.watcher.lock().map_err(|_| "lock".to_string())?;
    *slot = Some(watcher);
    Ok(())
}

fn ignored(path: &Path) -> bool {
    crate::portable::internal(path) || path.to_string_lossy().ends_with(".vialo-tmp")
        || path.components().any(|component| {
            matches!(
                component.as_os_str().to_string_lossy().as_ref(),
                ".git" | "node_modules" | "target" | "dist" | ".vialo" | ".trash"
            )
        })
}

fn debounce_loop(
    rx: mpsc::Receiver<notify::Result<Event>>,
    app: AppHandle,
    active: Option<std::path::PathBuf>,
) {
    let mut pending = Vec::new();
    loop {
        let timeout = if pending.is_empty() {
            Duration::from_secs(3600)
        } else {
            Duration::from_millis(300)
        };
        match rx.recv_timeout(timeout) {
            Ok(Ok(event)) => {
                // Only trust a paired OS rename within this watched workspace.
                // Unpaired notifications, editor replacements and copies must not move history.
                if let (Some(root), [from, to]) = (&active, event.paths.as_slice()) {
                    if matches!(
                        event.kind,
                        notify::EventKind::Modify(notify::event::ModifyKind::Name(
                            notify::event::RenameMode::Both
                        ))
                    ) && from.starts_with(root)
                        && to.starts_with(root)
                        && (to.is_dir()
                            || (crate::files::editable(from) && crate::files::editable(to)))
                        && !ignored(from)
                        && !ignored(to)
                        && crate::files::resolve_under_root(root, to).is_ok_and(|p| p == *to)
                        && crate::history::relink(&app, from, to).is_ok()
                    {
                        let _ = app.emit(
                            "workspace-move",
                            [path_string(root), path_string(from), path_string(to)],
                        );
                    }
                }
                for path in event.paths {
                    if ignored(&path) {
                        continue;
                    }
                    pending.push(path_string(&path));
                }
            }
            Ok(Err(_)) => {}
            Err(RecvTimeoutError::Timeout) => {
                if !pending.is_empty() {
                    pending.sort();
                    pending.dedup();
                    let _ = app.emit("fs-changed", &pending);
                    pending.clear();
                }
            }
            Err(RecvTimeoutError::Disconnected) => {
                if !pending.is_empty() {
                    let _ = app.emit("fs-changed", &pending);
                }
                break;
            }
        }
    }
}

pub fn watch_external(state: &AppState, path: &Path) {
    if let Ok(mut slot) = state.watcher.lock() {
        if let Some(watcher) = slot.as_mut() {
            let _ = watcher.watch(path, RecursiveMode::NonRecursive);
        }
    }
}
