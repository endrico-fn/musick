use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;
use reqwest::header::{HeaderMap, HeaderValue, ORIGIN, REFERER};
use serde_json::{Value, json};
use tokio::sync::RwLock;
use tokio_util::sync::CancellationToken;

use crate::domain::{
    AlbumDetail, ArtistProfile, HomeFeed, PlaylistDetail, SearchFilter, SearchResults,
    SearchSuggestion, Track,
};

use super::client::NetClient;
use super::parser;

const BASE_URL: &str = "https://music.youtube.com/youtubei/v1";
const CLIENT_VERSION: &str = "1.20250303.01.00";
const CACHE_TTL: Duration = Duration::from_secs(300);

#[derive(Clone)]
pub struct InnerTubeClient {
    net: NetClient,
    search_cache: Arc<RwLock<HashMap<String, (Instant, SearchResults)>>>,
    home_cache: Arc<RwLock<Option<(Instant, HomeFeed)>>>,
}

impl InnerTubeClient {
    pub fn new(net: NetClient) -> Self {
        Self {
            net,
            search_cache: Arc::new(RwLock::new(HashMap::new())),
            home_cache: Arc::new(RwLock::new(None)),
        }
    }

    pub(crate) fn headers() -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert(
            ORIGIN,
            HeaderValue::from_static("https://music.youtube.com"),
        );
        h.insert(
            REFERER,
            HeaderValue::from_static("https://music.youtube.com/"),
        );
        h.insert("X-YouTube-Client-Name", HeaderValue::from_static("67"));
        h.insert(
            "X-YouTube-Client-Version",
            HeaderValue::from_static(CLIENT_VERSION),
        );
        h
    }

    pub(crate) fn context() -> Value {
        json!({
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": CLIENT_VERSION,
                "hl": "en",
                "gl": "US"
            }
        })
    }

    pub async fn get_home_feed(&self) -> Result<HomeFeed> {
        if let Some((ts, cached)) = self.home_cache.read().await.as_ref()
            && ts.elapsed() < CACHE_TTL
            && (!cached.quick_picks.is_empty() || !cached.shelves.is_empty())
        {
            return Ok(cached.clone());
        }

        let body = json!({
            "context": Self::context(),
            "browseId": "FEmusic_home",
        });
        let url = format!("{BASE_URL}/browse?prettyPrint=false");
        let mut feed = match self.net.post_json(&url, &body, Some(Self::headers())).await {
            Ok(resp) => parser::parse_home_feed(&resp),
            Err(_) => HomeFeed::default(),
        };

        if feed.quick_picks.is_empty()
            && let Ok(fallback) = self
                .search("trending music official audio", SearchFilter::Songs)
                .await
        {
            feed.quick_picks = fallback.songs.into_iter().take(12).collect();
        }

        *self.home_cache.write().await = Some((Instant::now(), feed.clone()));
        Ok(feed)
    }

    pub async fn suggest(
        &self,
        input: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Vec<SearchSuggestion>> {
        let trimmed = input.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }
        let body = json!({
            "context": Self::context(),
            "input": trimmed,
        });
        let url = format!("{BASE_URL}/music/get_search_suggestions?prettyPrint=false");
        let resp = self
            .net
            .post_json_with_cancel(&url, &body, Some(Self::headers()), cancel)
            .await?;
        Ok(parser::parse_suggestions(&resp))
    }

    pub async fn search(&self, query: &str, filter: SearchFilter) -> Result<SearchResults> {
        let trimmed = query.trim();
        let cache_key = format!("{filter:?}::{trimmed}");
        if let Some((ts, cached)) = self.search_cache.read().await.get(&cache_key)
            && ts.elapsed() < CACHE_TTL
        {
            return Ok(cached.clone());
        }

        let mut body = json!({
            "context": Self::context(),
            "query": trimmed,
        });
        if let Some(params) = filter.innertube_params() {
            body["params"] = Value::String(params.to_string());
        }

        let url = format!("{BASE_URL}/search?prettyPrint=false");
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        let parsed = parser::parse_search_results(&resp, trimmed, filter);

        let mut guard = self.search_cache.write().await;
        if guard.len() > 48 {
            guard.clear();
        }
        guard.insert(cache_key, (Instant::now(), parsed.clone()));
        Ok(parsed)
    }

    pub async fn search_more(
        &self,
        query: &str,
        filter: SearchFilter,
        continuation: &str,
    ) -> Result<SearchResults> {
        let body = json!({
            "context": Self::context(),
            "continuation": continuation,
        });
        let url = format!(
            "{BASE_URL}/search?ctoken={}&continuation={}&type=next&prettyPrint=false",
            urlencoding::encode(continuation),
            urlencoding::encode(continuation),
        );
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_search_continuation(&resp, query, filter))
    }

    pub async fn get_album(&self, browse_id: &str) -> Result<AlbumDetail> {
        let body = json!({
            "context": Self::context(),
            "browseId": browse_id,
        });
        let url = format!("{BASE_URL}/browse?prettyPrint=false");
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_album_detail(&resp, browse_id))
    }

    pub async fn get_playlist(&self, playlist_id: &str) -> Result<PlaylistDetail> {
        let browse_id = if playlist_id.starts_with("VL") {
            playlist_id.to_string()
        } else {
            format!("VL{playlist_id}")
        };
        let body = json!({
            "context": Self::context(),
            "browseId": browse_id,
        });
        let url = format!("{BASE_URL}/browse?prettyPrint=false");
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_playlist_detail(&resp, playlist_id))
    }

    pub async fn get_artist(&self, browse_id: &str) -> Result<ArtistProfile> {
        let body = json!({
            "context": Self::context(),
            "browseId": browse_id,
        });
        let url = format!("{BASE_URL}/browse?prettyPrint=false");
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_artist_profile(&resp, browse_id))
    }

    pub async fn get_radio(&self, video_id: &str) -> Result<Vec<Track>> {
        let body = json!({
            "context": Self::context(),
            "videoId": video_id,
            "playlistId": format!("RDAMVM{video_id}"),
            "isAudioOnly": true,
        });
        let url = format!("{BASE_URL}/next?prettyPrint=false");
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_radio_tracks(&resp))
    }

    pub async fn clear_caches(&self) {
        self.search_cache.write().await.clear();
        *self.home_cache.write().await = None;
    }
}
