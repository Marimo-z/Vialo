use crate::{files, AppState};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};

pub static WRITE: Mutex<()> = Mutex::new(());
#[derive(Serialize, Deserialize, Clone, Copy)]
pub struct Limits {
    days: u64,
    count: usize,
    mb: u64,
}
impl Default for Limits {
    fn default() -> Self {
        Self {
            days: 30,
            count: 50,
            mb: 500,
        }
    }
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn root(app: &AppHandle) -> Result<PathBuf, String> {
    let p = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("history");
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}
fn limits(dir: &Path) -> Limits {
    fs::read(dir.join("limits.json"))
        .ok()
        .and_then(|v| serde_json::from_slice(&v).ok())
        .unwrap_or_default()
}
#[derive(Serialize, Deserialize)]
struct Version {
    path: PathBuf,
    time: u64,
    size: u64,
}
fn entries(dir: &Path) -> Result<Vec<Version>, String> {
    let mut list = Vec::new();
    for item in fs::read_dir(dir).map_err(|e| e.to_string())?.flatten() {
        let p = item.path();
        if p.extension().and_then(|s| s.to_str()) != Some("meta") {
            continue;
        }
        if let Ok(data) = fs::read(&p) {
            if let Ok(v) = serde_json::from_slice::<Version>(&data) {
                if p == dir.join(format!("{}.meta", v.time)) {
                    list.push(v)
                }
            }
        }
    }
    list.sort_by_key(|v| std::cmp::Reverse(v.time));
    Ok(list)
}
fn removals(dir: &Path, lim: Limits) -> Result<Vec<u64>, String> {
    let mut times = Vec::new();
    let mut used = 0;
    let mut counts = std::collections::HashMap::new();
    let mut exhausted = false;
    for v in entries(dir)? {
        let count = counts.entry(v.path).or_insert(0usize);
        let expired =
            now().saturating_sub(v.time) > lim.days.saturating_mul(86400000) || *count >= lim.count;
        if !expired && v.size > lim.mb.saturating_mul(1_000_000).saturating_sub(used) {
            exhausted = true;
        }
        if expired || exhausted {
            times.push(v.time);
        } else {
            *count += 1;
            used += v.size;
        }
    }
    Ok(times)
}

fn prune(dir: &Path, lim: Limits) -> Result<(), String> {
    for time in removals(dir, lim)? {
        let body = dir.join(format!("{time}.txt"));
        if body.exists() {
            fs::remove_file(body).map_err(|e| e.to_string())?;
        }
        fs::remove_file(dir.join(format!("{time}.meta"))).map_err(|e| e.to_string())?;
    }
    Ok(())
}
fn snapshot(dir: &Path, path: &Path, data: &[u8]) -> Result<(), String> {
    let lim = limits(dir);
    if data.len() as u64 > lim.mb.saturating_mul(1_000_000) {
        return Err("quota".into());
    }
    let mut time = now();
    while dir.join(format!("{time}.meta")).exists() {
        time += 1;
    }
    let v = Version {
        path: path.to_owned(),
        time,
        size: data.len() as u64,
    };
    let body = dir.join(format!("{time}.txt"));
    files::atomic_write(&body, data)?;
    if let Err(e) = files::atomic_write(
        &dir.join(format!("{time}.meta")),
        &serde_json::to_vec(&v).map_err(|e| e.to_string())?,
    ) {
        let _ = fs::remove_file(body);
        return Err(e);
    }
    prune(dir, lim)?;
    if !body.exists() {
        return Err("quota".into());
    }
    Ok(())
}
pub fn protect(
    app: &AppHandle,
    path: &Path,
    expected: Option<&str>,
    skip: bool,
) -> Result<(), String> {
    if !path.try_exists().map_err(|e| e.to_string())? {
        return if expected.is_some() {
            Err("missing".into())
        } else {
            Ok(())
        };
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if let Some(old) = expected {
        let s = std::str::from_utf8(&bytes).map_err(|_| "external-conflict")?;
        if files::normalize_to_lf(files::strip_bom(s)) != old {
            return Err("external-conflict".into());
        }
    }
    if !skip && !bytes.is_empty() {
        root(app)
            .and_then(|p| snapshot(&p, path, &bytes))
            .map_err(|_| "snapshot-failed".to_string())?;
    }
    if fs::read(path).map_err(|e| e.to_string())? != bytes {
        return Err("external-conflict".into());
    }
    Ok(())
}
pub fn migrate(app: &AppHandle, from: &Path, to: &Path) -> Result<(), String> {
    let dir = root(app)?;
    for mut v in entries(&dir)? {
        if let Ok(rest) = v.path.strip_prefix(from) {
            v.path = if rest.as_os_str().is_empty() {
                to.to_owned()
            } else {
                to.join(rest)
            };
            files::atomic_write(
                &dir.join(format!("{}.meta", v.time)),
                &serde_json::to_vec(&v).map_err(|e| e.to_string())?,
            )?;
        }
    }
    Ok(())
}
#[tauri::command]
pub fn note_history(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    time: Option<u64>,
    settings: Option<Limits>,
    preview: Option<Limits>,
) -> Result<serde_json::Value, String> {
    let _guard = WRITE.lock().map_err(|_| "lock")?;
    let path = files::resolve_allowed(
        &state.roots.lock().map_err(|_| "lock")?[..],
        Path::new(&path),
    )?;
    let dir = root(&app)?;
    let dry_run = preview.is_some();
    if let Some(l) = preview.or(settings) {
        if !(1..=3650).contains(&l.days)
            || !(1..=10000).contains(&l.count)
            || !(1..=100000).contains(&l.mb)
        {
            return Err("invalid limits".into());
        }
        if dry_run {
            return Ok(serde_json::json!(removals(&dir, l)?.len()));
        }
        files::atomic_write(&dir.join("limits.json"), &serde_json::to_vec(&l).unwrap())?;
    }
    let lim = limits(&dir);
    prune(&dir, lim)?;
    let list: Vec<_> = entries(&dir)?
        .into_iter()
        .filter(|v| v.path == path)
        .map(|v| v.time)
        .collect();
    let mut text = None;
    if let Some(t) = time {
        if !list.contains(&t) {
            return Err("expired".into());
        }
        text = Some(files::read_note_at(&dir.join(format!("{t}.txt")))?.text);
    }
    Ok(serde_json::json!({"times":list,"text":text,"limits":lim}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn prunes_expired_and_oldest_across_documents() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let old = Version {
            path: dir.join("expired.md"),
            time: 1,
            size: 3,
        };
        fs::write(dir.join("1.meta"), serde_json::to_vec(&old).unwrap()).unwrap();
        fs::write(dir.join("1.txt"), "old").unwrap();
        let draft = dir.join("draft.json");
        fs::write(&draft, "keep").unwrap();
        snapshot(dir, &dir.join("one.md"), &vec![b'a'; 600_000]).unwrap();
        snapshot(dir, &dir.join("two.md"), &vec![b'b'; 600_000]).unwrap();
        assert!(!dir.join("1.txt").exists());
        let plan = removals(dir, Limits { mb: 1, ..Limits::default() }).unwrap();
        assert_eq!(plan.len(), 1);
        assert_eq!(entries(dir).unwrap().len(), 2);
        prune(
            dir,
            Limits {
                mb: 1,
                ..Limits::default()
            },
        )
        .unwrap();
        let kept = entries(dir).unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].path, dir.join("two.md"));
        assert_eq!(fs::read_to_string(draft).unwrap(), "keep");
    }

    #[test]
    fn rotates_without_changing_source() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let path = dir.join("note.md");
        fs::write(&path, "current").unwrap();
        for n in 0..4 {
            snapshot(dir, &path, format!("draft {n}").as_bytes()).unwrap();
        }
        prune(
            dir,
            Limits {
                count: 2,
                ..Limits::default()
            },
        )
        .unwrap();
        assert_eq!(entries(dir).unwrap().len(), 2);
        assert_eq!(fs::read_to_string(path).unwrap(), "current");
    }
}
