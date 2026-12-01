use musick_audio::{AudioEvent, AudioStreamInfo, PlaybackStatus};
use musick_core::domain::Track;
use tauri::{AppHandle, Manager};
use tokio::sync::mpsc;

use crate::events;
use crate::state::AppState;

pub async fn start_track(state: &AppState, app: &AppHandle, track: &Track) -> Result<(), String> {
    let _ = state.db.record_play(track);
    let req_id = state.next_stream_req_id();

    {
        let mut pb = state.playback.lock().await;
        pb.status = PlaybackStatus::Loading;
        pb.position_ms = 0;
        pb.duration_ms = track.duration_secs.saturating_mul(1000);
        pb.stream_info = AudioStreamInfo::default();
        pb.retried_current_track = false;
    }

    state.media_controls.update_metadata(Some(track));
    state
        .media_controls
        .update_playback(PlaybackStatus::Loading, 0);
    events::emit_playback_state(app, &state.playback_payload().await);
    events::emit_queue(app, &state.queue.lock().await.snapshot());
    spawn_lyrics_fetch(state, app, track.clone());

    let quality = state.config.read().await.audio_quality;
    let resolved = state
        .resolver
        .resolve(&track.id, quality)
        .await
        .map_err(|e| e.to_string())?;

    if state.current_stream_req_id() != req_id {
        return Ok(());
    }

    {
        let mut pb = state.playback.lock().await;
        pb.stream_info.codec = resolved.codec.map(|c| c.to_uppercase());
        pb.stream_info.bitrate_kbps = resolved.bitrate_kbps;
        pb.stream_info.sample_rate_hz = resolved.sample_rate_hz;
    }

    state
        .audio
        .load_url(&resolved.url)
        .map_err(|e| e.to_string())?;
    events::emit_playback_state(app, &state.playback_payload().await);
    state.persist_session().await;
    spawn_prefetch_next(app.clone());
    Ok(())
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
    let is_stopped = state.playback.lock().await.status == PlaybackStatus::Stopped;
    if is_stopped && let Some(track) = state.current_track().await {
        return start_track(state, app, &track).await;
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
    if status == PlaybackStatus::Playing {
        pause(state, app).await
    } else {
        resume(state, app).await
    }
}

pub async fn stop(state: &AppState, app: &AppHandle) -> Result<(), String> {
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
    let next = state.queue.lock().await.next_track(manual);
    if let Some(track) = next {
        start_track(state, app, &track).await
    } else {
        stop(state, app).await
    }
}

pub async fn prev_track(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let pos = state.playback.lock().await.position_ms;
    if pos > 3500 {
        return seek_ms(state, app, 0).await;
    }
    let prev = state.queue.lock().await.prev_track();
    if let Some(track) = prev {
        start_track(state, app, &track).await
    } else {
        Ok(())
    }
}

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
                pb.position_ms = position_ms;
                if duration_ms > 0 {
                    pb.duration_ms = duration_ms;
                }
                pb.duration_ms
            };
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
            let next = state.queue.lock().await.next_track(false);
            if let Some(track) = next {
                let _ = state.db.record_play(&track);
                state.media_controls.update_metadata(Some(&track));
                events::emit_queue(app, &state.queue.lock().await.snapshot());
                events::emit_playback_state(app, &state.playback_payload().await);
                spawn_lyrics_fetch(state, app, track);
                state.persist_session().await;
                spawn_prefetch_next(app.clone());
            }
        }
        AudioEvent::EndOfStream => {
            let _ = next_track(state, app, false).await;
        }
        AudioEvent::Error(msg) => {
            let should_retry = {
                let mut pb = state.playback.lock().await;
                if pb.retried_current_track {
                    false
                } else {
                    pb.retried_current_track = true;
                    true
                }
            };
            if should_retry && let Some(track) = state.current_track().await {
                state.resolver.invalidate(&track.id).await;
                if start_track(state, app, &track).await.is_ok() {
                    return;
                }
            }
            events::emit_toast(app, format!("Playback error: {msg}"), "error");
            events::emit_playback_state(app, &state.playback_payload().await);
        }
    }
}

fn spawn_lyrics_fetch(state: &AppState, app: &AppHandle, track: Track) {
    let client = state.lyrics.clone();
    let app_c = app.clone();
    events::emit_lyrics(app, track.id.clone(), true, None);
    tauri::async_runtime::spawn(async move {
        let found = client.fetch(&track).await.ok().flatten();
        events::emit_lyrics(&app_c, track.id, false, found);
    });
}

fn spawn_prefetch_next(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        let (prefetch, gapless, quality) = {
            let cfg = state.config.read().await;
            (cfg.prefetch_next, cfg.gapless_playback, cfg.audio_quality)
        };
        if !prefetch {
            return;
        }
        let next = state.queue.lock().await.peek_next().cloned();
        let Some(track) = next else {
            return;
        };
        if let Ok(resolved) = state.resolver.resolve(&track.id, quality).await
            && gapless
        {
            let _ = state.audio.append_gapless_url(&resolved.url);
        }
    });
}
