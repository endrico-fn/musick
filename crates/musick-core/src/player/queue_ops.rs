use rand::seq::SliceRandom;

use crate::domain::Track;

use super::QueueManager;
use super::queue::QueueEntry;

impl QueueManager {
    pub(super) fn shuffle_keeping_current_and_priority(&mut self) {
        let Some(curr) = self.current_index else {
            return;
        };
        if self.entries.len() <= 1 {
            return;
        }
        self.clamp_priority();
        let prio_start = curr + 1;
        let prio_end = prio_start + self.priority_count;

        let mut priority: Vec<QueueEntry> = self.entries.drain(prio_start..prio_end).collect();
        let current = self.entries.remove(curr);

        let mut rng = rand::thread_rng();
        self.entries.shuffle(&mut rng);

        let mut rebuilt = Vec::with_capacity(1 + priority.len() + self.entries.len());
        rebuilt.push(current);
        rebuilt.append(&mut priority);
        rebuilt.append(&mut self.entries);
        self.entries = rebuilt;
        self.current_index = Some(0);
    }

    pub fn jump_to(&mut self, index: usize) -> Option<Track> {
        if index >= self.entries.len() {
            return None;
        }
        if let Some(curr) = self.current_index {
            let prio_start = curr + 1;
            let prio_end = prio_start + self.priority_count;
            if index >= prio_start && index < prio_end {
                self.priority_count = prio_end.saturating_sub(index + 1);
            } else if index >= prio_end {
                self.priority_count = 0;
            }
        }
        self.current_index = Some(index);
        self.clamp_priority();
        Some(self.entries[index].track.clone())
    }

    pub fn toggle_shuffle(&mut self) -> bool {
        self.shuffle = !self.shuffle;
        let current_uid = self
            .current_index
            .and_then(|i| self.entries.get(i))
            .map(|e| e.uid);

        if self.shuffle {
            self.shuffle_keeping_current_and_priority();
        } else if !self.original_order.is_empty() {
            let saved_prio: Vec<QueueEntry> = if let Some(curr) = self.current_index {
                let start = (curr + 1).min(self.entries.len());
                let end = (start + self.priority_count).min(self.entries.len());
                self.entries[start..end].to_vec()
            } else {
                Vec::new()
            };
            self.entries.clone_from(&self.original_order);
            self.current_index = current_uid
                .and_then(|uid| self.entries.iter().position(|e| e.uid == uid))
                .or_else(|| (!self.entries.is_empty()).then_some(0));
            if let Some(curr) = self.current_index
                && !saved_prio.is_empty()
            {
                let insert_at = (curr + 1).min(self.entries.len());
                self.priority_count = saved_prio.len();
                self.entries.splice(insert_at..insert_at, saved_prio);
            } else {
                self.priority_count = 0;
            }
        }

        self.shuffle
    }

    pub fn remove_at(&mut self, index: usize) -> bool {
        if index >= self.entries.len() {
            return false;
        }
        let removed_was_current = self.current_index == Some(index);
        if let Some(curr) = self.current_index {
            let prio_start = curr + 1;
            let prio_end = prio_start + self.priority_count;
            if (index >= prio_start && index < prio_end)
                || (removed_was_current && self.priority_count > 0)
            {
                self.priority_count -= 1;
            }
        }
        let removed = self.entries.remove(index);
        self.original_order.retain(|e| e.uid != removed.uid);
        self.current_index = self.current_index.and_then(|curr| match curr.cmp(&index) {
            std::cmp::Ordering::Greater => Some(curr - 1),
            std::cmp::Ordering::Equal => {
                (!self.entries.is_empty()).then(|| curr.min(self.entries.len() - 1))
            }
            std::cmp::Ordering::Less => Some(curr),
        });
        self.clamp_priority();
        removed_was_current
    }

    pub fn move_item(&mut self, from: usize, to: usize) {
        if from >= self.entries.len() || to >= self.entries.len() || from == to {
            return;
        }
        let item = self.entries.remove(from);
        self.entries.insert(to, item);
        if !self.shuffle && self.priority_count == 0 {
            self.original_order.clone_from(&self.entries);
        }
        self.current_index = self.current_index.map(|curr| match curr {
            c if c == from => to,
            c if from < c && to >= c => c - 1,
            c if from > c && to <= c => c + 1,
            c => c,
        });
        self.clamp_priority();
    }

    pub fn clear_priority_queue(&mut self) {
        let Some(curr) = self.current_index else {
            self.priority_count = 0;
            return;
        };
        self.clamp_priority();
        if self.priority_count == 0 {
            return;
        }
        let start = curr + 1;
        let end = start + self.priority_count;
        self.entries.drain(start..end);
        self.priority_count = 0;
    }

    pub fn clear_up_next(&mut self) {
        let Some(curr) = self.current_index else {
            self.clear();
            return;
        };
        if curr + 1 >= self.entries.len() {
            self.priority_count = 0;
            return;
        }
        let removed_uids: Vec<u64> = self.entries.drain((curr + 1)..).map(|e| e.uid).collect();
        self.original_order
            .retain(|e| !removed_uids.contains(&e.uid));
        self.priority_count = 0;
    }

    pub fn clear(&mut self) {
        self.entries.clear();
        self.original_order.clear();
        self.current_index = None;
        self.priority_count = 0;
        self.context_label = None;
    }
}

#[cfg(test)]
mod tests {
    use crate::domain::{ArtworkAspect, Track, TrackSourceKind};
    use crate::player::QueueManager;

    fn mk(id: &str) -> Track {
        Track {
            id: id.to_string(),
            title: id.to_string(),
            artist: "Artist".to_string(),
            artist_id: None,
            album: None,
            album_id: None,
            duration_secs: 180,
            play_count: None,
            thumbnail_url: None,
            explicit: false,
            source_kind: TrackSourceKind::AudioTrack,
            artwork_aspect: ArtworkAspect::Square,
        }
    }

    #[test]
    fn priority_queue_plays_before_remaining_album_tracks_and_survives_shuffle() {
        let mut q = QueueManager::default();
        q.set_queue_and_play(vec![mk("a1"), mk("a2"), mk("a3"), mk("a4")], 0);
        q.enqueue_priority_many(vec![mk("u1"), mk("u2")]);
        q.insert_next(mk("u0"));

        let snap = q.snapshot();
        assert_eq!(snap.priority_count, 3);
        let ids: Vec<String> = snap.tracks.iter().map(|t| t.id.clone()).collect();
        assert_eq!(ids, vec!["a1", "u0", "u1", "u2", "a2", "a3", "a4"]);

        assert!(q.toggle_shuffle());
        let shuf = q.snapshot();
        assert_eq!(shuf.priority_count, 3);
        assert_eq!(shuf.tracks[0].id, "a1");
        assert_eq!(shuf.tracks[1].id, "u0");
        assert_eq!(shuf.tracks[2].id, "u1");
        assert_eq!(shuf.tracks[3].id, "u2");

        assert_eq!(q.next_track(false).map(|t| t.id), Some("u0".to_string()));
        assert_eq!(q.snapshot().priority_count, 2);

        q.clear_priority_queue();
        assert_eq!(q.snapshot().priority_count, 0);
        assert_eq!(q.tracks().len(), 5);
    }
}
