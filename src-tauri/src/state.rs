use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use anyhow::Result;
use musick_audio::{
    AudioBackend, AudioEvent, AudioStreamInfo, MockAudioBackend, MpvAudioEngine, PlaybackStatus,
};
use musick_core::domain::{ResolverSource, Track};
use musick_core::net::{
    InnerTubeClient, LyricsClient, LyricsTranslator, NetClient, StreamResolver,
};
use musick_core::player::QueueManager;
use musick_core::storage::{AppConfig, AppPaths, LibraryDb, PlaybackSession};
use tauri::{AppHandle, Manager};
use tokio::sync::{Mutex, RwLock, Semaphore, mpsc};
use tokio_util::sync::CancellationToken;
use tracing::warn;

use crate::events::PlaybackStatePayload;
use crate::media_controls::MediaControlsBridge;

#[derive(Debug, Clone, Default)]
pub struct PlaybackRuntime {
    pub status: PlaybackStatus,
    pub position_ms: u64,
    pub audio_position_ms: u64,
    pub duration_ms: u64,
    pub volume: f64,
    pub muted: bool,
    pub stream_info: AudioStreamInfo,
    pub retried_current_track: bool,
    pub retried_fallback: bool,
    pub track_duration_known: bool,
    pub awaiting_load: bool,
    pub last_resolver_source: Option<ResolverSource>,
    pub active_user_agent: Option<String>,
}

pub struct AppState {
    pub paths: AppPaths,
    pub config: RwLock<AppConfig>,
    pub db: LibraryDb,
    pub net: NetClient,
    pub innertube: InnerTubeClient,
    pub lyrics: LyricsClient,
    pub translator: LyricsTranslator,
    pub resolver: StreamResolver,
    pub audio: Arc<dyn AudioBackend>,
    pub queue: Mutex<QueueManager>,
    pub playback: Mutex<PlaybackRuntime>,
    pub playback_load_lock: Mutex<()>,
    pub download_sem: Arc<Semaphore>,
    pub in_flight_downloads: StdMutex<HashSet<String>>,
    pub media_controls: MediaControlsBridge,
    pub suggest_cancel: Mutex<Option<CancellationToken>>,
    pub lyrics_cancel: Mutex<Option<CancellationToken>>,
    pub translate_cancel: Mutex<Option<CancellationToken>>,
    pub prefetched_stream_info: Mutex<Option<(String, AudioStreamInfo, ResolverSource)>>,
    pub stream_req_seq: AtomicU64,
    pub gapless_sync_seq: AtomicU64,
    pub volume_save_seq: AtomicU64,
    pub session_save_seq: AtomicU64,
    pub auto_radio_in_flight: AtomicBool,
    pub native_titlebar_active: AtomicBool,
}

impl AppState {
    pub fn bootstrap(
        resource_dir: Option<PathBuf>,
    ) -> Result<(Self, mpsc::UnboundedReceiver<AudioEvent>)> {
        let paths = AppPaths::resolve();
        paths.ensure_dirs()?;

        let config = AppConfig::load(&paths);
        let db = LibraryDb::open(&paths)?;
        let net = NetClient::new()?;
        let innertube = InnerTubeClient::with_disk_cache(net.clone(), paths.catalog_cache_dir());
        let lyrics = LyricsClient::new(net.clone(), innertube.clone());
        let translator = LyricsTranslator::new(net.clone());
        let (audio_tx, audio_rx) = mpsc::unbounded_channel();
        let audio: Arc<dyn AudioBackend> = match MpvAudioEngine::new(
            audio_tx.clone(),
            config.volume,
            &config.audio_device,
            config.gapless_playback,
            resource_dir.as_deref(),
        ) {
            Ok(engine) => Arc::new(engine),
            Err(err) => {
                warn!(error = %err, "libmpv unavailable; starting with fallback mock audio backend");
                Arc::new(MockAudioBackend::new(Some(audio_tx)))
            }
        };
        let resolver = StreamResolver::new(net.clone(), &paths, resource_dir.as_deref());

        let session = PlaybackSession::load(&paths);
        let mut queue = QueueManager::default();
        queue.restore_with_original(
            session.queue,
            session.original_order,
            session.current_index,
            session.shuffle,
            session.repeat,
        );

        let initial_duration_ms = queue
            .current()
            .map_or(0, |t| t.duration_secs.saturating_mul(1000));

        let initial_position_ms = session.position_ms.min(initial_duration_ms);
        let playback = PlaybackRuntime {
            status: PlaybackStatus::Stopped,
            position_ms: initial_position_ms,
            audio_position_ms: initial_position_ms,
            duration_ms: initial_duration_ms,
            volume: config.volume,
            muted: false,
            stream_info: AudioStreamInfo::default(),
            retried_current_track: false,
            retried_fallback: false,
            track_duration_known: initial_duration_ms > 0,
            awaiting_load: false,
            last_resolver_source: None,
            active_user_agent: None,
        };

        let initial_native_titlebar = config.use_native_titlebar;

        Ok((
            Self {
                paths,
                config: RwLock::new(config),
                db,
                net,
                innertube,
                lyrics,
                translator,
                resolver,
                audio,
                queue: Mutex::new(queue),
                playback: Mutex::new(playback),
                playback_load_lock: Mutex::new(()),
                download_sem: Arc::new(Semaphore::new(2)),
                in_flight_downloads: StdMutex::new(HashSet::new()),
                media_controls: MediaControlsBridge::default(),
                suggest_cancel: Mutex::new(None),
                lyrics_cancel: Mutex::new(None),
                translate_cancel: Mutex::new(None),
                prefetched_stream_info: Mutex::new(None),
                stream_req_seq: AtomicU64::new(0),
                gapless_sync_seq: AtomicU64::new(0),
                volume_save_seq: AtomicU64::new(0),
                session_save_seq: AtomicU64::new(0),
                auto_radio_in_flight: AtomicBool::new(false),
                native_titlebar_active: AtomicBool::new(initial_native_titlebar),
            },
            audio_rx,
        ))
    }

