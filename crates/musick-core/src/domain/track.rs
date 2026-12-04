use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrackSourceKind {
    #[default]
    AudioTrack,
    Video,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ArtworkAspect {
    #[default]
    Square,
    Landscape,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub artist_id: Option<String>,
    pub album: Option<String>,
    pub album_id: Option<String>,
    pub duration_secs: u64,
    #[serde(default)]
    pub play_count: Option<String>,
    pub thumbnail_url: Option<String>,
    pub explicit: bool,
    #[serde(default)]
    pub source_kind: TrackSourceKind,
    #[serde(default)]
    pub artwork_aspect: ArtworkAspect,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrackLinks {
    pub artist_id: Option<String>,
    pub album: Option<String>,
    pub album_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadedTrack {
    pub track: Track,
    pub file_path: String,
    pub codec: Option<String>,
    pub bitrate_kbps: Option<u32>,
    pub size_bytes: u64,
    pub downloaded_at: String,
}

/// Validates that a track/video identifier contains only safe base64url characters (`A-Z`, `a-z`,
/// `0-9`, `_`, `-`). `YouTube` IDs routinely begin with `-` (e.g. `-SLb6BdCHlE`), so leading
/// hyphens are valid; callers passing URLs to subprocesses use `--` option termination.
pub fn is_valid_video_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

impl Track {
    pub fn watch_url(&self) -> String {
        match self.source_kind {
            TrackSourceKind::AudioTrack => {
                format!("https://music.youtube.com/watch?v={}", self.id)
            }
            TrackSourceKind::Video => format!("https://www.youtube.com/watch?v={}", self.id),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::is_valid_video_id;

    #[test]
    fn accepts_leading_hyphen_youtube_ids_and_rejects_injection() {
        assert!(is_valid_video_id("-SLb6BdCHlE"));
        assert!(is_valid_video_id("_abc123-XYZ"));
        assert!(!is_valid_video_id(""));
        assert!(!is_valid_video_id("abc&foo=bar"));
        assert!(!is_valid_video_id("../etc/passwd"));
    }
}
