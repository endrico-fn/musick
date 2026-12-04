use serde::{Deserialize, Serialize};

use super::{AlbumSummary, PlaylistSummary, Track};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArtistSummary {
    pub browse_id: String,
    pub name: String,
    pub subscribers: Option<String>,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArtistProfile {
    pub browse_id: String,
    pub name: String,
    pub subscribers: Option<String>,
    pub monthly_listeners: Option<String>,
    #[serde(default)]
    pub total_views: Option<String>,
    pub description: Option<String>,
    pub thumbnail_url: Option<String>,
    pub banner_url: Option<String>,
    #[serde(default)]
    pub songs_playlist_id: Option<String>,
    pub top_songs: Vec<Track>,
    pub albums: Vec<AlbumSummary>,
    pub singles: Vec<AlbumSummary>,
    #[serde(default)]
    pub videos: Vec<Track>,
    #[serde(default)]
    pub videos_playlist_id: Option<String>,
    #[serde(default)]
    pub live_performances: Vec<Track>,
    pub related_artists: Vec<ArtistSummary>,
    pub featured_playlists: Vec<PlaylistSummary>,
    #[serde(default)]
    pub featured_albums: Vec<AlbumSummary>,
    #[serde(default)]
    pub artist_playlists: Vec<PlaylistSummary>,
}
