use yaml_rust2::YamlLoader;

use super::{GAP_MARKER, LyricLine, LyricWord};

/// Parses LRCLIB's word-synced `lyricsfile` YAML into line/word timings.
///
/// LRCLIB keeps word timings outside `syncedLyrics`: each line carries an
/// optional `end_ms`, and each word carries `start_ms` (plus an optional
/// `end_ms`). Word text is intentionally kept verbatim because trailing spaces
/// are significant for Latin scripts and absent for CJK scripts.
pub(super) fn parse(raw: &str) -> Vec<LyricLine> {
    let Ok(docs) = YamlLoader::load_from_str(raw) else {
        return Vec::new();
    };
    let Some(doc) = docs.first() else {
        return Vec::new();
    };

    let offset_ms = doc["metadata"]["offset_ms"].as_i64().unwrap_or(0);
    let Some(raw_lines) = doc["lines"].as_vec() else {
        return Vec::new();
    };

    let mut lines = Vec::with_capacity(raw_lines.len());
    for raw_line in raw_lines {
        let Some(start_raw) = raw_line["start_ms"].as_i64() else {
            continue;
        };
        let start = apply_offset(start_raw.max(0) as u64, offset_ms);
        let end = raw_line["end_ms"]
            .as_i64()
            .filter(|value| *value >= 0)
            .map(|value| apply_offset(value as u64, offset_ms))
            .filter(|value| *value >= start);

        let mut words = Vec::new();
        if let Some(raw_words) = raw_line["words"].as_vec() {
            let mut previous_start = start;
            for raw_word in raw_words {
                let Some(word_start_raw) = raw_word["start_ms"].as_i64() else {
                    continue;
                };
                let mut word_start =
                    apply_offset(word_start_raw.max(0) as u64, offset_ms).max(start);
                if word_start < previous_start {
                    word_start = previous_start;
                }
                if let Some(line_end) = end {
                    word_start = word_start.min(line_end);
                }

                let text = raw_word["text"].as_str().unwrap_or("");
                if text.trim().is_empty() {
                    continue;
                }

                let word_end = raw_word["end_ms"]
                    .as_i64()
                    .filter(|value| *value >= 0)
                    .map(|value| apply_offset(value as u64, offset_ms))
                    .map(|value| end.map_or(value, |line_end| value.min(line_end)))
                    .filter(|value| *value > word_start);

                words.push(LyricWord {
                    time_ms: word_start,
                    text: text.to_string(),
                    end_ms: word_end,
                });
                previous_start = word_start;
            }
        }

        let line_text = raw_line["text"].as_str().unwrap_or("").trim();
        let text = if line_text.is_empty() {
            let joined: String = words.iter().map(|word| word.text.as_str()).collect();
            if joined.trim().is_empty() {
                GAP_MARKER.to_string()
            } else {
                joined.trim().to_string()
            }
        } else {
            line_text.to_string()
        };

        // LRCLIB is user-contributed: tolerate minor contraction/spelling variance
        // (e.g. "don't" vs "do not") while rejecting genuinely mismatched lines.
        if !words.is_empty() && text != GAP_MARKER {
            let joined: String = words.iter().map(|word| word.text.as_str()).collect();
            if !texts_compatible(&joined, &text) {
                words.clear();
            }
        }

        lines.push(LyricLine {
            time_ms: start,
            text,
            words,
            end_ms: end,
        });
    }

    lines.sort_by_key(|line| line.time_ms);
    lines
}

fn apply_offset(raw_ms: u64, offset_ms: i64) -> u64 {
    // LRC convention: a positive offset makes lyrics appear earlier.
    if offset_ms >= 0 {
        raw_ms.saturating_sub(offset_ms as u64)
    } else {
        raw_ms.saturating_add(offset_ms.unsigned_abs())
    }
}

fn texts_compatible(a: &str, b: &str) -> bool {
    let na = normalize_text(a);
    let nb = normalize_text(b);
    if na == nb {
        return true;
    }
    let a_chars: Vec<char> = na.chars().collect();
    let b_chars: Vec<char> = nb.chars().collect();
    let max_len = a_chars.len().max(b_chars.len());
    if max_len < 6 {
        return false;
    }
    let dist = levenshtein(&a_chars, &b_chars);
    // Allow up to ~15% character edits (covers contractions like "don't" vs "do not").
    dist * 100 <= max_len * 15
}

fn levenshtein(a: &[char], b: &[char]) -> usize {
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut curr = vec![0usize; b.len() + 1];
    for (i, &ca) in a.iter().enumerate() {
        curr[0] = i + 1;
        for (j, &cb) in b.iter().enumerate() {
            let cost = usize::from(ca != cb);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[b.len()]
}

fn normalize_text(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}
