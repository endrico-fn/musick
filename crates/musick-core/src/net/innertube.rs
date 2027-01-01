use std::path::PathBuf;
use std::time::Duration;

use anyhow::Result;
use reqwest::header::{HeaderMap, HeaderValue, ORIGIN, REFERER};
use serde_json::{Value, json};

use crate::cache::TtlLruCache;
use crate::domain::{HomeFeed, SearchResults, Track};
use crate::storage::DiskCache;
use crate::storage::config::normalize_catalog_region;

use super::client::NetClient;
use super::global_meta::GlobalMetadataRanker;
use super::innertube_cache::{BrowseCache, append_unique_tracks, merge_unique_shelves};
use super::parser;

pub(crate) const BASE_URL: &str = "https://music.youtube.com/youtubei/v1";
const CLIENT_VERSION: &str = "1.20260301.01.00";
const CACHE_TTL: Duration = Duration::from_secs(300);
const MAX_SEARCH_CACHE: usize = 64;
const MAX_DISK_CACHE_BYTES: u64 = 32 * 1024 * 1024;
const MAX_DISK_CACHE_FILES: usize = 256;

#[derive(Clone)]
pub struct InnerTubeClient {
    net: NetClient,
    search_cache: TtlLruCache<String, SearchResults>,
    browse_cache: BrowseCache,
    global_meta: GlobalMetadataRanker,
}

impl InnerTubeClient {
    pub fn new(net: NetClient) -> Self {
        Self::build(net, None)
    }

    pub fn with_disk_cache(net: NetClient, cache_dir: PathBuf) -> Self {
        Self::build(
            net,
            Some(DiskCache::new(
                cache_dir,
                MAX_DISK_CACHE_BYTES,
                MAX_DISK_CACHE_FILES,
            )),
        )
    }

    fn build(net: NetClient, disk_cache: Option<DiskCache>) -> Self {
        let global_meta = GlobalMetadataRanker::new(net.clone());
        Self {
            net,
            search_cache: TtlLruCache::new(MAX_SEARCH_CACHE, CACHE_TTL),
            browse_cache: BrowseCache::with_disk(CACHE_TTL, disk_cache),
            global_meta,
        }
    }

    pub fn prune_disk_cache(&self) {
        self.browse_cache.prune_disk();
    }

    pub(crate) const fn net_client(&self) -> &NetClient {
        &self.net
    }

    pub(crate) const fn browse_cache(&self) -> &BrowseCache {
        &self.browse_cache
    }

    pub(crate) const fn search_cache(&self) -> &TtlLruCache<String, SearchResults> {
        &self.search_cache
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
            && let Some(cached) = self.browse_cache.get_home(&region_code).await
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

        let (mood_chips, curated_shelves) =
            home_res.map_or_default(|resp| parser::parse_home_curated_feed(&resp));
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
            self.browse_cache.put_home(region_code, feed.clone()).await;
        }
        Ok(feed)
    }

    pub async fn clear_caches(&self) {
        self.search_cache.clear().await;
        self.browse_cache.clear().await;
        self.global_meta.clear_cache().await;
    }
}
