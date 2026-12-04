use musick_audio::{AudioStreamInfo, PlaybackStatus};
use musick_core::domain::{ResolvedStream, Track};
use musick_core::player::RepeatMode;
use tauri::AppHandle;

use crate::events;
use crate::playback_bg::{AutoRadioOutcome, find_local_download_stream, try_append_auto_radio};
pub(crate) use crate::playback_bg::{
    spawn_lyrics_fetch, spawn_prefetch_next, spawn_track_metadata_enrichment, sync_gapless_next,
};
use crate::state::AppState;

pub async fn start_track(state: &AppState, app: &AppHandle, track: &Track) -> Result<(), String> {
    start_track_with_mode(state, app, track, false, false, 0).await
}

pub(crate) async fn start_track_with_mode(
    state: &AppState,
    app: &AppHandle,
    track: &Track,
    is_retry: bool,
    force_fallback: bool,
    start_ms: u64,
) -> Result<(), String> {
    let req_id = state.next_stream_req_id();
    let _ = state.next_gapless_sync_id();
    if !is_retry {
        state.cancel_in_flight_translations().await;
    }

    let _ = state.audio.stop();

    let duration_ms = track.duration_secs.saturating_mul(1000);
    let clamped_start = if duration_ms > 0 {
        start_ms.min(duration_ms.saturating_sub(1000))
    } else {
        start_ms
    };

    {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Loading;
        pb.position_ms = clamped_start;
        pb.duration_ms = duration_ms;
        pb.stream_info = AudioStreamInfo::default();
        if !is_retry {
            pb.retried_current_track = false;
            pb.retried_fallback = false;
        }
    }

    state.media_controls.update_metadata(Some(track));
    state
        .media_controls
        .update_playback(PlaybackStatus::Loading, clamped_start);
    events::emit_playback_state(app, &state.playback_payload().await);
    events::emit_queue(app, &state.queue.lock().await.snapshot());
    if !is_retry {
        spawn_lyrics_fetch(state, app, track.clone(), req_id);
        spawn_track_metadata_enrichment(state, app, track.clone(), req_id);
    }

    let resolved = match resolve_playback_stream(state, &track.id, force_fallback).await {
        Ok(stream) => stream,
        Err(err) => {
            if state.current_stream_req_id() == req_id {
                mark_stopped(state, app).await;
            }
            return Err(err);
        }
    };

    {
        let _load_guard = state.playback_load_lock.lock().await;
        if state.current_stream_req_id() != req_id {
            return Ok(());
        }

        {
            let mut pb = state.playback.lock().await;
            pb.stream_info.codec = resolved.codec.map(|c| c.to_uppercase());
            pb.stream_info.bitrate_kbps = resolved.bitrate_kbps;
            pb.stream_info.sample_rate_hz = resolved.sample_rate_hz;
            pb.last_resolver_source = Some(resolved.source);
        }

        if let Err(err) = state.audio.load_url_at(&resolved.url, clamped_start) {
            if state.current_stream_req_id() == req_id {
                mark_stopped(state, app).await;
            }
            return Err(err.to_string());
        }
    }

    if !is_retry {
        let db = state.db.clone();
        let played_track = track.clone();
        let _ = tokio::task::spawn_blocking(move || db.record_play(&played_track)).await;
    }

    events::emit_playback_state(app, &state.playback_payload().await);
    state.persist_session().await;
    spawn_prefetch_next(app.clone());
    Ok(())
}

async fn resolve_playback_stream(
    state: &AppState,
    track_id: &str,
    force_fallback: bool,
) -> Result<ResolvedStream, String> {
    if let Some(local) = find_local_download_stream(state, track_id).await {
        return Ok(local);
    }
    let quality = state.config.read().await.audio_quality;
    let res = if force_fallback {
        state.resolver.resolve_fallback(track_id, quality).await
    } else {
        state.resolver.resolve(track_id, quality).await
    };
    res.map_err(|e| e.to_string())
}

pub(crate) async fn mark_stopped(state: &AppState, app: &AppHandle) {
    state.playback.lock().await.status = PlaybackStatus::Stopped;
    state
        .media_controls
        .update_playback(PlaybackStatus::Stopped, 0);
    events::emit_playback_state(app, &state.playback_payload().await);
}

pub async fn pause(state: &AppState, app: &AppHandle) -> Result<(), String> {
    state.audio.pause().map_err(|e| e.to_string())?;
    let pos = {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Paused;
        pb.position_ms
    };
    state
        .media_controls
        .update_playback(PlaybackStatus::Paused, pos);
    events::emit_playback_state(app, &state.playback_payload().await);
    Ok(())
}

