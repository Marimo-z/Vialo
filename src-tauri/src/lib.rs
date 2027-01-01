mod desktop_options;
mod pandoc;
mod conversion;
mod ai_chat;
mod ai_config;
mod commands;
mod files;
mod favorites;
mod languages;
mod history;
mod open_files;
mod resources;
mod recovery;
mod recycle;
mod spaces;
mod pdf;
mod portable;
mod settings;
mod fonts;
mod state;
mod spelling;
mod update;
mod watcher;

use state::AppState;

#[tauri::command]
fn open_devtools(window: tauri::WebviewWindow) {
    window.open_devtools();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    #[cfg(windows)]
    let cache = match portable::windows::configure(context.config_mut()) {
        Ok(cache) => cache,
        Err(error) => {
            portable::windows::alert(&format!("便携版启动失败，请检查 U 盘写入权限、可用空间和运行环境。\nPortable startup failed. Check drive permissions, space and runtime.\n{error}"));
            return;
        }
    };
    #[cfg(windows)]
    let webview_dir = cache.as_ref().map(|c| c.path.join("WebView"));
    let mut builder = tauri::Builder::default();
    #[cfg(windows)]
    {
        builder = builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            .manage(update::Pending::default());
    }

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            #[cfg(windows)]
            if let Some(tray) = app.tray_by_id("vialo") {
                use tauri::Manager;
                if let Some(main) = app.get_webview_window("main") {
                    let _ = main.show();
                    let _ = main.set_focus();
                }
                let _ = tray.set_visible(false);
            }
            let files = open_files::paths_from_args(argv.into_iter().skip(1));
            open_files::deliver(app, files);
        }));
    }

    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .manage(recovery::Recovery::default())
        .manage(open_files::PendingOpenFiles::default())
        .manage(open_files::PendingDrop::default())
        .on_window_event(open_files::handle_drop)
        .setup(move |#[allow(unused_variables)] app| {
            #[cfg(windows)]
            if let Some(dir) = webview_dir {
                tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
                    .initialization_script("window.__VIALO_PORTABLE__ = true;")
                    .data_directory(dir)
                    .build()?;
            }
            #[cfg(any(windows, target_os = "linux"))]
            {
                let files = open_files::collect_cli_files();
                open_files::deliver(app.handle(), files);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_devtools,
            #[cfg(windows)]
            desktop_options::login_start,
            #[cfg(windows)]
            desktop_options::open_default_apps,
            #[cfg(windows)]
            desktop_options::hide_to_tray,
            portable::portable_preferences,
            fonts::system_fonts,
            update::available_update,
            #[cfg(windows)]
            update::download_update,
            #[cfg(windows)]
            update::finish_update,
            recovery::checkpoint_draft,
            recovery::recover_drafts,
            spelling::spell_languages,
            spelling::spell_check,
            commands::pick_folder,
            open_files::take_drop,
            commands::open_known_root,
            commands::pick_markdown_file,
            commands::open_external_note,
            commands::list_dir,
            commands::read_note,
            commands::write_note,
            history::note_history,
            history::history_text,
            history::storage_report,
            history::stored_text,
            history::link_history,
            spaces::offline_spaces,
            history::retry_history,
            history::change_version,
            favorites::workspace_favorites,
            commands::create_entry,
            commands::rename_path,
            commands::delete_path,
            spaces::spaces,
            spaces::activate_space,
            commands::reveal_path,
            commands::write_image,
            commands::preview_image,
            commands::expose_image,
            commands::read_bytes,
            commands::save_note_as,
            commands::export_html,
            pandoc::pandoc_tool,
            conversion::convert_document,
            pdf::export_png,
            pdf::preview_pdf,
            pdf::pdf_page,
            pdf::release_pdf,
            pdf::export_pdf,
            commands::search_notes,
            commands::load_settings,
            commands::save_session,
            commands::load_ai_config,
            commands::save_ai_config,
            commands::ai_chat_stream,
            commands::ai_cancel,
            commands::clear_recent_roots,
            commands::open_themes_folder,
            languages::language_files,
            languages::manage_language,
            languages::language_dialog,
            commands::read_custom_theme,
            open_files::take_pending_open_files,
        ])
        .build(context);
    #[cfg(windows)]
    if let Err(error) = &app {
        portable::windows::alert(&error.to_string());
        return;
    }
    let app = app.expect("error while running Vialo");
    #[cfg(windows)]
    if let Some(cache) = cache {
        let status = app.run_return(|_, _| {});
        drop(cache);
        std::process::exit(status);
    }

    app.run(|#[allow(unused_variables)] app_handle, #[allow(unused_variables)] event| {
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = event {
            let files = urls
                .into_iter()
                .filter_map(|url| url.to_file_path().ok())
                .filter(|path| files::supported(path))
                .collect();
            open_files::deliver(&app_handle, files);
        }
    });
}
