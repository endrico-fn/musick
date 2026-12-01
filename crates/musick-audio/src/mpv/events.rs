use std::sync::atomic::{AtomicBool, Ordering};

use tokio::sync::mpsc::UnboundedSender;
use tracing::{debug, warn};

use crate::backend::{AudioEvent, AudioStreamInfo, PlaybackStatus};

use super::ffi::{
    MPV_END_FILE_REASON_EOF, MPV_END_FILE_REASON_ERROR, MPV_EVENT_END_FILE, MPV_EVENT_FILE_LOADED,
    MPV_EVENT_PLAYBACK_RESTART, MPV_EVENT_SHUTDOWN, MPV_EVENT_START_FILE, RawMpv,
};

pub fn run_event_loop(
    mpv: &RawMpv,
    tx: &UnboundedSender<AudioEvent>,
    shutdown: &AtomicBool,
    has_gapless_queued: &AtomicBool,
) {
    let mut last_status = PlaybackStatus::Stopped;
    let mut last_info = AudioStreamInfo::default();
    let mut tick: u32 = 0;

    while !shutdown.load(Ordering::Relaxed) {
        let (event_id, end_file) = mpv.poll_event(0.15);

        match event_id {
            MPV_EVENT_SHUTDOWN => break,
            MPV_EVENT_START_FILE => {
                emit_status(tx, &mut last_status, PlaybackStatus::Loading);
            }
            MPV_EVENT_FILE_LOADED | MPV_EVENT_PLAYBACK_RESTART => {
                let info = read_stream_info(mpv);
                if info != last_info {
                    last_info = info.clone();
                    let _ = tx.send(AudioEvent::StreamInfoChanged(info));
                }
                emit_status(tx, &mut last_status, read_playback_status(mpv));
            }
            MPV_EVENT_END_FILE => {
                handle_end_file(end_file, tx, has_gapless_queued);
            }
            _ => {}
        }

        tick = tick.wrapping_add(1);
        if tick.is_multiple_of(2) {
            poll_periodic_telemetry(mpv, tx, &mut last_status, &mut last_info);
        }
    }
}

fn handle_end_file(
    end_file: Option<(i32, i32)>,
    tx: &UnboundedSender<AudioEvent>,
    has_gapless_queued: &AtomicBool,
) {
    let Some((reason, err_code)) = end_file else {
        return;
    };
    if reason == MPV_END_FILE_REASON_ERROR {
        warn!(err_code, "libmpv playback error");
        let _ = tx.send(AudioEvent::Error(format!(
            "Audio stream error (mpv code {err_code})"
        )));
    } else if reason == MPV_END_FILE_REASON_EOF {
        if has_gapless_queued.swap(false, Ordering::SeqCst) {
            debug!("gapless track transition triggered");
            let _ = tx.send(AudioEvent::TrackTransitioned);
        } else {
            let _ = tx.send(AudioEvent::EndOfStream);
        }
    }
}

fn poll_periodic_telemetry(
    mpv: &RawMpv,
    tx: &UnboundedSender<AudioEvent>,
    last_status: &mut PlaybackStatus,
    last_info: &mut AudioStreamInfo,
) {
    let status = read_playback_status(mpv);
    emit_status(tx, last_status, status);

    if matches!(
        status,
        PlaybackStatus::Playing | PlaybackStatus::Paused | PlaybackStatus::Buffering(_)
    ) {
        let pos_ms = mpv
            .get_property("time-pos")
            .and_then(|v| v.parse::<f64>().ok())
            .map_or(0, |s| (s.max(0.0) * 1000.0) as u64);
        let dur_ms = mpv
            .get_property("duration")
            .and_then(|v| v.parse::<f64>().ok())
            .map_or(0, |s| (s.max(0.0) * 1000.0) as u64);
        let _ = tx.send(AudioEvent::Progress {
            position_ms: pos_ms,
            duration_ms: dur_ms,
        });

        let info = read_stream_info(mpv);
        if info != *last_info && info.codec.is_some() {
            *last_info = info.clone();
            let _ = tx.send(AudioEvent::StreamInfoChanged(info));
        }
    }
}

fn emit_status(tx: &UnboundedSender<AudioEvent>, last: &mut PlaybackStatus, next: PlaybackStatus) {
    if *last != next {
        *last = next;
        let _ = tx.send(AudioEvent::StatusChanged(next));
    }
}

fn read_playback_status(mpv: &RawMpv) -> PlaybackStatus {
    if mpv.get_property("idle-active").as_deref() == Some("yes") {
        return PlaybackStatus::Stopped;
    }
    if mpv.get_property("paused-for-cache").as_deref() == Some("yes") {
        let pct = mpv
            .get_property("cache-buffering-state")
            .and_then(|v| v.parse::<u8>().ok())
            .unwrap_or(0);
        return PlaybackStatus::Buffering(pct.min(100));
    }
    if mpv.get_property("pause").as_deref() == Some("yes") {
        PlaybackStatus::Paused
    } else {
        PlaybackStatus::Playing
    }
}

fn read_stream_info(mpv: &RawMpv) -> AudioStreamInfo {
    let codec = mpv
        .get_property("audio-codec-name")
        .map(|c| c.to_uppercase());
    let sample_rate_hz = mpv
        .get_property("audio-params/samplerate")
        .and_then(|v| v.parse::<u32>().ok());
    let channels = mpv
        .get_property("audio-params/channel-count")
        .and_then(|v| v.parse::<u32>().ok());
    let bitrate_kbps = mpv
        .get_property("audio-bitrate")
        .and_then(|v| v.parse::<f64>().ok())
        .map(|bps| (bps / 1000.0).round() as u32)
        .filter(|&k| k > 0);
    let output_driver = mpv.get_property("current-ao");

    AudioStreamInfo {
        codec,
        sample_rate_hz,
        bitrate_kbps,
        channels,
        output_driver,
    }
}
