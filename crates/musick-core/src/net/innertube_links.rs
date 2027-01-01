use anyhow::Result;
use serde_json::json;
use tokio_util::sync::CancellationToken;

use crate::domain::{SearchFilter, SearchResults, Track, TrackLinks};

use super::innertube::{BASE_URL, InnerTubeClient};
use super::parser;

impl InnerTubeClient {
    /// Fetches native `YouTube` Music lyrics via `/next` -> `MPLYt_...` -> `/browse` fallback.
    pub async fn get_ytm_lyrics(
        &self,
        video_id: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Option<(String, String)>> {
        let next_body = json!({
            "context": Self::context(),
            "videoId": video_id,
            "isAudioOnly": true,
        });
        let next_url = format!("{BASE_URL}/next?prettyPrint=false");
        let next_resp = self
            .net_client()
            .post_json_with_cancel(&next_url, &next_body, Some(Self::headers()), cancel)
            .await?;

        let Some(lyrics_bid) = parser::parse_watch_next_lyrics_browse_id(&next_resp) else {
            return Ok(None);
        };

        let browse_body = json!({
            "context": Self::context(),
            "browseId": lyrics_bid,
        });
        let browse_url = format!("{BASE_URL}/browse?prettyPrint=false");
        let browse_resp = self
            .net_client()
            .post_json_with_cancel(&browse_url, &browse_body, Some(Self::headers()), cancel)
            .await?;

        Ok(parser::parse_ytm_lyrics_browse(&browse_resp))
    }

    /// Resolves missing `artist_id` / `album_id` links for a track so control-bar navigation works
    /// even for legacy saved tracks or videos missing browse IDs in list responses.
    pub async fn resolve_track_links(&self, track: &Track) -> Result<TrackLinks> {
        let mut links = TrackLinks {
            artist_id: track.artist_id.clone(),
            album: track.album.clone(),
            album_id: track.album_id.clone(),
        };
        if links.artist_id.is_some() && links.album_id.is_some() {
            return Ok(links);
        }

        if let Some(cached) = self.browse_cache().get_links(&track.id).await {
            if links.artist_id.is_none() {
                links.artist_id = cached.artist_id;
            }
            if links.album_id.is_none() {
                links.album_id = cached.album_id;
                if links.album.is_none() {
                    links.album = cached.album;
                }
            }
            if links.artist_id.is_some() && links.album_id.is_some() {
                return Ok(links);
            }
        }

        let next_body = json!({
            "context": Self::context(),
            "videoId": track.id,
            "isAudioOnly": true,
        });
        let url = format!("{BASE_URL}/next?prettyPrint=false");
        if let Ok(resp) = self
            .net_client()
            .post_json(&url, &next_body, Some(Self::headers()))
            .await
        {
            let found = parser::parse_watch_next_track_links(&resp, &track.id);
            if links.artist_id.is_none() {
                links.artist_id = found.artist_id;
            }
            if links.album_id.is_none() {
                links.album_id = found.album_id;
                if links.album.is_none() {
                    links.album = found.album;
                }
            }
        }

        if links.artist_id.is_none() || links.album_id.is_none() {
            let clean_title = normalize_match_text(&track.title);
            let search_title = if clean_title.is_empty() {
                track.title.as_str()
            } else {
                clean_title.as_str()
            };
            let query = format!("{} {search_title}", track.artist);
            if let Ok(res) = self.search(&query, SearchFilter::Songs).await {
                let candidate = pick_matching_song(track, links.artist_id.as_deref(), &res.songs);

                if let Some(m) = candidate {
                    if links.artist_id.is_none() {
                        links.artist_id.clone_from(&m.artist_id);
                    }
                    if links.album_id.is_none() {
                        links.album_id.clone_from(&m.album_id);
                        if links.album.is_none() {
                            links.album.clone_from(&m.album);
                        }
                    }
                }
            }
        }

        if links.artist_id.is_some() || links.album_id.is_some() {
            self.browse_cache()
                .put_links(track.id.clone(), links.clone())
                .await;
        }

        Ok(links)
    }

    /// Runs `SearchFilter::All` and `SearchFilter::Songs` in parallel so `All` search songs
    /// receive full `album`, `album_id`, and `duration_secs` metadata instead of sparse cards.
    pub(super) async fn search_all_hydrated(
        &self,
        trimmed: &str,
        region: &str,
    ) -> Result<SearchResults> {
        let (all_res, songs_res) = tokio::join!(
            self.search_single_filter(trimmed, SearchFilter::All, None, region),
            self.search_single_filter(
                trimmed,
                SearchFilter::Songs,
                SearchFilter::Songs.innertube_params(),
                region,
            ),
        );

        let mut all = match (all_res, songs_res) {
            (Ok(mut a), Ok(s)) => {
                merge_hydrated_search_songs(&mut a, s.songs);
                a
            }
            (Ok(a), Err(_)) => a,
            (Err(_), Ok(mut s)) => {
                s.filter = SearchFilter::All;
                s
            }
            (Err(e), Err(_)) => return Err(e),
        };
        all.filter = SearchFilter::All;
        Ok(all)
    }
}

fn merge_hydrated_search_songs(all: &mut SearchResults, rich_songs: Vec<Track>) {
    if rich_songs.is_empty() {
        return;
    }
    if let Some(ref mut top) = all.top_track
        && let Some(src) = find_rich_match(top, &rich_songs)
    {
        hydrate_track_fields(top, src);
    }

    let mut merged: Vec<Track> = Vec::with_capacity(all.songs.len().max(rich_songs.len()));
    for mut existing in std::mem::take(&mut all.songs) {
        if let Some(src) = find_rich_match(&existing, &rich_songs) {
            hydrate_track_fields(&mut existing, src);
        }
        if !merged.iter().any(|t| t.id == existing.id) {
            merged.push(existing);
        }
    }
    for rich in rich_songs {
        if !merged.iter().any(|t| t.id == rich.id) {
            merged.push(rich);
        }
    }
    // Keep InnerTube relevance order for timed audio tracks; push untimed/sparse rows down.
    merged.sort_by_key(|t| u8::from(t.duration_secs == 0 && t.album.is_none()));
    all.songs = merged;
}

fn find_rich_match<'a>(target: &Track, pool: &'a [Track]) -> Option<&'a Track> {
    if let Some(exact) = pool.iter().find(|s| s.id == target.id) {
        return Some(exact);
    }
    pick_matching_song(target, target.artist_id.as_deref(), pool)
}

