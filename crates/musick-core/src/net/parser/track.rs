use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, PlaylistSummary, Track, TrackSourceKind,
};

use super::common::{
    ArtistAccumulator, best_thumbnail, best_thumbnail_with_aspect, extract_menu_browse_links,
    extract_runs_text, flex_col_text, has_explicit_badge, parse_album_meta_runs,
    parse_duration_text,
};

pub fn parse_track_from_mrl(
    mrl: &Value,
    fallback_album: Option<(&str, &str)>,
    fallback_thumb: Option<&str>,
) -> Option<Track> {
    let watch_ep = mrl
        .pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint")
        .or_else(|| mrl.pointer("/flexColumns/0/musicResponsiveListItemFlexColumnRenderer/text/runs/0/navigationEndpoint/watchEndpoint"));

    let video_id = mrl
        .pointer("/playlistItemData/videoId")
        .or_else(|| watch_ep.and_then(|w| w.get("videoId")))
        .and_then(Value::as_str)?;

    let title = flex_col_text(mrl, 0)?;

    let ParsedTrackRuns {
        artist,
        mut artist_id,
        album,
        mut album_id,
        mut duration_secs,
        play_count,
        tagged_video,
    } = parse_track_runs(mrl, fallback_album);

    if artist_id.is_none() || album_id.is_none() {
        let (menu_artist_id, menu_album_id) = extract_menu_browse_links(mrl);
        if artist_id.is_none() {
            artist_id = menu_artist_id;
        }
        if album_id.is_none() {
            album_id = menu_album_id;
        }
    }

    if duration_secs == 0 {
        duration_secs = extract_fixed_duration(mrl);
    }

    let (thumb, aspect) = mrl
        .get("thumbnail")
        .and_then(best_thumbnail_with_aspect)
        .map_or_else(
            || {
                (
                    fallback_thumb.map(ToString::to_string),
                    ArtworkAspect::Square,
                )
            },
            |(u, a)| (Some(u), a),
        );

    let video_type = watch_ep
        .and_then(|w| {
            w.pointer("/watchEndpointMusicSupportedConfigs/watchEndpointMusicConfig/musicVideoType")
        })
        .and_then(Value::as_str)
        .unwrap_or("");

    let is_explicit_audio = video_type == "MUSIC_VIDEO_TYPE_ATV";
    let is_studio_album_track = fallback_album.is_some();
    let is_video = if is_studio_album_track {
        tagged_video
    } else {
        !is_explicit_audio
            && (tagged_video
                || matches!(
                    video_type,
                    "MUSIC_VIDEO_TYPE_OMV"
                        | "MUSIC_VIDEO_TYPE_UGC"
                        | "MUSIC_VIDEO_TYPE_PODCAST_EPISODE"
                )
                || aspect == ArtworkAspect::Landscape)
    };

    let explicit = has_explicit_badge(mrl);

    Some(Track {
        id: video_id.to_string(),
        title,
        artist: if artist.is_empty() {
            "Unknown Artist".to_string()
        } else {
            artist
        },
        artist_id,
        album,
        album_id,
        duration_secs,
        play_count,
        thumbnail_url: thumb,
        explicit,
        source_kind: if is_video {
            TrackSourceKind::Video
        } else {
            TrackSourceKind::AudioTrack
        },
        artwork_aspect: if is_video {
            ArtworkAspect::Landscape
        } else {
            ArtworkAspect::Square
        },
    })
}

fn extract_fixed_duration(mrl: &Value) -> u64 {
    let Some(fixed_cols) = mrl.get("fixedColumns").and_then(Value::as_array) else {
        return 0;
    };
    for col in fixed_cols {
        if let Some(txt) = col
            .pointer("/musicResponsiveListItemFixedColumnRenderer/text")
            .and_then(extract_runs_text)
        {
            let d = parse_duration_text(&txt);
            if d > 0 {
                return d;
            }
        }
    }
    0
}

struct ParsedTrackRuns {
    artist: String,
    artist_id: Option<String>,
    album: Option<String>,
    album_id: Option<String>,
    duration_secs: u64,
    play_count: Option<String>,
    tagged_video: bool,
}

