use std::path::Path;

use musick_audio::{AudioStreamInfo, PlaybackStatus};
use musick_core::domain::{ResolvedStream, ResolverSource, Track};
use tauri::{AppHandle, Manager};

use crate::events;
use crate::playback_bg::{spawn_lyrics_fetch, spawn_track_metadata_enrichment};
use crate::state::AppState;

pub(crate) async fn prepare_loading_state(
    state: &AppState,
    app: &AppHandle,
    track: &Track,
    is_retry: bool,
    start_ms: u64,
    req_id: u64,
) -> u64 {
    let duration_ms = track.duration_secs.saturating_mul(1000);
    let clamped_start = if duration_ms > 0 {
        start_ms.min(duration_ms.saturating_sub(1000))
    } else {
        start_ms
    };
    {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Loading;
        pb.awaiting_load = true;
        pb.position_ms = clamped_start;
        pb.audio_position_ms = clamped_start;
        pb.duration_ms = duration_ms;
        pb.track_duration_known = duration_ms > 0;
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
    clamped_start
}

pub(crate) async fn sync_gapless_next(state: &AppState, app: &AppHandle) {
    let _ = state.next_gapless_sync_id();
    *state.prefetched_stream_info.lock().await = None;
    let _ = state.audio.clear_gapless_queue();
    let active = matches!(
        state.playback.lock().await.status,
        PlaybackStatus::Playing | PlaybackStatus::Paused | PlaybackStatus::Buffering(_)
    );
    if active {
        spawn_prefetch_next(app.clone());
    }
}

pub(crate) fn spawn_prefetch_next(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        let req_id = state.current_stream_req_id();
        let sync_id = state.current_gapless_sync_id();
        let (prefetch, quality) = {
            let cfg = state.config.read().await;
            (cfg.prefetch_next, cfg.audio_quality)
        };
        if !prefetch {
            return;
        }
        let next = state.queue.lock().await.peek_next().cloned();
        let Some(track) = next else {
            return;
        };
        let resolved_opt = if let Some(local) = find_local_download_stream(&state, &track.id).await
        {
            Some(local)
        } else {
            state.resolver.resolve(&track.id, quality).await.ok()
        };
        if let Some(resolved) = resolved_opt
            && state.current_stream_req_id() == req_id
            && state.current_gapless_sync_id() == sync_id
            && state.config.read().await.gapless_playback
        {
            let still_next = state
                .queue
                .lock()
                .await
                .peek_next()
                .is_some_and(|t| t.id == track.id);
            if still_next {
                let is_remote = resolved.url.starts_with("http");
                let ua_compatible = !is_remote
                    || state.playback.lock().await.active_user_agent == resolved.user_agent;
                if ua_compatible {
                    let info = AudioStreamInfo {
                        codec: resolved.codec.map(|c| c.to_uppercase()),
                        sample_rate_hz: resolved.sample_rate_hz,
                        bitrate_kbps: resolved.bitrate_kbps,
                        channels: None,
                        output_driver: None,
                    };
                    *state.prefetched_stream_info.lock().await =
                        Some((track.id.clone(), info, resolved.source));
                    let _ = state
                        .audio
                        .append_gapless_url_with_ua(&resolved.url, resolved.user_agent.as_deref());
                }
            }
        }
    });
}

pub(crate) async fn try_advance_prefetched_track(
    state: &AppState,
    app: &AppHandle,
    track: &Track,
) -> bool {
    let prefetched = {
        let mut slot = state.prefetched_stream_info.lock().await;
        if slot.as_ref().is_some_and(|(id, _, _)| id == &track.id) {
            slot.take().map(|(_, info, source)| (info, source))
        } else {
            None
        }
    };
    let Some((info, source)) = prefetched else {
        return false;
    };
    if !matches!(state.audio.advance_gapless_next(), Ok(true)) {
        return false;
    }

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
    let duration_ms = track.duration_secs.saturating_mul(1000);
    let status = {
        let mut pb = state.playback.lock().await;
        let prev_driver = pb.stream_info.output_driver.clone();
        pb.status = PlaybackStatus::Playing;
        pb.awaiting_load = false;
        pb.position_ms = 0;
        pb.audio_position_ms = 0;
        pb.duration_ms = duration_ms;
        pb.track_duration_known = duration_ms > 0;
        pb.retried_current_track = false;
        pb.retried_fallback = false;
        pb.last_resolver_source = Some(source);
        pb.stream_info = info;
        if pb.stream_info.output_driver.is_none() {
            pb.stream_info.output_driver = prev_driver;
        }
        pb.status
    };
    state.media_controls.update_metadata(Some(track));
    state.media_controls.update_playback(status, 0);
    events::emit_queue(app, &state.queue.lock().await.snapshot());
    events::emit_playback_state(app, &state.playback_payload().await);
    spawn_lyrics_fetch(state, app, track.clone(), req_id);
    spawn_track_metadata_enrichment(state, app, track.clone(), req_id);
    state.schedule_persist_session(app);
    spawn_prefetch_next(app.clone());
    true
}

pub(crate) async fn find_local_download_stream(
    state: &AppState,
    track_id: &str,
) -> Option<ResolvedStream> {
    let db_dl = state.db.clone();
    let tid = track_id.to_string();
    let done = tokio::task::spawn_blocking(move || db_dl.get_download(&tid))
        .await
        .ok()
        .and_then(Result::ok)
        .flatten()
        .filter(|d| Path::new(&d.file_path).is_file())?;

    Some(ResolvedStream {
        url: done.file_path,
        codec: done.codec,
        bitrate_kbps: done.bitrate_kbps,
        sample_rate_hz: None,
        source: ResolverSource::NativeInnerTube,
        user_agent: None,
    })
}

pub(crate) async fn resolve_playback_stream(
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
