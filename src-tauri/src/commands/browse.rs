use musick_core::domain::{
    AlbumDetail, ArtistProfile, HomeFeed, PlaylistDetail, Track, TrackLinks,
};
use tauri::State;

use crate::state::AppState;

#[tauri::command]
pub async fn get_home_feed(
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> Result<HomeFeed, String> {
    let region = state.config.read().await.catalog_region.clone();
    state
        .innertube
        .get_home_feed(force_refresh.unwrap_or(false), &region)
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
        let db = state.db.clone();
        tokio::task::spawn_blocking(move || db.get_local_playlist_detail(numeric))
            .await
            .map_err(|e| format!("database worker error: {e}"))?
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
pub async fn resolve_track_links(
    state: State<'_, AppState>,
    track: Track,
) -> Result<TrackLinks, String> {
    state
        .innertube
        .resolve_track_links(&track)
        .await
        .map_err(|e| e.to_string())
}
