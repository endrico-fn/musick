use std::fs;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::domain::AudioQuality;

use super::AppPaths;

#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub audio_quality: AudioQuality,
    pub audio_device: String,
    pub volume: f64,
    pub prefetch_next: bool,
    pub gapless_playback: bool,
    pub use_native_titlebar: bool,
    pub close_to_tray: bool,
    pub max_cache_mb: u64,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            audio_quality: AudioQuality::High,
            audio_device: "auto".to_string(),
            volume: 0.85,
            prefetch_next: true,
            gapless_playback: true,
            use_native_titlebar: false,
            close_to_tray: true,
            max_cache_mb: 256,
        }
    }
}

impl AppConfig {
    pub fn load(paths: &AppPaths) -> Self {
        let path = paths.config_file();
        if let Ok(raw) = fs::read_to_string(&path)
            && let Ok(mut parsed) = toml::from_str::<Self>(&raw)
        {
            parsed.volume = parsed.volume.clamp(0.0, 1.0);
            parsed.max_cache_mb = parsed.max_cache_mb.clamp(32, 4096);
            if parsed.audio_device.trim().is_empty() {
                parsed.audio_device = "auto".to_string();
            }
            return parsed;
        }
        let cfg = Self::default();
        let _ = cfg.save(paths);
        cfg
    }

    pub fn save(&self, paths: &AppPaths) -> Result<()> {
        fs::create_dir_all(&paths.config_dir)?;
        let content = toml::to_string_pretty(self)?;
        fs::write(paths.config_file(), content)?;
        Ok(())
    }
}
