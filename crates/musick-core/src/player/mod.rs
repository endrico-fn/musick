pub mod queue;
mod queue_meta;
mod queue_ops;

use serde::{Deserialize, Serialize};

use crate::domain::Track;

pub use queue::QueueManager;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RepeatMode {
    #[default]
    Off,
    All,
    One,
}

impl RepeatMode {
    pub const fn cycle(self) -> Self {
        match self {
            Self::Off => Self::All,
            Self::All => Self::One,
            Self::One => Self::Off,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct QueueSnapshot {
    pub tracks: Vec<Track>,
    pub current_index: Option<usize>,
    #[serde(default)]
    pub priority_count: usize,
    #[serde(default)]
    pub context_label: Option<String>,
    pub shuffle: bool,
    pub repeat: RepeatMode,
}
