use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use reqwest::Client;
use reqwest::header::{ACCEPT_LANGUAGE, HeaderMap, HeaderValue, USER_AGENT};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

const MAX_ATTEMPTS: u32 = 3;

#[cfg(target_os = "windows")]
const DEFAULT_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

#[cfg(not(target_os = "windows"))]
const DEFAULT_USER_AGENT: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

/// Shared, pooled, strictly cookie-less HTTP/2 client.
#[derive(Clone)]
pub struct NetClient {
    pub(super) http: Client,
    api_semaphore: Arc<Semaphore>,
    pub(super) media_semaphore: Arc<Semaphore>,
}

impl NetClient {
    pub fn new() -> Result<Self> {
        let mut headers = HeaderMap::new();
        headers.insert(USER_AGENT, HeaderValue::from_static(DEFAULT_USER_AGENT));
        headers.insert(ACCEPT_LANGUAGE, HeaderValue::from_static("en-US,en;q=0.9"));

        let http = Client::builder()
            .default_headers(headers)
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(18))
            .pool_max_idle_per_host(12)
            .pool_idle_timeout(Duration::from_secs(90))
            .tcp_keepalive(Duration::from_secs(60))
            .http2_keep_alive_interval(Duration::from_secs(30))
            .http2_keep_alive_while_idle(true)
            .http2_adaptive_window(true)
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
        let mut last_err = None;

        for attempt in 0..MAX_ATTEMPTS {
            if cancel.is_some_and(CancellationToken::is_cancelled) {
                return Err(anyhow!("request cancelled"));
            }

            let send_res = {
                let _permit = self.api_semaphore.acquire().await?;
                let mut req = self.http.post(url).json(body);
                if let Some(ref hdrs) = extra_headers {
                    req = req.headers(hdrs.clone());
                }
                send_with_cancel(req, cancel).await?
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

            if attempt + 1 < MAX_ATTEMPTS {
                sleep_with_cancel(Duration::from_millis(200 * (1u64 << attempt)), cancel).await?;
            }
        }

        Err(last_err.unwrap_or_else(|| anyhow!("request failed for {url}")))
    }

    pub async fn post_form_with_cancel(
        &self,
        url: &str,
        form: &[(&str, &str)],
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        let mut last_err = None;

        for attempt in 0..MAX_ATTEMPTS {
            if cancel.is_some_and(CancellationToken::is_cancelled) {
                return Err(anyhow!("request cancelled"));
            }

            let send_res = {
                let _permit = self.api_semaphore.acquire().await?;
                send_with_cancel(self.http.post(url).form(form), cancel).await?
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
                        return Err(anyhow!("HTTP {status} from {url}"));
                    }
                }
                Err(err) => last_err = Some(err.into()),
            }

