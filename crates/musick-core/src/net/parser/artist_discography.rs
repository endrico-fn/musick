use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistProfile, ArtistSummary, ArtworkAspect, PlaylistSummary, Track,
    TrackSourceKind,
};

use super::common::{
    best_thumbnail, best_thumbnail_with_aspect, extract_runs_text, has_explicit_badge,
    parse_album_meta_runs, parse_byline_runs,
};

#[derive(Debug, Clone, Default)]
pub struct ArtistMoreEndpoints {
    pub songs_playlist_id: Option<String>,
    pub albums: Option<(String, Option<String>)>,
    pub singles: Option<(String, Option<String>)>,
    pub videos_playlist_id: Option<String>,
}

pub fn parse_release_card(
    two_row: &Value,
    default_type: &str,
    artist_name: &str,
    artist_id: &str,
) -> Option<AlbumSummary> {
    let browse_id = two_row
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str)?;
    let title = two_row.get("title").and_then(extract_runs_text)?;
    if title.is_empty() || browse_id.is_empty() {
        return None;
    }

    let (parsed_artist, parsed_aid, year, parsed_type) =
        parse_album_meta_runs(two_row.pointer("/subtitle/runs"));

    let release_type = parsed_type.unwrap_or_else(|| default_type.to_string());
    let final_artist = if parsed_artist.is_empty() {
        artist_name.to_string()
    } else {
        parsed_artist
    };
    let final_artist_id = parsed_aid.or_else(|| Some(artist_id.to_string()));

    Some(AlbumSummary {
        browse_id: browse_id.to_string(),
        title,
        artist: final_artist,
        artist_id: final_artist_id,
        year,
        album_type: Some(release_type),
        thumbnail_url: two_row.get("thumbnailRenderer").and_then(best_thumbnail),
        explicit: has_explicit_badge(two_row),
    })
}

pub fn parse_video_card(two_row: &Value, artist_name: &str, artist_id: &str) -> Option<Track> {
    let video_id = two_row
        .pointer("/navigationEndpoint/watchEndpoint/videoId")
        .and_then(Value::as_str)?;
    let title = two_row.get("title").and_then(extract_runs_text)?;
    if title.is_empty() || video_id.is_empty() {
        return None;
    }

    let (parsed_artist, parsed_aid, album, album_id, duration_secs) =
        parse_byline_runs(two_row.get("subtitle"));
    let play_count = extract_views_run(two_row.pointer("/subtitle/runs"));
    let (thumb, aspect) = two_row
        .get("thumbnailRenderer")
        .and_then(best_thumbnail_with_aspect)
        .map_or((None, ArtworkAspect::Landscape), |(u, a)| (Some(u), a));

    Some(Track {
        id: video_id.to_string(),
        title,
        artist: if parsed_artist.is_empty() {
            artist_name.to_string()
        } else {
            parsed_artist
        },
        artist_id: parsed_aid.or_else(|| Some(artist_id.to_string())),
        album,
        album_id,
        duration_secs,
        play_count,
        thumbnail_url: thumb,
        explicit: has_explicit_badge(two_row),
        source_kind: TrackSourceKind::Video,
        artwork_aspect: aspect,
    })
}

/// Parses an `MPAD...` artist discography browse page (`gridRenderer` or `musicShelfRenderer`).
pub fn parse_discography_grid(
    root: &Value,
    artist_name: &str,
    artist_id: &str,
    default_type: &str,
) -> Vec<AlbumSummary> {
    let mut out = Vec::new();
    let Some(sections) = root
        .pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .and_then(Value::as_array)
    else {
        return out;
    };

    for section in sections {
        let items = section
            .pointer("/gridRenderer/items")
            .or_else(|| section.pointer("/musicShelfRenderer/contents"))
            .or_else(|| section.pointer("/musicCarouselShelfRenderer/contents"))
            .and_then(Value::as_array);
        let Some(items) = items else {
            continue;
        };
        for item in items {
            if let Some(two_row) = item.get("musicTwoRowItemRenderer")
                && let Some(release) =
                    parse_release_card(two_row, default_type, artist_name, artist_id)
                && !out
                    .iter()
                    .any(|e: &AlbumSummary| e.browse_id == release.browse_id)
            {
                out.push(release);
            }
        }
    }

    out
}

