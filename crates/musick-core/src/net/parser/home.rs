use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, HomeFeed, HomeShelf, HomeShelfItem,
    PlaylistSummary, Track, TrackSourceKind,
};

use super::common::{
    best_thumbnail, best_thumbnail_with_aspect, extract_runs_text, parse_subtitle_runs,
};
use super::track::parse_track_from_mrl;

pub fn parse_home_feed(root: &Value) -> HomeFeed {
    let mut feed = HomeFeed::default();
    let Some(sections) = root
        .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .and_then(Value::as_array)
    else {
        return feed;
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
            if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
                && let Some(track) = parse_track_from_mrl(mrl, None, None)
            {
                tracks_in_shelf.push(track);
            } else if let Some(two_row) = item.get("musicTwoRowItemRenderer")
                && let Some(parsed) = parse_two_row_item(two_row)
            {
                shelf_items.push(parsed);
            }
        }

        if feed.quick_picks.is_empty() && !tracks_in_shelf.is_empty() {
            feed.quick_picks = tracks_in_shelf.into_iter().take(12).collect();
        } else if !shelf_items.is_empty() && !title.is_empty() {
            feed.shelves.push(HomeShelf {
                title,
                subtitle,
                items: shelf_items,
            });
        }
    }

    feed.shelves.truncate(6);
    feed
}

fn parse_two_row_item(two_row: &Value) -> Option<HomeShelfItem> {
    let title = two_row.get("title").and_then(extract_runs_text)?;
    let subtitle = two_row.get("subtitle").and_then(extract_runs_text);

    if let Some(video_id) = two_row
        .pointer("/navigationEndpoint/watchEndpoint/videoId")
        .and_then(Value::as_str)
    {
        let (artist, artist_id, dur) = parse_subtitle_runs(two_row.get("subtitle"));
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
            album: None,
            album_id: None,
            duration_secs: dur,
            thumbnail_url: thumb,
            explicit: false,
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
        Some(HomeShelfItem::Album(AlbumSummary {
            browse_id: browse_id.to_string(),
            title,
            artist: subtitle.unwrap_or_else(|| "Album".to_string()),
            artist_id: None,
            year: None,
            album_type: Some("Album".to_string()),
            thumbnail_url: thumb,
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
