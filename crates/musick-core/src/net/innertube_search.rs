use anyhow::Result;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use crate::domain::{SearchFilter, SearchResults, SearchSuggestion};
use crate::storage::config::{DEFAULT_CATALOG_REGION, normalize_catalog_region};

use super::innertube::{BASE_URL, InnerTubeClient};
use super::innertube_cache::merge_interleaved_playlists;
use super::parser;

impl InnerTubeClient {
    pub async fn suggest(
        &self,
        input: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Vec<SearchSuggestion>> {
        self.suggest_in_region(input, DEFAULT_CATALOG_REGION, cancel)
            .await
    }

    pub async fn suggest_in_region(
        &self,
        input: &str,
        region: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Vec<SearchSuggestion>> {
        let trimmed = input.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }
        let region_code = normalize_catalog_region(region);
        let body = json!({
            "context": Self::context_for_region(&region_code),
            "input": trimmed,
        });
        let url = format!("{BASE_URL}/music/get_search_suggestions?prettyPrint=false");
        let resp = self
            .net_client()
            .post_json_with_cancel(&url, &body, Some(Self::headers()), cancel)
            .await?;
        Ok(parser::parse_suggestions(&resp))
    }

    pub async fn search(&self, query: &str, filter: SearchFilter) -> Result<SearchResults> {
        self.search_in_region(query, filter, DEFAULT_CATALOG_REGION)
            .await
    }

    pub async fn search_in_region(
        &self,
        query: &str,
        filter: SearchFilter,
        region: &str,
    ) -> Result<SearchResults> {
        let trimmed = query.trim();
        let region_code = normalize_catalog_region(region);
        let cache_key = format!("{region_code}::{filter:?}::{}", trimmed.to_lowercase());
        if let Some(cached) = self.search_cache().get(&cache_key).await {
            return Ok(cached);
        }

        let parsed = match filter {
            SearchFilter::Playlists => {
                self.search_combined_playlists(trimmed, &region_code)
                    .await?
            }
            SearchFilter::All => self.search_all_hydrated(trimmed, &region_code).await?,
            _ => {
                self.search_single_filter(trimmed, filter, filter.innertube_params(), &region_code)
                    .await?
            }
        };

        self.search_cache().put(cache_key, parsed.clone()).await;
        Ok(parsed)
    }

    pub(super) async fn search_single_filter(
        &self,
        trimmed: &str,
        filter: SearchFilter,
        params: Option<&str>,
        region: &str,
    ) -> Result<SearchResults> {
        let mut body = json!({
            "context": Self::context_for_region(region),
            "query": trimmed,
        });
        if let Some(p) = params {
            body["params"] = Value::String(p.to_string());
        }
        let url = format!("{BASE_URL}/search?prettyPrint=false");
        let resp = self
            .net_client()
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_search_results(&resp, trimmed, filter))
    }

    async fn search_combined_playlists(
        &self,
        trimmed: &str,
        region: &str,
    ) -> Result<SearchResults> {
        let (featured_res, community_res) = tokio::join!(
            self.search_single_filter(
                trimmed,
                SearchFilter::Playlists,
                Some(SearchFilter::featured_playlists_params()),
                region,
            ),
            self.search_single_filter(
                trimmed,
                SearchFilter::Playlists,
                SearchFilter::Playlists.innertube_params(),
                region,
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
        self.search_more_in_region(query, filter, continuation, DEFAULT_CATALOG_REGION)
            .await
    }

    pub async fn search_more_in_region(
        &self,
        query: &str,
        filter: SearchFilter,
        continuation: &str,
        region: &str,
    ) -> Result<SearchResults> {
        let region_code = normalize_catalog_region(region);
        let body = json!({
            "context": Self::context_for_region(&region_code),
            "continuation": continuation,
        });
        let url = format!(
            "{BASE_URL}/search?ctoken={}&continuation={}&type=next&prettyPrint=false",
            urlencoding::encode(continuation),
            urlencoding::encode(continuation),
        );
        let resp = self
            .net_client()
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_search_continuation(&resp, query, filter))
    }
}
