use std::fmt::Write as _;
use std::time::Duration;

use anyhow::Result;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde_json::Value;
use tokio_util::sync::CancellationToken;
use tracing::warn;

use crate::cache::TtlLruCache;
use crate::domain::{Lyrics, Track};

use super::client::NetClient;
use super::innertube::InnerTubeClient;
use super::lyrics_match::{
    clean_query, primary_artist, select_best_lrclib_match, strip_artist_prefix,
};

const NEGATIVE_CACHE_TTL: Duration = Duration::from_hours(12);
const NEGATIVE_CACHE_CAP: usize = 128;
const POSITIVE_CACHE_TTL: Duration = Duration::from_hours(6);
const POSITIVE_CACHE_CAP: usize = 64;

#[derive(Clone)]
pub struct LyricsClient {
    net: NetClient,
    innertube: InnerTubeClient,
    lyrics_cache: TtlLruCache<String, Lyrics>,
    missing_cache: TtlLruCache<String, ()>,
}

impl LyricsClient {
    pub fn new(net: NetClient, innertube: InnerTubeClient) -> Self {
        Self {
            net,
            innertube,
            lyrics_cache: TtlLruCache::new(POSITIVE_CACHE_CAP, POSITIVE_CACHE_TTL),
            missing_cache: TtlLruCache::new(NEGATIVE_CACHE_CAP, NEGATIVE_CACHE_TTL),
        }
    }

    pub async fn clear_cache(&self) {
        self.lyrics_cache.clear().await;
        self.missing_cache.clear().await;
    }

    pub async fn fetch(&self, track: &Track) -> Result<Option<Lyrics>> {
        self.missing_cache.remove(&track.id).await;
        self.fetch_with_cancel(track, None).await
    }

    pub async fn fetch_with_cancel(
        &self,
        track: &Track,
        cancel: Option<&CancellationToken>,
    ) -> Result<Option<Lyrics>> {
        if let Some(hit) = self.lyrics_cache.get(&track.id).await {
            return Ok(Some(hit));
        }
        if self.missing_cache.get(&track.id).await.is_some() {
            return Ok(None);
        }

        let clean_artist = clean_query(&track.artist);
        let main_artist = primary_artist(&clean_artist);
        let clean_title = strip_artist_prefix(&clean_query(&track.title), &main_artist);
        let mut transient_error = false;

        let exact_fallback = self
            .lookup_lrclib_exact(
                &clean_title,
                &clean_artist,
                &main_artist,
                track,
                cancel,
                &mut transient_error,
            )
            .await;

        let found = if exact_fallback
            .as_ref()
            .is_some_and(|h| h.instrumental || has_word_timings(h))
        {
            exact_fallback
        } else {
            let upgraded = self
                .lookup_lrclib_search(
                    &clean_title,
                    &main_artist,
                    track,
                    exact_fallback.is_some(),
                    cancel,
                    &mut transient_error,
                )
                .await;
            match upgraded.or(exact_fallback) {
                Some(hit) => Some(hit),
                None => {
                    self.lookup_ytm_fallback(track, cancel, &mut transient_error)
                        .await
                }
            }
        };

        if let Some(hit) = found {
            self.lyrics_cache.put(track.id.clone(), hit.clone()).await;
            return Ok(Some(hit));
        }

        if !transient_error && !cancel.is_some_and(CancellationToken::is_cancelled) {
            self.missing_cache.put(track.id.clone(), ()).await;
        }
        Ok(None)
    }

    async fn lookup_lrclib_exact(
        &self,
        clean_title: &str,
        clean_artist: &str,
        main_artist: &str,
        track: &Track,
        cancel: Option<&CancellationToken>,
        transient_error: &mut bool,
    ) -> Option<Lyrics> {
        let mut fallback: Option<Lyrics> = None;
        for (artist, label) in [(clean_artist, "exact"), (main_artist, "artist-normalized")] {
            if label == "artist-normalized" && (fallback.is_some() || main_artist == clean_artist) {
                break;
            }
            match self.try_exact(clean_title, artist, track, cancel).await {
                Ok(Some(hit)) if hit.instrumental || has_word_timings(&hit) => return Some(hit),
                Ok(Some(hit)) => fallback = Some(hit),
                Ok(None) => {}
                Err(err) => {
                    *transient_error = true;
                    warn!(track_id = %track.id, error = %err, "LRCLIB {label} lookup failed");
                }
            }
        }
        fallback
    }

