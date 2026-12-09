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
        watcher
            .watch(root.as_ref(), RecursiveMode::Recursive)
            .map_err(|error| error.to_string())?;
    }
    let app = app.clone();
    std::thread::spawn(move || debounce_loop(rx, app));
    let mut slot = state.watcher.lock().map_err(|_| "lock".to_string())?;
    *slot = Some(watcher);
    Ok(())
}

fn debounce_loop(rx: mpsc::Receiver<notify::Result<Event>>, app: AppHandle) {
    let mut pending = Vec::new();
    loop {
        let timeout = if pending.is_empty() {
            Duration::from_secs(3600)
        } else {
            Duration::from_millis(300)
        };
        match rx.recv_timeout(timeout) {
            Ok(Ok(event)) => {
                for path in event.paths {
                    let text = path.to_string_lossy();
                    // Ignore editor temps and heavy/vendor trees; they are not note content.
                    if text.ends_with(".vialo-tmp")
                        || path.components().any(|component| {
                            matches!(
                                component.as_os_str().to_string_lossy().as_ref(),
                                ".git" | "node_modules" | "target" | "dist" | ".vialo" | ".trash"
                            )
                        })
                    {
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
