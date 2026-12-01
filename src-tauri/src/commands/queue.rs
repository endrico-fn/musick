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
    let snap = {
        let mut q = state.queue.lock().await;
        q.insert_next(track);
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    state.persist_session().await;
    Ok(())
}

#[tauri::command]
pub async fn add_to_queue(
    state: State<'_, AppState>,
    app: AppHandle,
    track: Track,
) -> Result<(), String> {
    let snap = {
        let mut q = state.queue.lock().await;
        q.push_back(track);
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    state.persist_session().await;
    Ok(())
}

#[tauri::command]
pub async fn add_many_to_queue(
    state: State<'_, AppState>,
    app: AppHandle,
    tracks: Vec<Track>,
) -> Result<(), String> {
    let snap = {
        let mut q = state.queue.lock().await;
        q.extend_back(tracks);
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    state.persist_session().await;
    Ok(())
}

#[tauri::command]
pub async fn start_radio(
    state: State<'_, AppState>,
    app: AppHandle,
    seed: Track,
) -> Result<(), String> {
    let mut tracks = state
        .innertube
        .get_radio(&seed.id)
        .await
        .map_err(|e| e.to_string())?;
    if tracks.is_empty() {
        tracks.push(seed);
    }
    let active = state.queue.lock().await.set_queue_and_play(tracks, 0);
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
    state.persist_session().await;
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
    state.persist_session().await;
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
    let snap = {
        let mut q = state.queue.lock().await;
        q.remove_at(index);
        q.snapshot()
    };
    events::emit_queue(&app, &snap);
    state.persist_session().await;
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
    state.persist_session().await;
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
    state.persist_session().await;
    Ok(())
}
