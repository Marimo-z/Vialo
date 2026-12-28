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
const WINDOW_MS: u64 = 5 * 60 * 1000;

#[derive(Serialize, Deserialize)]
struct Named {
    title: String,
    description: String,
}

#[derive(Serialize, Deserialize)]
struct Version {
    // Legacy metadata has no named field and follows automatic retention.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    named: Option<Named>,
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
    for v in entries(dir)?.into_iter().filter(|v| v.named.is_none()) {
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
fn store_version(
    dir: &Path,
    path: &Path,
    data: &[u8],
    named: Option<Named>,
    mut time: u64,
) -> Result<u64, String> {
    while dir.join(format!("{time}.meta")).exists() || dir.join(format!("{time}.txt")).exists() {
        time += 1;
    }
    let v = Version {
        named,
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
    Ok(time)
}

// Anchor the interval to the first protected write, not the last keystroke.
fn checkpoint(dir: &Path, path: &Path, data: &[u8], force: bool, at: u64) -> Result<(), String> {
    let lim = limits(dir);
    if let Some(v) = entries(dir)?
        .into_iter()
        .find(|v| v.path == path && v.named.is_none())
    {
        let body = dir.join(format!("{}.txt", v.time));
        if let Some(age) = at.checked_sub(v.time) {
            if age < lim.days.saturating_mul(86_400_000) && body.is_file() {
                if !force && age < WINDOW_MS && body.metadata().is_ok_and(|m| m.len() == v.size) {
                    return Ok(());
                }
                if v.size == data.len() as u64 && fs::read(body).is_ok_and(|bytes| bytes == data) {
                    return Ok(());
                }
            }
        }
    }
    if data.len() as u64 > lim.mb.saturating_mul(1_000_000) {
        return Err("quota".into());
    }
    let time = store_version(dir, path, data, None, at)?;
    prune(dir, lim)?;
    if !dir.join(format!("{time}.txt")).exists() {
        return Err("quota".into());
    }
    Ok(())
}
pub fn protect(
    app: &AppHandle,
    path: &Path,
    expected: Option<&str>,
    skip: bool,
    force: bool,
    encoding: Option<&str>,
) -> Result<(), String> {
    if !path.try_exists().map_err(|e| e.to_string())? {
        return if expected.is_some() {
            Err("missing".into())
        } else {
            Ok(())
        };
    }
    if !files::is_markdown(path) && fs::metadata(path).map_err(|e| e.to_string())?.len() > 30 * 1024 * 1024 {
        return Err("text-too-large".into());
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let decoded = match (expected, encoding) {
        (Some(_), Some(enc)) => files::decode_as(&bytes, enc).map_err(|_| "external-conflict")?,
        _ => files::decode_text(&bytes)?.0,
    };
    if expected.is_some_and(|old| files::normalize_to_lf(&decoded) != old) {
        return Err("external-conflict".into());
    }
    if !skip && !bytes.is_empty() {
        root(app)
            .and_then(|p| checkpoint(&p, path, decoded.as_bytes(), force || expected.is_none(), now()))
            .map_err(|_| "snapshot-failed".to_string())?;
    }
    if fs::read(path).map_err(|e| e.to_string())? != bytes {
        return Err("external-conflict".into());
    }
    Ok(())
}
#[derive(Serialize, Deserialize)]
struct Migration {
    from: PathBuf,
    to: PathBuf,
    ids: Vec<u64>,
    renamed: bool,
}

fn read_version(dir: &Path, time: u64) -> Result<Version, String> {
    let bytes = fs::read(dir.join(format!("{time}.meta"))).map_err(|_| "expired")?;
    let v: Version = serde_json::from_slice(&bytes).map_err(|_| "invalid history")?;
    if v.time != time {
        return Err("invalid history".into());
    }
    Ok(v)
}

// Called under WRITE. Only replay IDs captured before rename, even if the
// original path now belongs to a different note.
fn resume(dir: &Path) -> Result<(), String> {
    let journal = dir.join("rename.json");
    if !journal.try_exists().map_err(|e| e.to_string())? {
        return Ok(());
    }
    let bytes = fs::read(&journal).map_err(|e| e.to_string())?;
    let m: Migration = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    if !m.renamed {
        match (m.from.try_exists(), m.to.try_exists()) {
            (Ok(false), Ok(true)) => (),
            (Ok(true), Ok(false)) => return fs::remove_file(journal).map_err(|e| e.to_string()),
            _ => return Err("history-ambiguous".into()),
        }
    }
    for time in m.ids {
        let meta = dir.join(format!("{time}.meta"));
        if !meta.try_exists().map_err(|e| e.to_string())? {
            continue;
        }
        let mut v = read_version(dir, time)?;
        if let Ok(rest) = v.path.strip_prefix(&m.from) {
            v.path = if rest.as_os_str().is_empty() {
                m.to.clone()
            } else {
                m.to.join(rest)
            };
            files::atomic_write(&meta, &serde_json::to_vec(&v).map_err(|e| e.to_string())?)?;
        }
    }
    fs::remove_file(journal).map_err(|e| e.to_string())
}

pub fn rename_with_history(app: &AppHandle, from: &Path, to: &Path) -> Result<bool, String> {
    let dir = root(app)?;
    resume(&dir)?;
    let mut m = Migration {
        from: from.to_owned(),
        to: to.to_owned(),
        renamed: false,
        ids: entries(&dir)?
            .into_iter()
            .filter(|v| v.path.starts_with(from))
            .map(|v| v.time)
            .collect(),
    };
    let journal = dir.join("rename.json");
    let persist = |plan: &Migration| {
        files::atomic_write(
            &journal,
            &serde_json::to_vec(plan).map_err(|e| e.to_string())?,
        )
    };
    if !m.ids.is_empty() {
        persist(&m)?;
    }
    if let Err(error) = fs::rename(from, to) {
        if !m.ids.is_empty() {
            let _ = fs::remove_file(journal);
        }
        return Err(error.to_string());
    }
    if m.ids.is_empty() {
        return Ok(false);
    }
    m.renamed = true;
    Ok(persist(&m).and_then(|_| resume(&dir)).is_err())
}

#[tauri::command]
pub fn retry_history(app: AppHandle) -> Result<(), String> {
    let _guard = WRITE.lock().map_err(|_| "lock")?;
    resume(&root(&app)?)
}

#[tauri::command]
pub fn history_text(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    time: u64,
) -> Result<String, String> {
    let _guard = WRITE.lock().map_err(|_| "lock")?;
    let path = files::resolve_allowed(
        &state.roots.lock().map_err(|_| "lock")?[..],
        Path::new(&path),
    )?;
    let dir = root(&app)?;
    resume(&dir)?;
    let v = read_version(&dir, time)?;
    if v.path != path
        || (v.named.is_none()
            && now().saturating_sub(time) > limits(&dir).days.saturating_mul(86_400_000))
    {
        return Err("expired".into());
    }
    Ok(files::read_body(&dir.join(format!("{time}.txt")), files::is_markdown(&path))?.text)
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum VersionAction {
    Create {
        title: String,
        description: String,
        text: String,
    },
    Edit {
        time: u64,
        title: String,
        description: String,
    },
    Delete {
        time: u64,
    },
}

fn label(title: String, description: String) -> Result<Named, String> {
    if title.chars().count() > 120 || description.chars().count() > 2000 {
        return Err("invalid label".into());
    }
    Ok(Named {
        title: title.trim().to_owned(),
        description: description.trim().to_owned(),
    })
}

fn change_named(
    dir: &Path,
    path: &Path,
    action: VersionAction,
) -> Result<serde_json::Value, String> {
    use VersionAction::*;
    let mut named = entries(dir)?
        .into_iter()
        .filter(|v| v.path == path && v.named.is_some());
    let time = match action {
        Create {
            title,
            description,
            text,
        } => {
            let info = label(title, description)?;
            if let Some(v) = named.next() {
                let body = dir.join(format!("{}.txt", v.time));
                if v.size == text.len() as u64
                    && fs::read(body).is_ok_and(|data| data == text.as_bytes())
                {
                    return Ok(serde_json::json!({"time": v.time, "duplicate": true}));
                }
            }
            store_version(dir, path, text.as_bytes(), Some(info), now())?
        }
        Edit {
            time,
            title,
            description,
        } => {
            let mut v = named.find(|v| v.time == time).ok_or("expired")?;
            v.named = Some(label(title, description)?);
            files::atomic_write(
                &dir.join(format!("{time}.meta")),
                &serde_json::to_vec(&v).map_err(|e| e.to_string())?,
            )?;
            time
        }
        Delete { time } => {
            named.find(|v| v.time == time).ok_or("expired")?;
            let body = dir.join(format!("{time}.txt"));
            if body.exists() {
                fs::remove_file(body).map_err(|e| e.to_string())?;
            }
            fs::remove_file(dir.join(format!("{time}.meta"))).map_err(|e| e.to_string())?;
            return Ok(serde_json::json!({"time": null, "duplicate": false}));
        }
    };
    Ok(serde_json::json!({"time": time, "duplicate": false}))
}

#[tauri::command]
pub fn change_version(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    action: VersionAction,
) -> Result<serde_json::Value, String> {
    let _guard = WRITE.lock().map_err(|_| "lock".to_string())?;
    let file = files::resolve_allowed(
        &state.roots.lock().map_err(|_| "lock")?[..],
        Path::new(&path),
    )?;
    if !files::editable(&file) { return Err("readonly".into()); }
    change_named(&root(&app)?, &file, action)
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
    resume(&dir)?;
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
    let mut list = Vec::new();
    let mut named = Vec::new();
    for v in entries(&dir)?.into_iter().filter(|v| v.path == path) {
        if let Some(info) = v.named {
            named.push(serde_json::json!({"time": v.time, "title": info.title, "description": info.description, "size": v.size}));
        } else {
            list.push(v.time);
        }
    }
    let mut text = None;
    if let Some(t) = time
        .or_else(|| named.first().and_then(|v| v["time"].as_u64()))
        .or_else(|| list.first().copied())
    {
        if !list.contains(&t) && !named.iter().any(|v| v["time"] == t) {
            return Err("expired".into());
        }
        text = Some(files::read_body(&dir.join(format!("{t}.txt")), files::is_markdown(&path))?.text);
    }
    Ok(serde_json::json!({"times":list,"named":named,"text":text,"limits":lim}))
}
#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(dir: &Path, path: &Path, data: &[u8]) -> Result<(), String> {
        checkpoint(dir, path, data, true, now())
    }
    #[test]
    fn interrupted_folder_move_is_repeatable_and_ignores_reused_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let from = dir.join("a");
        let to = dir.join("b");
        snapshot(dir, &from.join("x.md"), b"one").unwrap();
        snapshot(dir, &from.join("y.md"), b"two").unwrap();
        let ids: Vec<_> = entries(dir).unwrap().iter().map(|v| v.time).collect();
        let meta = dir.join(format!("{}.meta", ids[1]));
        let original = fs::read(&meta).unwrap();
        let plan = Migration {
            from: from.clone(),
            to: to.clone(),
            ids,
            renamed: true,
        };
        fs::write(dir.join("rename.json"), serde_json::to_vec(&plan).unwrap()).unwrap();
        fs::write(&meta, b"broken").unwrap();
        assert!(resume(dir).is_err());
        fs::write(&meta, original).unwrap();
        snapshot(dir, &from.join("x.md"), b"new").unwrap();
        resume(dir).unwrap();
        resume(dir).unwrap();
        let all = entries(dir).unwrap();
        assert_eq!(all.iter().filter(|v| v.path.starts_with(&to)).count(), 2);
        assert_eq!(all.iter().filter(|v| v.path.starts_with(&from)).count(), 1);
    }

    #[test]
    fn fixed_window_is_per_note_and_survives_reload() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let a = dir.join("a.md");
        let b = dir.join("b.md");
        let start = now() - WINDOW_MS;
        checkpoint(dir, &a, b"A", false, start).unwrap();
        checkpoint(dir, &a, b"B", false, start + WINDOW_MS - 1).unwrap();
        checkpoint(dir, &b, b"B", false, start + 1).unwrap();
        assert_eq!(entries(dir).unwrap().len(), 2);
        checkpoint(dir, &a, b"C", false, start + WINDOW_MS).unwrap();
        checkpoint(dir, &a, b"D", true, start + WINDOW_MS + 1).unwrap();
        checkpoint(dir, &a, b"D", true, start + WINDOW_MS + 2).unwrap();
        let texts: Vec<_> = entries(dir)
            .unwrap()
            .into_iter()
            .filter(|v| v.path == a)
            .map(|v| fs::read_to_string(dir.join(format!("{}.txt", v.time))).unwrap())
            .collect();
        assert_eq!(texts, ["D", "C", "A"]);
    }

    #[test]
    fn manual_versions_are_independent_of_recovery_and_retention() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let a = dir.join("a.md");
        let b = dir.join("b.md");
        fs::write(&a, "on disk").unwrap();
        let create = || VersionAction::Create {
            title: " First ".into(),
            description: "review".into(),
            text: "unsaved".into(),
        };
        snapshot(dir, &a, b"unsaved").unwrap();
        let result = change_named(dir, &a, create()).unwrap();
        let time = result["time"].as_u64().unwrap();
        assert_eq!(change_named(dir, &a, create()).unwrap()["duplicate"], true);
        assert_eq!(entries(dir).unwrap().len(), 2);
        assert_eq!(fs::read_to_string(&a).unwrap(), "on disk");
        let limits = Limits {
            count: 0,
            ..Limits::default()
        };
        assert_eq!(removals(dir, limits).unwrap().len(), 1);
        prune(dir, limits).unwrap();
        assert!(change_named(dir, &b, VersionAction::Delete { time }).is_err());
        change_named(
            dir,
            &a,
            VersionAction::Edit {
                time,
                title: "Final".into(),
                description: String::new(),
            },
        )
        .unwrap();
        let plan = Migration {
            from: a.clone(),
            to: b.clone(),
            ids: vec![time],
            renamed: true,
        };
        fs::write(dir.join("rename.json"), serde_json::to_vec(&plan).unwrap()).unwrap();
        resume(dir).unwrap();
        let v = entries(dir).unwrap().pop().unwrap();
        assert_eq!(v.path, b);
        assert_eq!(v.named.unwrap().title, "Final");
        assert_eq!(
            fs::read_to_string(dir.join(format!("{time}.txt"))).unwrap(),
            "unsaved"
        );
        change_named(dir, &b, VersionAction::Delete { time }).unwrap();
        assert!(entries(dir).unwrap().is_empty());
    }

    #[test]
    fn legacy_records_are_automatic_and_missing_bodies_never_suppress_protection() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let at = now();
        let legacy = serde_json::json!({"path":"note.md","time":at,"size":1});
        fs::write(dir.join(format!("{at}.meta")), legacy.to_string()).unwrap();
        let path = Path::new("note.md");
        assert!(entries(dir).unwrap()[0].named.is_none());
        assert!(change_named(dir, path, VersionAction::Delete { time: at }).is_err());
        checkpoint(dir, path, b"safe", false, at + 1).unwrap();
        assert!(dir.join(format!("{}.txt", at + 1)).is_file());
    }

    #[test]
    fn prunes_expired_and_oldest_across_documents() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        let old = Version {
            named: None,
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
        let plan = removals(
            dir,
            Limits {
                mb: 1,
                ..Limits::default()
            },
        )
        .unwrap();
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
