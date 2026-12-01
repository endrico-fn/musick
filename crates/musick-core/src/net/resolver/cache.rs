use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::sync::RwLock;

use crate::domain::{AudioQuality, ResolvedStream};

const STREAM_TTL: Duration = Duration::from_hours(4);

type CacheKey = (String, AudioQuality);
type CacheMap = HashMap<CacheKey, (Instant, ResolvedStream)>;

#[derive(Clone, Default)]
pub struct StreamCache {
    entries: Arc<RwLock<CacheMap>>,
}

impl StreamCache {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn get(&self, video_id: &str, quality: AudioQuality) -> Option<ResolvedStream> {
        let key = (video_id.to_string(), quality);
        let guard = self.entries.read().await;
        let (ts, stream) = guard.get(&key)?;
        if ts.elapsed() < STREAM_TTL {
            Some(stream.clone())
        } else {
            None
        }
    }

    pub async fn put(&self, video_id: &str, quality: AudioQuality, stream: ResolvedStream) {
        let mut guard = self.entries.write().await;
        if guard.len() > 64 {
            guard.retain(|_, (ts, _)| ts.elapsed() < STREAM_TTL);
        }
        guard.insert((video_id.to_string(), quality), (Instant::now(), stream));
    }

    pub async fn invalidate(&self, video_id: &str) {
        self.entries
            .write()
            .await
            .retain(|(id, _), _| id != video_id);
    }

    pub async fn clear(&self) {
        self.entries.write().await.clear();
    }
}