pub async fn resume(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let (is_stopped, saved_pos) = {
        let pb = state.playback.lock().await;
        (pb.status == PlaybackStatus::Stopped, pb.position_ms)
    };
    if is_stopped && let Some(track) = state.current_track().await {
        return start_track_with_mode(state, app, &track, false, false, saved_pos).await;
    }
    state.audio.resume().map_err(|e| e.to_string())?;
    let pos = {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Playing;
        pb.position_ms
    };
    state
        .media_controls
        .update_playback(PlaybackStatus::Playing, pos);
    events::emit_playback_state(app, &state.playback_payload().await);
    Ok(())
}

pub async fn toggle_play_pause(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let status = state.playback.lock().await.status;
    match status {
        PlaybackStatus::Playing => pause(state, app).await,
        PlaybackStatus::Loading => Ok(()),
        _ => resume(state, app).await,
    }
}

pub async fn stop(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let _ = state.next_stream_req_id();
    let _ = state.next_gapless_sync_id();
    state.audio.stop().map_err(|e| e.to_string())?;
    {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Stopped;
        pb.position_ms = 0;
    }
    state
        .media_controls
        .update_playback(PlaybackStatus::Stopped, 0);
    events::emit_playback_state(app, &state.playback_payload().await);
    Ok(())
}

pub(crate) async fn sync_stopped_track_meta(state: &AppState, app: &AppHandle, track: &Track) {
    {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Stopped;
        pb.position_ms = 0;
        pb.duration_ms = track.duration_secs.saturating_mul(1000);
        pb.stream_info = AudioStreamInfo::default();
        pb.retried_current_track = false;
        pb.retried_fallback = false;
    }
    state.media_controls.update_metadata(Some(track));
    state
        .media_controls
        .update_playback(PlaybackStatus::Stopped, 0);
    events::emit_playback_state(app, &state.playback_payload().await);
}

pub async fn seek_ms(state: &AppState, app: &AppHandle, position_ms: u64) -> Result<(), String> {
    state
        .audio
        .seek_ms(position_ms)
        .map_err(|e| e.to_string())?;
    let (status, dur) = {
        let mut pb = state.playback.lock().await;
        pb.position_ms = position_ms;
        (pb.status, pb.duration_ms)
    };
    state.media_controls.update_playback(status, position_ms);
    events::emit_progress(app, position_ms, dur);
    Ok(())
}

pub async fn next_track(state: &AppState, app: &AppHandle, manual: bool) -> Result<(), String> {
    let (next, seed_for_radio) = {
        let mut q = state.queue.lock().await;
        let current_seed = q.current().cloned();
        let repeat = q.snapshot().repeat;
        let next_item = q.next_track(manual);
        let seed = if next_item.is_none() && repeat != RepeatMode::All {
            current_seed
        } else {
            None
        };
        (next_item, seed)
    };
    if let Some(track) = next {
        return start_track(state, app, &track).await;
    }

    if let Some(seed) = seed_for_radio
        && state.config.read().await.auto_radio
    {
        match try_append_auto_radio(state, &seed).await {
            AutoRadioOutcome::Appended(track) => return start_track(state, app, &track).await,
            AutoRadioOutcome::InFlight => return Ok(()),
            AutoRadioOutcome::Empty => {}
        }
    }

    if manual {
        events::emit_toast(app, "Reached the end of queue", "info");
        return Ok(());
    }
    stop(state, app).await
}

pub async fn prev_track(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let (status, pos) = {
        let pb = state.playback.lock().await;
        (pb.status, pb.position_ms)
    };
    let is_loaded = matches!(
        status,
        PlaybackStatus::Playing | PlaybackStatus::Paused | PlaybackStatus::Buffering(_)
    );
    if is_loaded && pos > 3500 {
        return seek_ms(state, app, 0).await;
    }
    let (prev, same_slot) = {
        let mut q = state.queue.lock().await;
        let before_idx = q.snapshot().current_index;
        let next = q.prev_track();
        let after_idx = q.snapshot().current_index;
        (next, before_idx.is_some() && before_idx == after_idx)
    };
    if same_slot {
        if is_loaded {
            return seek_ms(state, app, 0).await;
        }
        if let Some(track) = prev {
            return start_track(state, app, &track).await;
        }
        return Ok(());
    }
    if let Some(track) = prev {
        start_track(state, app, &track).await
    } else {
        Ok(())
    }
}
