use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde::de::DeserializeOwned;

use super::paths::atomic_write;

#[derive(Serialize, serde::Deserialize)]
struct DiskEntry<T> {
    #[serde(default)]
    key: Option<String>,
    expires_at_unix: u64,
    payload: T,
}

#[derive(serde::Deserialize)]
struct ExpiryHeader {
    expires_at_unix: u64,
}

/// Bounded persistent JSON disk cache stored under `AppPaths::cache_dir`.
#[derive(Clone, Debug)]
pub struct DiskCache {
    dir: PathBuf,
    max_bytes: u64,
    max_files: usize,
}

impl DiskCache {
    pub fn new(dir: PathBuf, max_bytes: u64, max_files: usize) -> Self {
        Self {
            dir,
            max_bytes: max_bytes.max(1024),
            max_files: max_files.max(1),
        }
    }

    pub fn get<T: DeserializeOwned>(&self, namespace: &str, key: &str) -> Option<T> {
        let path = self.entry_path(namespace, key);
        let raw = fs::read(&path).ok()?;
        let Ok(entry) = serde_json::from_slice::<DiskEntry<T>>(&raw) else {
            let _ = fs::remove_file(&path);
            return None;
        };
        if entry.key.as_deref().is_some_and(|stored| stored != key) {
            return None;
        }
        if now_unix_secs() >= entry.expires_at_unix {
            let _ = fs::remove_file(&path);
            return None;
        }
        Some(entry.payload)
    }

    pub fn put<T: Serialize>(&self, namespace: &str, key: &str, ttl: Duration, payload: &T) {
        if ttl.is_zero() {
            return;
        }
        let Ok(bytes) = serde_json::to_vec(&DiskEntry {
            key: Some(key.to_owned()),
            expires_at_unix: now_unix_secs().saturating_add(ttl.as_secs().max(1)),
            payload,
        }) else {
            return;
        };
        if bytes.len() as u64 > self.max_bytes {
            return;
        }
        let path = self.entry_path(namespace, key);
        if atomic_write(&path, &bytes).is_ok() {
            self.prune();
        }
    }

    pub fn clear(&self) {
        let Ok(entries) = fs::read_dir(&self.dir) else {
            return;
        };
        for entry in entries.filter_map(std::result::Result::ok) {
            let path = entry.path();
            if path.is_file() {
                let _ = fs::remove_file(&path);
            }
        }
    }

    pub fn prune(&self) {
        let Ok(entries) = fs::read_dir(&self.dir) else {
            return;
        };
        let mut candidates: Vec<(PathBuf, u64, SystemTime)> = Vec::new();
        let mut total_bytes = 0u64;

        for entry in entries.filter_map(std::result::Result::ok) {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") || !path.is_file() {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let size = meta.len();
            let modified = meta.modified().unwrap_or(UNIX_EPOCH);
            total_bytes = total_bytes.saturating_add(size);
            candidates.push((path, size, modified));
        }

        // Fast path: avoid reading and JSON-parsing every cache file while within budget.
        if candidates.len() <= self.max_files && total_bytes <= self.max_bytes {
            return;
        }

        let now = now_unix_secs();
        let mut live: Vec<(PathBuf, u64, SystemTime)> = Vec::with_capacity(candidates.len());
        total_bytes = 0;

        for (path, size, modified) in candidates {
            if is_expired_or_invalid(&path, now) {
                let _ = fs::remove_file(&path);
                continue;
            }
            total_bytes = total_bytes.saturating_add(size);
            live.push((path, size, modified));
        }

        if live.len() <= self.max_files && total_bytes <= self.max_bytes {
            return;
        }

        live.sort_by_key(|(_, _, modified)| *modified);
        let mut remaining_files = live.len();
        for (path, size, _) in live {
            if remaining_files <= self.max_files && total_bytes <= self.max_bytes {
                break;
            }
            if fs::remove_file(&path).is_ok() {
                remaining_files = remaining_files.saturating_sub(1);
                total_bytes = total_bytes.saturating_sub(size);
            }
        }
    }

    fn entry_path(&self, namespace: &str, key: &str) -> PathBuf {
        let ns: String = namespace
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .collect();
        let hash = fnv1a_64(key.as_bytes());
        self.dir.join(format!("{ns}_{hash:016x}.json"))
    }
}

fn is_expired_or_invalid(path: &Path, now_unix: u64) -> bool {
    let Ok(raw) = fs::read(path) else {
        return true;
    };
    !serde_json::from_slice::<ExpiryHeader>(&raw).is_ok_and(|hdr| now_unix < hdr.expires_at_unix)
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf2_9ce4_8422_2325u64;
    for &b in bytes {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    hash
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tempfile::tempdir;

    use super::DiskCache;

    #[test]
    fn roundtrips_expires_and_evicts_by_file_limit() {
        let Ok(dir) = tempdir() else {
            panic!("failed to create tempdir");
        };
        let cache = DiskCache::new(dir.path().to_path_buf(), 64 * 1024, 2);

        cache.put("album", "a", Duration::from_secs(60), &"first");
        cache.put("album", "b", Duration::from_secs(60), &"second");
        assert_eq!(cache.get::<String>("album", "a").as_deref(), Some("first"));

        cache.put("album", "c", Duration::from_secs(60), &"third");
        assert_eq!(cache.get::<String>("album", "c").as_deref(), Some("third"));

        let mut remaining = 0usize;
        for key in ["a", "b", "c"] {
            if cache.get::<String>("album", key).is_some() {
                remaining += 1;
            }
        }
        assert!(remaining <= 2);

        cache.clear();
        assert_eq!(cache.get::<String>("album", "c"), None);
    }

    #[test]
    fn prune_ignores_in_flight_tmp_files() {
        let Ok(dir) = tempdir() else {
            panic!("failed to create tempdir");
        };
        let tmp_file = dir.path().join("album_1234.json.tmp");
        assert!(std::fs::write(&tmp_file, b"partial").is_ok());

        let cache = DiskCache::new(dir.path().to_path_buf(), 64 * 1024, 1);
        cache.put("album", "a", Duration::from_secs(60), &"first");
        cache.put("album", "b", Duration::from_secs(60), &"second");
        assert!(tmp_file.exists());
    }
}
