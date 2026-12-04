mod downloads;
mod history;
mod library;
mod liked;
mod lyrics_cache;
mod migrations;
mod playlists;

use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use anyhow::{Result, anyhow};
use chrono::Utc;
use rusqlite::{Connection, Row};

use crate::domain::{ArtworkAspect, Track, TrackSourceKind};
use crate::storage::{AppPaths, LibraryExport};

#[derive(Clone)]
pub struct LibraryDb {
    pub(crate) conn: Arc<Mutex<Connection>>,
}

impl LibraryDb {
    pub fn open(paths: &AppPaths) -> Result<Self> {
        fs::create_dir_all(&paths.data_dir)?;
        Self::open_path(&paths.database_file())
    }

    pub fn open_path(db_path: &Path) -> Result<Self> {
        let conn = Connection::open(db_path)?;
        migrations::apply(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub(crate) fn lock_conn(&self) -> Result<MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| anyhow!("library database lock poisoned"))
    }

    pub fn export_library(&self) -> Result<LibraryExport> {
        let liked_tracks = self.get_liked_tracks()?;
        let saved_albums = self.get_saved_albums()?;
        let followed_artists = self.get_followed_artists()?;
        let mut playlists = Vec::new();
        for pl in self.list_playlists()? {
            if let Some(detail) = self.get_local_playlist_detail(pl.id)? {
                playlists.push(detail);
            }
        }
        Ok(LibraryExport {
            schema_version: 1,
            exported_at: Utc::now().to_rfc3339(),
            liked_tracks,
            playlists,
            saved_albums,
            followed_artists,
        })
    }

    pub fn import_library(&self, backup: &LibraryExport) -> Result<usize> {
        let mut conn = self.lock_conn()?;
        let tx = conn.transaction()?;
        let now = Utc::now().to_rfc3339();
        let mut imported_tracks = 0usize;

        for track in &backup.liked_tracks {
            let affected = tx.execute(
                "INSERT OR IGNORE INTO liked_tracks
                 (track_id, title, artist, artist_id, album, album_id, duration_secs,
                  thumbnail_url, explicit, source_kind, artwork_aspect, liked_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                rusqlite::params![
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
                    &now,
                ],
            )?;
            if affected > 0 {
                imported_tracks += 1;
            }
        }
        for album in &backup.saved_albums {
            tx.execute(
                "INSERT OR IGNORE INTO saved_albums
                 (browse_id, title, artist, artist_id, year, album_type, thumbnail_url, saved_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                rusqlite::params![
                    album.browse_id,
                    album.title,
                    album.artist,
                    album.artist_id,
                    album.year,
                    album.album_type,
                    album.thumbnail_url,
                    &now,
                ],
            )?;
        }
        for artist in &backup.followed_artists {
            tx.execute(
                "INSERT OR IGNORE INTO followed_artists
                 (browse_id, name, subscribers, thumbnail_url, followed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![
                    artist.browse_id,
                    artist.name,
                    artist.subscribers,
                    artist.thumbnail_url,
                    &now,
                ],
            )?;
        }
        imported_tracks += import_playlists_tx(&tx, &backup.playlists, &now)?;

        tx.commit()?;
        Ok(imported_tracks)
    }
}

fn import_playlists_tx(
    tx: &rusqlite::Transaction<'_>,
    playlists: &[crate::domain::PlaylistDetail],
    now: &str,
) -> Result<usize> {
    let mut count = 0usize;
    for pl in playlists {
        let title = pl.title.trim();
        if title.is_empty() {
            continue;
        }
        let desc = pl.description.as_deref().unwrap_or("").trim();
        tx.execute(
            "INSERT INTO playlists (name, description, created_at) VALUES (?1, ?2, ?3)",
            rusqlite::params![title, desc, now],
        )?;
        let pid = tx.last_insert_rowid();
        for (pos, track) in pl.tracks.iter().enumerate() {
            let affected = tx.execute(
                "INSERT OR IGNORE INTO playlist_tracks
                 (playlist_id, track_id, title, artist, artist_id, album, album_id, duration_secs,
                  thumbnail_url, explicit, source_kind, artwork_aspect, position, added_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                rusqlite::params![
                    pid,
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
                    (pos + 1) as i64,
                    now,
                ],
            )?;
            if affected > 0 {
                count += 1;
            }
        }
    }
    Ok(count)
}

pub(crate) fn row_to_track(row: &Row<'_>) -> rusqlite::Result<Track> {
    let source_raw: String = row.get(9).unwrap_or_else(|_| "audio_track".to_string());
    let aspect_raw: String = row.get(10).unwrap_or_else(|_| "square".to_string());
    Ok(Track {
        id: row.get(0)?,
        title: row.get(1)?,
        artist: row.get(2)?,
        artist_id: row.get(3)?,
        album: row.get(4)?,
        album_id: row.get(5)?,
        duration_secs: row.get::<_, i64>(6)?.max(0) as u64,
        play_count: None,
        thumbnail_url: row.get(7)?,
        explicit: row.get::<_, i64>(8)? != 0,
        source_kind: if source_raw == "video" {
            TrackSourceKind::Video
        } else {
            TrackSourceKind::AudioTrack
        },
        artwork_aspect: if aspect_raw == "landscape" {
            ArtworkAspect::Landscape
        } else {
            ArtworkAspect::Square
        },
    })
}

pub(crate) const fn source_kind_str(kind: TrackSourceKind) -> &'static str {
    match kind {
        TrackSourceKind::AudioTrack => "audio_track",
        TrackSourceKind::Video => "video",
    }
}

pub(crate) const fn aspect_str(aspect: ArtworkAspect) -> &'static str {
    match aspect {
        ArtworkAspect::Square => "square",
        ArtworkAspect::Landscape => "landscape",
    }
}
