use crate::{commands::await_dialog_path, files, portable};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize)]
pub struct Tool {
    pub path: PathBuf,
    version: String,
}

const VERSION: &str = "3.8.3";
const EXE: &str = if cfg!(windows) {
    "pandoc.exe"
} else {
    "pandoc"
};

pub fn process(path: &Path) -> Command {
    let mut cmd = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

fn home(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("tools/pandoc");
    portable::check(&dir)?;
    Ok(dir)
}

fn inspect(path: PathBuf) -> Option<Tool> {
    if !path.is_absolute() || !path.is_file() || !path.file_name()?.eq_ignore_ascii_case(EXE) {
        return None;
    }
    portable::check(&path).ok()?;
    let output = process(&path).arg("--version").output().ok()?;
    let version = std::str::from_utf8(&output.stdout)
        .ok()?
        .lines()
        .next()?
        .replacen("pandoc.exe ", "pandoc ", 1);
    (output.status.success() && version.starts_with("pandoc ")).then_some(Tool { path, version })
}

pub fn detect(app: &AppHandle) -> Result<Option<Tool>, String> {
    let dir = home(app)?;
    let mut candidates = Vec::new();
    if let Ok(bytes) = fs::read(dir.join("selected.json")) {
        if let Ok(path) = portable::decode_field::<PathBuf>(&bytes, "path") {
            candidates.push(path);
        }
    }
    candidates.push(dir.join(VERSION).join(EXE));
    if let Some(paths) = std::env::var_os("PATH") {
        candidates.extend(
            std::env::split_paths(&paths)
                .filter(|p| p.is_absolute())
                .map(|p| p.join(EXE)),
        );
    }
    #[cfg(windows)]
    for key in ["ProgramFiles", "LOCALAPPDATA"] {
        if let Some(base) = std::env::var_os(key) {
            candidates.push(PathBuf::from(base).join("Pandoc").join(EXE));
        }
    }
    Ok(candidates.into_iter().find_map(inspect))
}

async fn install(dir: PathBuf) -> Result<Tool, String> {
    if !cfg!(all(windows, target_arch = "x86_64")) {
        return Err("Select a local Pandoc installation".into());
    }
    const SHA: &str = "a77c14078a5c4c6e396d5f5c03f4849eff4a858414bb9e69560bb35528cbf57a";
    let url=format!("https://github.com/jgm/pandoc/releases/download/{VERSION}/pandoc-{VERSION}-windows-x86_64.zip");
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(60))
        .timeout(Duration::from_secs(900))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() < 4
                && attempt.url().scheme() == "https"
                && matches!(
                    attempt.url().host_str(),
                    Some(
                        "github.com"
                            | "release-assets.githubusercontent.com"
                            | "objects.githubusercontent.com"
                    )
                )
            {
                attempt.follow()
            } else {
                attempt.error("Unexpected download redirect")
            }
        }))
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.without_url().to_string())?;
    let mut data = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| e.without_url().to_string())?
    {
        if data.len() + chunk.len() > 80 * 1024 * 1024 {
            return Err("Download too large".into());
        }
        data.extend_from_slice(&chunk);
    }
    tauri::async_runtime::spawn_blocking(move || {
        let hash = Sha256::digest(&data)
            .iter()
            .map(|n| format!("{n:02x}"))
            .collect::<String>();
        if hash != SHA {
            return Err("Pandoc SHA-256 mismatch".into());
        }
        portable::check(&dir)?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let stage = tempfile::tempdir_in(&dir).map_err(|e| e.to_string())?;
        let archive = stage.path().join("pandoc.zip");
        fs::write(&archive, data).map_err(|e| e.to_string())?;
        let tar = PathBuf::from(std::env::var_os("SystemRoot").ok_or("SystemRoot")?)
            .join("System32/tar.exe");
        let status = process(&tar)
            .arg("-xf")
            .arg(archive)
            .arg("-C")
            .arg(stage.path())
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err("Cannot unpack Pandoc".into());
        }
        let source = stage.path().join(format!("pandoc-{VERSION}"));
        let mut tool = inspect(source.join(EXE)).ok_or("Missing pandoc.exe")?;
        if tool.version != format!("pandoc {VERSION}") {
            return Err("Wrong Pandoc version".into());
        }
        let target = dir.join(VERSION);
        portable::check(&target)?;
        fs::rename(source, &target).map_err(|e| e.to_string())?;
        tool.path = target.join(EXE);
        Ok(tool)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pandoc_tool(app: AppHandle, action: String) -> Result<Option<Tool>, String> {
    let dir = home(&app)?;
    let selected = match action.as_str() {
        "download" => return install(dir).await.map(Some),
        "detect" => None,
        "choose" => {
            let dialog = app.dialog().file().set_title("Pandoc");
            let Some(path) = await_dialog_path(move |tx| {
                dialog.pick_file(move |file| {
                    let _ = tx.send(file);
                })
            })
            .await?
            else {
                return Ok(None);
            };
            Some(path)
        }
        _ => return Err("Unknown action".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(path) = selected {
            let tool = inspect(path).ok_or("Invalid Pandoc executable")?;
            let bytes = portable::encode_field(&tool.path, "path").map_err(|e| e.to_string())?;
            files::atomic_write(&dir.join("selected.json"), &bytes)?;
            return Ok(Some(tool));
        }
        detect(&app)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(all(test, windows, target_arch = "x86_64"))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "Downloads the official Windows archive into an isolated temporary directory"]
    fn download_and_verify() {
        let tmp = tempfile::tempdir().unwrap();
        let tool = tauri::async_runtime::block_on(install(tmp.path().to_owned())).unwrap();
        assert!(tool.path.starts_with(tmp.path()));
        assert_eq!(tool.version, format!("pandoc {VERSION}"));
    }
}
