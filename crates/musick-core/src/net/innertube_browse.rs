use anyhow::Result;
use serde_json::{Value, json};

use crate::domain::{AlbumDetail, ArtistProfile, PlaylistDetail, Track};

use super::global_meta::GlobalMetadataRanker;
use super::innertube::{BASE_URL, InnerTubeClient};
use super::parser::{self, merge_artist_releases, merge_artist_top_songs, merge_artist_videos};

const MAX_PLAYLIST_CONTINUATIONS: usize = 8;

impl InnerTubeClient {
    pub async fn get_album(&self, browse_id: &str) -> Result<AlbumDetail> {
        if let Some(hit) = self.browse_cache().get_album(browse_id).await {
            return Ok(hit);
        }
        let body = json!({ "context": Self::context(), "browseId": browse_id });
        let resp = self.post_browse(&body).await?;
        let parsed = parser::parse_album_detail(&resp, browse_id);
        if !parsed.tracks.is_empty() {
            self.browse_cache()
                .put_album(browse_id.to_string(), parsed.clone())
                .await;
        }
        Ok(parsed)
    }

    pub(crate) async fn get_playlist_first_page(
        &self,
        playlist_id: &str,
    ) -> Result<PlaylistDetail> {
        let browse_id = normalize_playlist_browse_id(playlist_id);
        let body = json!({ "context": Self::context(), "browseId": browse_id });
        let resp = self.post_browse(&body).await?;
        Ok(parser::parse_playlist_detail(&resp, playlist_id))
    }

    pub async fn get_playlist(&self, playlist_id: &str) -> Result<PlaylistDetail> {
        if let Some(hit) = self.browse_cache().get_playlist(playlist_id).await {
            return Ok(hit);
        }
        let browse_id = normalize_playlist_browse_id(playlist_id);
        let body = json!({ "context": Self::context(), "browseId": browse_id });
        let resp = self.post_browse(&body).await?;
        let (mut parsed, mut next_token) =
            parser::parse_playlist_detail_with_continuation(&resp, playlist_id);

        let mut pages = 0usize;
        while let Some(token) = next_token.take() {
            if pages >= MAX_PLAYLIST_CONTINUATIONS {
                break;
            }
            pages += 1;
            let cont_body = json!({ "context": Self::context(), "continuation": token });
            let Ok(cont_resp) = self.post_browse(&cont_body).await else {
                break;
            };
            let (extra, following) = parser::parse_playlist_continuation(&cont_resp);
            if extra.is_empty() {
                break;
            }
            parsed.tracks.extend(extra);
            if following.as_deref() != Some(token.as_str()) {
                next_token = following;
            }
        }

        if !parsed.tracks.is_empty() {
            self.browse_cache()
                .put_playlist(playlist_id.to_string(), parsed.clone())
                .await;
        }
        Ok(parsed)
    }

    pub async fn get_artist(&self, browse_id: &str) -> Result<ArtistProfile> {
        if let Some(hit) = self.browse_cache().get_artist(browse_id).await {
            return Ok(hit);
        }
        let body = json!({ "context": Self::context(), "browseId": browse_id });
        let resp = self.post_browse(&body).await?;
        let (mut profile, more) = parser::parse_artist_profile_full(&resp, browse_id);
        let artist_name = profile.name.clone();
        let ((), ranked_titles) = tokio::join!(
            self.hydrate_artist_sections(&mut profile, &more),
            self.global_meta().fetch_artist_top_titles(&artist_name),
        );
        if let Some(titles) = ranked_titles {
            GlobalMetadataRanker::apply_rerank(&mut profile.top_songs, &titles);
        }
        self.browse_cache()
            .put_artist(browse_id.to_string(), profile.clone())
            .await;
        Ok(profile)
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
            .net_client()
            .post_json(&url, &body, Some(Self::headers()))
            .await?;
        Ok(parser::parse_radio_tracks(&resp))
    }

    async fn hydrate_artist_sections(
        &self,
        profile: &mut ArtistProfile,
        more: &parser::ArtistMoreEndpoints,
    ) {
        let songs_fut = async {
            match more.songs_playlist_id.as_deref() {
                Some(pid) => self
                    .get_playlist_first_page(pid)
                    .await
                    .ok()
                    .map(|d| d.tracks),
                None => None,
            }
        };
        let albums_fut = async {
            match more.albums.as_ref() {
                Some((bid, params)) => self.fetch_discography(bid, params.as_deref()).await.ok(),
                None => None,
            }
        };
        let singles_fut = async {
            match more.singles.as_ref() {
                Some((bid, params)) => self.fetch_discography(bid, params.as_deref()).await.ok(),
                None => None,
            }
        };
        let videos_fut = async {
            match more.videos_playlist_id.as_deref() {
                Some(pid) => self
                    .get_playlist_first_page(pid)
                    .await
                    .ok()
                    .map(|d| d.tracks),
                None => None,
            }
        };

        let (songs_opt, albums_resp, singles_resp, videos_opt) =
            tokio::join!(songs_fut, albums_fut, singles_fut, videos_fut);

        if let Some(tracks) = songs_opt {
            merge_artist_top_songs(profile, tracks);
        }
        if let Some(resp) = albums_resp {
            let full =
                parser::parse_discography_grid(&resp, &profile.name, &profile.browse_id, "Album");
            merge_artist_releases(&mut profile.albums, full);
        }
        if let Some(resp) = singles_resp {
            let full =
                parser::parse_discography_grid(&resp, &profile.name, &profile.browse_id, "Single");
            merge_artist_releases(&mut profile.singles, full);
        }
        if let Some(videos) = videos_opt {
            merge_artist_videos(
                &mut profile.videos,
                videos,
                &profile.name,
                &profile.browse_id,
                60,
            );
        }
    }

    async fn fetch_discography(&self, browse_id: &str, params: Option<&str>) -> Result<Value> {
        let mut body = json!({
            "context": Self::context(),
            "browseId": browse_id,
        });
        if let Some(p) = params {
            body["params"] = Value::String(p.to_string());
        }
        self.post_browse(&body).await
    }
}

fn normalize_playlist_browse_id(playlist_id: &str) -> String {
    if playlist_id.starts_with("VL") {
        playlist_id.to_string()
    } else {
        format!("VL{playlist_id}")
    }
}
