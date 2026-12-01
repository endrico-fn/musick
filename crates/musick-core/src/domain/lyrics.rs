use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LyricLine {
    pub time_ms: u64,
    pub text: String,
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

impl Lyrics {
    pub fn has_synced(&self) -> bool {
        !self.synced.is_empty()
    }

    pub fn active_line_index(&self, position_ms: u64) -> Option<usize> {
        if self.synced.is_empty() {
            return None;
        }
        let pos = position_ms.saturating_add(150);
        let idx = self.synced.partition_point(|line| line.time_ms <= pos);
        idx.checked_sub(1)
    }

    pub fn parse_lrc(lrc: &str) -> Vec<LyricLine> {
        let mut lines = Vec::new();
        for raw_line in lrc.lines() {
            let trimmed = raw_line.trim();
            if !trimmed.starts_with('[') {
                continue;
            }
            let Some(close) = trimmed.find(']') else {
                continue;
            };
            let tag = &trimmed[1..close];
            let text = trimmed[close + 1..].trim().to_string();
            if let Some(time_ms) = parse_timestamp(tag) {
                lines.push(LyricLine {
                    time_ms,
                    text: if text.is_empty() {
                        "• • •".to_string()
                    } else {
                        text
                    },
                });
            }
        }
        lines.sort_by_key(|l| l.time_ms);
        lines
    }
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
