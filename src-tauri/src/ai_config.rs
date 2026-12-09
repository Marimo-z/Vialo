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

#[derive(Clone, Debug, Serialize, Deserialize)]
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

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            providers: Vec::new(),
            active_provider_id: None,
            prompts: HashMap::new(),
        }
    }
}

fn ai_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory.join("ai.json"))
}

pub fn load(app: &AppHandle) -> Result<AiConfig, String> {
    let path = ai_path(app)?;
    if !path.exists() {
        return Ok(AiConfig::default());
    }
    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    Ok(serde_json::from_slice(&bytes).unwrap_or_default())
}

pub fn store(app: &AppHandle, config: &AiConfig) -> Result<(), String> {
    let _guard = ai_lock().lock().map_err(|_| "lock".to_string())?;
    let path = ai_path(app)?;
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
    }
    next.prompts.retain(|_, value| !value.trim().is_empty());
    let json = serde_json::to_vec_pretty(&next).map_err(|error| error.to_string())?;
    files::atomic_write(&path, &json)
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
