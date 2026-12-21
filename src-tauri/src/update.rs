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

#[cfg(test)]
mod tests {
    use super::*;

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
