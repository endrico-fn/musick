use serde_json::Value;

use crate::domain::Track;

const MAX_DURATION_DRIFT_SECS: f64 = 18.0;

pub(crate) fn select_best_lrclib_match<'a>(
    candidates: &'a [Value],
    clean_title: &str,
    main_artist: &str,
    track: &Track,
) -> Option<&'a Value> {
    let want_title = normalize_cmp(clean_title);
    let want_artist = normalize_cmp(main_artist);
    let mut best: Option<(i32, &'a Value)> = None;

    for item in candidates {
        let has_synced = item
            .get("syncedLyrics")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty());
        let has_plain = item
            .get("plainLyrics")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty());
        let is_inst = item
            .get("instrumental")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        if !has_synced && !has_plain && !is_inst {
            continue;
        }

        let cand_title = normalize_cmp(&clean_query(
            item.get("trackName").and_then(Value::as_str).unwrap_or(""),
        ));
        let cand_artist =
            normalize_cmp(item.get("artistName").and_then(Value::as_str).unwrap_or(""));

        let title_score = match_strength(&want_title, &cand_title);
        let artist_score = match_strength(&want_artist, &cand_artist);
        if title_score == 0 || artist_score == 0 {
            continue;
        }

        let mut dur_bonus = 0i32;
        if track.duration_secs > 0
            && let Some(cand_dur) = item.get("duration").and_then(Value::as_f64)
        {
            let diff = (cand_dur - track.duration_secs as f64).abs();
            if diff > MAX_DURATION_DRIFT_SECS {
                continue;
            }
            dur_bonus = if diff <= 8.0 {
                ((12.0 - diff) * 3.0) as i32
            } else {
                -((diff - 8.0) * 2.0) as i32
            };
        }

        let has_word_sync = item
            .get("hasWordSync")
            .and_then(Value::as_bool)
            .unwrap_or(false)
            || item
                .get("lyricsfile")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.trim().is_empty());
        let synced_bonus = if has_synced { 60 } else { 0 };
        let word_sync_bonus = if has_word_sync { 45 } else { 0 };
        let total =
            title_score * 30 + artist_score * 20 + synced_bonus + word_sync_bonus + dur_bonus;
        if best.is_none_or(|(best_score, _)| total > best_score) {
            best = Some((total, item));
        }
    }

    best.map(|(_, v)| v)
}

fn match_strength(want: &str, cand: &str) -> i32 {
    if want.is_empty() || cand.is_empty() {
        return 0;
    }
    if want == cand {
        3
    } else if cand.contains(want) || want.contains(cand) {
        2
    } else {
        let want_words: Vec<&str> = want.split_whitespace().collect();
        let hits = want_words.iter().filter(|w| cand.contains(**w)).count();
        i32::from(!want_words.is_empty() && hits * 2 >= want_words.len())
    }
}

