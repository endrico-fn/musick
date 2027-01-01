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
    Progress {
        position_ms: u64,
        /// Playback position from mpv's `audio-pts`, which accounts for the
        /// audio output driver latency. Falls back to `position_ms` when the
        /// property is unavailable (e.g. mock backend).
        audio_position_ms: u64,
        duration_ms: u64,
    },
    StreamInfoChanged(AudioStreamInfo),
    TrackTransitioned,
    EndOfStream,
    Error(String),
}

pub trait AudioBackend: Send + Sync {
    fn load_url(&self, url: &str) -> Result<()>;
    fn load_url_at(&self, url: &str, start_ms: u64) -> Result<()> {
        self.load_url(url)?;
        if start_ms > 0 {
            let _ = self.seek_ms(start_ms);
        }
        Ok(())
    }
    fn load_url_with_ua(&self, url: &str, start_ms: u64, _user_agent: Option<&str>) -> Result<()> {
        self.load_url_at(url, start_ms)
    }
    fn append_gapless_url(&self, url: &str) -> Result<()>;
    fn append_gapless_url_with_ua(&self, url: &str, _user_agent: Option<&str>) -> Result<()> {
        self.append_gapless_url(url)
    }
    fn advance_gapless_next(&self) -> Result<bool> {
        Ok(false)
    }
    fn clear_gapless_queue(&self) -> Result<()>;
    fn set_gapless(&self, enabled: bool) -> Result<()>;
    fn pause(&self) -> Result<()>;
    fn resume(&self) -> Result<()>;
    fn stop(&self) -> Result<()>;
    fn seek_ms(&self, position_ms: u64) -> Result<()>;
    fn set_volume(&self, volume: f64) -> Result<()>;
    fn set_mute(&self, muted: bool) -> Result<()>;
    fn set_output_device(&self, device_name: &str) -> Result<()>;
    fn list_output_devices(&self) -> Result<Vec<AudioDevice>>;
}
