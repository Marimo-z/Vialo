use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use base64::Engine;
use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LineEnding {
    Lf,
    Crlf,
}

impl LineEnding {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Lf => "lf",
            Self::Crlf => "crlf",
        }
    }

    pub fn parse(value: &str) -> Self {
        if value == "crlf" {
            Self::Crlf
        } else {
            Self::Lf
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryDto {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub has_children: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteDto {
    pub text: String,
    pub line_ending: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BytesDto {
    pub base64: String,
    pub mime: String,
    pub bytes: u64,
}

pub fn path_string(path: &Path) -> String {
    dunce::simplified(path).to_string_lossy().into_owned()
}

pub fn decode_utf8(bytes: &[u8]) -> Result<&str, String> {
    if bytes.starts_with(&[0xFF, 0xFE])
        || bytes.starts_with(&[0xFE, 0xFF])
        || bytes.starts_with(&[0x00, 0x00, 0xFE, 0xFF])
    {
        return Err("not-utf8".into());
    }
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    std::str::from_utf8(bytes).map_err(|_| "not-utf8".into())
}

pub fn strip_bom(text: &str) -> &str {
    text.strip_prefix('\u{feff}').unwrap_or(text)
}

pub fn detect_line_ending(raw: &str) -> LineEnding {
    if raw.contains("\r\n") {
        LineEnding::Crlf
    } else {
        LineEnding::Lf
    }
}

pub fn normalize_to_lf(raw: &str) -> String {
    raw.replace("\r\n", "\n").replace('\r', "\n")
}

pub fn encode_newlines(text_lf: &str, ending: LineEnding) -> String {
    let lf = normalize_to_lf(text_lf);
    match ending {
        LineEnding::Lf => lf,
        LineEnding::Crlf => lf.replace('\n', "\r\n"),
    }
}

pub fn validate_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty()
        || name == "."
        || name == ".."
        || name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
    {
        return Err("bad-name".into());
    }
    Ok(())
}

pub fn ensure_markdown_name(name: &str) -> String {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".md") || lower.ends_with(".markdown") {
        name.to_string()
    } else {
        format!("{name}.md")
    }
}

fn peel_existing(path: &Path) -> Result<(PathBuf, Vec<std::ffi::OsString>), String> {
    let mut tail = Vec::new();
    let mut current = path.to_path_buf();
    for _ in 0..64 {
        if current.exists() {
            tail.reverse();
            return Ok((current, tail));
        }
        let Some(name) = current.file_name() else {
            return Err("bad-path".into());
        };
        tail.push(name.to_os_string());
        let Some(parent) = current.parent() else {
            return Err("bad-path".into());
        };
        if parent == current {
            return Err("bad-path".into());
        }
        current = parent.to_path_buf();
    }
    Err("bad-path".into())
}

pub fn resolve_under_root(root: &Path, candidate: &Path) -> Result<PathBuf, String> {
    let root_canon = dunce::canonicalize(root).map_err(|error| error.to_string())?;
    if !candidate.is_absolute() {
        return Err("absolute-path".into());
    }
    let full = if candidate.exists() {
        dunce::canonicalize(candidate).map_err(|error| error.to_string())?
    } else {
        let (existing, tail) = peel_existing(candidate)?;
        let base = dunce::canonicalize(&existing).map_err(|error| error.to_string())?;
        tail.into_iter()
            .fold(base, |path, segment| path.join(segment))
    };
    if !full.starts_with(&root_canon) {
        return Err("outside".into());
    }
    Ok(full)
}

pub fn resolve_allowed(roots: &[PathBuf], candidate: &Path) -> Result<PathBuf, String> {
    if roots.is_empty() {
        return Err("no-root".into());
    }
    for root in roots {
        if let Ok(resolved) = resolve_under_root(root, candidate) {
            return Ok(resolved);
        }
    }
    Err("outside".into())
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| "bad-path".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let mut temporary_name = path
        .file_name()
        .ok_or_else(|| "bad-path".to_string())?
        .to_os_string();
    temporary_name.push(".vialo-tmp");
    let temporary = path.with_file_name(temporary_name);
    let result = (|| -> Result<(), String> {
        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&temporary)
            .map_err(|error| error.to_string())?;
        file.write_all(bytes).map_err(|error| error.to_string())?;
        file.sync_all().map_err(|error| error.to_string())?;
        drop(file);
        replace_file(&temporary, path).map_err(|error| error.to_string())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

#[cfg(windows)]
fn replace_file(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn MoveFileExW(existing: *const u16, new: *const u16, flags: u32) -> i32;
        fn GetLastError() -> u32;
    }
    const MOVEFILE_REPLACE_EXISTING: u32 = 1;
    const MOVEFILE_WRITE_THROUGH: u32 = 8;
    fn wide(path: &Path) -> Vec<u16> {
        path.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }
    let from_wide = wide(from);
    let to_wide = wide(to);
    let ok = unsafe {
        MoveFileExW(
            from_wide.as_ptr(),
            to_wide.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if ok == 0 {
        Err(io::Error::from_raw_os_error(
            unsafe { GetLastError() } as i32
        ))
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn replace_file(from: &Path, to: &Path) -> io::Result<()> {
    fs::rename(from, to)
}

fn dir_has_visible_children(dir: &Path) -> bool {
    let Ok(reader) = fs::read_dir(dir) else {
        return false;
    };
    for entry in reader.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            return true;
        }
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".md") || lower.ends_with(".markdown") {
            return true;
        }
    }
    false
}

pub fn list_children(dir: &Path) -> Result<Vec<DirEntryDto>, String> {
    let mut entries = Vec::new();
    for entry in fs::read_dir(dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        let is_dir = file_type.is_dir();
        if !is_dir {
            let lower = name.to_ascii_lowercase();
            if !lower.ends_with(".md") && !lower.ends_with(".markdown") {
                continue;
            }
        }
        let path = dunce::canonicalize(entry.path()).unwrap_or_else(|_| entry.path());
        let has_children = is_dir && dir_has_visible_children(&path);
        entries.push(DirEntryDto {
            name,
            path: path_string(&path),
            is_dir,
            has_children,
        });
    }
    entries.sort_by_cached_key(|entry| (!entry.is_dir, entry.name.to_lowercase()));
    Ok(entries)
}

pub fn read_note_at(path: &Path) -> Result<NoteDto, String> {
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    let decoded = decode_utf8(&bytes)?;
    let ending = detect_line_ending(decoded);
    Ok(NoteDto {
        text: normalize_to_lf(strip_bom(decoded)),
        line_ending: ending.as_str().into(),
    })
}

pub fn write_note_at(path: &Path, text: &str, ending: LineEnding) -> Result<(), String> {
    let encoded = encode_newlines(text, ending);
    atomic_write(path, encoded.as_bytes())
}

pub fn mime_for(path: &Path) -> String {
    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "html" | "htm" => "text/html",
        _ => "application/octet-stream",
    }
    .into()
}

pub fn is_image_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"
    )
}

pub fn clean_image_ext(ext: &str) -> String {
    match ext
        .trim()
        .trim_start_matches('.')
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => "jpg".into(),
        "gif" => "gif".into(),
        "webp" => "webp".into(),
        "bmp" => "bmp".into(),
        "svg" => "svg".into(),
        _ => "png".into(),
    }
}

