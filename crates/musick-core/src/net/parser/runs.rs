use serde_json::Value;

use super::common::{is_four_digit_year, parse_duration_text};

#[derive(Default)]
pub struct ArtistAccumulator {
    names: Vec<String>,
    seps: Vec<&'static str>,
    pending_sep: &'static str,
    pub first_id: Option<String>,
}

impl ArtistAccumulator {
    pub fn note_separator(&mut self, raw: &str) {
        if self.names.is_empty() {
            return;
        }
        let trimmed = raw.trim();
        if trimmed == "&" {
            self.pending_sep = " & ";
        } else if trimmed == "," {
            self.pending_sep = ", ";
        }
    }

    pub fn push(&mut self, name: &str, browse_id: Option<&str>) {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return;
        }
        if self.first_id.is_none()
            && let Some(bid) = browse_id
            && bid.starts_with("UC")
        {
            self.first_id = Some(bid.to_string());
        }
        if self.names.iter().any(|n| n.eq_ignore_ascii_case(trimmed)) {
            return;
        }
        if !self.names.is_empty() {
            let sep = if self.pending_sep.is_empty() {
                ", "
            } else {
                self.pending_sep
            };
            self.seps.push(sep);
        }
        self.names.push(trimmed.to_string());
        self.pending_sep = "";
    }

    pub fn is_empty(&self) -> bool {
        self.names.is_empty()
    }

    pub fn finish(self) -> (String, Option<String>) {
        let mut out = String::new();
        for (idx, name) in self.names.iter().enumerate() {
            if idx > 0
                && let Some(sep) = self.seps.get(idx - 1)
            {
                out.push_str(sep);
            }
            out.push_str(name);
        }
        (out, self.first_id)
    }
}

/// Extracts `(artist, artist_id, album, album_id, duration_secs)` from a runs-based text node,
/// preserving multi-artist collaborations cleanly.
pub fn parse_byline_runs(
    val: Option<&Value>,
) -> (String, Option<String>, Option<String>, Option<String>, u64) {
    let mut artists = ArtistAccumulator::default();
    let mut album = None;
    let mut album_id = None;
    let mut dur = 0u64;
    let mut saw_bullet_after_artist = false;

    if let Some(runs) = val.and_then(|v| v.get("runs")).and_then(Value::as_array) {
        for r in runs {
            let t = r.get("text").and_then(Value::as_str).unwrap_or("").trim();
            if t.is_empty() {
                continue;
            }
            if matches!(t, "•" | "·") {
                if !artists.is_empty() {
                    saw_bullet_after_artist = true;
                }
                continue;
            }
            if matches!(t, "," | "&") {
                artists.note_separator(t);
                continue;
            }
            if t.eq_ignore_ascii_case("song") || t.eq_ignore_ascii_case("video") {
                continue;
            }
            if let Some(bid) = r
                .pointer("/navigationEndpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
            {
                if bid.starts_with("UC") {
                    artists.push(t, Some(bid));
                    continue;
                }
                if bid.starts_with("MPREb_") {
                    if album.is_none() {
                        album = Some(t.to_string());
                        album_id = Some(bid.to_string());
                    }
                    continue;
                }
            }
            let d = parse_duration_text(t);
            if d > 0 {
                dur = d;
            } else if !saw_bullet_after_artist
                && !t.contains("views")
                && !t.contains("plays")
                && !is_four_digit_year(t)
            {
                artists.push(t, None);
            }
        }
    }

    let (artist, artist_id) = artists.finish();
    (artist, artist_id, album, album_id, dur)
}

pub fn parse_album_meta_runs(
    runs: Option<&Value>,
) -> (String, Option<String>, Option<String>, Option<String>) {
    let mut artists = ArtistAccumulator::default();
    let mut year = None;
    let mut album_type = None;

    if let Some(arr) = runs.and_then(Value::as_array) {
        for r in arr {
            let t = r.get("text").and_then(Value::as_str).unwrap_or("").trim();
            if t.is_empty() || t == "•" || t == "·" {
                continue;
            }
            if matches!(t, "," | "&") {
                artists.note_separator(t);
                continue;
            }
            if matches!(t, "Album" | "Single" | "EP" | "Live" | "Compilation") {
                album_type = Some(t.to_string());
                continue;
            }
            if is_four_digit_year(t) {
                year = Some(t.to_string());
                continue;
            }
            if let Some(bid) = r
                .pointer("/navigationEndpoint/browseEndpoint/browseId")
                .and_then(Value::as_str)
                && bid.starts_with("UC")
            {
                artists.push(t, Some(bid));
                continue;
            }
            artists.push(t, None);
        }
    }

    let (artist, artist_id) = artists.finish();
    (artist, artist_id, year, album_type)
}