fn normalize_cmp(input: &str) -> String {
    input
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c.is_whitespace() {
                c
            } else {
                ' '
            }
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Removes duplicated `"Artist - Title"` prefixes common on `YouTube` video uploads.
pub(crate) fn strip_artist_prefix(title: &str, artist: &str) -> String {
    let trimmed = title.trim();
    let artist_norm = normalize_cmp(artist);
    if artist_norm.is_empty() {
        return trimmed.to_string();
    }
    for sep in [" - ", " – ", " — "] {
        if let Some((prefix, rest)) = trimmed.split_once(sep)
            && !rest.trim().is_empty()
            && normalize_cmp(prefix) == artist_norm
        {
            return rest.trim().to_string();
        }
    }
    trimmed.to_string()
}

pub(crate) fn clean_query(input: &str) -> String {
    let mut out = strip_bracketed_noise(input, '(', ')');
    out = strip_bracketed_noise(&out, '[', ']');
    for suffix in [
        " - remastered",
        " - single version",
        " - radio edit",
        " - album version",
        " - explicit",
        " - live",
    ] {
        let lower = out.to_ascii_lowercase();
        if let Some(pos) = lower.find(suffix) {
            out.truncate(pos);
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn strip_bracketed_noise(input: &str, open: char, close: char) -> String {
    let mut result = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(start) = rest.find(open) {
        result.push_str(&rest[..start]);
        let after_open = &rest[start + open.len_utf8()..];
        if let Some(end) = after_open.find(close) {
            let inner = after_open[..end].trim();
            if !is_noise_tag(inner) {
                result.push(open);
                result.push_str(inner);
                result.push(close);
            }
            rest = &after_open[end + close.len_utf8()..];
        } else {
            result.push(open);
            rest = after_open;
        }
    }
    result.push_str(rest);
    result
}

fn is_noise_tag(inner: &str) -> bool {
    let lower = inner.to_ascii_lowercase();
    [
        "official",
        "lyrics",
        "lyric video",
        "audio",
        "visualizer",
        "music video",
        "feat.",
        "feat ",
        "ft.",
        "ft ",
        "featuring ",
        "remaster",
        "radio edit",
        "deluxe",
        "explicit",
        "clean",
        "bonus track",
        "single version",
        "album version",
    ]
    .iter()
    .any(|kw| lower.contains(kw))
}

pub(crate) fn primary_artist(artist: &str) -> String {
    let trimmed = artist.trim();
    for sep in [", ", " & ", " feat. ", " ft. ", " x ", " X ", " and "] {
        if let Some((first, _)) = trimmed.split_once(sep) {
            let candidate = first.trim();
            if !candidate.is_empty() {
                return candidate.to_string();
            }
        }
    }
    trimmed.to_string()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::domain::{ArtworkAspect, Track, TrackSourceKind};

    use super::{clean_query, primary_artist, select_best_lrclib_match, strip_artist_prefix};

    #[test]
    fn cleans_feat_remaster_official_and_artist_prefix() {
        assert_eq!(
            clean_query("Stop The Wedding! (Official Music Video)"),
            "Stop The Wedding!"
        );
        assert_eq!(
            clean_query("Knee Socks (feat. Josh Homme) [Explicit]"),
            "Knee Socks"
        );
        assert_eq!(clean_query("505 - Remastered 2023 (Radio Edit)"), "505");
        assert_eq!(
            strip_artist_prefix("YOASOBI - 夜に駆ける", "YOASOBI"),
            "夜に駆ける"
        );
    }

    #[test]
    fn extracts_primary_artist_from_collaborations() {
        assert_eq!(
            primary_artist("Arctic Monkeys, Josh Homme"),
            "Arctic Monkeys"
        );
        assert_eq!(primary_artist("Ashe & FINNEAS"), "Ashe");
        assert_eq!(primary_artist("The Neighbourhood"), "The Neighbourhood");
    }

    #[test]
    fn rejects_mismatched_lrclib_search_hits() {
        let track = Track {
            id: "t1".to_string(),
            title: "Here Comes The Sun".to_string(),
            artist: "The Beatles".to_string(),
            artist_id: None,
            album: None,
            album_id: None,
            duration_secs: 185,
            play_count: None,
            thumbnail_url: None,
            explicit: false,
            source_kind: TrackSourceKind::AudioTrack,
            artwork_aspect: ArtworkAspect::Square,
        };
        let hits = vec![
            json!({
                "trackName": "Wrong Song",
                "artistName": "Other Band",
                "duration": 185.0,
                "syncedLyrics": "[00:01.00]Wrong"
            }),
            json!({
                "trackName": "Here Comes The Sun",
                "artistName": "The Beatles",
                "duration": 260.0,
                "syncedLyrics": "[00:01.00]Too long live version"
            }),
            json!({
                "trackName": "Here Comes The Sun (2019 Mix)",
                "artistName": "The Beatles",
                "duration": 186.0,
                "syncedLyrics": "[00:10.00]Here comes the sun"
            }),
        ];
        let picked = select_best_lrclib_match(&hits, "Here Comes The Sun", "The Beatles", &track);
        assert_eq!(
            picked
                .and_then(|v| v.get("trackName"))
                .and_then(|v| v.as_str()),
            Some("Here Comes The Sun (2019 Mix)")
        );
    }
}
