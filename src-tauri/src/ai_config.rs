use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::files;

fn ai_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProvider {
    pub id: String,
    pub name: String,
    pub preset: String,
    pub base_url: String,
    #[serde(default)]
    pub api_key: String,
    pub model: String,
    #[serde(default)]
    pub temperature: Option<f32>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    #[serde(default)]
    pub providers: Vec<AiProvider>,
    #[serde(default)]
    pub active_provider_id: Option<String>,
    /// Optional overrides for chat/write/polish system prompts.
    #[serde(default)]
    pub prompts: HashMap<String, String>,
}

// A portable session never queries the host keyring. Keep keys bound to
// their original provider and endpoint even if the on-disk file changes.
static SESSION: Mutex<Option<AiConfig>> = Mutex::new(None);

fn without_keys(config: &AiConfig) -> AiConfig {
    let mut disk = config.clone();
    for provider in &mut disk.providers {
        provider.api_key.clear();
    }
    disk
}

const KEYRING_SERVICE: &str = "app.vialo.desktop";

fn ai_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    crate::portable::check(&directory)?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory.join("ai.json"))
}

fn log_keyring(error: &str) {
    eprintln!("vialo keyring: {error}");
}

fn keyring_set(user: &str, secret: &str) -> Result<(), String> {
    if user.trim().is_empty() {
        return Err("empty keyring user".into());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, user).map_err(|error| error.to_string())?;
    entry.set_password(secret).map_err(|error| error.to_string())
}

fn keyring_get(user: &str) -> Result<Option<String>, String> {
    if user.trim().is_empty() {
        return Ok(None);
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, user).map_err(|error| error.to_string())?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

fn keyring_delete(user: &str) -> Result<(), String> {
    if user.trim().is_empty() {
        return Ok(());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, user).map_err(|error| error.to_string())?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

fn read_raw(path: &std::path::Path) -> Result<AiConfig, String> {
    if !path.exists() {
        return Ok(AiConfig::default());
    }
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    Ok(serde_json::from_slice(&bytes).unwrap_or_default())
}

fn normalize(config: &AiConfig) -> AiConfig {
    let mut next = config.clone();
    next.providers.retain(|provider| !provider.id.trim().is_empty());
    if let Some(active) = next.active_provider_id.as_deref() {
        if !next.providers.iter().any(|provider| provider.id == active) {
            next.active_provider_id = next.providers.first().map(|provider| provider.id.clone());
        }
    } else if let Some(first) = next.providers.first() {
        next.active_provider_id = Some(first.id.clone());
    }
    for provider in &mut next.providers {
        provider.preset = if provider.preset.trim().is_empty() {
            "custom".into()
        } else {
            provider.preset.trim().to_string()
        };
        provider.base_url = provider.base_url.trim().trim_end_matches('/').to_string();
        provider.model = provider.model.trim().to_string();
        provider.name = if provider.name.trim().is_empty() {
            provider.model.clone()
        } else {
            provider.name.trim().to_string()
        };
        provider.api_key = provider.api_key.trim().to_string();
    }
    next.prompts.retain(|_, value| !value.trim().is_empty());
    next
}

/// Move plaintext keys into the keyring and fill empty keys from it.
/// Returns true when ai.json should be rewritten without secrets.
fn fill_keys(config: &mut AiConfig) -> bool {
    let mut migrated = false;
    for provider in &mut config.providers {
        let plaintext = provider.api_key.trim().to_string();
        if !plaintext.is_empty() {
            match keyring_set(&provider.id, &plaintext) {
                Ok(()) => {
                    provider.api_key = plaintext;
                    migrated = true;
                }
                Err(error) => {
                    log_keyring(&error);
                    provider.api_key = plaintext;
                }
            }
            continue;
        }
        match keyring_get(&provider.id) {
            Ok(Some(secret)) => provider.api_key = secret,
            Ok(None) => provider.api_key.clear(),
            Err(error) => {
                log_keyring(&error);
                provider.api_key.clear();
            }
        }
    }
    migrated
}

fn sync_keyring(previous: &AiConfig, next: &AiConfig) {
    let next_ids: std::collections::HashSet<&str> =
        next.providers.iter().map(|provider| provider.id.as_str()).collect();
    for provider in &previous.providers {
        if next_ids.contains(provider.id.as_str()) {
            continue;
        }
        if let Err(error) = keyring_delete(&provider.id) {
            log_keyring(&error);
        }
    }
    for provider in &next.providers {
        if provider.api_key.is_empty() {
            if let Err(error) = keyring_delete(&provider.id) {
                log_keyring(&error);
            }
            continue;
        }
        if let Err(error) = keyring_set(&provider.id, &provider.api_key) {
            log_keyring(&error);
        }
    }
}

/// Persist config with apiKey blank when the keyring holds the secret.
fn write_disk(path: &std::path::Path, config: &AiConfig) -> Result<(), String> {
    let mut disk = config.clone();
    for provider in &mut disk.providers {
        match keyring_get(&provider.id) {
            Ok(Some(secret)) if !secret.is_empty() => provider.api_key.clear(),
            Ok(_) => {}
            Err(error) => log_keyring(&error),
        }
    }
    let json = serde_json::to_vec_pretty(&disk).map_err(|error| error.to_string())?;
    files::atomic_write(path, &json)
}

pub fn load(app: &AppHandle) -> Result<AiConfig, String> {
    let _guard = ai_lock().lock().map_err(|_| "lock".to_string())?;
    let path = ai_path(app)?;
    if crate::portable::enabled() {
        let mut session = SESSION.lock().map_err(|_| "lock")?;
        if let Some(config) = &*session { return Ok(config.clone()); }
        let disk = without_keys(&read_raw(&path)?);
        *session = Some(disk.clone());
        return Ok(disk);
    }
    if !path.exists() {
        return Ok(AiConfig::default());
    }
    let mut config = read_raw(&path)?;
    if fill_keys(&mut config) {
        write_disk(&path, &config)?;
    }
    Ok(config)
}

pub fn store(app: &AppHandle, config: &AiConfig) -> Result<(), String> {
    let _guard = ai_lock().lock().map_err(|_| "lock".to_string())?;
    let path = ai_path(app)?;
    let next = normalize(config);
    if crate::portable::enabled() {
        let disk = serde_json::to_vec_pretty(&without_keys(&next)).map_err(|e| e.to_string())?;
        files::atomic_write(&path, &disk)?;
        *SESSION.lock().map_err(|_| "lock")? = Some(next);
        return Ok(());
    }
    let previous = read_raw(&path)?;
    sync_keyring(&previous, &next);
    write_disk(&path, &next)
}

pub fn active_provider(app: &AppHandle) -> Result<Option<AiProvider>, String> {
    let config = load(app)?;
    if let Some(active) = config.active_provider_id.as_deref() {
        if let Some(provider) = config.providers.iter().find(|provider| provider.id == active) {
            return Ok(Some(provider.clone()));
        }
    }
    Ok(config.providers.into_iter().next())
}

#[cfg(test)]
mod portable_tests {
    use super::*;
    #[test]
    fn removing_keys_keeps_the_session_and_model_intact() {
        let config: AiConfig = serde_json::from_value(serde_json::json!({
            "providers":[{"id":"one","preset":"custom","name":"test","model":"demo",
                "baseUrl":"https://example.org","apiKey":"test-session-secret"}]
        })).unwrap();
        let saved = without_keys(&config);
        assert!(!serde_json::to_string(&saved).unwrap().contains("test-session-secret"));
        assert_eq!(config.providers[0].api_key, "test-session-secret");
        assert_eq!(saved.providers[0].model, "demo");
    }
}
