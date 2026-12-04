use std::collections::HashMap;

use serde_json::Value;

pub const DEFAULT_TRANSLATE_LANG: &str = "en";
const PLACEHOLDER_LINE: &str = "• • •";

pub fn normalize_lang_code(raw: Option<&str>) -> String {
    let candidate = raw.unwrap_or(DEFAULT_TRANSLATE_LANG).trim();
    if candidate.is_empty() {
        return DEFAULT_TRANSLATE_LANG.to_string();
    }
    let valid = candidate.len() <= 10
        && candidate
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !valid {
        return DEFAULT_TRANSLATE_LANG.to_string();
    }
    if let Some((lang, region)) = candidate.split_once('-') {
        if lang.is_empty() || region.is_empty() || region.contains('-') {
            return DEFAULT_TRANSLATE_LANG.to_string();
        }
        format!(
            "{}-{}",
            lang.to_ascii_lowercase(),
            region.to_ascii_uppercase()
        )
    } else {
        candidate.to_ascii_lowercase()
    }
}

pub fn parse_gtx_response(val: &Value) -> Option<(String, Option<String>)> {
    let segments = val.get(0)?.as_array()?;
    let mut combined = String::new();
    for seg in segments {
        if let Some(piece) = seg.get(0).and_then(Value::as_str) {
            combined.push_str(piece);
        }
    }
    Some((combined, extract_detected_lang(val)))
}

pub(crate) fn extract_detected_lang(val: &Value) -> Option<String> {
    val.get(2)
        .and_then(Value::as_str)
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
}

/// Parses `clients5.google.com/translate_a/t` multi-`q` responses (`[["translated", "lang"], ...]`)
/// guaranteeing strict 1:1 structural alignment with zero delimiter drift.
pub(crate) fn parse_clients5_batch_response(
    val: &Value,
    expected: usize,
) -> Option<(Vec<String>, Option<String>)> {
    let arr = val.as_array()?;
    if arr.len() != expected {
        return None;
    }
    let mut lines = Vec::with_capacity(expected);
    let mut lang_counts: HashMap<String, usize> = HashMap::new();

    for entry in arr {
        if let Some(pair) = entry.as_array() {
            let text = pair.first().and_then(Value::as_str)?;
            lines.push(text.trim().to_string());
            if let Some(lang) = pair
                .get(1)
                .and_then(Value::as_str)
                .map(|s| s.trim().to_lowercase())
                .filter(|s| !s.is_empty())
            {
                *lang_counts.entry(lang).or_insert(0) += 1;
            }
        } else {
            let text = entry.as_str()?;
            lines.push(text.trim().to_string());
        }
    }

    let detected = lang_counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|(lang, _)| lang);
    Some((lines, detected))
}

/// Aligns GTX fallback response segments 1:1 by tracking `\n\n` breaks in `seg[1]` (source echo).
pub(crate) fn parse_gtx_aligned(val: &Value, expected: usize) -> Option<Vec<String>> {
    if expected == 0 {
        return Some(Vec::new());
    }
    let segments = val.get(0)?.as_array()?;
    let mut buckets: Vec<String> = vec![String::new(); expected];
    let mut cur = 0usize;

    for seg in segments {
        let Some(trans) = seg.get(0).and_then(Value::as_str) else {
            continue;
        };
        let orig_norm = seg
            .get(1)
            .and_then(Value::as_str)
            .unwrap_or("")
            .replace("\r\n", "\n");
        let trans_norm = trans.replace("\r\n", "\n");
        let breaks = orig_norm.matches("\n\n").count();

        if breaks == 0 {
            push_bucket(&mut buckets, cur, &trans_norm);
        } else if breaks == 1 && orig_norm.trim_end_matches(' ').ends_with("\n\n") {
            push_bucket(&mut buckets, cur, &trans_norm);
            cur += 1;
        } else {
            let ends_break = orig_norm.trim_end_matches(' ').ends_with("\n\n");
            let needed = if ends_break { breaks } else { breaks + 1 };
            let pieces: Vec<&str> = split_non_empty(&trans_norm, "\n\n");
            let chosen = if pieces.len() == needed {
                pieces
            } else {
                let by_line: Vec<&str> = trans_norm
                    .lines()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .collect();
                if by_line.len() == needed {
                    by_line
                } else {
                    return None;
                }
            };
            for (i, piece) in chosen.iter().enumerate() {
                push_bucket(&mut buckets, cur + i, piece);
            }
            cur += breaks;
        }
    }

    let cleaned: Vec<String> = buckets.into_iter().map(|b| collapse_lines(&b)).collect();
    (cleaned.len() == expected && cleaned.iter().all(|s| !s.is_empty())).then_some(cleaned)
}

