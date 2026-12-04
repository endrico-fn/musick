use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, PlaylistSummary, SearchResults, SearchSuggestion,
    SuggestionSource, Track, TrackSourceKind,
};

use super::common::{
    best_thumbnail_with_aspect, extract_menu_browse_links, extract_runs_text, flex_col_text,
    has_explicit_badge, parse_byline_runs,
};
use super::search::classify_mrl_into_results;

pub fn parse_suggestions(root: &Value) -> Vec<SearchSuggestion> {
    let mut out = Vec::new();
    let Some(contents) = root.get("contents").and_then(Value::as_array) else {
        return out;
    };

    for section in contents {
        let Some(items) = section
            .pointer("/searchSuggestionsSectionRenderer/contents")
            .and_then(Value::as_array)
        else {
            continue;
        };

        for item in items {
            if let Some(sr) = item.get("searchSuggestionRenderer") {
                let query = sr
                    .pointer("/navigationEndpoint/searchEndpoint/query")
                    .and_then(Value::as_str)
                    .map(ToString::to_string)
                    .or_else(|| sr.get("suggestion").and_then(extract_runs_text));
                if let Some(q) = query
                    && !q.trim().is_empty()
                    && !out
                        .iter()
                        .any(|s: &SearchSuggestion| s.query.eq_ignore_ascii_case(&q))
                {
                    out.push(SearchSuggestion {
                        query: q,
                        subtitle: None,
                        source: SuggestionSource::Remote,
                    });
                }
            } else if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
                && let Some(title) = flex_col_text(mrl, 0)
            {
                let subtitle = flex_col_text(mrl, 1);
                let query = build_rich_suggestion_query(&title, subtitle.as_deref());
                if !out
                    .iter()
                    .any(|s: &SearchSuggestion| s.query.eq_ignore_ascii_case(&query))
                {
                    out.push(SearchSuggestion {
                        query,
                        subtitle,
                        source: SuggestionSource::Remote,
                    });
                }
            }
        }
    }

    out.truncate(8);
    out
}

pub(super) fn parse_top_result_card(card: &Value, res: &mut SearchResults) {
    let title = card
        .get("title")
        .and_then(extract_runs_text)
        .unwrap_or_default();
    if title.is_empty() {
        return;
    }
    let subtitle = card
        .get("subtitle")
        .and_then(extract_runs_text)
        .unwrap_or_default();
    let (thumb, aspect) = card
        .get("thumbnail")
        .and_then(best_thumbnail_with_aspect)
        .map_or((None, ArtworkAspect::Square), |(u, a)| (Some(u), a));

    if let Some(video_id) = card
        .pointer("/onTap/watchEndpoint/videoId")
        .or_else(|| card.pointer("/title/runs/0/navigationEndpoint/watchEndpoint/videoId"))
        .and_then(Value::as_str)
    {
        res.top_track = Some(build_top_track_card(
            card, video_id, title, subtitle, thumb, aspect,
        ));
    } else if let Some(browse_id) = card
        .pointer("/onTap/browseEndpoint/browseId")
        .or_else(|| card.pointer("/title/runs/0/navigationEndpoint/browseEndpoint/browseId"))
        .and_then(Value::as_str)
    {
        route_top_browse_card(card, browse_id, title, subtitle, thumb, res);
    }

    if let Some(nested) = card.get("contents").and_then(Value::as_array) {
        let songs_before = res.songs.len();
        for item in nested {
            if let Some(mrl) = item.get("musicResponsiveListItemRenderer") {
                classify_mrl_into_results(mrl, res);
            }
        }
        if let Some(ref top_artist) = res.top_artist {
            for track in &mut res.songs[songs_before..] {
                if track.artist == "Unknown Artist" || track.artist.is_empty() {
                    track.artist.clone_from(&top_artist.name);
                }
                if track.artist_id.is_none() {
                    track.artist_id = Some(top_artist.browse_id.clone());
                }
            }
        }
    }
}

fn build_top_track_card(
    card: &Value,
    video_id: &str,
    title: String,
    subtitle: String,
    thumb: Option<String>,
    aspect: ArtworkAspect,
) -> Track {
    let (artist, mut artist_id, album, mut album_id, duration) =
        parse_byline_runs(card.get("subtitle"));
    let (menu_artist_id, menu_album_id) = extract_menu_browse_links(card);
    if artist_id.is_none() {
        artist_id = menu_artist_id;
    }
    if album_id.is_none() {
        album_id = menu_album_id;
    }
    let is_video = subtitle.to_lowercase().contains("video") || aspect == ArtworkAspect::Landscape;
    Track {
        id: video_id.to_string(),
        title,
        artist: if artist.is_empty() { subtitle } else { artist },
        artist_id,
        album,
        album_id,
        duration_secs: duration,
        play_count: None,
        thumbnail_url: thumb,
        explicit: has_explicit_badge(card),
        source_kind: if is_video {
            TrackSourceKind::Video
        } else {
            TrackSourceKind::AudioTrack
        },
        artwork_aspect: if is_video {
            ArtworkAspect::Landscape
        } else {
            aspect
        },
    }
}

fn route_top_browse_card(
    card: &Value,
    browse_id: &str,
    title: String,
    subtitle: String,
    thumb: Option<String>,
    res: &mut SearchResults,
) {
    if browse_id.starts_with("UC") {
        res.top_artist = Some(ArtistSummary {
            browse_id: browse_id.to_string(),
            name: title,
            subscribers: Some(subtitle),
            thumbnail_url: thumb,
        });
    } else if browse_id.starts_with("MPREb_") {
        let (artist, artist_id, year, album_type) =
            super::common::parse_album_meta_runs(card.pointer("/subtitle/runs"));
        res.top_album = Some(AlbumSummary {
            browse_id: browse_id.to_string(),
            title,
            artist: if artist.is_empty() { subtitle } else { artist },
            artist_id,
            year,
            album_type: album_type.or_else(|| Some("Album".to_string())),
            thumbnail_url: thumb,
            explicit: has_explicit_badge(card),
        });
    } else if (browse_id.starts_with("VL")
        || browse_id.starts_with("PL")
        || browse_id.starts_with("RD"))
        && !res.playlists.iter().any(|p| p.id == browse_id)
    {
        res.playlists.push(PlaylistSummary {
            id: browse_id.to_string(),
            title,
            author: (!subtitle.is_empty()).then_some(subtitle),
            track_count: None,
            thumbnail_url: thumb,
            is_local: false,
        });
    }
}

fn build_rich_suggestion_query(title: &str, subtitle: Option<&str>) -> String {
    let Some(sub) = subtitle else {
        return title.to_string();
    };
    let mut parts = sub
        .split(['•', '·'])
        .map(str::trim)
        .filter(|p| !p.is_empty());
    let first = parts.next().unwrap_or("");
    let is_typed_release = matches!(
        first.to_lowercase().as_str(),
        "song" | "video" | "album" | "single" | "ep"
    );
    if is_typed_release
        && let Some(artist) = parts.next()
        && !artist.to_lowercase().contains("plays")
        && !artist.to_lowercase().contains("views")
        && !title.to_lowercase().contains(&artist.to_lowercase())
    {
        return format!("{title} {artist}");
    }
    title.to_string()
}
