use std::fs;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::domain::Track;
use crate::player::RepeatMode;

use super::AppPaths;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct PlaybackSession {
    pub queue: Vec<Track>,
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
        fs::create_dir_all(&paths.state_dir)?;
        let json = serde_json::to_string_pretty(self)?;
        fs::write(paths.session_file(), json)?;
        Ok(())
    }
}
