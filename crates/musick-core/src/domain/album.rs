use serde::{Deserialize, Serialize};

use super::Track;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AlbumSummary {
    pub browse_id: String,
    pub title: String,
    pub artist: String,
    pub artist_id: Option<String>,
    pub year: Option<String>,
    pub album_type: Option<String>,
    pub thumbnail_url: Option<String>,
}

impl AlbumSummary {
    pub fn url(&self) -> String {
        format!("https://music.youtube.com/browse/{}", self.browse_id)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlbumDetail {
    pub browse_id: String,
    pub title: String,
    pub artist: String,
    pub artist_id: Option<String>,
    pub year: Option<String>,
    pub description: Option<String>,
    pub thumbnail_url: Option<String>,
    pub tracks: Vec<Track>,
}

impl AlbumDetail {
    pub fn total_duration_secs(&self) -> u64 {
        self.tracks.iter().map(|t| t.duration_secs).sum()
    }

    pub fn summary(&self) -> AlbumSummary {
        AlbumSummary {
            browse_id: self.browse_id.clone(),
            title: self.title.clone(),
            artist: self.artist.clone(),
            artist_id: self.artist_id.clone(),
            year: self.year.clone(),
            album_type: Some("Album".to_string()),
            thumbnail_url: self.thumbnail_url.clone(),
        }
    }
}
