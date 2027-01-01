use tauri::{AppHandle, State};

use crate::state::AppState;
use crate::updater::{UpdateSnapshot, service};

#[tauri::command]
pub async fn get_update_snapshot(state: State<'_, AppState>) -> Result<UpdateSnapshot, String> {
    Ok(state.updater.inner.lock().await.snapshot.clone())
}

#[tauri::command]
pub async fn check_for_updates(
    state: State<'_, AppState>,
    app: AppHandle,
    manual: bool,
) -> Result<UpdateSnapshot, String> {
    Ok(service::check_for_updates(&state, &app, manual).await)
}

#[tauri::command]
pub async fn download_update(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    service::download_update(&state, &app).await
}

#[tauri::command]
pub async fn install_update_and_restart(
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    service::install_update_and_restart(&state, &app).await
}

#[tauri::command]
pub async fn skip_update_version(
    state: State<'_, AppState>,
    app: AppHandle,
    version: String,
) -> Result<(), String> {
    service::skip_update_version(&state, &app, version).await
}
