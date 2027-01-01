use musick_audio::PlaybackStatus;
use musick_core::domain::Track;
use musick_core::player::QueueSnapshot;
use tauri::{AppHandle, State};

use crate::events;
use crate::playback_ops;
use crate::state::AppState;

#[tauri::command]
pub async fn get_queue(state: State<'_, AppState>) -> Result<QueueSnapshot, String> {
    Ok(state.queue.lock().await.snapshot())
}

#[tauri::command]
pub async fn play_next(
    state: State<'_, AppState>,
    app: AppHandle,
    track: Track,
) -> Result<(), String> {
    let (initialized_track, snap) = {
        let mut q = state.queue.lock().await;
        let initialized = q.insert_next(track);
        let curr = initialized.then(|| q.current().cloned()).flatten();
        (curr, q.snapshot())
    };
    events::emit_queue(&app, &snap);
    if let Some(active) = initialized_track {
        playback_ops::sync_stopped_track_meta(&state, &app, &active).await;
    } else {
        playback_ops::sync_gapless_next(&state, &app).await;
    }
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn add_to_queue(
    state: State<'_, AppState>,
    app: AppHandle,
    track: Track,
) -> Result<(), String> {
    let (initialized_track, snap) = {
        let mut q = state.queue.lock().await;
        let initialized = q.enqueue_priority_many(vec![track]);
        let curr = initialized.then(|| q.current().cloned()).flatten();
        (curr, q.snapshot())
    };
    events::emit_queue(&app, &snap);
    if let Some(active) = initialized_track {
        playback_ops::sync_stopped_track_meta(&state, &app, &active).await;
    } else {
        playback_ops::sync_gapless_next(&state, &app).await;
    }
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn add_many_to_queue(
    state: State<'_, AppState>,
    app: AppHandle,
    tracks: Vec<Track>,
) -> Result<(), String> {
    let (initialized_track, snap) = {
        let mut q = state.queue.lock().await;
        let initialized = q.enqueue_priority_many(tracks);
        let curr = initialized.then(|| q.current().cloned()).flatten();
        (curr, q.snapshot())
    };
    events::emit_queue(&app, &snap);
    if let Some(active) = initialized_track {
        playback_ops::sync_stopped_track_meta(&state, &app, &active).await;
    } else {
        playback_ops::sync_gapless_next(&state, &app).await;
    }
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn start_radio(
    state: State<'_, AppState>,
    app: AppHandle,
    seed: Track,
) -> Result<(), String> {
    // Claim generation before network I/O so another play command cannot be hijacked by a late radio response.
    let radio_req = state.next_stream_req_id();
    let mut tracks = state
        .innertube
        .get_radio(&seed.id)
        .await
        .map_err(|e| e.to_string())?;
    if state.current_stream_req_id() != radio_req {
        return Ok(());
    }
    if let Some(first) = tracks.first_mut()
        && first.id == seed.id
    {
        if first.artist_id.is_none() {
            first.artist_id.clone_from(&seed.artist_id);
        }
        if first.album_id.is_none() {
            first.album_id.clone_from(&seed.album_id);
            if first.album.is_none() {
                first.album.clone_from(&seed.album);
            }
        }
        if first.thumbnail_url.is_none() {
            first.thumbnail_url.clone_from(&seed.thumbnail_url);
        }
    } else {
        tracks.retain(|t| t.id != seed.id);
        tracks.insert(0, seed);
    }

    let active = {
        let mut q = state.queue.lock().await;
        q.set_shuffle_flag(false);
        q.set_context_label(Some("Radio Mix".to_string()));
        q.set_queue_and_play(tracks, 0)
    };
    if let Some(track) = active {
        playback_ops::start_track(&state, &app, &track).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn toggle_shuffle(state: State<'_, AppState>, app: AppHandle) -> Result<bool, String> {
    let (shuffled, snap) = {
        let mut q = state.queue.lock().await;
        let s = q.toggle_shuffle();
        (s, q.snapshot())
    };
    events::emit_queue(&app, &snap);
    playback_ops::sync_gapless_next(&state, &app).await;
    state.schedule_persist_session(&app);
    Ok(shuffled)
}

#[tauri::command]
pub async fn cycle_repeat(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    let snap = {
        let mut q = state.queue.lock().await;
        q.cycle_repeat();
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    playback_ops::sync_gapless_next(&state, &app).await;
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn jump_queue_index(
    state: State<'_, AppState>,
    app: AppHandle,
    index: usize,
) -> Result<(), String> {
    let track = state.queue.lock().await.jump_to(index);
    if let Some(t) = track {
        playback_ops::start_track(&state, &app, &t).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn remove_queue_index(
    state: State<'_, AppState>,
    app: AppHandle,
    index: usize,
) -> Result<(), String> {
    let (removed_current, replacement, snap) = {
        let mut q = state.queue.lock().await;
        let was_curr = q.remove_at(index);
        let curr = q.current().cloned();
        (was_curr, curr, q.snapshot())
    };
    events::emit_queue(&app, &snap);
    if removed_current {
        let status = state.playback.lock().await.status;
        let actively_running = matches!(
            status,
            PlaybackStatus::Playing | PlaybackStatus::Loading | PlaybackStatus::Buffering(_)
        );
        match replacement {
            Some(next_track) if actively_running => {
                playback_ops::start_track(&state, &app, &next_track).await?;
            }
            Some(next_track) => {
                if status == PlaybackStatus::Paused {
                    let _ = state.audio.stop();
                }
                playback_ops::sync_stopped_track_meta(&state, &app, &next_track).await;
            }
            None => {
                playback_ops::stop(&state, &app).await?;
                state.media_controls.update_metadata(None);
            }
        }
    } else {
        playback_ops::sync_gapless_next(&state, &app).await;
    }
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn move_queue_item(
    state: State<'_, AppState>,
    app: AppHandle,
    from: usize,
    to: usize,
) -> Result<(), String> {
    let snap = {
        let mut q = state.queue.lock().await;
        q.move_item(from, to);
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    playback_ops::sync_gapless_next(&state, &app).await;
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn clear_priority_queue(
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    let snap = {
        let mut q = state.queue.lock().await;
        q.clear_priority_queue();
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    playback_ops::sync_gapless_next(&state, &app).await;
    state.schedule_persist_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn clear_up_next(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    let snap = {
        let mut q = state.queue.lock().await;
        q.clear_up_next();
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    playback_ops::sync_gapless_next(&state, &app).await;
    state.schedule_persist_session(&app);
    Ok(())
}
