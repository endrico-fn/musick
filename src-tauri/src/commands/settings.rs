use musick_audio::AudioDevice;
use musick_core::storage::AppConfig;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::state::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct SettingsSnapshot {
    pub config: AppConfig,
    pub audio_devices: Vec<AudioDevice>,
    pub cache_usage_bytes: u64,
    pub config_dir: String,
    pub data_dir: String,
    pub cache_dir: String,
    pub state_dir: String,
}

#[tauri::command]
pub async fn get_settings_snapshot(state: State<'_, AppState>) -> Result<SettingsSnapshot, String> {
    let config = state.config.read().await.clone();
    let audio_devices = state.audio.list_output_devices().unwrap_or_default();
    Ok(SettingsSnapshot {
        config,
        audio_devices,
        cache_usage_bytes: state.images.disk_usage_bytes(),
        config_dir: state.paths.config_dir.display().to_string(),
        data_dir: state.paths.data_dir.display().to_string(),
        cache_dir: state.paths.cache_dir.display().to_string(),
        state_dir: state.paths.state_dir.display().to_string(),
    })
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, AppState>,
    app: AppHandle,
    next: AppConfig,
) -> Result<AppConfig, String> {
    let mut sanitized = next;
    sanitized.volume = sanitized.volume.clamp(0.0, 1.0);
    sanitized.max_cache_mb = sanitized.max_cache_mb.clamp(32, 4096);

    let prev_device = state.config.read().await.audio_device.clone();
    let prev_native = state.config.read().await.use_native_titlebar;

    if sanitized.audio_device != prev_device {
        let _ = state.audio.set_output_device(&sanitized.audio_device);
    }

    if sanitized.use_native_titlebar != prev_native
        && let Some(win) = app.get_webview_window("main")
    {
        let _ = win.set_decorations(sanitized.use_native_titlebar);
    }

    {
        let mut cfg = state.config.write().await;
        *cfg = sanitized.clone();
        cfg.save(&state.paths).map_err(|e| e.to_string())?;
    }

    Ok(sanitized)
}

#[tauri::command]
pub async fn clear_caches(state: State<'_, AppState>) -> Result<u64, String> {
    state.images.clear_all().map_err(|e| e.to_string())?;
    state.resolver.clear().await;
    state.innertube.clear_caches().await;
    Ok(state.images.disk_usage_bytes())
}
