use std::time::{Duration, Instant};

use tokio::sync::mpsc::UnboundedSender;

use crate::backend::{AudioEvent, AudioStreamInfo, PlaybackStatus};

use super::ffi::{MpvPropValue, RawMpv};

pub(super) const PROP_PAUSE: u64 = 1;
pub(super) const PROP_IDLE: u64 = 2;
pub(super) const PROP_PAUSED_CACHE: u64 = 3;
pub(super) const PROP_BUFFERING: u64 = 4;
pub(super) const PROP_TIME_POS: u64 = 5;
pub(super) const PROP_DURATION: u64 = 6;
pub(super) const PROP_CODEC: u64 = 7;
pub(super) const PROP_SAMPLERATE: u64 = 8;
pub(super) const PROP_CHANNELS: u64 = 9;
pub(super) const PROP_BITRATE: u64 = 10;
pub(super) const PROP_AO: u64 = 11;
pub(super) const PROP_AUDIO_PTS: u64 = 12;

pub(super) const PROGRESS_THROTTLE: Duration = Duration::from_millis(125);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(super) enum LoadPhase {
    #[default]
    Idle,
    Loading,
    Ready,
}

#[derive(Default)]
pub(super) struct ObservedState {
    pub(super) phase: LoadPhase,
    paused: bool,
    paused_for_cache: bool,
    buffering_pct: u8,
    position_ms: u64,
    audio_position_ms: u64,
    has_audio_pts: bool,
    duration_ms: u64,
    last_emitted_pos_ms: u64,
    last_emitted_dur_ms: u64,
    last_status: PlaybackStatus,
    stream_info: AudioStreamInfo,
    last_emitted_info: AudioStreamInfo,
}

impl ObservedState {
    pub(super) fn derived_status(&self) -> PlaybackStatus {
        match self.phase {
            LoadPhase::Idle => PlaybackStatus::Stopped,
            LoadPhase::Loading => PlaybackStatus::Loading,
            LoadPhase::Ready if self.paused_for_cache => {
                PlaybackStatus::Buffering(self.buffering_pct.min(100))
            }
            LoadPhase::Ready if self.paused => PlaybackStatus::Paused,
            LoadPhase::Ready => PlaybackStatus::Playing,
        }
    }

    pub(super) fn reset_for_new_file(&mut self) {
        self.phase = LoadPhase::Loading;
        self.position_ms = 0;
        self.audio_position_ms = 0;
        self.has_audio_pts = false;
        self.duration_ms = 0;
        self.last_emitted_pos_ms = u64::MAX;
        self.last_emitted_dur_ms = u64::MAX;
        let driver = self.stream_info.output_driver.clone();
        self.stream_info = AudioStreamInfo {
            output_driver: driver,
            ..AudioStreamInfo::default()
        };
        self.last_emitted_info = AudioStreamInfo::default();
    }

    /// Snapshots per-file properties once on `FileLoaded` / `PlaybackRestart` so two consecutive
    /// tracks with identical sample-rate/channels still populate fresh metadata without polling.
    pub(super) fn snapshot_loaded_track(&mut self, mpv: &RawMpv) {
        if let Some(secs) = mpv
            .get_property("time-pos")
            .as_deref()
            .and_then(parse_nonneg_secs)
        {
            self.position_ms = secs;
        }
        if let Some(secs) = mpv
            .get_property("audio-pts")
            .as_deref()
            .and_then(parse_nonneg_secs)
        {
            self.audio_position_ms = secs;
            self.has_audio_pts = true;
        }
        if let Some(secs) = mpv
            .get_property("duration")
            .as_deref()
            .and_then(parse_nonneg_secs)
        {
            self.duration_ms = secs;
        }
        if let Some(codec) = mpv
            .get_property("audio-codec-name")
            .filter(|s| !s.is_empty())
        {
            self.stream_info.codec = Some(codec.to_uppercase());
        }
        if let Some(hz) = mpv
            .get_property("audio-params/samplerate")
            .and_then(|s| s.parse::<u32>().ok())
            .filter(|&v| v > 0)
        {
            self.stream_info.sample_rate_hz = Some(hz);
        }
        if let Some(ch) = mpv
            .get_property("audio-params/channel-count")
            .and_then(|s| s.parse::<u32>().ok())
            .filter(|&v| v > 0)
        {
            self.stream_info.channels = Some(ch);
        }
        if let Some(bps) = mpv
            .get_property("audio-bitrate")
            .and_then(|s| s.parse::<f64>().ok())
            .filter(|v| v.is_finite() && *v > 0.0)
        {
            let kbps = (bps / 1000.0).round() as u32;
            if kbps > 0 {
                self.stream_info.bitrate_kbps = Some(kbps);
            }
        }
        if let Some(ao) = mpv.get_property("current-ao").filter(|s| !s.is_empty()) {
            self.stream_info.output_driver = Some(ao);
        }
    }

    pub(super) fn emit_status_if_changed(
        &mut self,
        tx: &UnboundedSender<AudioEvent>,
        next: PlaybackStatus,
    ) {
        if self.last_status != next {
            self.last_status = next;
            let _ = tx.send(AudioEvent::StatusChanged(next));
        }
    }

