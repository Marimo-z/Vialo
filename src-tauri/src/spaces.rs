use crate::{files, settings, watcher, AppState};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};

static LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Space {
    id: String,
    root: PathBuf,
    pinned: bool,
    tabs: Vec<serde_json::Value>,
    active: Option<String>,
    #[serde(default)]
    expanded: Vec<PathBuf>,
    #[serde(default)]
    scroll: f64,
    #[serde(default)]
    external: Vec<PathBuf>,
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("workspaces-v1.json"))
}
fn read(app: &AppHandle) -> Result<Vec<Space>, String> {
    match fs::read(file(app)?) {
        Ok(data) => crate::portable::decode(&data).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.to_string()),
    }
}
pub fn pinned(app: &AppHandle, path: &Path) -> Result<bool, String> {
    Ok(read(app)?.iter().any(|s| s.pinned && s.root == path))
}

// Bound inactive navigation metadata without evicting pinned/offline work or drafts.
fn retain_sessions(list: &mut Vec<Space>, recent: &[String], current: &str) {
    list.retain(|s| {
        s.pinned
            || s.id == current
            || s.tabs.iter().any(|tab| tab["draft"] == true)
            || recent.iter().any(|p| Path::new(p) == s.root)
    });
}

#[tauri::command]
pub fn spaces(
    app: AppHandle,
    state: State<AppState>,
    update: Option<Space>,
) -> Result<Vec<Space>, String> {
    let _lock = LOCK.lock().map_err(|_| "lock")?;
    let mut list = read(&app)?;
    if let Some(mut space) = update {
        let known = list.iter().find(|s| s.id == space.id);
        let settings = settings::load(&app)?;
        let roots = state.roots.lock().map_err(|_| "lock")?;
        // A recent folder can be pinned without changing the active watcher.
        // Only accept a canonical, previously granted path.
        let recent = space.pinned
            && !roots.contains(&space.root)
            && settings
                .recent_roots
                .iter()
                .any(|r| Path::new(r) == space.root)
            && dunce::canonicalize(&space.root).is_ok_and(|p| p == space.root && p.is_dir());
        let authorized = recent
            || roots.contains(&space.root)
                && (space.root.is_dir() || known.is_some_and(|s| s.root == space.root))
            || known.is_some_and(|s| s.root == space.root && s.pinned == space.pinned)
            || (space.root.is_dir()
                && files::resolve_allowed(&roots, &space.root).is_ok_and(|p| p == space.root));
        if !authorized && !known.is_some_and(|s| s.root == space.root && !space.pinned) {
            return Err("unknown-root".into());
        }
        if list
            .iter()
            .any(|s| s.root == space.root && s.id != space.id)
        {
            return Err("exists".into());
        }
        space.external = space
            .tabs
            .iter()
            .filter_map(|tab| tab["path"].as_str())
            .map(PathBuf::from)
            .filter(|p| {
                !p.starts_with(&space.root)
                    && files::supported(p)
                    && (known.is_some_and(|s| s.external.contains(p))
                        || (p.is_file()
                            && files::resolve_allowed(&roots, p).is_ok_and(|q| q == *p)))
            })
            .collect();
        drop(roots);
        let current = space.id.clone();
        if let Some(slot) = list.iter_mut().find(|s| s.id == space.id) {
            *slot = space;
        } else {
            list.push(space);
        }
        retain_sessions(&mut list, &settings.recent_roots, &current);
        files::atomic_write(
            &file(&app)?,
            &crate::portable::encode(&list).map_err(|e| e.to_string())?,
        )?;
    }
    Ok(list)
}

#[tauri::command]
pub fn activate_space(app: AppHandle, state: State<AppState>, path: PathBuf) -> Result<(), String> {
    if !state.roots.lock().map_err(|_| "lock")?.contains(&path) || !path.is_dir() {
        return Err("unknown-root".into());
    }
    let mut watches = vec![path.clone()];
    if let Some(space) = read(&app)?.into_iter().find(|s| s.root == path) {
        let mut roots = state.roots.lock().map_err(|_| "lock")?;
        for p in space.external {
            if p.is_file() && dunce::canonicalize(&p).is_ok_and(|q| q == p) {
                if !roots.contains(&p) {
                    roots.push(p.clone());
                }
                watches.push(p);
            }
        }
    }
    watcher::watch_roots(&app, &state, &watches)?;
    state
        .search_generation
        .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    settings::remember_root(&app, &path)
}

#[tauri::command]
pub async fn offline_spaces(
    app: AppHandle,
    remove: Option<Vec<PathBuf>>,
) -> Result<Vec<PathBuf>, String> {
    tauri::async_runtime::spawn_blocking(move || check_offline(&app, remove))
        .await
        .map_err(|e| e.to_string())?
}

fn check_offline(app: &AppHandle, remove: Option<Vec<PathBuf>>) -> Result<Vec<PathBuf>, String> {
    // Probing a disconnected volume can be slow. Only writers need serialization.
    let _lock = if remove.is_some() {
        Some(LOCK.lock().map_err(|_| "lock")?)
    } else {
        None
    };
    let mut list = read(&app)?;
    let mut missing = Vec::new();
    let mut changed = false;
    for s in &mut list {
        if s.pinned && (crate::portable::foreign(&s.root) || matches!(s.root.try_exists(), Ok(false))) {
            if remove.as_ref().is_some_and(|paths| paths.contains(&s.root)) {
                s.pinned = false;
                changed = true;
            } else {
                missing.push(s.root.clone());
            }
        }
    }
    if changed {
        files::atomic_write(
            &file(&app)?,
            &crate::portable::encode(&list).map_err(|e| e.to_string())?,
        )?;
    }
    Ok(missing)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn old_sessions_can_expire_without_losing_pins_or_drafts() {
        let mut spaces: Vec<Space> = ["pin", "draft", "recent", "active", "stale"]
            .into_iter()
            .map(|name| Space {
                root: PathBuf::from(name),
                id: name.to_owned(),
                pinned: name == "pin",
                tabs: vec![serde_json::json!({"draft":name=="draft"})],
                ..Default::default()
            })
            .collect();
        retain_sessions(&mut spaces, &["recent".into()], "active");
        assert_eq!(
            spaces.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            ["pin", "draft", "recent", "active"]
        );
    }
}
