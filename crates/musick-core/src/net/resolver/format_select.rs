use anyhow::{Result, anyhow};
use serde_json::Value;

use crate::domain::{AudioQuality, ResolvedStream, ResolverSource};

pub(crate) fn ensure_playable(root: &Value) -> Result<()> {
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
        user_agent: None,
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
