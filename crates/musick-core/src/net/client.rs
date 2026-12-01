use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use reqwest::Client;
use reqwest::header::{ACCEPT_LANGUAGE, HeaderMap, HeaderValue, USER_AGENT};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

/// Shared, pooled, strictly cookie-less HTTP/2 client.
#[derive(Clone)]
pub struct NetClient {
    http: Client,
    api_semaphore: Arc<Semaphore>,
    media_semaphore: Arc<Semaphore>,
}

impl NetClient {
    pub fn new() -> Result<Self> {
        let mut headers = HeaderMap::new();
        headers.insert(
            USER_AGENT,
            HeaderValue::from_static(
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
            ),
        );
        headers.insert(ACCEPT_LANGUAGE, HeaderValue::from_static("en-US,en;q=0.9"));

        let http = Client::builder()
            .default_headers(headers)
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(18))
            .pool_max_idle_per_host(12)
            .pool_idle_timeout(Duration::from_secs(90))
            .tcp_keepalive(Duration::from_secs(60))
            .build()
            .context("failed to build cookie-less HTTP client")?;

        Ok(Self {
            http,
            api_semaphore: Arc::new(Semaphore::new(8)),
            media_semaphore: Arc::new(Semaphore::new(6)),
        })
    }

    pub async fn post_json<T: Serialize + ?Sized>(
        &self,
        url: &str,
        body: &T,
        extra_headers: Option<HeaderMap>,
    ) -> Result<Value> {
        self.post_json_with_cancel(url, body, extra_headers, None)
            .await
    }

    pub async fn post_json_with_cancel<T: Serialize + ?Sized>(
        &self,
        url: &str,
        body: &T,
        extra_headers: Option<HeaderMap>,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        let _permit = self.api_semaphore.acquire().await?;
        let mut last_err = None;

        for attempt in 0..3u32 {
            if cancel.is_some_and(CancellationToken::is_cancelled) {
                return Err(anyhow!("request cancelled"));
            }

            let mut req = self.http.post(url).json(body);
            if let Some(ref hdrs) = extra_headers {
                req = req.headers(hdrs.clone());
            }

            let send_res = match cancel {
                Some(tok) => tokio::select! {
                    () = tok.cancelled() => return Err(anyhow!("request cancelled")),
                    res = req.send() => res,
                },
                None => req.send().await,
            };

            match send_res {
                Ok(resp) => {
                    let status = resp.status();
                    if status.is_success() {
                        return resp.json::<Value>().await.context("invalid JSON response");
                    }
                    if status.is_server_error() || status.as_u16() == 429 {
                        last_err = Some(anyhow!("HTTP {status} from {url}"));
                    } else {
                        let text = resp.text().await.unwrap_or_default();
                        return Err(anyhow!(
                            "HTTP {status} from {url}: {}",
                            text.chars().take(180).collect::<String>()
                        ));
                    }
                }
                Err(err) => last_err = Some(err.into()),
            }

            let delay = Duration::from_millis(200 * (1u64 << attempt));
            match cancel {
                Some(tok) => tokio::select! {
                    () = tok.cancelled() => return Err(anyhow!("request cancelled")),
                    () = tokio::time::sleep(delay) => {}
                },
                None => tokio::time::sleep(delay).await,
            }
        }

        Err(last_err.unwrap_or_else(|| anyhow!("request failed for {url}")))
    }

    pub async fn get_json(&self, url: &str) -> Result<Value> {
        let _permit = self.api_semaphore.acquire().await?;
        let mut last_err = None;

        for attempt in 0..2u32 {
            match self.http.get(url).send().await {
                Ok(resp) => {
                    let status = resp.status();
                    if status.is_success() {
                        return Ok(resp.json::<Value>().await?);
                    }
                    if status.as_u16() == 404 {
                        return Err(anyhow!("not found (404)"));
                    }
                    last_err = Some(anyhow!("HTTP {status} from {url}"));
                }
                Err(err) => last_err = Some(err.into()),
            }
            tokio::time::sleep(Duration::from_millis(200 * (u64::from(attempt) + 1))).await;
        }

        Err(last_err.unwrap_or_else(|| anyhow!("GET failed for {url}")))
    }

    pub async fn get_bytes(&self, url: &str) -> Result<Vec<u8>> {
        let _permit = self.media_semaphore.acquire().await?;
        let resp = self
            .http
            .get(url)
            .timeout(Duration::from_secs(12))
            .send()
            .await?;
        if !resp.status().is_success() {
            return Err(anyhow!("media HTTP {}", resp.status()));
        }
        Ok(resp.bytes().await?.to_vec())
    }
}
