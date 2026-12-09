mod ai_chat;
mod ai_config;
mod commands;
mod files;
mod resources;
mod recovery;
mod settings;
mod state;
mod watcher;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .manage(recovery::Recovery::default())
        .invoke_handler(tauri::generate_handler![
            recovery::checkpoint_draft,
            recovery::recover_drafts,
            commands::pick_folder,
            commands::open_known_root,
            commands::pick_markdown_file,
            commands::list_dir,
            commands::read_note,
            commands::write_note,
            commands::create_entry,
            commands::rename_path,
            commands::delete_path,
            commands::reveal_path,
            commands::write_image,
            commands::expose_image,
            commands::read_bytes,
            commands::save_note_as,
            commands::export_html,
            commands::search_notes,
            commands::load_settings,
            commands::save_session,
            commands::load_ai_config,
            commands::save_ai_config,
            commands::ai_chat_stream,
            commands::ai_cancel,
            commands::clear_recent_roots,
            commands::open_themes_folder,
            commands::read_custom_theme,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vialo");
}
