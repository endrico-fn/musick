use serde_json::Value;

use crate::domain::ArtworkAspect;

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

pub fn parse_subtitle_runs(val: Option<&Value>) -> (String, Option<String>, u64) {
    let mut artist = String::new();
    let mut artist_id = None;
    let mut dur = 0u64;
    if let Some(runs) = val.and_then(|v| v.get("runs")).and_then(Value::as_array) {
        for r in runs {
            let t = r.get("text").and_then(Value::as_str).unwrap_or("").trim();
            if t.is_empty() || t == "•" || t.eq_ignore_ascii_case("song") {
                continue;
            }
            if let Some(bid) = r
                .pointer("/navigationEndpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
                && bid.starts_with("UC")
                && artist.is_empty()
            {
                artist = t.to_string();
                artist_id = Some(bid.to_string());
                continue;
            }
            let d = parse_duration_text(t);
            if d > 0 {
                dur = d;
            } else if artist.is_empty() && !t.eq_ignore_ascii_case("video") {
                artist = t.to_string();
            }
        }
    }
    (artist, artist_id, dur)
}

pub fn parse_album_meta_runs(
    runs: Option<&Value>,
) -> (String, Option<String>, Option<String>, Option<String>) {
    let mut artist = String::new();
    let mut artist_id = None;
    let mut year = None;
    let mut album_type = None;

    if let Some(arr) = runs.and_then(Value::as_array) {
        for r in arr {
            let t = r.get("text").and_then(Value::as_str).unwrap_or("").trim();
            if t.is_empty() || t == "•" || t == "·" {
                continue;
            }
            if matches!(t, "Album" | "Single" | "EP") {
                album_type = Some(t.to_string());
                continue;
            }
            if t.len() == 4 && t.chars().all(|c| c.is_ascii_digit()) {
                year = Some(t.to_string());
                continue;
            }
            if let Some(bid) = r
                .pointer("/navigationEndpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
                && bid.starts_with("UC")
                && artist.is_empty()
            {
                artist = t.to_string();
                artist_id = Some(bid.to_string());
                continue;
            }
            if artist.is_empty() {
                artist = t.to_string();
            }
        }
    }

    (artist, artist_id, year, album_type)
}