fn parse_track_runs(mrl: &Value, fallback_album: Option<(&str, &str)>) -> ParsedTrackRuns {
    let mut artists = ArtistAccumulator::default();
    let mut album = fallback_album.map(|(a, _)| a.to_string());
    let mut album_id = fallback_album.map(|(_, id)| id.to_string());
    let mut duration_secs = 0u64;
    let mut play_count = None;
    let mut tagged_video = false;

    let Some(flex_cols) = mrl.get("flexColumns").and_then(Value::as_array) else {
        let (artist, artist_id) = artists.finish();
        return ParsedTrackRuns {
            artist,
            artist_id,
            album,
            album_id,
            duration_secs,
            play_count,
            tagged_video,
        };
    };

    for (col_idx, col) in flex_cols.iter().enumerate().skip(1) {
        let Some(runs) = col
            .pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs")
            .and_then(Value::as_array)
        else {
            continue;
        };

        let mut saw_bullet_in_col = false;
        for run in runs {
            let text = run.get("text").and_then(Value::as_str).unwrap_or("").trim();
            if text.is_empty() {
                continue;
            }
            if matches!(text, "•" | "·") {
                if !artists.is_empty() {
                    saw_bullet_in_col = true;
                }
                continue;
            }
            if matches!(text, "," | "&") {
                artists.note_separator(text);
                continue;
            }
            if text.eq_ignore_ascii_case("video") {
                tagged_video = true;
                continue;
            }
            if let Some(bid) = run
                .pointer("/navigationEndpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
            {
                if bid.starts_with("UC") {
                    artists.push(text, Some(bid));
                    continue;
                }
                if bid.starts_with("MPREb_") {
                    album = Some(text.to_string());
                    album_id = Some(bid.to_string());
                    continue;
                }
            }
            let lower = text.to_lowercase();
            let parsed_dur = parse_duration_text(text);
            if parsed_dur > 0 {
                duration_secs = parsed_dur;
            } else if play_count.is_none()
                && (lower.contains("plays") || lower.contains("views"))
                && text.chars().any(|c| c.is_ascii_digit())
            {
                play_count = Some(text.to_string());
            } else if col_idx == 1
                && !saw_bullet_in_col
                && !text.eq_ignore_ascii_case("song")
                && !lower.contains("plays")
                && !lower.contains("views")
                && !lower.contains("listeners")
            {
                artists.push(text, None);
            }
        }
    }

    let (artist, artist_id) = artists.finish();
    ParsedTrackRuns {
        artist,
        artist_id,
        album,
        album_id,
        duration_secs,
        play_count,
        tagged_video,
    }
}

pub fn parse_album_from_mrl(mrl: &Value) -> Option<AlbumSummary> {
    let browse_id = mrl
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str)?;
    let title = flex_col_text(mrl, 0)?;
    let (artist, artist_id, year, album_type) = parse_album_meta_runs(
        mrl.pointer("/flexColumns/1/musicResponsiveListItemFlexColumnRenderer/text/runs"),
    );

    Some(AlbumSummary {
        browse_id: browse_id.to_string(),
        title,
        artist: if artist.is_empty() {
            "Various Artists".to_string()
        } else {
            artist
        },
        artist_id,
        year,
        album_type,
        thumbnail_url: mrl.get("thumbnail").and_then(best_thumbnail),
        explicit: has_explicit_badge(mrl),
    })
}

pub fn parse_artist_from_mrl(mrl: &Value) -> Option<ArtistSummary> {
    let browse_id = mrl
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str)?;
    let name = flex_col_text(mrl, 0)?;
    let subtitle = flex_col_text(mrl, 1);

    Some(ArtistSummary {
        browse_id: browse_id.to_string(),
        name,
        subscribers: subtitle,
        thumbnail_url: mrl.get("thumbnail").and_then(best_thumbnail),
    })
}

pub fn parse_playlist_from_mrl(mrl: &Value) -> Option<PlaylistSummary> {
    let browse_id = mrl
        .pointer("/navigationEndpoint/browseEndpoint/browseId")
        .and_then(Value::as_str)?;
    let title = flex_col_text(mrl, 0)?;
    let subtitle = flex_col_text(mrl, 1);

    Some(PlaylistSummary {
        id: browse_id.to_string(),
        title,
        author: subtitle,
        track_count: None,
        thumbnail_url: mrl.get("thumbnail").and_then(best_thumbnail),
        is_local: false,
    })
}
