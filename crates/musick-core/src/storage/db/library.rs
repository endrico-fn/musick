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
                explicit: false,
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

    /// Multi-token local suggestions across recent searches, liked tracks, saved albums,
    /// and followed artists so reversed or partial queries (`"radiohead paranoid"`) match cleanly.
    pub fn local_suggestions(&self, query: &str, limit: usize) -> Result<Vec<SearchSuggestion>> {
        let conn = self.lock_conn()?;
        let trimmed = query.trim();
        let tokens: Vec<String> = trimmed
            .split_whitespace()
            .map(str::to_lowercase)
            .filter(|t| !t.is_empty())
            .collect();
        let mut out = Vec::new();

        let mut recent_stmt =
            conn.prepare("SELECT query FROM recent_searches ORDER BY searched_at DESC LIMIT 24")?;
        for q in recent_stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .filter_map(std::result::Result::ok)
        {
            if matches_all_tokens(&q, &tokens) {
                push_unique(&mut out, q, "Recent search", SuggestionSource::Recent);
                if out.len() >= limit.min(4) {
                    break;
                }
            }
        }

        if !tokens.is_empty() && out.len() < limit {
            collect_library_suggestions(&conn, &tokens, limit, &mut out)?;
        }

        out.truncate(limit);
        Ok(out)
    }
}

fn collect_library_suggestions(
    conn: &rusqlite::Connection,
    tokens: &[String],
    limit: usize,
    out: &mut Vec<SearchSuggestion>,
) -> Result<()> {
    let mut liked_stmt = conn.prepare(
        "SELECT title, artist, COALESCE(album, '') FROM liked_tracks
         ORDER BY liked_at DESC LIMIT 120",
    )?;
    for (title, artist, album) in liked_stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })?
        .filter_map(std::result::Result::ok)
    {
        if out.len() >= limit {
            return Ok(());
        }
        let haystack = format!("{artist} {title} {album}");
        if matches_all_tokens(&haystack, tokens) {
            push_unique(
                out,
                format!("{artist} {title}"),
                &format!("Liked · {artist}"),
                SuggestionSource::Library,
            );
        }
    }

    let mut album_stmt =
        conn.prepare("SELECT title, artist FROM saved_albums ORDER BY saved_at DESC LIMIT 80")?;
    for (title, artist) in album_stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .filter_map(std::result::Result::ok)
    {
        if out.len() >= limit {
            return Ok(());
        }
        let haystack = format!("{artist} {title}");
        if matches_all_tokens(&haystack, tokens) {
            push_unique(
                out,
                format!("{artist} {title}"),
                &format!("Album · {artist}"),
                SuggestionSource::Library,
            );
        }
    }

    let mut artist_stmt =
        conn.prepare("SELECT name FROM followed_artists ORDER BY followed_at DESC LIMIT 80")?;
    for name in artist_stmt
        .query_map([], |r| r.get::<_, String>(0))?
        .filter_map(std::result::Result::ok)
    {
        if out.len() >= limit {
            return Ok(());
        }
        if matches_all_tokens(&name, tokens) {
            push_unique(out, name, "Followed artist", SuggestionSource::Library);
        }
    }
    Ok(())
}

fn matches_all_tokens(haystack: &str, tokens: &[String]) -> bool {
    if tokens.is_empty() {
        return true;
    }
    let lower = haystack.to_lowercase();
    tokens.iter().all(|tok| lower.contains(tok.as_str()))
}

fn push_unique(
    out: &mut Vec<SearchSuggestion>,
    query: String,
    subtitle: &str,
    source: SuggestionSource,
) {
    if !out.iter().any(|s| s.query.eq_ignore_ascii_case(&query)) {
        out.push(SearchSuggestion {
            query,
            subtitle: Some(subtitle.to_string()),
            source,
        });
    }
}
