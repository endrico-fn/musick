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
    pub const fn max_bitrate_kbps(self) -> Option<u32> {
        match self {
            Self::Standard => Some(96),
            Self::High => Some(140),
            Self::Best => None,
        }
    }

    pub const fn yt_dlp_format(self) -> &'static str {
        match self {
            Self::Standard => {
                "bestaudio[acodec=opus][abr<=96]/bestaudio[abr<=128]/bestaudio[protocol^=m3u8][format_id=233]/bestaudio/best"
            }
            Self::High => {
                "bestaudio[acodec=opus][abr<=145]/bestaudio[format_id=140]/bestaudio[acodec=opus]/bestaudio/best"
            }
            Self::Best => "bestaudio[acodec=opus]/bestaudio[format_id=251]/bestaudio/best",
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
    #[serde(default)]
    pub user_agent: Option<String>,
}
