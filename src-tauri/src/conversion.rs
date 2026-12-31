use crate::{
    commands::{await_dialog_path, finish_export, ExportResult},
    files, pandoc, portable,
    state::AppState,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Options {
    reference: String,
    toc: bool,
    numbered: bool,
    author: String,
    title: String,
    cover: String,
    level: u8,
    standalone: bool,
    wrap: bool,
    columns: u16,
    notes: bool,
    copy_images: bool,
}

#[derive(Deserialize)]
pub struct Request {
    format: String,
    title: String,
    markdown: String,
    directory: Option<PathBuf>,
    options: Options,
    after: String,
}

#[derive(Serialize)]
pub struct ResultFile {
    file: ExportResult,
    warning: bool,
}

fn extension(format: &str) -> Result<&'static str, String> {
    match format {
        "docx" => Ok("docx"),
        "odt" => Ok("odt"),
        "rtf" => Ok("rtf"),
        "epub" => Ok("epub"),
        "latex" => Ok("tex"),
        "mediawiki" => Ok("wiki"),
        "rst" => Ok("rst"),
        "textile" => Ok("textile"),
        "opml" => Ok("opml"),
        _ => Err("Unsupported export format".into()),
    }
}

fn run(cmd: &mut Command, dir: &Path) -> Result<std::process::Output, String> {
    let result = cmd.current_dir(dir).output().map_err(|e| e.to_string())?;
    if !result.status.success() {
        return Err(format!(
            "Pandoc: {}",
            String::from_utf8_lossy(&result.stderr)
                .chars()
                .take(400)
                .collect::<String>()
        ));
    }
    Ok(result)
}

struct Resources<'a> {
    roots: &'a [PathBuf],
    base: Option<&'a Path>,
    dir: &'a Path,
    folder: String,
    count: usize,
    warning: bool,
    copy: bool,
}

impl Resources<'_> {
    // The writer only sees staged images. Never let note metadata or a URL select files or programs.
    fn prepare(&mut self, node: &mut Value) -> Result<(), String> {
        if node.get("t").and_then(Value::as_str) == Some("Image") {
            let raw = node["c"][2][0].as_str().unwrap_or("");
            if !self.copy {
                self.warning = true;
                return Ok(());
            }
            let source =
                percent_encoding::percent_decode_str(raw.split(['?', '#']).next().unwrap_or(""))
                    .decode_utf8_lossy();
            let path = Path::new(source.as_ref());
            let candidate = if path.is_absolute() {
                Some(path.to_path_buf())
            } else {
                self.base.map(|base| base.join(path))
            };
            let local = candidate
                .filter(|p| !raw.starts_with("//") && !source.starts_with(r"\\") && p.is_absolute())
                .and_then(|p| files::resolve_allowed(self.roots, &p).ok())
                .filter(|p| p.is_file() && files::is_image_path(p));
            if let Some(path) = local {
                self.count += 1;
                let dest = format!(
                    "{}/image-{}.{}",
                    self.folder,
                    self.count,
                    path.extension().unwrap().to_string_lossy()
                );
                fs::create_dir_all(self.dir.join(&self.folder)).map_err(|e| e.to_string())?;
                fs::copy(path, self.dir.join(&dest)).map_err(|e| e.to_string())?;
                node["c"][2][0] = json!(dest);
            } else {
                self.warning = true;
                *node = json!({"t":"Str","c":format!("[{}]",raw)});
            }
            return Ok(());
        }
        match node {
            Value::Array(items) => {
                for item in items {
                    self.prepare(item)?;
                }
            }
            Value::Object(obj) => {
                for item in obj.values_mut() {
                    self.prepare(item)?;
                }
            }
            _ => {}
        }
        Ok(())
    }
}

