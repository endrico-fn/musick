use std::time::Duration;

use anyhow::{Result, anyhow};
use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use serde_json::Value;
use tracing::debug;

use crate::domain::{AudioQuality, ResolvedStream, ResolverSource, is_valid_video_id};
use crate::net::NetClient;

use super::format_select::{ensure_playable, select_best_audio_stream};
use super::hls::select_audio_hls_playlist;
use super::profiles::{ClientProfile, PROFILES, build_player_body, build_profile_headers};

const PLAYER_URL: &str = "https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false";
const HEDGE_DELAY: Duration = Duration::from_millis(250);

pub(crate) fn is_bot_check_error(err: &anyhow::Error) -> bool {
    let msg = err.to_string();
    let lower = msg.to_ascii_lowercase();
    msg.contains("LOGIN_REQUIRED")
        || lower.contains("not a bot")
        || lower.contains("no longer supported")
}

enum ProfileOutcome {
    Direct(ResolvedStream),
    HlsOnly(ResolvedStream),
    Failed(anyhow::Error),
}

async fn resolve_profile(
    net: &NetClient,
    profile: &ClientProfile,
    video_id: &str,
    quality: AudioQuality,
    visitor_data: Option<&str>,
) -> ProfileOutcome {
    let headers = build_profile_headers(profile, visitor_data);
    let body = build_player_body(profile, video_id, visitor_data);

    let resp = match net.post_json(PLAYER_URL, &body, Some(headers)).await {
        Ok(resp) => resp,
        Err(err) => return ProfileOutcome::Failed(err),
    };

    if let Err(err) = ensure_playable(&resp) {
        return ProfileOutcome::Failed(err);
    }

    let mut last_err = anyhow!("{} yielded no direct audio stream", profile.name);
    match select_best_audio_stream(&resp, quality) {
        Ok(mut stream) => {
            stream.user_agent = Some(profile.user_agent.to_string());
            if net
                .probe_stream_open(&stream.url, Some(profile.user_agent))
                .await
            {
                return ProfileOutcome::Direct(stream);
            }
            debug!(
                client = profile.name,
                video_id, "direct adaptive format rejected by stream probe"
            );
            last_err = anyhow!("{} direct stream rejected by CDN probe", profile.name);
        }
        Err(err) => last_err = err,
    }

    if let Some(hls_url) = resp
        .pointer("/streamingData/hlsManifestUrl")
        .and_then(Value::as_str)
        && let Ok(stream) = resolve_audio_hls(net, hls_url, profile.user_agent, quality).await
    {
        return ProfileOutcome::HlsOnly(stream);
    }

    ProfileOutcome::Failed(last_err)
}

struct ResolveAcc {
    hls: Option<ResolvedStream>,
    bot_err: Option<anyhow::Error>,
    last_err: anyhow::Error,
}

impl ResolveAcc {
    fn absorb(&mut self, outcome: ProfileOutcome) -> Option<ResolvedStream> {
        match outcome {
            ProfileOutcome::Direct(stream) => Some(stream),
            ProfileOutcome::HlsOnly(stream) => {
                if self.hls.is_none() {
                    self.hls = Some(stream);
                }
                None
            }
            ProfileOutcome::Failed(err) => {
                if is_bot_check_error(&err) && self.bot_err.is_none() {
                    self.bot_err = Some(err);
                } else {
                    self.last_err = err;
                }
                None
            }
        }
    }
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

    let mut acc = ResolveAcc {
        hls: None,
        bot_err: None,
        last_err: anyhow!("no native InnerTube client profile yielded a playable stream"),
    };

    // Prioritize IOS_PRODUCER (~200ms API, un-gated HTTP 200 CDN), hedge with IOS, then ANDROID_VR.
    // Always probe direct streams so PO-token-gated HTTP 403 URLs never reach libmpv (err_code=-13).
    let primary_fut = resolve_profile(net, &PROFILES[0], video_id, quality, visitor_data);
    tokio::pin!(primary_fut);

    let primary_done = tokio::select! {
        res = &mut primary_fut => Some(res),
        () = tokio::time::sleep(HEDGE_DELAY) => None,
    };

    if let Some(outcome) = primary_done {
        if let Some(stream) = acc.absorb(outcome) {
            return Ok(stream);
        }
        let sec = resolve_profile(net, &PROFILES[1], video_id, quality, visitor_data).await;
        if let Some(stream) = acc.absorb(sec) {
            return Ok(stream);
        }
    } else {
        let secondary_fut = resolve_profile(net, &PROFILES[1], video_id, quality, visitor_data);
        tokio::pin!(secondary_fut);
        let (first, wait_primary) = tokio::select! {
            res = &mut primary_fut => (res, false),
            res = &mut secondary_fut => (res, true),
        };
        if let Some(stream) = acc.absorb(first) {
            return Ok(stream);
        }
        let second = if wait_primary {
            primary_fut.await
        } else {
            secondary_fut.await
        };
        if let Some(stream) = acc.absorb(second) {
            return Ok(stream);
        }
    }

    if let Some(hls_stream) = acc.hls {
        return Ok(hls_stream);
    }

    match resolve_profile(net, &PROFILES[2], video_id, quality, visitor_data).await {
        ProfileOutcome::Direct(stream) | ProfileOutcome::HlsOnly(stream) => Ok(stream),
        ProfileOutcome::Failed(err) => {
            let _ = acc.absorb(ProfileOutcome::Failed(err));
            Err(acc.bot_err.unwrap_or(acc.last_err))
        }
    }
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
        user_agent: Some(user_agent.to_string()),
    })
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
