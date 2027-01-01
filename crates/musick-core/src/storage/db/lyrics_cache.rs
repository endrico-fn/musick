use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use rusqlite::params;

use crate::domain::{Lyrics, TranslatedLyrics};

use super::LibraryDb;

const LYRICS_TTL_DAYS: i64 = 14;
const TRANSLATION_TTL_DAYS: i64 = 30;
const MAX_CACHED_LYRICS_ROWS: i64 = 1000;
const MAX_CACHED_TRANSLATION_ROWS: i64 = 1000;

/// Bump when the lyrics payload gains new parsed data (e.g. LRCLIB word sync)
/// so old line-level rows are re-fetched immediately instead of after the TTL.
const CACHE_KEY_VERSION: &str = "v3";

fn cache_key(track_id: &str) -> String {
    format!("{CACHE_KEY_VERSION}:{track_id}")
}

impl LibraryDb {
    pub fn get_cached_lyrics(&self, track_id: &str) -> Result<Option<Lyrics>> {
        let key = cache_key(track_id);
        let conn = self.lock_conn()?;
        let row_opt: Option<(String, String)> = {
            let mut stmt = conn
                .prepare("SELECT payload_json, cached_at FROM lyrics_cache WHERE track_id = ?1")?;
            let mut rows = stmt.query(params![key])?;
            if let Some(row) = rows.next()? {
                Some((row.get(0)?, row.get(1)?))
            } else {
                None
            }
        };

        let Some((raw, cached_at)) = row_opt else {
            return Ok(None);
        };
        if !is_fresh(&cached_at, LYRICS_TTL_DAYS) {
            let _ = conn.execute("DELETE FROM lyrics_cache WHERE track_id = ?1", params![key]);
            return Ok(None);
        }
        Ok(serde_json::from_str::<Lyrics>(&raw).ok())
    }

    pub fn put_cached_lyrics(&self, lyrics: &Lyrics) -> Result<()> {
        let json = serde_json::to_string(lyrics)?;
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT OR REPLACE INTO lyrics_cache (track_id, payload_json, cached_at)
             VALUES (?1, ?2, ?3)",
            params![cache_key(&lyrics.track_id), json, Utc::now().to_rfc3339()],
        )?;
        Ok(())
    }

    pub fn get_cached_translation(
        &self,
        track_id: &str,
        target_lang: &str,
    ) -> Result<Option<TranslatedLyrics>> {
        let conn = self.lock_conn()?;
        let row_opt: Option<(String, String)> = {
            let mut stmt = conn.prepare(
                "SELECT payload_json, cached_at FROM translation_cache WHERE track_id = ?1 AND target_lang = ?2",
            )?;
            let mut rows = stmt.query(params![track_id, target_lang])?;
            if let Some(row) = rows.next()? {
                Some((row.get(0)?, row.get(1)?))
            } else {
                None
            }
        };

        let Some((raw, cached_at)) = row_opt else {
            return Ok(None);
        };
        if !is_fresh(&cached_at, TRANSLATION_TTL_DAYS) {
            let _ = conn.execute(
                "DELETE FROM translation_cache WHERE track_id = ?1 AND target_lang = ?2",
                params![track_id, target_lang],
            );
            return Ok(None);
        }
        Ok(serde_json::from_str::<TranslatedLyrics>(&raw).ok())
    }

    pub fn put_cached_translation(&self, translated: &TranslatedLyrics) -> Result<()> {
        let json = serde_json::to_string(translated)?;
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT OR REPLACE INTO translation_cache (track_id, target_lang, payload_json, cached_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                translated.track_id,
                translated.target_lang,
                json,
                Utc::now().to_rfc3339()
            ],
        )?;
        Ok(())
    }

    pub fn clear_lyrics_caches(&self) -> Result<()> {
        let conn = self.lock_conn()?;
        conn.execute_batch("DELETE FROM lyrics_cache; DELETE FROM translation_cache;")?;
        Ok(())
    }

    /// Removes expired rows and enforces bounded retention on `lyrics_cache` and `translation_cache`.
    pub fn prune_expired_caches(&self) -> Result<()> {
        let conn = self.lock_conn()?;
        let lyrics_cutoff = (Utc::now() - Duration::days(LYRICS_TTL_DAYS)).to_rfc3339();
        let tr_cutoff = (Utc::now() - Duration::days(TRANSLATION_TTL_DAYS)).to_rfc3339();
        conn.execute(
            "DELETE FROM lyrics_cache WHERE cached_at < ?1",
            params![lyrics_cutoff],
        )?;
        conn.execute(
            "DELETE FROM translation_cache WHERE cached_at < ?1",
            params![tr_cutoff],
        )?;
        conn.execute(
            "DELETE FROM lyrics_cache WHERE rowid NOT IN (
                SELECT rowid FROM lyrics_cache ORDER BY cached_at DESC LIMIT ?1
            )",
            params![MAX_CACHED_LYRICS_ROWS],
        )?;
        conn.execute(
            "DELETE FROM translation_cache WHERE rowid NOT IN (
                SELECT rowid FROM translation_cache ORDER BY cached_at DESC LIMIT ?1
            )",
            params![MAX_CACHED_TRANSLATION_ROWS],
        )?;
        Ok(())
    }

    /// Returns total serialized byte payload stored inside `SQLite` lyrics & translation caches.
    pub fn cache_usage_bytes(&self) -> u64 {
        let Ok(conn) = self.lock_conn() else {
            return 0;
        };
        let lyrics_bytes: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(LENGTH(CAST(payload_json AS BLOB))), 0) FROM lyrics_cache",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let tr_bytes: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(LENGTH(CAST(payload_json AS BLOB))), 0) FROM translation_cache",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        lyrics_bytes.max(0) as u64 + tr_bytes.max(0) as u64
    }

    pub fn checkpoint_wal(&self) {
        if let Ok(conn) = self.lock_conn() {
            let _ = conn.execute_batch("PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);");
        }
    }
}

