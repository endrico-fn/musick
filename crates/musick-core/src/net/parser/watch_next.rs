use serde_json::Value;

use crate::domain::{ArtworkAspect, Track, TrackLinks, TrackSourceKind};

use super::common::{
    best_thumbnail_with_aspect, extract_menu_browse_links, extract_runs_text, has_explicit_badge,
    parse_byline_runs, parse_duration_text,
};

pub fn parse_radio_tracks(root: &Value) -> Vec<Track> {
    let mut tracks = Vec::new();
    let Some(items) = root
        .pointer("/contents/singleColumnMusicWatchNextResultsRenderer/tabbedRenderer/watchNextTabbedResultsRenderer/tabs/0/tabRenderer/content/musicQueueRenderer/content/playlistPanelRenderer/contents")
        .and_then(Value::as_array)
    else {
        return tracks;
    };

    for item in items {
        let Some(ppr) = item.get("playlistPanelVideoRenderer").or_else(|| {
            item.pointer(
                "/playlistPanelVideoWrapperRenderer/primaryRenderer/playlistPanelVideoRenderer",
            )
        }) else {
            continue;
        };
        let Some(video_id) = ppr.get("videoId").and_then(Value::as_str) else {
            continue;
        };
        let video_type = ppr
            .pointer("/navigationEndpoint/watchEndpoint/watchEndpointMusicSupportedConfigs/watchEndpointMusicConfig/musicVideoType")
            .and_then(Value::as_str)
            .unwrap_or("");
        if video_type == "MUSIC_VIDEO_TYPE_PODCAST_EPISODE" {
            continue;
        }
        let title = ppr
            .get("title")
            .and_then(extract_runs_text)
            .unwrap_or_else(|| "Unknown Track".to_string());
        let (parsed_artist, mut artist_id, album, mut album_id, _) = parse_byline_runs(
            ppr.get("longBylineText")
                .or_else(|| ppr.get("shortBylineText")),
        );
        let (menu_artist_id, menu_album_id) = extract_menu_browse_links(ppr);
        if artist_id.is_none() {
            artist_id = menu_artist_id;
        }
        if album_id.is_none() {
            album_id = menu_album_id;
        }
        let artist = if parsed_artist.is_empty() {
            ppr.get("shortBylineText")
                .or_else(|| ppr.get("longBylineText"))
                .and_then(extract_runs_text)
                .unwrap_or_else(|| "Unknown Artist".to_string())
        } else {
            parsed_artist
        };
        let duration_secs = ppr
            .get("lengthText")
            .and_then(extract_runs_text)
            .map_or(0, |d| parse_duration_text(&d));
        let (thumb, aspect) = ppr
            .get("thumbnail")
            .and_then(best_thumbnail_with_aspect)
            .map_or((None, ArtworkAspect::Square), |(u, a)| (Some(u), a));

        tracks.push(Track {
            id: video_id.to_string(),
            title,
            artist,
            artist_id,
            album,
            album_id,
            duration_secs,
            play_count: None,
            thumbnail_url: thumb,
            explicit: has_explicit_badge(ppr),
            source_kind: if aspect == ArtworkAspect::Landscape {
                TrackSourceKind::Video
            } else {
                TrackSourceKind::AudioTrack
            },
            artwork_aspect: aspect,
        });
    }

    tracks
}

pub fn parse_watch_next_track_links(root: &Value, video_id: &str) -> TrackLinks {
    let tracks = parse_radio_tracks(root);
    let target = tracks
        .iter()
        .find(|t| t.id == video_id)
        .or_else(|| tracks.first());
    target.map_or_else(TrackLinks::default, |t| TrackLinks {
        artist_id: t.artist_id.clone(),
        album: t.album.clone(),
        album_id: t.album_id.clone(),
    })
}

/// Extracts the `MPLYt_...` lyrics tab browseId from a `/next` response.
pub fn parse_watch_next_lyrics_browse_id(root: &Value) -> Option<String> {
    let tabs = root
        .pointer("/contents/singleColumnMusicWatchNextResultsRenderer/tabbedRenderer/watchNextTabbedResultsRenderer/tabs")
        .and_then(Value::as_array)?;
    for tab in tabs {
        if let Some(bid) = tab
            .pointer("/tabRenderer/endpoint/browseEndpoint/browseId")
            .and_then(Value::as_str)
            && bid.starts_with("MPLYt")
        {
            return Some(bid.to_string());
        }
    }
    None
}

/// Extracts `(plain_lyrics, source_label)` from a `/browse` response for `MPLYt_...`.
pub fn parse_ytm_lyrics_browse(root: &Value) -> Option<(String, String)> {
    let sections = root
        .pointer("/contents/sectionListRenderer/contents")
        .and_then(Value::as_array)?;
    for sec in sections {
        let Some(shelf) = sec.get("musicDescriptionShelfRenderer") else {
            continue;
        };
        let text = shelf
            .get("description")
            .and_then(extract_runs_text)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())?;
        let footer = shelf
            .get("footer")
            .and_then(extract_runs_text)
            .map(|s| s.trim().trim_start_matches("Source:").trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "YouTube Music".to_string());
        return Some((text, format!("YouTube Music ({footer})")));
    }
    None
}
