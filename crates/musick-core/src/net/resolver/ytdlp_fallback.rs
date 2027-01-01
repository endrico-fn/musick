use std::path::PathBuf;
use std::time::Duration;

use anyhow::{Context, Result, anyhow};
use tokio::process::Command;

use crate::domain::{AudioQuality, ResolvedStream, ResolverSource, is_valid_video_id};

const YTDLP_TIMEOUT: Duration = Duration::from_secs(18);

pub async fn resolve_via_ytdlp(
    video_id: &str,
    quality: AudioQuality,
    candidates: &[PathBuf],
) -> Result<ResolvedStream> {
    if !is_valid_video_id(video_id) {
        return Err(anyhow!("invalid video identifier"));
    }

    let binary = candidates
        .iter()
        .find(|p| p.is_file())
        .cloned()
        .unwrap_or_else(|| PathBuf::from("yt-dlp"));

    let watch_url = format!("https://music.youtube.com/watch?v={video_id}");
    let mut cmd = Command::new(&binary);
    cmd.kill_on_drop(true);
    cmd.args([
        "--no-cookies",
        "--no-playlist",
        "--no-warnings",
        "--quiet",
        "-f",
        quality.yt_dlp_format(),
        "--print",
        "%(acodec)s|%(abr)s|%(asr)s|%(url)s",
        "--",
        &watch_url,
    ]);

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = tokio::time::timeout(YTDLP_TIMEOUT, cmd.output())
        .await
        .map_err(|_| {
            anyhow!(
                "yt-dlp fallback timed out after {}s",
                YTDLP_TIMEOUT.as_secs()
            )
        })?
        .with_context(|| format!("failed to execute yt-dlp fallback ({})", binary.display()))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow!("yt-dlp fallback failed: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines().map(str::trim) {
        if let Some(parsed) = parse_ytdlp_line(line) {
            return Ok(parsed);
        }
    }

    Err(anyhow!("yt-dlp returned no playable audio stream URL"))
}

pub fn parse_ytdlp_line(line: &str) -> Option<ResolvedStream> {
    let mut parts = line.splitn(4, '|');
    let codec_raw = parts.next()?.trim();
    let bitrate_raw = parts.next()?.trim();
    let sample_rate_raw = parts.next()?.trim();
    let url = parts.next()?.trim();

    if !url.starts_with("http") {
        return None;
    }

    let codec = (!codec_raw.is_empty() && codec_raw != "NA" && codec_raw != "none")
        .then(|| normalize_codec(codec_raw));
    let bitrate_kbps = bitrate_raw.parse::<f64>().ok().map(|v| v.round() as u32);
    let sample_rate_hz = sample_rate_raw.parse::<u32>().ok();

    Some(ResolvedStream {
        url: url.to_string(),
        codec,
        bitrate_kbps,
        sample_rate_hz,
        source: ResolverSource::YtDlpFallback,
        user_agent: None,
    })
}

fn normalize_codec(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("opus") {
        "opus".to_string()
    } else if lower.contains("mp4a") || lower.contains("aac") {
        "aac".to_string()
    } else {
        lower
    }
}
