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
    pub thumbnail_url: Option<String>,
    pub explicit: bool,
    #[serde(default)]
    pub source_kind: TrackSourceKind,
    #[serde(default)]
    pub artwork_aspect: ArtworkAspect,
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

    pub fn formatted_duration(&self) -> String {
        if self.duration_secs == 0 {
            "--:--".to_string()
        } else {
            super::format_duration(self.duration_secs)
        }
    }
}
