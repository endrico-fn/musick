mod audio_events;
mod commands;
mod events;
mod media_controls;
mod playback_bg;
mod playback_ops;
mod state;
mod tray;
mod updater;

use tauri::{Manager, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_window_state::StateFlags;
use tracing::error;
use tracing_subscriber::EnvFilter;

use crate::state::AppState;

#[allow(clippy::too_many_lines)]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("musick=info")),
        )
        .with_target(false)
        .compact()
        .init();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::focus_main_window(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    StateFlags::all().difference(StateFlags::DECORATIONS | StateFlags::VISIBLE),
                )
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let resource_dir = app.path().resource_dir().ok();
            let (app_state, audio_rx) = AppState::bootstrap(resource_dir)?;
            let use_native = app_state
                .config
                .try_read()
                .is_ok_and(|c| c.use_native_titlebar);
            let db_for_prune = app_state.db.clone();

            app.manage(app_state);
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            app.state::<AppState>()
                .updater
                .configure_from_app(app.handle());

            let mut win_cfg = app
                .config()
                .app
                .windows
                .iter()
                .find(|w| w.label == "main")
                .cloned()
                .ok_or_else(|| anyhow::anyhow!("missing main window configuration"))?;
            win_cfg.decorations = use_native;
            win_cfg.visible = false;

            let main_window = WebviewWindowBuilder::from_config(app.handle(), &win_cfg)?.build()?;

            audio_events::spawn_audio_event_pump(app.handle().clone(), audio_rx);
            tauri::async_runtime::spawn(async move {
                let _ =
                    tokio::task::spawn_blocking(move || db_for_prune.prune_expired_caches()).await;
            });

            let _ = main_window.show();
            let _ = main_window.set_focus();

            match tray::setup_tray(app.handle()) {
                Ok(()) => app.state::<AppState>().set_tray_available(true),
                Err(err) => {
                    error!(error = %err, "system tray initialization skipped; closing window will quit musick");
                }
            }

            // Initialize OS media controls after showing window so Windows SMTC binds cleanly.
            app.state::<AppState>()
                .media_controls
                .initialize(app.handle());
            updater::service::spawn_background_checker(app.handle().clone());

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let hide = state.tray_available()
                    && state.config.try_read().map_or(true, |c| c.close_to_tray);
                if hide {
                    state.persist_session_blocking();
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    state.shutdown_cleanly();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::browse::get_home_feed,
            commands::browse::get_album,
            commands::browse::get_playlist,
            commands::browse::get_artist,
            commands::browse::resolve_track_links,
            commands::search::get_suggestions,
            commands::search::search_catalog,
            commands::search::search_more,
            commands::search::clear_recent_searches,
            commands::playback::get_playback_state,
            commands::playback::play_track,
            commands::playback::play_tracks,
            commands::playback::toggle_play_pause,
            commands::playback::next_track,
            commands::playback::prev_track,
            commands::playback::seek_ms,
            commands::playback::set_volume,
            commands::playback::toggle_mute,
            commands::playback::fetch_lyrics,
            commands::playback::translate_lyrics,
            commands::queue::get_queue,
            commands::queue::play_next,
            commands::queue::add_to_queue,
            commands::queue::add_many_to_queue,
            commands::queue::start_radio,
            commands::queue::toggle_shuffle,
            commands::queue::cycle_repeat,
            commands::queue::jump_queue_index,
            commands::queue::remove_queue_index,
            commands::queue::move_queue_item,
            commands::queue::clear_priority_queue,
            commands::queue::clear_up_next,
            commands::library::get_library_snapshot,
            commands::library::toggle_like,
            commands::library::toggle_save_album,
            commands::library::toggle_follow_artist,
            commands::library::create_playlist,
            commands::library::rename_playlist,
            commands::library::update_playlist,
            commands::library::delete_playlist,
            commands::library::add_track_to_playlist,
            commands::library::remove_track_from_playlist,
            commands::library::reorder_playlist_track,
            commands::library::export_library_json,
            commands::library::import_library_json,
            commands::library::export_playlist_m3u8,
            commands::library::import_playlist_m3u8,
            commands::downloads::get_downloads,
            commands::downloads::download_track,
            commands::downloads::download_tracks,
            commands::downloads::delete_download,
            commands::downloads::clear_downloads,
            commands::settings::get_settings_snapshot,
            commands::settings::update_settings,
            commands::settings::clear_caches,
            commands::updater::get_update_snapshot,
            commands::updater::check_for_updates,
            commands::updater::download_update,
            commands::updater::install_update_and_restart,
            commands::updater::skip_update_version,
            commands::window::window_minimize,
            commands::window::window_toggle_maximize,
            commands::window::window_close,
            commands::window::window_is_maximized,
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        error!(error = %err, "fatal tauri runtime error");
    }
}
