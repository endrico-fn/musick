use std::fs;
use std::num::NonZeroUsize;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use anyhow::Result;
use lru::LruCache;
use sha2::{Digest, Sha256};

use crate::storage::AppPaths;

use super::client::NetClient;

#[derive(Clone)]
pub struct ImageCache {
    net: NetClient,
    disk_dir: PathBuf,
    max_bytes: u64,
    ram: Arc<Mutex<LruCache<String, PathBuf>>>,
}

impl ImageCache {
    pub fn new(net: NetClient, paths: &AppPaths, max_cache_mb: u64) -> Self {
        let disk_dir = paths.images_cache_dir();
        let _ = fs::create_dir_all(&disk_dir);
        let cap = NonZeroUsize::new(256).unwrap_or(NonZeroUsize::MIN);
        Self {
            net,
            disk_dir,
            max_bytes: max_cache_mb.clamp(32, 4096) * 1024 * 1024,
            ram: Arc::new(Mutex::new(LruCache::new(cap))),
        }
    }

    pub async fn get_or_cache_path(&self, url: &str) -> Result<PathBuf> {
        if let Ok(mut guard) = self.ram.lock()
            && let Some(path) = guard.get(url).cloned()
            && path.exists()
        {
            return Ok(path);
        }

        let hash = hex::encode(Sha256::digest(url.as_bytes()));
        let disk_path = self.disk_dir.join(format!("{hash}.img"));

        if !disk_path.exists() {
            let bytes = self.net.get_bytes(url).await?;
            tokio::fs::write(&disk_path, &bytes).await?;
            let _ = self.evict_if_over_budget();
        }

        if let Ok(mut guard) = self.ram.lock() {
            guard.put(url.to_string(), disk_path.clone());
        }
        Ok(disk_path)
    }

    pub fn disk_usage_bytes(&self) -> u64 {
        let Ok(entries) = fs::read_dir(&self.disk_dir) else {
            return 0;
        };
        entries
            .filter_map(std::result::Result::ok)
            .filter_map(|e| e.metadata().ok())
            .map(|m| m.len())
            .sum()
    }

    pub fn evict_if_over_budget(&self) -> Result<u64> {
        let Ok(entries) = fs::read_dir(&self.disk_dir) else {
            return Ok(0);
        };

        let mut files: Vec<(PathBuf, u64, SystemTime)> = entries
            .filter_map(std::result::Result::ok)
            .filter_map(|e| {
                let meta = e.metadata().ok()?;
                if !meta.is_file() {
                    return None;
                }
                let modified = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
                Some((e.path(), meta.len(), modified))
            })
            .collect();

        let mut total: u64 = files.iter().map(|(_, len, _)| *len).sum();
        if total <= self.max_bytes {
            return Ok(0);
        }

        // Evict oldest files first until usage drops to 80% of budget.
        files.sort_by_key(|(_, _, ts)| *ts);
        let target = (self.max_bytes * 80) / 100;
        let mut freed = 0u64;

        for (path, len, _) in files {
            if total <= target {
                break;
            }
            if fs::remove_file(&path).is_ok() {
                total = total.saturating_sub(len);
                freed = freed.saturating_add(len);
            }
        }
        Ok(freed)
    }

    pub fn clear_all(&self) -> Result<()> {
        if let Ok(mut guard) = self.ram.lock() {
            guard.clear();
        }
        if let Ok(entries) = fs::read_dir(&self.disk_dir) {
            for entry in entries.filter_map(std::result::Result::ok) {
                let _ = fs::remove_file(entry.path());
            }
        }
        Ok(())
    }
}
