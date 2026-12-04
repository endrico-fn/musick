use crate::domain::Track;

use super::{QueueSnapshot, RepeatMode};

#[derive(Debug, Clone)]
pub(super) struct QueueEntry {
    pub(super) uid: u64,
    pub(super) track: Track,
}

/// Two-layer playback queue matching modern desktop streaming standards:
/// - `entries[0..curr]` -> played history
/// - `entries[curr]` -> active track
/// - `entries[curr + 1 .. curr + 1 + priority_count]` -> user Priority Queue ("Next in Queue")
/// - `entries[curr + 1 + priority_count ..]` -> active Context Queue (Album/Playlist/Radio)
#[derive(Debug, Clone, Default)]
pub struct QueueManager {
    pub(super) entries: Vec<QueueEntry>,
    pub(super) original_order: Vec<QueueEntry>,
    pub(super) current_index: Option<usize>,
    pub(super) priority_count: usize,
    pub(super) context_label: Option<String>,
    pub(super) shuffle: bool,
    pub(super) repeat: RepeatMode,
    next_uid: u64,
}

impl QueueManager {
    pub(super) fn alloc_entry(&mut self, track: Track) -> QueueEntry {
        self.next_uid = self.next_uid.wrapping_add(1);
        QueueEntry {
            uid: self.next_uid,
            track,
        }
    }

    pub(super) fn clamp_priority(&mut self) {
        let Some(curr) = self.current_index else {
            self.priority_count = 0;
            return;
        };
        let after = self.entries.len().saturating_sub(curr + 1);
        self.priority_count = self.priority_count.min(after);
    }

    pub fn restore(
        &mut self,
        tracks: Vec<Track>,
        current_index: Option<usize>,
        shuffle: bool,
        repeat: RepeatMode,
    ) {
        self.restore_with_original(tracks, Vec::new(), current_index, shuffle, repeat);
    }

    pub fn restore_with_original(
        &mut self,
        tracks: Vec<Track>,
        original: Vec<Track>,
        current_index: Option<usize>,
        shuffle: bool,
        repeat: RepeatMode,
    ) {
        self.entries = tracks.into_iter().map(|t| self.alloc_entry(t)).collect();
        if shuffle && original.len() == self.entries.len() && !original.is_empty() {
            let mut pool = self.entries.clone();
            self.original_order = original
                .into_iter()
                .map(|orig| {
                    pool.iter()
                        .position(|e| e.track.id == orig.id)
                        .map_or_else(|| self.alloc_entry(orig), |pos| pool.remove(pos))
                })
                .collect();
        } else {
            self.original_order.clone_from(&self.entries);
        }
        self.current_index = current_index
            .filter(|&i| i < self.entries.len())
            .or_else(|| (!self.entries.is_empty()).then_some(0));
        self.priority_count = 0;
        self.shuffle = shuffle;
        self.repeat = repeat;
    }

    pub fn set_context_label(&mut self, label: Option<String>) {
        self.context_label = label.filter(|s| !s.trim().is_empty());
    }

    pub fn snapshot(&self) -> QueueSnapshot {
        QueueSnapshot {
            tracks: self.tracks(),
            current_index: self.current_index,
            priority_count: self.priority_count,
            context_label: self.context_label.clone(),
            shuffle: self.shuffle,
            repeat: self.repeat,
        }
    }

    pub fn original_tracks(&self) -> Vec<Track> {
        self.original_order
            .iter()
            .map(|e| e.track.clone())
            .collect()
    }

    pub fn current(&self) -> Option<&Track> {
        self.current_index
            .and_then(|i| self.entries.get(i))
            .map(|e| &e.track)
    }

    pub fn tracks(&self) -> Vec<Track> {
        self.entries.iter().map(|e| e.track.clone()).collect()
    }

    pub const fn set_shuffle_flag(&mut self, enabled: bool) {
        self.shuffle = enabled;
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
        let built: Vec<QueueEntry> = list.into_iter().map(|t| self.alloc_entry(t)).collect();
        self.original_order.clone_from(&built);
        self.entries = built;
        self.current_index = Some(idx);
        self.priority_count = 0;
        if self.shuffle {
            self.shuffle_keeping_current_and_priority();
        }
        self.current().cloned()
    }

    pub fn play_single(&mut self, track: Track) -> Track {
        self.context_label = None;
        self.set_queue_and_play(vec![track.clone()], 0)
            .unwrap_or(track)
    }

    pub fn insert_next(&mut self, track: Track) -> bool {
        let entry = self.alloc_entry(track);
        if let Some(idx) = self.current_index {
            let pos = (idx + 1).min(self.entries.len());
            self.entries.insert(pos, entry);
            self.priority_count += 1;
            false
        } else {
            self.entries.push(entry.clone());
            self.original_order.push(entry);
            self.current_index = Some(0);
            self.priority_count = 0;
            true
        }
    }

    pub fn enqueue_priority_many(&mut self, tracks: Vec<Track>) -> bool {
        if tracks.is_empty() {
            return false;
        }
        if let Some(idx) = self.current_index {
            self.clamp_priority();
            let insert_at = (idx + 1 + self.priority_count).min(self.entries.len());
            let built: Vec<QueueEntry> = tracks.into_iter().map(|t| self.alloc_entry(t)).collect();
            let added = built.len();
            self.entries.splice(insert_at..insert_at, built);
            self.priority_count += added;
            false
        } else {
            self.extend_back(tracks)
        }
    }

    pub fn push_back(&mut self, track: Track) -> bool {
        self.extend_back(vec![track])
    }

    pub fn extend_back(&mut self, more: Vec<Track>) -> bool {
        if more.is_empty() {
            return false;
        }
        let was_empty = self.current_index.is_none() && self.entries.is_empty();
        for track in more {
            let entry = self.alloc_entry(track);
            self.entries.push(entry.clone());
            self.original_order.push(entry);
        }
        if was_empty {
            self.current_index = Some(0);
        }
        was_empty
    }

    pub fn peek_next(&self) -> Option<&Track> {
        let idx = self.current_index?;
        match self.repeat {
            RepeatMode::One => self.entries.get(idx).map(|e| &e.track),
            RepeatMode::All if idx + 1 >= self.entries.len() => {
                self.entries.first().map(|e| &e.track)
            }
            _ => self.entries.get(idx + 1).map(|e| &e.track),
        }
    }

    pub fn next_track(&mut self, manual: bool) -> Option<Track> {
        let idx = self.current_index?;
        if !manual && self.repeat == RepeatMode::One {
            return self.current().cloned();
        }
        if idx + 1 < self.entries.len() {
            if self.priority_count > 0 {
                self.priority_count -= 1;
            }
            self.current_index = Some(idx + 1);
            self.current().cloned()
        } else if self.repeat == RepeatMode::All && !self.entries.is_empty() {
            if !self.original_order.is_empty() && !self.shuffle {
                self.entries.clone_from(&self.original_order);
            }
            self.priority_count = 0;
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
        } else if self.repeat == RepeatMode::All && !self.entries.is_empty() {
            self.current_index = Some(self.entries.len() - 1);
            self.priority_count = 0;
        }
        self.current().cloned()
    }
}
