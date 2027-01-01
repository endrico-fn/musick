use std::collections::HashSet;
use std::sync::atomic::Ordering;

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
