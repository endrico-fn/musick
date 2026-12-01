use std::sync::{Arc, Mutex};
use std::time::Duration;

use musick_audio::PlaybackStatus;
use musick_core::domain::Track;
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
};
use tauri::{AppHandle, Manager};
use tracing::warn;

use crate::playback_ops;
use crate::state::AppState;

#[derive(Clone, Default)]
pub struct MediaControlsBridge {
    inner: Arc<Mutex<Option<MediaControls>>>,
}

impl MediaControlsBridge {
    pub fn initialize(&self, app: &AppHandle) {
        #[cfg(not(target_os = "windows"))]
        let hwnd = None;

        #[cfg(target_os = "windows")]
        let hwnd = extract_windows_hwnd(app);

        let config = PlatformConfig {
            dbus_name: "musick",
            display_name: "musick",
            hwnd,
        };

        let mut controls = match MediaControls::new(config) {
            Ok(c) => c,
            Err(err) => {
                warn!(error = ?err, "OS media controls (MPRIS2/SMTC) unavailable");
                return;
            }
        };

        let handle = app.clone();
        if let Err(err) = controls.attach(move |event| {
            handle_os_media_event(&handle, event);
        }) {
            warn!(error = ?err, "failed to attach OS media control handler");
            return;
        }

        if let Ok(mut guard) = self.inner.lock() {
            *guard = Some(controls);
        }
    }

    pub fn update_metadata(&self, track: Option<&Track>) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        let Some(controls) = guard.as_mut() else {
            return;
        };

        if let Some(t) = track {
            let _ = controls.set_metadata(MediaMetadata {
                title: Some(&t.title),
                artist: Some(&t.artist),
                album: t.album.as_deref(),
                duration: (t.duration_secs > 0).then(|| Duration::from_secs(t.duration_secs)),
                cover_url: t.thumbnail_url.as_deref(),
            });
        } else {
            let _ = controls.set_metadata(MediaMetadata::default());
        }
    }

    pub fn update_playback(&self, status: PlaybackStatus, position_ms: u64) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        let Some(controls) = guard.as_mut() else {
            return;
        };

        let progress = Some(MediaPosition(Duration::from_millis(position_ms)));
        let state = match status {
            PlaybackStatus::Playing => MediaPlayback::Playing { progress },
            PlaybackStatus::Paused | PlaybackStatus::Loading | PlaybackStatus::Buffering(_) => {
                MediaPlayback::Paused { progress }
            }
            PlaybackStatus::Stopped => MediaPlayback::Stopped,
        };
        let _ = controls.set_playback(state);
    }
}

fn handle_os_media_event(app: &AppHandle, event: MediaControlEvent) {
    let app_c = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = app_c.state::<AppState>();
        match event {
            MediaControlEvent::Play => {
                let _ = playback_ops::resume(&state, &app_c).await;
            }
            MediaControlEvent::Pause => {
                let _ = playback_ops::pause(&state, &app_c).await;
            }
            MediaControlEvent::Toggle => {
                let _ = playback_ops::toggle_play_pause(&state, &app_c).await;
            }
            MediaControlEvent::Next => {
                let _ = playback_ops::next_track(&state, &app_c, true).await;
            }
            MediaControlEvent::Previous => {
                let _ = playback_ops::prev_track(&state, &app_c).await;
            }
            MediaControlEvent::Stop => {
                let _ = playback_ops::stop(&state, &app_c).await;
            }
            MediaControlEvent::SetPosition(pos) => {
                let _ = playback_ops::seek_ms(&state, &app_c, pos.0.as_millis() as u64).await;
            }
            MediaControlEvent::Raise => {
                if let Some(win) = app_c.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            _ => {}
        }
    });
}

#[cfg(target_os = "windows")]
fn extract_windows_hwnd(app: &AppHandle) -> Option<*mut std::ffi::c_void> {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};

    let win = app.get_webview_window("main")?;
    let handle = win.window_handle().ok()?;
    if let RawWindowHandle::Win32(w) = handle.as_raw() {
        Some(w.hwnd.get() as *mut std::ffi::c_void)
    } else {
        None
    }
}