/// Resolve a local image for preview/export. Workspace roots stay preferred; absolute
/// image paths outside the workspace are still readable when the file exists.
pub fn resolve_image_file(roots: &[PathBuf], candidate: &Path) -> Result<PathBuf, String> {
    if let Ok(resolved) = resolve_allowed(roots, candidate) {
        if resolved.is_file() && is_image_path(&resolved) {
            return Ok(resolved);
        }
        if !resolved.is_file() {
            return Err("missing".into());
        }
        return Err("bad-image".into());
    }
    if !candidate.is_absolute() {
        return Err("outside".into());
    }
    let canonical = if candidate.exists() {
        dunce::canonicalize(candidate).map_err(|error| error.to_string())?
    } else {
        return Err("missing".into());
    };
    if !canonical.is_file() {
        return Err("missing".into());
    }
    if !is_image_path(&canonical) {
        return Err("bad-image".into());
    }
    Ok(canonical)
}

pub fn encode_base64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

pub fn decode_base64(value: &str) -> Result<Vec<u8>, String> {
    base64::engine::general_purpose::STANDARD
        .decode(value.trim())
        .map_err(|_| "bad-image".into())
}

pub fn read_bytes_at(path: &Path) -> Result<BytesDto, String> {
    let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
    if metadata.len() > 20 * 1024 * 1024 {
        return Err("too-large".into());
    }
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    Ok(BytesDto {
        base64: encode_base64(&bytes),
        mime: mime_for(path),
        bytes: metadata.len(),
    })
}

pub fn reveal_in_file_manager(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let argument = format!("/select,{}", path.display());
        std::process::Command::new("explorer")
            .raw_arg(argument)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|error| error.to_string())?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(path)
            .spawn()
            .map_err(|error| error.to_string())?;
        Ok(())
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = path;
        Err("unsupported".into())
    }
}

