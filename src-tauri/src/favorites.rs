use crate::{files, AppState};
use std::{
    collections::BTreeMap,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State};

static LOCK: Mutex<()> = Mutex::new(());

fn update(
    file: &Path,
    root: &Path,
    paths: Option<Vec<PathBuf>>,
) -> Result<serde_json::Value, String> {
    let _lock = LOCK.lock().map_err(|_| "lock")?;
    let mut all: BTreeMap<PathBuf, Vec<PathBuf>> = match fs::read(file) {
        Ok(data) => crate::portable::decode_field(&data,"favorites").map_err(|e| e.to_string())?,
        Err(e) if e.kind() == ErrorKind::NotFound => BTreeMap::new(),
        Err(e) => return Err(e.to_string()),
    };
    if let Some(items) = paths {
        if items.iter().any(|p| {
            !p.starts_with(root) || p.components().any(|c| c == std::path::Component::ParentDir)
        }) {
            return Err("outside".into());
        }
        all.insert(root.to_owned(), items);
        files::atomic_write(file, &crate::portable::encode_field(&all,"favorites").map_err(|e| e.to_string())?)?;
    }
    let saved = all.get(root);
    let missing: Vec<_> = saved
        .into_iter()
        .flatten()
        .filter(|p| !files::resolve_under_root(root, p).is_ok_and(|file| file.is_file()))
        .collect();
    Ok(serde_json::json!({"paths": saved, "missing": missing}))
}

#[tauri::command]
pub fn workspace_favorites(
    app: AppHandle,
    state: State<AppState>,
    root: String,
    paths: Option<Vec<PathBuf>>,
) -> Result<serde_json::Value, String> {
    let root = files::resolve_allowed(
        &state.roots.lock().map_err(|_| "lock")?[..],
        Path::new(&root),
    )?;
    let file = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("favorites.json");
    update(&file, &root, paths)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn favorites_preserve_order_isolation_and_missing_files() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let file = root.join("favorites.json");
        let a = root.join("a.md");
        let b = root.join("b.md");
        fs::write(&a, "a").unwrap();
        assert!(update(&file, root, None).unwrap()["paths"].is_null());
        update(&file, root, Some(vec![b.clone(), a.clone()])).unwrap();
        update(&file, &root.join("other"), Some(vec![])).unwrap();
        let result = update(&file, root, None).unwrap();
        assert_eq!(result["paths"], serde_json::json!([b, a]));
        assert_eq!(result["missing"], serde_json::json!([b]));
        assert!(update(&file, root, Some(vec![root.join("../x.md")])).is_err());
        fs::write(&file, "invalid").unwrap();
        assert!(update(&file, root, Some(vec![])).is_err());
        assert_eq!(fs::read_to_string(file).unwrap(), "invalid");
    }
}
