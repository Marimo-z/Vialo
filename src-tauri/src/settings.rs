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
#[serde(default, rename_all = "camelCase")]
pub struct ThemePalettes {
    pub light: String,
    pub dark: String,
}

impl Default for ThemePalettes {
    fn default() -> Self {
        Self {
            light: "paper".into(),
            dark: "dusk".into(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: String,
    #[serde(default)]
    pub palettes: ThemePalettes,
    #[serde(default = "default_locale")]
    pub locale: String,
    pub sidebar_collapsed: bool,
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: u32,
    #[serde(default = "default_true")]
    pub toolbar_visible: bool,
    #[serde(default)]
    pub focus_mode: bool,
    #[serde(default)]
    pub typewriter_mode: bool,
    #[serde(default)]
    pub read_only_mode: bool,
    #[serde(default)]
    pub auto_save: bool,
    #[serde(default = "default_auto_save_delay_ms")]
    pub auto_save_delay_ms: u32,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_editor_font")]
    pub editor_font: String,
    #[serde(default = "default_mono_font")]
    pub mono_font: String,
    #[serde(default = "default_line_height")]
    pub line_height: f64,
    #[serde(default)]
    pub spellcheck: bool,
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
    #[serde(default = "default_true")]
    pub show_images: bool,
    #[serde(default = "default_line_ending")]
    pub default_line_ending: String,
    #[serde(default)]
    pub new_encoding: String,
    #[serde(default)]
    pub fallback_encoding: String,

    #[serde(default = "default_true")]
    pub open_export_folder: bool,
    #[serde(default)]
    pub export_bare_html: bool,
    #[serde(default = "default_true")]
    pub auto_pair: bool,
    #[serde(default = "default_true")]
    pub show_back_to_top: bool,
    #[serde(default = "default_true")]
    pub smart_paste: bool,
    #[serde(default)]
    pub split_preview: bool,
    #[serde(default = "default_true")]
    pub custom_theme: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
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
    #[serde(default = "default_true")]
    pub ai_panel_open: bool,
    #[serde(default = "default_ai_panel_width")]
    pub ai_panel_width: u32,
    pub recent_roots: Vec<String>,
    pub last_root: Option<String>,
    pub open_tabs: Vec<String>,
    pub active_tab: Option<String>,
}

/// Durable preferences plus the recent-folder list. Written to preferences.json.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    #[serde(default)]
    typography_version: u32,
    #[serde(default = "default_theme")]
    theme: String,
    #[serde(default)]
    palettes: ThemePalettes,
    #[serde(default = "default_locale")]
    locale: String,
    #[serde(default)]
    auto_save: bool,
    #[serde(default = "default_auto_save_delay_ms")]
    auto_save_delay_ms: u32,
    #[serde(default = "default_font_size")]
    font_size: u32,
    #[serde(default = "default_editor_font")]
    editor_font: String,
    #[serde(default = "default_mono_font")]
    mono_font: String,
    #[serde(default = "default_line_height")]
    line_height: f64,
    #[serde(default)]
    spellcheck: bool,
    #[serde(default = "default_content_width")]
    content_width: String,
    #[serde(default = "default_true")]
    inline_math: bool,
    #[serde(default = "default_true")]
    block_math: bool,
    #[serde(default = "default_true")]
    mermaid_diagrams: bool,
    #[serde(default = "default_true")]
    prefer_relative_images: bool,
    #[serde(default)]
    image_dot_slash: bool,
    #[serde(default = "default_true")]
    show_images: bool,
    #[serde(default = "default_line_ending")]
    default_line_ending: String,
    #[serde(default)]
    new_encoding: String,
    #[serde(default)]
    fallback_encoding: String,

    #[serde(default = "default_true")]
    open_export_folder: bool,
    #[serde(default)]
    export_bare_html: bool,
    #[serde(default = "default_true")]
    auto_pair: bool,
    #[serde(default = "default_true")]
    show_back_to_top: bool,
    #[serde(default = "default_true")]
    smart_paste: bool,
    #[serde(default = "default_true")]
    custom_theme: bool,
    #[serde(default = "default_true")]
    auto_check_updates: bool,
    #[serde(default)]
    recent_roots: Vec<String>,
}

/// UI chrome restored between launches. Written to session.json.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionData {
    #[serde(default)]
    sidebar_collapsed: bool,
    #[serde(default = "default_sidebar_width")]
    sidebar_width: u32,
    #[serde(default = "default_true")]
    toolbar_visible: bool,
    #[serde(default)]
    focus_mode: bool,
    #[serde(default)]
    typewriter_mode: bool,
    #[serde(default)]
    read_only_mode: bool,
    #[serde(default)]
    split_preview: bool,
    #[serde(default = "default_sidebar_mode")]
    sidebar_mode: String,
    #[serde(default = "default_files_view")]
    files_view: String,
    #[serde(default = "default_true")]
    folders_first: bool,
    #[serde(default = "default_file_sort_key")]
    file_sort_key: String,
    #[serde(default)]
    file_sort_reverse: bool,
    #[serde(default)]
    tab_views: HashMap<String, TabView>,
    #[serde(default = "default_true")]
    ai_panel_open: bool,
    #[serde(default = "default_ai_panel_width")]
    ai_panel_width: u32,
    #[serde(default)]
    last_root: Option<String>,
    #[serde(default)]
    open_tabs: Vec<String>,
    #[serde(default)]
    active_tab: Option<String>,
}

fn default_ai_panel_width() -> u32 {
    360
}

fn default_sidebar_width() -> u32 {
    260
}

const TYPOGRAPHY_VERSION: u32 = 1;

fn default_font_size() -> u32 {
    17
}

fn default_editor_font() -> String {
    "default".into()
}

fn default_mono_font() -> String {
    "default".into()
}

fn default_line_height() -> f64 {
    1.65
}

fn default_auto_save_delay_ms() -> u32 {
    900
}

fn default_content_width() -> String {
    "normal".into()
}

fn default_theme() -> String {
    "system".into()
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

impl Default for Preferences {
    fn default() -> Self {
        Self {
            typography_version: TYPOGRAPHY_VERSION,
            theme: default_theme(),
            palettes: ThemePalettes::default(),
            locale: default_locale(),
            auto_save: false,
            auto_save_delay_ms: default_auto_save_delay_ms(),
            font_size: default_font_size(),
            editor_font: default_editor_font(),
            mono_font: default_mono_font(),
            line_height: default_line_height(),
            spellcheck: false,
            content_width: default_content_width(),
            inline_math: true,
            block_math: true,
            mermaid_diagrams: true,
            prefer_relative_images: true,
            show_images: true,
            image_dot_slash: false,
            default_line_ending: default_line_ending(),
            new_encoding: "utf8".into(),
            fallback_encoding: "system".into(),
            open_export_folder: true,
            export_bare_html: false,
            auto_pair: true,
            show_back_to_top: true,
            smart_paste: true,
            custom_theme: true,
            auto_check_updates: true,
            recent_roots: Vec::new(),
        }
    }
}

impl Default for SessionData {
    fn default() -> Self {
        Self {
            sidebar_collapsed: false,
            sidebar_width: default_sidebar_width(),
            toolbar_visible: true,
            focus_mode: false,
            typewriter_mode: false,
            read_only_mode: false,
            split_preview: false,
            sidebar_mode: default_sidebar_mode(),
            files_view: default_files_view(),
            folders_first: true,
            file_sort_key: default_file_sort_key(),
            file_sort_reverse: false,
            tab_views: HashMap::new(),
            ai_panel_open: true,
            ai_panel_width: default_ai_panel_width(),
            last_root: None,
            open_tabs: Vec::new(),
            active_tab: None,
        }
    }
}

impl Default for Settings {
    fn default() -> Self {
        merge(Preferences::default(), SessionData::default())
    }
}

pub fn valid_pack_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.split('-').all(|part| {
            !part.is_empty()
                && part.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        })
}

fn sanitize_locale(value: &str) -> String {
    if value.strip_prefix("custom:").is_some_and(valid_pack_id) {
        return value.to_string();
    }
    match value {
        "zh" | "zh-TW" | "en" | "ja" | "ko" | "system" => value.to_string(),
        _ => default_locale(),
    }
}

fn merge(prefs: Preferences, session: SessionData) -> Settings {
    Settings {
        theme: prefs.theme,
        palettes: prefs.palettes,
        locale: sanitize_locale(&prefs.locale),
        sidebar_collapsed: session.sidebar_collapsed,
        sidebar_width: session.sidebar_width,
        toolbar_visible: session.toolbar_visible,
        focus_mode: session.focus_mode,
        typewriter_mode: session.typewriter_mode,
        read_only_mode: session.read_only_mode,
        auto_save: prefs.auto_save,
        auto_save_delay_ms: prefs.auto_save_delay_ms,
        font_size: prefs.font_size,
        editor_font: prefs.editor_font,
        mono_font: prefs.mono_font,
        line_height: prefs.line_height,
        spellcheck: prefs.spellcheck,
        content_width: prefs.content_width,
        inline_math: prefs.inline_math,
        block_math: prefs.block_math,
        mermaid_diagrams: prefs.mermaid_diagrams,
        prefer_relative_images: prefs.prefer_relative_images,
        show_images: prefs.show_images,
        image_dot_slash: prefs.image_dot_slash,
        default_line_ending: prefs.default_line_ending,
        new_encoding: prefs.new_encoding,
        fallback_encoding: prefs.fallback_encoding,
        open_export_folder: prefs.open_export_folder,
        export_bare_html: prefs.export_bare_html,
        auto_pair: prefs.auto_pair,
        show_back_to_top: prefs.show_back_to_top,
        smart_paste: prefs.smart_paste,
        split_preview: session.split_preview,
        custom_theme: prefs.custom_theme,
        auto_check_updates: prefs.auto_check_updates,
        sidebar_mode: session.sidebar_mode,
        files_view: session.files_view,
        folders_first: session.folders_first,
        file_sort_key: session.file_sort_key,
        file_sort_reverse: session.file_sort_reverse,
        tab_views: session.tab_views,
        ai_panel_open: session.ai_panel_open,
        ai_panel_width: session.ai_panel_width,
        recent_roots: prefs.recent_roots,
        last_root: session.last_root,
        open_tabs: session.open_tabs,
        active_tab: session.active_tab,
    }
}

fn split(settings: &Settings) -> (Preferences, SessionData) {
    (
        Preferences {
            typography_version: TYPOGRAPHY_VERSION,
            theme: settings.theme.clone(),
            palettes: settings.palettes.clone(),
            locale: settings.locale.clone(),
            auto_save: settings.auto_save,
            auto_save_delay_ms: settings.auto_save_delay_ms,
            font_size: settings.font_size,
            editor_font: settings.editor_font.clone(),
            mono_font: settings.mono_font.clone(),
            line_height: settings.line_height,
            spellcheck: settings.spellcheck,
            content_width: settings.content_width.clone(),
            inline_math: settings.inline_math,
            block_math: settings.block_math,
            mermaid_diagrams: settings.mermaid_diagrams,
            prefer_relative_images: settings.prefer_relative_images,
            show_images: settings.show_images,
            image_dot_slash: settings.image_dot_slash,
            default_line_ending: settings.default_line_ending.clone(),
            new_encoding: settings.new_encoding.clone(),
            fallback_encoding: settings.fallback_encoding.clone(),
            open_export_folder: settings.open_export_folder,
            export_bare_html: settings.export_bare_html,
            auto_pair: settings.auto_pair,
            show_back_to_top: settings.show_back_to_top,
            smart_paste: settings.smart_paste,
            custom_theme: settings.custom_theme,
            auto_check_updates: settings.auto_check_updates,
            recent_roots: settings.recent_roots.clone(),
        },
        SessionData {
            sidebar_collapsed: settings.sidebar_collapsed,
            sidebar_width: settings.sidebar_width,
            toolbar_visible: settings.toolbar_visible,
            focus_mode: settings.focus_mode,
            typewriter_mode: settings.typewriter_mode,
            read_only_mode: settings.read_only_mode,
            split_preview: settings.split_preview,
            sidebar_mode: settings.sidebar_mode.clone(),
            files_view: settings.files_view.clone(),
            folders_first: settings.folders_first,
            file_sort_key: settings.file_sort_key.clone(),
            file_sort_reverse: settings.file_sort_reverse,
            tab_views: settings.tab_views.clone(),
            ai_panel_open: settings.ai_panel_open,
            ai_panel_width: settings.ai_panel_width,
            last_root: settings.last_root.clone(),
            open_tabs: settings.open_tabs.clone(),
            active_tab: settings.active_tab.clone(),
        },
    )
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPatch {
    pub theme: String,
    #[serde(default)]
    pub palettes: ThemePalettes,
    pub locale: String,
    pub sidebar_collapsed: bool,
    pub sidebar_width: u32,
    pub toolbar_visible: bool,
    pub focus_mode: bool,
    pub typewriter_mode: bool,
    #[serde(default)]
    pub read_only_mode: bool,
    pub auto_save: bool,
    #[serde(default = "default_auto_save_delay_ms")]
    pub auto_save_delay_ms: u32,
    pub font_size: u32,
    #[serde(default = "default_editor_font")]
    pub editor_font: String,
    #[serde(default = "default_mono_font")]
    pub mono_font: String,
    #[serde(default = "default_line_height")]
    pub line_height: f64,
    #[serde(default)]
    pub spellcheck: bool,
    pub content_width: String,
    pub inline_math: bool,
    pub block_math: bool,
    pub mermaid_diagrams: bool,
    pub prefer_relative_images: bool,
    pub image_dot_slash: bool,
    #[serde(default = "default_true")]
    pub show_images: bool,
    pub default_line_ending: String,
    #[serde(default)]
    pub new_encoding: String,
    #[serde(default)]
    pub fallback_encoding: String,

    pub open_export_folder: bool,
    pub export_bare_html: bool,
    pub auto_pair: bool,
    #[serde(default = "default_true")]
    pub show_back_to_top: bool,
    pub smart_paste: bool,
    pub split_preview: bool,
    pub custom_theme: bool,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    pub sidebar_mode: String,
    pub files_view: String,
    pub folders_first: bool,
    pub file_sort_key: String,
    pub file_sort_reverse: bool,
    pub tab_views: HashMap<String, TabView>,
    #[serde(default = "default_true")]
    pub ai_panel_open: bool,
    #[serde(default = "default_ai_panel_width")]
    pub ai_panel_width: u32,
    pub last_root: Option<String>,
    pub open_tabs: Vec<String>,
    pub active_tab: Option<String>,
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    crate::portable::check(&directory)?;
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    Ok(directory)
}

fn preferences_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("preferences.json"))
}