            if attempt + 1 < MAX_ATTEMPTS {
                sleep_with_cancel(Duration::from_millis(350 * (1u64 << attempt)), cancel).await?;
            }
        }

        Err(last_err.unwrap_or_else(|| anyhow!("POST form failed for {url}")))
    }

    pub async fn get_json_with_cancel(
        &self,
        url: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        self.get_json_inner(url, None, cancel).await
    }

    /// GET with request-scoped headers (e.g. LRCLIB client identification).
    pub async fn get_json_with_headers(
        &self,
        url: &str,
        headers: HeaderMap,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        self.get_json_inner(url, Some(headers), cancel).await
    }

    async fn get_json_inner(
        &self,
        url: &str,
        extra_headers: Option<HeaderMap>,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        let mut last_err = None;

        for attempt in 0..MAX_ATTEMPTS {
            if cancel.is_some_and(CancellationToken::is_cancelled) {
                return Err(anyhow!("request cancelled"));
            }

            let send_res = {
                let _permit = self.api_semaphore.acquire().await?;
                let mut req = self.http.get(url);
                if let Some(ref hdrs) = extra_headers {
                    req = req.headers(hdrs.clone());
                }
                send_with_cancel(req, cancel).await?
            };

            match send_res {
                Ok(resp) => {
                    let status = resp.status();
                    if status.is_success() {
                        return Ok(resp.json::<Value>().await?);
                    }
                    if status.as_u16() == 404 {
                        return Err(anyhow!("not found (404)"));
                    }
                    if status.is_server_error() || status.as_u16() == 429 {
                        let retry_after = parse_retry_after(&resp);
                        last_err = Some(anyhow!("HTTP {status} from {url}"));
                        if attempt + 1 < MAX_ATTEMPTS {
                            let delay = retry_after
                                .unwrap_or_else(|| Duration::from_millis(250 * (1u64 << attempt)));
                            sleep_with_cancel(delay.min(Duration::from_secs(5)), cancel).await?;
                        }
                        continue;
                    }
                    return Err(anyhow!("HTTP {status} from {url}"));
                }
                Err(err) => last_err = Some(err.into()),
            }

            if attempt + 1 < MAX_ATTEMPTS {
                sleep_with_cancel(Duration::from_millis(250 * (1u64 << attempt)), cancel).await?;
            }
        }

        Err(last_err.unwrap_or_else(|| anyhow!("GET failed for {url}")))
    }

    pub async fn get_text(&self, url: &str, extra_headers: Option<HeaderMap>) -> Result<String> {
        let _permit = self.api_semaphore.acquire().await?;
        let mut req = self.http.get(url).timeout(Duration::from_secs(12));
        if let Some(hdrs) = extra_headers {
            req = req.headers(hdrs);
        }
        let resp = req.send().await?;
        let status = resp.status();
        if !status.is_success() {
            return Err(anyhow!("HTTP {status} from {url}"));
        }
        resp.text().await.context("invalid UTF-8 text response")
    }

    /// Verifies that the media CDN accepts an un-ranged GET (matching `libmpv`/`FFmpeg`'s actual open
    /// request). Sending `Range: bytes=0-0` produces false-positive HTTP 206 on PO-token-gated
    /// streams that subsequently fail with HTTP 403 (`err_code=-13`) in `libmpv`.
    pub async fn probe_stream_open(&self, url: &str, user_agent: Option<&str>) -> bool {
        let Ok(_permit) = self.media_semaphore.acquire().await else {
            return false;
        };
        let mut req = self.http.get(url).timeout(Duration::from_secs(6));
        if let Some(ua) = user_agent
            && let Ok(val) = HeaderValue::from_str(ua)
        {
            req = req.header(USER_AGENT, val);
        }
        let Ok(resp) = req.send().await else {
            return false;
        };
        let ok = resp.status().is_success();
        drop(resp);
        ok
    }
}

async fn send_with_cancel(
    req: reqwest::RequestBuilder,
    cancel: Option<&CancellationToken>,
) -> Result<std::result::Result<reqwest::Response, reqwest::Error>> {
    match cancel {
        Some(tok) => tokio::select! {
            () = tok.cancelled() => Err(anyhow!("request cancelled")),
            res = req.send() => Ok(res),
        },
        None => Ok(req.send().await),
    }
}

fn parse_retry_after(resp: &reqwest::Response) -> Option<Duration> {
    let raw = resp
        .headers()
        .get(reqwest::header::RETRY_AFTER)?
        .to_str()
        .ok()?;
    let secs = raw.trim().parse::<u64>().ok()?;
    Some(Duration::from_secs(secs))
}

async fn sleep_with_cancel(delay: Duration, cancel: Option<&CancellationToken>) -> Result<()> {
    if let Some(tok) = cancel {
        tokio::select! {
            () = tok.cancelled() => Err(anyhow!("request cancelled")),
            () = tokio::time::sleep(delay) => Ok(()),
        }
    } else {
        tokio::time::sleep(delay).await;
        Ok(())
    }
}
