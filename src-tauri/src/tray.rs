use tauri::menu::{MenuBuilder, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::playback_ops;
use crate::state::AppState;

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show musick", true, None::<&str>)?;
    let play_pause = MenuItem::with_id(app, "toggle", "Play / Pause", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Next Track", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", "Previous Track", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    let menu = MenuBuilder::new(app)
        .item(&show)
        .separator()
        .item(&play_pause)
        .item(&next)
        .item(&prev)
        .separator()
        .item(&quit)
        .build()?;

    let mut builder = TrayIconBuilder::with_id("musick-tray")
        .tooltip("musick")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|handle, event| {
            handle_tray_menu(handle, event.id.as_ref());
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    let _ = builder.build(app)?;
    Ok(())
}

fn handle_tray_menu(app: &AppHandle, id: &str) {
    match id {
        "show" => focus_main_window(app),
        "toggle" => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app_c.state::<AppState>();
                let _ = playback_ops::toggle_play_pause(&state, &app_c).await;
            });
        }
        "next" => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app_c.state::<AppState>();
                let _ = playback_ops::next_track(&state, &app_c, true).await;
            });
        }
        "prev" => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app_c.state::<AppState>();
                let _ = playback_ops::prev_track(&state, &app_c).await;
            });
        }
        "quit" => {
            let state = app.state::<AppState>();
            state.persist_session_blocking();
            app.exit(0);
        }
        _ => {}
    }
}

pub fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}
