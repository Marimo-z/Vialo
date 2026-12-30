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
    pub encoding: String,
    pub large: bool,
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

#[cfg(test)]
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
    if lower.ends_with(".txt") || lower.ends_with(".md") || lower.ends_with(".markdown") {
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
    crate::portable::check(path)?;
    let parent = path.parent().ok_or_else(|| "bad-path".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    // Each writer owns its temporary name. A stale file from a crash (or
    // another process) must never be truncated or committed by this writer.
    let mut tmp = tempfile::Builder::new()
        .prefix(".vialo-")
        .suffix(".vialo-tmp")
        .make_in(parent, |name| OpenOptions::new().create_new(true).write(true).open(name))
        .map_err(|e| e.to_string())?;
    tmp.write_all(bytes).map_err(|e| e.to_string())?;
    tmp.as_file().sync_all().map_err(|e| e.to_string())?;
    let pending = tmp.into_temp_path();
    crate::portable::check(path)?;
    replace_file(&pending, path).map_err(|e| e.to_string())?;
    // Persist the renamed directory entry where the filesystem supports it.
    #[cfg(unix)]
    if let Ok(directory) = fs::File::open(parent) {
        let _ = directory.sync_all();
    }
    Ok(())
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
        if name.starts_with('.') || name == "node_modules" || crate::portable::internal(&entry.path()) {
            continue;
        }
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            return true;
        }
        if file_type.is_file() && (editable(Path::new(&name)) || is_image_path(Path::new(&name))) {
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
        if name.starts_with('.') || name == "node_modules" || crate::portable::internal(&entry.path()) {
            continue;
        }
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        let is_dir = file_type.is_dir();
        if !is_dir && (!file_type.is_file() || !(editable(Path::new(&name)) || is_image_path(Path::new(&name)))) {
            continue;
        }
        // list_dir already resolved the parent. Avoid opening every regular file
        // for canonicalization. Actual reads and writes still resolve allowed paths.
        let path = if is_dir {
            dunce::canonicalize(entry.path()).unwrap_or_else(|_| entry.path())
        } else {
            entry.path()
        };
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

pub fn editable(path: &Path) -> bool {
    is_markdown(path) || path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("txt"))
}

pub fn supported(path: &Path) -> bool {
    editable(path) || matches!(path.extension().unwrap_or_default().to_ascii_lowercase().to_str(),
        Some("json" | "yaml" | "yml" | "ini" | "log"))
}

fn codec(id: &str) -> Result<&'static encoding_rs::Encoding, String> {
    use encoding_rs::*;
    Ok(match id {
        "gbk" => GBK, "gb18030" => GB18030, "big5" => BIG5,
        "shift_jis" => SHIFT_JIS, "euc-jp" => EUC_JP, "euc-kr" => EUC_KR,
        "windows-1251" => WINDOWS_1251, "windows-1252" => WINDOWS_1252,
        "utf16le" => UTF_16LE, "utf16be" => UTF_16BE,
        "utf8" | "utf8-bom" => UTF_8,
        _ => return Err("unknown-encoding".into()),
    })
}

fn bom(id: &str) -> &'static [u8] {
    match id {
        "utf8-bom" => b"\xef\xbb\xbf",
        "utf16le" => b"\xff\xfe",
        "utf16be" => b"\xfe\xff",
        _ => b"",
    }
}

fn validate_text(text: &str) -> Result<(), String> {
    if text.bytes().any(|b| matches!(b, 0..=8 | 14..=26 | 28..=31)) {
        return Err("binary-file".into());
    }
    Ok(())
}

pub fn decode_as<'a>(bytes: &'a [u8], id: &str) -> Result<std::borrow::Cow<'a,str>, String> {
    let data = bytes.strip_prefix(bom(id)).ok_or("not-utf8")?;
    let enc = codec(id)?;
    let text = enc.decode_without_bom_handling_and_without_replacement(data).ok_or("not-utf8")?;
    validate_text(&text)?;
    if !id.starts_with("utf") {
        let (round, _, failed) = enc.encode(&text);
        if failed || round.as_ref() != data { return Err("not-utf8".into()); }
    }
    Ok(text)
}

pub fn decode_text(bytes: &[u8]) -> Result<(std::borrow::Cow<'_, str>, &'static str), String> {
    decode_preferred(bytes, None)
}

