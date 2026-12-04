use serde_json::Value;

use crate::domain::{PlaylistDetail, Track};

use super::common::{best_thumbnail, extract_runs_text};
use super::track::parse_track_from_mrl;

pub fn parse_playlist_detail(root: &Value, playlist_id: &str) -> PlaylistDetail {
    parse_playlist_detail_with_continuation(root, playlist_id).0
}

pub fn parse_playlist_detail_with_continuation(
    root: &Value,
    playlist_id: &str,
) -> (PlaylistDetail, Option<String>) {
    let header = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer")
        .or_else(|| root.pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicEditablePlaylistDetailHeaderRenderer/header/musicResponsiveHeaderRenderer"))
        .or_else(|| root.pointer("/header/musicDetailHeaderRenderer"))
        .or_else(|| root.pointer("/header/musicEditablePlaylistDetailHeaderRenderer/header/musicDetailHeaderRenderer"));

    let title = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Playlist".to_string());
    let author = extract_playlist_author(header);
    let description = header
        .and_then(|h| {
            h.pointer("/description/musicDescriptionShelfRenderer/description")
                .or_else(|| h.get("description"))
        })
        .and_then(extract_runs_text);
    let thumb = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_thumbnail);

    let sections = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/secondaryContents/sectionListRenderer/contents")
        .or_else(|| {
            root.pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        })
        .and_then(Value::as_array);

    let shelf = sections.and_then(|secs| {
        secs.iter().find_map(|sec| {
            sec.get("musicPlaylistShelfRenderer")
                .or_else(|| sec.get("musicShelfRenderer"))
        })
    });

    let (tracks, mut continuation) = shelf
        .and_then(|s| s.get("contents"))
        .and_then(Value::as_array)
        .map_or_else(|| (Vec::new(), None), |items| parse_playlist_items(items));

    if continuation.is_none() {
        continuation = shelf
            .and_then(|s| s.pointer("/continuations/0/nextContinuationData/continuation"))
            .and_then(Value::as_str)
            .map(ToString::to_string);
    }

    let detail = PlaylistDetail {
        id: playlist_id.to_string(),
        title,
        author,
        description,
        thumbnail_url: thumb,
        is_local: false,
        tracks,
    };
    (detail, continuation)
}

pub fn parse_playlist_continuation(root: &Value) -> (Vec<Track>, Option<String>) {
    let items = root
        .pointer("/onResponseReceivedActions/0/appendContinuationItemsAction/continuationItems")
        .or_else(|| root.pointer("/continuationContents/musicPlaylistShelfContinuation/contents"))
        .and_then(Value::as_array);

    let (tracks, mut cont) =
        items.map_or_else(|| (Vec::new(), None), |arr| parse_playlist_items(arr));
    if cont.is_none() {
        cont = root
            .pointer("/continuationContents/musicPlaylistShelfContinuation/continuations/0/nextContinuationData/continuation")
            .and_then(Value::as_str)
            .map(ToString::to_string);
    }
    (tracks, cont)
}

fn parse_playlist_items(items: &[Value]) -> (Vec<Track>, Option<String>) {
    let mut tracks = Vec::new();
    let mut continuation = None;
    for item in items {
        if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
            && let Some(t) = parse_track_from_mrl(mrl, None, None)
        {
            tracks.push(t);
        } else if let Some(tok) = item
            .pointer("/continuationItemRenderer/continuationEndpoint/continuationCommand/token")
            .and_then(Value::as_str)
        {
            continuation = Some(tok.to_string());
        }
    }
    (tracks, continuation)
}

fn extract_playlist_author(header: Option<&Value>) -> Option<String> {
    let h = header?;
    if let Some(facepile_name) = h
        .pointer("/facepile/avatarStackViewModel/text/content")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Some(facepile_name.to_string());
    }
    if let Some(strap) = h.get("straplineTextOne").and_then(extract_runs_text) {
        let trimmed = strap.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    h.get("subtitle")
        .and_then(extract_runs_text)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}
