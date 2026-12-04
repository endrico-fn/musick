use serde_json::Value;

use crate::domain::{ArtistProfile, Track};

use super::artist_discography::{
    ArtistMoreEndpoints, extract_more_endpoint, parse_release_card, parse_video_card,
    push_unique_release, route_secondary_item,
};
use super::common::{best_banner_thumbnail, best_square_thumbnail, extract_runs_text};
use super::track::parse_track_from_mrl;

const MAX_ARTIST_TOP_SONGS: usize = 100;

pub fn parse_artist_profile(root: &Value, browse_id: &str) -> ArtistProfile {
    parse_artist_profile_full(root, browse_id).0
}

pub fn parse_artist_profile_full(
    root: &Value,
    browse_id: &str,
) -> (ArtistProfile, ArtistMoreEndpoints) {
    let header = root
        .pointer("/header/musicImmersiveHeaderRenderer")
        .or_else(|| root.pointer("/header/musicVisualHeaderRenderer"));

    let mut profile = build_empty_profile(header, browse_id);
    let mut more = ArtistMoreEndpoints::default();

    let Some(sections) = root
        .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .and_then(Value::as_array)
    else {
        return (profile, more);
    };

    for section in sections {
        if let Some(shelf) = section.get("musicShelfRenderer") {
            if more.songs_playlist_id.is_none() {
                more.songs_playlist_id = shelf
                    .pointer("/bottomEndpoint/browseEndpoint/browseId")
                    .and_then(Value::as_str)
                    .map(ToString::to_string);
                profile
                    .songs_playlist_id
                    .clone_from(&more.songs_playlist_id);
            }
            parse_top_songs(shelf, &mut profile);
        } else if let Some(carousel) = section.get("musicCarouselShelfRenderer") {
            parse_artist_carousel(carousel, &mut profile, &mut more);
        } else if let Some(desc_shelf) = section.get("musicDescriptionShelfRenderer") {
            parse_about_section(desc_shelf, &mut profile);
        }
    }

    (profile, more)
}

fn build_empty_profile(header: Option<&Value>, browse_id: &str) -> ArtistProfile {
    let name = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Artist".to_string());
    let description = header
        .and_then(|h| h.get("description"))
        .and_then(extract_runs_text);
    let subscribers = header
        .and_then(|h| {
            h.pointer("/subscriptionButton/subscribeButtonRenderer/longSubscriberCountText")
                .or_else(|| {
                    h.pointer("/subscriptionButton/subscribeButtonRenderer/subscriberCountText")
                })
        })
        .and_then(extract_runs_text)
        .map(|s| format_subscribers_label(&s));
    let monthly_listeners = header
        .and_then(|h| h.get("monthlyListenerCount"))
        .and_then(extract_runs_text);
    let thumbnail_url = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_square_thumbnail);
    let banner_url = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_banner_thumbnail);

    ArtistProfile {
        browse_id: browse_id.to_string(),
        name,
        subscribers,
        monthly_listeners,
        total_views: None,
        description,
        thumbnail_url,
        banner_url,
        songs_playlist_id: None,
        top_songs: Vec::new(),
        albums: Vec::new(),
        singles: Vec::new(),
        videos: Vec::new(),
        videos_playlist_id: None,
        live_performances: Vec::new(),
        related_artists: Vec::new(),
        featured_playlists: Vec::new(),
        featured_albums: Vec::new(),
        artist_playlists: Vec::new(),
    }
}

pub fn merge_artist_top_songs(profile: &mut ArtistProfile, extra: Vec<Track>) {
    for mut track in extra {
        if track.artist == "Unknown Artist" || track.artist_id.is_none() {
            if track.artist == "Unknown Artist" {
                track.artist.clone_from(&profile.name);
            }
            track.artist_id = Some(profile.browse_id.clone());
        }
        if let Some(existing) = profile.top_songs.iter_mut().find(|t| t.id == track.id) {
            if existing.duration_secs == 0 && track.duration_secs > 0 {
                existing.duration_secs = track.duration_secs;
            }
            if existing.play_count.is_none() && track.play_count.is_some() {
                existing.play_count = track.play_count;
            }
            if existing.album.is_none() && track.album.is_some() {
                existing.album = track.album;
                existing.album_id = track.album_id;
            }
        } else if profile.top_songs.len() < MAX_ARTIST_TOP_SONGS {
            profile.top_songs.push(track);
        }
    }
}