fn collapse_lines(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn split_non_empty<'a>(text: &'a str, sep: &str) -> Vec<&'a str> {
    text.split(sep)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect()
}

fn push_bucket(buckets: &mut [String], idx: usize, text: &str) {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return;
    }
    if let Some(slot) = buckets.get_mut(idx) {
        if !slot.is_empty() {
            slot.push(' ');
        }
        slot.push_str(trimmed);
    }
}

pub(crate) fn split_translated_paragraphs(raw: &str, expected: usize) -> Option<Vec<String>> {
    let normalized = raw.replace("\r\n", "\n");
    let parts: Vec<String> = normalized
        .split("\n\n")
        .map(collapse_lines)
        .filter(|s| !s.is_empty())
        .collect();
    if parts.len() == expected {
        return Some(parts);
    }
    let lines: Vec<String> = normalized
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect();
    (lines.len() == expected).then_some(lines)
}

pub(crate) fn deduplicate_translatable(lines: &[&str]) -> (Vec<(usize, String)>, Vec<Vec<usize>>) {
    let mut unique: Vec<(usize, String)> = Vec::new();
    let mut groups: Vec<Vec<usize>> = Vec::new();
    let mut seen: HashMap<String, usize> = HashMap::new();

    for (orig_idx, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if !is_translatable_line(trimmed) {
            continue;
        }
        if let Some(&u_idx) = seen.get(trimmed) {
            groups[u_idx].push(orig_idx);
        } else {
            let u_idx = unique.len();
            seen.insert(trimmed.to_string(), u_idx);
            unique.push((u_idx, trimmed.to_string()));
            groups.push(vec![orig_idx]);
        }
    }
    (unique, groups)
}

fn is_translatable_line(trimmed: &str) -> bool {
    !trimmed.is_empty()
        && trimmed != PLACEHOLDER_LINE
        && trimmed != "..."
        && trimmed.chars().any(char::is_alphabetic)
}

pub(crate) fn build_chunks(
    items: &[(usize, String)],
    max_chars: usize,
) -> Vec<Vec<(usize, String)>> {
    let mut chunks = Vec::new();
    let mut current: Vec<(usize, String)> = Vec::new();
    let mut current_len = 0usize;

    for (idx, line) in items {
        let addition = line.chars().count().saturating_add(2);
        if !current.is_empty() && current_len + addition > max_chars {
            chunks.push(std::mem::take(&mut current));
            current_len = 0;
        }
        current.push((*idx, line.clone()));
        current_len += addition;
    }

    if !current.is_empty() {
        chunks.push(current);
    }
    chunks
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        build_chunks, deduplicate_translatable, parse_clients5_batch_response, parse_gtx_aligned,
        split_translated_paragraphs,
    };

    #[test]
    fn deduplicates_repeated_chorus_lines_preserving_indices() {
        let lines = ["I found a love", "• • •", "Stop", "I found a love", "   "];
        let (unique, groups) = deduplicate_translatable(&lines);
        assert_eq!(unique.len(), 2);
        assert_eq!(groups[0], vec![0, 3]);
    }

    #[test]
    fn builds_chunks_by_unicode_char_count_not_utf8_bytes() {
        let cjk = "夜に駆ける沈むように";
        let items = vec![(0, cjk.to_string()), (1, cjk.to_string())];
        assert_eq!(build_chunks(&items, 26).len(), 1);
    }

    #[test]
    fn splits_paragraphs_and_aligns_clients5_and_gtx_echoes() {
        assert_eq!(
            split_translated_paragraphs("A\nwrapped\n\nB", 2),
            Some(vec!["A wrapped".to_string(), "B".to_string()])
        );
        let c5 = json!([["Halo", "en"], ["Dunia", "en"], ["Oh", "fr"]]);
        assert_eq!(
            parse_clients5_batch_response(&c5, 3),
            Some((
                vec!["Halo".into(), "Dunia".into(), "Oh".into()],
                Some("en".into())
            ))
        );
        let gtx = json!([[
            ["Ayo. ", "Come on. "],
            ["Tetap.\n", "Stay.\n\n"],
            ["Hai", "Hi"]
        ]]);
        assert_eq!(
            parse_gtx_aligned(&gtx, 2),
            Some(vec!["Ayo. Tetap.".to_string(), "Hai".to_string()])
        );
    }
}
