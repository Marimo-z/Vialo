use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::files::{self, path_string};

fn settings_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabView {
    #[serde(default)]
    pub cursor: u32,
    #[serde(default)]
    pub scroll_top: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: String,
    #[serde(default = "default_locale")]
    pub locale: String,
    pub sidebar_collapsed: bool,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u32,
    #[serde(default)]
    pub toolbar_visible: bool,
    #[serde(default)]
    pub focus_mode: bool,
    #[serde(default)]
    pub typewriter_mode: bool,
    #[serde(default)]
    pub auto_save: bool,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_content_width")]
    pub content_width: String,
    #[serde(default = "default_true")]
    pub inline_math: bool,
    #[serde(default = "default_true")]
    pub block_math: bool,
    #[serde(default = "default_true")]
    pub mermaid_diagrams: bool,
    #[serde(default = "default_true")]
    pub prefer_relative_images: bool,
    #[serde(default)]
    pub image_dot_slash: bool,
    #[serde(default = "default_line_ending")]
    pub default_line_ending: String,
    #[serde(default = "default_true")]
    pub open_export_folder: bool,
    #[serde(default)]
    pub export_bare_html: bool,
    #[serde(default = "default_true")]
    pub auto_pair: bool,
    #[serde(default = "default_true")]
    pub smart_paste: bool,
    #[serde(default)]
    pub split_preview: bool,
    #[serde(default = "default_true")]
    pub custom_theme: bool,
    #[serde(default = "default_sidebar_mode")]
    pub sidebar_mode: String,
    #[serde(default = "default_files_view")]
    pub files_view: String,
    #[serde(default = "default_true")]
    pub folders_first: bool,
    #[serde(default = "default_file_sort_key")]
    pub file_sort_key: String,
    #[serde(default)]
    pub file_sort_reverse: bool,
    #[serde(default)]
    pub tab_views: HashMap<String, TabView>,
    #[serde(default)]
    pub ai_panel_open: bool,
    #[serde(default = "default_ai_panel_width")]
    pub ai_panel_width: u32,
    pub recent_roots: Vec<String>,
    pub last_root: Option<String>,
    pub open_tabs: Vec<String>,
    pub active_tab: Option<String>,
}

fn default_ai_panel_width() -> u32 {
    360
}

fn default_sidebar_width() -> u32 {
    260
}

fn default_font_size() -> u32 {
    19
}

fn default_content_width() -> String {
    "normal".into()
}

fn default_locale() -> String {
    "system".into()
}

fn default_true() -> bool {
    true
}

fn default_line_ending() -> String {
    "auto".into()
}

fn default_sidebar_mode() -> String {
    "files".into()
}

fn default_files_view() -> String {
    "tree".into()
}

