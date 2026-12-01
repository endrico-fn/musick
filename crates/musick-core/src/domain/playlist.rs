use serde::{Deserialize, Serialize};

use super::Track;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlaylistSummary {
    pub id: String,
    pub title: String,
    pub author: Option<String>,
    pub track_count: Option<String>,
    pub thumbnail_url: Option<String>,
    pub is_local: bool,
}

impl PlaylistSummary {
    pub fn url(&self) -> String {
        if self.is_local {
            format!("musick://playlist/{}", self.id)
        } else {
            let clean = self.id.strip_prefix("VL").unwrap_or(&self.id);
            format!("https://music.youtube.com/playlist?list={clean}")
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaylistDetail {
    pub id: String,
    pub title: String,
    pub author: Option<String>,
    pub description: Option<String>,
    pub thumbnail_url: Option<String>,
    pub is_local: bool,
    pub tracks: Vec<Track>,
}

impl PlaylistDetail {
    pub fn total_duration_secs(&self) -> u64 {
        self.tracks.iter().map(|t| t.duration_secs).sum()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalPlaylist {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub track_count: usize,
    pub cover_url: Option<String>,
    pub created_at: String,
}
