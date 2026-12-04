use serde_json::Value;

use crate::domain::{AlbumDetail, AlbumSummary};

use super::common::{
    ArtistAccumulator, best_thumbnail, extract_runs_text, has_explicit_badge, is_four_digit_year,
    parse_album_meta_runs,
};
use super::track::parse_track_from_mrl;

pub fn parse_album_detail(root: &Value, browse_id: &str) -> AlbumDetail {
    let header = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer")
        .or_else(|| root.pointer("/header/musicDetailHeaderRenderer"));

    let title = header
        .and_then(|h| h.get("title"))
        .and_then(extract_runs_text)
        .unwrap_or_else(|| "Album".to_string());
    let thumb = header
        .and_then(|h| h.get("thumbnail"))
        .and_then(best_thumbnail);
    let description = header
        .and_then(|h| {
            h.pointer("/description/musicDescriptionShelfRenderer/description")
                .or_else(|| h.get("description"))
        })
        .and_then(extract_runs_text);
    let explicit = header.is_some_and(has_explicit_badge);

    let (artist, artist_id, year, album_type) = extract_album_header_meta(header);
    let mut tracks = Vec::new();
    let mut other_versions = Vec::new();

    let sections = root
        .pointer("/contents/twoColumnBrowseResultsRenderer/secondaryContents/sectionListRenderer/contents")
        .or_else(|| {
            root.pointer("/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        })
        .and_then(Value::as_array);

    if let Some(secs) = sections {
        for sec in secs {
            if let Some(items) = sec
                .pointer("/musicShelfRenderer/contents")
                .and_then(Value::as_array)
            {
                for item in items {
                    if let Some(mrl) = item.get("musicResponsiveListItemRenderer")
                        && let Some(mut t) =
                            parse_track_from_mrl(mrl, Some((&title, browse_id)), thumb.as_deref())
                    {
                        if t.artist == "Unknown Artist" && !artist.is_empty() {
                            t.artist.clone_from(&artist);
                            t.artist_id.clone_from(&artist_id);
                        } else if t.artist_id.is_none() {
                            t.artist_id.clone_from(&artist_id);
                        }
                        tracks.push(t);
                    }
                }
            } else if let Some(carousel) = sec.get("musicCarouselShelfRenderer") {
                let heading = carousel
                    .pointer("/header/musicCarouselShelfBasicHeaderRenderer/title")
                    .and_then(extract_runs_text)
                    .unwrap_or_default()
                    .to_lowercase();
                if heading.contains("other version") {
                    parse_other_versions(
                        carousel,
                        &artist,
                        artist_id.as_deref(),
                        browse_id,
                        &mut other_versions,
                    );
                }
            }
        }
    }

    AlbumDetail {
        browse_id: browse_id.to_string(),
        title,
        artist: if artist.is_empty() {
            "Unknown Artist".to_string()
        } else {
            artist
        },
        artist_id,
        year,
        album_type,
        explicit,
        description,
        thumbnail_url: thumb,
        tracks,
        other_versions,
    }
}

fn parse_other_versions(
    carousel: &Value,
    default_artist: &str,
    default_artist_id: Option<&str>,
    current_browse_id: &str,
    out: &mut Vec<AlbumSummary>,
) {
    let Some(items) = carousel.get("contents").and_then(Value::as_array) else {
        return;
    };
    for item in items {
        let Some(two_row) = item.get("musicTwoRowItemRenderer") else {
            continue;
        };
        let Some(bid) = two_row
            .pointer("/navigationEndpoint/browseEndpoint/browseId")
            .and_then(Value::as_str)
        else {
            continue;
        };
        if bid == current_browse_id || out.iter().any(|v| v.browse_id == bid) {
            continue;
        }
        let Some(title) = two_row.get("title").and_then(extract_runs_text) else {
            continue;
        };
        let (parsed_artist, parsed_aid, year, album_type) =
            parse_album_meta_runs(two_row.pointer("/subtitle/runs"));
        out.push(AlbumSummary {
            browse_id: bid.to_string(),
            title,
            artist: if parsed_artist.is_empty() {
                default_artist.to_string()
            } else {
                parsed_artist
            },
            artist_id: parsed_aid.or_else(|| default_artist_id.map(ToString::to_string)),
            year,
            album_type: album_type.or_else(|| Some("Album".to_string())),
            thumbnail_url: two_row.get("thumbnailRenderer").and_then(best_thumbnail),
            explicit: has_explicit_badge(two_row),
        });
    }
}

fn extract_album_header_meta(
    header: Option<&Value>,
) -> (String, Option<String>, Option<String>, Option<String>) {
    let mut artists = ArtistAccumulator::default();
    let mut year = None;
    let mut album_type = None;

    let Some(h) = header else {
        return (String::new(), None, year, album_type);
    };

    for key in ["straplineTextOne", "subtitle"] {
        if let Some(runs) = h.pointer(&format!("/{key}/runs")).and_then(Value::as_array) {
            for r in runs {
                let t = r.get("text").and_then(Value::as_str).unwrap_or("").trim();
                if t.is_empty() || matches!(t, "•" | "·") {
                    continue;
                }
                if matches!(t, "," | "&") {
                    artists.note_separator(t);
                    continue;
                }
                if let Some(bid) = r
                    .pointer("/navigationEndpoint/browseEndpoint/browseId")
                    .and_then(Value::as_str)
                {
                    if bid.starts_with("UC") {
                        artists.push(t, Some(bid));
                    }
                } else if is_four_digit_year(t) {
                    year = Some(t.to_string());
                } else if matches!(
                    t.to_ascii_lowercase().as_str(),
                    "album" | "single" | "ep" | "live" | "compilation"
                ) {
                    album_type = Some(t.to_string());
                } else if key == "straplineTextOne" || artists.is_empty() {
                    artists.push(t, None);
                }
            }
        }
    }

    let (artist, artist_id) = artists.finish();
    (artist, artist_id, year, album_type)
}
