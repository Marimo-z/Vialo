use super::{Profile, PROFILE};
use std::{
    env,
    fs::{self, File},
    hash::{Hash, Hasher},
    io,
    os::windows::{fs::MetadataExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
};
use tauri::utils::config::{AppDirectoriesOverride, Config, WebviewInstallMode};

fn identity(input: impl Hash) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    input.hash(&mut h);
    format!("{:016x}", h.finish())
}

pub fn alert(message: &str) {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(hwnd: isize, text: *const u16, title: *const u16, flags: u32) -> i32;
    }
    let text: Vec<_> = message.encode_utf16().chain([0]).collect();
    let title: Vec<_> = "Vialo Portable".encode_utf16().chain([0]).collect();
    // SAFETY: both buffers are NUL-terminated and remain live until the dialog closes.
    unsafe {
        MessageBoxW(0, text.as_ptr(), title.as_ptr(), 0x10);
    }
}

fn regular(path: &Path) -> io::Result<fs::Metadata> {
    let meta = fs::symlink_metadata(path)?;
    if meta.file_attributes() & 0x400 != 0 {
        return Err(io::Error::other("Unexpected reparse point"));
    }
    Ok(meta)
}

const PREFIX: &str = "Vialo-USB-";
const LOCK: &str = ".vialo-session";
pub struct Cache {
    pub path: PathBuf,
    _lock: File,
}

fn remove_cache(path: &Path) -> io::Result<()> {
    if !regular(path)?.is_dir() || !regular(&path.join(LOCK))?.is_file() {
        return Ok(());
    }
    let lock = File::options()
        .read(true)
        .write(true)
        .open(path.join(LOCK))?;
    if lock.try_lock().is_err() {
        return Ok(());
    }
    // Only touch the two subdirectories created by this app. Keep the marker
    // for retry if WebView2 still holds files after closing the last window.
    for name in ["WebView", "Runtime"] {
        let child = path.join(name);
        if child.try_exists()? {
            regular(&child)?;
            fs::remove_dir_all(child)?;
        }
    }
    drop(lock);
    fs::remove_file(path.join(LOCK))?;
    fs::remove_dir(path)
}

fn clean_inactive(temp: &Path) {
    let Ok(items) = fs::read_dir(temp) else {
        return;
    };
    for item in items.flatten() {
        if item.file_name().to_string_lossy().starts_with(PREFIX) {
            let _ = remove_cache(&item.path());
        }
    }
}

impl Cache {
    fn new() -> io::Result<Self> {
        let temp = env::temp_dir();
        clean_inactive(&temp);
        let dir = tempfile::Builder::new().prefix(PREFIX).tempdir_in(temp)?;
        // Publish the session marker only after acquiring its lock.
        let lock = File::create_new(dir.path().join("initializing"))?;
        lock.try_lock()?;
        fs::rename(dir.path().join("initializing"), dir.path().join(LOCK))?;
        Ok(Self {
            path: dir.keep(),
            _lock: lock,
        })
    }
}
impl Drop for Cache {
    fn drop(&mut self) {
        // A second launch exits inside the single-instance plugin, without
        // running destructors. Collect its unlocked staging directory too.
        clean_inactive(&env::temp_dir());
        let _ = self._lock.unlock();
        for delay in [0, 100, 300] {
            std::thread::sleep(std::time::Duration::from_millis(delay));
            if remove_cache(&self.path).is_ok() {
                break;
            }
        }
    }
}

fn copy_runtime(source: &Path, target: &Path) -> io::Result<()> {
    regular(source)?;
    fs::create_dir(target)?;
    for item in fs::read_dir(source)? {
        let item = item?;
        let dst = target.join(item.file_name());
        let meta = regular(&item.path())?;
        if meta.is_dir() {
            copy_runtime(&item.path(), &dst)?;
        } else if meta.is_file() {
            fs::copy(item.path(), dst)?;
        }
    }
    Ok(())
}

fn offline_runtime(source: &Path, target: &Path) -> io::Result<()> {
    if !source.join("msedgewebview2.exe").is_file() {
        return Err(io::Error::other("缺少 WebView2。请安装 WebView2 或将微软固定版 x64 运行时解压到 runtime 文件夹。\nWebView2 is missing. Install it or extract the Microsoft x64 Fixed Version into runtime."));
    }
    copy_runtime(source, target)?;
    // Grant the app containers read/execute on this private runtime copy only.
    // Never change permissions on the USB drive or the WebView user profile.
    let exe =
        PathBuf::from(env::var_os("SystemRoot").ok_or_else(|| io::Error::other("SystemRoot"))?)
            .join("System32/icacls.exe");
    let output = Command::new(exe)
        .arg(target)
        .args([
            "/grant",
            "*S-1-15-2-2:(OI)(CI)(RX)",
            "*S-1-15-2-1:(OI)(CI)(RX)",
        ])
        .creation_flags(0x08000000)
        .output()?;
    if !output.status.success() {
        return Err(io::Error::other("WebView2 runtime permissions unavailable"));
    }
    Ok(())
}