fn default_file_sort_key() -> String {
    "name".into()
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            locale: default_locale(),
            sidebar_collapsed: false,
            sidebar_width: default_sidebar_width(),
            toolbar_visible: false,
            focus_mode: false,
            typewriter_mode: false,
            auto_save: false,
            font_size: default_font_size(),
            content_width: default_content_width(),
            inline_math: true,
            block_math: true,
            mermaid_diagrams: true,
            prefer_relative_images: true,
            image_dot_slash: false,
            default_line_ending: default_line_ending(),
            open_export_folder: true,
            export_bare_html: false,
            auto_pair: true,
            smart_paste: true,
            split_preview: false,
            custom_theme: true,
            sidebar_mode: default_sidebar_mode(),
            files_view: default_files_view(),
            folders_first: true,
            file_sort_key: default_file_sort_key(),
            file_sort_reverse: false,
            tab_views: HashMap::new(),
            ai_panel_open: false,
            ai_panel_width: default_ai_panel_width(),
            recent_roots: Vec::new(),
            last_root: None,
            open_tabs: Vec::new(),
            active_tab: None,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPatch {
    pub theme: String,
    pub locale: String,
    pub sidebar_collapsed: bool,
    pub sidebar_width: u32,
    pub toolbar_visible: bool,
    pub focus_mode: bool,
    pub typewriter_mode: bool,
    pub auto_save: bool,
    pub font_size: u32,
    pub content_width: String,
    pub inline_math: bool,
    pub block_math: bool,
    pub mermaid_diagrams: bool,
    pub prefer_relative_images: bool,
    pub image_dot_slash: bool,
    pub default_line_ending: String,
    pub open_export_folder: bool,
    pub export_bare_html: bool,
    pub auto_pair: bool,
    pub smart_paste: bool,
    pub split_preview: bool,
    pub custom_theme: bool,
    pub sidebar_mode: String,
    pub files_view: String,
    pub folders_first: bool,
    pub file_sort_key: String,
    pub file_sort_reverse: bool,
    pub tab_views: HashMap<String, TabView>,
    #[serde(default)]
    pub ai_panel_open: bool,
    #[serde(default = "default_ai_panel_width")]
    pub ai_panel_width: u32,
    pub last_root: Option<String>,
    pub open_tabs: Vec<String>,
    pub active_tab: Option<String>,
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory.join("settings.json"))
}

pub fn load(app: &AppHandle) -> Result<Settings, String> {
    let path = settings_path(app)?;
    if !path.exists() {
        return Ok(Settings::default());
    }
    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    Ok(serde_json::from_slice(&bytes).unwrap_or_default())
}

pub fn store(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app)?;
    let json = serde_json::to_vec_pretty(settings).map_err(|error| error.to_string())?;
    files::atomic_write(&path, &json)
}

pub fn remember_root(app: &AppHandle, root: &Path) -> Result<(), String> {
    let _guard = settings_lock().lock().map_err(|_| "lock".to_string())?;
    let mut settings = load(app)?;
    let value = path_string(root);
    settings
        .recent_roots
        .retain(|item| !paths_equal(item, root));
    settings.recent_roots.insert(0, value.clone());
    settings.recent_roots.truncate(12);
    settings.last_root = Some(value);
    store(app, &settings)
}

pub fn paths_equal(stored: &str, candidate: &Path) -> bool {
    let Ok(stored_path) = dunce::canonicalize(Path::new(stored)) else {
        return stored
            .replace('/', "\\")
            .eq_ignore_ascii_case(&path_string(candidate).replace('/', "\\"));
    };
    let Ok(candidate_path) = dunce::canonicalize(candidate) else {
        return false;
    };
    stored_path == candidate_path
}

pub fn is_known_root(settings: &Settings, candidate: &Path) -> bool {
    settings
        .recent_roots
        .iter()
        .any(|root| paths_equal(root, candidate))
}

