use crate::domain::Track;

use super::QueueManager;

impl QueueManager {
    /// Backfills missing duration, album, or artist link metadata on matching tracks
    /// in both the active queue and original unshuffled order. Returns `true` if mutated.
    pub fn backfill_track_metadata(
        &mut self,
        track_id: &str,
        duration_secs: Option<u64>,
        album: Option<&str>,
        album_id: Option<&str>,
        artist_id: Option<&str>,
    ) -> bool {
        let mut changed = false;
        for entry in self
            .entries
            .iter_mut()
            .chain(self.original_order.iter_mut())
        {
            if entry.track.id != track_id {
                continue;
            }
            if apply_track_backfill(&mut entry.track, duration_secs, album, album_id, artist_id) {
                changed = true;
            }
        }
        changed
    }
}

fn apply_track_backfill(
    track: &mut Track,
    duration_secs: Option<u64>,
    album: Option<&str>,
    album_id: Option<&str>,
    artist_id: Option<&str>,
) -> bool {
    let mut changed = false;
    if track.duration_secs == 0
        && let Some(dur) = duration_secs
        && dur > 0
    {
        track.duration_secs = dur;
        changed = true;
    }
    if track.album.is_none()
        && let Some(al) = album
        && !al.trim().is_empty()
    {
        track.album = Some(al.trim().to_string());
        changed = true;
    }
    if track.album_id.is_none()
        && let Some(aid) = album_id
        && !aid.trim().is_empty()
    {
        track.album_id = Some(aid.trim().to_string());
        changed = true;
    }
    if track.artist_id.is_none()
        && let Some(arid) = artist_id
        && !arid.trim().is_empty()
    {
        track.artist_id = Some(arid.trim().to_string());
        changed = true;
    }
    changed
}
