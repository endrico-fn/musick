use crate::domain::AudioQuality;

pub fn select_audio_hls_playlist(
    manifest: &str,
    quality: AudioQuality,
) -> Option<(String, Option<u32>)> {
    let prefer_low = quality == AudioQuality::Standard;
    let mut best: Option<(u32, String, Option<u32>)> = None;

    for line in manifest.lines().map(str::trim) {
        if !line.starts_with("#EXT-X-MEDIA:") || !line.contains("TYPE=AUDIO") {
            continue;
        }
        let Some(uri) = extract_quoted_attr(line, "URI") else {
            continue;
        };
        if !uri.starts_with("http") {
            continue;
        }

        let is_high_itag = uri.contains("/itag/234/") || line.contains("GROUP-ID=\"234\"");
        let is_low_itag = uri.contains("/itag/233/") || line.contains("GROUP-ID=\"233\"");

        // Quality tier MUST dominate DEFAULT=YES so High/Best never falls back to 48kbps itag 233
        // when an alternative track is marked DEFAULT=YES.
        let mut score: u32 = 0;
        if prefer_low {
            if is_low_itag {
                score += 100;
            } else if is_high_itag {
                score += 20;
            }
        } else if is_high_itag {
            score += 100;
        } else if is_low_itag {
            score += 20;
        }

        if line.contains("DEFAULT=YES") {
            score += 30;
        }
        if line.contains("AUTOSELECT=YES") {
            score += 10;
        }

        let est_kbps = if is_high_itag {
            Some(128)
        } else if is_low_itag {
            Some(48)
        } else {
            None
        };

        if best
            .as_ref()
            .is_none_or(|(best_score, _, _)| score > *best_score)
        {
            best = Some((score, uri.to_string(), est_kbps));
        }
    }

    best.map(|(_, uri, kbps)| (uri, kbps))
}

fn extract_quoted_attr<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("{key}=\"");
    let start = line.find(&needle)? + needle.len();
    let rest = line.get(start..)?;
    let end = rest.find('"')?;
    rest.get(..end)
}
