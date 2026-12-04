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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalPlaylist {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub track_count: usize,
    pub cover_url: Option<String>,
    pub created_at: String,
}
