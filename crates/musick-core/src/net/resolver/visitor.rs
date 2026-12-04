use std::sync::Arc;
use std::time::{Duration, Instant};

use reqwest::header::{HeaderMap, HeaderValue, ORIGIN, REFERER};
use serde_json::{Value, json};
use tokio::sync::RwLock;

use crate::net::NetClient;

const VISITOR_TTL: Duration = Duration::from_hours(1);
const VISITOR_URLS: [&str; 2] = [
    "https://youtubei.googleapis.com/youtubei/v1/visitor_id?prettyPrint=false",
    "https://music.youtube.com/youtubei/v1/visitor_id?prettyPrint=false",
];

/// Strictly cookie-less anonymous `visitorData` session cache for `InnerTube` player requests.
#[derive(Clone, Default)]
pub(crate) struct VisitorDataCache {
    inner: Arc<RwLock<Option<(Instant, String)>>>,
}

impl VisitorDataCache {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) async fn get_or_fetch(&self, net: &NetClient) -> Option<String> {
        if let Some((ts, id)) = self.inner.read().await.as_ref()
            && ts.elapsed() < VISITOR_TTL
        {
            return Some(id.clone());
        }

        let fetched = fetch_visitor_data(net).await?;
        *self.inner.write().await = Some((Instant::now(), fetched.clone()));
        Some(fetched)
    }

    pub(crate) async fn invalidate(&self) {
        *self.inner.write().await = None;
    }
}

async fn fetch_visitor_data(net: &NetClient) -> Option<String> {
    let body = json!({
        "context": {
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": "1.20260301.01.00",
                "hl": "en",
                "gl": "US"
            }
        }
    });
    let mut headers = HeaderMap::new();
    headers.insert(
        ORIGIN,
        HeaderValue::from_static("https://music.youtube.com"),
    );
    headers.insert(
        REFERER,
        HeaderValue::from_static("https://music.youtube.com/"),
    );
    headers.insert("X-YouTube-Client-Name", HeaderValue::from_static("67"));

    for url in VISITOR_URLS {
        if let Ok(resp) = net.post_json(url, &body, Some(headers.clone())).await
            && let Some(id) = parse_visitor_data(&resp)
        {
            return Some(id);
        }
    }
    None
}

pub(crate) fn parse_visitor_data(root: &Value) -> Option<String> {
    root.pointer("/responseContext/visitorData")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 256 && s.is_ascii())
        .map(ToString::to_string)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::parse_visitor_data;

    #[test]
    fn extracts_valid_anonymous_visitor_data() {
        let ok = json!({ "responseContext": { "visitorData": "Cgt1234567890_abc%3D%3D" } });
        assert_eq!(
            parse_visitor_data(&ok).as_deref(),
            Some("Cgt1234567890_abc%3D%3D")
        );
        let empty = json!({ "responseContext": { "visitorData": "   " } });
        assert_eq!(parse_visitor_data(&empty), None);
    }
}