fn parse_about_section(desc_shelf: &Value, profile: &mut ArtistProfile) {
    if profile.description.is_none() {
        profile.description = desc_shelf.get("description").and_then(extract_runs_text);
    }
    if profile.total_views.is_none() {
        profile.total_views = desc_shelf
            .get("subheader")
            .and_then(extract_runs_text)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
    }
}

fn format_subscribers_label(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.to_lowercase().contains("subscriber") {
        trimmed.to_string()
    } else {
        format!("{trimmed} subscribers")
    }
}

fn parse_top_songs(shelf: &Value, profile: &mut ArtistProfile) {
    let Some(items) = shelf.get("contents").and_then(Value::as_array) else {
        return;
    };
    for item in items {
        if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
            && let Some(mut t) = parse_track_from_mrl(mrl, None, None)
        {
            if t.artist == "Unknown Artist" || t.artist_id.is_none() {
                if t.artist == "Unknown Artist" {
                    t.artist.clone_from(&profile.name);
                }
                t.artist_id = Some(profile.browse_id.clone());
            }
            if !profile.top_songs.iter().any(|existing| existing.id == t.id) {
                profile.top_songs.push(t);
            }
        }
    }
}

fn parse_artist_carousel(
    carousel: &Value,
    profile: &mut ArtistProfile,
    more: &mut ArtistMoreEndpoints,
) {
    let heading = carousel
        .pointer("/header/musicCarouselShelfBasicHeaderRenderer/title")
        .and_then(extract_runs_text)
        .unwrap_or_default()
        .to_lowercase();
    let more_ep = extract_more_endpoint(carousel);

    if heading.contains("single") {
        if more.singles.is_none() {
            more.singles = more_ep;
        }
    } else if heading.contains("album") {
        if more.albums.is_none() {
            more.albums = more_ep;
        }
    } else if (heading == "videos" || heading.contains("music video"))
        && more.videos_playlist_id.is_none()
    {
        more.videos_playlist_id = more_ep.map(|(bid, _)| bid);
        profile
            .videos_playlist_id
            .clone_from(&more.videos_playlist_id);
    }

    let Some(items) = carousel.get("contents").and_then(Value::as_array) else {
        return;
    };

    for item in items {
        if let Some(two_row) = item.get("musicTwoRowItemRenderer") {
            route_artist_carousel_item(&heading, two_row, profile);
        }
    }
}

fn route_artist_carousel_item(heading: &str, two_row: &Value, profile: &mut ArtistProfile) {
    if heading == "videos" || heading.contains("music video") {
        if let Some(video) = parse_video_card(two_row, &profile.name, &profile.browse_id)
            && !profile.videos.iter().any(|v| v.id == video.id)
        {
            profile.videos.push(video);
        }
        return;
    }
    if heading.contains("live") {
        if let Some(live) = parse_video_card(two_row, &profile.name, &profile.browse_id)
            && !profile.live_performances.iter().any(|v| v.id == live.id)
        {
            profile.live_performances.push(live);
        }
        return;
    }
    if heading.contains("single") {
        if let Some(r) = parse_release_card(two_row, "Single", &profile.name, &profile.browse_id) {
            push_unique_release(&mut profile.singles, r);
        }
        return;
    }
    if heading.contains("album") {
        if let Some(r) = parse_release_card(two_row, "Album", &profile.name, &profile.browse_id) {
            push_unique_release(&mut profile.albums, r);
        }
        return;
    }
    route_secondary_item(heading, two_row, profile);
}
