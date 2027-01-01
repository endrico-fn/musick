use std::path::Path;
use std::time::Duration;

use anyhow::{Result, anyhow};
use reqwest::header::{HeaderValue, USER_AGENT};
use tokio::fs;
use tokio::io::AsyncWriteExt;
use tokio_util::sync::CancellationToken;

use super::client::NetClient;

impl NetClient {
    /// Streams a remote audio stream to `dest` via a sibling `.part` file and atomic rename.
    pub async fn download_to_file<F>(
        &self,
        url: &str,
        dest: &Path,
        user_agent: Option<&str>,
        cancel: Option<&CancellationToken>,
        mut on_progress: F,
    ) -> Result<u64>
    where
        F: FnMut(u64, Option<u64>),
    {
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).await?;
        }
        let _permit = self.media_semaphore.acquire().await?;
        let mut req = self.http.get(url).timeout(Duration::from_secs(300));
        if let Some(ua) = user_agent
            && let Ok(val) = HeaderValue::from_str(ua)
        {
            req = req.header(USER_AGENT, val);
        }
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
        let mut file = fs::File::create(&part_path).await?;
        let mut written: u64 = 0;

        let stream_res: Result<()> = async {
            loop {
                if cancel.is_some_and(CancellationToken::is_cancelled) {
                    return Err(anyhow!("download cancelled"));
                }
                let next_chunk = match cancel {
                    Some(tok) => tokio::select! {
                        () = tok.cancelled() => return Err(anyhow!("download cancelled")),
                        c = resp.chunk() => c?,
                    },
                    None => resp.chunk().await?,
                };
                let Some(chunk) = next_chunk else {
                    break;
                };
                file.write_all(&chunk).await?;
                written = written.saturating_add(chunk.len() as u64);
                on_progress(written, total);
            }
            file.flush().await?;
            Ok(())
        }
        .await;

        drop(file);
        if let Err(err) = stream_res {
            let _ = fs::remove_file(&part_path).await;
            return Err(err);
        }

        if cfg!(target_os = "windows") && fs::try_exists(dest).await.unwrap_or(false) {
            let _ = fs::remove_file(dest).await;
        }
        if let Err(err) = fs::rename(&part_path, dest).await {
            let _ = fs::remove_file(&part_path).await;
            return Err(err.into());
        }
        Ok(written)
    }
}
