#[cfg(windows)]
#[tauri::command]
pub fn login_start(enabled: Option<bool>) -> Result<bool, String> {
    use winreg::{enums::*, RegKey};
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(
            r"Software\Microsoft\Windows\CurrentVersion\Run",
            KEY_READ | if enabled.is_some() { KEY_SET_VALUE } else { 0 },
        )
        .map_err(|e| e.to_string())?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let command = format!("\"{}\"", exe.display());
    let current = key.get_value::<String, _>("Vialo").ok();
    match enabled {
        Some(true) => {
            key.set_value("Vialo", &command)
                .map_err(|e| e.to_string())?;
            Ok(true)
        }
        Some(false) if current.as_ref() == Some(&command) => {
            key.delete_value("Vialo").map_err(|e| e.to_string())?;
            Ok(false)
        }
        _ => Ok(current.as_ref() == Some(&command)),
    }
}

#[cfg(windows)]
#[tauri::command]
pub fn open_default_apps() -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg("ms-settings:defaultapps")
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(windows)]
#[tauri::command]
pub fn hide_to_tray(
    window: tauri::WebviewWindow,
    restore: String,
    quit: String,
) -> Result<(), String> {
    use tauri::{
        menu::{Menu, MenuItem},
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        Emitter, Manager,
    };
    let app = window.app_handle();
    let show = |app: &tauri::AppHandle| {
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.show();
            let _ = main.unminimize();
            let _ = main.set_focus();
        }
        if let Some(tray) = app.tray_by_id("vialo") {
            let _ = tray.set_visible(false);
        }
    };
    if let Some(tray) = app.tray_by_id("vialo") {
        tray.set_visible(true).map_err(|e| e.to_string())?;
    } else {
        let error = |e: tauri::Error| e.to_string();
        let open = MenuItem::with_id(app, "restore", restore, true, None::<&str>).map_err(error)?;
        let exit = MenuItem::with_id(app, "quit", quit, true, None::<&str>).map_err(error)?;
        let menu = Menu::with_items(app, &[&open, &exit]).map_err(error)?;
        TrayIconBuilder::with_id("vialo")
            .icon(app.default_window_icon().ok_or("missing icon")?.clone())
            .tooltip("Vialo")
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_menu_event(move |app, event| {
                if matches!(event.id().as_ref(), "restore" | "quit") {
                    show(app);
                    if event.id().as_ref() == "quit" {
                        let _ = app.emit("vialo-tray-quit", ());
                    }
                }
            })
            .on_tray_icon_event(move |tray, event| {
                if matches!(
                    event,
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                ) {
                    show(tray.app_handle());
                }
            })
            .build(app)
            .map_err(error)?;
    }
    window.hide().map_err(|e| e.to_string())
}
