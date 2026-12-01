mod commands;
mod events;
mod media_controls;
mod playback_ops;
mod state;
mod tray;

use tauri::{Manager, WindowEvent};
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
        // Single-instance guard MUST be registered first in Tauri v2.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::focus_main_window(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        .difference(tauri_plugin_window_state::StateFlags::DECORATIONS),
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

            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_decorations(use_native);
            }

            app_state.media_controls.initialize(app.handle());
            app.manage(app_state);

            if let Err(err) = tray::setup_tray(app.handle()) {
                error!(error = %err, "system tray initialization skipped");
            }

            playback_ops::spawn_audio_event_pump(app.handle().clone(), audio_rx);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                state.persist_session_blocking();
                let hide = state.config.try_read().map_or(true, |c| c.close_to_tray);
                if hide {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::browse::get_home_feed,
            commands::browse::get_album,
            commands::browse::get_playlist,
            commands::browse::get_artist,
            commands::browse::get_radio,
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
            commands::queue::clear_up_next,
            commands::library::get_library_snapshot,
            commands::library::toggle_like,
            commands::library::toggle_save_album,
            commands::library::toggle_follow_artist,
            commands::library::create_playlist,
            commands::library::rename_playlist,
            commands::library::delete_playlist,
            commands::library::add_track_to_playlist,
            commands::library::remove_track_from_playlist,
            commands::library::reorder_playlist_track,
            commands::library::export_library_json,
            commands::library::import_library_json,
            commands::library::export_playlist_m3u8,
            commands::library::import_playlist_m3u8,
            commands::settings::get_settings_snapshot,
            commands::settings::update_settings,
            commands::settings::clear_caches,
            commands::window::window_minimize,
            commands::window::window_toggle_maximize,
            commands::window::window_close,
            commands::window::window_is_maximized,
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        error!(error = %err, "fatal tauri runtime error");
    }
}
