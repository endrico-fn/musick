mod cache;
mod format_select;
mod hls;
mod native_player;
mod profiles;
mod visitor;
mod ytdlp_fallback;

pub use self::format_select::select_best_audio_stream;
pub use self::hls::select_audio_hls_playlist;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};

use anyhow::{Result, anyhow};
use tokio::sync::{RwLock, broadcast};
use tracing::{debug, warn};

use crate::cache::TtlLruCache;
use crate::domain::{AudioQuality, ResolvedStream};
use crate::net::NetClient;
use crate::storage::AppPaths;

use self::cache::StreamCache;
use self::visitor::VisitorDataCache;

const NATIVE_BOT_COOLDOWN: Duration = Duration::from_secs(300);
const PER_TRACK_NATIVE_SKIP_TTL: Duration = Duration::from_secs(300);

type InFlightKey = (String, AudioQuality);
type InFlightMap = HashMap<InFlightKey, broadcast::Sender<Result<ResolvedStream, String>>>;

struct InFlightGuard {
    map: Arc<StdMutex<InFlightMap>>,
    key: Option<InFlightKey>,
}

impl Drop for InFlightGuard {
    fn drop(&mut self) {
        if let Some(key) = self.key.take()
            && let Ok(mut guard) = self.map.lock()
        {
            guard.remove(&key);
        }
    }
}

#[derive(Clone)]
pub struct StreamResolver {
    net: NetClient,
    cache: StreamCache,
    visitor: VisitorDataCache,
    in_flight: Arc<StdMutex<InFlightMap>>,
    native_cooldown_until: Arc<RwLock<Option<Instant>>>,
    native_skip_ids: TtlLruCache<String, ()>,
    ytdlp_candidates: Vec<PathBuf>,
}

impl StreamResolver {
    pub fn new(net: NetClient, paths: &AppPaths, resource_dir: Option<&Path>) -> Self {
        let bin_name = if cfg!(target_os = "windows") {
            "yt-dlp.exe"
        } else {
            "yt-dlp"
        };

        let candidates = ytdlp_binary_candidates(resource_dir, &paths.bin_dir(), bin_name);

        Self {
            net,
            cache: StreamCache::new(),
            visitor: VisitorDataCache::new(),
            in_flight: Arc::new(StdMutex::new(HashMap::new())),
            native_cooldown_until: Arc::new(RwLock::new(None)),
            native_skip_ids: TtlLruCache::new(64, PER_TRACK_NATIVE_SKIP_TTL),
            ytdlp_candidates: candidates,
        }
    }

    pub async fn warm_visitor_data(&self) {
        let _ = self.visitor.get_or_fetch(&self.net).await;
    }

    pub async fn resolve(&self, video_id: &str, quality: AudioQuality) -> Result<ResolvedStream> {
        if let Some(hit) = self.cache.get(video_id, quality).await {
            return Ok(hit);
        }

        let key = (video_id.to_string(), quality);
        let maybe_rx = self.in_flight.lock().ok().and_then(|mut map| {
            if let Some(tx) = map.get(&key) {
                Some(tx.subscribe())
            } else {
                let (tx, _) = broadcast::channel(1);
                map.insert(key.clone(), tx);
                None
            }
        });

        if let Some(mut rx) = maybe_rx {
            return match rx.recv().await {
                Ok(Ok(stream)) => Ok(stream),
                Ok(Err(msg)) => Err(anyhow!(msg)),
                Err(_) => self.resolve_fresh(video_id, quality).await,
            };
        }

        let mut guard = InFlightGuard {
            map: Arc::clone(&self.in_flight),
            key: Some(key.clone()),
        };
        let res = self.resolve_fresh(video_id, quality).await;
        if let Some(k) = guard.key.take()
            && let Ok(mut map) = self.in_flight.lock()
            && let Some(tx) = map.remove(&k)
        {
            let _ = tx.send(res.as_ref().cloned().map_err(ToString::to_string));
        }
        res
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

fn ytdlp_binary_candidates(
    resource_dir: Option<&Path>,
    bin_dir: &Path,
    bin_name: &str,
) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(res) = resource_dir {
        candidates.push(res.join(bin_name));
        // Tauri preserves the `resources/` glob prefix in release bundles, so a
        // sidecar staged as `resources/yt-dlp` lands under this subdirectory.
        candidates.push(res.join("resources").join(bin_name));
    }
    candidates.push(bin_dir.join(bin_name));
    candidates
}

#[cfg(test)]
mod ytdlp_candidate_tests {
    use std::path::{Path, PathBuf};

    use super::ytdlp_binary_candidates;

    #[test]
    fn includes_resources_subdir_for_bundled_ytdlp() {
        let resource_dir = Path::new("/app/usr/lib/musick");
        let bin_dir = Path::new("/home/user/.local/share/musick/bin");
        let candidates = ytdlp_binary_candidates(Some(resource_dir), bin_dir, "yt-dlp");

        assert!(candidates.contains(&resource_dir.join("yt-dlp")));
        assert!(candidates.contains(&resource_dir.join("resources").join("yt-dlp")));
        assert!(candidates.contains(&bin_dir.join("yt-dlp")));
    }

    #[test]
    fn falls_back_to_bin_dir_without_resource_dir() {
        let bin_dir = PathBuf::from("/home/user/.local/share/musick/bin");
        let candidates = ytdlp_binary_candidates(None, &bin_dir, "yt-dlp");
        assert_eq!(candidates, vec![bin_dir.join("yt-dlp")]);
    }
}
