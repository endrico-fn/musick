use serde::{Deserialize, Serialize};

use super::{AlbumSummary, PlaylistSummary, Track};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArtistSummary {
    pub browse_id: String,
    pub name: String,
    pub subscribers: Option<String>,
    pub thumbnail_url: Option<String>,
}

impl ArtistSummary {
    pub fn url(&self) -> String {
        format!("https://music.youtube.com/channel/{}", self.browse_id)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArtistProfile {
    pub browse_id: String,
    pub name: String,
    pub subscribers: Option<String>,
    pub description: Option<String>,
    pub thumbnail_url: Option<String>,
    pub top_songs: Vec<Track>,
    pub albums: Vec<AlbumSummary>,
    pub singles: Vec<AlbumSummary>,
    pub related_artists: Vec<ArtistSummary>,
    pub featured_playlists: Vec<PlaylistSummary>,
}

impl ArtistProfile {
    pub fn summary(&self) -> ArtistSummary {
        ArtistSummary {
            browse_id: self.browse_id.clone(),
            name: self.name.clone(),
            subscribers: self.subscribers.clone(),
            thumbnail_url: self.thumbnail_url.clone(),
        }
    }
}
