use musick_core::domain::{AlbumDetail, ArtistProfile, HomeFeed, PlaylistDetail, Track};
use tauri::State;

use crate::state::AppState;

#[tauri::command]
pub async fn get_home_feed(state: State<'_, AppState>) -> Result<HomeFeed, String> {
    state
        .innertube
        .get_home_feed()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_album(
    state: State<'_, AppState>,
    browse_id: String,
) -> Result<AlbumDetail, String> {
    state
        .innertube
        .get_album(&browse_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    is_local: bool,
) -> Result<PlaylistDetail, String> {
    if is_local {
        let numeric = playlist_id
            .strip_prefix("local:")
            .unwrap_or(&playlist_id)
            .parse::<i64>()
            .map_err(|_| "invalid local playlist id".to_string())?;
        state
            .db
            .get_local_playlist_detail(numeric)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "playlist not found".to_string())
    } else {
        state
            .innertube
            .get_playlist(&playlist_id)
            .await
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub async fn get_artist(
    state: State<'_, AppState>,
    browse_id: String,
) -> Result<ArtistProfile, String> {
    state
        .innertube
        .get_artist(&browse_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_radio(state: State<'_, AppState>, video_id: String) -> Result<Vec<Track>, String> {
    state
        .innertube
        .get_radio(&video_id)
        .await
        .map_err(|e| e.to_string())
}
