use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use anyhow::Result;
use serde::Deserialize;
use tokio::sync::mpsc::UnboundedSender;

use crate::backend::{AudioBackend, AudioDevice, AudioEvent};

use super::events::run_event_loop;
use super::ffi::RawMpv;
use super::loader::open_libmpv;

#[derive(Deserialize)]
struct RawMpvDevice {
    name: String,
    description: String,
}

pub struct MpvAudioEngine {
    mpv: Arc<RawMpv>,
    shutdown: Arc<AtomicBool>,
    has_gapless_queued: Arc<AtomicBool>,
}

impl MpvAudioEngine {
    pub fn new(
        tx: UnboundedSender<AudioEvent>,
        initial_volume: f64,
        audio_device: &str,
        gapless: bool,
        resource_dir: Option<&Path>,
    ) -> Result<Self> {
        let mpv = Arc::new(open_libmpv(resource_dir)?);
        configure_pure_audio(&mpv, initial_volume, audio_device, gapless)?;
        mpv.initialize()?;

        let shutdown = Arc::new(AtomicBool::new(false));
        let has_gapless_queued = Arc::new(AtomicBool::new(false));

        let loop_mpv = Arc::clone(&mpv);
        let loop_shutdown = Arc::clone(&shutdown);
        let loop_gapless = Arc::clone(&has_gapless_queued);

        thread::Builder::new()
            .name("musick-mpv-events".to_string())
            .spawn(move || {
                run_event_loop(&loop_mpv, &tx, &loop_shutdown, &loop_gapless);
            })?;

        Ok(Self {
            mpv,
            shutdown,
            has_gapless_queued,
        })
    }
}

fn configure_pure_audio(
    mpv: &RawMpv,
    initial_volume: f64,
    audio_device: &str,
    gapless: bool,
) -> Result<()> {
    mpv.set_option("vid", "no")?;
    mpv.set_option("audio-display", "no")?;
    mpv.set_option("terminal", "no")?;
    mpv.set_option("input-default-bindings", "no")?;
    mpv.set_option("input-vo-keyboard", "no")?;
    mpv.set_option("ytdl", "no")?;

    // Pure original audio: disable DSP filters, EQ, and forced loudness alteration.
    mpv.set_option("af", "")?;
    mpv.set_option("replaygain", "no")?;
    mpv.set_option("volume-max", "100")?;
    mpv.set_option("gapless-audio", if gapless { "yes" } else { "no" })?;
    mpv.set_option("prefetch-playlist", "yes")?;
    mpv.set_option("cache", "yes")?;
    mpv.set_option("demuxer-max-bytes", "32MiB")?;
    mpv.set_option("demuxer-readahead-secs", "30")?;
    mpv.set_option("network-timeout", "15")?;

    #[cfg(target_os = "linux")]
    let _ = mpv.set_option("ao", "pipewire,pulse,alsa");
    #[cfg(target_os = "windows")]
    let _ = mpv.set_option("ao", "wasapi");

    let dev = if audio_device.trim().is_empty() {
        "auto"
    } else {
        audio_device
    };
    let _ = mpv.set_option("audio-device", dev);

    let pct = (initial_volume.clamp(0.0, 1.0) * 100.0).round();
    let _ = mpv.set_option("volume", &format!("{pct:.0}"));
    Ok(())
}

impl AudioBackend for MpvAudioEngine {
    fn load_url(&self, url: &str) -> Result<()> {
        self.has_gapless_queued.store(false, Ordering::SeqCst);
        self.mpv.command(&["loadfile", url, "replace"])?;
        self.mpv.set_property("pause", "no")
    }

    fn append_gapless_url(&self, url: &str) -> Result<()> {
        let _ = self.mpv.command(&["playlist-clear"]);
        self.mpv.command(&["loadfile", url, "append"])?;
        self.has_gapless_queued.store(true, Ordering::SeqCst);
        Ok(())
    }

    fn pause(&self) -> Result<()> {
        self.mpv.set_property("pause", "yes")
    }

    fn resume(&self) -> Result<()> {
        self.mpv.set_property("pause", "no")
    }

    fn stop(&self) -> Result<()> {
        self.has_gapless_queued.store(false, Ordering::SeqCst);
        self.mpv.command(&["stop"])
    }

    fn seek_ms(&self, position_ms: u64) -> Result<()> {
        let secs = format!("{:.3}", position_ms as f64 / 1000.0);
        self.mpv.command(&["seek", &secs, "absolute"])
    }

    fn set_volume(&self, volume: f64) -> Result<()> {
        let pct = (volume.clamp(0.0, 1.0) * 100.0).round();
        self.mpv.set_property("volume", &format!("{pct:.0}"))
    }

    fn set_mute(&self, muted: bool) -> Result<()> {
        self.mpv
            .set_property("mute", if muted { "yes" } else { "no" })
    }

    fn set_output_device(&self, device_name: &str) -> Result<()> {
        self.mpv.set_property("audio-device", device_name)
    }

    fn list_output_devices(&self) -> Result<Vec<AudioDevice>> {
        let raw = self
            .mpv
            .get_property("audio-device-list")
            .unwrap_or_default();
        let parsed: Vec<RawMpvDevice> = serde_json::from_str(&raw).unwrap_or_default();
        Ok(parsed
            .into_iter()
            .map(|d| AudioDevice {
                name: d.name,
                description: d.description,
            })
            .collect())
    }
}

impl Drop for MpvAudioEngine {
    fn drop(&mut self) {
        self.shutdown.store(true, Ordering::SeqCst);
    }
}
