use serde::{Deserialize, Serialize};

use super::{AlbumSummary, ArtistSummary, PlaylistSummary, Track};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SearchFilter {
    #[default]
    All,
    Songs,
    Albums,
    Artists,
    Playlists,
}

impl SearchFilter {
    pub const fn innertube_params(self) -> Option<&'static str> {
        match self {
            Self::All => None,
            Self::Songs => Some("EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"),
            Self::Albums => Some("EgWKAQIYAWoKEAkQBRAKEAMQBA%3D%3D"),
            Self::Artists => Some("EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D"),
            Self::Playlists => Some("EgeKAQQoAEABagoQAxAEEAoQCRAF"),
        }
    }

    pub const fn featured_playlists_params() -> &'static str {
        "EgeKAQQoADgBagwQDhAKEAMQBRAJEAQ%3D"
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SuggestionSource {
    #[default]
    Remote,
    Recent,
    Library,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SearchSuggestion {
    pub query: String,
    pub subtitle: Option<String>,
    #[serde(default)]
    pub source: SuggestionSource,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SearchResults {
    pub query: String,
    pub filter: SearchFilter,
    pub top_track: Option<Track>,
    pub top_artist: Option<ArtistSummary>,
    pub top_album: Option<AlbumSummary>,
    pub songs: Vec<Track>,
    pub albums: Vec<AlbumSummary>,
    pub artists: Vec<ArtistSummary>,
    pub playlists: Vec<PlaylistSummary>,
    pub continuation: Option<String>,
}
