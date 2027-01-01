use std::collections::HashMap;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use serde_json::Value;

use crate::cache::TtlLruCache;
use crate::domain::Track;

use super::client::NetClient;

const META_UA: &str = "musick/0.2.0 (https://github.com/endrico-fn/musick)";
const CACHE_TTL: Duration = Duration::from_hours(6);
const GLOBAL_TIMEOUT: Duration = Duration::from_millis(2400);

/// Cookie-less global artist popularity ranker backed by `MusicBrainz` and `ListenBrainz`.
#[derive(Clone)]
pub struct GlobalMetadataRanker {
    net: NetClient,
    cache: TtlLruCache<String, Vec<String>>,
}

impl GlobalMetadataRanker {
    pub fn new(net: NetClient) -> Self {
        Self {
            net,
            cache: TtlLruCache::new(64, CACHE_TTL),
        }
    }

    pub async fn clear_cache(&self) {
        self.cache.clear().await;
    }

    pub async fn fetch_artist_top_titles(&self, artist_name: &str) -> Option<Vec<String>> {
        if artist_name.trim().is_empty() {
            return None;
        }
        tokio::time::timeout(GLOBAL_TIMEOUT, self.top_titles_for_artist(artist_name))
            .await
            .ok()
            .flatten()
            .filter(|titles| !titles.is_empty())
    }

    pub fn apply_rerank(tracks: &mut [Track], ranked_titles: &[String]) {
        if tracks.len() < 3 || ranked_titles.is_empty() {
            return;
        }
        apply_global_rerank(tracks, ranked_titles);
    }

    pub async fn rerank_artist_top_songs(&self, artist_name: &str, tracks: &mut [Track]) {
        if tracks.len() < 3 || artist_name.trim().is_empty() {
            return;
        }
        if let Some(ranked_titles) = self.fetch_artist_top_titles(artist_name).await {
            Self::apply_rerank(tracks, &ranked_titles);
        }
    }

    async fn top_titles_for_artist(&self, artist_name: &str) -> Option<Vec<String>> {
        let key = artist_name.trim().to_lowercase();
        if let Some(hit) = self.cache.get(&key).await {
            return Some(hit);
        }

        let mbid = self.resolve_musicbrainz_id(artist_name).await?;
        let url =
            format!("https://api.listenbrainz.org/1/popularity/top-recordings-for-artist/{mbid}");
        let raw = self.net.get_text(&url, Some(meta_headers())).await.ok()?;
        let val: Value = serde_json::from_str(&raw).ok()?;
        let titles = parse_listenbrainz_top_recordings(&val);
        if !titles.is_empty() {
            self.cache.put(key, titles.clone()).await;
        }
        Some(titles)
    }

    async fn resolve_musicbrainz_id(&self, artist_name: &str) -> Option<String> {
        let q = format!(r#"artist:"{}""#, artist_name.replace('"', ""));
        let url = format!(
            "https://musicbrainz.org/ws/2/artist/?query={}&limit=3&fmt=json",
            urlencoding::encode(&q)
        );
        let raw = self.net.get_text(&url, Some(meta_headers())).await.ok()?;
        let val: Value = serde_json::from_str(&raw).ok()?;
        let want = normalize_title(artist_name);
        let artists = val.get("artists").and_then(Value::as_array)?;
        for entry in artists {
            let name = entry.get("name").and_then(Value::as_str).unwrap_or("");
            if normalize_title(name) == want
                && let Some(id) = entry.get("id").and_then(Value::as_str)
            {
                return Some(id.to_string());
            }
        }
        artists
            .first()
            .and_then(|a| a.get("id"))
            .and_then(Value::as_str)
            .map(ToString::to_string)
    }
}

fn meta_headers() -> HeaderMap {
    let mut h = HeaderMap::new();
    h.insert(USER_AGENT, HeaderValue::from_static(META_UA));
    h
}

pub(crate) fn parse_listenbrainz_top_recordings(val: &Value) -> Vec<String> {
    let Some(arr) = val.as_array() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in arr.iter().take(40) {
        if let Some(name) = item.get("recording_name").and_then(Value::as_str) {
            let norm = normalize_title(name);
            if !norm.is_empty() && !out.contains(&norm) {
                out.push(norm);
            }
        }
    }
    out
}

pub(crate) fn apply_global_rerank(tracks: &mut [Track], global_ranked_titles: &[String]) {
    let rank_map: HashMap<&str, usize> = global_ranked_titles
        .iter()
        .enumerate()
        .map(|(idx, title)| (title.as_str(), idx))
        .collect();

    let mut scored: Vec<(usize, usize)> = tracks
        .iter()
        .enumerate()
        .map(|(orig_idx, track)| {
            let norm = normalize_title(&track.title);
            let global_rank = rank_map
                .get(norm.as_str())
                .copied()
                .unwrap_or(orig_idx + 18);
            let blended = global_rank * 65 + orig_idx * 35;
            (orig_idx, blended)
        })
        .collect();

    scored.sort_by_key(|&(orig, score)| (score, orig));
    let reordered: Vec<Track> = scored.into_iter().map(|(i, _)| tracks[i].clone()).collect();
    tracks.clone_from_slice(&reordered);
}

fn normalize_title(raw: &str) -> String {
    let lower = raw.to_lowercase();
    let stripped = lower.split(['(', '[']).next().unwrap_or(&lower);
    stripped
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c.is_whitespace() {
                c
            } else {
                ' '
            }
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::domain::{ArtworkAspect, Track, TrackSourceKind};

    use super::{apply_global_rerank, parse_listenbrainz_top_recordings};

    fn tr(id: &str, title: &str) -> Track {
        Track {
            id: id.to_string(),
            title: title.to_string(),
            artist: "Radiohead".to_string(),
            artist_id: None,
            album: None,
            album_id: None,
            duration_secs: 240,
            play_count: None,
            thumbnail_url: None,
            explicit: false,
            source_kind: TrackSourceKind::AudioTrack,
            artwork_aspect: ArtworkAspect::Square,
        }
    }

    #[test]
    fn reranks_artist_top_songs_using_global_recording_popularity() {
        let lb = json!([
            { "recording_name": "Creep", "total_listen_count": 900_000 },
            { "recording_name": "Paranoid Android", "total_listen_count": 750_000 },
            { "recording_name": "No Surprises", "total_listen_count": 700_000 }
        ]);
        let ranked = parse_listenbrainz_top_recordings(&lb);
        let mut tracks = vec![
            tr("1", "Random Viral Remix"),
            tr("2", "No Surprises"),
            tr("3", "Paranoid Android (Remastered)"),
            tr("4", "Creep"),
        ];
        apply_global_rerank(&mut tracks, &ranked);
        assert_eq!(tracks[0].id, "4");
        assert_eq!(tracks[1].id, "3");
    }
}