fn configure(cmd: &mut Command, r: &Request) -> Result<(), String> {
    let o = &r.options;
    let format = r.format.as_str();
    cmd.args(["--from=json", "--to", format]);
    if matches!(format, "opml" | "rtf") || (format == "latex" && o.standalone) {
        cmd.arg("--standalone");
    }
    if o.toc && matches!(format, "docx" | "odt" | "latex") {
        cmd.arg("--toc");
    }
    if o.numbered && matches!(format, "docx" | "latex") {
        cmd.arg("--number-sections");
    }
    if matches!(format, "docx" | "odt") && !o.reference.is_empty() {
        let path = Path::new(&o.reference);
        if !path.is_absolute()
            || !path
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case(format))
            || !path.is_file()
        {
            return Err("Invalid reference document".into());
        }
        cmd.arg("--reference-doc").arg(path);
    }
    if format == "epub" {
        cmd.arg(format!("--split-level={}", o.level.clamp(1, 6)));
        if !o.cover.is_empty() {
            let cover = Path::new(&o.cover);
            if !cover.is_absolute() || !cover.is_file() || !files::is_image_path(cover) {
                return Err("Invalid cover".into());
            }
            cmd.arg("--epub-cover-image").arg(cover);
        }
    }
    if matches!(format, "mediawiki" | "rst" | "textile") {
        cmd.arg(if o.wrap { "--wrap=auto" } else { "--wrap=none" })
            .arg(format!("--columns={}", o.columns.clamp(20, 240)));
    }
    Ok(())
}

fn convert(exe: &Path, roots: &[PathBuf], r: &Request, dest: &Path) -> Result<bool, String> {
    let ext = extension(&r.format)?;
    if !dest
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case(ext))
    {
        return Err(format!("Expected .{ext}"));
    }
    portable::check(dest)?;
    let parent = dest.parent().ok_or("Missing parent")?;
    let tmp = tempfile::tempdir_in(parent).map_err(|e| e.to_string())?;
    let dir = tmp.path();
    fs::write(dir.join("source.md"), &r.markdown).map_err(|e| e.to_string())?;
    let read = run(
        pandoc::process(exe).args([
            "--sandbox",
            "-f",
            "markdown-raw_tex-raw_html-yaml_metadata_block-pandoc_title_block+tex_math_dollars",
            "-t",
            "json",
            "source.md",
        ]),
        dir,
    )?;
    let mut doc: Value = serde_json::from_slice(&read.stdout).map_err(|e| e.to_string())?;
    let o = &r.options;
    doc["meta"] = json!({});
    if matches!(r.format.as_str(), "epub" | "opml" | "rtf") {
        let title = if o.title.is_empty() && r.format != "rtf" {
            &r.title
        } else {
            &o.title
        };
        for (key, value) in [("title", title), ("author", &o.author)] {
            if !value.is_empty() {
                doc["meta"][key] = json!({"t":"MetaString","c":value});
            }
        }
    }
    let sidecar = matches!(r.format.as_str(), "latex" | "mediawiki" | "rst" | "textile");
    let mut resources = Resources {
        roots,
        base: r.directory.as_deref(),
        dir,
        folder: format!(
            "assets-{}",
            dir.file_name()
                .unwrap()
                .to_string_lossy()
                .trim_start_matches('.')
        ),
        count: 0,
        warning: !read.stderr.is_empty()
            || r.markdown.contains("\x60\x60\x60mermaid")
            || r.markdown.contains("<img")
            || (r.markdown.contains('$')
                && matches!(r.format.as_str(), "rtf" | "opml" | "textile")),
        copy: !sidecar || o.copy_images,
    };
    if r.format == "opml" && !o.notes {
        if let Some(blocks) = doc["blocks"].as_array_mut() {
            blocks.retain(|b| b["t"] == "Header");
        }
    }
    resources.prepare(&mut doc["blocks"])?;
    fs::write(
        dir.join("source.json"),
        serde_json::to_vec(&doc).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    let mut cmd = pandoc::process(exe);
    configure(&mut cmd, r)?;
    let name = format!("output.{ext}");
    let output = run(cmd.args(["-o", &name, "source.json"]), dir)?;
    let bytes = fs::read(dir.join(name)).map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("Pandoc produced an empty file".into());
    }
    let assets = parent.join(&resources.folder);
    let copy = sidecar && resources.count > 0;
    if copy {
        fs::rename(dir.join(&resources.folder), &assets).map_err(|e| e.to_string())?;
    }
    if let Err(e) = files::atomic_write(dest, &bytes) {
        if copy {
            let _ = fs::rename(assets, dir.join(&resources.folder));
        }
        return Err(e);
    }
    Ok(resources.warning || !output.stderr.is_empty() || (r.format == "mediawiki" && copy))
}