fn is_fresh(rfc3339: &str, ttl_days: i64) -> bool {
    DateTime::parse_from_rfc3339(rfc3339).is_ok_and(|ts| {
        Utc::now().signed_duration_since(ts.with_timezone(&Utc)) < Duration::days(ttl_days)
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use chrono::{Duration, Utc};
    use rusqlite::params;

    use crate::domain::{LyricLine, Lyrics, TranslatedLyrics};
    use crate::storage::LibraryDb;

    #[test]
    fn lyrics_and_translation_sqlite_cache_roundtrip_and_ttl() {
        let Ok(db) = LibraryDb::open_path(Path::new(":memory:")) else {
            panic!("failed to open in-memory db");
        };
        let lyrics = Lyrics {
            track_id: "trk1".to_string(),
            track_name: "Stop The Wedding!".to_string(),
            artist_name: "Ashe".to_string(),
            synced: vec![LyricLine {
                time_ms: 1000,
                text: "I found a love".to_string(),
                words: Vec::new(),
                end_ms: None,
            }],
            plain: None,
            instrumental: false,
            source: "LRCLIB".to_string(),
        };
        assert!(db.put_cached_lyrics(&lyrics).is_ok());
        assert!(db.cache_usage_bytes() > 0);
        let loaded = db.get_cached_lyrics("trk1").ok().flatten();
        assert_eq!(
            loaded.map(|l| l.track_name),
            Some("Stop The Wedding!".to_string())
        );

        let expired = (Utc::now() - Duration::days(30)).to_rfc3339();
        if let Ok(conn) = db.lock_conn() {
            assert!(
                conn.execute(
                    "UPDATE lyrics_cache SET cached_at = ?1 WHERE track_id = ?2",
                    params![expired, super::cache_key("trk1")],
                )
                .is_ok()
            );
        }
        assert!(db.get_cached_lyrics("trk1").ok().flatten().is_none());

        let tr = TranslatedLyrics {
            track_id: "trk1".to_string(),
            target_lang: "en".to_string(),
            detected_source_lang: Some("ja".to_string()),
            synced_lines: vec!["I found a love".to_string()],
            plain_lines: Vec::new(),
        };
        assert!(db.put_cached_translation(&tr).is_ok());
        let loaded_tr = db.get_cached_translation("trk1", "en").ok().flatten();
        assert_eq!(
            loaded_tr.map(|t| t.synced_lines),
            Some(vec!["I found a love".to_string()])
        );

        assert!(db.clear_lyrics_caches().is_ok());
        assert_eq!(db.cache_usage_bytes(), 0);
        assert!(
            db.get_cached_translation("trk1", "en")
                .ok()
                .flatten()
                .is_none()
        );
    }
}
