mod cache;
mod native_player;
mod ytdlp_fallback;

use std::path::PathBuf;

use anyhow::Result;
use tracing::{debug, warn};

use crate::domain::{AudioQuality, ResolvedStream};
use crate::net::NetClient;
use crate::storage::AppPaths;

use self::cache::StreamCache;

#[derive(Clone)]
pub struct StreamResolver {
    net: NetClient,
    cache: StreamCache,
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
        }
        candidates.push(paths.bin_dir().join(bin_name));

        Self {
            net,
            cache: StreamCache::new(),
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
        match native_player::resolve_native(&self.net, video_id, quality).await {
            Ok(stream) => {
                debug!(
                    video_id,
                    codec = ?stream.codec,
                    bitrate_kbps = ?stream.bitrate_kbps,
                    "resolved stream via native InnerTube player"
                );
                self.cache.put(video_id, quality, stream.clone()).await;
                return Ok(stream);
            }
            Err(err) => {
                warn!(
                    video_id,
                    error = %err,
                    "native InnerTube resolution failed, falling back to yt-dlp"
                );
            }
        }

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
    }
}