fn hydrate_track_fields(dst: &mut Track, src: &Track) {
    if dst.duration_secs == 0 && src.duration_secs > 0 {
        dst.duration_secs = src.duration_secs;
    }
    if dst.album.is_none() && src.album.is_some() {
        dst.album.clone_from(&src.album);
    }
    if dst.album_id.is_none() && src.album_id.is_some() {
        dst.album_id.clone_from(&src.album_id);
    }
    if dst.artist_id.is_none() && src.artist_id.is_some() {
        dst.artist_id.clone_from(&src.artist_id);
    }
    if dst.play_count.is_none() && src.play_count.is_some() {
        dst.play_count.clone_from(&src.play_count);
    }
}

fn pick_matching_song<'a>(
    track: &Track,
    known_artist_id: Option<&str>,
    songs: &'a [Track],
) -> Option<&'a Track> {
    if let Some(exact) = songs.iter().find(|s| s.id == track.id) {
        return Some(exact);
    }

    let target_title = normalize_match_text(&track.title);
    let target_artist = normalize_match_text(&track.artist);

    songs.iter().find(|s| {
        let artist_matches =
            if let (Some(known), Some(cand)) = (known_artist_id, s.artist_id.as_deref()) {
                known == cand
            } else {
                let cand_artist = normalize_match_text(&s.artist);
                !target_artist.is_empty()
                    && (cand_artist == target_artist
                        || cand_artist.contains(&target_artist)
                        || target_artist.contains(&cand_artist))
            };
        if !artist_matches {
            return false;
        }
        let cand_title = normalize_match_text(&s.title);
        cand_title == target_title
            || cand_title.contains(&target_title)
            || target_title.contains(&cand_title)
    })
}

fn normalize_match_text(raw: &str) -> String {
    let lower = raw.to_lowercase();
    let stripped = lower.split(['(', '[']).next().unwrap_or(&lower).trim();
    stripped.to_string()
}
