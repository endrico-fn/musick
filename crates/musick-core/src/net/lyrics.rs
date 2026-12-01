use std::fmt::Write as _;

use anyhow::Result;
use serde_json::Value;

use crate::domain::{Lyrics, Track};

use super::client::NetClient;

#[derive(Clone)]
pub struct LyricsClient {
    net: NetClient,
}

impl LyricsClient {
    pub const fn new(net: NetClient) -> Self {
        Self { net }
    }

    pub async fn fetch(&self, track: &Track) -> Result<Option<Lyrics>> {
        let clean_title = clean_query(&track.title);
        let clean_artist = clean_query(&track.artist);

        let mut url = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(&clean_title),
            urlencoding::encode(&clean_artist),
        );
        if track.duration_secs > 0 {
            let _ = write!(url, "&duration={}", track.duration_secs);
        }

        if let Ok(val) = self.net.get_json(&url).await
            && let Some(parsed) = parse_lrclib_object(&val, track)
        {
            return Ok(Some(parsed));
        }

        let search_url = format!(
            "https://lrclib.net/api/search?q={}",
            urlencoding::encode(&format!("{clean_artist} {clean_title}"))
        );
        if let Ok(val) = self.net.get_json(&search_url).await
            && let Some(arr) = val.as_array()
            && let Some(best) = arr
                .iter()
                .find(|v| v.get("syncedLyrics").and_then(Value::as_str).is_some())
                .or_else(|| arr.first())
        {
            return Ok(parse_lrclib_object(best, track));
        }

        Ok(None)
    }
}

fn parse_lrclib_object(val: &Value, track: &Track) -> Option<Lyrics> {
    let instrumental = val
        .get("instrumental")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let synced_raw = val.get("syncedLyrics").and_then(Value::as_str);
    let plain = val
        .get("plainLyrics")
        .and_then(Value::as_str)
        .map(ToString::to_string);
    let synced = synced_raw.map_or_default(Lyrics::parse_lrc);

    if !instrumental && synced.is_empty() && plain.is_none() {
        return None;
    }

    Some(Lyrics {
        track_id: track.id.clone(),
        track_name: val
            .get("trackName")
            .and_then(Value::as_str)
            .unwrap_or(&track.title)
            .to_string(),
        artist_name: val
            .get("artistName")
            .and_then(Value::as_str)
            .unwrap_or(&track.artist)
            .to_string(),
        synced,
        plain,
        instrumental,
        source: "LRCLIB".to_string(),
    })
}

fn clean_query(input: &str) -> String {
    let mut s = input.to_string();
    for pattern in [
        "(Official Video)",
        "(Official Audio)",
        "(Official Music Video)",
        "[Official Video]",
        "[Official Audio]",
        "(Lyrics)",
        "(Audio)",
        "(Visualizer)",
    ] {
        s = s.replace(pattern, "");
    }
    s.trim().to_string()
}
