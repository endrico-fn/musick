pub mod album;
pub mod artist;
pub mod audio;
pub mod home;
pub mod lyrics;
pub mod playlist;
pub mod search;
pub mod track;

pub use album::{AlbumDetail, AlbumSummary};
pub use artist::{ArtistProfile, ArtistSummary};
pub use audio::{AudioQuality, ResolvedStream, ResolverSource};
pub use home::{HomeFeed, HomeShelf, HomeShelfItem};
pub use lyrics::{LyricLine, Lyrics};
pub use playlist::{LocalPlaylist, PlaylistDetail, PlaylistSummary};
pub use search::{SearchFilter, SearchResults, SearchSuggestion, SuggestionSource};
pub use track::{ArtworkAspect, Track, TrackSourceKind};

pub fn format_duration(seconds: u64) -> String {
    let hrs = seconds / 3600;
    let mins = (seconds % 3600) / 60;
    let secs = seconds % 60;
    if hrs > 0 {
        format!("{hrs}:{mins:02}:{secs:02}")
    } else {
        format!("{mins}:{secs:02}")
    }
}

pub fn format_ms(ms: u64) -> String {
    format_duration(ms / 1000)
}
