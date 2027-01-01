use std::fs;
use std::path::PathBuf;

use musick_core::domain::{
    AudioQuality, DownloadedTrack, ResolvedStream, Track, is_valid_video_id,
};
use tauri::{AppHandle, Manager, State};

use crate::events::{self, DownloadProgressPayload};
use crate::state::AppState;

fn ext_for_codec(codec: Option<&str>) -> &'static str {
    match codec.map(str::to_ascii_lowercase).as_deref() {
        Some("opus") => "opus",
        Some("flac") => "flac",
        _ => "m4a",
    }
}

#[tauri::command]
pub async fn get_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadedTrack>, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || db.list_downloads().map_err(|e| e.to_string()))
        .await
        .map_err(|e| format!("database worker error: {e}"))?
}

#[tauri::command]
pub fn download_track(app: AppHandle, track: Track) -> Result<(), String> {
    if !is_valid_video_id(&track.id) {
        return Err("invalid track identifier".to_string());
    }
    spawn_single_download(app, track);
    Ok(())
}

#[tauri::command]
pub fn download_tracks(app: AppHandle, tracks: Vec<Track>) -> usize {
    let mut queued = 0usize;
    for track in tracks {
        if is_valid_video_id(&track.id) {
            spawn_single_download(app.clone(), track);
            queued += 1;
        }
    }
    queued
}

#[tauri::command]
pub async fn delete_download(
    state: State<'_, AppState>,
    app: AppHandle,
    track_id: String,
) -> Result<(), String> {
    let db = state.db.clone();
    let tid = track_id.clone();
    tokio::task::spawn_blocking(move || {
        let removed = db.delete_download(&tid).map_err(|e| e.to_string())?;
        if let Some(ref p) = removed {
            let _ = fs::remove_file(PathBuf::from(p));
        }
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("download worker error: {e}"))??;

    emit_dl_state(&app, &track_id, "removed", 0, None);
    Ok(())
}

#[tauri::command]
pub async fn clear_downloads(state: State<'_, AppState>) -> Result<u64, String> {
    let db = state.db.clone();
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || -> Result<u64, String> {
        let files = db.clear_downloads().map_err(|e| e.to_string())?;
        for f in files {
            let _ = fs::remove_file(PathBuf::from(f));
        }
        Ok(paths.downloads_usage_bytes())
    })
    .await
    .map_err(|e| format!("download worker error: {e}"))?
}

fn spawn_single_download(app: AppHandle, track: Track) {
    {
        let state = app.state::<AppState>();
        let Ok(mut active) = state.in_flight_downloads.lock() else {
            return;
        };
        if !active.insert(track.id.clone()) {
            return;
        }
    }
    emit_dl_state(&app, &track.id, "queued", 0, None);
    tauri::async_runtime::spawn(async move {
        let tid = track.id.clone();
        let state = app.state::<AppState>();
        let completed_track = {
            let Ok(_permit) = state.download_sem.acquire().await else {
                release_in_flight_download(&state, &tid);
                return;
            };
            run_download_job(&state, &app, track).await
        };
        release_in_flight_download(&state, &tid);
        // Fetch offline lyrics AFTER releasing download_sem so lyrics I/O never stalls audio downloads.
        if let Some(done_track) = completed_track
            && let Ok(Some(lyr)) = state.lyrics.fetch_with_cancel(&done_track, None).await
        {
            let db_l = state.db.clone();
            let _ = tokio::task::spawn_blocking(move || db_l.put_cached_lyrics(&lyr)).await;
        }
    });
}

fn release_in_flight_download(state: &AppState, track_id: &str) {
    if let Ok(mut active) = state.in_flight_downloads.lock() {
        active.remove(track_id);
    }
}

