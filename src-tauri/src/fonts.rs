use std::collections::BTreeSet;

#[tauri::command]
pub async fn system_fonts() -> Vec<String> {
    families()
        .into_iter()
        .filter(|name| !name.is_empty() && !name.starts_with('@'))
        .collect()
}

#[cfg(windows)]
fn families() -> BTreeSet<String> {
    use windows::Win32::{Foundation::LPARAM, Graphics::Gdi::*};
    unsafe extern "system" fn collect(
        font: *const LOGFONTW,
        _: *const TEXTMETRICW,
        _: u32,
        data: LPARAM,
    ) -> i32 {
        let name = &(*font).lfFaceName;
        let end = name.iter().position(|&c| c == 0).unwrap_or(name.len());
        let names = &mut *(data.0 as *mut BTreeSet<String>);
        names.insert(String::from_utf16_lossy(&name[..end]));
        1
    }
    let mut names = BTreeSet::new();
    let query = LOGFONTW {
        lfCharSet: DEFAULT_CHARSET,
        ..Default::default()
    };
    // GDI invokes collect synchronously while both names and the display DC are live.
    unsafe {
        let dc = GetDC(None);
        if !dc.is_invalid() {
            EnumFontFamiliesExW(
                dc,
                &query,
                Some(collect),
                LPARAM(&mut names as *mut _ as isize),
                0,
            );
            ReleaseDC(None, dc);
        }
    }
    names
}

#[cfg(not(windows))]
fn families() -> BTreeSet<String> {
    #[cfg(target_os = "macos")]
    let output = std::process::Command::new("/usr/bin/osascript")
        .args(["-l", "JavaScript", "-e", r#"ObjC.import('AppKit'); ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies).join('\n')"#])
        .output();
    #[cfg(not(target_os = "macos"))]
    let output = std::process::Command::new("fc-list")
        .arg("--format=%{family[0]}\n")
        .output();
    output
        .ok()
        .filter(|o| o.status.success())
        .map(|o| {
            String::from_utf8_lossy(&o.stdout)
                .lines()
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(all(test, windows))]
#[test]
fn enumerates_display_fonts() {
    assert!(families().contains("Arial"));
}