fn session_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("session.json"))
}

fn legacy_settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join("settings.json"))
}

fn read_json<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> T {
    let Ok(bytes) = fs::read(path) else {
        return T::default();
    };
    crate::portable::decode(&bytes).unwrap_or_default()
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let json = if crate::portable::enabled() {
        crate::portable::encode(value)
    } else {
        serde_json::to_vec_pretty(value)
    }.map_err(|error| error.to_string())?;
    if crate::portable::enabled() && fs::read(path).is_ok_and(|saved| saved == json) {
        return Ok(());
    }
    files::atomic_write(path, &json)
}

fn write_preferences(app: &AppHandle, prefs: &Preferences) -> Result<(), String> {
    write_json(&preferences_path(app)?, prefs)
}

fn write_session(app: &AppHandle, session: &SessionData) -> Result<(), String> {
    write_json(&session_path(app)?, session)
}

fn write_both(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let (prefs, session) = split(settings);
    write_preferences(app, &prefs)?;
    write_session(app, &session)
}

fn reset_typography(prefs: &mut Preferences) {
    prefs.editor_font = default_editor_font();
    prefs.font_size = default_font_size();
    prefs.line_height = default_line_height();
    prefs.typography_version = TYPOGRAPHY_VERSION;
}

fn load_preferences(path: &Path) -> Result<Preferences, String> {
    // Never persist fallback defaults over a file we could not read.
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let mut prefs: Preferences = crate::portable::decode(&bytes).map_err(|e| e.to_string())?;
    if prefs.typography_version < TYPOGRAPHY_VERSION {
        reset_typography(&mut prefs);
        write_json(path, &prefs)?;
    }
    Ok(prefs)
}

