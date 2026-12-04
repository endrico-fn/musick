use musick_audio::{AudioEvent, PlaybackStatus};
use musick_core::domain::ResolverSource;
use tauri::{AppHandle, Manager};
use tokio::sync::mpsc;

use crate::events;
use crate::playback_ops::{
    mark_stopped, next_track, spawn_lyrics_fetch, spawn_prefetch_next,
    spawn_track_metadata_enrichment, start_track_with_mode,
};
use crate::state::AppState;

pub fn spawn_audio_event_pump(app: AppHandle, mut rx: mpsc::UnboundedReceiver<AudioEvent>) {
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            let state = app.state::<AppState>();
            handle_audio_event(&state, &app, event).await;
        }
    });
}

async fn handle_audio_event(state: &AppState, app: &AppHandle, event: AudioEvent) {
    match event {
        AudioEvent::StatusChanged(status) => {
            let pos = {
                let mut pb = state.playback.lock().await;
                if pb.status == PlaybackStatus::Loading && status == PlaybackStatus::Stopped {
                    return;
                }
                pb.status = status;
                pb.position_ms
            };
            state.media_controls.update_playback(status, pos);
            events::emit_playback_state(app, &state.playback_payload().await);
        }
        AudioEvent::Progress {
            position_ms,
            duration_ms,
        } => {
            let effective_dur = {
                let mut pb = state.playback.lock().await;
                if pb.status == PlaybackStatus::Loading {
                    return;
                }
                pb.position_ms = position_ms;
                if duration_ms > 0 {
                    pb.duration_ms = duration_ms;
                }
                pb.duration_ms
            };
            if duration_ms > 0 {
                backfill_active_duration(state, app, duration_ms).await;
            }
            events::emit_progress(app, position_ms, effective_dur);
        }
        AudioEvent::StreamInfoChanged(info) => {
            let merged = {
                let mut pb = state.playback.lock().await;
                if info.codec.is_some() {
                    pb.stream_info.codec = info.codec;
                }
                if info.sample_rate_hz.is_some() {
                    pb.stream_info.sample_rate_hz = info.sample_rate_hz;
                }
                if info.bitrate_kbps.is_some() {
                    pb.stream_info.bitrate_kbps = info.bitrate_kbps;
                }
                if info.channels.is_some() {
                    pb.stream_info.channels = info.channels;
                }
                if info.output_driver.is_some() {
                    pb.stream_info.output_driver = info.output_driver;
                }
                pb.stream_info.clone()
            };
            events::emit_stream_info(app, &merged);
        }
        AudioEvent::TrackTransitioned => {
            handle_track_transitioned(state, app).await;
        }
        AudioEvent::EndOfStream => {
            let status = state.playback.lock().await.status;
            if status == PlaybackStatus::Loading {
                return;
            }
            let req_id = state.current_stream_req_id();
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let st = app_c.state::<AppState>();
                if st.current_stream_req_id() == req_id {
                    let _ = next_track(&st, &app_c, false).await;
                }
            });
        }
        AudioEvent::Error(msg) => {
            let req_id = state.current_stream_req_id();
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let st = app_c.state::<AppState>();
                if st.current_stream_req_id() == req_id {
                    handle_playback_error(&st, &app_c, &msg, req_id).await;
                }
            });
        }
    }
}

async fn handle_track_transitioned(state: &AppState, app: &AppHandle) {
    let next = state.queue.lock().await.next_track(false);
    let Some(track) = next else {
        return;
    };
    let req_id = state.next_stream_req_id();
    let _ = state.next_gapless_sync_id();
    state.cancel_in_flight_translations().await;
    {
        let db = state.db.clone();
        let t_copy = track.clone();
        tauri::async_runtime::spawn(async move {
            let _ = tokio::task::spawn_blocking(move || db.record_play(&t_copy)).await;
        });
    }
    let prefetched_info = state
        .prefetched_stream_info
        .lock()
        .await
        .take()
        .filter(|(id, _)| id == &track.id)
        .map(|(_, info)| info);
    let status = {
        let mut pb = state.playback.lock().await;
        let prev_driver = pb.stream_info.output_driver.clone();
        pb.position_ms = 0;
        pb.duration_ms = track.duration_secs.saturating_mul(1000);
        pb.retried_current_track = false;
        pb.retried_fallback = false;
        pb.stream_info = prefetched_info.unwrap_or_default();
        if pb.stream_info.output_driver.is_none() {
            pb.stream_info.output_driver = prev_driver;
        }
        pb.status
    };
    state.media_controls.update_metadata(Some(&track));
    state.media_controls.update_playback(status, 0);
    events::emit_queue(app, &state.queue.lock().await.snapshot());
    events::emit_playback_state(app, &state.playback_payload().await);
    spawn_lyrics_fetch(state, app, track.clone(), req_id);
    spawn_track_metadata_enrichment(state, app, track, req_id);
    state.persist_session().await;
    spawn_prefetch_next(app.clone());
}

async fn handle_playback_error(state: &AppState, app: &AppHandle, msg: &str, req_id: u64) {
    let (retry_plan, resume_ms) = {
        let mut pb = state.playback.lock().await;
        let pos = pb.position_ms;
        let was_native = pb.last_resolver_source == Some(ResolverSource::NativeInnerTube);
        if !pb.retried_current_track {
            pb.retried_current_track = true;
            // Immediate failure (<2.5s) on Native means CDN rejected URL: switch to yt-dlp.
            if was_native && pos < 2500 {
                pb.retried_fallback = true;
                (Some(true), pos)
            } else {
                (Some(false), pos)
            }
        } else if !pb.retried_fallback && was_native {
            pb.retried_fallback = true;
            (Some(true), pos)
        } else {
            (None, pos)
        }
    };
    if let Some(prefer_fallback) = retry_plan
        && state.current_stream_req_id() == req_id
        && let Some(track) = state.current_track().await
    {
        state.resolver.invalidate(&track.id).await;
        if start_track_with_mode(state, app, &track, true, prefer_fallback, resume_ms)
            .await
            .is_ok()
        {
            return;
        }
    }
    if state.current_stream_req_id() == req_id {
        mark_stopped(state, app).await;
        events::emit_toast(app, format!("Playback error: {msg}"), "error");
    }
}

async fn backfill_active_duration(state: &AppState, app: &AppHandle, duration_ms: u64) {
    let dur_secs = duration_ms.saturating_add(500) / 1000;
    if dur_secs == 0 {
        return;
    }
    let updated_id = {
        let mut q = state.queue.lock().await;
        let Some(curr) = q.current() else {
            return;
        };
        if curr.duration_secs > 0 {
            return;
        }
        let tid = curr.id.clone();
        if q.backfill_track_metadata(&tid, Some(dur_secs), None, None, None) {
            Some((tid, q.snapshot(), q.current().cloned()))
        } else {
            None
        }
    };
    if let Some((tid, snapshot, current_track)) = updated_id {
        if let Some(ref active) = current_track {
            state.media_controls.update_metadata(Some(active));
        }
        events::emit_queue(app, &snapshot);
        events::emit_playback_state(app, &state.playback_payload().await);
        let db = state.db.clone();
        tauri::async_runtime::spawn(async move {
            let _ = tokio::task::spawn_blocking(move || {
                db.backfill_track_metadata(&tid, Some(dur_secs), None, None, None)
            })
            .await;
        });
    }
}
