use crate::files::atomic_write;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions, TryLockError};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

/// A separate lock file survives atomic replacement of the JSON. A crashed
/// process releases its OS locks, so another window can claim those drafts.
#[derive(Default)]
pub struct Recovery(Mutex<HashMap<String, File>>);

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    text: String,
    line_ending: String,
    #[serde(default)]
    encoding: Option<String>,
    source_path: Option<String>,
}

#[derive(Serialize)]
pub struct Entry {
    id: String,
    #[serde(flatten)]
    draft: Draft,
}

fn directory(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("drafts");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn valid_id(id: &str) -> bool {
    id.starts_with("note-")
        && id.len() <= 100
        && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
}

fn claim(dir: &Path, id: &str, locks: &mut HashMap<String, File>) -> Result<bool, String> {
    if !valid_id(id) {
        return Err("bad-draft-id".into());
    }
    if locks.contains_key(id) {
        return Ok(true);
    }
    let file = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(dir.join(format!("{id}.lock")))
        .map_err(|e| e.to_string())?;
    match file.try_lock() {
        Ok(()) => {
            locks.insert(id.to_owned(), file);
            Ok(true)
        }
        Err(TryLockError::WouldBlock) => Ok(false),
        Err(TryLockError::Error(e)) => Err(e.to_string()),
    }
}

fn checkpoint(
    dir: &Path,
    locks: &mut HashMap<String, File>,
    id: &str,
    draft: Option<Draft>,
) -> Result<(), String> {
    if !claim(dir, id, locks)? {
        return Err("draft-in-use".into());
    }
    let path = dir.join(format!("{id}.json"));
    if let Some(value) = draft {
        atomic_write(
            &path,
            &serde_json::to_vec(&value).map_err(|e| e.to_string())?,
        )
    } else {
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(e.to_string()),
        }
        locks.remove(id);
        let _ = fs::remove_file(dir.join(format!("{id}.lock")));
        Ok(())
    }
}

fn recover(dir: &Path, locks: &mut HashMap<String, File>) -> Result<Vec<Entry>, String> {
    let mut drafts = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
            continue;
        }
        let Some(id) = path.file_stem().and_then(|stem| stem.to_str()) else {
            continue;
        };
        if !valid_id(id) || !claim(dir, id, locks)? {
            continue;
        }
        // Isolate a malformed/unreadable backup; never delete it or prevent
        // recovery of the remaining readable drafts.
        if let Some(draft) = fs::read(path.as_path())
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        {
            drafts.push(Entry {
                id: id.into(),
                draft,
            });
        }
    }
    drafts.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(drafts)
}

#[tauri::command]
pub async fn checkpoint_draft(
    app: AppHandle,
    state: State<'_, Recovery>,
    id: String,
    draft: Option<Draft>,
) -> Result<(), String> {
    let mut locks = state.0.lock().map_err(|e| e.to_string())?;
    checkpoint(&directory(&app)?, &mut locks, &id, draft)
}

#[tauri::command]
pub async fn recover_drafts(
    app: AppHandle,
    state: State<'_, Recovery>,
) -> Result<Vec<Entry>, String> {
    let mut locks = state.0.lock().map_err(|e| e.to_string())?;
    recover(&directory(&app)?, &mut locks)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(text: &str) -> Draft {
        Draft {
            text: text.into(),
            line_ending: "crlf".into(), encoding: None,
            source_path: None,
        }
    }

    #[test]
    fn restart_recovers_latest_checkpoint_without_claiming_another_windows_work() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let mut running = HashMap::new();
        let mut restarted = HashMap::new();
        checkpoint(dir, &mut running, "note-a", Some(draft("初稿"))).unwrap();
        checkpoint(dir, &mut running, "note-a", Some(draft("第二稿"))).unwrap();
        assert!(recover(dir, &mut restarted).unwrap().is_empty());
        drop(running);
        fs::write(dir.join("note-b.json"), "{").unwrap();
        let entries = recover(dir, &mut restarted).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].draft.text, "第二稿");
        checkpoint(dir, &mut restarted, "note-a", None).unwrap();
        assert!(recover(dir, &mut restarted).unwrap().is_empty());
        assert!(dir.join("note-b.json").exists());
        assert!(checkpoint(dir, &mut restarted, "note-../foo", None).is_err());
    }
}
