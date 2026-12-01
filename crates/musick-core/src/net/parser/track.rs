use serde_json::Value;

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, PlaylistSummary, Track, TrackSourceKind,
};

use super::common::{
    best_thumbnail, best_thumbnail_with_aspect, extract_runs_text, flex_col_text,
    parse_album_meta_runs, parse_duration_text,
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

    let (artist, artist_id, album, album_id, mut duration_secs, tagged_video) =
        parse_track_runs(mrl, fallback_album);

    if duration_secs == 0
        && let Some(fixed) = mrl
            .pointer("/fixedColumns/0/musicResponsiveListItemFixedColumnRenderer/text")
            .and_then(extract_runs_text)
    {
        duration_secs = parse_duration_text(&fixed);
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

    let is_video = tagged_video
        || matches!(
            video_type,
            "MUSIC_VIDEO_TYPE_OMV" | "MUSIC_VIDEO_TYPE_UGC" | "MUSIC_VIDEO_TYPE_PODCAST_EPISODE"
        )
        || aspect == ArtworkAspect::Landscape;

    let explicit = mrl
        .get("badges")
        .and_then(Value::as_array)
        .is_some_and(|arr| {
            arr.iter().any(|b| {
                b.pointer("/musicInlineBadgeRenderer/icon/iconType")
                    .and_then(Value::as_str)
                    == Some("MUSIC_EXPLICIT_BADGE")
            })
        });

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
            aspect
        },
    })
}

fn parse_track_runs(
    mrl: &Value,
    fallback_album: Option<(&str, &str)>,
) -> (
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    u64,
    bool,
) {
    let mut artist = String::new();
    let mut artist_id = None;
    let mut album = fallback_album.map(|(a, _)| a.to_string());
    let mut album_id = fallback_album.map(|(_, id)| id.to_string());
    let mut duration_secs = 0u64;
    let mut tagged_video = false;

    if let Some(runs) = mrl
        .pointer("/flexColumns/1/musicResponsiveListItemFlexColumnRenderer/text/runs")
        .and_then(Value::as_array)
    {
        for run in runs {
            let text = run.get("text").and_then(Value::as_str).unwrap_or("").trim();
            if text.is_empty() || matches!(text, "•" | "·" | "," | "&") {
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
                    if artist.is_empty() {
                        artist = text.to_string();
                        artist_id = Some(bid.to_string());
                    }
                    continue;
                }
                if bid.starts_with("MPREb_") {
                    album = Some(text.to_string());
                    album_id = Some(bid.to_string());
                    continue;
                }
            }
            let parsed_dur = parse_duration_text(text);
            if parsed_dur > 0 {
                duration_secs = parsed_dur;
            } else if artist.is_empty()
                && !text.eq_ignore_ascii_case("song")
                && !text.contains("plays")
                && !text.contains("views")
            {
                artist = text.to_string();
            }
        }
    }

    (
        artist,
        artist_id,
        album,
        album_id,
        duration_secs,
        tagged_video,
    )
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
