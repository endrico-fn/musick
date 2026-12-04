use anyhow::Result;
use chrono::Utc;
use rusqlite::{OptionalExtension, params};

use crate::domain::Track;

use super::{LibraryDb, aspect_str, row_to_track, source_kind_str};

impl LibraryDb {
    pub fn is_liked(&self, track_id: &str) -> bool {
        let Ok(conn) = self.lock_conn() else {
            return false;
        };
        conn.query_row(
            "SELECT 1 FROM liked_tracks WHERE track_id = ?1",
            params![track_id],
            |_| Ok(()),
        )
        .optional()
        .unwrap_or(None)
        .is_some()
    }

    pub fn toggle_like(&self, track: &Track) -> Result<bool> {
        let conn = self.lock_conn()?;
        let exists = conn
            .query_row(
                "SELECT 1 FROM liked_tracks WHERE track_id = ?1",
                params![track.id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();

        if exists {
            conn.execute(
                "DELETE FROM liked_tracks WHERE track_id = ?1",
                params![track.id],
            )?;
            Ok(false)
        } else {
            conn.execute(
                "INSERT OR REPLACE INTO liked_tracks
                 (track_id, title, artist, artist_id, album, album_id, duration_secs,
                  thumbnail_url, explicit, source_kind, artwork_aspect, liked_at)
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
            Ok(true)
        }
    }

    pub fn get_liked_tracks(&self) -> Result<Vec<Track>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT track_id, title, artist, artist_id, album, album_id, duration_secs,
                    thumbnail_url, explicit, source_kind, artwork_aspect
             FROM liked_tracks ORDER BY liked_at DESC",
        )?;
        let rows = stmt.query_map([], row_to_track)?;
        Ok(rows.filter_map(std::result::Result::ok).collect())
    }
}
