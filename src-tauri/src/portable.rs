//! The portable ZIP uses the regular executable. Only the marker beside it
//! selects this profile. The current working directory never selects a profile.
use serde::{de::DeserializeOwned, Serialize};
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::OnceLock,
};

#[cfg(windows)]
pub mod windows;

pub struct Profile {
    pub data: PathBuf,
    base: PathBuf,
    host: String,
    token: String,
}

static PROFILE: OnceLock<Profile> = OnceLock::new();
pub fn enabled() -> bool {
    PROFILE.get().is_some()
}

pub fn check(path: &Path) -> Result<(), String> {
    if let Some(profile) = PROFILE.get() {
        profile.check(path)?;
    }
    Ok(())
}

pub fn internal(path: &Path) -> bool {
    PROFILE.get().is_some_and(|p| p.internal(path))
}

pub fn foreign(path: &Path) -> bool {
    enabled() && !path.is_absolute() && path.to_string_lossy().starts_with("host-")
}

impl Profile {
    fn internal(&self, path: &Path) -> bool {
        let Some(home) = self.data.parent() else {
            return false;
        };
        path.strip_prefix(home)
            .ok()
            .and_then(|relative| relative.iter().next())
            .is_some_and(|name| {
                name.eq_ignore_ascii_case("data") || name.eq_ignore_ascii_case("runtime")
            })
    }

    fn check(&self, path: &Path) -> Result<(), String> {
        if path.starts_with(&self.base)
            && fs::read_to_string(self.data.join(".volume"))
                .as_deref()
                .ok()
                != Some(&self.token)
        {
            return Err("portable-offline".into());
        }
        Ok(())
    }

    fn path(&self, raw: &str, writing: bool) -> String {
        let local = format!("host-{}:", self.host);
        if writing {
            let p = Path::new(raw);
            if let Ok(rest) = p.strip_prefix(&self.base) {
                return format!("usb:{}", rest.to_string_lossy().replace('\\', "/"));
            }
            if p.is_absolute() {
                return local + raw;
            }
        } else if let Some(rest) = raw.strip_prefix("usb:") {
            let mut path = self.base.clone();
            for part in rest.split('/') {
                if part.is_empty() {
                    continue;
                }
                if part == "." || part == ".." || part.contains([':', '\\']) {
                    return "offline:invalid".into();
                }
                path.push(part);
            }
            return path.to_string_lossy().into_owned();
        } else if let Some(path) = raw.strip_prefix(&local) {
            return path.into();
        }
        // A foreign host token is not an absolute path. Keep it round-trippable
        // for offline pinned workspaces without resolving a namesake on this PC.
        raw.into()
    }

    // Only transform known path fields. Markdown, draft text, titles, AI prompts,
    // identifiers and arbitrary preference strings must survive byte-for-byte.
    fn map(&self, v: &mut Value, writing: bool, field: &str) {
        match v {
            Value::String(s)
                if matches!(
                    field,
                    "root"
                        | "path"
                        | "sourcePath"
                        | "from"
                        | "to"
                        | "external"
                        | "expanded"
                        | "lastRoot"
                        | "recentRoots"
                        | "openTabs"
                        | "activeTab"
                        | "favorites"
                ) =>
            {
                *s = self.path(s, writing);
            }
            Value::Array(items) => {
                for item in items {
                    self.map(item, writing, field);
                }
            }
            Value::Object(obj) if matches!(field, "tabViews" | "favorites") => {
                for (key, mut value) in std::mem::take(obj) {
                    if field == "favorites" {
                        self.map(&mut value, writing, field)
                    }
                    obj.insert(self.path(&key, writing), value);
                }
            }
            Value::Object(obj) => {
                for (k, item) in obj {
                    self.map(item, writing, k);
                }
            }
            _ => {}
        }
    }
}

pub fn encode<T: Serialize>(data: &T) -> serde_json::Result<Vec<u8>> {
    encode_field(data, "")
}
pub fn encode_field<T: Serialize>(data: &T, field: &str) -> serde_json::Result<Vec<u8>> {
    let Some(p) = PROFILE.get() else {
        return serde_json::to_vec(data);
    };
    let mut v = serde_json::to_value(data)?;
    p.map(&mut v, true, field);
    serde_json::to_vec(&v)
}
pub fn decode<T: DeserializeOwned>(data: &[u8]) -> serde_json::Result<T> {
    decode_field(data, "")
}
pub fn decode_field<T: DeserializeOwned>(data: &[u8], field: &str) -> serde_json::Result<T> {
    let Some(p) = PROFILE.get() else {
        return serde_json::from_slice(data);
    };
    let mut v: Value = serde_json::from_slice(data)?;
    p.map(&mut v, false, field);
    serde_json::from_value(v)
}

