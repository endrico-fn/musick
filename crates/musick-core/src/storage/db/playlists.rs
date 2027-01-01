use anyhow::{Result, anyhow};
use chrono::Utc;
use rusqlite::{OptionalExtension, params};

use crate::domain::{LocalPlaylist, PlaylistDetail, Track};

use super::{LibraryDb, aspect_str, row_to_track, source_kind_str};

impl LibraryDb {
    pub fn create_playlist(&self, name: &str, description: &str) -> Result<i64> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("playlist name cannot be empty"));
        }
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO playlists (name, description, created_at) VALUES (?1, ?2, ?3)",
            params![trimmed, description.trim(), Utc::now().to_rfc3339()],
        )?;
        Ok(conn.last_insert_rowid())
    }

    pub fn rename_playlist(&self, playlist_id: i64, new_name: &str) -> Result<()> {
        let trimmed = new_name.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("playlist name cannot be empty"));
        }
        let conn = self.lock_conn()?;
        conn.execute(
            "UPDATE playlists SET name = ?1 WHERE id = ?2",
            params![trimmed, playlist_id],
        )?;
        Ok(())
    }

    pub fn update_playlist(
        &self,
        playlist_id: i64,
        new_name: &str,
        new_description: &str,
    ) -> Result<()> {
        let trimmed = new_name.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("playlist name cannot be empty"));
        }
        let conn = self.lock_conn()?;
        conn.execute(
            "UPDATE playlists SET name = ?1, description = ?2 WHERE id = ?3",
            params![trimmed, new_description.trim(), playlist_id],
        )?;
        Ok(())
    }

    pub fn delete_playlist(&self, playlist_id: i64) -> Result<()> {
        let conn = self.lock_conn()?;
        conn.execute("DELETE FROM playlists WHERE id = ?1", params![playlist_id])?;
        Ok(())
    }

    pub fn list_playlists(&self) -> Result<Vec<LocalPlaylist>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT p.id, p.name, p.description, p.created_at,
                    (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) as cnt,
                    (SELECT thumbnail_url FROM playlist_tracks pt
                     WHERE pt.playlist_id = p.id AND thumbnail_url IS NOT NULL
                     ORDER BY pt.position ASC LIMIT 1) as cover
             FROM playlists p ORDER BY p.created_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(LocalPlaylist {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                created_at: row.get(3)?,
                track_count: row.get::<_, i64>(4)?.max(0) as usize,
                cover_url: row.get(5)?,
            })
        })?;
        Ok(rows.filter_map(std::result::Result::ok).collect())
    }

    pub fn get_local_playlist_detail(&self, playlist_id: i64) -> Result<Option<PlaylistDetail>> {
        let conn = self.lock_conn()?;
        let meta: Option<(String, String)> = conn
            .query_row(
                "SELECT name, description FROM playlists WHERE id = ?1",
                params![playlist_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((name, description)) = meta else {
            return Ok(None);
        };

        let mut stmt = conn.prepare(
            "SELECT track_id, title, artist, artist_id, album, album_id, duration_secs,
                    thumbnail_url, explicit, source_kind, artwork_aspect
             FROM playlist_tracks WHERE playlist_id = ?1 ORDER BY position ASC, id ASC",
        )?;
        let tracks: Vec<Track> = stmt
            .query_map(params![playlist_id], row_to_track)?
            .filter_map(std::result::Result::ok)
            .collect();
        let cover = tracks.iter().find_map(|t| t.thumbnail_url.clone());

        Ok(Some(PlaylistDetail {
            id: format!("local:{playlist_id}"),
            title: name,
            author: Some("Local Library".to_string()),
            description: if description.is_empty() {
                None
            } else {
                Some(description)
            },
            thumbnail_url: cover,
            is_local: true,
            tracks,
        }))
    }

    pub fn add_track_to_playlist(&self, playlist_id: i64, track: &Track) -> Result<bool> {
        let conn = self.lock_conn()?;
        let next_pos: i64 = conn.query_row(
            "SELECT COALESCE(MAX(position), 0) + 1 FROM playlist_tracks WHERE playlist_id = ?1",
            params![playlist_id],
            |r| r.get(0),
        )?;
        let affected = conn.execute(
            "INSERT OR IGNORE INTO playlist_tracks
             (playlist_id, track_id, title, artist, artist_id, album, album_id, duration_secs,
              thumbnail_url, explicit, source_kind, artwork_aspect, position, added_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                playlist_id,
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
                next_pos,
                Utc::now().to_rfc3339(),
            ],
        )?;
        Ok(affected > 0)
    }

    pub fn add_tracks_to_playlist(&self, playlist_id: i64, tracks: &[Track]) -> Result<usize> {
        if tracks.is_empty() {
            return Ok(0);
        }
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction()?;
        let mut next_pos: i64 = tx.query_row(
            "SELECT COALESCE(MAX(position), 0) + 1 FROM playlist_tracks WHERE playlist_id = ?1",
            params![playlist_id],
            |r| r.get(0),
        )?;
        let now = Utc::now().to_rfc3339();
        let mut added = 0usize;
        {
            let mut stmt = tx.prepare(
                "INSERT OR IGNORE INTO playlist_tracks
                 (playlist_id, track_id, title, artist, artist_id, album, album_id, duration_secs,
                  thumbnail_url, explicit, source_kind, artwork_aspect, position, added_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            )?;
            for track in tracks {
                let affected = stmt.execute(params![
                    playlist_id,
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
                    next_pos,
                    &now,
                ])?;
                if affected > 0 {
                    next_pos += 1;
                    added += 1;
                }
            }
        }
        tx.commit()?;
        Ok(added)
    }

    pub fn remove_track_from_playlist(&self, playlist_id: i64, track_id: &str) -> Result<()> {
        let conn = self.lock_conn()?;
        conn.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ?1 AND track_id = ?2",
            params![playlist_id, track_id],
        )?;
        Ok(())
    }

    pub fn reorder_playlist_track(
        &self,
        playlist_id: i64,
        from_index: usize,
        to_index: usize,
    ) -> Result<()> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction()?;
        let mut rows: Vec<(i64, i64)> = {
            let mut stmt = tx.prepare(
                "SELECT id, position FROM playlist_tracks WHERE playlist_id = ?1 ORDER BY position ASC, id ASC",
            )?;
            stmt.query_map(params![playlist_id], |r| Ok((r.get(0)?, r.get(1)?)))?
                .filter_map(std::result::Result::ok)
                .collect()
        };

        if from_index >= rows.len() || to_index >= rows.len() || from_index == to_index {
            return Ok(());
        }
        let contiguous = rows
            .iter()
            .enumerate()
            .all(|(i, (_, pos))| *pos == i as i64);
        let item = rows.remove(from_index);
        rows.insert(to_index, item);

        let (start, end) = if contiguous {
            (from_index.min(to_index), from_index.max(to_index))
        } else {
            (0, rows.len() - 1)
        };
        {
            let mut stmt = tx.prepare("UPDATE playlist_tracks SET position = ?1 WHERE id = ?2")?;
            for (idx, (row_id, _)) in rows.iter().enumerate().take(end + 1).skip(start) {
                stmt.execute(params![idx as i64, row_id])?;
            }
        }
        tx.commit()?;
        Ok(())
    }
}