/// Load merged settings. Migrates a legacy settings.json into the split files once.
fn load_unlocked(app: &AppHandle) -> Result<Settings, String> {
    let prefs_path = preferences_path(app)?;
    let session_file = session_path(app)?;
    load_files(&prefs_path, &session_file, &legacy_settings_path(app)?)
}

fn load_files(prefs_path: &Path, session_file: &Path, legacy: &Path) -> Result<Settings, String> {
    if !prefs_path.exists() {
        if legacy.exists() {
            let bytes = fs::read(legacy).map_err(|e| e.to_string())?;
            let settings: Settings = crate::portable::decode(&bytes).map_err(|e| e.to_string())?;
            let (mut prefs, session) = split(&settings);
            reset_typography(&mut prefs);
            write_json(session_file, &session)?;
            write_json(prefs_path, &prefs)?;
            return Ok(merge(prefs, session));
        }
        return Ok(Settings::default());
    }
    // Back up the split files before any preference migration can rewrite them.
    for file in [prefs_path, session_file] {
        let backup = file.with_extension("json.pre-1.6");
        if !crate::portable::enabled() && file.exists() && !backup.exists() {
            files::atomic_write(&backup, &fs::read(file).map_err(|e| e.to_string())?)?;
        }
    }
    let prefs = load_preferences(prefs_path)?;
    let session = if session_file.exists() {
        read_json::<SessionData>(session_file)
    } else {
        SessionData::default()
    };
    Ok(merge(prefs, session))
}

