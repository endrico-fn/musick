use serde_json::Value;

use crate::domain::{SearchFilter, SearchResults};

use super::common::extract_runs_text;
use super::search_card::parse_top_result_card;
use super::track::{
    parse_album_from_mrl, parse_artist_from_mrl, parse_playlist_from_mrl, parse_track_from_mrl,
};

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
        let Some(section_list) = tab.pointer("/tabRenderer/content/sectionListRenderer") else {
            continue;
        };
        if res.continuation.is_none() {
            res.continuation = section_list
                .pointer("/continuations/0/nextContinuationData/continuation")
                .and_then(Value::as_str)
                .map(ToString::to_string);
        }
        let Some(sections) = section_list.get("contents").and_then(Value::as_array) else {
            continue;
        };

        for section in sections {
            if let Some(card) = section.get("musicCardShelfRenderer") {
                parse_top_result_card(card, &mut res);
            }
            if let Some(shelf) = section.get("musicShelfRenderer") {
                parse_music_shelf(shelf, filter, &mut res);
            }
            if let Some(item_sec) = section.get("itemSectionRenderer") {
                parse_item_section(item_sec, filter, &mut res);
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
    } else if let Some(list) = root.pointer("/continuationContents/sectionListContinuation") {
        res.continuation = list
            .pointer("/continuations/0/nextContinuationData/continuation")
            .and_then(Value::as_str)
            .map(ToString::to_string);
        if let Some(sections) = list.get("contents").and_then(Value::as_array) {
            for section in sections {
                if let Some(shelf) = section.get("musicShelfRenderer") {
                    parse_music_shelf(shelf, filter, &mut res);
                }
                if let Some(item_sec) = section.get("itemSectionRenderer") {
                    parse_item_section(item_sec, filter, &mut res);
                }
            }
        }
    }

    res
}

fn parse_item_section(item_sec: &Value, filter: SearchFilter, res: &mut SearchResults) {
    let Some(contents) = item_sec.get("contents").and_then(Value::as_array) else {
        return;
    };
    for entry in contents {
        if let Some(shelf) = entry.get("musicShelfRenderer") {
            parse_music_shelf(shelf, filter, res);
        } else if let Some(mrl) = entry.get("musicResponsiveListItemRenderer") {
            route_mrl_by_filter(mrl, filter, "", res);
        }
    }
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
    if is_non_music_shelf(&shelf_title) {
        return;
    }
    let Some(items) = shelf.get("contents").and_then(Value::as_array) else {
        return;
    };

    for item in items {
        if let Some(mrl) = item.get("musicResponsiveListItemRenderer") {
            route_mrl_by_filter(mrl, filter, &shelf_title, res);
        }
    }
}

fn route_mrl_by_filter(
    mrl: &Value,
    filter: SearchFilter,
    shelf_title: &str,
    res: &mut SearchResults,
) {
    match filter {
        SearchFilter::Songs => push_song_unique(mrl, res),
        SearchFilter::Albums => push_album_unique(mrl, res),
        SearchFilter::Artists => push_artist_unique(mrl, res),
        SearchFilter::Playlists => push_playlist_unique(mrl, res),
        SearchFilter::All => {
            if shelf_title.contains("song") || shelf_title.contains("video") {
                push_song_unique(mrl, res);
            } else if shelf_title.contains("album") {
                push_album_unique(mrl, res);
            } else if shelf_title.contains("artist") {
                push_artist_unique(mrl, res);
            } else if shelf_title.contains("playlist") {
                push_playlist_unique(mrl, res);
            } else {
                classify_mrl_into_results(mrl, res);
            }
        }
    }
}

pub(super) fn classify_mrl_into_results(mrl: &Value, res: &mut SearchResults) {
    if is_non_music_mrl(mrl) {
        return;
    }
    let page_type = mrl
        .pointer("/navigationEndpoint/browseEndpoint/browseEndpointContextSupportedConfigs/browseEndpointContextMusicConfig/pageType")
        .and_then(Value::as_str)
        .unwrap_or("");
    let browse_id = mrl
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str);

    if let Some(bid) = browse_id {
        if page_type == "MUSIC_PAGE_TYPE_USER_CHANNEL"
            || page_type == "MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE"
            || page_type == "MUSIC_PAGE_TYPE_NON_MUSIC_AUDIO_TRACK_PAGE"
        {
            return;
        }
        if page_type == "MUSIC_PAGE_TYPE_ARTIST" || bid.starts_with("UC") {
            push_artist_unique(mrl, res);
            return;
        }
        if page_type == "MUSIC_PAGE_TYPE_ALBUM" || bid.starts_with("MPREb_") {
            push_album_unique(mrl, res);
            return;
        }
        if page_type == "MUSIC_PAGE_TYPE_PLAYLIST"
            || bid.starts_with("VL")
            || bid.starts_with("PL")
            || bid.starts_with("RD")
        {
            push_playlist_unique(mrl, res);
            return;
        }
    }
    push_song_unique(mrl, res);
}

fn is_non_music_shelf(title_lower: &str) -> bool {
    title_lower.contains("podcast")
        || title_lower.contains("episode")
        || title_lower.contains("profile")
        || title_lower.contains("audiobook")
}

fn is_non_music_mrl(mrl: &Value) -> bool {
    let video_type = mrl
        .pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint/watchEndpointMusicSupportedConfigs/watchEndpointMusicConfig/musicVideoType")
        .or_else(|| mrl.pointer("/flexColumns/0/musicResponsiveListItemFlexColumnRenderer/text/runs/0/navigationEndpoint/watchEndpoint/watchEndpointMusicSupportedConfigs/watchEndpointMusicConfig/musicVideoType"))
        .and_then(Value::as_str)
        .unwrap_or("");
    if video_type == "MUSIC_VIDEO_TYPE_PODCAST_EPISODE" {
        return true;
    }
    let lead_sub = mrl
        .pointer("/flexColumns/1/musicResponsiveListItemFlexColumnRenderer/text/runs/0/text")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_lowercase();
    matches!(
        lead_sub.as_str(),
        "episode" | "podcast" | "profile" | "audiobook"
    )
}

fn push_song_unique(mrl: &Value, res: &mut SearchResults) {
    if is_non_music_mrl(mrl) {
        return;
    }
    if let Some(t) = parse_track_from_mrl(mrl, None, None)
        && !res.songs.iter().any(|existing| existing.id == t.id)
    {
        res.songs.push(t);
    }
}

fn push_album_unique(mrl: &Value, res: &mut SearchResults) {
    if let Some(a) = parse_album_from_mrl(mrl)
        && !res
            .albums
            .iter()
            .any(|existing| existing.browse_id == a.browse_id)
    {
        res.albums.push(a);
    }
}

fn push_artist_unique(mrl: &Value, res: &mut SearchResults) {
    if let Some(a) = parse_artist_from_mrl(mrl)
        && !res
            .artists
            .iter()
            .any(|existing| existing.browse_id == a.browse_id)
    {
        res.artists.push(a);
    }
}

fn push_playlist_unique(mrl: &Value, res: &mut SearchResults) {
    if let Some(p) = parse_playlist_from_mrl(mrl)
        && !res.playlists.iter().any(|existing| existing.id == p.id)
    {
        res.playlists.push(p);
    }
}
