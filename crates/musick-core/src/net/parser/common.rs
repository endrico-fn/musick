use serde_json::Value;

use crate::domain::ArtworkAspect;

pub use super::runs::{ArtistAccumulator, parse_album_meta_runs, parse_byline_runs};

pub fn extract_runs_text(val: &Value) -> Option<String> {
    if let Some(simple) = val.get("simpleText").and_then(Value::as_str) {
        return Some(simple.to_string());
    }
    let runs = val.get("runs")?.as_array()?;
    let mut out = String::new();
    for run in runs {
        if let Some(t) = run.get("text").and_then(Value::as_str) {
            out.push_str(t);
        }
    }
    if out.is_empty() { None } else { Some(out) }
}

pub fn best_thumbnail_with_aspect(val: &Value) -> Option<(String, ArtworkAspect)> {
    let list = val
        .pointer("/musicThumbnailRenderer/thumbnail/thumbnails")
        .or_else(|| val.pointer("/thumbnail/thumbnails"))
        .or_else(|| val.get("thumbnails"))
        .and_then(Value::as_array)?;

    let best = list
        .iter()
        .max_by_key(|t| t.get("width").and_then(Value::as_u64).unwrap_or(0))?;

    let url = best.get("url").and_then(Value::as_str)?;
    let width = best.get("width").and_then(Value::as_u64).unwrap_or(0);
    let height = best.get("height").and_then(Value::as_u64).unwrap_or(0);

    let is_landscape =
        (width > 0 && height > 0 && width * 10 > height * 12) || url.contains("i.ytimg.com/vi/");

    let aspect = if is_landscape {
        ArtworkAspect::Landscape
    } else {
        ArtworkAspect::Square
    };

    Some((upgrade_thumbnail_url(url, aspect), aspect))
}

pub fn best_thumbnail(val: &Value) -> Option<String> {
    best_thumbnail_with_aspect(val).map(|(url, _)| url)
}

pub fn best_banner_thumbnail(val: &Value) -> Option<String> {
    let list = val
        .pointer("/musicThumbnailRenderer/thumbnail/thumbnails")
        .or_else(|| val.pointer("/thumbnail/thumbnails"))
        .or_else(|| val.get("thumbnails"))
        .and_then(Value::as_array)?;
    let url = list
        .iter()
        .max_by_key(|t| t.get("width").and_then(Value::as_u64).unwrap_or(0))?
        .get("url")
        .and_then(Value::as_str)?;
    if let Some(idx) = url.find("=w") {
        let base = &url[..idx];
        return Some(format!("{base}=w1600-h680-p-l90-rj"));
    }
    Some(url.to_string())
}

pub fn best_square_thumbnail(val: &Value) -> Option<String> {
    let list = val
        .pointer("/musicThumbnailRenderer/thumbnail/thumbnails")
        .or_else(|| val.pointer("/thumbnail/thumbnails"))
        .or_else(|| val.get("thumbnails"))
        .and_then(Value::as_array)?;
    let url = list
        .iter()
        .max_by_key(|t| t.get("width").and_then(Value::as_u64).unwrap_or(0))?
        .get("url")
        .and_then(Value::as_str)?;
    if let Some(idx) = url.find("=w") {
        let base = &url[..idx];
        return Some(format!("{base}=w544-h544-l90-rj"));
    }
    Some(url.to_string())
}

fn upgrade_thumbnail_url(url: &str, aspect: ArtworkAspect) -> String {
    if let Some(idx) = url.find("=w") {
        let base = &url[..idx];
        return match aspect {
            ArtworkAspect::Square => format!("{base}=w544-h544-l90-rj"),
            ArtworkAspect::Landscape => format!("{base}=w800-h450-l90-rj"),
        };
    }
    if url.contains("i.ytimg.com/vi/") && url.contains("/hqdefault.jpg") {
        return url.replace("/hqdefault.jpg", "/sddefault.jpg");
    }
    url.to_string()
}

pub fn parse_duration_text(text: &str) -> u64 {
    let parts: Vec<u64> = text
        .trim()
        .split(':')
        .filter_map(|p| p.trim().parse::<u64>().ok())
        .collect();
    match parts.as_slice() {
        [m, s] => m * 60 + s,
        [h, m, s] => h * 3600 + m * 60 + s,
        _ => 0,
    }
}

pub fn flex_col_text(mrl: &Value, index: usize) -> Option<String> {
    mrl.pointer(&format!(
        "/flexColumns/{index}/musicResponsiveListItemFlexColumnRenderer/text"
    ))
    .and_then(extract_runs_text)
}

/// Extracts `(artist_id, album_id)` from `menu.menuRenderer.items`.
pub fn extract_menu_browse_links(node: &Value) -> (Option<String>, Option<String>) {
    let mut artist_id = None;
    let mut album_id = None;

    let Some(items) = node
        .pointer("/menu/menuRenderer/items")
        .and_then(Value::as_array)
    else {
        return (artist_id, album_id);
    };

    for item in items {
        let Some(bid) = item
            .pointer("/menuNavigationItemRenderer/navigationEndpoint/browseEndpoint/browseId")
            .and_then(Value::as_str)
        else {
            continue;
        };
        if bid.starts_with("UC") && artist_id.is_none() {
            artist_id = Some(bid.to_string());
        } else if bid.starts_with("MPREb_") && album_id.is_none() {
            album_id = Some(bid.to_string());
        }
    }

    (artist_id, album_id)
}

pub fn is_four_digit_year(text: &str) -> bool {
    text.len() == 4 && text.chars().all(|c| c.is_ascii_digit())
}

pub fn has_explicit_badge(node: &Value) -> bool {
    for key in ["badges", "subtitleBadges"] {
        if node.get(key).and_then(Value::as_array).is_some_and(|arr| {
            arr.iter().any(|b| {
                b.pointer("/musicInlineBadgeRenderer/icon/iconType")
                    .and_then(Value::as_str)
                    == Some("MUSIC_EXPLICIT_BADGE")
            })
        }) {
            return true;
        }
    }
    false
}