pub fn merge_artist_releases(target: &mut Vec<AlbumSummary>, extra: Vec<AlbumSummary>) {
    for item in extra {
        if let Some(existing) = target.iter_mut().find(|a| a.browse_id == item.browse_id) {
            if existing.year.is_none() && item.year.is_some() {
                existing.year = item.year;
            }
            if item.explicit {
                existing.explicit = true;
            }
            if existing.album_type.is_none() && item.album_type.is_some() {
                existing.album_type = item.album_type;
            }
        } else {
            target.push(item);
        }
    }
}

pub fn merge_artist_videos(
    target: &mut Vec<Track>,
    extra: Vec<Track>,
    artist_name: &str,
    artist_id: &str,
    limit: usize,
) {
    for mut track in extra {
        if target.len() >= limit {
            break;
        }
        if track.artist == "Unknown Artist" || track.artist.is_empty() {
            track.artist = artist_name.to_string();
        }
        if track.artist_id.is_none() {
            track.artist_id = Some(artist_id.to_string());
        }
        track.source_kind = TrackSourceKind::Video;
        track.artwork_aspect = ArtworkAspect::Landscape;
        if let Some(existing) = target.iter_mut().find(|t| t.id == track.id) {
            if existing.duration_secs == 0 && track.duration_secs > 0 {
                existing.duration_secs = track.duration_secs;
            }
            if existing.play_count.is_none() && track.play_count.is_some() {
                existing.play_count = track.play_count;
            }
        } else {
            target.push(track);
        }
    }
}

pub fn extract_more_endpoint(carousel: &Value) -> Option<(String, Option<String>)> {
    let ep = carousel
        .pointer("/header/musicCarouselShelfBasicHeaderRenderer/moreContentButton/buttonRenderer/navigationEndpoint/browseEndpoint")?;
    let bid = ep.get("browseId").and_then(Value::as_str)?;
    let params = ep
        .get("params")
        .and_then(Value::as_str)
        .map(ToString::to_string);
    Some((bid.to_string(), params))
}

fn extract_views_run(runs: Option<&Value>) -> Option<String> {
    let arr = runs?.as_array()?;
    for r in arr {
        let t = r.get("text").and_then(Value::as_str)?.trim();
        let lower = t.to_ascii_lowercase();
        if (lower.contains("views") || lower.contains("plays"))
            && t.chars().any(|c| c.is_ascii_digit())
        {
            return Some(t.to_string());
        }
    }
    None
}

pub fn push_unique_release(target: &mut Vec<AlbumSummary>, item: AlbumSummary) {
    if !target.iter().any(|a| a.browse_id == item.browse_id) {
        target.push(item);
    }
}

pub fn push_unique_artist(target: &mut Vec<ArtistSummary>, item: ArtistSummary) {
    if !target.iter().any(|a| a.browse_id == item.browse_id) {
        target.push(item);
    }
}

pub fn push_unique_playlist(target: &mut Vec<PlaylistSummary>, item: PlaylistSummary) {
    if !target.iter().any(|p| p.id == item.id) {
        target.push(item);
    }
}

pub fn route_secondary_item(heading: &str, two_row: &Value, profile: &mut ArtistProfile) {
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
        return;
    }

    if heading.contains("fan") || heading.contains("similar") || item_bid.starts_with("UC") {
        push_unique_artist(
            &mut profile.related_artists,
            ArtistSummary {
                browse_id: item_bid.to_string(),
                name: item_title,
                subscribers: item_sub,
                thumbnail_url: item_thumb,
            },
        );
    } else if heading.contains("featured") {
        if item_bid.starts_with("MPREb_") {
            if let Some(album) =
                parse_release_card(two_row, "Album", &profile.name, &profile.browse_id)
            {
                push_unique_release(&mut profile.featured_albums, album);
            }
        } else {
            push_unique_playlist(
                &mut profile.featured_playlists,
                PlaylistSummary {
                    id: item_bid.to_string(),
                    title: item_title,
                    author: item_sub,
                    track_count: None,
                    thumbnail_url: item_thumb,
                    is_local: false,
                },
            );
        }
    } else if heading.contains("playlist") || item_bid.starts_with("VL") {
        push_unique_playlist(
            &mut profile.artist_playlists,
            PlaylistSummary {
                id: item_bid.to_string(),
                title: item_title,
                author: item_sub,
                track_count: None,
                thumbnail_url: item_thumb,
                is_local: false,
            },
        );
    }
}
