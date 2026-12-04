use std::sync::atomic::Ordering;
use std::time::Duration;

use musick_core::domain::{Lyrics, Track, TranslatedLyrics};
use musick_core::net::translate::normalize_lang_code;
use tauri::{AppHandle, Manager, State};
use tokio_util::sync::CancellationToken;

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
    context_label: Option<String>,
) -> Result<(), String> {
    let next = {
        let mut q = state.queue.lock().await;
        q.set_shuffle_flag(shuffle);
        q.set_context_label(context_label);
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
    state.config.write().await.volume = clamped;

    // Debounce disk writes to 400ms off the async worker threads.
    let save_seq = state.volume_save_seq.fetch_add(1, Ordering::SeqCst) + 1;
    let app_for_save = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(400)).await;
        let st = app_for_save.state::<AppState>();
        if st.volume_save_seq.load(Ordering::SeqCst) == save_seq {
            let cfg = st.config.read().await.clone();
            let paths = st.paths.clone();
            let _ = tokio::task::spawn_blocking(move || cfg.save(&paths)).await;
        }
    });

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
    let db = state.db.clone();
    let tid = track.id.clone();
    if let Ok(Ok(Some(cached))) =
        tokio::task::spawn_blocking(move || db.get_cached_lyrics(&tid)).await
    {
        return Ok(Some(cached));
    }
    let found = state
        .lyrics
        .fetch(&track)
        .await
        .map_err(|e| e.to_string())?;
    if let Some(ref lyr) = found {
        let db_w = state.db.clone();
        let lyr_c = lyr.clone();
        let _ = tokio::task::spawn_blocking(move || db_w.put_cached_lyrics(&lyr_c)).await;
    }
    Ok(found)
}

#[tauri::command]
pub async fn translate_lyrics(
    state: State<'_, AppState>,
    lyrics: Lyrics,
    target_lang: Option<String>,
) -> Result<TranslatedLyrics, String> {
    let fallback_lang = state.config.read().await.lyrics_translate_lang.clone();
    let normalized = normalize_lang_code(Some(target_lang.as_deref().unwrap_or(&fallback_lang)));

    let db = state.db.clone();
    let tid = lyrics.track_id.clone();
    let lang_c = normalized.clone();
    if let Ok(Ok(Some(cached))) =
        tokio::task::spawn_blocking(move || db.get_cached_translation(&tid, &lang_c)).await
        && (lyrics.synced.is_empty() || cached.synced_lines.len() == lyrics.synced.len())
    {
        return Ok(cached);
    }

    let cancel = CancellationToken::new();
    {
        let mut slot = state.translate_cancel.lock().await;
        if let Some(prev) = slot.replace(cancel.clone()) {
            prev.cancel();
        }
    }

    let translated = state
        .translator
        .translate_with_cancel(&lyrics, Some(&normalized), Some(&cancel))
        .await
        .map_err(|e| e.to_string())?;
    let db_w = state.db.clone();
    let tr_c = translated.clone();
    let _ = tokio::task::spawn_blocking(move || db_w.put_cached_translation(&tr_c)).await;
    Ok(translated)
}
