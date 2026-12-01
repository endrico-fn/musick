use serde_json::Value;

use crate::domain::{AlbumSummary, ArtistProfile, ArtistSummary, PlaylistSummary};

use super::common::{best_thumbnail, extract_runs_text};
use super::track::parse_track_from_mrl;

pub fn parse_artist_profile(root: &Value, browse_id: &str) -> ArtistProfile {
    let header = root
        .pointer("/header/musicImmersiveHeaderRenderer")
        .or_else(|| root.pointer("/header/musicVisualHeaderRenderer"));

    let name = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Artist".to_string());
    let description = header
        .and_then(|h| h.get("description"))
        .and_then(extract_runs_text);
    let subscribers = header
        .and_then(|h| {
            h.pointer("/subscriptionButton/subscribeButtonRenderer/subscriberCountText")
                .or_else(|| {
                    h.pointer("/subscriptionButton/subscribeButtonRenderer/longSubscriberCountText")
                })
        })
        .and_then(extract_runs_text);
    let thumbnail_url = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_thumbnail);

    let mut profile = ArtistProfile {
        browse_id: browse_id.to_string(),
        name,
        subscribers,
        description,
        thumbnail_url,
        top_songs: Vec::new(),
        albums: Vec::new(),
        singles: Vec::new(),
        related_artists: Vec::new(),
        featured_playlists: Vec::new(),
    };

    let Some(sections) = root
        .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .and_then(Value::as_array)
    else {
        return profile;
    };

    for section in sections {
        if let Some(shelf) = section.get("musicShelfRenderer") {
            parse_top_songs(shelf, &mut profile);
        } else if let Some(carousel) = section.get("musicCarouselShelfRenderer") {
            parse_artist_carousel(carousel, &mut profile);
        }
    }

    profile
}

fn parse_top_songs(shelf: &Value, profile: &mut ArtistProfile) {
    let Some(items) = shelf.get("contents").and_then(Value::as_array) else {
        return;
    };
    for item in items {
        if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
            && let Some(mut t) = parse_track_from_mrl(mrl, None, None)
        {
            if t.artist == "Unknown Artist" {
                t.artist.clone_from(&profile.name);
                t.artist_id = Some(profile.browse_id.clone());
            }
            profile.top_songs.push(t);
        }
    }
}

fn parse_artist_carousel(carousel: &Value, profile: &mut ArtistProfile) {
    let heading = carousel
        .pointer("/header/musicCarouselShelfBasicHeaderRenderer/title")
        .and_then(extract_runs_text)
        .unwrap_or_default()
        .to_lowercase();
    let Some(items) = carousel.get("contents").and_then(Value::as_array) else {
        return;
    };

    for item in items {
        let Some(two_row) = item.get("musicTwoRowItemRenderer") else {
            continue;
        };
        let item_title = two_row
            .get("title")
            .and_then(extract_runs_text)
            .unwrap_or_default();
        let item_sub = two_row.get("subtitle").and_then(extract_runs_text);
        let item_thumb = two_row.get("thumbnailRenderer").and_then(best_thumbnail);
        let item_bid = two_row
            .pointer("/navigationEndpoint/browseEndpoint/browseId")
            .and_then(Value::as_str)
            .unwrap_or("");

        if item_title.is_empty() || item_bid.is_empty() {
            continue;
        }

        if heading.contains("single") {
            profile.singles.push(AlbumSummary {
                browse_id: item_bid.to_string(),
                title: item_title,
                artist: profile.name.clone(),
                artist_id: Some(profile.browse_id.clone()),
                year: item_sub,
                album_type: Some("Single".to_string()),
                thumbnail_url: item_thumb,
            });
        } else if heading.contains("album") {
            profile.albums.push(AlbumSummary {
                browse_id: item_bid.to_string(),
                title: item_title,
                artist: profile.name.clone(),
                artist_id: Some(profile.browse_id.clone()),
                year: item_sub,
                album_type: Some("Album".to_string()),
                thumbnail_url: item_thumb,
            });
        } else if heading.contains("fan")
            || heading.contains("similar")
            || item_bid.starts_with("UC")
        {
            profile.related_artists.push(ArtistSummary {
                browse_id: item_bid.to_string(),
                name: item_title,
                subscribers: item_sub,
                thumbnail_url: item_thumb,
            });
        } else if heading.contains("featured")
            || heading.contains("playlist")
            || item_bid.starts_with("VL")
        {
            profile.featured_playlists.push(PlaylistSummary {
                id: item_bid.to_string(),
                title: item_title,
                author: item_sub,
                track_count: None,
                thumbnail_url: item_thumb,
                is_local: false,
            });
        }
    }
}
