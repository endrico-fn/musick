use std::fs;
use std::path::PathBuf;

use musick_core::domain::{AlbumSummary, ArtistSummary, LocalPlaylist, Track};
use musick_core::storage::{LibraryExport, export_m3u8, parse_m3u8};
use serde::Serialize;
use tauri::State;

use crate::state::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct LibrarySnapshot {
    pub liked_tracks: Vec<Track>,
    pub playlists: Vec<LocalPlaylist>,
    pub saved_albums: Vec<AlbumSummary>,
    pub followed_artists: Vec<ArtistSummary>,
    pub history: Vec<Track>,
}

#[tauri::command]
pub fn get_library_snapshot(state: State<'_, AppState>) -> Result<LibrarySnapshot, String> {
    Ok(LibrarySnapshot {
        liked_tracks: state.db.get_liked_tracks().map_err(|e| e.to_string())?,
        playlists: state.db.list_playlists().map_err(|e| e.to_string())?,
        saved_albums: state.db.get_saved_albums().map_err(|e| e.to_string())?,
        followed_artists: state.db.get_followed_artists().map_err(|e| e.to_string())?,
        history: state.db.get_recent_tracks(50).map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn toggle_like(state: State<'_, AppState>, track: Track) -> Result<bool, String> {
    state.db.toggle_like(&track).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_save_album(state: State<'_, AppState>, album: AlbumSummary) -> Result<bool, String> {
    state
        .db
        .toggle_save_album(&album)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn toggle_follow_artist(
    state: State<'_, AppState>,
    artist: ArtistSummary,
) -> Result<bool, String> {
    state
        .db
        .toggle_follow_artist(&artist)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_playlist(
    state: State<'_, AppState>,
    name: String,
    description: String,
    initial_tracks: Vec<Track>,
) -> Result<i64, String> {
    let pid = state
        .db
        .create_playlist(&name, &description)
        .map_err(|e| e.to_string())?;
    for track in &initial_tracks {
        let _ = state.db.add_track_to_playlist(pid, track);
    }
    Ok(pid)
}

#[tauri::command]
pub fn rename_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    new_name: String,
) -> Result<(), String> {
    state
        .db
        .rename_playlist(playlist_id, &new_name)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_playlist(state: State<'_, AppState>, playlist_id: i64) -> Result<(), String> {
    state
        .db
        .delete_playlist(playlist_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_track_to_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    track: Track,
) -> Result<bool, String> {
    state
        .db
        .add_track_to_playlist(playlist_id, &track)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_track_from_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    track_id: String,
) -> Result<(), String> {
    state
        .db
        .remove_track_from_playlist(playlist_id, &track_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reorder_playlist_track(
    state: State<'_, AppState>,
    playlist_id: i64,
    from_index: usize,
    to_index: usize,
) -> Result<(), String> {
    state
        .db
        .reorder_playlist_track(playlist_id, from_index, to_index)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_library_json(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let export = state.db.export_library().map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(&export).map_err(|e| e.to_string())?;
    fs::write(PathBuf::from(path), json).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn import_library_json(state: State<'_, AppState>, path: String) -> Result<usize, String> {
    let raw = fs::read_to_string(PathBuf::from(path)).map_err(|e| e.to_string())?;
    let backup: LibraryExport = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    state.db.import_library(&backup).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_playlist_m3u8(
    state: State<'_, AppState>,
    playlist_id: i64,
    path: String,
) -> Result<(), String> {
    let detail = state
        .db
        .get_local_playlist_detail(playlist_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "playlist not found".to_string())?;
    let body = export_m3u8(&detail.title, &detail.tracks);
    fs::write(PathBuf::from(path), body).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn import_playlist_m3u8(state: State<'_, AppState>, path: String) -> Result<i64, String> {
    let file_path = PathBuf::from(&path);
    let raw = fs::read_to_string(&file_path).map_err(|e| e.to_string())?;
    let (name_opt, tracks) = parse_m3u8(&raw);
    let fallback_name = file_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Imported Playlist")
        .to_string();
    let title = name_opt.unwrap_or(fallback_name);
    let pid = state
        .db
        .create_playlist(&title, "Imported from M3U8")
        .map_err(|e| e.to_string())?;
    for track in &tracks {
        let _ = state.db.add_track_to_playlist(pid, track);
    }
    Ok(pid)
}
