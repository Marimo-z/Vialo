use reqwest::{header::LOCATION, redirect::Policy, Client};
use semver::Version;
use std::time::Duration;

const RELEASES: &str = "https://github.com/Marimo-z/Vialo/releases";

fn newer_tag(location: &str, current: &Version) -> Result<Option<String>, String> {
    // Never follow a redirect or pass an arbitrary destination to the system browser.
    let tag = location
        .strip_prefix(&format!("{RELEASES}/tag/"))
        .ok_or("Unexpected GitHub release URL")?;
    let version = Version::parse(tag.strip_prefix('v').unwrap_or(tag))
        .map_err(|_| "Invalid release version")?;
    Ok((version.pre.is_empty() && version.cmp_precedence(current).is_gt()).then(|| tag.to_owned()))
}

#[tauri::command]
pub async fn available_update(app: tauri::AppHandle) -> Result<Option<String>, String> {
    // GitHub's public latest-release redirect does not consume the shared REST API quota.
    let current = &app.package_info().version;
    let response = Client::builder()
        .user_agent(format!("Vialo/{current}"))
        .timeout(Duration::from_secs(12))
        .redirect(Policy::none())
        .build()
        .map_err(|e| e.to_string())?
        .head(format!("{RELEASES}/latest"))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_redirection() {
        return Err(format!("Release check returned {}", response.status()));
    }
    let location = response
        .headers()
        .get(LOCATION)
        .and_then(|value| value.to_str().ok())
        .ok_or("Missing release URL")?;
    newer_tag(location, current)
}

#[cfg(windows)]
#[derive(Default)]
pub struct Pending(std::sync::Mutex<Option<(tauri_plugin_updater::Update, Vec<u8>)>>);

#[cfg(windows)]
#[tauri::command]
pub async fn download_update(
    app: tauri::AppHandle,
    tag: String,
    progress: tauri::ipc::Channel<u32>,
    pending: tauri::State<'_, Pending>,
) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    if crate::portable::enabled() || !cfg!(target_arch = "x86_64") {
        return Err("unsupported".into());
    }
    let current = &app.package_info().version;
    newer_tag(&format!("{RELEASES}/tag/{tag}"), current)?.ok_or("invalid version")?;
    let version = tag.trim_start_matches('v');
    let base = format!("{RELEASES}/download/{tag}");
    let endpoint = format!("{base}/latest.json")
        .parse()
        .map_err(|_| "invalid endpoint")?;
    let updater = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| e.to_string())?
        .timeout(Duration::from_secs(120))
        // The updater's metadata timeout does not cover stalled installer downloads.
        .configure_client(|client| {
            client
                .connect_timeout(Duration::from_secs(15))
                .read_timeout(Duration::from_secs(45))
        })
        .build()
        .map_err(|e| e.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or("no update")?;
    if update.version != version
        || update.download_url.as_str() != format!("{base}/Vialo_{version}_x64-setup.exe")
    {
        return Err("unexpected update target".into());
    }
    let mut received = 0u64;
    let mut last = 0;
    // The plugin returns bytes only after verifying the embedded public key.
    let bytes = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                if let Some(total) = total.filter(|size| *size > 0) {
                    let percent = (received * 100 / total).min(99) as u32;
                    if percent > last {
                        last = percent;
                        let _ = progress.send(percent);
                    }
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    *pending.0.lock().map_err(|_| "update lock")? = Some((update, bytes));
    Ok(())
}

#[cfg(windows)]
#[tauri::command]
pub fn finish_update(pending: tauri::State<'_, Pending>, install: bool) -> Result<(), String> {
    let staged = pending.0.lock().map_err(|_| "update lock")?.take();
    if install {
        let (update, bytes) = staged.ok_or("missing update")?;
        update.install(bytes).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    #[ignore = "requires the signed Windows release artifacts"]
    fn signed_windows_installer() {
        use base64::{engine::general_purpose::STANDARD, Engine};
        use minisign_verify::{PublicKey, Signature};
        let dir = std::path::Path::new("target/release/bundle/nsis");
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        // NSIS passive mode still prompts for the language on multilingual builds.
        assert_eq!(
            config["plugins"]["updater"]["windows"]["installMode"],
            "quiet"
        );
        let manifest: serde_json::Value =
            serde_json::from_slice(&std::fs::read(dir.join("latest.json")).unwrap()).unwrap();
        let version = env!("CARGO_PKG_VERSION");
        assert_eq!(manifest["version"], version);
        let name = format!("Vialo_{version}_x64-setup.exe");
        let platform = &manifest["platforms"]["windows-x86_64"];
        assert_eq!(
            platform["url"],
            format!("{RELEASES}/download/v{version}/{name}")
        );
        let decode = |s: &serde_json::Value| {
            String::from_utf8(STANDARD.decode(s.as_str().unwrap()).unwrap()).unwrap()
        };
        let key = PublicKey::decode(&decode(&config["plugins"]["updater"]["pubkey"])).unwrap();
        let sig = Signature::decode(&decode(&platform["signature"])).unwrap();
        let mut bytes = std::fs::read(dir.join(name)).unwrap();
        key.verify(&bytes, &sig, true).unwrap();
        assert!(sig
            .trusted_comment()
            .split('\t')
            .any(|s| s == format!("version:{version}")));
        bytes[0] ^= 1;
        assert!(key.verify(&bytes, &sig, true).is_err());
    }

    #[test]
    fn only_offers_newer_stable_releases() {
        let check = |tag: &str| newer_tag(&format!("{RELEASES}/tag/{tag}"), &Version::new(1, 3, 0));
        assert_eq!(check("v1.10.0").unwrap().as_deref(), Some("v1.10.0"));
        assert_eq!(check("1.3.1").unwrap().as_deref(), Some("1.3.1"));
        for tag in ["v1.2.9", "v1.3.0", "v1.3.0+build", "v2.0.0-beta.1"] {
            assert_eq!(check(tag).unwrap(), None);
        }
    }

    #[test]
    fn rejects_unexpected_redirects() {
        for location in [
            "https://example.org/releases/tag/v2.0.0",
            "https://github.com/Marimo-z/Vialo/releases/tag/latest",
            "https://github.com/Marimo-z/Vialo/releases/tag/v2.0.0/other",
        ] {
            assert!(newer_tag(location, &Version::new(1, 3, 0)).is_err());
        }
    }
}
