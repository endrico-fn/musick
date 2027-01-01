mod cache;
mod hls;
mod native_player;
mod profiles;
mod visitor;
mod ytdlp_fallback;

pub use self::hls::select_audio_hls_playlist;
pub use self::native_player::select_best_audio_stream;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;
use tokio::sync::RwLock;
use tracing::{debug, warn};

use crate::cache::TtlLruCache;
use crate::domain::{AudioQuality, ResolvedStream};
use crate::net::NetClient;
use crate::storage::AppPaths;

use self::cache::StreamCache;
use self::visitor::VisitorDataCache;

const NATIVE_BOT_COOLDOWN: Duration = Duration::from_secs(300);
const PER_TRACK_NATIVE_SKIP_TTL: Duration = Duration::from_secs(300);

#[derive(Clone)]
pub struct StreamResolver {
    net: NetClient,
    cache: StreamCache,
    visitor: VisitorDataCache,
    native_cooldown_until: Arc<RwLock<Option<Instant>>>,
    native_skip_ids: TtlLruCache<String, ()>,
    ytdlp_candidates: Vec<PathBuf>,
}

impl StreamResolver {
    pub fn new(net: NetClient, paths: &AppPaths, resource_dir: Option<PathBuf>) -> Self {
        let bin_name = if cfg!(target_os = "windows") {
            "yt-dlp.exe"
        } else {
            "yt-dlp"
        };

        let mut candidates = Vec::new();
        if let Some(res) = resource_dir {
            candidates.push(res.join(bin_name));
            candidates.push(res.join("resources").join(bin_name));
        }
        candidates.push(paths.bin_dir().join(bin_name));

        Self {
            net,
            cache: StreamCache::new(),
            visitor: VisitorDataCache::new(),
            native_cooldown_until: Arc::new(RwLock::new(None)),
            native_skip_ids: TtlLruCache::new(64, PER_TRACK_NATIVE_SKIP_TTL),
            ytdlp_candidates: candidates,
        }
    }

    pub async fn resolve(&self, video_id: &str, quality: AudioQuality) -> Result<ResolvedStream> {
        if let Some(hit) = self.cache.get(video_id, quality).await {
            return Ok(hit);
        }
        self.resolve_fresh(video_id, quality).await
    }

    pub async fn resolve_fresh(
        &self,
        video_id: &str,
        quality: AudioQuality,
    ) -> Result<ResolvedStream> {
        let skip_native = self.is_native_cooled_down().await
            || self.native_skip_ids.get(video_id).await.is_some();

        if skip_native {
            debug!(
                video_id,
                "native InnerTube bypassed (cooldown/track-skip), resolving via yt-dlp"
            );
        } else {
            let visitor_data = self.visitor.get_or_fetch(&self.net).await;
            let native = native_player::resolve_native(
                &self.net,
                video_id,
                quality,
                visitor_data.as_deref(),
            )
            .await;

            match native {
                Ok(stream) => {
                    return Ok(self.finalize_native_stream(video_id, quality, stream).await);
                }
                Err(err) => {
                    self.record_native_failure(video_id, &err).await;
                }
            }
        }

        let fallback =
            ytdlp_fallback::resolve_via_ytdlp(video_id, quality, &self.ytdlp_candidates).await?;
        self.cache.put(video_id, quality, fallback.clone()).await;
        Ok(fallback)
    }

    pub async fn resolve_fallback(
        &self,
        video_id: &str,
        quality: AudioQuality,
    ) -> Result<ResolvedStream> {
        self.cache.invalidate(video_id).await;
        self.native_skip_ids.put(video_id.to_string(), ()).await;
        let fallback =
            ytdlp_fallback::resolve_via_ytdlp(video_id, quality, &self.ytdlp_candidates).await?;
        self.cache.put(video_id, quality, fallback.clone()).await;
        Ok(fallback)
    }

    pub async fn invalidate(&self, video_id: &str) {
        self.cache.invalidate(video_id).await;
    }

    pub async fn clear(&self) {
        self.cache.clear().await;
        self.visitor.invalidate().await;
        self.native_skip_ids.clear().await;
        *self.native_cooldown_until.write().await = None;
    }

    async fn finalize_native_stream(
        &self,
        video_id: &str,
        quality: AudioQuality,
        stream: ResolvedStream,
    ) -> ResolvedStream {
        if quality == AudioQuality::Best
            && stream.codec.as_deref() != Some("opus")
            && let Ok(opus) =
                ytdlp_fallback::resolve_via_ytdlp(video_id, quality, &self.ytdlp_candidates).await
        {
            debug!(
                video_id,
                codec = ?opus.codec,
                bitrate_kbps = ?opus.bitrate_kbps,
                "upgraded Best quality stream to Opus via yt-dlp"
            );
            self.cache.put(video_id, quality, opus.clone()).await;
            return opus;
        }

        debug!(
            video_id,
            codec = ?stream.codec,
            bitrate_kbps = ?stream.bitrate_kbps,
            "resolved stream via native InnerTube player"
        );
        self.cache.put(video_id, quality, stream.clone()).await;
        stream
    }

    async fn record_native_failure(&self, video_id: &str, err: &anyhow::Error) {
        self.native_skip_ids.put(video_id.to_string(), ()).await;
        if native_player::is_bot_check_error(err) {
            self.visitor.invalidate().await;
            *self.native_cooldown_until.write().await = Some(Instant::now() + NATIVE_BOT_COOLDOWN);
            warn!(
                video_id,
                "native InnerTube hit bot/client restriction; routing to yt-dlp during cooldown"
            );
        } else {
            warn!(
                video_id,
                error = %err,
                "native InnerTube resolution failed, falling back to yt-dlp"
            );
        }
    }

    async fn is_native_cooled_down(&self) -> bool {
        self.native_cooldown_until
            .read()
            .await
            .is_some_and(|until| Instant::now() < until)
    }
}
