use musick_core::domain::{Lyrics, Track};
use tauri::{AppHandle, State};

use crate::events::{self, PlaybackStatePayload};
use crate::playback_ops;
use crate::state::AppState;

#[tauri::command]
pub async fn get_playback_state(
    state: State<'_, AppState>,
) -> Result<PlaybackStatePayload, String> {
    Ok(state.playback_payload().await)
}

#[tauri::command]
pub async fn play_track(
    state: State<'_, AppState>,
    app: AppHandle,
    track: Track,
) -> Result<(), String> {
    let active = state.queue.lock().await.play_single(track);
    playback_ops::start_track(&state, &app, &active).await
}

#[tauri::command]
pub async fn play_tracks(
    state: State<'_, AppState>,
    app: AppHandle,
    tracks: Vec<Track>,
    start_index: usize,
    shuffle: bool,
) -> Result<(), String> {
    let next = {
        let mut q = state.queue.lock().await;
        if shuffle != q.is_shuffle() {
            q.toggle_shuffle();
        }
        q.set_queue_and_play(tracks, start_index)
    };
    if let Some(track) = next {
        playback_ops::start_track(&state, &app, &track).await
    } else {
        Ok(())
    }
}

#[tauri::command]
pub async fn toggle_play_pause(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    playback_ops::toggle_play_pause(&state, &app).await
}

#[tauri::command]
pub async fn next_track(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    playback_ops::next_track(&state, &app, true).await
}

#[tauri::command]
pub async fn prev_track(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    playback_ops::prev_track(&state, &app).await
}

#[tauri::command]
pub async fn seek_ms(
    state: State<'_, AppState>,
    app: AppHandle,
    position_ms: u64,
) -> Result<(), String> {
    playback_ops::seek_ms(&state, &app, position_ms).await
}

#[tauri::command]
pub async fn set_volume(
    state: State<'_, AppState>,
    app: AppHandle,
    volume: f64,
) -> Result<(), String> {
    let clamped = volume.clamp(0.0, 1.0);
    state.audio.set_volume(clamped).map_err(|e| e.to_string())?;
    {
        let mut pb = state.playback.lock().await;
        pb.volume = clamped;
        if clamped > 0.0 && pb.muted {
            pb.muted = false;
            let _ = state.audio.set_mute(false);
        }
    }
    {
        let mut cfg = state.config.write().await;
        cfg.volume = clamped;
        let _ = cfg.save(&state.paths);
    }
    events::emit_playback_state(&app, &state.playback_payload().await);
    Ok(())
}

#[tauri::command]
pub async fn toggle_mute(state: State<'_, AppState>, app: AppHandle) -> Result<bool, String> {
    let muted = {
        let mut pb = state.playback.lock().await;
        pb.muted = !pb.muted;
        pb.muted
    };
    state.audio.set_mute(muted).map_err(|e| e.to_string())?;
    events::emit_playback_state(&app, &state.playback_payload().await);
    Ok(muted)
}

#[tauri::command]
pub async fn fetch_lyrics(
    state: State<'_, AppState>,
    track: Track,
) -> Result<Option<Lyrics>, String> {
    state.lyrics.fetch(&track).await.map_err(|e| e.to_string())
}