    pub(super) fn emit_stream_info_if_changed(&mut self, tx: &UnboundedSender<AudioEvent>) {
        if self.stream_info != self.last_emitted_info && self.stream_info.codec.is_some() {
            self.last_emitted_info = self.stream_info.clone();
            let _ = tx.send(AudioEvent::StreamInfoChanged(self.stream_info.clone()));
        }
    }

    pub(super) fn emit_progress(&mut self, tx: &UnboundedSender<AudioEvent>, force: bool) {
        if force
            || self.position_ms != self.last_emitted_pos_ms
            || self.duration_ms != self.last_emitted_dur_ms
        {
            self.last_emitted_pos_ms = self.position_ms;
            self.last_emitted_dur_ms = self.duration_ms;
            let _ = tx.send(AudioEvent::Progress {
                position_ms: self.position_ms,
                audio_position_ms: if self.has_audio_pts {
                    self.audio_position_ms
                } else {
                    self.position_ms
                },
                duration_ms: self.duration_ms,
            });
        }
    }

    pub(super) fn apply_property(
        &mut self,
        userdata: u64,
        value: MpvPropValue,
        tx: &UnboundedSender<AudioEvent>,
        last_progress_at: &mut Instant,
    ) {
        match (userdata, value) {
            (PROP_PAUSE, MpvPropValue::Flag(flag)) => {
                self.paused = flag;
                let st = self.derived_status();
                self.emit_status_if_changed(tx, st);
                if flag && self.phase == LoadPhase::Ready {
                    self.emit_progress(tx, false);
                }
            }
            (PROP_IDLE, MpvPropValue::Flag(flag)) => {
                if flag {
                    self.phase = LoadPhase::Idle;
                } else if self.phase == LoadPhase::Idle {
                    self.phase = LoadPhase::Ready;
                }
                let st = self.derived_status();
                self.emit_status_if_changed(tx, st);
            }
            (PROP_PAUSED_CACHE, MpvPropValue::Flag(flag)) => {
                self.paused_for_cache = flag;
                let st = self.derived_status();
                self.emit_status_if_changed(tx, st);
            }
            (PROP_BUFFERING, MpvPropValue::Int64(pct)) => {
                self.buffering_pct = pct.clamp(0, 100) as u8;
                if self.paused_for_cache {
                    let st = self.derived_status();
                    self.emit_status_if_changed(tx, st);
                }
            }
            (PROP_TIME_POS, MpvPropValue::Double(secs)) if secs.is_finite() => {
                self.position_ms = (secs.max(0.0) * 1000.0) as u64;
                if self.phase != LoadPhase::Ready {
                    return;
                }
                let emit_now = self.last_status == PlaybackStatus::Paused
                    || (matches!(
                        self.last_status,
                        PlaybackStatus::Playing | PlaybackStatus::Buffering(_)
                    ) && last_progress_at.elapsed() >= PROGRESS_THROTTLE);
                if emit_now {
                    *last_progress_at = Instant::now();
                    self.emit_progress(tx, false);
                }
            }
            (PROP_AUDIO_PTS, MpvPropValue::Double(secs)) if secs.is_finite() => {
                // `audio-pts` is the clock that includes the audio output
                // latency; it can be negative before the first sample is heard.
                self.audio_position_ms = (secs.max(0.0) * 1000.0) as u64;
                self.has_audio_pts = true;
            }
            (PROP_DURATION, MpvPropValue::Double(secs)) if secs.is_finite() => {
                self.duration_ms = (secs.max(0.0) * 1000.0) as u64;
                if self.phase == LoadPhase::Ready {
                    self.emit_progress(tx, false);
                }
            }
            (userdata, value) => self.apply_stream_info_property(userdata, value, tx),
        }
    }

    fn apply_stream_info_property(
        &mut self,
        userdata: u64,
        value: MpvPropValue,
        tx: &UnboundedSender<AudioEvent>,
    ) {
        let updated = match (userdata, value) {
            (PROP_CODEC, MpvPropValue::String(s)) if !s.is_empty() => {
                self.stream_info.codec = Some(s.to_uppercase());
                true
            }
            (PROP_SAMPLERATE, MpvPropValue::Int64(hz)) if hz > 0 => {
                self.stream_info.sample_rate_hz = Some(hz as u32);
                true
            }
            (PROP_CHANNELS, MpvPropValue::Int64(ch)) if ch > 0 => {
                self.stream_info.channels = Some(ch as u32);
                true
            }
            (PROP_BITRATE, MpvPropValue::Double(bps)) if bps.is_finite() && bps > 0.0 => {
                let kbps = (bps / 1000.0).round() as u32;
                if kbps > 0 {
                    self.stream_info.bitrate_kbps = Some(kbps);
                    true
                } else {
                    false
                }
            }
            (PROP_AO, MpvPropValue::String(ao)) if !ao.is_empty() => {
                self.stream_info.output_driver = Some(ao);
                true
            }
            _ => false,
        };
        if updated && self.phase != LoadPhase::Loading {
            self.emit_stream_info_if_changed(tx);
        }
    }
}

fn parse_nonneg_secs(raw: &str) -> Option<u64> {
    let secs = raw.parse::<f64>().ok()?;
    secs.is_finite().then(|| (secs.max(0.0) * 1000.0) as u64)
}
