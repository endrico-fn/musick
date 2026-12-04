use anyhow::Result;
use chrono::Utc;
use rusqlite::{OptionalExtension, params};

use crate::domain::{DownloadedTrack, Track};

use super::{LibraryDb, aspect_str, row_to_track, source_kind_str};

impl LibraryDb {
    pub fn put_download(
        &self,
        track: &Track,
        file_path: &str,
        codec: Option<&str>,
        bitrate_kbps: Option<u32>,
        size_bytes: u64,
    ) -> Result<()> {
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT OR REPLACE INTO downloads
             (track_id, title, artist, artist_id, album, album_id, duration_secs,
              thumbnail_url, explicit, source_kind, artwork_aspect, file_path,
              codec, bitrate_kbps, size_bytes, downloaded_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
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
                file_path,
                codec,
                bitrate_kbps.map(i64::from),
                size_bytes as i64,
                Utc::now().to_rfc3339(),
            ],
        )?;
        Ok(())
    }

    pub fn get_download(&self, track_id: &str) -> Result<Option<DownloadedTrack>> {
        let conn = self.lock_conn()?;
        conn.query_row(
            "SELECT track_id, title, artist, artist_id, album, album_id, duration_secs,
                    thumbnail_url, explicit, source_kind, artwork_aspect, file_path,
                    codec, bitrate_kbps, size_bytes, downloaded_at
             FROM downloads WHERE track_id = ?1",
            params![track_id],
            row_to_downloaded,
        )
        .optional()
        .map_err(Into::into)
    }

    pub fn list_downloads(&self) -> Result<Vec<DownloadedTrack>> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT track_id, title, artist, artist_id, album, album_id, duration_secs,
                    thumbnail_url, explicit, source_kind, artwork_aspect, file_path,
                    codec, bitrate_kbps, size_bytes, downloaded_at
             FROM downloads ORDER BY downloaded_at DESC",
        )?;
        let rows = stmt.query_map([], row_to_downloaded)?;
        Ok(rows.filter_map(std::result::Result::ok).collect())
    }

    pub fn delete_download(&self, track_id: &str) -> Result<Option<String>> {
        let conn = self.lock_conn()?;
        let existing: Option<String> = conn
            .query_row(
                "SELECT file_path FROM downloads WHERE track_id = ?1",
                params![track_id],
                |r| r.get(0),
            )
            .optional()?;
        conn.execute(
            "DELETE FROM downloads WHERE track_id = ?1",
            params![track_id],
        )?;
        Ok(existing)
    }

    pub fn clear_downloads(&self) -> Result<Vec<String>> {
        let conn = self.lock_conn()?;
        let paths: Vec<String> = {
            let mut stmt = conn.prepare("SELECT file_path FROM downloads")?;
            stmt.query_map([], |r| r.get(0))?
                .filter_map(std::result::Result::ok)
                .collect()
        };
        conn.execute("DELETE FROM downloads", [])?;
        Ok(paths)
    }
}

fn row_to_downloaded(row: &rusqlite::Row<'_>) -> rusqlite::Result<DownloadedTrack> {
    let track = row_to_track(row)?;
    Ok(DownloadedTrack {
        track,
        file_path: row.get(11)?,
        codec: row.get(12)?,
        bitrate_kbps: row
            .get::<_, Option<i64>>(13)?
            .and_then(|v| u32::try_from(v).ok()),
        size_bytes: row.get::<_, i64>(14)?.max(0) as u64,
        downloaded_at: row.get(15)?,
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use crate::domain::{ArtworkAspect, Track, TrackSourceKind};
    use crate::storage::LibraryDb;

    #[test]
    fn downloads_table_roundtrip_and_cleanup() {
        let Ok(db) = LibraryDb::open_path(Path::new(":memory:")) else {
            panic!("failed to open memory db");
        };
        let track = Track {
            id: "dl_trk_1".to_string(),
            title: "Nude".to_string(),
            artist: "Radiohead".to_string(),
            artist_id: None,
            album: Some("In Rainbows".to_string()),
            album_id: None,
            duration_secs: 255,
            play_count: None,
            thumbnail_url: None,
            explicit: false,
            source_kind: TrackSourceKind::AudioTrack,
            artwork_aspect: ArtworkAspect::Square,
        };
        assert!(
            db.put_download(
                &track,
                "/tmp/dl_trk_1.opus",
                Some("OPUS"),
                Some(160),
                4_200_000,
            )
            .is_ok()
        );
        let found = db.get_download("dl_trk_1").ok().flatten();
        assert_eq!(found.as_ref().map(|d| d.size_bytes), Some(4_200_000));
        assert_eq!(db.list_downloads().ok().map(|v| v.len()), Some(1));

        let removed = db.delete_download("dl_trk_1").ok().flatten();
        assert_eq!(removed.as_deref(), Some("/tmp/dl_trk_1.opus"));
        assert!(db.get_download("dl_trk_1").ok().flatten().is_none());
    }
}
