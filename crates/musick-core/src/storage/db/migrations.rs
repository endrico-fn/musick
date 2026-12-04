use anyhow::Result;
use rusqlite::Connection;

const SCHEMA_V1: &str = "
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -16000;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS liked_tracks (
    track_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artist_id TEXT,
    album TEXT,
    album_id TEXT,
    duration_secs INTEGER NOT NULL DEFAULT 0,
    thumbnail_url TEXT,
    explicit INTEGER NOT NULL DEFAULT 0,
    source_kind TEXT NOT NULL DEFAULT 'audio_track',
    artwork_aspect TEXT NOT NULL DEFAULT 'square',
    liked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    playlist_id INTEGER NOT NULL,
    track_id TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artist_id TEXT,
    album TEXT,
    album_id TEXT,
    duration_secs INTEGER NOT NULL DEFAULT 0,
    thumbnail_url TEXT,
    explicit INTEGER NOT NULL DEFAULT 0,
    source_kind TEXT NOT NULL DEFAULT 'audio_track',
    artwork_aspect TEXT NOT NULL DEFAULT 'square',
    position INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
    UNIQUE(playlist_id, track_id)
);

CREATE TABLE IF NOT EXISTS saved_albums (
    browse_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artist_id TEXT,
    year TEXT,
    album_type TEXT,
    thumbnail_url TEXT,
    saved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS followed_artists (
    browse_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subscribers TEXT,
    thumbnail_url TEXT,
    followed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artist_id TEXT,
    album TEXT,
    album_id TEXT,
    duration_secs INTEGER NOT NULL DEFAULT 0,
    thumbnail_url TEXT,
    explicit INTEGER NOT NULL DEFAULT 0,
    source_kind TEXT NOT NULL DEFAULT 'audio_track',
    artwork_aspect TEXT NOT NULL DEFAULT 'square',
    played_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recent_searches (
    query TEXT PRIMARY KEY,
    searched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_history_played_at ON play_history(played_at DESC);
CREATE INDEX IF NOT EXISTS idx_playlist_tracks_pid ON playlist_tracks(playlist_id, position);
CREATE INDEX IF NOT EXISTS idx_recent_searches_at ON recent_searches(searched_at DESC);
";

pub fn apply(conn: &Connection) -> Result<()> {
    conn.execute_batch(SCHEMA_V1)?;
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 2 {
        ensure_column(
            conn,
            "liked_tracks",
            "source_kind",
            "TEXT NOT NULL DEFAULT 'audio_track'",
        )?;
        ensure_column(
            conn,
            "liked_tracks",
            "artwork_aspect",
            "TEXT NOT NULL DEFAULT 'square'",
        )?;
        ensure_column(
            conn,
            "playlist_tracks",
            "source_kind",
            "TEXT NOT NULL DEFAULT 'audio_track'",
        )?;
        ensure_column(
            conn,
            "playlist_tracks",
            "artwork_aspect",
            "TEXT NOT NULL DEFAULT 'square'",
        )?;
        ensure_column(
            conn,
            "play_history",
            "source_kind",
            "TEXT NOT NULL DEFAULT 'audio_track'",
        )?;
        ensure_column(
            conn,
            "play_history",
            "artwork_aspect",
            "TEXT NOT NULL DEFAULT 'square'",
        )?;
        conn.execute_batch("PRAGMA user_version = 2;")?;
    }
    if version < 3 {
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS lyrics_cache (
                track_id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                cached_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS translation_cache (
                track_id TEXT NOT NULL,
                target_lang TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                cached_at TEXT NOT NULL,
                PRIMARY KEY (track_id, target_lang)
            );
            PRAGMA user_version = 3;
            ",
        )?;
    }
    if version < 4 {
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS downloads (
                track_id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                artist_id TEXT,
                album TEXT,
                album_id TEXT,
                duration_secs INTEGER NOT NULL DEFAULT 0,
                thumbnail_url TEXT,
                explicit INTEGER NOT NULL DEFAULT 0,
                source_kind TEXT NOT NULL DEFAULT 'audio_track',
                artwork_aspect TEXT NOT NULL DEFAULT 'square',
                file_path TEXT NOT NULL,
                codec TEXT,
                bitrate_kbps INTEGER,
                size_bytes INTEGER NOT NULL DEFAULT 0,
                downloaded_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_downloads_at ON downloads(downloaded_at DESC);
            PRAGMA user_version = 4;
            ",
        )?;
    }
    Ok(())
}

fn ensure_column(conn: &Connection, table: &str, col: &str, col_def: &str) -> Result<()> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let exists = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(std::result::Result::ok)
        .any(|name| name == col);
    if !exists {
        conn.execute(
            &format!("ALTER TABLE {table} ADD COLUMN {col} {col_def}"),
            [],
        )?;
    }
    Ok(())
}
