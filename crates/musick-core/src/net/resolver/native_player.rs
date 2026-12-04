use anyhow::{Result, anyhow};
use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use serde_json::Value;
use tracing::debug;

use crate::domain::{AudioQuality, ResolvedStream, ResolverSource, is_valid_video_id};
use crate::net::NetClient;

use super::hls::select_audio_hls_playlist;
use super::profiles::{PROFILES, build_player_body, build_profile_headers};

const PLAYER_URL: &str = "https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false";

pub(crate) fn is_bot_check_error(err: &anyhow::Error) -> bool {
    let msg = err.to_string();
    let lower = msg.to_ascii_lowercase();
    msg.contains("LOGIN_REQUIRED")
        || lower.contains("not a bot")
        || lower.contains("no longer supported")
}

pub async fn resolve_native(
    net: &NetClient,
    video_id: &str,
    quality: AudioQuality,
    visitor_data: Option<&str>,
) -> Result<ResolvedStream> {
    if !is_valid_video_id(video_id) {
        return Err(anyhow!("invalid video identifier"));
    }

    let mut last_err = anyhow!("no native InnerTube client profile yielded a playable stream");
    let mut bot_err: Option<anyhow::Error> = None;
    let mut hls_fallback: Option<ResolvedStream> = None;

    let profile_order: [usize; 3] = match quality {
        AudioQuality::Best => [1, 2, 0],
        AudioQuality::High | AudioQuality::Standard => [0, 1, 2],
    };

    for idx in profile_order {
        let profile = &PROFILES[idx];
        let headers = build_profile_headers(profile, visitor_data);
        let body = build_player_body(profile, video_id, visitor_data);

        let resp = match net.post_json(PLAYER_URL, &body, Some(headers)).await {
            Ok(resp) => resp,
            Err(err) => {
                last_err = err;
                continue;
            }
        };

        if let Err(err) = ensure_playable(&resp) {
            if is_bot_check_error(&err) && bot_err.is_none() {
                bot_err = Some(err);
            } else {
                last_err = err;
            }
            continue;
        }

        match select_best_audio_stream(&resp, quality) {
            Ok(stream)
                if net
                    .probe_stream_open(&stream.url, Some(profile.user_agent))
                    .await =>
            {
                return Ok(stream);
            }
            Ok(_) => {
                debug!(
                    client = profile.name,
                    video_id, "direct adaptive format rejected by stream probe"
                );
                last_err = anyhow!("{} direct stream rejected by CDN probe", profile.name);
            }
            Err(err) => last_err = err,
        }

        if hls_fallback.is_none()
            && let Some(hls_url) = resp
                .pointer("/streamingData/hlsManifestUrl")
                .and_then(Value::as_str)
            && let Ok(stream) = resolve_audio_hls(net, hls_url, profile.user_agent, quality).await
        {
            hls_fallback = Some(stream);
        }
    }

    if let Some(hls_stream) = hls_fallback {
        return Ok(hls_stream);
    }

    Err(bot_err.unwrap_or(last_err))
}

fn ensure_playable(root: &Value) -> Result<()> {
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
    Ok(())
}

async fn resolve_audio_hls(
    net: &NetClient,
    master_url: &str,
    user_agent: &'static str,
    quality: AudioQuality,
) -> Result<ResolvedStream> {
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static(user_agent));

    let manifest = net.get_text(master_url, Some(headers)).await?;
    let (playlist_url, estimated_kbps) = select_audio_hls_playlist(&manifest, quality)
        .ok_or_else(|| anyhow!("master HLS manifest contains no audio-only rendition"))?;

    Ok(ResolvedStream {
        url: playlist_url,
        codec: Some("aac".to_string()),
        bitrate_kbps: estimated_kbps,
        sample_rate_hz: None,
        source: ResolverSource::NativeInnerTube,
    })
}

pub fn select_best_audio_stream(root: &Value, quality: AudioQuality) -> Result<ResolvedStream> {
    ensure_playable(root)?;

    let formats = root
        .pointer("/streamingData/adaptiveFormats")
        .and_then(Value::as_array)
        .ok_or_else(|| anyhow!("missing adaptiveFormats"))?;

    let mut within_cap: Vec<(u64, ResolvedStream)> = Vec::new();
    let mut all_audio: Vec<(u64, ResolvedStream)> = Vec::new();
    let max_kbps = quality.max_bitrate_kbps();

    for fmt in formats {
        let Some((score, raw_bps, kbps, stream)) = parse_audio_format(fmt, quality) else {
            continue;
        };
        if max_kbps.is_none_or(|cap| kbps <= cap + 16) {
            within_cap.push((score, stream.clone()));
        }
        all_audio.push((raw_bps, stream));
    }

    if let Some((_, stream)) = within_cap.into_iter().max_by_key(|(score, _)| *score) {
        return Ok(stream);
    }

    all_audio
        .into_iter()
        .min_by_key(|(bps, _)| *bps)
        .map(|(_, stream)| stream)
        .ok_or_else(|| anyhow!("no direct audio stream URL in adaptiveFormats"))
}

fn parse_audio_format(
    fmt: &Value,
    quality: AudioQuality,
) -> Option<(u64, u64, u32, ResolvedStream)> {
    let mime = fmt.get("mimeType").and_then(Value::as_str).unwrap_or("");
    if !mime.starts_with("audio/") {
        return None;
    }
    let url = fmt.get("url").and_then(Value::as_str)?;
    let raw_bps = fmt
        .get("averageBitrate")
        .or_else(|| fmt.get("bitrate"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let kbps = (raw_bps / 1000) as u32;
    let sample_rate_hz = fmt
        .get("audioSampleRate")
        .and_then(|v| {
            v.as_u64()
                .or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok()))
        })
        .map(|r| r as u32);

    let codec = parse_codec_from_mime(mime);
    let opus_bonus: u64 = if codec.as_deref() == Some("opus") {
        match quality {
            AudioQuality::Best => 48_000,
            AudioQuality::High | AudioQuality::Standard => 24_000,
        }
    } else {
        0
    };
    let sr_bonus: u64 = if sample_rate_hz.is_some_and(|sr| sr >= 48_000) {
        8_000
    } else {
        0
    };
    let score = raw_bps.saturating_add(opus_bonus).saturating_add(sr_bonus);
    let stream = ResolvedStream {
        url: url.to_string(),
        codec,
        bitrate_kbps: (kbps > 0).then_some(kbps),
        sample_rate_hz,
        source: ResolverSource::NativeInnerTube,
    };
    Some((score, raw_bps, kbps, stream))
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

#[cfg(test)]
mod tests {
    use anyhow::anyhow;

    use super::is_bot_check_error;

    #[test]
    fn detects_bot_challenge_and_unsupported_errors() {
        assert!(is_bot_check_error(&anyhow!(
            "playability status LOGIN_REQUIRED: Sign in to confirm you're not a bot"
        )));
        assert!(is_bot_check_error(&anyhow!(
            "playability status ERROR: YouTube is no longer supported in this application or device."
        )));
        assert!(!is_bot_check_error(&anyhow!("connection timed out")));
    }
}
