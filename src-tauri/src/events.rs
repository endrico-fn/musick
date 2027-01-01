use musick_audio::{AudioStreamInfo, PlaybackStatus};
use musick_core::domain::{Lyrics, Track};
use musick_core::player::QueueSnapshot;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const EVENT_PLAYBACK_STATE: &str = "musick://playback-state";
pub const EVENT_PROGRESS: &str = "musick://progress";
pub const EVENT_STREAM_INFO: &str = "musick://stream-info";
pub const EVENT_QUEUE_UPDATED: &str = "musick://queue-updated";
pub const EVENT_LYRICS_UPDATED: &str = "musick://lyrics-updated";
pub const EVENT_TOAST: &str = "musick://toast";
pub const EVENT_CACHES_CLEARED: &str = "musick://caches-cleared";
pub const EVENT_DOWNLOADS_UPDATED: &str = "musick://downloads-updated";

#[derive(Debug, Clone, Serialize)]
pub struct PlaybackStatePayload {
    pub status: PlaybackStatus,
    pub track: Option<Track>,
    pub position_ms: u64,
    /// Position corrected for audio output latency (mpv `audio-pts`).
    pub audio_position_ms: u64,
    pub duration_ms: u64,
    pub volume: f64,
    pub muted: bool,
    pub stream_info: AudioStreamInfo,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProgressPayload {
    pub position_ms: u64,
    /// Position corrected for audio output latency (mpv `audio-pts`).
    pub audio_position_ms: u64,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct LyricsPayload {
    pub track_id: String,
    pub loading: bool,
    pub lyrics: Option<Lyrics>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ToastPayload {
    pub message: String,
    pub kind: &'static str,
}

pub fn emit_playback_state(app: &AppHandle, payload: &PlaybackStatePayload) {
    let _ = app.emit(EVENT_PLAYBACK_STATE, payload);
}

pub fn emit_progress(app: &AppHandle, position_ms: u64, audio_position_ms: u64, duration_ms: u64) {
    let _ = app.emit(
        EVENT_PROGRESS,
        ProgressPayload {
            position_ms,
            audio_position_ms,
            duration_ms,
        },
    );
}

pub fn emit_stream_info(app: &AppHandle, info: &AudioStreamInfo) {
    let _ = app.emit(EVENT_STREAM_INFO, info);
}

pub fn emit_queue(app: &AppHandle, snapshot: &QueueSnapshot) {
    let _ = app.emit(EVENT_QUEUE_UPDATED, snapshot);
}

pub fn emit_lyrics(app: &AppHandle, track_id: String, loading: bool, lyrics: Option<Lyrics>) {
    let _ = app.emit(
        EVENT_LYRICS_UPDATED,
        LyricsPayload {
            track_id,
            loading,
            lyrics,
        },
    );
}

pub fn emit_toast(app: &AppHandle, message: impl Into<String>, kind: &'static str) {
    let _ = app.emit(
        EVENT_TOAST,
        ToastPayload {
            message: message.into(),
            kind,
        },
    );
}

#[derive(Debug, Clone, Serialize)]
pub struct DownloadProgressPayload {
    pub track_id: String,
    pub status: &'static str,
    pub progress_pct: u8,
    pub error: Option<String>,
}

pub fn emit_caches_cleared(app: &AppHandle) {
    let _ = app.emit(EVENT_CACHES_CLEARED, ());
}

pub fn emit_download_progress(app: &AppHandle, payload: &DownloadProgressPayload) {
    let _ = app.emit(EVENT_DOWNLOADS_UPDATED, payload);
}
