use std::fs;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::domain::Track;
use crate::player::RepeatMode;

use super::AppPaths;
use super::paths::atomic_write;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct PlaybackSession {
    pub queue: Vec<Track>,
    #[serde(default)]
    pub original_order: Vec<Track>,
    pub current_index: Option<usize>,
    pub position_ms: u64,
    pub shuffle: bool,
    pub repeat: RepeatMode,
}

impl PlaybackSession {
    pub fn load(paths: &AppPaths) -> Self {
        fs::read_to_string(paths.session_file())
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, paths: &AppPaths) -> Result<()> {
        let json = serde_json::to_string_pretty(self)?;
        atomic_write(&paths.session_file(), json.as_bytes())
    }
}
