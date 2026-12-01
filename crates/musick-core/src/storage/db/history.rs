use anyhow::Result;
use chrono::Utc;
use rusqlite::params;

use crate::domain::Track;

use super::{LibraryDb, aspect_str, row_to_track, source_kind_str};

impl LibraryDb {
    pub fn record_play(&self, track: &Track) -> Result<()> {
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO play_history
             (track_id, title, artist, artist_id, album, album_id, duration_secs,
              thumbnail_url, explicit, source_kind, artwork_aspect, played_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                track.id,
                track.title,
                track.artist,
                track.artist_id,
                track.album,
                track.album_id,
                track.duration_secs as i64,
                track.thumbnail_url,
                i32::from(track.explicit),
                source_kind_str(track.source_kind),
                aspect_str(track.artwork_aspect),
                Utc::now().to_rfc3339(),
            ],
        )?;
        conn.execute(
            "DELETE FROM play_history
             WHERE id NOT IN (SELECT id FROM play_history ORDER BY id DESC LIMIT 300)",
            [],
        )?;
        Ok(())
    }

    pub fn get_recent_tracks(&self, limit: usize) -> Result<Vec<Track>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT track_id, title, artist, artist_id, album, album_id, duration_secs,
                    thumbnail_url, explicit, source_kind, artwork_aspect
             FROM play_history
             WHERE id IN (SELECT MAX(id) FROM play_history GROUP BY track_id)
             ORDER BY id DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], row_to_track)?;
        Ok(rows.filter_map(std::result::Result::ok).collect())
    }

    pub fn record_search(&self, query: &str) -> Result<()> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(());
        }
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT OR REPLACE INTO recent_searches (query, searched_at) VALUES (?1, ?2)",
            params![trimmed, Utc::now().to_rfc3339()],
        )?;
        conn.execute(
            "DELETE FROM recent_searches
             WHERE query NOT IN (
                SELECT query FROM recent_searches ORDER BY searched_at DESC LIMIT 24
             )",
            [],
        )?;
        Ok(())
    }

    pub fn clear_recent_searches(&self) -> Result<()> {
        let conn = self.lock_conn()?;
        conn.execute("DELETE FROM recent_searches", [])?;
        Ok(())
    }
}
