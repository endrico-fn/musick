use std::fs;
use std::path::PathBuf;

use musick_core::domain::{AlbumSummary, ArtistSummary, LocalPlaylist, Track};
use musick_core::storage::{LibraryExport, export_m3u8, parse_m3u8};
use serde::Serialize;
use tauri::State;

use crate::state::AppState;

const MAX_IMPORT_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
pub struct LibrarySnapshot {
    pub liked_tracks: Vec<Track>,
    pub playlists: Vec<LocalPlaylist>,
    pub saved_albums: Vec<AlbumSummary>,
    pub followed_artists: Vec<ArtistSummary>,
    pub history: Vec<Track>,
}

async fn run_db<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| format!("database worker error: {e}"))?
}

fn validate_transfer_path(
    raw: &str,
    allowed_exts: &[&str],
    must_exist: bool,
) -> Result<PathBuf, String> {
    if raw.trim().is_empty() || raw.contains('\0') {
        return Err("invalid file path".to_string());
    }
    let path = PathBuf::from(raw);
    let ext_ok = path.extension().and_then(|e| e.to_str()).is_some_and(|e| {
        allowed_exts
            .iter()
            .any(|allowed| e.eq_ignore_ascii_case(allowed))
    });
    if !ext_ok {
        return Err(format!("expected .{} file", allowed_exts.join(" or .")));
    }
    if must_exist {
        let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
        if meta.file_type().is_symlink() || !meta.is_file() {
            return Err("import path must be a regular file".to_string());
        }
        if meta.len() > MAX_IMPORT_BYTES {
            return Err("import file exceeds 10 MiB safety limit".to_string());
        }
    }
    Ok(path)
}

#[tauri::command]
pub async fn get_library_snapshot(state: State<'_, AppState>) -> Result<LibrarySnapshot, String> {
    let db = state.db.clone();
    run_db(move || {
        Ok(LibrarySnapshot {
            liked_tracks: db.get_liked_tracks().map_err(|e| e.to_string())?,
            playlists: db.list_playlists().map_err(|e| e.to_string())?,
            saved_albums: db.get_saved_albums().map_err(|e| e.to_string())?,
            followed_artists: db.get_followed_artists().map_err(|e| e.to_string())?,
            history: db.get_recent_tracks(50).map_err(|e| e.to_string())?,
        })
    })
    .await
}

#[tauri::command]
pub async fn toggle_like(state: State<'_, AppState>, track: Track) -> Result<bool, String> {
    let db = state.db.clone();
    run_db(move || db.toggle_like(&track).map_err(|e| e.to_string())).await
}

#[tauri::command]
pub async fn toggle_save_album(
    state: State<'_, AppState>,
    album: AlbumSummary,
) -> Result<bool, String> {
    let db = state.db.clone();
    run_db(move || db.toggle_save_album(&album).map_err(|e| e.to_string())).await
}

#[tauri::command]
pub async fn toggle_follow_artist(
    state: State<'_, AppState>,
    artist: ArtistSummary,
) -> Result<bool, String> {
    let db = state.db.clone();
    run_db(move || db.toggle_follow_artist(&artist).map_err(|e| e.to_string())).await
}

#[tauri::command]
pub async fn create_playlist(
    state: State<'_, AppState>,
    name: String,
    description: String,
    initial_tracks: Vec<Track>,
) -> Result<i64, String> {
    let db = state.db.clone();
    run_db(move || {
        let pid = db
            .create_playlist(&name, &description)
            .map_err(|e| e.to_string())?;
        if !initial_tracks.is_empty() {
            let _ = db.add_tracks_to_playlist(pid, &initial_tracks);
        }
        Ok(pid)
    })
    .await
}

#[tauri::command]
pub async fn rename_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    new_name: String,
) -> Result<(), String> {
    let db = state.db.clone();
    run_db(move || {
        db.rename_playlist(playlist_id, &new_name)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn update_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    new_name: String,
    new_description: String,
) -> Result<(), String> {
    let db = state.db.clone();
    run_db(move || {
        db.update_playlist(playlist_id, &new_name, &new_description)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn delete_playlist(state: State<'_, AppState>, playlist_id: i64) -> Result<(), String> {
    let db = state.db.clone();
    run_db(move || db.delete_playlist(playlist_id).map_err(|e| e.to_string())).await
}

#[tauri::command]
pub async fn add_track_to_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    track: Track,
) -> Result<bool, String> {
    let db = state.db.clone();
    run_db(move || {
        db.add_track_to_playlist(playlist_id, &track)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn remove_track_from_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    track_id: String,
) -> Result<(), String> {
    let db = state.db.clone();
    run_db(move || {
        db.remove_track_from_playlist(playlist_id, &track_id)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn reorder_playlist_track(
    state: State<'_, AppState>,
    playlist_id: i64,
    from_index: usize,
    to_index: usize,
) -> Result<(), String> {
    let db = state.db.clone();
    run_db(move || {
        db.reorder_playlist_track(playlist_id, from_index, to_index)
            .map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn export_library_json(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let file_path = validate_transfer_path(&path, &["json"], false)?;
    let db = state.db.clone();
    run_db(move || {
        let export = db.export_library().map_err(|e| e.to_string())?;
        let json = serde_json::to_string_pretty(&export).map_err(|e| e.to_string())?;
        fs::write(file_path, json).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn import_library_json(
    state: State<'_, AppState>,
    path: String,
) -> Result<usize, String> {
    let file_path = validate_transfer_path(&path, &["json"], true)?;
    let db = state.db.clone();
    run_db(move || {
        let raw = fs::read_to_string(file_path).map_err(|e| e.to_string())?;
        let backup: LibraryExport = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        db.import_library(&backup).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn export_playlist_m3u8(
    state: State<'_, AppState>,
    playlist_id: i64,
    path: String,
) -> Result<(), String> {
    let file_path = validate_transfer_path(&path, &["m3u8", "m3u"], false)?;
    let db = state.db.clone();
    run_db(move || {
        let detail = db
            .get_local_playlist_detail(playlist_id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "playlist not found".to_string())?;
        let body = export_m3u8(&detail.title, &detail.tracks);
        fs::write(file_path, body).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn import_playlist_m3u8(state: State<'_, AppState>, path: String) -> Result<i64, String> {
    let file_path = validate_transfer_path(&path, &["m3u8", "m3u"], true)?;
    let db = state.db.clone();
    run_db(move || {
        let raw = fs::read_to_string(&file_path).map_err(|e| e.to_string())?;
        let (name_opt, tracks) = parse_m3u8(&raw);
        let fallback_name = file_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Imported Playlist")
            .to_string();
        let title = name_opt.unwrap_or(fallback_name);
        let pid = db
            .create_playlist(&title, "Imported from M3U8")
            .map_err(|e| e.to_string())?;
        if !tracks.is_empty() {
            let _ = db.add_tracks_to_playlist(pid, &tracks);
        }
        Ok(pid)
    })
    .await
}
