use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};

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
    event_thread: Mutex<Option<JoinHandle<()>>>,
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

        let handle = thread::Builder::new()
            .name("musick-mpv-events".to_string())
            .spawn(move || {
                run_event_loop(&loop_mpv, &tx, &loop_shutdown, &loop_gapless);
            })?;

        Ok(Self {
            mpv,
            shutdown,
            has_gapless_queued,
            event_thread: Mutex::new(Some(handle)),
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

    mpv.set_option("af", "")?;
    mpv.set_option("replaygain", "no")?;
    mpv.set_option("volume-max", "100")?;
    mpv.set_option("gapless-audio", if gapless { "yes" } else { "no" })?;
    mpv.set_option("prefetch-playlist", "yes")?;
    mpv.set_option("cache", "yes")?;
    mpv.set_option("demuxer-max-bytes", "64MiB")?;
    mpv.set_option("demuxer-max-back-bytes", "32MiB")?;
    mpv.set_option("demuxer-readahead-secs", "45")?;
    mpv.set_option("network-timeout", "15")?;
    if let Err(err) = mpv.set_option(
        "stream-lavf-o",
        "reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=5",
    ) {
        tracing::warn!(error = %err, "failed to configure libmpv HTTP reconnect options");
    }

    #[cfg(target_os = "linux")]
    let _ = mpv.set_option("ao", "pipewire,pulse,alsa");
    #[cfg(target_os = "windows")]
    let _ = mpv.set_option("ao", "wasapi,winmm");

    let dev = if audio_device.trim().is_empty() {
        "auto"
    } else {
        audio_device
    };
    let _ = mpv.set_option("audio-device", dev);

    let pct = platform_volume_pct(initial_volume);
    let _ = mpv.set_option("volume", &format!("{pct:.2}"));
    Ok(())
}

pub fn perceptual_volume_pct(linear: f64) -> f64 {
    let clamped = linear.clamp(0.0, 1.0);
    if clamped <= 0.0 {
        return 0.0;
    }
    if clamped >= 1.0 {
        return 100.0;
    }
    (clamped.powf(1.6) * 100.0).max(1.0)
}

#[cfg(target_os = "linux")]
fn platform_volume_pct(linear: f64) -> f64 {
    linear.clamp(0.0, 1.0) * 100.0
}

#[cfg(not(target_os = "linux"))]
fn platform_volume_pct(linear: f64) -> f64 {
    perceptual_volume_pct(linear)
}

impl AudioBackend for MpvAudioEngine {
    fn load_url(&self, url: &str) -> Result<()> {
        self.load_url_at(url, 0)
    }

    fn load_url_at(&self, url: &str, start_ms: u64) -> Result<()> {
        self.has_gapless_queued.store(false, Ordering::SeqCst);
        if start_ms > 0 {
            let start_spec = format!("+{:.3}", start_ms as f64 / 1000.0);
            let _ = self.mpv.set_property("start", &start_spec);
        } else {
            let _ = self.mpv.set_property("start", "none");
        }
        self.mpv.command(&["loadfile", url, "replace"])?;
        self.mpv.set_property("pause", "no")
    }

    fn append_gapless_url(&self, url: &str) -> Result<()> {
        let _ = self.mpv.set_property("start", "none");
        let _ = self.mpv.command(&["playlist-clear"]);
        self.mpv.command(&["loadfile", url, "append"])?;
        self.has_gapless_queued.store(true, Ordering::SeqCst);
        Ok(())
    }

    fn clear_gapless_queue(&self) -> Result<()> {
        self.has_gapless_queued.store(false, Ordering::SeqCst);
        let _ = self.mpv.command(&["playlist-clear"]);
        Ok(())
    }

    fn set_gapless(&self, enabled: bool) -> Result<()> {
        self.mpv
            .set_property("gapless-audio", if enabled { "yes" } else { "no" })
    }

    fn pause(&self) -> Result<()> {
        self.mpv.set_property("pause", "yes")
    }

    fn resume(&self) -> Result<()> {
        self.mpv.set_property("pause", "no")
    }

    fn stop(&self) -> Result<()> {
        self.has_gapless_queued.store(false, Ordering::SeqCst);
        let _ = self.mpv.set_property("start", "none");
        self.mpv.command(&["stop"])
    }

    fn seek_ms(&self, position_ms: u64) -> Result<()> {
        let secs = format!("{:.3}", position_ms as f64 / 1000.0);
        self.mpv.command(&["seek", &secs, "absolute"])
    }

    fn set_volume(&self, volume: f64) -> Result<()> {
        let pct = platform_volume_pct(volume);
        self.mpv.set_property("volume", &format!("{pct:.2}"))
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
        let _ = self.mpv.command(&["quit"]);
        if let Ok(mut guard) = self.event_thread.lock()
            && let Some(handle) = guard.take()
        {
            let _ = handle.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::perceptual_volume_pct;

    #[test]
    fn perceptual_volume_curve_preserves_bounds_and_refines_low_end() {
        assert_eq!(perceptual_volume_pct(0.0), 0.0);
        assert_eq!(perceptual_volume_pct(1.0), 100.0);
        assert!(perceptual_volume_pct(0.2) < 20.0);
        assert!(perceptual_volume_pct(0.5) < 40.0);
        assert!(perceptual_volume_pct(0.01) >= 1.0);
    }
}
