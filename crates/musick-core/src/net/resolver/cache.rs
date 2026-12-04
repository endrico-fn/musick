use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::cache::TtlLruCache;
use crate::domain::{AudioQuality, ResolvedStream};

const DEFAULT_STREAM_TTL: Duration = Duration::from_hours(4);
const MIN_STREAM_TTL: Duration = Duration::from_secs(60);
const EXPIRE_SAFETY_MARGIN: Duration = Duration::from_secs(300);
const MAX_ENTRIES: usize = 64;

type CacheKey = (String, AudioQuality);

#[derive(Clone)]
pub struct StreamCache {
    entries: TtlLruCache<CacheKey, ResolvedStream>,
}

impl Default for StreamCache {
    fn default() -> Self {
        Self::new()
    }
}

impl StreamCache {
    pub fn new() -> Self {
        Self {
            entries: TtlLruCache::new(MAX_ENTRIES, DEFAULT_STREAM_TTL),
        }
    }

    pub async fn get(&self, video_id: &str, quality: AudioQuality) -> Option<ResolvedStream> {
        self.entries.get(&(video_id.to_string(), quality)).await
    }

    pub async fn put(&self, video_id: &str, quality: AudioQuality, stream: ResolvedStream) {
        let ttl = compute_stream_ttl(&stream.url);
        self.entries
            .put_with_ttl((video_id.to_string(), quality), stream, ttl)
            .await;
    }

    pub async fn invalidate(&self, video_id: &str) {
        self.entries.retain_keys(|(id, _)| id != video_id).await;
    }

    pub async fn clear(&self) {
        self.entries.clear().await;
    }
}

pub(crate) fn compute_stream_ttl(url: &str) -> Duration {
    let Some(expire_epoch) = parse_expire_timestamp(url) else {
        return DEFAULT_STREAM_TTL;
    };
    let Ok(now_epoch) = SystemTime::now().duration_since(UNIX_EPOCH) else {
        return DEFAULT_STREAM_TTL;
    };
    let Some(remaining) = Duration::from_secs(expire_epoch).checked_sub(now_epoch) else {
        return MIN_STREAM_TTL;
    };
    remaining
        .saturating_sub(EXPIRE_SAFETY_MARGIN)
        .clamp(MIN_STREAM_TTL, DEFAULT_STREAM_TTL)
}

fn parse_expire_timestamp(url: &str) -> Option<u64> {
    if let Some((_, query)) = url.split_once('?') {
        for pair in query.split('&') {
            if let Some(val) = pair.strip_prefix("expire=") {
                return val.parse::<u64>().ok();
            }
        }
    }
    if let Some(idx) = url.find("/expire/") {
        let rest = &url[idx + "/expire/".len()..];
        let digits = rest.split('/').next()?;
        return digits.parse::<u64>().ok();
    }
    None
}

#[cfg(test)]
mod tests {
    use super::parse_expire_timestamp;

    #[test]
    fn parses_expire_from_query_and_hls_path() {
        assert_eq!(
            parse_expire_timestamp(
                "https://rr1.googlevideo.com/videoplayback?itag=251&expire=1764000000&foo=1"
            ),
            Some(1_764_000_000)
        );
        assert_eq!(
            parse_expire_timestamp(
                "https://manifest.googlevideo.com/api/manifest/hls_playlist/expire/1764001234/itag/234/file/index.m3u8"
            ),
            Some(1_764_001_234)
        );
        assert_eq!(
            parse_expire_timestamp("https://example.invalid/audio"),
            None
        );
    }
}