#[tauri::command]
pub async fn convert_document(
    app: AppHandle,
    state: State<'_, AppState>,
    request: Request,
) -> Result<Option<ResultFile>, String> {
    let ext = extension(&request.format)?;
    let dialog = app
        .dialog()
        .file()
        .add_filter(ext.to_uppercase(), &[ext])
        .set_file_name(format!(
            "{}.{ext}",
            files::sanitize_file_name(&request.title)?
        ));
    let Some(dest) = await_dialog_path(move |tx| {
        dialog.save_file(move |file| {
            let _ = tx.send(file);
        })
    })
    .await?
    else {
        return Ok(None);
    };
    let roots = state.roots.lock().map_err(|_| "lock")?.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let tool = pandoc::detect(&app)?.ok_or("Pandoc not found")?;
        let warning = convert(&tool.path, &roots, &request, &dest)?;
        Ok(Some(ResultFile {
            file: finish_export(&app, &dest, &request.after),
            warning,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writers_are_allowlisted() {
        assert_eq!(extension("latex").unwrap(), "tex");
        assert!(extension("--filter").is_err());
        assert!(extension("html").is_err());
    }

    #[test]
    #[ignore = "Requires an installed Pandoc"]
    fn converts_nine_formats() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let img=files::decode_base64("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2xZ0AAAAASUVORK5CYII=").unwrap();
        fs::write(root.join("图片.png"), img).unwrap();
        for format in [
            "docx",
            "odt",
            "rtf",
            "epub",
            "latex",
            "mediawiki",
            "rst",
            "textile",
            "opml",
        ] {
            let req:Request=serde_json::from_value(json!({
                "title":"样例","format":format,"directory":root,"after":"none",
                "markdown":"# 中文标题\n\n正文 $x^2$\n\n![像素](图片.png)\n\n## 小节\n\n| A | B |\n|---|---|\n| 1 | 2 |",
                "options":{"title":"","author":"Vialo","toc":true,"numbered":true,"reference":"","cover":"","level":1,"standalone":true,"wrap":false,"columns":80,"notes":true,"copyImages":true}
            })).unwrap();
            let dest = root.join(format!("样例.{}", extension(format).unwrap()));
            let warning = convert(Path::new("pandoc"), &[root.to_owned()], &req, &dest)
                .unwrap_or_else(|e| panic!("{format}: {e}"));
            let bytes = fs::read(&dest).unwrap();
            println!("{format}: {} bytes, warning={warning}", bytes.len());
            if matches!(format, "docx" | "epub" | "odt") {
                assert!(bytes.starts_with(b"PK"));
                let parsed = Command::new("pandoc")
                    .arg(&dest)
                    .args(["-t", "plain"])
                    .output()
                    .unwrap();
                assert!(String::from_utf8_lossy(&parsed.stdout).contains("中文标题"));
                assert!(
                    String::from_utf8_lossy(&bytes).contains(".png"),
                    "{format}: missing image"
                );
            } else if format == "rtf" {
                assert!(bytes.starts_with(b"{\\rtf"));
            } else {
                assert!(
                    String::from_utf8_lossy(&bytes).contains("中文标题"),
                    "{format}"
                );
            }
        }
    }
}
