use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, SearchFilter, SearchResults, SearchSuggestion,
    SuggestionSource, Track, TrackSourceKind,
};

use super::common::{
    best_thumbnail_with_aspect, extract_runs_text, flex_col_text, parse_subtitle_runs,
};
use super::track::{
    parse_album_from_mrl, parse_artist_from_mrl, parse_playlist_from_mrl, parse_track_from_mrl,
};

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
                    && !out.iter().any(|s: &SearchSuggestion| s.query == q)
                {
                    out.push(SearchSuggestion {
                        query: q,
                        subtitle: None,
                        source: SuggestionSource::Remote,
                    });
                }
            } else if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
                && let Some(title) = flex_col_text(mrl, 0)
                && !out.iter().any(|s| s.query == title)
            {
                out.push(SearchSuggestion {
                    query: title,
                    subtitle: flex_col_text(mrl, 1),
                    source: SuggestionSource::Remote,
                });
            }
        }
    }

    out.truncate(8);
    out
}

pub fn parse_search_results(root: &Value, query: &str, filter: SearchFilter) -> SearchResults {
    let mut res = SearchResults {
        query: query.to_string(),
        filter,
        ..Default::default()
    };

    let Some(tabs) = root
        .pointer("/contents/tabbedSearchResultsRenderer/tabs")
        .and_then(Value::as_array)
    else {
        return res;
    };

    for tab in tabs {
        let Some(sections) = tab
            .pointer("/tabRenderer/content/sectionListRenderer/contents")
            .and_then(Value::as_array)
        else {
            continue;
        };

        for section in sections {
            if let Some(card) = section.get("musicCardShelfRenderer") {
                parse_top_result_card(card, &mut res);
            }
            if let Some(shelf) = section.get("musicShelfRenderer") {
                parse_music_shelf(shelf, filter, &mut res);
            }
        }
    }

    res
}

pub fn parse_search_continuation(root: &Value, query: &str, filter: SearchFilter) -> SearchResults {
    let mut res = SearchResults {
        query: query.to_string(),
        filter,
        ..Default::default()
    };

    if let Some(shelf) = root.pointer("/continuationContents/musicShelfContinuation") {
        parse_music_shelf(shelf, filter, &mut res);
    }

    res
}

fn parse_music_shelf(shelf: &Value, filter: SearchFilter, res: &mut SearchResults) {
    if res.continuation.is_none() {
        res.continuation = shelf
            .pointer("/continuations/0/nextContinuationData/continuation")
            .and_then(Value::as_str)
            .map(ToString::to_string);
    }

    let shelf_title = shelf
        .get("title")
        .and_then(extract_runs_text)
        .unwrap_or_default()
        .to_lowercase();
    let Some(items) = shelf.get("contents").and_then(Value::as_array) else {
        return;
    };

    for item in items {
        let Some(mrl) = item.get("musicResponsiveListItemRenderer") else {
            continue;
        };

        match filter {
            SearchFilter::Songs => {
                if let Some(t) = parse_track_from_mrl(mrl, None, None) {
                    res.songs.push(t);
                }
            }
            SearchFilter::Albums => {
                if let Some(a) = parse_album_from_mrl(mrl) {
                    res.albums.push(a);
                }
            }
            SearchFilter::Artists => {
                if let Some(a) = parse_artist_from_mrl(mrl) {
                    res.artists.push(a);
                }
            }
            SearchFilter::Playlists => {
                if let Some(p) = parse_playlist_from_mrl(mrl) {
                    res.playlists.push(p);
                }
            }
            SearchFilter::All => {
                if shelf_title.contains("song") || shelf_title.contains("video") {
                    if let Some(t) = parse_track_from_mrl(mrl, None, None) {
                        res.songs.push(t);
                    }
                } else if shelf_title.contains("album") {
                    if let Some(a) = parse_album_from_mrl(mrl) {
                        res.albums.push(a);
                    }
                } else if shelf_title.contains("artist") {
                    if let Some(a) = parse_artist_from_mrl(mrl) {
                        res.artists.push(a);
                    }
                } else if shelf_title.contains("playlist") {
                    if let Some(p) = parse_playlist_from_mrl(mrl) {
                        res.playlists.push(p);
                    }
                } else {
                    classify_mrl_into_results(mrl, res);
                }
            }
        }
    }
}

fn parse_top_result_card(card: &Value, res: &mut SearchResults) {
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
        let (artist, artist_id, duration) = parse_subtitle_runs(card.get("subtitle"));
        let is_video =
            subtitle.to_lowercase().contains("video") || aspect == ArtworkAspect::Landscape;
        res.top_track = Some(Track {
            id: video_id.to_string(),
            title,
            artist: if artist.is_empty() { subtitle } else { artist },
            artist_id,
            album: None,
            album_id: None,
            duration_secs: duration,
            thumbnail_url: thumb,
            explicit: false,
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
        });
        return;
    }

    if let Some(browse_id) = card
        .pointer("/onTap/browseEndpoint/browseId")
        .or_else(|| card.pointer("/title/runs/0/navigationEndpoint/browseEndpoint/browseId"))
        .and_then(Value::as_str)
    {
        if browse_id.starts_with("UC") {
            res.top_artist = Some(ArtistSummary {
                browse_id: browse_id.to_string(),
                name: title,
                subscribers: Some(subtitle),
                thumbnail_url: thumb,
            });
        } else if browse_id.starts_with("MPREb_") {
            res.top_album = Some(AlbumSummary {
                browse_id: browse_id.to_string(),
                title,
                artist: subtitle,
                artist_id: None,
                year: None,
                album_type: Some("Album".to_string()),
                thumbnail_url: thumb,
            });
        }
    }
}

fn classify_mrl_into_results(mrl: &Value, res: &mut SearchResults) {
    if let Some(browse_id) = mrl
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str)
    {
        if browse_id.starts_with("UC")
            && let Some(a) = parse_artist_from_mrl(mrl)
        {
            res.artists.push(a);
            return;
        }
        if browse_id.starts_with("MPREb_")
            && let Some(a) = parse_album_from_mrl(mrl)
        {
            res.albums.push(a);
            return;
        }
        if (browse_id.starts_with("VL")
            || browse_id.starts_with("PL")
            || browse_id.starts_with("RD"))
            && let Some(p) = parse_playlist_from_mrl(mrl)
        {
            res.playlists.push(p);
            return;
        }
    }
    if let Some(t) = parse_track_from_mrl(mrl, None, None) {
        res.songs.push(t);
    }
}
