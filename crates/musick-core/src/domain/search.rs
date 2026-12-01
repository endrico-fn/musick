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
    pub const ALL: [Self; 5] = [
        Self::All,
        Self::Songs,
        Self::Albums,
        Self::Artists,
        Self::Playlists,
    ];

    pub const fn innertube_params(self) -> Option<&'static str> {
        match self {
            Self::All => None,
            Self::Songs => Some("EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"),
            Self::Albums => Some("EgWKAQIYAWoKEAkQBRAKEAMQBA%3D%3D"),
            Self::Artists => Some("EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D"),
            Self::Playlists => Some("EgeKAQQoAEABagoQAxAEEAoQCRAF"),
        }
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

impl SearchResults {
    pub fn is_empty(&self) -> bool {
        self.top_track.is_none()
            && self.top_artist.is_none()
            && self.top_album.is_none()
            && self.songs.is_empty()
            && self.albums.is_empty()
            && self.artists.is_empty()
            && self.playlists.is_empty()
    }
}