    pub fn next_stream_req_id(&self) -> u64 {
        self.stream_req_seq.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn current_stream_req_id(&self) -> u64 {
        self.stream_req_seq.load(Ordering::SeqCst)
    }

    pub fn next_gapless_sync_id(&self) -> u64 {
        self.gapless_sync_seq.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn current_gapless_sync_id(&self) -> u64 {
        self.gapless_sync_seq.load(Ordering::SeqCst)
    }

    pub async fn cancel_in_flight_translations(&self) {
        if let Some(prev) = self.translate_cancel.lock().await.take() {
            prev.cancel();
        }
    }

    pub async fn playback_payload(&self) -> PlaybackStatePayload {
        let track = self.queue.lock().await.current().cloned();
        let pb = self.playback.lock().await.clone();
        PlaybackStatePayload {
            status: pb.status,
            track,
            position_ms: pb.position_ms,
            audio_position_ms: pb.audio_position_ms,
            duration_ms: pb.duration_ms,
            volume: pb.volume,
            muted: pb.muted,
            stream_info: pb.stream_info,
        }
    }

    pub fn schedule_persist_session(&self, app: &AppHandle) {
        let seq = self.session_save_seq.fetch_add(1, Ordering::SeqCst) + 1;
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(400)).await;
            let st = app_c.state::<Self>();
            if st.session_save_seq.load(Ordering::SeqCst) == seq {
                st.persist_session().await;
            }
        });
    }

    pub async fn persist_session(&self) {
        let (snap, original_order) = {
            let q = self.queue.lock().await;
            (q.snapshot(), q.original_tracks())
        };
        let pos = self.playback.lock().await.position_ms;
        let session = PlaybackSession {
            queue: snap.tracks,
            original_order,
            current_index: snap.current_index,
            position_ms: pos,
            shuffle: snap.shuffle,
            repeat: snap.repeat,
        };
        let paths = self.paths.clone();
        let _ = tokio::task::spawn_blocking(move || session.save(&paths)).await;
    }

    pub fn persist_session_blocking(&self) {
        let q = self.queue.blocking_lock();
        let pb = self.playback.blocking_lock();
        let snap = q.snapshot();
        let session = PlaybackSession {
            queue: snap.tracks,
            original_order: q.original_tracks(),
            current_index: snap.current_index,
            position_ms: pb.position_ms,
            shuffle: snap.shuffle,
            repeat: snap.repeat,
        };
        let _ = session.save(&self.paths);
    }

    /// Gracefully stops audio, saves playback session, and checkpoints `SQLite` WAL before exit.
    pub fn shutdown_cleanly(&self) {
        let _ = self.audio.stop();
        self.persist_session_blocking();
        self.db.checkpoint_wal();
    }

    pub async fn current_track(&self) -> Option<Track> {
        self.queue.lock().await.current().cloned()
    }
}

pub fn is_wayland_session() -> bool {
    #[cfg(target_os = "linux")]
    {
        if let Ok(gdk_backend) = std::env::var("GDK_BACKEND") {
            let primary = gdk_backend.split(',').next().unwrap_or("").trim();
            if primary.eq_ignore_ascii_case("x11") {
                return false;
            }
            if primary.eq_ignore_ascii_case("wayland") {
                return true;
            }
        }
        std::env::var_os("WAYLAND_DISPLAY").is_some_and(|v| !v.is_empty())
            || std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v.eq_ignore_ascii_case("wayland"))
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}