#[tauri::command]
pub fn portable_preferences(
    update: Option<std::collections::BTreeMap<String, String>>,
) -> Result<Option<std::collections::BTreeMap<String, String>>, String> {
    let Some(profile) = PROFILE.get() else {
        return Ok(None);
    };
    let path = profile.data.join("editor.json");
    check(&path)?;
    if let Some(values) = update {
        let bytes = serde_json::to_vec(&values).map_err(|e| e.to_string())?;
        if bytes.len() > 2 * 1024 * 1024 {
            return Err("too-large".into());
        }
        crate::files::atomic_write(&path, &bytes)?;
        return Ok(None);
    }
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Some(Default::default())),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn profile(path: &Path, host: &str) -> Profile {
        Profile {
            base: path.to_owned(),
            data: path.join("data"),
            host: host.into(),
            token: "test".into(),
        }
    }
    #[test]
    fn replaced_or_missing_media_must_not_accept_writes() {
        let tmp = tempfile::tempdir().unwrap();
        let profile = profile(tmp.path(), "one");
        fs::create_dir(&profile.data).unwrap();
        let path = profile.base.join("doc.md");
        assert!(profile.internal(&profile.data.join("history/1.txt")));
        assert!(profile.internal(&profile.base.join("Runtime/res")));
        assert!(!profile.internal(&profile.base.join("notes/data/a.md")));
        assert!(profile.check(&path).is_err());
        fs::write(profile.data.join(".volume"), "test").unwrap();
        assert!(profile.check(&path).is_ok());
        fs::write(profile.data.join(".volume"), "different").unwrap();
        assert!(profile.check(&path).is_err());
        assert!(profile
            .check(&tmp.path().parent().unwrap().join("rescue.md"))
            .is_ok());
    }

    #[test]
    #[cfg(windows)]
    fn drive_letter_change_keeps_sibling_folders_and_sessions() {
        let a = profile(Path::new(r"E:\"), "first");
        let b = profile(Path::new(r"G:\"), "second");
        let mut settings = serde_json::json!({
            "lastRoot":r"E:\Notes","openTabs":[r"E:\Notes\文稿.md"],
            "recentRoots":[r"E:\Notes",r"C:\other"],
            "expanded":[r"E:\Notes\images"],"activeTab":r"E:\Notes\文稿.md"
        });
        a.map(&mut settings, true, "");
        b.map(&mut settings, false, "");
        assert_eq!(settings["lastRoot"], r"G:\Notes");
        assert_eq!(settings["openTabs"][0], r"G:\Notes\文稿.md");
        assert_eq!(settings["expanded"][0], r"G:\Notes\images");
        assert_eq!(settings["activeTab"], r"G:\Notes\文稿.md");
        assert_ne!(settings["recentRoots"][1], r"C:\other");
    }

    #[test]
    fn portable_round_trip_only_remaps_structural_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let a = profile(&tmp.path().join("E"), "one");
        let b = profile(&tmp.path().join("G"), "two");
        let file = a.base.join("笔记").join("a.md");
        let other = tmp.path().join("external/b.md");
        let mut v = serde_json::json!({"root":a.base,"tabs":[{"path":file}],"sourcePath":file,"text":file,"external":[other],"tabViews":{(file.to_str().unwrap()):{"cursor":9}},"from":file,"to":file});
        let original = v.clone();
        a.map(&mut v, true, "");
        assert_eq!(v["sourcePath"], "usb:笔记/a.md");
        b.map(&mut v, false, "");
        let next = b.base.join("笔记").join("a.md");
        assert_eq!(v["tabs"][0]["path"], next.to_str().unwrap());
        assert_eq!(v["tabViews"][next.to_str().unwrap()]["cursor"], 9);
        assert_eq!(v["text"], file.to_str().unwrap());
        assert!(!Path::new(v["external"][0].as_str().unwrap()).is_absolute());
        b.map(&mut v, true, "");
        a.map(&mut v, false, "");
        assert_eq!(v, original);
        assert_eq!(a.path("usb:../outside", false), "offline:invalid");
    }
}
