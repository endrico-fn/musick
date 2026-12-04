use std::fmt::Write as _;
use std::time::Duration;

use anyhow::Result;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::cache::TtlLruCache;
use crate::domain::{Lyrics, Track};

use super::client::NetClient;
use super::innertube::InnerTubeClient;
use super::lyrics_match::{
    clean_query, primary_artist, select_best_lrclib_match, strip_artist_prefix,
};

const NEGATIVE_CACHE_TTL: Duration = Duration::from_hours(12);
const NEGATIVE_CACHE_CAP: usize = 128;

#[derive(Clone)]
pub struct LyricsClient {
    net: NetClient,
    innertube: InnerTubeClient,
    missing_cache: TtlLruCache<String, ()>,
}

impl LyricsClient {
    pub fn new(net: NetClient, innertube: InnerTubeClient) -> Self {
        Self {
            net,
            innertube,
            missing_cache: TtlLruCache::new(NEGATIVE_CACHE_CAP, NEGATIVE_CACHE_TTL),
        }
    }

    pub async fn clear_cache(&self) {
        self.missing_cache.clear().await;
    }

    pub async fn fetch(&self, track: &Track) -> Result<Option<Lyrics>> {
        self.missing_cache.retain_keys(|id| id != &track.id).await;
        self.fetch_with_cancel(track, None).await
    }

    pub async fn fetch_with_cancel(
        &self,
        track: &Track,
        cancel: Option<&CancellationToken>,
    ) -> Result<Option<Lyrics>> {
        if self.missing_cache.get(&track.id).await.is_some() {
            return Ok(None);
        }

        let clean_artist = clean_query(&track.artist);
        let main_artist = primary_artist(&clean_artist);
        let clean_title = strip_artist_prefix(&clean_query(&track.title), &main_artist);

        if let Some(hit) = self
            .try_exact(&clean_title, &clean_artist, track, cancel)
            .await
        {
            return Ok(Some(hit));
        }

        if main_artist != clean_artist
            && let Some(hit) = self
                .try_exact(&clean_title, &main_artist, track, cancel)
                .await
        {
            return Ok(Some(hit));
        }

        let search_url = format!(
            "https://lrclib.net/api/search?q={}",
            urlencoding::encode(&format!("{main_artist} {clean_title}"))
        );
        if let Ok(val) = self.net.get_json_with_cancel(&search_url, cancel).await
            && let Some(arr) = val.as_array()
            && let Some(best) = select_best_lrclib_match(arr, &clean_title, &main_artist, track)
            && let Some(parsed) = parse_lrclib_object(best, track)
        {
            return Ok(Some(parsed));
        }

        if let Ok(Some((plain, source))) = self.innertube.get_ytm_lyrics(&track.id, cancel).await {
            return Ok(Some(Lyrics {
                track_id: track.id.clone(),
                track_name: track.title.clone(),
                artist_name: track.artist.clone(),
                synced: Vec::new(),
                plain: Some(plain),
                instrumental: false,
                source,
            }));
        }

        if !cancel.is_some_and(CancellationToken::is_cancelled) {
            self.missing_cache.put(track.id.clone(), ()).await;
        }
        Ok(None)
    }

    async fn try_exact(
        &self,
        title: &str,
        artist: &str,
        track: &Track,
        cancel: Option<&CancellationToken>,
    ) -> Option<Lyrics> {
        let mut url = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(title),
            urlencoding::encode(artist),
        );
        if track.duration_secs > 0 {
            let _ = write!(url, "&duration={}", track.duration_secs);
        }
        let val = self.net.get_json_with_cancel(&url, cancel).await.ok()?;
        parse_lrclib_object(&val, track)
    }
}

fn parse_lrclib_object(val: &Value, track: &Track) -> Option<Lyrics> {
    let instrumental = val
        .get("instrumental")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let synced_raw = val.get("syncedLyrics").and_then(Value::as_str);
    let plain = val
        .get("plainLyrics")
        .and_then(Value::as_str)
        .map(ToString::to_string);
    let synced = synced_raw.map_or_default(Lyrics::parse_lrc);

    if !instrumental && synced.is_empty() && plain.is_none() {
        return None;
    }

    Some(Lyrics {
        track_id: track.id.clone(),
        track_name: val
            .get("trackName")
            .and_then(Value::as_str)
            .unwrap_or(&track.title)
            .to_string(),
        artist_name: val
            .get("artistName")
            .and_then(Value::as_str)
            .unwrap_or(&track.artist)
            .to_string(),
        synced,
        plain,
        instrumental,
        source: "LRCLIB".to_string(),
    })
}
