use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioQuality {
    Standard,
    #[default]
    High,
    Best,
}

impl AudioQuality {
    pub const ALL: [Self; 3] = [Self::Standard, Self::High, Self::Best];

    pub const fn max_bitrate_kbps(self) -> Option<u32> {
        match self {
            Self::Standard => Some(128),
            Self::High | Self::Best => None,
        }
    }

    pub const fn yt_dlp_format(self) -> &'static str {
        match self {
            Self::Standard => "bestaudio[abr<=128]/bestaudio",
            Self::High => "bestaudio[acodec=opus]/bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio",
            Self::Best => "bestaudio/best",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResolverSource {
    NativeInnerTube,
    YtDlpFallback,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvedStream {
    pub url: String,
    pub codec: Option<String>,
    pub bitrate_kbps: Option<u32>,
    pub sample_rate_hz: Option<u32>,
    pub source: ResolverSource,
}