pub fn load(app: &AppHandle) -> Result<Settings, String> {
    let _guard = settings_lock().lock().map_err(|_| "lock".to_string())?;
    load_unlocked(app)
}

pub fn remember_root(app: &AppHandle, root: &Path) -> Result<(), String> {
    let _guard = settings_lock().lock().map_err(|_| "lock".to_string())?;
    let mut settings = load_unlocked(app)?;
    let value = path_string(root);
    settings
        .recent_roots
        .retain(|item| !paths_equal(item, root));
    settings.recent_roots.insert(0, value.clone());
    settings.recent_roots.truncate(12);
    // last_root is session chrome; keep it in sync so a crash still reopens this folder.
    settings.last_root = Some(value);
    let (prefs, session) = split(&settings);
    write_preferences(app, &prefs)?;
    write_session(app, &session)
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
    let mut settings = load_unlocked(app)?;
    settings.theme = match patch.theme.as_str() {
        "light" | "dark" | "system" => patch.theme,
        _ => default_theme(),
    };
    settings.palettes = patch.palettes;
    settings.locale = sanitize_locale(&patch.locale);
    settings.sidebar_collapsed = patch.sidebar_collapsed;
    settings.sidebar_width = patch.sidebar_width.clamp(180, 480);
    settings.toolbar_visible = patch.toolbar_visible;
    settings.focus_mode = patch.focus_mode;
    settings.typewriter_mode = patch.typewriter_mode;
    settings.read_only_mode = patch.read_only_mode;
    settings.auto_save = patch.auto_save;
    settings.auto_save_delay_ms = nearest_auto_save_delay(patch.auto_save_delay_ms);
    settings.font_size = patch.font_size.clamp(14, 32);
    settings.editor_font = sanitize_editor_font(&patch.editor_font);
    settings.mono_font = sanitize_mono_font(&patch.mono_font);
    settings.line_height = sanitize_line_height(patch.line_height);
    settings.spellcheck = patch.spellcheck;
    settings.content_width = match patch.content_width.as_str() {
        "narrow" | "normal" | "wide" => patch.content_width,
        _ => default_content_width(),
    };
    settings.inline_math = patch.inline_math;
    settings.block_math = patch.block_math;
    settings.mermaid_diagrams = patch.mermaid_diagrams;
    settings.prefer_relative_images = patch.prefer_relative_images;
    settings.show_images = patch.show_images;
    settings.image_dot_slash = patch.image_dot_slash;
    settings.new_encoding = patch.new_encoding;
    settings.fallback_encoding = patch.fallback_encoding;
    settings.default_line_ending = match patch.default_line_ending.as_str() {
        "lf" | "crlf" | "auto" => patch.default_line_ending,
        _ => default_line_ending(),
    };
    settings.open_export_folder = patch.open_export_folder;
    settings.export_bare_html = patch.export_bare_html;
    settings.auto_pair = patch.auto_pair;
    settings.show_back_to_top = patch.show_back_to_top;
    settings.smart_paste = patch.smart_paste;
    settings.split_preview = patch.split_preview;
    settings.custom_theme = patch.custom_theme;
    settings.auto_check_updates = patch.auto_check_updates;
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
    write_both(app, &settings)?;
    Ok(settings)
}

