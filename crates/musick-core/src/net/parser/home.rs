use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, HomeShelf, HomeShelfItem, MoodCategory,
    PlaylistSummary, Track, TrackSourceKind,
};

use super::common::{
    best_thumbnail, best_thumbnail_with_aspect, extract_menu_browse_links, extract_runs_text,
    has_explicit_badge, parse_byline_runs,
};
use super::track::{parse_artist_from_mrl, parse_track_from_mrl};

/// Parses `FEmusic_charts` (Global `ZZ`) into curated global shelves plus the top chart playlist ID.
pub fn parse_global_charts_feed(root: &Value) -> (Vec<HomeShelf>, Option<String>) {
    let mut shelves = Vec::new();
    let mut primary_chart_playlist_id = None;

    let Some(sections) = browse_sections(root) else {
        return (shelves, primary_chart_playlist_id);
    };

    for section in sections {
        let Some(carousel) = section.get("musicCarouselShelfRenderer") else {
            continue;
        };
        let raw_title = carousel
            .pointer("/header/musicCarouselShelfBasicHeaderRenderer/title")
            .and_then(extract_runs_text)
            .unwrap_or_default();
        let Some(raw_items) = carousel.get("contents").and_then(Value::as_array) else {
            continue;
        };

        let mut items = Vec::new();
        for item in raw_items {
            if let Some(two_row) = item.get("musicTwoRowItemRenderer")
                && let Some(parsed) = parse_two_row_item(two_row)
            {
                if primary_chart_playlist_id.is_none()
                    && let HomeShelfItem::Playlist(ref pl) = parsed
                {
                    primary_chart_playlist_id = Some(pl.id.clone());
                }
                items.push(parsed);
            } else if let Some(mrl) = item.get("musicResponsiveListItemRenderer") {
                if let Some(artist) = parse_artist_from_mrl(mrl)
                    && artist.browse_id.starts_with("UC")
                {
                    items.push(HomeShelfItem::Artist(artist));
                } else if let Some(track) = parse_track_from_mrl(mrl, None, None) {
                    items.push(HomeShelfItem::Track(track));
                }
            }
        }

        if items.is_empty() {
            continue;
        }

        let lower = raw_title.to_lowercase();
        let (title, subtitle) = if lower.contains("artist") {
            (
                "Global Top Artists".to_string(),
                Some("Most streamed worldwide".to_string()),
            )
        } else if lower.contains("chart") {
            (
                "Global Charts".to_string(),
                Some("Official worldwide rankings".to_string()),
            )
        } else if raw_title.is_empty() {
            continue;
        } else {
            (raw_title, Some("Global".to_string()))
        };

        items.truncate(18);
        shelves.push(HomeShelf {
            title,
            subtitle,
            items,
        });
    }

    (shelves, primary_chart_playlist_id)
}

/// Parses `FEmusic_home` into top mood filter chips and curated global shelves.
pub fn parse_home_curated_feed(root: &Value) -> (Vec<MoodCategory>, Vec<HomeShelf>) {
    let mut chips = Vec::new();
    if let Some(raw_chips) = root
        .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/header/chipCloudRenderer/chips")
        .and_then(Value::as_array)
    {
        for chip in raw_chips {
            if let Some(label) = chip
                .pointer("/chipCloudChipRenderer/text")
                .and_then(extract_runs_text)
                && chips.len() < 12
                && !chips
                    .iter()
                    .any(|c: &MoodCategory| c.title.eq_ignore_ascii_case(&label))
            {
                chips.push(MoodCategory {
                    query: format!("{label} music"),
                    title: label,
                });
            }
        }
    }
    let (_, shelves, _) = parse_browse_carousels(root);
    (chips, shelves)
}

/// Parses `FEmusic_explore` into trending tracks, global release/video shelves, and mood/genre tiles.
pub fn parse_explore_feed(root: &Value) -> (Vec<Track>, Vec<HomeShelf>, Vec<MoodCategory>) {
    parse_browse_carousels(root)
}

