use crate::{commands::await_dialog_path, files};
use std::{path::Path, sync::mpsc};
use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageLabels {
    title: String,
    date: String,
    numbers: bool,
}

#[derive(serde::Deserialize, Clone, Copy)]
pub struct Layout {
    width: f64,
    height: f64,
    top: f64,
    bottom: f64,
    left: f64,
    right: f64,
}
impl Layout {
    fn valid(self) -> bool {
        (140.0..=300.0).contains(&self.width)
            && (200.0..=430.0).contains(&self.height)
            && [self.top, self.bottom, self.left, self.right]
                .iter()
                .all(|x| (0.0..=50.0).contains(x))
    }
}

type Done = mpsc::Sender<Result<(), String>>;

#[cfg(windows)]
fn render(
    window: &WebviewWindow,
    path: &Path,
    layout: Layout,
    labels: PageLabels,
    tx: Done,
) -> tauri::Result<()> {
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, PrintToPdfCompletedHandler};
    use windows::core::{Interface, HSTRING};
    // Chromium paints our optional CSS page boxes. Never enable the browser's URL footer.
    let PageLabels {
        title,
        date,
        numbers,
    } = labels;
    let _ = (title, date, numbers);
    let path = HSTRING::from(path.as_os_str());
    window.with_webview(move |web| unsafe {
        let start = || -> windows::core::Result<()> {
            let env: ICoreWebView2Environment6 = web.environment().cast()?;
            let browser: ICoreWebView2_7 = web.controller().CoreWebView2()?.cast()?;
            let settings = env.CreatePrintSettings()?;
            settings.SetShouldPrintHeaderAndFooter(false)?;
            settings.SetShouldPrintBackgrounds(true)?;
            settings.SetPageWidth(layout.width / 25.4)?;
            settings.SetPageHeight(layout.height / 25.4)?;
            settings.SetMarginLeft(layout.left / 25.4)?;
            settings.SetMarginRight(layout.right / 25.4)?;
            settings.SetMarginTop(layout.top / 25.4)?;
            settings.SetMarginBottom(layout.bottom / 25.4)?;
            let done = tx.clone();
            let callback = PrintToPdfCompletedHandler::create(Box::new(move |result, ok| {
                let outcome = result.map_err(|e| e.to_string()).and_then(|_| {
                    if ok {
                        Ok(())
                    } else {
                        Err("PrintToPdf failed".into())
                    }
                });
                let _ = done.send(outcome);
                Ok(())
            }));
            browser.PrintToPdf(&path, &settings, &callback)
        };
        if let Err(e) = start() {
            let _ = tx.send(Err(e.to_string()));
        }
    })
}

#[cfg(target_os = "macos")]
fn render(
    window: &WebviewWindow,
    path: &Path,
    layout: Layout,
    labels: PageLabels,
    tx: Done,
) -> tauri::Result<()> {
    use std::ffi::{c_char, c_void, CString};
    extern "C" {
        fn vialo_print_pdf(
            web: *mut c_void,
            path: *const c_char,
            title: *const c_char,
            date: *const c_char,
            numbers: bool,
            mm: *const f64,
        ) -> bool;
    }
    let path = path.to_string_lossy().into_owned();
    window.with_webview(move |web| {
        let strings = [path, labels.title, labels.date].map(CString::new);
        let ok = match strings {
            [Ok(path), Ok(title), Ok(date)] => unsafe {
                vialo_print_pdf(
                    web.inner(),
                    path.as_ptr(),
                    title.as_ptr(),
                    date.as_ptr(),
                    labels.numbers,
                    [
                        layout.width,
                        layout.height,
                        layout.top,
                        layout.bottom,
                        layout.left,
                        layout.right,
                    ]
                    .as_ptr(),
                )
            },
            _ => false,
        };
        let _ = tx.send(if ok {
            Ok(())
        } else {
            Err("WebKit PDF export failed".into())
        });
    })
}

#[cfg(not(any(windows, target_os = "macos")))]
fn render(_: &WebviewWindow, _: &Path, _: Layout, _: PageLabels, tx: Done) -> tauri::Result<()> {
    let _ = tx.send(Err("PDF export requires Windows or macOS".into()));
    Ok(())
}

use std::sync::{
    atomic::{AtomicU32, Ordering},
    Arc, Mutex,
};

// The app has a single editor window. An in-flight page read retains its own
// reference when the next preview replaces the cache.
struct Preview {
    id: u32,
    #[cfg(windows)]
    doc: windows::Data::Pdf::PdfDocument,
    dir: tempfile::TempDir,
}
static CURRENT: Mutex<Option<Arc<Preview>>> = Mutex::new(None);
static NEXT: AtomicU32 = AtomicU32::new(1);
fn lookup(id: u32) -> Result<Arc<Preview>, String> {
    CURRENT
        .lock()
        .unwrap()
        .as_ref()
        .filter(|p| p.id == id)
        .cloned()
        .ok_or_else(|| "Preview expired".into())
}

