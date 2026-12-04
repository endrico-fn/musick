use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::Ordering;

use musick_audio::{AudioStreamInfo, PlaybackStatus};
use musick_core::domain::Track;
use tauri::{AppHandle, Manager};
use tokio_util::sync::CancellationToken;

use crate::events;
use crate::state::AppState;

pub(crate) fn spawn_lyrics_fetch(state: &AppState, app: &AppHandle, track: Track, req_id: u64) {
    let client = state.lyrics.clone();
    let db = state.db.clone();
    let app_c = app.clone();
    tauri::async_runtime::spawn(async move {
        let st = app_c.state::<AppState>();
        let cancel = CancellationToken::new();
        {
            let mut slot = st.lyrics_cancel.lock().await;
            if let Some(prev) = slot.replace(cancel.clone()) {
                prev.cancel();
            }
        }

        // Check SQLite cache before emitting `loading: true` so cached tracks never blink skeleton.
        let tid_cache = track.id.clone();
        let db_read = db.clone();
        let cached = tokio::task::spawn_blocking(move || db_read.get_cached_lyrics(&tid_cache))
            .await
            .ok()
            .and_then(Result::ok)
            .flatten();

        if let Some(hit) = cached {
            if !cancel.is_cancelled() && st.current_stream_req_id() == req_id {
                events::emit_lyrics(&app_c, track.id, false, Some(hit));
            }
            return;
        }

        if cancel.is_cancelled() || st.current_stream_req_id() != req_id {
            return;
        }
        events::emit_lyrics(&app_c, track.id.clone(), true, None);

        let found = client
            .fetch_with_cancel(&track, Some(&cancel))
            .await
            .ok()
            .flatten();
        if let Some(ref lyr) = found {
            let lyr_copy = lyr.clone();
            let _ = tokio::task::spawn_blocking(move || db.put_cached_lyrics(&lyr_copy)).await;
        }
        if !cancel.is_cancelled() && st.current_stream_req_id() == req_id {
            events::emit_lyrics(&app_c, track.id, false, found);
        }
    });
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

pub(crate) fn spawn_track_metadata_enrichment(
    state: &AppState,
    app: &AppHandle,
    track: Track,
    req_id: u64,
) {
    if track.album.is_some() && track.album_id.is_some() && track.artist_id.is_some() {
        return;
    }
    let innertube = state.innertube.clone();
    let db = state.db.clone();
    let app_c = app.clone();
    tauri::async_runtime::spawn(async move {
        let Ok(links) = innertube.resolve_track_links(&track).await else {
            return;
        };
        if links.album.is_none() && links.album_id.is_none() && links.artist_id.is_none() {
            return;
        }
        let st = app_c.state::<AppState>();
        let updated = {
            let mut q = st.queue.lock().await;
            let changed = q.backfill_track_metadata(
                &track.id,
                None,
                links.album.as_deref(),
                links.album_id.as_deref(),
                links.artist_id.as_deref(),
            );
            changed.then(|| (q.snapshot(), q.current().cloned()))
        };
        if let Some((snap, current_track)) = updated {
            events::emit_queue(&app_c, &snap);
            if st.current_stream_req_id() == req_id {
                if let Some(ref active) = current_track {
                    st.media_controls.update_metadata(Some(active));
                }
                events::emit_playback_state(&app_c, &st.playback_payload().await);
            }
        }
        let tid = track.id;
        let _ = tokio::task::spawn_blocking(move || {
            db.backfill_track_metadata(
                &tid,
                None,
                links.album.as_deref(),
                links.album_id.as_deref(),
                links.artist_id.as_deref(),
            )
        })
        .await;
    });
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
                let info = AudioStreamInfo {
                    codec: resolved.codec.map(|c| c.to_uppercase()),
                    sample_rate_hz: resolved.sample_rate_hz,
                    bitrate_kbps: resolved.bitrate_kbps,
                    channels: None,
                    output_driver: None,
                };
                *state.prefetched_stream_info.lock().await = Some((track.id.clone(), info));
                let _ = state.audio.append_gapless_url(&resolved.url);
            }
        }
    });
}

pub(crate) async fn find_local_download_stream(
    state: &AppState,
    track_id: &str,
) -> Option<musick_core::domain::ResolvedStream> {
    let db_dl = state.db.clone();
    let tid = track_id.to_string();
    let done = tokio::task::spawn_blocking(move || db_dl.get_download(&tid))
        .await
        .ok()
        .and_then(Result::ok)
        .flatten()
        .filter(|d| Path::new(&d.file_path).is_file())?;

    Some(musick_core::domain::ResolvedStream {
        url: done.file_path,
        codec: done.codec,
        bitrate_kbps: done.bitrate_kbps,
        sample_rate_hz: None,
        source: musick_core::domain::ResolverSource::NativeInnerTube,
    })
}

pub(crate) enum AutoRadioOutcome {
    InFlight,
    Appended(Box<Track>),
    Empty,
}

pub(crate) async fn try_append_auto_radio(state: &AppState, seed: &Track) -> AutoRadioOutcome {
    if state
        .auto_radio_in_flight
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return AutoRadioOutcome::InFlight;
    }
    let guard_req = state.current_stream_req_id();
    let radio_res = state.innertube.get_radio(&seed.id).await;
    state.auto_radio_in_flight.store(false, Ordering::SeqCst);

    if state.current_stream_req_id() != guard_req {
        return AutoRadioOutcome::InFlight;
    }
    if let Ok(radio_tracks) = radio_res {
        let appended_next = {
            let mut q = state.queue.lock().await;
            let existing: HashSet<String> = q.snapshot().tracks.into_iter().map(|t| t.id).collect();
            let fresh: Vec<Track> = radio_tracks
                .into_iter()
                .filter(|t| !existing.contains(&t.id))
                .collect();
            if fresh.is_empty() {
                None
            } else {
                q.extend_back(fresh);
                q.next_track(true)
            }
        };
        if let Some(track) = appended_next {
            return AutoRadioOutcome::Appended(Box::new(track));
        }
    }
    AutoRadioOutcome::Empty
}
