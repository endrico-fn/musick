use std::time::Duration;

use anyhow::Result;
use reqwest::header::{HeaderMap, HeaderValue, ORIGIN, REFERER};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use crate::cache::TtlLruCache;
use crate::domain::{HomeFeed, SearchFilter, SearchResults, SearchSuggestion, Track};
use crate::storage::config::normalize_catalog_region;

use super::client::NetClient;
use super::global_meta::GlobalMetadataRanker;
use super::innertube_cache::{
    BrowseCache, append_unique_tracks, merge_interleaved_playlists, merge_unique_shelves,
};
use super::parser;

pub(crate) const BASE_URL: &str = "https://music.youtube.com/youtubei/v1";
const CLIENT_VERSION: &str = "1.20260301.01.00";
const CACHE_TTL: Duration = Duration::from_secs(300);
const MAX_SEARCH_CACHE: usize = 64;

#[derive(Clone)]
pub struct InnerTubeClient {
    net: NetClient,
    search_cache: TtlLruCache<String, SearchResults>,
    home_cache: TtlLruCache<String, HomeFeed>,
    browse_cache: BrowseCache,
    global_meta: GlobalMetadataRanker,
}

impl InnerTubeClient {
    pub fn new(net: NetClient) -> Self {
        let global_meta = GlobalMetadataRanker::new(net.clone());
        Self {
            net,
            search_cache: TtlLruCache::new(MAX_SEARCH_CACHE, CACHE_TTL),
            home_cache: TtlLruCache::new(8, CACHE_TTL),
            browse_cache: BrowseCache::new(CACHE_TTL),
            global_meta,
        }
    }

    pub(crate) const fn net_client(&self) -> &NetClient {
        &self.net
    }

    pub(crate) const fn browse_cache(&self) -> &BrowseCache {
        &self.browse_cache
    }

    pub(crate) const fn global_meta(&self) -> &GlobalMetadataRanker {
        &self.global_meta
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
        Self::context_for_region("US")
    }

    pub(crate) fn context_for_region(region: &str) -> Value {
        let gl = if region.eq_ignore_ascii_case("ZZ") {
            "US"
        } else {
            region
        };
        json!({
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": CLIENT_VERSION,
                "hl": "en",
                "gl": gl
            }
        })
    }

    pub(crate) async fn post_browse(&self, body: &Value) -> Result<Value> {
        let url = format!("{BASE_URL}/browse?prettyPrint=false");
        self.net.post_json(&url, body, Some(Self::headers())).await
    }

    /// Loads regional or global discovery data combining `FEmusic_home`, `FEmusic_charts`,
    /// and `FEmusic_explore` using the user's selected catalog region (default `US`).
    pub async fn get_home_feed(&self, force_refresh: bool, region: &str) -> Result<HomeFeed> {
        let region_code = normalize_catalog_region(region);
        if !force_refresh
            && let Some(cached) = self.home_cache.get(&region_code).await
            && (!cached.quick_picks.is_empty() || !cached.shelves.is_empty())
        {
            return Ok(cached);
        }

        let ctx = Self::context_for_region(&region_code);
        let home_body = json!({ "context": ctx, "browseId": "FEmusic_home" });
        let charts_body = json!({
            "context": ctx,
            "browseId": "FEmusic_charts",
            "formData": { "selectedValues": [region_code] },
        });
        let explore_body = json!({ "context": ctx, "browseId": "FEmusic_explore" });

        let (home_res, charts_res, explore_res) = tokio::join!(
            self.post_browse(&home_body),
            self.post_browse(&charts_body),
            self.post_browse(&explore_body),
        );

        let (mood_chips, curated_shelves) = home_res
            .map(|resp| parser::parse_home_curated_feed(&resp))
            .unwrap_or_default();
        let (chart_shelves, chart_pid, charts_err) = match charts_res {
            Ok(resp) => {
                let (s, p) = parser::parse_global_charts_feed(&resp);
                (s, p, None)
            }
            Err(err) => (Vec::new(), None, Some(err)),
        };
        let (explore_tracks, explore_shelves, moods, explore_err) = match explore_res {
            Ok(resp) => {
                let (t, s, m) = parser::parse_explore_feed(&resp);
                (t, s, m, None)
            }
            Err(err) => (Vec::new(), Vec::new(), Vec::new(), Some(err)),
        };

        if let (Some(err), Some(_)) = (charts_err, explore_err)
            && curated_shelves.is_empty()
        {
            return Err(err);
        }

        let mut quick_picks: Vec<Track> = Vec::new();
        if let Some(pid) = chart_pid
            && let Ok(detail) = self.get_playlist_first_page(&pid).await
        {
            append_unique_tracks(&mut quick_picks, detail.tracks, 16);
        }
        if quick_picks.len() < 12 {
            append_unique_tracks(&mut quick_picks, explore_tracks, 16);
        }

        let feed = HomeFeed {
            quick_picks,
            shelves: merge_unique_shelves([chart_shelves, curated_shelves, explore_shelves], 7),
            mood_chips,
            moods,
        };
        if !feed.quick_picks.is_empty() || !feed.shelves.is_empty() {
            self.home_cache.put(region_code, feed.clone()).await;
        }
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
        if let Some(cached) = self.search_cache.get(&cache_key).await {
            return Ok(cached);
        }

        let parsed = match filter {
            SearchFilter::Playlists => self.search_combined_playlists(trimmed).await?,
            SearchFilter::All => self.search_all_hydrated(trimmed).await?,
            _ => {
                self.search_single_filter(trimmed, filter, filter.innertube_params())
                    .await?
            }
        };

        self.search_cache.put(cache_key, parsed.clone()).await;
        Ok(parsed)
    }

    pub(super) async fn search_single_filter(
        &self,
        trimmed: &str,
        filter: SearchFilter,
        params: Option<&str>,
    ) -> Result<SearchResults> {
        let mut body = json!({
            "context": Self::context(),
            "query": trimmed,
        });
        if let Some(p) = params {
            body["params"] = Value::String(p.to_string());
        }
        let url = format!("{BASE_URL}/search?prettyPrint=false");
        let resp = self
            .net
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_search_results(&resp, trimmed, filter))
    }

    async fn search_combined_playlists(&self, trimmed: &str) -> Result<SearchResults> {
        let (featured_res, community_res) = tokio::join!(
            self.search_single_filter(
                trimmed,
                SearchFilter::Playlists,
                Some(SearchFilter::featured_playlists_params()),
            ),
            self.search_single_filter(
                trimmed,
                SearchFilter::Playlists,
                SearchFilter::Playlists.innertube_params(),
            ),
        );

        let (featured, community) = match (featured_res, community_res) {
            (Ok(f), Ok(c)) => (f, c),
            (Ok(f), Err(_)) => return Ok(f),
            (Err(_), Ok(c)) => return Ok(c),
            (Err(e), Err(_)) => return Err(e),
        };

        let mut merged = SearchResults {
            query: trimmed.to_string(),
            filter: SearchFilter::Playlists,
            continuation: community.continuation.or(featured.continuation),
            ..Default::default()
        };
        merge_interleaved_playlists(
            &mut merged.playlists,
            featured.playlists,
            community.playlists,
        );
        Ok(merged)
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

    pub async fn clear_caches(&self) {
        self.search_cache.clear().await;
        self.home_cache.clear().await;
        self.browse_cache.clear().await;
        self.global_meta.clear_cache().await;
    }
}