#[cfg(windows)]
fn raster(doc: &windows::Data::Pdf::PdfDocument, index: u32) -> windows::core::Result<Vec<u8>> {
    use windows::{Data::Pdf::PdfPageRenderOptions, Storage::Streams::*};
    let page = doc.GetPage(index)?;
    let stream = InMemoryRandomAccessStream::new()?;
    let options = PdfPageRenderOptions::new()?;
    options.SetDestinationWidth(1440)?;
    page.RenderWithOptionsToStreamAsync(&stream, &options)?
        .join()?;
    page.Close()?;
    stream.Seek(0)?;
    let size = stream.Size()? as u32;
    let buffer = Buffer::Create(size)?;
    let result = stream
        .ReadAsync(&buffer, size, InputStreamOptions::None)?
        .join()?;
    let mut png = vec![0; result.Length()? as usize];
    DataReader::FromBuffer(&result)?.ReadBytes(&mut png)?;
    Ok(png)
}

#[cfg(target_os = "macos")]
fn mac_page(path: &Path, index: i32, png: &mut Vec<u8>) -> Result<u32, String> {
    use std::ffi::{c_char, c_void, CString};
    extern "C" {
        fn vialo_pdf_page(
            path: *const c_char,
            index: i32,
            context: *mut c_void,
            copy: extern "C" fn(*mut c_void, *const u8, usize),
        ) -> u32;
    }
    extern "C" fn copy(ctx: *mut c_void, data: *const u8, len: usize) {
        unsafe {
            (*(ctx as *mut Vec<u8>)).extend_from_slice(std::slice::from_raw_parts(data, len));
        }
    }
    let path = CString::new(path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    let count =
        unsafe { vialo_pdf_page(path.as_ptr(), index, std::ptr::from_mut(png).cast(), copy) };
    if count == 0 {
        Err("Cannot read PDF".into())
    } else {
        Ok(count)
    }
}

#[tauri::command]
pub fn release_pdf(id: u32) {
    let mut current = CURRENT.lock().unwrap();
    if current.as_ref().is_some_and(|p| p.id == id) {
        *current = None;
    }
}

#[tauri::command]
pub async fn pdf_page(id: u32, index: u32) -> Result<tauri::ipc::Response, String> {
    let preview = lookup(id)?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        let png = raster(&preview.doc, index).map_err(|e| e.to_string())?;
        #[cfg(target_os = "macos")]
        let png = {
            let mut bytes = Vec::new();
            mac_page(
                &preview.dir.path().join("note.pdf"),
                index.try_into().map_err(|_| "Bad page")?,
                &mut bytes,
            )?;
            bytes
        };
        #[cfg(not(any(windows, target_os = "macos")))]
        let png = Vec::<u8>::new();
        Ok(tauri::ipc::Response::new(png))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn preview_pdf(
    window: WebviewWindow,
    layout: Layout,
    labels: PageLabels,
) -> Result<(u32, u32), String> {
    if !layout.valid() {
        return Err("Invalid page dimensions".into());
    }
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let output = dir.path().join("note.pdf");
    let (tx, rx) = mpsc::channel();
    render(&window, &output, layout, labels, tx).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        rx.recv_timeout(std::time::Duration::from_secs(180))
            .map_err(|e| e.to_string())??;
        #[cfg(windows)]
        let (doc, count) = {
            use windows::{core::HSTRING, Data::Pdf::PdfDocument, Storage::StorageFile};
            let load = || -> windows::core::Result<_> {
                let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(output.as_os_str()))?
                    .join()?;
                let doc = PdfDocument::LoadFromFileAsync(&file)?.join()?;
                let count = doc.PageCount()?;
                Ok((doc, count))
            };
            load().map_err(|e| e.to_string())?
        };
        #[cfg(target_os = "macos")]
        let count = mac_page(&output, -1, &mut Vec::new())?;
        #[cfg(not(any(windows, target_os = "macos")))]
        let count = 0;
        if count == 0 {
            return Err("Empty PDF".into());
        }
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        *CURRENT.lock().unwrap() = Some(Arc::new(Preview {
            id,
            dir,
            #[cfg(windows)]
            doc,
        }));
        Ok((id, count))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn export_pdf(
    window: WebviewWindow,
    title: String,
    suggested_name: String,
    id: u32,
    reveal: bool,
) -> Result<Option<crate::commands::ExportResult>, String> {
    let preview = lookup(id)?;
    let dialog = window
        .dialog()
        .file()
        .set_title(title)
        .add_filter("PDF", &["pdf"])
        .set_file_name(files::sanitize_file_name(&suggested_name)?);
    let Some(path) = await_dialog_path(move |tx| {
        dialog.save_file(move |file| {
            let _ = tx.send(file);
        });
    })
    .await?
    else {
        return Ok(None);
    };
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
    {
        return Err("Expected a .pdf filename".into());
    }
    let bytes = std::fs::read(preview.dir.path().join("note.pdf")).map_err(|e| e.to_string())?;
    if !bytes.starts_with(b"%PDF-") {
        return Err("Invalid PDF".into());
    }
    files::atomic_write(&path, &bytes)?;
    Ok(Some(crate::commands::finish_export(&path, reveal)))
}
