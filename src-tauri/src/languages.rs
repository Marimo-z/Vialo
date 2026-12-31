use crate::{commands::await_dialog_path, files, settings::valid_pack_id};
use std::{
    collections::BTreeMap,
    fs,
    io::Read,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const LIMIT: usize = 1024 * 1024;

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("languages");
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(path)
}

fn read(path: &Path) -> Result<String, String> {
    if !path
        .symlink_metadata()
        .is_ok_and(|m| m.is_file() && m.len() <= LIMIT as u64)
    {
        return Err("invalid-file".into());
    }
    let mut data = String::new();
    fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take((LIMIT + 1) as u64)
        .read_to_string(&mut data)
        .map_err(|e| e.to_string())?;
    if data.len() > LIMIT {
        return Err("invalid-file".into());
    }
    Ok(data)
}

#[tauri::command]
pub fn language_files(app: AppHandle) -> Result<BTreeMap<String, String>, String> {
    let mut packs = BTreeMap::new();
    for entry in fs::read_dir(folder(&app)?)
        .map_err(|e| e.to_string())?
        .flatten()
    {
        let name = entry.file_name();
        let Some(id) = name
            .to_str()
            .and_then(|s| s.strip_prefix("vialo-"))
            .and_then(|s| s.strip_suffix(".json"))
            .filter(|s| valid_pack_id(s))
        else {
            continue;
        };
        if let Ok(data) = read(&entry.path()) {
            packs.insert(id.to_string(), data);
        }
    }
    Ok(packs)
}

#[tauri::command]
pub fn manage_language(
    app: AppHandle,
    id: String,
    action: String,
    data: Option<String>,
) -> Result<Option<String>, String> {
    if !valid_pack_id(&id) {
        return Err("invalid-id".into());
    }
    let dir = folder(&app)?;
    let path = dir.join(format!("vialo-{id}.json"));
    match action.as_str() {
        "read" => return read(&path).map(Some),
        "folder" => files::reveal_in_file_manager(&dir)?,
        "remove" => match fs::remove_file(&path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => (),
        },
        "write" => {
            let text = data.filter(|s| s.len() <= LIMIT).ok_or("invalid-file")?;
            files::atomic_write(&path, text.as_bytes())?;
        }
        _ => return Err("invalid-action".into()),
    }
    Ok(None)
}

#[tauri::command]
pub async fn language_dialog(
    app: AppHandle,
    title: String,
    template: Option<String>,
    kind: Option<String>,
) -> Result<Option<String>, String> {
    let export = template.is_some();
    let selected = await_dialog_path(move |tx| {
        let dialog = app
            .dialog()
            .file()
            .set_title(title)
            .add_filter("JSON", &["json"]);
        let done = move |file| {
            let _ = tx.send(file);
        };
        if export {
            let name = match kind.as_deref() {
                Some("settings") => "vialo-settings.json",
                Some("bindings") => "vialo-shortcuts.json",
                _ => "vialo-language.json",
            };
            dialog.set_file_name(name).save_file(done)
        } else {
            dialog.pick_file(done)
        }
    })
    .await?;
    let Some(path) = selected else {
        return Ok(None);
    };
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err("invalid-file".into());
    }
    if let Some(text) = template {
        files::atomic_write(&path, text.as_bytes())?;
        Ok(Some(String::new()))
    } else {
        read(&path).map(Some)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn language_files_are_scoped_and_bounded() {
        assert!(valid_pack_id("zh-cn-custom"));
        for id in ["../prefs", "", "a/b", "en.json", "a\\b"] {
            assert!(!valid_pack_id(id));
        }
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("vialo-fr.json");
        fs::write(&path, "français").unwrap();
        assert_eq!(read(&path).unwrap(), "français");
        fs::write(&path, vec![0; LIMIT + 1]).unwrap();
        assert!(read(&path).is_err());
    }
}