pub fn sanitize_file_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
        || trimmed == "."
        || trimmed == ".."
    {
        return Err("bad-name".into());
    }
    Ok(trimmed.to_string())
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub column: usize,
    pub highlight: Option<(usize, usize)>,
    pub path: String,
    pub line: u32,
    pub text: String,
}

pub(crate) fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("markdown"))
}

fn should_skip_dir(name: &str) -> bool {
    matches!(
        name,
        ".git" | "node_modules" | "target" | "dist" | ".vialo" | ".trash"
    ) || name.starts_with('.')
}

#[derive(Default, serde::Deserialize)]
pub struct SearchOptions {
    pub sensitive: bool,
    pub regex: bool,
    pub drafts: std::collections::HashMap<String, String>,
}

#[cfg(test)]
fn search_notes(root: &Path, query: &str, limit: usize, still_current: impl FnMut() -> bool) -> Result<Vec<SearchHit>, String> {
    search_with_options(root, query, limit, SearchOptions::default(), still_current)
}

pub fn search_with_options(
    root: &Path,
    query: &str,
    limit: usize,
    options: SearchOptions,
    mut still_current: impl FnMut() -> bool,
) -> Result<Vec<SearchHit>, String> {
    let needle = query.trim();
    if limit == 0 || needle.is_empty() {
        return Ok(Vec::new());
    }
    let pattern = if options.regex { needle.to_owned() } else { regex::escape(needle) };
    let matcher = regex::RegexBuilder::new(&pattern)
        .case_insensitive(!options.sensitive).size_limit(2_000_000)
        .build().map_err(|_| "invalid-pattern")?;
    let mut hits = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    let mut checked = 0usize;
    while let Some(dir) = stack.pop() {
        if !still_current() {
            return Ok(Vec::new());
        }
        let entries = fs::read_dir(&dir).map_err(|error| error.to_string())?;
        for entry in entries.flatten() {
            checked += 1;
            if checked.is_multiple_of(32) && !still_current() {
                return Ok(Vec::new());
            }
            let path = entry.path();
            let file_type = entry.file_type().map_err(|error| error.to_string())?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if file_type.is_dir() {
                if !should_skip_dir(&name) {
                    stack.push(path);
                }
                continue;
            }
            if !file_type.is_file() || !is_markdown(&path) {
                continue;
            }
            let bytes;
            let text = if let Some(draft) = options.drafts.get(&path_string(&path)) {
                draft.as_str()
            } else {
                if entry.metadata().map_or(true, |m| m.len() > 2 * 1024 * 1024) { continue; }
                let Ok(data) = fs::read(&path) else { continue };
                bytes = data;
                let Ok(text) = decode_utf8(&bytes) else { continue };
                text
            };
            let body = strip_bom(text);
            for (index, line) in body.lines().enumerate() {
                if index.is_multiple_of(512) && !still_current() {
                    return Ok(Vec::new());
                }
                if let Some(found) = matcher.find(line) {
                    let offset = found.start();
                    // Keep the first match visible even on long, unwrapped lines.
                    let start = line[..offset]
                        .char_indices()
                        .rev()
                        .nth(11)
                        .map_or(0, |(i, _)| i);
                    let ellipsis = if start > 0 { "…" } else { "" };
                    let matched: String = found.as_str().chars().take(120).collect();
                    let end = offset + matched.len();
                    let before = line[start..offset].trim_start();
                    let after: String = line[end..].chars().take(120).collect();
                    hits.push(SearchHit {
                        column: line[..offset].encode_utf16().count(),
                        highlight: options.regex.then(|| (
                            ellipsis.encode_utf16().count() + before.encode_utf16().count(),
                            matched.encode_utf16().count(),
                        )),
                        path: path_string(&path),
                        line: (index + 1) as u32,
                        text: format!(
                            "{ellipsis}{before}{}{}",
                            &line[offset..end],
                            after.trim_end()
                        ),
                    });
                    if hits.len() >= limit {
                        return Ok(hits);
                    }
                }
            }
        }
    }
    Ok(hits)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn recognizes_only_markdown_extensions() {
        assert!(is_markdown(Path::new("draft.MD")));
        assert!(is_markdown(Path::new("draft.Markdown")));
        assert!(!is_markdown(Path::new("draft.md.bak")));
        assert!(!is_markdown(Path::new("draft")));
    }

    #[test]
    fn rejects_paths_that_escape_the_root() {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path().join("notes");
        fs::create_dir(&root).unwrap();
        fs::write(root.join("a.md"), "hi").unwrap();
        fs::write(directory.path().join("secret.md"), "no").unwrap();

        let inside = resolve_under_root(&root, &root.join("a.md")).unwrap();
        assert!(inside.ends_with("a.md"));

        let sneaky = root.join("..").join("secret.md");
        assert!(resolve_under_root(&root, &sneaky).is_err());
    }

    #[test]
    fn allows_a_new_file_inside_the_root() {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path().join("notes");
        fs::create_dir(&root).unwrap();
        let destination = root.join("assets").join("new.md");
        let resolved = resolve_under_root(&root, &destination).unwrap();
        assert!(resolved.ends_with(Path::new("assets").join("new.md")));
    }

    #[test]
    fn preserves_crlf_and_strips_bom() {
        assert_eq!(detect_line_ending("a\r\nb\n"), LineEnding::Crlf);
        assert_eq!(detect_line_ending("a\nb"), LineEnding::Lf);
        assert_eq!(encode_newlines("a\nb\n", LineEnding::Crlf), "a\r\nb\r\n");
        assert_eq!(normalize_to_lf("a\r\nb\r\n"), "a\nb\n");
        assert_eq!(strip_bom("\u{feff}hello"), "hello");
        assert!(decode_utf8(&[0xFF, 0xFE, 0x61, 0x00]).is_err());
        assert_eq!(decode_utf8(&[0xEF, 0xBB, 0xBF, b'h', b'i']).unwrap(), "hi");
    }

    #[test]
    fn atomic_write_replaces_existing_bytes() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("note.md");
        atomic_write(&path, b"one").unwrap();
        atomic_write(&path, b"two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert!(!path.with_file_name("note.md.vialo-tmp").exists());
    }

    #[test]
    #[ignore = "manual disk benchmark"]
    fn benchmark_thousand_notes() {
        let temp = tempfile::tempdir().unwrap();
        for n in 0..1000 {
            fs::write(temp.path().join(format!("{n}.md")), format!("# Note {n}\n{}\nitem-{n:04}", "写作".repeat(128))).unwrap();
        }
        let mut times = vec![];
        for n in 0..100 {
            let start = std::time::Instant::now();
            assert_eq!(search_notes(temp.path(), &format!("item-{n:04}"), 200, || true).unwrap().len(), 1);
            times.push(start.elapsed());
        }
        times.sort();
        println!("1000 notes, 100 searches, P95 {:?}", times[94]);
    }

    #[test]
    fn search_drafts_with_regex_and_utf16_positions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.md");
        fs::write(&path, "old").unwrap();
        let options = SearchOptions {
            sensitive: true, regex: true,
            drafts: [(path_string(&path), "😀 foo Foo2".into())].into(),
        };
        let hits = search_with_options(dir.path(), r"Foo\d$", 10, options, || true).unwrap();
        assert_eq!(hits[0].column, 7);
        assert_eq!(hits[0].highlight, Some((7, 4)));
        assert!(search_with_options(dir.path(), "[", 10, SearchOptions { regex: true, ..Default::default() }, || true).is_err());
    }

    #[test]
    fn search_notes_finds_matching_lines() {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path().join("notes");
        fs::create_dir(&root).unwrap();
        fs::create_dir(root.join(".git")).unwrap();
        fs::write(root.join(".git").join("secret.md"), "needle hidden").unwrap();
        fs::write(root.join("a.md"), "hello\nfind me here\nbye").unwrap();
        fs::write(root.join("b.md"), "nothing").unwrap();
        let hits = search_notes(&root, "FIND ME", 50, || true).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].line, 2);
        let cancelled = search_notes(&root, "FIND ME", 50, || false).unwrap();
        assert!(cancelled.is_empty());
        assert!(hits[0].text.contains("find me"));
        fs::write(
            root.join("long.md"),
            format!("{}中文 A+B", "段落".repeat(200)),
        )
        .unwrap();
        let hits = search_notes(&root, "中文 a+b", 1, || true).unwrap();
        assert!(hits[0].text.ends_with("中文 A+B"));
        assert!(hits[0].text.starts_with('…'));
        fs::remove_file(root.join("long.md")).unwrap();
        fs::write(root.join("c.md"), "正文\n中文 Markdown").unwrap();
        assert!(search_notes(&root, "中文", 0, || true).unwrap().is_empty());
        for query in ["中文", "中文 MARKdown"] {
            let hits = search_notes(&root, query, 1, || true).unwrap();
            assert_eq!(hits[0].text, "中文 Markdown");
            assert_eq!(hits[0].line, 2);
        }
    }
}
