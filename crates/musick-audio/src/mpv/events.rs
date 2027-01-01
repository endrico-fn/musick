use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

use tokio::sync::mpsc::UnboundedSender;
use tracing::{debug, warn};

use crate::backend::{AudioEvent, PlaybackStatus};

use super::ffi::{
    MPV_END_FILE_REASON_EOF, MPV_END_FILE_REASON_ERROR, MPV_FORMAT_DOUBLE, MPV_FORMAT_FLAG,
    MPV_FORMAT_INT64, MPV_FORMAT_STRING, MpvPolledEvent, RawMpv,
};
use super::observed_state::{
    LoadPhase, ObservedState, PROGRESS_THROTTLE, PROP_AO, PROP_AUDIO_PTS, PROP_BITRATE,
    PROP_BUFFERING, PROP_CHANNELS, PROP_CODEC, PROP_DURATION, PROP_IDLE, PROP_PAUSE,
    PROP_PAUSED_CACHE, PROP_SAMPLERATE, PROP_TIME_POS,
};

pub fn register_observed_properties(mpv: &RawMpv) {
    let observations: &[(u64, &str, i32)] = &[
        (PROP_PAUSE, "pause", MPV_FORMAT_FLAG),
        (PROP_IDLE, "idle-active", MPV_FORMAT_FLAG),
        (PROP_PAUSED_CACHE, "paused-for-cache", MPV_FORMAT_FLAG),
        (PROP_BUFFERING, "cache-buffering-state", MPV_FORMAT_INT64),
        (PROP_TIME_POS, "time-pos", MPV_FORMAT_DOUBLE),
        (PROP_AUDIO_PTS, "audio-pts", MPV_FORMAT_DOUBLE),
        (PROP_DURATION, "duration", MPV_FORMAT_DOUBLE),
        (PROP_CODEC, "audio-codec-name", MPV_FORMAT_STRING),
        (PROP_SAMPLERATE, "audio-params/samplerate", MPV_FORMAT_INT64),
        (
            PROP_CHANNELS,
            "audio-params/channel-count",
            MPV_FORMAT_INT64,
        ),
        (PROP_BITRATE, "audio-bitrate", MPV_FORMAT_DOUBLE),
        (PROP_AO, "current-ao", MPV_FORMAT_STRING),
    ];
    for &(id, name, fmt) in observations {
        if let Err(err) = mpv.observe_property(id, name, fmt) {
            warn!(property = name, error = %err, "failed to observe libmpv property");
        }
    }
}

pub fn run_event_loop(
    mpv: &RawMpv,
    tx: &UnboundedSender<AudioEvent>,
    shutdown: &AtomicBool,
    has_gapless_queued: &AtomicBool,
) {
    register_observed_properties(mpv);

    let mut state = ObservedState::default();
    let mut last_progress_at = Instant::now()
        .checked_sub(PROGRESS_THROTTLE)
        .unwrap_or_else(Instant::now);

    while !shutdown.load(Ordering::Relaxed) {
        match mpv.poll_event(0.25) {
            MpvPolledEvent::Shutdown => break,
            MpvPolledEvent::StartFile => {
                state.reset_for_new_file();
                state.emit_status_if_changed(tx, PlaybackStatus::Loading);
            }
            MpvPolledEvent::FileLoaded => {
                let _ = mpv.set_property("start", "none");
                state.phase = LoadPhase::Ready;
                state.snapshot_loaded_track(mpv);
                let st = state.derived_status();
                state.emit_status_if_changed(tx, st);
                state.emit_stream_info_if_changed(tx);
                last_progress_at = Instant::now();
                state.emit_progress(tx, true);
            }
            MpvPolledEvent::PlaybackRestart => {
                state.phase = LoadPhase::Ready;
                state.snapshot_loaded_track(mpv);
                let st = state.derived_status();
                state.emit_status_if_changed(tx, st);
                state.emit_stream_info_if_changed(tx);
                last_progress_at = Instant::now();
                state.emit_progress(tx, true);
            }
            MpvPolledEvent::EndFile { reason, error } => {
                if reason == MPV_END_FILE_REASON_ERROR {
                    let _ = mpv.set_property("start", "none");
                    let _ = mpv.command(&["playlist-clear"]);
                }
                handle_end_file(reason, error, tx, has_gapless_queued);
            }
            MpvPolledEvent::PropertyChange { userdata, value } => {
                state.apply_property(userdata, value, tx, &mut last_progress_at);
            }
            MpvPolledEvent::None | MpvPolledEvent::Other => {}
        }
    }
}

fn handle_end_file(
    reason: i32,
    err_code: i32,
    tx: &UnboundedSender<AudioEvent>,
    has_gapless_queued: &AtomicBool,
) {
    if reason == MPV_END_FILE_REASON_ERROR {
        has_gapless_queued.store(false, Ordering::SeqCst);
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
