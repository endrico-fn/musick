use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::Duration;

use anyhow::{Result, anyhow};
use tokio_util::sync::CancellationToken;

use super::client::NetClient;

impl NetClient {
    /// Streams a remote audio stream to `dest` via a sibling `.part` file and atomic rename.
    pub async fn download_to_file<F>(
        &self,
        url: &str,
        dest: &Path,
        cancel: Option<&CancellationToken>,
        mut on_progress: F,
    ) -> Result<u64>
    where
        F: FnMut(u64, Option<u64>),
    {
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        let _permit = self.media_semaphore.acquire().await?;
        let req = self.http.get(url).timeout(Duration::from_secs(300));
        let mut resp = match cancel {
            Some(tok) => tokio::select! {
                () = tok.cancelled() => return Err(anyhow!("download cancelled")),
                res = req.send() => res?,
            },
            None => req.send().await?,
        };
        let status = resp.status();
        if !status.is_success() {
            return Err(anyhow!("download failed with HTTP {status}"));
        }

        let total = resp.content_length();
        let part_path = dest.with_extension("part");
        let mut file = File::create(&part_path)?;
        let mut written: u64 = 0;

        loop {
            if cancel.is_some_and(CancellationToken::is_cancelled) {
                drop(file);
                let _ = fs::remove_file(&part_path);
                return Err(anyhow!("download cancelled"));
            }
            let next_chunk = match cancel {
                Some(tok) => tokio::select! {
                    () = tok.cancelled() => {
                        drop(file);
                        let _ = fs::remove_file(&part_path);
                        return Err(anyhow!("download cancelled"));
                    }
                    c = resp.chunk() => c?,
                },
                None => resp.chunk().await?,
            };
            let Some(chunk) = next_chunk else {
                break;
            };
            file.write_all(&chunk)?;
            written = written.saturating_add(chunk.len() as u64);
            on_progress(written, total);
        }
        file.flush()?;
        drop(file);

        if cfg!(target_os = "windows") && dest.exists() {
            let _ = fs::remove_file(dest);
        }
        fs::rename(&part_path, dest)?;
        Ok(written)
    }
}
