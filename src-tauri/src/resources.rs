use crate::files::{self, LineEnding};
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

const INLINE_LIMIT: u64 = 5 * 1024 * 1024;

#[derive(Deserialize)]
pub struct ImageEdit {
    from: usize,
    to: usize,
    source: String,
}

#[derive(Clone, Copy)]
pub enum Format<'a> {
    Note(LineEnding, &'a str),
    Html,
}

#[derive(Default)]
struct Copies {
    created: Vec<PathBuf>,
    new_dir: Option<PathBuf>,
    occupied: Option<HashSet<String>>,
    assigned: HashSet<String>,
}

impl Drop for Copies {
    fn drop(&mut self) {
        for path in &self.created {
            let _ = fs::remove_file(path);
        }
        if let Some(dir) = &self.new_dir {
            let _ = fs::remove_dir(dir); // Only if still empty.
        }
    }
}

impl Copies {
    fn copy(&mut self, parent: &Path, source: &Path) -> Result<String, String> {
        let assets = parent.join("assets");
        match fs::create_dir(&assets) {
            Ok(()) => self.new_dir = Some(assets.clone()),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e.to_string()),
        }
        // Never follow an assets symlink/junction into another folder.
        let dir = dunce::canonicalize(&assets).map_err(|e| e.to_string())?;
        if dir != assets || !dir.is_dir() {
            return Err("outside".into());
        }
        // A bundle made on a case-sensitive disk must also unpack on Windows/macOS.
        if self.occupied.is_none() {
            let names = fs::read_dir(&dir)
                .map_err(|e| e.to_string())?
                .map(|entry| entry.map(|e| e.file_name().to_string_lossy().to_lowercase()))
                .collect::<io::Result<HashSet<_>>>()
                .map_err(|e| e.to_string())?;
            self.occupied = Some(names);
        }
        let clean = |c: char| {
            if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        };
        let stem: String = source
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("image")
            .chars()
            .take(56)
            .map(clean)
            .collect();
        let ext = source
            .extension()
            .and_then(|s| s.to_str())
            .ok_or("bad-image")?;
        let mut staged = None;
        for n in 1.. {
            let name = if n == 1 {
                format!("{stem}.{ext}")
            } else {
                format!("{stem}-{n}.{ext}")
            };
            let path = dir.join(files::sanitize_file_name(&name)?);
            let folded = name.to_lowercase();
            if self.assigned.contains(&folded) {
                continue;
            }
            if path == source {
                self.assigned.insert(folded);
                return Ok(format!("assets/{name}"));
            }
            if self
                .occupied
                .as_ref()
                .is_some_and(|names| names.contains(&folded))
            {
                continue;
            }
            let file = match staged.take() {
                Some(file) => file,
                None => {
                    let mut file = NamedTempFile::new_in(&dir).map_err(|e| e.to_string())?;
                    io::copy(
                        &mut File::open(source).map_err(|e| e.to_string())?,
                        &mut file,
                    )
                    .map_err(|e| e.to_string())?;
                    file.as_file().sync_all().map_err(|e| e.to_string())?;
                    file
                }
            };
            match file.persist_noclobber(&path) {
                Ok(_) => {
                    self.created.push(path);
                    self.assigned.insert(folded);
                    return Ok(format!("assets/{name}"));
                }
                Err(e) if e.error.kind() == io::ErrorKind::AlreadyExists => staged = Some(e.file),
                Err(e) => return Err(e.error.to_string()),
            }
        }
        unreachable!()
    }
}

fn resolve_image(
    roots: &[PathBuf],
    base: Option<&Path>,
    source: &str,
    format: Format,
) -> Result<PathBuf, String> {
    let path = Path::new(source);
    let candidate = if path.is_absolute() && matches!(format, Format::Html) {
        path.to_owned()
    } else {
        if path.is_absolute()
            || path.has_root()
            || path
                .components()
                .any(|c| matches!(c, std::path::Component::Prefix(_)))
        {
            return Err("outside".into());
        }
        base.ok_or("no-root")?.join(path)
    };
    // Match expose_image and the previous HTML exporter: a note can refer to
    // ../pictures outside its opened folder. Only canonical image files are
    // portable; this doesn't authorize that folder as a new workspace root.
    files::resolve_image_file(roots, &candidate)
}