fn decode_preferred<'a>(bytes: &'a [u8], preferred: Option<&str>) -> Result<(std::borrow::Cow<'a,str>, &'static str), String> {
    for id in ["utf8-bom", "utf16le", "utf16be"] {
        if bytes.starts_with(bom(id)) { return Ok((decode_as(bytes,id)?, id)); }
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        validate_text(text)?;
        return Ok((text.into(),"utf8"));
    }
    if bytes.contains(&0) { return Err("binary-file".into()); }
    let legacy = ["gbk","gb18030","big5","shift_jis","euc-jp","euc-kr","windows-1252","windows-1251"];
    for id in legacy.iter().copied().filter(|id| Some(*id)==preferred)
        .chain(legacy.into_iter().filter(|id| Some(*id)!=preferred)) {
        if let Ok(value) = decode_as(bytes,id) { return Ok((value,id)); }
    }
    Err("not-utf8".into())
}

pub fn read_note_at(path: &Path) -> Result<NoteDto, String> {
    read_body(path, is_markdown(path))
}

// History bodies have a .txt storage suffix regardless of source format.
pub fn read_body(path: &Path, markdown: bool) -> Result<NoteDto, String> {
    read_with_encoding(path, markdown, None, None)
}

pub fn read_with_encoding(path: &Path, markdown: bool, preferred: Option<&str>, forced: Option<&str>) -> Result<NoteDto, String> {
    use std::io::Read;
    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    let max = if markdown { u64::MAX } else { 30 * 1024 * 1024 };
    let meta = file.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > max { return Err("text-too-large".into()); }
    let mut bytes = Vec::new();
    file.take(max.saturating_add(1)).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max { return Err("text-too-large".into()); }
    let (decoded, encoding) = match forced {
        Some(id) => (decode_as(&bytes,id)?,id),
        None => decode_preferred(&bytes,preferred)?,
    };
    Ok(NoteDto {
        text: normalize_to_lf(&decoded),
        line_ending: detect_line_ending(&decoded).as_str().into(),
        encoding: encoding.into(),
        large: !markdown && bytes.len() > 10 * 1024 * 1024,
    })
}

