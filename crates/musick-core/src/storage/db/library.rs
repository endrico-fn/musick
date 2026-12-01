use anyhow::Result;
use chrono::Utc;
use rusqlite::{OptionalExtension, params};

use crate::domain::{AlbumSummary, ArtistSummary, SearchSuggestion, SuggestionSource};

use super::LibraryDb;

impl LibraryDb {
    pub fn is_album_saved(&self, browse_id: &str) -> bool {
        let Ok(conn) = self.lock_conn() else {
            return false;
        };
        conn.query_row(
            "SELECT 1 FROM saved_albums WHERE browse_id = ?1",
            params![browse_id],
            |_| Ok(()),
        )
        .optional()
        .unwrap_or(None)
        .is_some()
    }

    pub fn toggle_save_album(&self, album: &AlbumSummary) -> Result<bool> {
        let conn = self.lock_conn()?;
        let exists = conn
            .query_row(
                "SELECT 1 FROM saved_albums WHERE browse_id = ?1",
                params![album.browse_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if exists {
            conn.execute(
                "DELETE FROM saved_albums WHERE browse_id = ?1",
                params![album.browse_id],
            )?;
            Ok(false)
        } else {
            conn.execute(
                "INSERT OR REPLACE INTO saved_albums
                 (browse_id, title, artist, artist_id, year, album_type, thumbnail_url, saved_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    album.browse_id,
                    album.title,
                    album.artist,
                    album.artist_id,
                    album.year,
                    album.album_type,
                    album.thumbnail_url,
                    Utc::now().to_rfc3339(),
                ],
            )?;
            Ok(true)
        }
    }

    pub fn get_saved_albums(&self) -> Result<Vec<AlbumSummary>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT browse_id, title, artist, artist_id, year, album_type, thumbnail_url
             FROM saved_albums ORDER BY saved_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(AlbumSummary {
                browse_id: row.get(0)?,
                title: row.get(1)?,
                artist: row.get(2)?,
                artist_id: row.get(3)?,
                year: row.get(4)?,
                album_type: row.get(5)?,
                thumbnail_url: row.get(6)?,
            })
        })?;
        Ok(rows.filter_map(std::result::Result::ok).collect())
    }

    pub fn is_artist_followed(&self, browse_id: &str) -> bool {
        let Ok(conn) = self.lock_conn() else {
            return false;
        };
        conn.query_row(
            "SELECT 1 FROM followed_artists WHERE browse_id = ?1",
            params![browse_id],
            |_| Ok(()),
        )
        .optional()
        .unwrap_or(None)
        .is_some()
    }

    pub fn toggle_follow_artist(&self, artist: &ArtistSummary) -> Result<bool> {
        let conn = self.lock_conn()?;
        let exists = conn
            .query_row(
                "SELECT 1 FROM followed_artists WHERE browse_id = ?1",
                params![artist.browse_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if exists {
            conn.execute(
                "DELETE FROM followed_artists WHERE browse_id = ?1",
                params![artist.browse_id],
            )?;
            Ok(false)
        } else {
            conn.execute(
                "INSERT OR REPLACE INTO followed_artists
                 (browse_id, name, subscribers, thumbnail_url, followed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    artist.browse_id,
                    artist.name,
                    artist.subscribers,
                    artist.thumbnail_url,
                    Utc::now().to_rfc3339(),
                ],
            )?;
            Ok(true)
        }
    }

    pub fn get_followed_artists(&self) -> Result<Vec<ArtistSummary>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT browse_id, name, subscribers, thumbnail_url
             FROM followed_artists ORDER BY followed_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(ArtistSummary {
                browse_id: row.get(0)?,
                name: row.get(1)?,
                subscribers: row.get(2)?,
                thumbnail_url: row.get(3)?,
            })
        })?;
        Ok(rows.filter_map(std::result::Result::ok).collect())
    }

    pub fn local_suggestions(&self, query: &str, limit: usize) -> Result<Vec<SearchSuggestion>> {
        let conn = self.lock_conn()?;
        let trimmed = query.trim();
        let pattern = format!("%{trimmed}%");
        let mut out = Vec::new();

        let mut recent_stmt = conn.prepare(
            "SELECT query FROM recent_searches
             WHERE (?1 = '' OR query LIKE ?2)
             ORDER BY searched_at DESC LIMIT 4",
        )?;
        for q in recent_stmt
            .query_map(params![trimmed, pattern], |r| r.get::<_, String>(0))?
            .filter_map(std::result::Result::ok)
        {
            out.push(SearchSuggestion {
                query: q,
                subtitle: Some("Recent search".to_string()),
                source: SuggestionSource::Recent,
            });
        }

        if !trimmed.is_empty() && out.len() < limit {
            let mut liked_stmt = conn.prepare(
                "SELECT title, artist FROM liked_tracks
                 WHERE title LIKE ?1 OR artist LIKE ?1
                 ORDER BY liked_at DESC LIMIT 3",
            )?;
            for (title, artist) in liked_stmt
                .query_map(params![pattern], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })?
                .filter_map(std::result::Result::ok)
            {
                if !out.iter().any(|s| s.query.eq_ignore_ascii_case(&title)) {
                    out.push(SearchSuggestion {
                        query: format!("{artist} {title}"),
                        subtitle: Some(format!("Liked · {artist}")),
                        source: SuggestionSource::Library,
                    });
                }
            }
        }

        out.truncate(limit);
        Ok(out)
    }
}
