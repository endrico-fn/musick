use std::fs;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::domain::AudioQuality;
use crate::net::translate::{DEFAULT_TRANSLATE_LANG, normalize_lang_code};

use super::AppPaths;
use super::paths::atomic_write;

pub const DEFAULT_CATALOG_REGION: &str = "US";
const ALLOWED_REGIONS: [&str; 11] = [
    "US", "GB", "ID", "JP", "KR", "DE", "FR", "AU", "CA", "BR", "ZZ",
];

pub fn normalize_catalog_region(raw: &str) -> String {
    let upper = raw.trim().to_ascii_uppercase();
    if ALLOWED_REGIONS.contains(&upper.as_str()) {
        upper
    } else {
        DEFAULT_CATALOG_REGION.to_string()
    }
}

pub fn normalize_skipped_version(raw: Option<&str>) -> Option<String> {
    let trimmed = raw?.trim();
    let stripped = trimmed.strip_prefix(['v', 'V']).unwrap_or(trimmed);
    (!stripped.is_empty()).then(|| stripped.to_string())
}

#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub audio_quality: AudioQuality,
    pub audio_device: String,
    pub volume: f64,
    pub prefetch_next: bool,
    pub gapless_playback: bool,
    pub auto_radio: bool,
    pub use_native_titlebar: bool,
    pub close_to_tray: bool,
    pub auto_check_updates: bool,
    pub skipped_update_version: Option<String>,
    pub lyrics_translate_lang: String,
    pub catalog_region: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            audio_quality: AudioQuality::High,
            audio_device: "auto".to_string(),
            volume: 0.85,
            prefetch_next: true,
            gapless_playback: true,
            auto_radio: true,
            use_native_titlebar: false,
            close_to_tray: true,
            auto_check_updates: true,
            skipped_update_version: None,
            lyrics_translate_lang: DEFAULT_TRANSLATE_LANG.to_string(),
            catalog_region: DEFAULT_CATALOG_REGION.to_string(),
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
            if parsed.audio_device.trim().is_empty() {
                parsed.audio_device = "auto".to_string();
            }
            parsed.skipped_update_version =
                normalize_skipped_version(parsed.skipped_update_version.as_deref());
            parsed.lyrics_translate_lang = normalize_lang_code(Some(&parsed.lyrics_translate_lang));
            parsed.catalog_region = normalize_catalog_region(&parsed.catalog_region);
            return parsed;
        }
        let cfg = Self::default();
        let _ = cfg.save(paths);
        cfg
    }

    pub fn save(&self, paths: &AppPaths) -> Result<()> {
        let content = toml::to_string_pretty(self)?;
        atomic_write(&paths.config_file(), content.as_bytes())
    }
}
