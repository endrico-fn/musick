use rand::seq::SliceRandom;
use serde::{Deserialize, Serialize};

use crate::domain::Track;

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
    pub shuffle: bool,
    pub repeat: RepeatMode,
}

#[derive(Debug, Clone, Default)]
pub struct QueueManager {
    tracks: Vec<Track>,
    original_order: Vec<Track>,
    current_index: Option<usize>,
    shuffle: bool,
    repeat: RepeatMode,
}

impl QueueManager {
    pub fn restore(
        &mut self,
        tracks: Vec<Track>,
        current_index: Option<usize>,
        shuffle: bool,
        repeat: RepeatMode,
    ) {
        self.original_order.clone_from(&tracks);
        self.tracks = tracks;
        self.current_index = current_index.filter(|&i| i < self.tracks.len());
        self.shuffle = shuffle;
        self.repeat = repeat;
    }

    pub fn snapshot(&self) -> QueueSnapshot {
        QueueSnapshot {
            tracks: self.tracks.clone(),
            current_index: self.current_index,
            shuffle: self.shuffle,
            repeat: self.repeat,
        }
    }

    pub fn current(&self) -> Option<&Track> {
        self.current_index.and_then(|i| self.tracks.get(i))
    }

    pub const fn current_index(&self) -> Option<usize> {
        self.current_index
    }

    pub fn tracks(&self) -> &[Track] {
        &self.tracks
    }

    pub const fn is_shuffle(&self) -> bool {
        self.shuffle
    }

    pub const fn repeat_mode(&self) -> RepeatMode {
        self.repeat
    }

    pub const fn cycle_repeat(&mut self) -> RepeatMode {
        self.repeat = self.repeat.cycle();
        self.repeat
    }

    pub fn set_queue_and_play(&mut self, list: Vec<Track>, start_index: usize) -> Option<Track> {
        if list.is_empty() {
            self.clear();
            return None;
        }
        let idx = start_index.min(list.len() - 1);
        self.original_order.clone_from(&list);
        self.tracks = list;
        self.current_index = Some(idx);

        if self.shuffle && self.tracks.len() > 1 {
            let current = self.tracks.remove(idx);
            let mut rng = rand::thread_rng();
            self.tracks.shuffle(&mut rng);
            self.tracks.insert(0, current);
            self.current_index = Some(0);
        }

        self.current().cloned()
    }

    pub fn play_single(&mut self, track: Track) -> Track {
        self.set_queue_and_play(vec![track.clone()], 0)
            .unwrap_or(track)
    }

    pub fn insert_next(&mut self, track: Track) {
        if let Some(idx) = self.current_index {
            let pos = (idx + 1).min(self.tracks.len());
            self.tracks.insert(pos, track.clone());
            self.original_order.push(track);
        } else {
            self.tracks.push(track.clone());
            self.original_order.push(track);
        }
    }

    pub fn push_back(&mut self, track: Track) {
        self.tracks.push(track.clone());
        self.original_order.push(track);
    }

    pub fn extend_back(&mut self, more: Vec<Track>) {
        self.tracks.extend(more.iter().cloned());
        self.original_order.extend(more);
    }

    pub fn jump_to(&mut self, index: usize) -> Option<Track> {
        if index < self.tracks.len() {
            self.current_index = Some(index);
            self.current().cloned()
        } else {
            None
        }
    }

    pub fn peek_next(&self) -> Option<&Track> {
        let idx = self.current_index?;
        if self.repeat == RepeatMode::One {
            return self.tracks.get(idx);
        }
        if idx + 1 < self.tracks.len() {
            self.tracks.get(idx + 1)
        } else if self.repeat == RepeatMode::All && !self.tracks.is_empty() {
            self.tracks.first()
        } else {
            None
        }
    }

    pub fn next_track(&mut self, manual: bool) -> Option<Track> {
        let idx = self.current_index?;
        if !manual && self.repeat == RepeatMode::One {
            return self.tracks.get(idx).cloned();
        }
        if idx + 1 < self.tracks.len() {
            self.current_index = Some(idx + 1);
            self.current().cloned()
        } else if self.repeat == RepeatMode::All && !self.tracks.is_empty() {
            self.current_index = Some(0);
            self.current().cloned()
        } else {
            None
        }
    }

    pub fn prev_track(&mut self) -> Option<Track> {
        let idx = self.current_index?;
        if idx > 0 {
            self.current_index = Some(idx - 1);
            self.current().cloned()
        } else if self.repeat == RepeatMode::All && !self.tracks.is_empty() {
            self.current_index = Some(self.tracks.len() - 1);
            self.current().cloned()
        } else {
            self.current().cloned()
        }
    }

    pub fn toggle_shuffle(&mut self) -> bool {
        self.shuffle = !self.shuffle;
        let current_id = self.current().map(|t| t.id.clone());

        if self.shuffle {
            if self.tracks.len() > 1 {
                let current = self.current_index.map(|i| self.tracks.remove(i));
                let mut rng = rand::thread_rng();
                self.tracks.shuffle(&mut rng);
                if let Some(c) = current {
                    self.tracks.insert(0, c);
                    self.current_index = Some(0);
                }
            }
        } else if !self.original_order.is_empty() {
            self.tracks.clone_from(&self.original_order);
            self.current_index = current_id
                .and_then(|id| self.tracks.iter().position(|t| t.id == id))
                .or(if self.tracks.is_empty() {
                    None
                } else {
                    Some(0)
                });
        }

        self.shuffle
    }

    pub fn remove_at(&mut self, index: usize) {
        if index >= self.tracks.len() {
            return;
        }
        let removed = self.tracks.remove(index);
        if let Some(orig_pos) = self.original_order.iter().position(|t| t.id == removed.id) {
            self.original_order.remove(orig_pos);
        }
        if let Some(curr) = self.current_index {
            if index < curr {
                self.current_index = Some(curr - 1);
            } else if index == curr {
                self.current_index = if self.tracks.is_empty() {
                    None
                } else {
                    Some(curr.min(self.tracks.len() - 1))
                };
            }
        }
    }

    pub fn move_item(&mut self, from: usize, to: usize) {
        if from >= self.tracks.len() || to >= self.tracks.len() || from == to {
            return;
        }
        let item = self.tracks.remove(from);
        self.tracks.insert(to, item);
        if let Some(curr) = self.current_index {
            if curr == from {
                self.current_index = Some(to);
            } else if from < curr && to >= curr {
                self.current_index = Some(curr - 1);
            } else if from > curr && to <= curr {
                self.current_index = Some(curr + 1);
            }
        }
    }

    pub fn clear_up_next(&mut self) {
        if let Some(curr) = self.current().cloned() {
            self.tracks = vec![curr.clone()];
            self.original_order = vec![curr];
            self.current_index = Some(0);
        } else {
            self.clear();
        }
    }

    pub fn clear(&mut self) {
        self.tracks.clear();
        self.original_order.clear();
        self.current_index = None;
    }
}
