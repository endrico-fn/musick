mod history;
mod library;
mod liked;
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
        let mut imported_tracks = 0usize;
        for track in &backup.liked_tracks {
            if !self.is_liked(&track.id) && self.toggle_like(track)? {
                imported_tracks += 1;
            }
        }
        for album in &backup.saved_albums {
            if !self.is_album_saved(&album.browse_id) {
                let _ = self.toggle_save_album(album)?;
            }
        }
        for artist in &backup.followed_artists {
            if !self.is_artist_followed(&artist.browse_id) {
                let _ = self.toggle_follow_artist(artist)?;
            }
        }
        for pl in &backup.playlists {
            let desc = pl.description.as_deref().unwrap_or("");
            let pid = self.create_playlist(&pl.title, desc)?;
            for track in &pl.tracks {
                if self.add_track_to_playlist(pid, track)? {
                    imported_tracks += 1;
                }
            }
        }
        Ok(imported_tracks)
    }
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