pub fn encode_note(text: &str, ending: LineEnding, encoding: &str) -> Result<Vec<u8>, String> {
    validate_text(text)?;
    let value = encode_newlines(text, ending);
    if encoding == "utf8" { return Ok(value.into_bytes()); }
    let mut bytes = bom(encoding).to_vec();
    if encoding == "utf16le" || encoding == "utf16be" {
        bytes.extend(value.encode_utf16().flat_map(|unit| if encoding == "utf16le" { unit.to_le_bytes() } else { unit.to_be_bytes() }));
    } else {
        let enc = codec(encoding)?;
        let (data, _, failed) = enc.encode(&value);
        if failed || enc.decode_without_bom_handling_and_without_replacement(&data).as_deref() != Some(value.as_str()) {
            return Err("gbk-unrepresentable".into());
        }
        bytes.extend_from_slice(&data);
    }
    Ok(bytes)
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

// Refuse oversized raster headers before passing the URL to WebView. Unknown
// variants and SVG still have the viewer's natural-dimension guard.
pub fn check_preview_size(path: &Path, size: u64) -> Result<(), String> {
    use std::io::Read;
    if size > 20 * 1024 * 1024 { return Err("too-large".into()); }
    let mut header = Vec::new();
    fs::File::open(path).and_then(|file| file.take(65536).read_to_end(&mut header))
        .map_err(|e| e.to_string())?;
    if let Some((w, h)) = raster_size(&header) {
        if u64::from(w) * u64::from(h) > 40_000_000 { return Err("too-large".into()); }
    }
    Ok(())
}

fn raster_size(bytes: &[u8]) -> Option<(u32, u32)> {
    let word = |i| u16::from_le_bytes([bytes[i], bytes[i+1]]) as u32;
    if bytes.len() >= 24 && bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some((u32::from_be_bytes(bytes[16..20].try_into().ok()?),
            u32::from_be_bytes(bytes[20..24].try_into().ok()?)));
    }
    if bytes.len() >= 10 && bytes.starts_with(b"GIF8") { return Some((word(6), word(8))); }
    if bytes.len() >= 26 && bytes.starts_with(b"BM") && word(14) >= 40 {
        return Some((u32::from_le_bytes(bytes[18..22].try_into().ok()?),
            i32::from_le_bytes(bytes[22..26].try_into().ok()?).unsigned_abs()));
    }
    if bytes.len() >= 30 && &bytes[8..16] == b"WEBPVP8X" {
        return Some((1 + word(24) + ((bytes[26] as u32) << 16),
            1 + word(27) + ((bytes[29] as u32) << 16)));
    }
    if bytes.starts_with(&[0xff, 0xd8]) {
        let mut i = 2;
        while bytes.get(i) == Some(&0xff) {
            i += 1;
            if bytes.get(i) == Some(&0xff) { continue; }
            let marker = *bytes.get(i)?;
            let len = u16::from_be_bytes(bytes.get(i+1..i+3)?.try_into().ok()?) as usize;
            if len < 2 || marker == 0xda { break; }
            if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
                return Some((u16::from_be_bytes(bytes.get(i+6..i+8)?.try_into().ok()?) as u32,
                    u16::from_be_bytes(bytes.get(i+4..i+6)?.try_into().ok()?) as u32));
            }
            i += len + 1;
        }
    }
    None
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
    pub preferred: Option<String>,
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
                if !should_skip_dir(&name) && !crate::portable::internal(&path) {
                    stack.push(path);
                }
                continue;
            }
            if !file_type.is_file() || !editable(&path) {
                continue;
            }
            let decoded;
            let text = if let Some(draft) = options.drafts.get(&path_string(&path)) {
                draft.as_str()
            } else {
                if entry.metadata().map_or(true, |m| m.len() > 2 * 1024 * 1024) { continue; }
                let Ok(data) = fs::read(&path) else { continue };
                let Ok((value, _)) = decode_preferred(&data,options.preferred.as_deref()) else { continue };
                decoded = value.into_owned();
                decoded.as_str()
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
    fn stale_temporary_file_is_not_reused() {
        let dir = tempfile::tempdir().unwrap();
        let stale = dir.path().join("note.md.vialo-tmp");
        fs::write(&stale, b"interrupted").unwrap();
        let file = dir.path().join("note.md");
        atomic_write(&file, b"committed").unwrap();
        assert_eq!(fs::read(file).unwrap(), b"committed");
        assert_eq!(fs::read(stale).unwrap(), b"interrupted");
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
            preferred: None, sensitive: true, regex: true,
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

#[cfg(test)]
mod text_tests {
    use super::*;

    #[test]
    fn preview_rejects_oversize_and_handles_short_headers() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("large.gif");
        fs::write(&p, b"GIF89a\xff\xff\xff\xff").unwrap();
        assert_eq!(check_preview_size(&p, 10).unwrap_err(), "too-large");
        assert_eq!(raster_size(b"\xff\xd8\xff\xc0"), None);
        assert_eq!(raster_size(b"\xff\xd8\xff\xc0\x00\x11\x08\x00\x40\x00\x80"), Some((128,64)));
        assert_eq!(check_preview_size(&p, 21 * 1024 * 1024).unwrap_err(), "too-large");
    }

    #[test]
    fn international_roundtrip() {
        for (id, text) in [("utf16le","写作😀"),("utf16be","한글"),("gb18030","中文😀"),("big5","繁體"),("shift_jis","日本語"),("euc-jp","日本語"),("euc-kr","한국어"),("windows-1251","Привет"),("windows-1252","café")] {
            let bytes = encode_note(text, LineEnding::Lf, id).unwrap();
            assert_eq!(decode_preferred(&bytes,Some(id)).unwrap().0,text);
            assert_eq!(decode_as(&bytes,id).unwrap(),text);
        }
    }

    #[test]
    fn strict_encoding_round_trip() {
        for encoding in ["utf8", "utf8-bom", "gbk"] {
            let bytes = encode_note("记录\n会议", LineEnding::Crlf, encoding).unwrap();
            let (decoded, found) = decode_text(&bytes).unwrap();
            assert_eq!(found, encoding);
            assert_eq!(decoded, "记录\r\n会议");
        }
        assert!(encode_note("✅", LineEnding::Lf, "gbk").is_err());
        assert!(decode_text(b"a\0b").is_err());
        assert!(decode_as(&[0x81], "gbk").is_err());
    }

    #[test]
    fn mixed_directory_lists_and_searches_only_notes_and_txt() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["one.md", "two.TXT", "three.log", "four.json", "five.ini", "six.yml"] {
            fs::write(dir.path().join(name), encode_note("会议记录", LineEnding::Lf, "gbk").unwrap()).unwrap();
        }
        fs::write(dir.path().join("sample.PNG"), b"").unwrap();
        assert_eq!(list_children(dir.path()).unwrap().len(), 3);
        let hits = search_notes(dir.path(), "会议", 10, || true).unwrap();
        assert_eq!(hits.len(), 2);
        assert!(hits.iter().any(|hit| hit.path.ends_with("two.TXT")));
    }

    #[test]
    fn file_roles_and_size_guard() {
        assert_eq!(ensure_markdown_name("中文.TXT"), "中文.TXT");
        for name in ["a.LOG","a.json","a.ini","a.yml","a.yaml"] {
            assert!(supported(Path::new(name)) && !editable(Path::new(name)));
        }
        let path = std::env::temp_dir().join(format!("vialo-limit-{}.log", std::process::id()));
        let f = fs::File::create_new(&path).unwrap();
        f.set_len(31 * 1024 * 1024).unwrap();
        drop(f);
        let result = read_note_at(&path);
        fs::remove_file(&path).unwrap();
        assert_eq!(result.err().as_deref(), Some("text-too-large"));
    }
}
