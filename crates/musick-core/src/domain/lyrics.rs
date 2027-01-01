use serde::{Deserialize, Serialize};

mod lyricsfile;
mod ttml;

pub(super) const GAP_MARKER: &str = "• • •";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LyricWord {
    pub time_ms: u64,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_ms: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LyricLine {
    pub time_ms: u64,
    pub text: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub words: Vec<LyricWord>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Lyrics {
    pub track_id: String,
    pub track_name: String,
    pub artist_name: String,
    pub synced: Vec<LyricLine>,
    pub plain: Option<String>,
    pub instrumental: bool,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranslatedLyrics {
    pub track_id: String,
    pub target_lang: String,
    pub detected_source_lang: Option<String>,
    pub synced_lines: Vec<String>,
    pub plain_lines: Vec<String>,
}

impl Lyrics {
    pub fn active_line_index(&self, position_ms: u64) -> Option<usize> {
        if self.synced.is_empty() {
            return None;
        }
        let idx = self
            .synced
            .partition_point(|line| line.time_ms <= position_ms);
        idx.checked_sub(1)
    }

    pub fn parse_lrc(lrc: &str) -> Vec<LyricLine> {
        let offset_ms = extract_offset_ms(lrc);
        let mut lines = Vec::new();

        for raw_line in lrc.lines() {
            let trimmed = raw_line.trim();
            if !trimmed.starts_with('[') {
                continue;
            }

            let mut timestamps = Vec::new();
            let mut rest = trimmed;
            while rest.starts_with('[') {
                let Some(close) = rest.find(']') else {
                    break;
                };
                let tag = &rest[1..close];
                if let Some(ts) = parse_timestamp(tag) {
                    timestamps.push(apply_offset(ts, offset_ms));
                    rest = rest[close + 1..].trim_start();
                } else {
                    break;
                }
            }

            if timestamps.is_empty() {
                continue;
            }

            let raw_body = rest.trim();
            for time_ms in timestamps {
                let (clean_text, words, end_ms) =
                    parse_enhanced_words(raw_body, time_ms, offset_ms);
                lines.push(LyricLine {
                    time_ms,
                    text: if clean_text.is_empty() {
                        GAP_MARKER.to_string()
                    } else {
                        clean_text
                    },
                    words,
                    end_ms,
                });
            }
        }
        lines.sort_by_key(|l| l.time_ms);
        lines
    }

    /// Parses LRCLIB's word-synced `lyricsfile` YAML into line/word timings.
    pub fn parse_lyricsfile(raw: &str) -> Vec<LyricLine> {
        lyricsfile::parse(raw)
    }

    /// Parses word- or line-synced TTML XML into `LyricLine` entries.
    pub fn parse_ttml(xml: &str) -> Vec<LyricLine> {
        ttml::parse(xml)
    }
}

fn extract_offset_ms(lrc: &str) -> i64 {
    for raw_line in lrc.lines() {
        let trimmed = raw_line.trim();
        if let Some(inner) = trimmed.strip_prefix('[').and_then(|s| s.strip_suffix(']'))
            && let Some((key, val)) = inner.split_once(':')
            && key.trim().eq_ignore_ascii_case("offset")
            && let Ok(parsed) = val.trim().parse::<i64>()
        {
            return parsed;
        }
    }
    0
}

fn apply_offset(raw_ms: u64, offset_ms: i64) -> u64 {
    let signed = i64::try_from(raw_ms).unwrap_or(i64::MAX);
    signed.saturating_sub(offset_ms).max(0) as u64
}

fn parse_enhanced_words(
    body: &str,
    line_start_ms: u64,
    offset_ms: i64,
) -> (String, Vec<LyricWord>, Option<u64>) {
    if !contains_valid_word_tag(body) {
        return (body.to_string(), Vec::new(), None);
    }

    let mut words = Vec::new();
    let mut clean_parts = Vec::new();
    let mut current_ms = line_start_ms;
    let mut trailing_end_ms: Option<u64> = None;
    let mut rest = body;

    while let Some(open) = rest.find('<') {
        let after_open = &rest[open + 1..];
        if let Some(close) = after_open.find('>')
            && let Some(ts) = parse_timestamp(&after_open[..close])
        {
            let before = rest[..open].trim();
            push_word_tokens(before, current_ms, &mut words, &mut clean_parts);
            let next_ms = apply_offset(ts, offset_ms);
            let after_tag = &after_open[close + 1..];
            if after_tag.trim().is_empty() {
                if let Some(last) = words.last_mut()
                    && next_ms > last.time_ms
                {
                    last.end_ms = Some(next_ms);
                }
                if next_ms > line_start_ms {
                    trailing_end_ms = Some(next_ms);
                }
            }
            current_ms = next_ms;
            rest = after_tag;
            continue;
        }
        // Literal '<' not part of an enhanced timestamp: keep it in the current word stream.
        let upto = open + 1;
        let segment = &rest[..upto];
        if !segment.trim().is_empty() {
            push_word_tokens(segment, current_ms, &mut words, &mut clean_parts);
        }
        rest = after_open;
    }

    push_word_tokens(rest.trim(), current_ms, &mut words, &mut clean_parts);

    if words.is_empty() {
        (body.to_string(), Vec::new(), None)
    } else {
        (clean_parts.join(" "), words, trailing_end_ms)
    }
}

fn push_word_tokens<'a>(
    segment: &'a str,
    time_ms: u64,
    words: &mut Vec<LyricWord>,
    clean_parts: &mut Vec<&'a str>,
) {
    for token in segment.split_whitespace() {
        words.push(LyricWord {
            time_ms,
            text: token.to_string(),
            end_ms: None,
        });
        clean_parts.push(token);
    }
}

fn contains_valid_word_tag(body: &str) -> bool {
    let mut rest = body;
    while let Some(open) = rest.find('<') {
        let after = &rest[open + 1..];
        if let Some(close) = after.find('>') {
            if parse_timestamp(&after[..close]).is_some() {
                return true;
            }
            rest = &after[close + 1..];
        } else {
            break;
        }
    }
    false
}

fn parse_timestamp(tag: &str) -> Option<u64> {
    let (mins_str, rest) = tag.split_once(':')?;
    let mins: u64 = mins_str.trim().parse().ok()?;
    let (secs_str, frac_str) = match rest.split_once('.') {
        Some((s, f)) => (s, f),
        None => (rest, "0"),
    };
    let secs: u64 = secs_str.trim().parse().ok()?;
    let frac_ms: u64 = match frac_str.len() {
        0 => 0,
        1 => frac_str.parse::<u64>().ok()? * 100,
        2 => frac_str.parse::<u64>().ok()? * 10,
        _ => frac_str.get(..3)?.parse::<u64>().ok()?,
    };
    Some((mins * 60 + secs) * 1000 + frac_ms)
}
