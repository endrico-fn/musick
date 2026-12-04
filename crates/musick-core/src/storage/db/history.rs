use anyhow::Result;
use chrono::Utc;
use rusqlite::params;

use crate::domain::Track;

use super::{LibraryDb, aspect_str, row_to_track, source_kind_str};

type KnownTrackMeta = (Option<String>, Option<String>, Option<String>, u64);

impl LibraryDb {
    pub fn record_play(&self, track: &Track) -> Result<()> {
        let conn = self.lock_conn()?;
        // Coalesce missing album/artist/duration from any richer local record for this track.
        let mut enriched = track.clone();
        if enriched.album.is_none() || enriched.duration_secs == 0 || enriched.artist_id.is_none() {
            let known = lookup_known_track_meta(&conn, &enriched.id);
            if enriched.artist_id.is_none() {
                enriched.artist_id = known.0;
            }
            if enriched.album.is_none() {
                enriched.album = known.1;
            }
            if enriched.album_id.is_none() {
                enriched.album_id = known.2;
            }
            if enriched.duration_secs == 0 && known.3 > 0 {
                enriched.duration_secs = known.3;
            }
        }

        conn.execute(
            "INSERT INTO play_history
             (track_id, title, artist, artist_id, album, album_id, duration_secs,
              thumbnail_url, explicit, source_kind, artwork_aspect, played_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                enriched.id,
                enriched.title,
                enriched.artist,
                enriched.artist_id,
                enriched.album,
                enriched.album_id,
                enriched.duration_secs as i64,
                enriched.thumbnail_url,
                i32::from(enriched.explicit),
                source_kind_str(enriched.source_kind),
                aspect_str(enriched.artwork_aspect),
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

    /// Backfills missing duration, album, or artist link metadata across `play_history`,
    /// `liked_tracks`, and `playlist_tracks` once `libmpv` or catalog enrichment resolves them.
    pub fn backfill_track_metadata(
        &self,
        track_id: &str,
        duration_secs: Option<u64>,
        album: Option<&str>,
        album_id: Option<&str>,
        artist_id: Option<&str>,
    ) -> Result<()> {
        let conn = self.lock_conn()?;
        let dur_i64 = duration_secs.filter(|&d| d > 0).map(|d| d as i64);
        let clean_album = album.map(str::trim).filter(|s| !s.is_empty());
        let clean_album_id = album_id.map(str::trim).filter(|s| !s.is_empty());
        let clean_artist_id = artist_id.map(str::trim).filter(|s| !s.is_empty());

        if dur_i64.is_none()
            && clean_album.is_none()
            && clean_album_id.is_none()
            && clean_artist_id.is_none()
        {
            return Ok(());
        }

        for table in ["play_history", "liked_tracks", "playlist_tracks"] {
            let sql = format!(
                "UPDATE {table}
                 SET duration_secs = CASE WHEN duration_secs <= 0 AND ?2 IS NOT NULL THEN ?2 ELSE duration_secs END,
                     album = COALESCE(album, ?3),
                     album_id = COALESCE(album_id, ?4),
                     artist_id = COALESCE(artist_id, ?5)
                 WHERE track_id = ?1"
            );
            conn.execute(
                &sql,
                params![
                    track_id,
                    dur_i64,
                    clean_album,
                    clean_album_id,
                    clean_artist_id
                ],
            )?;
        }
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

fn lookup_known_track_meta(conn: &rusqlite::Connection, track_id: &str) -> KnownTrackMeta {
    let mut artist_id: Option<String> = None;
    let mut album: Option<String> = None;
    let mut album_id: Option<String> = None;
    let mut duration_secs = 0u64;

    for sql in [
        "SELECT artist_id, album, album_id, duration_secs FROM liked_tracks WHERE track_id = ?1 LIMIT 1",
        "SELECT artist_id, album, album_id, duration_secs FROM playlist_tracks WHERE track_id = ?1 LIMIT 1",
        "SELECT artist_id, album, album_id, duration_secs FROM play_history WHERE track_id = ?1 AND (album IS NOT NULL OR duration_secs > 0) ORDER BY id DESC LIMIT 1",
    ] {
        let row = conn.query_row(sql, params![track_id], |r| {
            Ok((
                r.get::<_, Option<String>>(0)?,
                r.get::<_, Option<String>>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, i64>(3)?.max(0) as u64,
            ))
        });
        if let Ok((arid, al, alid, dur)) = row {
            if artist_id.is_none() {
                artist_id = arid;
            }
            if album.is_none() {
                album = al;
            }
            if album_id.is_none() {
                album_id = alid;
            }
            if duration_secs == 0 && dur > 0 {
                duration_secs = dur;
            }
        }
    }

    (artist_id, album, album_id, duration_secs)
}