fn parse_browse_carousels(root: &Value) -> (Vec<Track>, Vec<HomeShelf>, Vec<MoodCategory>) {
    let mut lead_tracks = Vec::new();
    let mut shelves = Vec::new();
    let mut moods = Vec::new();

    let Some(sections) = browse_sections(root) else {
        return (lead_tracks, shelves, moods);
    };

    for section in sections {
        let Some(carousel) = section.get("musicCarouselShelfRenderer") else {
            continue;
        };
        let title = carousel
            .pointer("/header/musicCarouselShelfBasicHeaderRenderer/title")
            .and_then(extract_runs_text)
            .unwrap_or_default();
        let subtitle = carousel
            .pointer("/header/musicCarouselShelfBasicHeaderRenderer/strapline")
            .and_then(extract_runs_text);
        let Some(raw_items) = carousel.get("contents").and_then(Value::as_array) else {
            continue;
        };

        let mut tracks_in_shelf = Vec::new();
        let mut shelf_items = Vec::new();

        for item in raw_items {
            if let Some(btn) = item.get("musicNavigationButtonRenderer")
                && let Some(label) = btn.get("buttonText").and_then(extract_runs_text)
                && moods.len() < 24
                && !moods
                    .iter()
                    .any(|m: &MoodCategory| m.title.eq_ignore_ascii_case(&label))
            {
                moods.push(MoodCategory {
                    query: format!("{label} music"),
                    title: label,
                });
            } else if let Some(mrl) = item.get("musicResponsiveListItemRenderer") {
                if let Some(track) = parse_track_from_mrl(mrl, None, None) {
                    tracks_in_shelf.push(track);
                } else if let Some(artist) = parse_artist_from_mrl(mrl)
                    && artist.browse_id.starts_with("UC")
                {
                    shelf_items.push(HomeShelfItem::Artist(artist));
                }
            } else if let Some(two_row) = item.get("musicTwoRowItemRenderer")
                && let Some(parsed) = parse_two_row_item(two_row)
            {
                shelf_items.push(parsed);
            }
        }

        if lead_tracks.is_empty() && !tracks_in_shelf.is_empty() {
            lead_tracks = tracks_in_shelf;
        } else if !tracks_in_shelf.is_empty() && !title.is_empty() {
            shelves.push(HomeShelf {
                title,
                subtitle,
                items: tracks_in_shelf
                    .into_iter()
                    .take(18)
                    .map(HomeShelfItem::Track)
                    .collect(),
            });
        } else if !shelf_items.is_empty() && !title.is_empty() {
            shelf_items.truncate(18);
            shelves.push(HomeShelf {
                title,
                subtitle,
                items: shelf_items,
            });
        }
    }

    (lead_tracks, shelves, moods)
}

fn browse_sections(root: &Value) -> Option<&Vec<Value>> {
    root.pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .and_then(Value::as_array)
}

fn parse_two_row_item(two_row: &Value) -> Option<HomeShelfItem> {
    let title = two_row.get("title").and_then(extract_runs_text)?;
    let subtitle = two_row.get("subtitle").and_then(extract_runs_text);

    if let Some(video_id) = two_row
        .pointer("/navigationEndpoint/watchEndpoint/videoId")
        .and_then(Value::as_str)
    {
        let (artist, mut artist_id, album, mut album_id, dur) =
            parse_byline_runs(two_row.get("subtitle"));
        let (menu_artist, menu_album) = extract_menu_browse_links(two_row);
        if artist_id.is_none() {
            artist_id = menu_artist;
        }
        if album_id.is_none() {
            album_id = menu_album;
        }
        let (thumb, aspect) = two_row
            .get("thumbnailRenderer")
            .and_then(best_thumbnail_with_aspect)
            .map_or((None, ArtworkAspect::Square), |(u, a)| (Some(u), a));
        return Some(HomeShelfItem::Track(Track {
            id: video_id.to_string(),
            title,
            artist: if artist.is_empty() {
                subtitle.unwrap_or_else(|| "Unknown Artist".to_string())
            } else {
                artist
            },
            artist_id,
            album,
            album_id,
            duration_secs: dur,
            play_count: None,
            thumbnail_url: thumb,
            explicit: has_explicit_badge(two_row),
            source_kind: if aspect == ArtworkAspect::Landscape {
                TrackSourceKind::Video
            } else {
                TrackSourceKind::AudioTrack
            },
            artwork_aspect: aspect,
        }));
    }

    let browse_id = two_row
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str)?;
    let thumb = two_row.get("thumbnailRenderer").and_then(best_thumbnail);

    if browse_id.starts_with("MPREb_") {
        let (artist, artist_id, year, album_type) =
            super::common::parse_album_meta_runs(two_row.pointer("/subtitle/runs"));
        Some(HomeShelfItem::Album(AlbumSummary {
            browse_id: browse_id.to_string(),
            title,
            artist: if artist.is_empty() {
                subtitle.unwrap_or_else(|| "Album".to_string())
            } else {
                artist
            },
            artist_id,
            year,
            album_type: album_type.or_else(|| Some("Album".to_string())),
            thumbnail_url: thumb,
            explicit: has_explicit_badge(two_row),
        }))
    } else if browse_id.starts_with("UC") {
        Some(HomeShelfItem::Artist(ArtistSummary {
            browse_id: browse_id.to_string(),
            name: title,
            subscribers: subtitle,
            thumbnail_url: thumb,
        }))
    } else if browse_id.starts_with("VL") || browse_id.starts_with("RD") {
        Some(HomeShelfItem::Playlist(PlaylistSummary {
            id: browse_id.to_string(),
            title,
            author: subtitle,
            track_count: None,
            thumbnail_url: thumb,
            is_local: false,
        }))
    } else {
        None
    }
}
