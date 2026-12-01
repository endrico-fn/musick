use anyhow::{Result, anyhow};
use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use serde_json::{Value, json};

use crate::domain::{AudioQuality, ResolvedStream, ResolverSource};
use crate::net::NetClient;

const PLAYER_URL: &str = "https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false";

struct ClientProfile {
    name: &'static str,
    version: &'static str,
    user_agent: &'static str,
    client_id: &'static str,
}

const PROFILES: [ClientProfile; 2] = [
    ClientProfile {
        name: "ANDROID_VR",
        version: "1.61.48",
        user_agent: "com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
        client_id: "28",
    },
    ClientProfile {
        name: "IOS",
        version: "20.03.02",
        user_agent: "com.google.ios.youtube/20.03.02 (iPhone16,2; U; CPU iOS 18_2_1 like Mac OS X;)",
        client_id: "5",
    },
];

pub async fn resolve_native(
    net: &NetClient,
    video_id: &str,
    quality: AudioQuality,
) -> Result<ResolvedStream> {
    let mut last_err = anyhow!("no native InnerTube client profile yielded a playable stream");

    for profile in PROFILES {
        let mut headers = HeaderMap::new();
        headers.insert(USER_AGENT, HeaderValue::from_static(profile.user_agent));
        headers.insert(
            "X-YouTube-Client-Name",
            HeaderValue::from_static(profile.client_id),
        );
        headers.insert(
            "X-YouTube-Client-Version",
            HeaderValue::from_static(profile.version),
        );

        let body = json!({
            "context": {
                "client": {
                    "clientName": profile.name,
                    "clientVersion": profile.version,
                    "hl": "en",
                    "gl": "US"
                }
            },
            "videoId": video_id,
            "contentCheckOk": true,
            "racyCheckOk": true
        });

        match net.post_json(PLAYER_URL, &body, Some(headers)).await {
            Ok(resp) => match select_best_audio_stream(&resp, quality) {
                Ok(stream) => return Ok(stream),
                Err(err) => last_err = err,
            },
            Err(err) => last_err = err,
        }
    }

    Err(last_err)
}

pub fn select_best_audio_stream(root: &Value, quality: AudioQuality) -> Result<ResolvedStream> {
    let status = root
        .pointer("/playabilityStatus/status")
        .and_then(Value::as_str)
        .unwrap_or("UNKNOWN");
    if status != "OK" {
        let reason = root
            .pointer("/playabilityStatus/reason")
            .and_then(Value::as_str)
            .unwrap_or("unplayable");
        return Err(anyhow!("playability status {status}: {reason}"));
    }

    let formats = root
        .pointer("/streamingData/adaptiveFormats")
        .and_then(Value::as_array)
        .ok_or_else(|| anyhow!("missing adaptiveFormats"))?;

    let mut candidates: Vec<(u64, ResolvedStream)> = Vec::new();
    let max_kbps = quality.max_bitrate_kbps();

    for fmt in formats {
        let mime = fmt.get("mimeType").and_then(Value::as_str).unwrap_or("");
        if !mime.starts_with("audio/") {
            continue;
        }
        let Some(url) = fmt.get("url").and_then(Value::as_str) else {
            continue;
        };

        let raw_bps = fmt
            .get("averageBitrate")
            .or_else(|| fmt.get("bitrate"))
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let kbps = (raw_bps / 1000) as u32;
        if let Some(cap) = max_kbps
            && kbps > cap + 16
        {
            continue;
        }

        let sample_rate_hz = fmt
            .get("audioSampleRate")
            .and_then(|v| {
                v.as_u64()
                    .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
            })
            .map(|r| r as u32);

        let codec = parse_codec_from_mime(mime);
        // Pure audio ranking: prefer Opus (highest perceptual transparency) then highest bitrate.
        let opus_bonus: u64 = if codec.as_deref() == Some("opus") {
            32_000
        } else {
            0
        };
        let score = raw_bps.saturating_add(opus_bonus);

        candidates.push((
            score,
            ResolvedStream {
                url: url.to_string(),
                codec,
                bitrate_kbps: (kbps > 0).then_some(kbps),
                sample_rate_hz,
                source: ResolverSource::NativeInnerTube,
            },
        ));
    }

    candidates
        .into_iter()
        .max_by_key(|(score, _)| *score)
        .map(|(_, stream)| stream)
        .ok_or_else(|| anyhow!("no direct audio stream URL in adaptiveFormats"))
}

fn parse_codec_from_mime(mime: &str) -> Option<String> {
    if mime.contains("opus") {
        Some("opus".to_string())
    } else if mime.contains("mp4a") {
        Some("aac".to_string())
    } else if mime.contains("flac") {
        Some("flac".to_string())
    } else {
        None
    }
}
