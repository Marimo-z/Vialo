use std::path::Path;

pub fn recycle(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    let ok = {
        use std::os::windows::ffi::OsStrExt;
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
        // The shell requires a dedicated STA.
        std::thread::spawn(move || {
            extern "C" {
                fn vialo_recycle(path: *const u16) -> bool;
            }
            unsafe { vialo_recycle(wide.as_ptr()) }
        })
        .join()
        .unwrap_or(false)
    };
    #[cfg(target_os = "macos")]
    let ok = {
        extern "C" {
            fn vialo_recycle(path: *const std::ffi::c_char) -> bool;
        }
        let name =
            std::ffi::CString::new(path.to_str().ok_or("bad-path")?).map_err(|_| "bad-path")?;
        unsafe { vialo_recycle(name.as_ptr()) }
    };
    #[cfg(not(any(windows, target_os = "macos")))]
    let ok = false;
    if ok && matches!(path.try_exists(), Ok(false)) {
        Ok(())
    } else {
        Err("recycle-failed".into())
    }
}

#[cfg(all(test, any(windows, target_os = "macos")))]
mod tests {
    #[test]
    #[ignore = "native smoke test using only a generated temporary file and directory"]
    fn recycle_temporary_items() {
        let tmp = tempfile::tempdir().unwrap();
        let note = tmp.path().join("Vialo-recycle-test.md");
        std::fs::write(&note, b"Vialo test").unwrap();
        super::recycle(&note).unwrap();
        assert!(!note.exists());
        let folder = tmp.path().join("Vialo-recycle-folder-test");
        std::fs::create_dir(&folder).unwrap();
        std::fs::write(folder.join("test.md"), b"Vialo test").unwrap();
        super::recycle(&folder).unwrap();
        assert!(!folder.exists());
    }
}
