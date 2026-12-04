use serde::{Deserialize, Serialize};

use super::{AlbumSummary, ArtistSummary, PlaylistSummary, Track};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", content = "data", rename_all = "snake_case")]
pub enum HomeShelfItem {
    Track(Track),
    Album(AlbumSummary),
    Playlist(PlaylistSummary),
    Artist(ArtistSummary),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HomeShelf {
    pub title: String,
    pub subtitle: Option<String>,
    pub items: Vec<HomeShelfItem>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MoodCategory {
    pub title: String,
    pub query: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct HomeFeed {
    pub quick_picks: Vec<Track>,
    pub shelves: Vec<HomeShelf>,
    #[serde(default)]
    pub mood_chips: Vec<MoodCategory>,
    #[serde(default)]
    pub moods: Vec<MoodCategory>,
}