pub fn clear_recent_roots(app: &AppHandle) -> Result<Settings, String> {
    let _guard = settings_lock().lock().map_err(|_| "lock".to_string())?;
    let mut settings = load_unlocked(app)?;
    settings.recent_roots.clear();
    let (prefs, _) = split(&settings);
    write_preferences(app, &prefs)?;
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

fn sanitize_editor_font(value: &str) -> String {
    match value {
        "default" | "serif" | "sans" | "songti" => value.to_string(),
        _ if ["system:", "file:"].iter().any(|prefix| {
            value.strip_prefix(prefix).is_some_and(|name| {
                !name.trim().is_empty() && name.len() <= 1024 && !name.contains(char::is_control)
            })
        }) => value.to_string(),
        _ => default_editor_font(),
    }
}

fn sanitize_mono_font(value: &str) -> String {
    match value {
        "default" | "cascadiacode" | "consolas" | "jetbrains" => value.to_string(),
        _ => default_mono_font(),
    }
}

fn sanitize_line_height(value: f64) -> f64 {
    if !value.is_finite() {
        return default_line_height();
    }
    value.clamp(1.4, 2.4)
}

fn nearest_auto_save_delay(value: u32) -> u32 {
    const CHOICES: [u32; 3] = [300, 900, 2000];
    CHOICES
        .into_iter()
        .min_by_key(|choice| choice.abs_diff(value))
        .unwrap_or_else(default_auto_save_delay_ms)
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

#[cfg(test)]
mod view_defaults {
    use super::*;

    #[test]
    fn backup_preserves_original_session_on_repeated_upgrade() {
        let tmp = tempfile::tempdir().unwrap();
        let prefs = tmp.path().join("preferences.json");
        let session = tmp.path().join("session.json");
        let old = tmp.path().join("settings.json");
        let (preferences, data) = split(&Settings::default());
        write_json(&prefs, &preferences).unwrap();
        write_json(&session, &data).unwrap();
        let original = fs::read(&session).unwrap();
        load_files(&prefs, &session, &old).unwrap();
        fs::write(&session, b"{}").unwrap();
        load_files(&prefs, &session, &old).unwrap();
        assert_eq!(fs::read(session.with_extension("json.pre-1.6")).unwrap(), original);
    }

    #[test]
    fn typography_migrates_once_for_both_formats() {
        for legacy in [false, true] {
            let dir = tempfile::tempdir().unwrap();
            let prefs = dir.path().join("preferences.json");
            let session = dir.path().join("session.json");
            let old = dir.path().join("settings.json");
            let load = || load_files(&prefs, &session, &old).unwrap();
            let fresh = load();
            assert_eq!((fresh.font_size, fresh.line_height), (17, 1.65));
            let path = if legacy { &old } else { &prefs };
            let mut raw = if legacy {
                serde_json::to_value(&fresh).unwrap()
            } else {
                serde_json::to_value(Preferences::default()).unwrap()
            };
            raw.as_object_mut().unwrap().remove("typographyVersion");
            raw["editorFont"] = "songti".into();
            raw["fontSize"] = 23.into();
            raw["lineHeight"] = 1.9.into();
            raw["monoFont"] = "consolas".into();
            raw["theme"] = "dark".into();
            write_json(path, &raw).unwrap();
            let mut upgraded = load();
            assert_eq!(upgraded.editor_font, "default");
            assert_eq!((upgraded.font_size, upgraded.line_height), (17, 1.65));
            assert_eq!(upgraded.mono_font, "consolas");
            assert_eq!(upgraded.theme, "dark");
            upgraded.editor_font = "serif".into();
            upgraded.font_size = 20;
            upgraded.line_height = 1.9;
            write_json(&prefs, &split(&upgraded).0).unwrap();
            for _ in 0..2 {
                let saved = load();
                assert_eq!(saved.editor_font, "serif");
                assert_eq!((saved.font_size, saved.line_height), (20, 1.9));
            }
        }
    }

    #[test]
    fn custom_font_settings_survive_reload() {
        for key in ["system:Microsoft YaHei", "file:Sample.otf", "file:Sample.ttf"] {
            let dir = tempfile::tempdir().unwrap();
            let prefs = dir.path().join("preferences.json");
            let session = dir.path().join("session.json");
            let old = dir.path().join("settings.json");
            let mut settings = load_files(&prefs, &session, &old).unwrap();
            settings.editor_font = sanitize_editor_font(key);
            write_json(&prefs, &split(&settings).0).unwrap();
            assert_eq!(load_files(&prefs, &session, &old).unwrap().editor_font, key);
        }
        assert_eq!(sanitize_editor_font("system:"), "default");
    }

    #[test]
    fn invalid_preferences_are_not_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("preferences.json");
        fs::write(&path, "{").unwrap();
        assert!(load_preferences(&path).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "{");
    }

    #[test]
    fn shows_tools_on_first_launch_and_respects_hidden_panels() {
        let fresh = SessionData::default();
        assert!(fresh.ai_panel_open && fresh.toolbar_visible);
        let legacy: SessionData = serde_json::from_str("{}").unwrap();
        assert!(legacy.ai_panel_open && legacy.toolbar_visible);
        let saved: SessionData = serde_json::from_str(r#"{"aiPanelOpen":false,"toolbarVisible":false}"#).unwrap();
        assert!(!saved.ai_panel_open && !saved.toolbar_visible);
    }
}
