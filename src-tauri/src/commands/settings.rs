use std::sync::atomic::Ordering;

use musick_audio::AudioDevice;
use musick_core::net::translate::normalize_lang_code;
use musick_core::storage::AppConfig;
use musick_core::storage::config::{normalize_catalog_region, normalize_skipped_version};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::events;
use crate::playback_ops;
use crate::state::{AppState, is_wayland_session};

#[derive(Debug, Clone, Serialize)]
pub struct SettingsSnapshot {
    pub config: AppConfig,
    pub effective_native_titlebar: bool,
    pub tray_available: bool,
    pub audio_devices: Vec<AudioDevice>,
    pub cache_usage_bytes: u64,
    pub downloads_usage_bytes: u64,
    pub config_dir: String,
    pub data_dir: String,
    pub cache_dir: String,
    pub state_dir: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdatedSettings {
    pub config: AppConfig,
    pub effective_native_titlebar: bool,
}

#[tauri::command]
pub async fn get_settings_snapshot(state: State<'_, AppState>) -> Result<SettingsSnapshot, String> {
    let config = state.config.read().await.clone();
    let audio_devices = state.audio.list_output_devices().unwrap_or_default();
    let paths = state.paths.clone();
    let db = state.db.clone();
    let (cache_usage_bytes, downloads_usage_bytes) = tokio::task::spawn_blocking(move || {
        (
            paths
                .cache_usage_bytes()
                .saturating_add(db.cache_usage_bytes()),
            paths.downloads_usage_bytes(),
        )
    })
    .await
    .unwrap_or((0, 0));

    Ok(SettingsSnapshot {
        config,
        effective_native_titlebar: state.native_titlebar_active.load(Ordering::SeqCst),
        tray_available: state.tray_available(),
        audio_devices,
        cache_usage_bytes,
        downloads_usage_bytes,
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
) -> Result<UpdatedSettings, String> {
    let mut sanitized = next;
    sanitized.volume = sanitized.volume.clamp(0.0, 1.0);
    sanitized.lyrics_translate_lang = normalize_lang_code(Some(&sanitized.lyrics_translate_lang));
    sanitized.catalog_region = normalize_catalog_region(&sanitized.catalog_region);
    sanitized.skipped_update_version =
        normalize_skipped_version(sanitized.skipped_update_version.as_deref());

    let (prev_device, prev_native, prev_gapless, prev_prefetch) = {
        let cfg = state.config.read().await;
        (
            cfg.audio_device.clone(),
            cfg.use_native_titlebar,
            cfg.gapless_playback,
            cfg.prefetch_next,
        )
    };

    if sanitized.audio_device != prev_device {
        let _ = state.audio.set_output_device(&sanitized.audio_device);
    }

    if sanitized.use_native_titlebar != prev_native
        && !is_wayland_session()
        && let Some(win) = app.get_webview_window("main")
        && win.set_decorations(sanitized.use_native_titlebar).is_ok()
    {
        state
            .native_titlebar_active
            .store(sanitized.use_native_titlebar, Ordering::SeqCst);
    }

    {
        let mut cfg = state.config.write().await;
        *cfg = sanitized.clone();
    }
    {
        let cfg_save = sanitized.clone();
        let paths = state.paths.clone();
        tokio::task::spawn_blocking(move || cfg_save.save(&paths))
            .await
            .map_err(|e| format!("config worker error: {e}"))?
            .map_err(|e| e.to_string())?;
    }

    if sanitized.gapless_playback != prev_gapless {
        let _ = state.audio.set_gapless(sanitized.gapless_playback);
    }

    if sanitized.gapless_playback != prev_gapless || sanitized.prefetch_next != prev_prefetch {
        playback_ops::sync_gapless_next(&state, &app).await;
    }

    Ok(UpdatedSettings {
        config: sanitized,
        effective_native_titlebar: state.native_titlebar_active.load(Ordering::SeqCst),
    })
}

#[tauri::command]
pub async fn clear_caches(state: State<'_, AppState>, app: AppHandle) -> Result<u64, String> {
    let paths = state.paths.clone();
    let db = state.db.clone();
    let bytes = tokio::task::spawn_blocking(move || -> Result<u64, String> {
        paths.clear_disk_cache().map_err(|e| e.to_string())?;
        let _ = db.clear_lyrics_caches();
        Ok(paths
            .cache_usage_bytes()
            .saturating_add(db.cache_usage_bytes()))
    })
    .await
    .map_err(|e| format!("cache worker error: {e}"))??;
    state.resolver.clear().await;
    state.innertube.clear_caches().await;
    state.lyrics.clear_cache().await;
    state.translator.clear_cache().await;
    events::emit_caches_cleared(&app);
    Ok(bytes)
}
