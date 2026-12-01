use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use anyhow::Result;
use musick_audio::{
    AudioBackend, AudioEvent, AudioStreamInfo, MockAudioBackend, MpvAudioEngine, PlaybackStatus,
};
use musick_core::domain::Track;
use musick_core::net::{ImageCache, InnerTubeClient, LyricsClient, NetClient, StreamResolver};
use musick_core::player::QueueManager;
use musick_core::storage::{AppConfig, AppPaths, LibraryDb, PlaybackSession};
use tokio::sync::{Mutex, RwLock, mpsc};
use tokio_util::sync::CancellationToken;
use tracing::warn;

use crate::events::PlaybackStatePayload;
use crate::media_controls::MediaControlsBridge;

#[derive(Debug, Clone, Default)]
pub struct PlaybackRuntime {
    pub status: PlaybackStatus,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub volume: f64,
    pub muted: bool,
    pub stream_info: AudioStreamInfo,
    pub retried_current_track: bool,
}

pub struct AppState {
    pub paths: AppPaths,
    pub config: RwLock<AppConfig>,
    pub db: LibraryDb,
    pub innertube: InnerTubeClient,
    pub lyrics: LyricsClient,
    pub images: ImageCache,
    pub resolver: StreamResolver,
    pub audio: Arc<dyn AudioBackend>,
    pub queue: Mutex<QueueManager>,
    pub playback: Mutex<PlaybackRuntime>,
    pub media_controls: MediaControlsBridge,
    pub suggest_cancel: Mutex<Option<CancellationToken>>,
    pub stream_req_seq: AtomicU64,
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
        let images = ImageCache::new(net.clone(), &paths, config.max_cache_mb);
        let innertube = InnerTubeClient::new(net.clone());
        let lyrics = LyricsClient::new(net.clone());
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
        let resolver = StreamResolver::new(net, &paths, resource_dir);

        let session = PlaybackSession::load(&paths);
        let mut queue = QueueManager::default();
        queue.restore(
            session.queue,
            session.current_index,
            session.shuffle,
            session.repeat,
        );

        let initial_duration_ms = queue
            .current()
            .map_or(0, |t| t.duration_secs.saturating_mul(1000));

        let playback = PlaybackRuntime {
            status: PlaybackStatus::Stopped,
            position_ms: session.position_ms,
            duration_ms: initial_duration_ms,
            volume: config.volume,
            muted: false,
            stream_info: AudioStreamInfo::default(),
            retried_current_track: false,
        };

        Ok((
            Self {
                paths,
                config: RwLock::new(config),
                db,
                innertube,
                lyrics,
                images,
                resolver,
                audio,
                queue: Mutex::new(queue),
                playback: Mutex::new(playback),
                media_controls: MediaControlsBridge::default(),
                suggest_cancel: Mutex::new(None),
                stream_req_seq: AtomicU64::new(0),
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

    pub async fn playback_payload(&self) -> PlaybackStatePayload {
        let track = self.queue.lock().await.current().cloned();
        let pb = self.playback.lock().await.clone();
        PlaybackStatePayload {
            status: pb.status,
            track,
            position_ms: pb.position_ms,
            duration_ms: pb.duration_ms,
            volume: pb.volume,
            muted: pb.muted,
            stream_info: pb.stream_info,
        }
    }

    pub async fn persist_session(&self) {
        let snap = self.queue.lock().await.snapshot();
        let pos = self.playback.lock().await.position_ms;
        let session = PlaybackSession {
            queue: snap.tracks,
            current_index: snap.current_index,
            position_ms: pos,
            shuffle: snap.shuffle,
            repeat: snap.repeat,
        };
        let _ = session.save(&self.paths);
    }

    pub fn persist_session_blocking(&self) {
        if let (Ok(q), Ok(pb)) = (self.queue.try_lock(), self.playback.try_lock()) {
            let snap = q.snapshot();
            let session = PlaybackSession {
                queue: snap.tracks,
                current_index: snap.current_index,
                position_ms: pb.position_ms,
                shuffle: snap.shuffle,
                repeat: snap.repeat,
            };
            let _ = session.save(&self.paths);
        }
    }

    pub async fn current_track(&self) -> Option<Track> {
        self.queue.lock().await.current().cloned()
    }
}