/// Assets are published without replacement before the final atomic document rename.
/// A failure/cancel therefore never truncates an existing document or overwrites its assets.
pub fn write_bundle(
    roots: &[PathBuf],
    note: Option<&Path>,
    destination: &Path,
    text: &str,
    edits: &[ImageEdit],
    format: Format,
) -> Result<Vec<String>, String> {
    let parent =
        dunce::canonicalize(destination.parent().ok_or("bad-path")?).map_err(|e| e.to_string())?;
    let base = note.and_then(Path::parent);
    let unchanged = matches!(format, Format::Note(..))
        && (base.is_none()
            || base.and_then(|p| dunce::canonicalize(p).ok()).as_ref() == Some(&parent));
    let edits = if unchanged { &[][..] } else { edits };
    let mut copies = Copies::default();
    let mut cache = HashMap::<PathBuf, String>::new();
    let mut names = Vec::new();
    let mut body = String::new();
    let mut position = 0;
    let mut utf16 = 0;
    let mut byte = |offset: usize| -> Result<usize, String> {
        while utf16 < offset {
            let ch = text[position..].chars().next().ok_or("bad-image-range")?;
            position += ch.len_utf8();
            utf16 += ch.len_utf16();
        }
        if offset == utf16 {
            Ok(position)
        } else {
            Err("bad-image-range".into())
        }
    };
    let mut last = 0;
    for edit in edits {
        let from = byte(edit.from)?;
        let to = byte(edit.to)?;
        if from < last || to <= from {
            return Err("bad-image-range".into());
        }
        let resource = (|| {
            let source = resolve_image(roots, base, &edit.source, format)?;
            if source == destination {
                return Err("bad-path".into());
            }
            if !cache.contains_key(&source) {
                let src = if matches!(format, Format::Html)
                    && fs::metadata(&source).map_err(|e| e.to_string())?.len() <= INLINE_LIMIT
                {
                    let bytes = fs::read(&source).map_err(|e| e.to_string())?;
                    format!(
                        "data:{};base64,{}",
                        files::mime_for(&source),
                        files::encode_base64(&bytes)
                    )
                } else {
                    copies.copy(&parent, &source)?
                };
                cache.insert(source.clone(), src);
            }
            Ok::<_, String>(source)
        })()
        .map_err(|reason| format!("image-resource\n{reason}\n{}", edit.source))?;
        let src = &cache[&resource];
        body.push_str(&text[last..from]);
        body.push_str(src);
        if matches!(format, Format::Note(..)) {
            names.push(src.clone());
        }
        last = to;
    }
    body.push_str(&text[last..]);
    let body = if let Format::Note(ending, encoding) = format {
        let data = files::encode_note(&body, ending, encoding)?;
        if !files::is_markdown(destination) && data.len() > 30 * 1024 * 1024 { return Err("text-too-large".into()); }
        data
    } else { body.into_bytes() };
    let mut file = NamedTempFile::new_in(&parent).map_err(|e| e.to_string())?;
    file.write_all(&body).map_err(|e| e.to_string())?;
    file.as_file().sync_all().map_err(|e| e.to_string())?;
    file.persist(destination).map_err(|e| e.error.to_string())?;
    copies.created.clear();
    copies.new_dir = None;
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn edits(text: &str, paths: &[&str]) -> Vec<ImageEdit> {
        paths
            .iter()
            .scan(0, |pos, &path| {
                let at = *pos + text[*pos..].find(path).unwrap();
                *pos = at + path.len();
                let from = text[..at].encode_utf16().count();
                Some(ImageEdit {
                    from,
                    to: from + path.encode_utf16().count(),
                    source: path.into(),
                })
            })
            .collect()
    }

    #[test]
    fn relocating_notes_avoids_existing_names_and_preserves_original_files() {
        let tmp = tempdir().unwrap();
        let old = tmp.path().join("old");
        let new = tmp.path().join("new");
        for dir in [old.join("a"), old.join("b"), new.join("assets")] {
            fs::create_dir_all(dir).unwrap();
        }
        fs::write(old.join("a/plot.png"), b"a").unwrap();
        fs::write(old.join("b/plot.png"), b"b").unwrap();
        fs::write(new.join("assets/plot.png"), b"existing").unwrap();
        let note = old.join("orig.md");
        let dest = new.join("copy.md");
        let text = "📷 ![](a/plot.png)\n<img src='b/plot.png'>\n![again](a/plot.png)";
        fs::write(&note, text).unwrap();
        let images = edits(text, &["a/plot.png", "b/plot.png", "a/plot.png"]);
        let names = write_bundle(
            &[old.clone()],
            Some(&note),
            &dest,
            text,
            &images,
            Format::Note(LineEnding::Crlf, "utf8"),
        )
        .unwrap();
        assert_eq!(
            names,
            [
                "assets/plot-2.png",
                "assets/plot-3.png",
                "assets/plot-2.png"
            ]
        );
        assert_eq!(
            fs::read_to_string(&dest).unwrap(),
            text.replace("a/plot.png", &names[0])
                .replace("b/plot.png", &names[1])
                .replace('\n', "\r\n")
        );
        assert_eq!(fs::read(new.join(&names[0])).unwrap(), b"a");
        assert_eq!(fs::read(new.join(&names[1])).unwrap(), b"b");
        assert_eq!(fs::read(new.join("assets/plot.png")).unwrap(), b"existing");
        assert_eq!(fs::read_to_string(&note).unwrap(), text);
        let same_dir = old.join("same.md");
        assert!(write_bundle(
            &[old],
            Some(&note),
            &same_dir,
            text,
            &images,
            Format::Note(LineEnding::Lf, "utf8")
        )
        .unwrap()
        .is_empty());
        assert_eq!(fs::read_to_string(same_dir).unwrap(), text);
    }

    #[test]
    fn large_export_is_portable_even_above_the_old_read_bytes_limit() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("workspace");
        let out = tmp.path().join("export");
        for dir in [root.join("a"), root.join("b"), out.clone()] {
            fs::create_dir_all(dir).unwrap();
        }
        for (rel, size) in [
            ("a/plot.png", INLINE_LIMIT + 1),
            ("b/PLOT.PNG", 21 * 1024 * 1024),
        ] {
            File::create(root.join(rel)).unwrap().set_len(size).unwrap();
        }
        fs::write(root.join("small.png"), b"hello").unwrap();
        let text = "📷<img src=\"a/plot.png\"><img src=\"b/PLOT.PNG\"><img src=\"small.png\">";
        let images = edits(text, &["a/plot.png", "b/PLOT.PNG", "small.png"]);
        write_bundle(
            &[root.clone()],
            Some(&root.join("n.md")),
            &out.join("n.html"),
            text,
            &images,
            Format::Html,
        )
        .unwrap();
        let moved = tmp.path().join("moved");
        fs::rename(out, &moved).unwrap();
        assert_eq!(fs::read_to_string(moved.join("n.html")).unwrap(), "📷<img src=\"assets/plot.png\"><img src=\"assets/PLOT-2.PNG\"><img src=\"data:image/png;base64,aGVsbG8=\">");
        assert_eq!(
            fs::metadata(moved.join("assets/plot.png")).unwrap().len(),
            INLINE_LIMIT + 1
        );
        assert_eq!(
            fs::metadata(moved.join("assets/PLOT-2.PNG")).unwrap().len(),
            21 * 1024 * 1024
        );
    }

    #[test]
    fn missing_or_forbidden_image_aborts_and_rolls_back_only_new_assets() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("old");
        let out = tmp.path().join("out");
        fs::create_dir(&root).unwrap();
        fs::create_dir(&out).unwrap();
        File::create(root.join("good.png"))
            .unwrap()
            .set_len(INLINE_LIMIT + 1)
            .unwrap();
        fs::write(tmp.path().join("private.txt"), b"not an image").unwrap();
        let dest = out.join("existing.html");
        fs::write(&dest, b"keep").unwrap();
        for format in [Format::Html, Format::Note(LineEnding::Lf, "utf8")] {
            for (bad, why) in [("missing.png", "missing"), ("../private.txt", "bad-image")] {
                let text = format!("good.png {bad}");
                let images = edits(&text, &["good.png", bad]);
                let error = write_bundle(
                    &[root.clone()],
                    Some(&root.join("n.md")),
                    &dest,
                    &text,
                    &images,
                    format,
                )
                .unwrap_err();
                assert_eq!(error, format!("image-resource\n{why}\n{bad}"));
                assert_eq!(fs::read(&dest).unwrap(), b"keep");
                assert!(!out.join("assets").exists());
            }
        }
    }

    #[test]
    fn refuses_an_assets_link_that_redirects_writes_outside_the_chosen_folder() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("notes");
        let out = tmp.path().join("output");
        let elsewhere = tmp.path().join("elsewhere");
        for dir in [&root, &out, &elsewhere] {
            fs::create_dir(dir).unwrap();
        }
        let link = out.join("assets");
        #[cfg(unix)]
        std::os::unix::fs::symlink(&elsewhere, &link).unwrap();
        // A junction is available on Windows even without symbolic-link privileges.
        #[cfg(windows)]
        assert!(std::process::Command::new("cmd")
            .args(["/d", "/c", "mklink", "/J"])
            .arg(&link)
            .arg(&elsewhere)
            .output()
            .unwrap()
            .status
            .success());
        fs::write(root.join("a.png"), b"a").unwrap();
        fs::write(out.join("n.md"), b"keep").unwrap();
        let error = write_bundle(
            &[root.clone()],
            Some(&root.join("n.md")),
            &out.join("n.md"),
            "a.png",
            &edits("a.png", &["a.png"]),
            Format::Note(LineEnding::Lf, "utf8"),
        )
        .unwrap_err();
        assert_eq!(error, "image-resource\noutside\na.png");
        assert_eq!(fs::read(out.join("n.md")).unwrap(), b"keep");
        assert_eq!(fs::read_dir(elsewhere).unwrap().count(), 0);
    }

    #[test]
    fn copying_a_note_or_exporting_html_keeps_previously_supported_external_pictures() {
        let tmp = tempdir().unwrap();
        let root = tmp.path().join("notes");
        fs::create_dir(&root).unwrap();
        fs::write(tmp.path().join("photo.png"), b"image").unwrap();
        let text = "<img src=\"../photo.png\">";
        let dest = tmp.path().join("note.html");
        write_bundle(
            &[root.clone()],
            Some(&root.join("note.md")),
            &dest,
            text,
            &edits(text, &["../photo.png"]),
            Format::Html,
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(dest).unwrap(),
            "<img src=\"data:image/png;base64,aW1hZ2U=\">"
        );
        let dest = tmp.path().join("copy.md");
        write_bundle(
            &[root.clone()],
            Some(&root.join("note.md")),
            &dest,
            text,
            &edits(text, &["../photo.png"]),
            Format::Note(LineEnding::Lf, "utf8"),
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(dest).unwrap(),
            "<img src=\"assets/photo.png\">"
        );
        assert_eq!(
            fs::read(tmp.path().join("assets/photo.png")).unwrap(),
            b"image"
        );
    }

    #[test]
    fn final_commit_failure_rolls_back_copies_without_touching_existing_assets() {
        let tmp = tempdir().unwrap();
        let src = tmp.path().join("old");
        let out = tmp.path().join("new");
        fs::create_dir(&src).unwrap();
        fs::create_dir_all(out.join("assets")).unwrap();
        fs::write(src.join("a.png"), b"new").unwrap();
        fs::write(out.join("assets/a.png"), b"existing").unwrap();
        fs::create_dir(out.join("blocked.md")).unwrap();
        assert!(write_bundle(
            &[src.clone()],
            Some(&src.join("old.md")),
            &out.join("blocked.md"),
            "a.png",
            &edits("a.png", &["a.png"]),
            Format::Note(LineEnding::Lf, "utf8")
        )
        .is_err());
        assert_eq!(fs::read(out.join("assets/a.png")).unwrap(), b"existing");
        assert!(!out.join("assets/a-2.png").exists());
        assert!(out.join("blocked.md").is_dir());
    }
}
