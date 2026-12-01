use anyhow::Result;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "percent", rename_all = "snake_case")]
pub enum PlaybackStatus {
    #[default]
    Stopped,
    Loading,
    Buffering(u8),
    Playing,
    Paused,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioStreamInfo {
    pub codec: Option<String>,
    pub sample_rate_hz: Option<u32>,
    pub bitrate_kbps: Option<u32>,
    pub channels: Option<u32>,
    pub output_driver: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioDevice {
    pub name: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload", rename_all = "snake_case")]
pub enum AudioEvent {
    StatusChanged(PlaybackStatus),
    Progress { position_ms: u64, duration_ms: u64 },
    StreamInfoChanged(AudioStreamInfo),
    TrackTransitioned,
    EndOfStream,
    Error(String),
}

pub trait AudioBackend: Send + Sync {
    fn load_url(&self, url: &str) -> Result<()>;
    fn append_gapless_url(&self, url: &str) -> Result<()>;
    fn pause(&self) -> Result<()>;
    fn resume(&self) -> Result<()>;
    fn stop(&self) -> Result<()>;
    fn seek_ms(&self, position_ms: u64) -> Result<()>;
    fn set_volume(&self, volume: f64) -> Result<()>;
    fn set_mute(&self, muted: bool) -> Result<()>;
    fn set_output_device(&self, device_name: &str) -> Result<()>;
    fn list_output_devices(&self) -> Result<Vec<AudioDevice>>;
}
