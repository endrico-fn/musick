use std::borrow::Borrow;
use std::collections::HashMap;
use std::hash::Hash;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::sync::RwLock;

struct CacheEntry<V> {
    value: V,
    expires_at: Instant,
    last_accessed: Instant,
}

/// Bounded, thread-safe TTL + LRU cache shared across catalog, stream, and translation layers.
pub struct TtlLruCache<K, V> {
    max_entries: usize,
    default_ttl: Duration,
    inner: Arc<RwLock<HashMap<K, CacheEntry<V>>>>,
}

impl<K, V> Clone for TtlLruCache<K, V> {
    fn clone(&self) -> Self {
        Self {
            max_entries: self.max_entries,
            default_ttl: self.default_ttl,
            inner: Arc::clone(&self.inner),
        }
    }
}

impl<K: Eq + Hash + Clone, V: Clone> TtlLruCache<K, V> {
    pub fn new(max_entries: usize, default_ttl: Duration) -> Self {
        Self {
            max_entries: max_entries.max(1),
            default_ttl,
            inner: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn get<Q>(&self, key: &Q) -> Option<V>
    where
        K: Borrow<Q>,
        Q: Hash + Eq + ?Sized,
    {
        let now = Instant::now();
        let mut guard = self.inner.write().await;
        if let Some(entry) = guard.get_mut(key) {
            if now < entry.expires_at {
                entry.last_accessed = now;
                return Some(entry.value.clone());
            }
            guard.remove(key);
        }
        None
    }

    pub async fn put(&self, key: K, value: V) {
        self.put_with_ttl(key, value, self.default_ttl).await;
    }

    pub async fn put_with_ttl(&self, key: K, value: V, ttl: Duration) {
        let now = Instant::now();
        let mut guard = self.inner.write().await;
        if guard.len() >= self.max_entries {
            guard.retain(|_, entry| now < entry.expires_at);
        }
        while guard.len() >= self.max_entries {
            let Some(oldest_key) = guard
                .iter()
                .min_by_key(|(_, entry)| entry.last_accessed)
                .map(|(k, _)| k.clone())
            else {
                break;
            };
            guard.remove(&oldest_key);
        }
        guard.insert(
            key,
            CacheEntry {
                value,
                expires_at: now + ttl,
                last_accessed: now,
            },
        );
    }

    pub async fn retain_keys<F>(&self, mut keep: F)
    where
        F: FnMut(&K) -> bool,
    {
        self.inner.write().await.retain(|k, _| keep(k));
    }

    pub async fn len(&self) -> usize {
        self.inner.read().await.len()
    }

    pub async fn is_empty(&self) -> bool {
        self.inner.read().await.is_empty()
    }

    pub async fn clear(&self) {
        self.inner.write().await.clear();
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::TtlLruCache;

    #[tokio::test]
    async fn evicts_least_recently_used_and_honors_ttl() {
        let cache: TtlLruCache<String, u32> = TtlLruCache::new(2, Duration::from_secs(60));
        cache.put("a".to_string(), 1).await;
        cache.put("b".to_string(), 2).await;
        assert_eq!(cache.get("a").await, Some(1));
        cache.put("c".to_string(), 3).await;
        assert_eq!(cache.get("a").await, Some(1));
        assert_eq!(cache.get("b").await, None);
        assert_eq!(cache.get("c").await, Some(3));

        cache
            .put_with_ttl("short".to_string(), 9, Duration::ZERO)
            .await;
        assert_eq!(cache.get("short").await, None);
    }
}