async fn resolve_direct_audio(
    state: &AppState,
    track_id: &str,
    quality: AudioQuality,
) -> Result<ResolvedStream, String> {
    match state.resolver.resolve(track_id, quality).await {
        Ok(s) if !s.url.contains(".m3u8") => Ok(s),
        Ok(_) => {
            let fallback = state
                .resolver
                .resolve_fallback(track_id, quality)
                .await
                .map_err(|e| e.to_string())?;
            if fallback.url.contains(".m3u8") {
                return Err("only HLS playlist streams are available for this track".to_string());
            }
            Ok(fallback)
        }
        Err(err) => Err(err.to_string()),
    }
}

async fn run_download_job(state: &AppState, app: &AppHandle, track: Track) -> Option<Track> {
    let tid = track.id.clone();
    let db_check = state.db.clone();
    let tid_check = tid.clone();
    let existing = tokio::task::spawn_blocking(move || db_check.get_download(&tid_check))
        .await
        .ok()
        .and_then(Result::ok)
        .flatten();
    if let Some(done) = existing
        && PathBuf::from(&done.file_path).is_file()
    {
        emit_dl_state(app, &tid, "completed", 100, None);
        return None;
    }

    emit_dl_state(app, &tid, "downloading", 5, None);
    let quality = state.config.read().await.audio_quality;
    let resolved = match resolve_direct_audio(state, &track.id, quality).await {
        Ok(s) => s,
        Err(msg) => {
            emit_dl_state(app, &tid, "failed", 0, Some(msg));
            return None;
        }
    };

    let ext = ext_for_codec(resolved.codec.as_deref());
    let dest = state
        .paths
        .downloads_dir()
        .join(format!("{}.{ext}", track.id));
    let mut last_pct: u8 = 5;
    let app_prog = app.clone();
    let tid_prog = tid.clone();

    let size_bytes = match state
        .net
        .download_to_file(
            &resolved.url,
            &dest,
            resolved.user_agent.as_deref(),
            None,
            |written, total| {
                let pct = total
                    .filter(|&t| t > 0)
                    .map_or(50, |t| ((written.saturating_mul(95)) / t).min(98) as u8);
                if pct >= last_pct.saturating_add(8) {
                    last_pct = pct;
                    emit_dl_state(&app_prog, &tid_prog, "downloading", pct, None);
                }
            },
        )
        .await
    {
        Ok(bytes) => bytes,
        Err(err) => {
            emit_dl_state(app, &tid, "failed", 0, Some(err.to_string()));
            return None;
        }
    };

    persist_downloaded_track(state, app, track, &dest, &resolved, size_bytes).await
}

async fn persist_downloaded_track(
    state: &AppState,
    app: &AppHandle,
    track: Track,
    dest: &std::path::Path,
    resolved: &ResolvedStream,
    size_bytes: u64,
) -> Option<Track> {
    let tid = track.id.clone();
    let db_save = state.db.clone();
    let dest_str = dest.display().to_string();
    let codec = resolved.codec.as_deref().map(str::to_uppercase);
    let bitrate = resolved.bitrate_kbps;
    let track_for_db = track.clone();
    let save_res = tokio::task::spawn_blocking(move || {
        db_save.put_download(
            &track_for_db,
            &dest_str,
            codec.as_deref(),
            bitrate,
            size_bytes,
        )
    })
    .await;

    if save_res.is_ok_and(|r| r.is_ok()) {
        emit_dl_state(app, &tid, "completed", 100, None);
        Some(track)
    } else {
        let _ = tokio::fs::remove_file(dest).await;
        emit_dl_state(
            app,
            &tid,
            "failed",
            0,
            Some("failed to save download record".to_string()),
        );
        None
    }
}

fn emit_dl_state(
    app: &AppHandle,
    track_id: &str,
    status: &'static str,
    progress_pct: u8,
    error: Option<String>,
) {
    events::emit_download_progress(
        app,
        &DownloadProgressPayload {
            track_id: track_id.to_string(),
            status,
            progress_pct,
            error,
        },
    );
}