fn host_id(system: &str) -> String {
    // Host names and user names can be identical on two different PCs.
    #[link(name = "kernel32")]
    extern "system" {
        fn GetVolumeInformationW(
            root: *const u16,
            name: *mut u16,
            size: u32,
            serial: *mut u32,
            max_component: *mut u32,
            flags: *mut u32,
            fs: *mut u16,
            fs_size: u32,
        ) -> i32;
    }
    let root: Vec<_> = format!("{}\\", system).encode_utf16().chain([0]).collect();
    let mut serial = 0;
    use std::ptr::null_mut;
    // SAFETY: root is NUL terminated; only the serial output is requested.
    let ok = unsafe {
        GetVolumeInformationW(
            root.as_ptr(),
            null_mut(),
            0,
            &mut serial,
            null_mut(),
            null_mut(),
            null_mut(),
            0,
        )
    };
    if ok == 0 {
        return identity(std::time::SystemTime::now());
    }
    identity((
        serial,
        env::var_os("COMPUTERNAME"),
        env::var_os("USERPROFILE"),
    ))
}

fn initialize(home: &Path) -> io::Result<Profile> {
    let data = home.join("data");
    if !data.try_exists()? {
        fs::create_dir(&data)?;
    }
    regular(&data)?;
    let marker = data.join(".volume");
    if !marker.try_exists()? {
        let mut f = tempfile::NamedTempFile::new_in(&data)?;
        use std::io::Write;
        f.write_all(identity((home, std::time::SystemTime::now(), std::process::id())).as_bytes())?;
        f.as_file().sync_all()?;
        f.persist_noclobber(&marker)?;
    }
    regular(&marker)?;
    let token = fs::read_to_string(marker)?;
    if token.len() != 16 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(io::Error::other("Invalid data/.volume"));
    }
    // Check writability even when all settings already exist.
    tempfile::NamedTempFile::new_in(&data)?;
    let drive = home.ancestors().last().unwrap_or(home);
    let system = env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let base = if drive
        .to_string_lossy()
        .trim_end_matches('\\')
        .eq_ignore_ascii_case(&system)
    {
        home
    } else {
        drive
    };
    let host = host_id(&system);
    Ok(Profile {
        data,
        base: base.to_owned(),
        host,
        token,
    })
}

pub fn configure(config: &mut Config) -> io::Result<Option<Cache>> {
    let exe = dunce::canonicalize(env::current_exe()?)?;
    let home = exe
        .parent()
        .ok_or_else(|| io::Error::other("Executable directory missing"))?;
    let marker = home.join("portable.flag");
    if !marker.try_exists()? {
        return Ok(None);
    }
    if !regular(&marker)?.is_file() {
        return Err(io::Error::other("Invalid portable.flag"));
    }
    if home.starts_with(r"\\") {
        return Err(io::Error::other(
            "Use a writable local drive, not a network path",
        ));
    }
    let profile = initialize(home)?;
    config.identifier = format!("app.vialo.portable.{}", identity(home));
    config.app.app_directories_override = Some(AppDirectoriesOverride::Root(profile.data.clone()));
    PROFILE
        .set(profile)
        .map_err(|_| io::Error::other("Duplicate profile"))?;
    let cache = Cache::new()?;
    if tauri::webview_version().map_or(true, |s| s.is_empty()) {
        let path = cache.path.join("Runtime");
        offline_runtime(&home.join("runtime"), &path)?;
        config.bundle.windows.webview_install_mode = WebviewInstallMode::FixedRuntime { path };
    }
    // Tauri's JSON dataDirectory is relative to LocalAppData. Set the absolute
    // temporary path on the window builder instead.
    config.app.windows[0].create = false;
    Ok(Some(cache))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cache_cleanup_respects_active_owner() {
        let cache = Cache::new().unwrap();
        let path = cache.path.clone();
        fs::create_dir(path.join("WebView")).unwrap();
        remove_cache(&path).unwrap();
        assert!(path.join("WebView").exists());
        drop(cache);
        assert!(!path.exists());
    }
    #[test]
    fn missing_runtime_and_offline_staging() {
        let tmp = tempfile::tempdir().unwrap();
        let source = tmp.path().join("runtime");
        let staged = tmp.path().join("staged");
        assert!(offline_runtime(&source, &staged).is_err());
        fs::create_dir_all(source.join("locales")).unwrap();
        fs::write(source.join("msedgewebview2.exe"), "fixture").unwrap();
        fs::write(source.join("locales/en.pak"), "fixture").unwrap();
        offline_runtime(&source, &staged).unwrap();
        assert_eq!(
            fs::read_to_string(staged.join("locales/en.pak")).unwrap(),
            "fixture"
        );
        assert!(source.join("msedgewebview2.exe").exists());
    }

    #[test]
    fn portable_profile_survives_upgrade() {
        let tmp = tempfile::tempdir().unwrap();
        let a = initialize(tmp.path()).unwrap();
        fs::write(a.data.join("preferences.json"), "settings").unwrap();
        let b = initialize(tmp.path()).unwrap();
        assert_eq!(a.token, b.token);
        assert_eq!(
            fs::read_to_string(b.data.join("preferences.json")).unwrap(),
            "settings"
        );
    }
}