    async fn lookup_lrclib_search(
        &self,
        clean_title: &str,
        main_artist: &str,
        track: &Track,
        require_word_sync: bool,
        cancel: Option<&CancellationToken>,
        transient_error: &mut bool,
    ) -> Option<Lyrics> {
        let raw_query = format!("{main_artist} {clean_title}");
        let q = urlencoding::encode(&raw_query);
        let search_url = format!("https://lrclib.net/api/search?q={q}");
        match self.get_lrclib_json(&search_url, cancel).await {
            Ok(val) => {
                let best =
                    select_best_lrclib_match(val.as_array()?, clean_title, main_artist, track)?;
                let parsed = parse_lrclib_object(best, track)?;
                (!require_word_sync || has_word_timings(&parsed)).then_some(parsed)
            }
            Err(err) => {
                *transient_error = true;
                warn!(track_id = %track.id, error = %err, "LRCLIB search failed");
                None
            }
        }
    }

    async fn lookup_ytm_fallback(
        &self,
        track: &Track,
        cancel: Option<&CancellationToken>,
        transient_error: &mut bool,
    ) -> Option<Lyrics> {
        match self.innertube.get_ytm_lyrics(&track.id, cancel).await {
            Ok(Some((plain, source))) => Some(Lyrics {
                track_id: track.id.clone(),
                track_name: track.title.clone(),
                artist_name: track.artist.clone(),
                synced: Vec::new(),
                plain: Some(plain),
                instrumental: false,
                source,
            }),
            Ok(None) => None,
            Err(err) => {
                *transient_error = true;
                warn!(track_id = %track.id, error = %err, "YouTube Music lyrics fallback failed");
                None
            }
        }
    }

    async fn try_exact(
        &self,
        title: &str,
        artist: &str,
        track: &Track,
        cancel: Option<&CancellationToken>,
    ) -> Result<Option<Lyrics>> {
        let mut url = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(title),
            urlencoding::encode(artist),
        );
        if track.duration_secs > 0 {
            let _ = write!(url, "&duration={}", track.duration_secs);
        }
        let val = match self.get_lrclib_json(&url, cancel).await {
            Ok(val) => val,
            Err(err) if err.to_string().contains("not found (404)") => return Ok(None),
            Err(err) => return Err(err),
        };
        Ok(parse_lrclib_object(&val, track))
    }

    /// LRCLIB asks clients to identify themselves; anonymous browser UAs share a
    /// much tighter generic rate limit and have no contact path for issues.
    async fn get_lrclib_json(
        &self,
        url: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        self.net
            .get_json_with_headers(url, lrclib_headers(), cancel)
            .await
    }
}

fn lrclib_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    let value = HeaderValue::from_static("musick/0.2.0 (https://github.com/endrico-fn/musick)");
    headers.insert(HeaderName::from_static("lrclib-client"), value.clone());
    headers.insert(HeaderName::from_static("x-user-agent"), value);
    headers
}

fn has_word_timings(lyrics: &Lyrics) -> bool {
    lyrics.synced.iter().any(|line| !line.words.is_empty())
}

fn parse_lrclib_object(val: &Value, track: &Track) -> Option<Lyrics> {
    let instrumental = val
        .get("instrumental")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let has_word_sync = val
        .get("hasWordSync")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let synced_raw = val.get("syncedLyrics").and_then(Value::as_str);
    let plain = val
        .get("plainLyrics")
        .and_then(Value::as_str)
        .map(ToString::to_string);

    // LRCLIB exposes word timings through the `lyricsfile` YAML payload; parse it
    // whenever present even if `hasWordSync` was omitted on search responses.
    let mut synced = val
        .get("lyricsfile")
        .and_then(Value::as_str)
        .filter(|s| has_word_sync || !s.trim().is_empty())
        .map(Lyrics::parse_lyricsfile)
        .unwrap_or_default();
    if synced.is_empty() {
        synced = synced_raw.map_or_default(|raw| {
            if raw.contains("<tt") || raw.contains("<p begin=") {
                Lyrics::parse_ttml(raw)
            } else {
                Lyrics::parse_lrc(raw)
            }
        });
    }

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
