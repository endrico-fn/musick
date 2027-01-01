use tauri::{AppHandle, Manager, State};

use crate::state::AppState;

#[tauri::command]
pub fn window_minimize(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.minimize().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn window_toggle_maximize(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("main") {
        let is_max = win.is_maximized().map_err(|e| e.to_string())?;
        if is_max {
            win.unmaximize().map_err(|e| e.to_string())?;
            return Ok(false);
        }
        win.maximize().map_err(|e| e.to_string())?;
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
pub async fn window_close(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    let close_to_tray = state.tray_available() && state.config.read().await.close_to_tray;
    if close_to_tray {
        state.persist_session().await;
        if let Some(win) = app.get_webview_window("main") {
            win.hide().map_err(|e| e.to_string())?;
        }
    } else {
        let _ = state.audio.stop();
        state.persist_session().await;
        let db = state.db.clone();
        let _ = tokio::task::spawn_blocking(move || db.checkpoint_wal()).await;
        app.exit(0);
    }
    Ok(())
}

#[tauri::command]
pub fn window_is_maximized(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("main") {
        return win.is_maximized().map_err(|e| e.to_string());
    }
    Ok(false)
}
