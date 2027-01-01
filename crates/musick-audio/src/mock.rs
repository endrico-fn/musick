use std::sync::{Arc, Mutex};

use anyhow::{Result, anyhow};
use tokio::sync::mpsc::UnboundedSender;

use crate::backend::{AudioBackend, AudioDevice, AudioEvent, AudioStreamInfo, PlaybackStatus};

#[derive(Debug, Clone, Default)]
pub struct MockAudioState {
    pub current_url: Option<String>,
    pub gapless_next_url: Option<String>,
    pub gapless_enabled: bool,
    pub status: PlaybackStatus,
    pub position_ms: u64,
    pub volume: f64,
    pub muted: bool,
    pub output_device: String,
}

#[derive(Clone)]
pub struct MockAudioBackend {
    state: Arc<Mutex<MockAudioState>>,
    tx: Option<UnboundedSender<AudioEvent>>,
}

impl MockAudioBackend {
    pub fn new(tx: Option<UnboundedSender<AudioEvent>>) -> Self {
        Self {
            state: Arc::new(Mutex::new(MockAudioState {
                volume: 0.85,
                gapless_enabled: true,
                output_device: "auto".to_string(),
                ..MockAudioState::default()
            })),
            tx,
        }
    }

    pub fn snapshot(&self) -> Result<MockAudioState> {
        self.state
            .lock()
            .map(|g| g.clone())
            .map_err(|_| anyhow!("mock audio state poisoned"))
    }

    fn emit(&self, event: AudioEvent) {
        if let Some(ref tx) = self.tx {
            let _ = tx.send(event);
        }
    }
}

impl AudioBackend for MockAudioBackend {
    fn load_url(&self, url: &str) -> Result<()> {
        self.load_url_at(url, 0)
    }

    fn load_url_at(&self, url: &str, start_ms: u64) -> Result<()> {
        {
            let mut st = self
                .state
                .lock()
                .map_err(|_| anyhow!("mock audio state poisoned"))?;
            st.current_url = Some(url.to_string());
            st.gapless_next_url = None;
            st.position_ms = start_ms;
            st.status = PlaybackStatus::Playing;
        }
        self.emit(AudioEvent::StatusChanged(PlaybackStatus::Playing));
        self.emit(AudioEvent::StreamInfoChanged(AudioStreamInfo {
            codec: Some("OPUS".to_string()),
            sample_rate_hz: Some(48_000),
            bitrate_kbps: Some(160),
            channels: Some(2),
            output_driver: Some("mock".to_string()),
        }));
        Ok(())
    }

    fn append_gapless_url(&self, url: &str) -> Result<()> {
        let mut st = self
            .state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?;
        st.gapless_next_url = Some(url.to_string());
        Ok(())
    }

    fn advance_gapless_next(&self) -> Result<bool> {
        let next = {
            let mut st = self
                .state
                .lock()
                .map_err(|_| anyhow!("mock audio state poisoned"))?;
            let Some(url) = st.gapless_next_url.take() else {
                return Ok(false);
            };
            st.current_url = Some(url);
            st.position_ms = 0;
            st.status = PlaybackStatus::Playing;
            true
        };
        if next {
            self.emit(AudioEvent::StatusChanged(PlaybackStatus::Playing));
        }
        Ok(next)
    }

    fn clear_gapless_queue(&self) -> Result<()> {
        let mut st = self
            .state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?;
        st.gapless_next_url = None;
        Ok(())
    }

    fn set_gapless(&self, enabled: bool) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .gapless_enabled = enabled;
        Ok(())
    }

    fn pause(&self) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .status = PlaybackStatus::Paused;
        self.emit(AudioEvent::StatusChanged(PlaybackStatus::Paused));
        Ok(())
    }

    fn resume(&self) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .status = PlaybackStatus::Playing;
        self.emit(AudioEvent::StatusChanged(PlaybackStatus::Playing));
        Ok(())
    }

    fn stop(&self) -> Result<()> {
        {
            let mut st = self
                .state
                .lock()
                .map_err(|_| anyhow!("mock audio state poisoned"))?;
            st.status = PlaybackStatus::Stopped;
            st.position_ms = 0;
            st.gapless_next_url = None;
        }
        self.emit(AudioEvent::StatusChanged(PlaybackStatus::Stopped));
        Ok(())
    }

    fn seek_ms(&self, position_ms: u64) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .position_ms = position_ms;
        self.emit(AudioEvent::Progress {
            position_ms,
            audio_position_ms: position_ms,
            duration_ms: 200_000,
        });
        Ok(())
    }

    fn set_volume(&self, volume: f64) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .volume = volume.clamp(0.0, 1.0);
        Ok(())
    }

    fn set_mute(&self, muted: bool) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .muted = muted;
        Ok(())
    }

    fn set_output_device(&self, device_name: &str) -> Result<()> {
        self.state
            .lock()
            .map_err(|_| anyhow!("mock audio state poisoned"))?
            .output_device = device_name.to_string();
        Ok(())
    }

    fn list_output_devices(&self) -> Result<Vec<AudioDevice>> {
        Ok(vec![AudioDevice {
            name: "auto".to_string(),
            description: "Default System Output".to_string(),
        }])
    }
}
