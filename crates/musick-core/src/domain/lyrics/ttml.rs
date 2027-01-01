use super::{GAP_MARKER, LyricLine, LyricWord};

/// Lightweight TTML (`<p begin="..." end="..."><span begin="..." end="...">...</span></p>`)
/// parser for word-synced and line-synced lyric payloads.
pub(super) fn parse(xml: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    let mut rest = xml;

    while let Some(p_start) = find_tag_start(rest, "p") {
        let after_p = &rest[p_start..];
        let Some(open_end) = after_p.find('>') else {
            break;
        };
        let open_tag = &after_p[..open_end];
        let after_open = &after_p[open_end + 1..];
        let Some(close_rel) = after_open.find("</p>") else {
            break;
        };
        let body = &after_open[..close_rel];
        rest = &after_open[close_rel + 4..];

        let line_begin = parse_attr(open_tag, "begin").and_then(parse_ttml_time);
        let line_end = parse_attr(open_tag, "end").and_then(parse_ttml_time);

        let words = parse_spans(body);
        let start_ms = line_begin.or_else(|| words.first().map(|w| w.time_ms));
        let Some(time_ms) = start_ms else {
            continue;
        };

        let raw_text = if words.is_empty() {
            decode_xml_entities(&strip_tags(body))
        } else {
            words.iter().map(|w| w.text.as_str()).collect::<String>()
        };
        let clean_text = raw_text.trim();
        let text = if clean_text.is_empty() {
            GAP_MARKER.to_string()
        } else {
            clean_text.to_string()
        };

        let end_ms = line_end
            .or_else(|| words.last().and_then(|w| w.end_ms))
            .filter(|&e| e > time_ms);

        lines.push(LyricLine {
            time_ms,
            text,
            words,
            end_ms,
        });
    }

    lines.sort_by_key(|l| l.time_ms);
    lines
}

fn parse_spans(body: &str) -> Vec<LyricWord> {
    let mut words = Vec::new();
    let mut rest = body;

    while let Some(s_start) = find_tag_start(rest, "span") {
        let after_s = &rest[s_start..];
        let Some(open_end) = after_s.find('>') else {
            break;
        };
        let open_tag = &after_s[..open_end];
        let after_open = &after_s[open_end + 1..];
        let Some(close_rel) = after_open.find("</span>") else {
            break;
        };
        let inner = &after_open[..close_rel];
        let after_close = &after_open[close_rel + 7..];
        rest = after_close;

        let Some(time_ms) = parse_attr(open_tag, "begin").and_then(parse_ttml_time) else {
            continue;
        };
        let end_ms = parse_attr(open_tag, "end")
            .and_then(parse_ttml_time)
            .filter(|&e| e > time_ms);
        let mut text = decode_xml_entities(&strip_tags(inner));
        if text.trim().is_empty() {
            continue;
        }
        if after_close.starts_with(char::is_whitespace) && !text.ends_with(' ') {
            text.push(' ');
        }
        words.push(LyricWord {
            time_ms,
            text,
            end_ms,
        });
    }
    words
}

fn find_tag_start(haystack: &str, tag: &str) -> Option<usize> {
    let pat = format!("<{tag}");
    let mut offset = 0;
    while let Some(rel) = haystack[offset..].find(&pat) {
        let idx = offset + rel;
        let next = haystack.as_bytes().get(idx + pat.len()).copied();
        if matches!(next, Some(b' ' | b'\t' | b'\n' | b'\r' | b'>')) {
            return Some(idx);
        }
        offset = idx + pat.len();
    }
    None
}

fn parse_attr<'a>(tag: &'a str, attr: &str) -> Option<&'a str> {
    for quote in ['"', '\''] {
        let needle = format!("{attr}={quote}");
        if let Some(pos) = tag.find(&needle) {
            let val_start = pos + needle.len();
            if let Some(end) = tag[val_start..].find(quote) {
                return Some(&tag[val_start..val_start + end]);
            }
        }
    }
    None
}

fn parse_ttml_time(raw: &str) -> Option<u64> {
    let s = raw.trim();
    if let Some(ms_str) = s.strip_suffix("ms") {
        let ms: f64 = ms_str.trim().parse().ok()?;
        return (ms.is_finite() && ms >= 0.0).then_some(ms.round() as u64);
    }
    if let Some(sec_str) = s.strip_suffix('s') {
        let secs: f64 = sec_str.trim().parse().ok()?;
        return (secs.is_finite() && secs >= 0.0).then_some((secs * 1000.0).round() as u64);
    }
    let parts: Vec<&str> = s.split(':').collect();
    let (hours, mins, sec_part) = match parts.as_slice() {
        [sec] => (0u64, 0u64, *sec),
        [m, sec] => (0u64, m.parse().ok()?, *sec),
        [h, m, sec] => (h.parse().ok()?, m.parse().ok()?, *sec),
        _ => return None,
    };
    let (whole_s, frac_s) = sec_part.split_once('.').unwrap_or((sec_part, "0"));
    let secs: u64 = whole_s.parse().ok()?;
    let fraction_ms: u64 = match frac_s.len() {
        0 => 0,
        1 => frac_s.parse::<u64>().ok()? * 100,
        2 => frac_s.parse::<u64>().ok()? * 10,
        _ => frac_s.get(..3)?.parse::<u64>().ok()?,
    };
    Some(((hours * 3600) + (mins * 60) + secs) * 1000 + fraction_ms)
}

fn strip_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut inside = false;
    for ch in input.chars() {
        match ch {
            '<' => inside = true,
            '>' => inside = false,
            _ if !inside => out.push(ch),
            _ => {}
        }
    }
    out
}

fn decode_xml_entities(input: &str) -> String {
    input
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}
