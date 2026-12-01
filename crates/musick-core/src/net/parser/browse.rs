use serde_json::Value;

use crate::domain::{AlbumDetail, ArtworkAspect, PlaylistDetail, Track, TrackSourceKind};

use super::common::{
    best_thumbnail, best_thumbnail_with_aspect, extract_runs_text, parse_duration_text,
};
use super::track::parse_track_from_mrl;

pub fn parse_album_detail(root: &Value, browse_id: &str) -> AlbumDetail {
    let header = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer")
        .or_else(|| root.pointer("/header/musicDetailHeaderRenderer"));

    let title = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Album".to_string());
    let thumb = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_thumbnail);
    let description = header
        .and_then(|h| {
            h.pointer("/description/musicDescriptionShelfRenderer/description")
                .or_else(|| h.get("description"))
        })
        .and_then(extract_runs_text);

    let (artist, artist_id, year) = extract_album_header_meta(header);
    let mut tracks = Vec::new();
    let shelf_items = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/secondaryContents/sectionListRenderer/contents/0/musicShelfRenderer/contents")
        .or_else(|| {
            root.pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicShelfRenderer/contents")
        })
        .and_then(Value::as_array);

    if let Some(items) = shelf_items {
        for item in items {
            if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
                && let Some(mut t) =
                    parse_track_from_mrl(mrl, Some((&title, browse_id)), thumb.as_deref())
            {
                if t.artist == "Unknown Artist" && !artist.is_empty() {
                    t.artist.clone_from(&artist);
                    t.artist_id.clone_from(&artist_id);
                }
                tracks.push(t);
            }
        }
    }

    AlbumDetail {
        browse_id: browse_id.to_string(),
        title,
        artist: if artist.is_empty() {
            "Unknown Artist".to_string()
        } else {
            artist
        },
        artist_id,
        year,
        description,
        thumbnail_url: thumb,
        tracks,
    }
}

fn extract_album_header_meta(header: Option<&Value>) -> (String, Option<String>, Option<String>) {
    let mut artist = String::new();
    let mut artist_id = None;
    let mut year = None;

    let Some(h) = header else {
        return (artist, artist_id, year);
    };

    for key in ["straplineTextOne", "subtitle"] {
        if let Some(runs) = h.pointer(&format!("/{key}/runs")).and_then(Value::as_array) {
            for r in runs {
                let t = r.get("text").and_then(Value::as_str).unwrap_or("").trim();
                if let Some(bid) = r
                    .pointer("/navigationEndpoint/browseEndpoint/browseId")
                    .and_then(Value::as_str)
                {
                    if bid.starts_with("UC") && artist.is_empty() {
                        artist = t.to_string();
                        artist_id = Some(bid.to_string());
                    }
                } else if t.len() == 4 && t.chars().all(|c| c.is_ascii_digit()) {
                    year = Some(t.to_string());
                } else if artist.is_empty()
                    && !t.is_empty()
                    && t != "•"
                    && !t.eq_ignore_ascii_case("album")
                    && !t.eq_ignore_ascii_case("single")
                    && !t.eq_ignore_ascii_case("ep")
                {
                    artist = t.to_string();
                }
            }
        }
    }

    (artist, artist_id, year)
}

pub fn parse_playlist_detail(root: &Value, playlist_id: &str) -> PlaylistDetail {
    let header = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer")
        .or_else(|| root.pointer("/header/musicDetailHeaderRenderer"))
        .or_else(|| root.pointer("/header/musicEditablePlaylistDetailHeaderRenderer/header/musicDetailHeaderRenderer"));

    let title = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Playlist".to_string());
    let author = header
        .and_then(|h| h.get("straplineTextOne").or_else(|| h.get("subtitle")))
        .and_then(extract_runs_text);
    let description = header
        .and_then(|h| {
            h.pointer("/description/musicDescriptionShelfRenderer/description")
                .or_else(|| h.get("description"))
        })
        .and_then(extract_runs_text);
    let thumb = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_thumbnail);

    let mut tracks = Vec::new();
    let shelf_items = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/secondaryContents/sectionListRenderer/contents/0/musicPlaylistShelfRenderer/contents")
        .or_else(|| {
            root.pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicPlaylistShelfRenderer/contents")
        })
        .and_then(Value::as_array);

    if let Some(items) = shelf_items {
        for item in items {
            if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
                && let Some(t) = parse_track_from_mrl(mrl, None, None)
            {
                tracks.push(t);
            }
        }
    }

    PlaylistDetail {
        id: playlist_id.to_string(),
        title,
        author,
        description,
        thumbnail_url: thumb,
        is_local: false,
        tracks,
    }
}

pub fn parse_radio_tracks(root: &Value) -> Vec<Track> {
    let mut tracks = Vec::new();
    let Some(items) = root
        .pointer("/contents/singleColumnMusicWatchNextResultsRenderer/tabbedRenderer/watchNextTabbedResultsRenderer/tabs/0/tabRenderer/content/musicQueueRenderer/content/playlistPanelRenderer/contents")
        .and_then(Value::as_array)
    else {
        return tracks;
    };

    for item in items {
        let Some(ppr) = item.get("playlistPanelVideoRenderer") else {
            continue;
        };
        let Some(video_id) = ppr.get("videoId").and_then(Value::as_str) else {
            continue;
        };
        let title = ppr
            .get("title")
            .and_then(extract_runs_text)
            .unwrap_or_else(|| "Unknown Track".to_string());
        let artist = ppr
            .get("shortBylineText")
            .or_else(|| ppr.get("longBylineText"))
            .and_then(extract_runs_text)
            .unwrap_or_else(|| "Unknown Artist".to_string());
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
            artist_id: None,
            album: None,
            album_id: None,
            duration_secs,
            thumbnail_url: thumb,
            explicit: false,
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