pub fn save_session(app: &AppHandle, patch: SessionPatch) -> Result<Settings, String> {
    let _guard = settings_lock().lock().map_err(|_| "lock".to_string())?;
    let mut settings = load(app)?;
    settings.theme = match patch.theme.as_str() {
        "light" | "dark" | "system" => patch.theme,
        _ => "system".into(),
    };
    settings.locale = match patch.locale.as_str() {
        "zh" | "en" | "system" => patch.locale,
        _ => default_locale(),
    };
    settings.sidebar_collapsed = patch.sidebar_collapsed;
    settings.sidebar_width = patch.sidebar_width.clamp(180, 480);
    settings.toolbar_visible = patch.toolbar_visible;
    settings.focus_mode = patch.focus_mode;
    settings.typewriter_mode = patch.typewriter_mode;
    settings.auto_save = patch.auto_save;
    settings.font_size = match patch.font_size {
        16 | 18 | 19 | 21 | 24 => patch.font_size,
        _ => default_font_size(),
    };
    settings.content_width = match patch.content_width.as_str() {
        "narrow" | "normal" | "wide" => patch.content_width,
        _ => default_content_width(),
    };
    settings.inline_math = patch.inline_math;
    settings.block_math = patch.block_math;
    settings.mermaid_diagrams = patch.mermaid_diagrams;
    settings.prefer_relative_images = patch.prefer_relative_images;
    settings.image_dot_slash = patch.image_dot_slash;
    settings.default_line_ending = match patch.default_line_ending.as_str() {
        "lf" | "crlf" | "auto" => patch.default_line_ending,
        _ => default_line_ending(),
    };
    settings.open_export_folder = patch.open_export_folder;
    settings.export_bare_html = patch.export_bare_html;
    settings.auto_pair = patch.auto_pair;
    settings.smart_paste = patch.smart_paste;
    settings.split_preview = patch.split_preview;
    settings.custom_theme = patch.custom_theme;
    settings.sidebar_mode = match patch.sidebar_mode.as_str() {
        "files" | "outline" | "search" => patch.sidebar_mode,
        _ => default_sidebar_mode(),
    };
    settings.files_view = match patch.files_view.as_str() {
        "tree" | "list" => patch.files_view,
        _ => default_files_view(),
    };
    settings.folders_first = patch.folders_first;
    settings.file_sort_key = match patch.file_sort_key.as_str() {
        "name" | "title" => patch.file_sort_key,
        _ => default_file_sort_key(),
    };
    settings.file_sort_reverse = patch.file_sort_reverse;
    settings.ai_panel_open = patch.ai_panel_open;
    settings.ai_panel_width = patch.ai_panel_width.clamp(280, 520);
    settings.tab_views = patch
        .tab_views
        .into_iter()
        .filter(|(path, _)| {
            settings
                .recent_roots
                .iter()
                .any(|root| path_starts_with(path, root))
        })
        .collect();
    if let Some(root) = patch.last_root.as_deref() {
        if settings
            .recent_roots
            .iter()
            .any(|item| item == root || paths_equal(item, Path::new(root)))
        {
            settings.last_root = Some(root.to_string());
        }
    }
    settings.open_tabs = patch
        .open_tabs
        .into_iter()
        .filter(|path| {
            settings
                .recent_roots
                .iter()
                .any(|root| path_starts_with(path, root))
        })
        .collect();
    settings.active_tab = patch
        .active_tab
        .filter(|path| settings.open_tabs.iter().any(|tab| tab == path));
    store(app, &settings)?;
    Ok(settings)
}

pub fn clear_recent_roots(app: &AppHandle) -> Result<Settings, String> {
    let _guard = settings_lock().lock().map_err(|_| "lock".to_string())?;
    let mut settings = load(app)?;
    settings.recent_roots.clear();
    store(app, &settings)?;
    Ok(settings)
}

pub fn themes_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    let themes = directory.join("themes");
    fs::create_dir_all(&themes).map_err(|error| error.to_string())?;
    Ok(themes)
}

pub fn ensure_custom_theme(app: &AppHandle) -> Result<PathBuf, String> {
    let themes = themes_dir(app)?;
    let custom = themes.join("custom.css");
    if !custom.exists() {
        let starter = "/* Vialo custom theme */\n/* :root {\n  --accent: #e0620d;\n} */\n";
        files::atomic_write(&custom, starter.as_bytes())?;
    }
    Ok(custom)
}

pub fn read_custom_theme(app: &AppHandle) -> Result<String, String> {
    let custom = ensure_custom_theme(app)?;
    fs::read_to_string(&custom).map_err(|error| error.to_string())
}

pub fn open_themes_folder(app: &AppHandle) -> Result<(), String> {
    let themes = themes_dir(app)?;
    ensure_custom_theme(app)?;
    files::reveal_in_file_manager(&themes)
}

fn path_starts_with(path: &str, root: &str) -> bool {
    let path = path
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_ascii_lowercase();
    let root = root
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_ascii_lowercase();
    path == root || path.starts_with(&(root + "/"))
}
