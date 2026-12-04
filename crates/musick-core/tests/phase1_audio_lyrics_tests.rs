use musick_core::domain::{ArtworkAspect, AudioQuality, Lyrics, Track, TrackSourceKind};
use musick_core::net::resolver::{select_audio_hls_playlist, select_best_audio_stream};
use musick_core::player::{QueueManager, RepeatMode};
use serde_json::json;

fn mk_track(id: &str, title: &str) -> Track {
    Track {
        id: id.to_string(),
        title: title.to_string(),
        artist: "Ariana Grande".to_string(),
        artist_id: Some("UC_AG".to_string()),
        album: None,
        album_id: None,
        duration_secs: 200,
        play_count: None,
        thumbnail_url: None,
        explicit: false,
        source_kind: TrackSourceKind::AudioTrack,
        artwork_aspect: ArtworkAspect::Square,
    }
}

#[test]
fn pure_audio_prefers_opus_48khz_and_hls_quality_beats_default_flag() {
    let player = json!({
        "playabilityStatus": { "status": "OK" },
        "streamingData": {
            "adaptiveFormats": [
                {
                    "itag": 249,
                    "mimeType": "audio/webm; codecs=\"opus\"",
                    "averageBitrate": 52_000,
                    "audioSampleRate": "48000",
                    "url": "https://cdn.example/opus52"
                },
                {
                    "itag": 140,
                    "mimeType": "audio/mp4; codecs=\"mp4a.40.2\"",
                    "averageBitrate": 129_000,
                    "audioSampleRate": "44100",
                    "url": "https://cdn.example/aac128"
                },
                {
                    "itag": 251,
                    "mimeType": "audio/webm; codecs=\"opus\"",
                    "averageBitrate": 162_000,
                    "audioSampleRate": "48000",
                    "url": "https://cdn.example/opus160"
                }
            ]
        }
    });

    let Ok(best) = select_best_audio_stream(&player, AudioQuality::Best) else {
        panic!("expected best stream");
    };
    assert_eq!(best.url, "https://cdn.example/opus160");
    assert_eq!(best.codec.as_deref(), Some("opus"));
    assert_eq!(best.sample_rate_hz, Some(48_000));

    let Ok(high) = select_best_audio_stream(&player, AudioQuality::High) else {
        panic!("expected high stream");
    };
    assert_eq!(high.url, "https://cdn.example/aac128");

    let Ok(std) = select_best_audio_stream(&player, AudioQuality::Standard) else {
        panic!("expected standard stream");
    };
    assert_eq!(std.url, "https://cdn.example/opus52");

    // Even when low-bitrate itag 233 has DEFAULT=YES, High/Best MUST still pick itag 234.
    let hls = r#"#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="233",DEFAULT=YES,AUTOSELECT=YES,URI="https://cdn.example/itag/233/a.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="234",DEFAULT=NO,AUTOSELECT=NO,URI="https://cdn.example/itag/234/a.m3u8"
"#;
    let picked = select_audio_hls_playlist(hls, AudioQuality::Best);
    assert_eq!(
        picked,
        Some(("https://cdn.example/itag/234/a.m3u8".to_string(), Some(128)))
    );
}

#[test]
fn lrc_supports_multi_timestamp_offset_and_literal_angle_brackets() {
    let raw = "[offset:+500]\n[00:12.00][01:24.00]Chorus <3 love\n[00:20.00]<00:20.00>Hello <00:20.50>world\n";
    let lines = Lyrics::parse_lrc(raw);
    assert_eq!(lines.len(), 3);
    assert_eq!(lines[0].time_ms, 11_500);
    assert_eq!(lines[0].text, "Chorus <3 love");
    assert_eq!(lines[0].words.len(), 0);
    assert_eq!(lines[1].time_ms, 19_500);
    assert_eq!(lines[1].text, "Hello world");
    assert_eq!(lines[1].words.len(), 2);
    assert_eq!(lines[1].words[1].time_ms, 20_000);
    assert_eq!(lines[2].time_ms, 83_500);
    assert_eq!(lines[2].text, "Chorus <3 love");
}

#[test]
fn queue_preserves_duplicate_track_ids_and_restores_original_order() {
    let mut q = QueueManager::default();
    let orig = vec![
        mk_track("dup", "First"),
        mk_track("mid", "Mid"),
        mk_track("dup", "Second"),
    ];
    q.set_queue_and_play(orig, 0);
    q.toggle_shuffle();

    let mut restored = QueueManager::default();
    restored.restore_with_original(
        q.snapshot().tracks,
        q.original_tracks(),
        q.snapshot().current_index,
        true,
        RepeatMode::Off,
    );
    assert!(!restored.toggle_shuffle());
    let titles: Vec<String> = restored.tracks().into_iter().map(|t| t.title).collect();
    assert_eq!(titles, vec!["First", "Mid", "Second"]);
    assert!(!restored.remove_at(2));
    assert_eq!(restored.tracks().len(), 2);
    assert_eq!(restored.tracks()[0].title, "First");
}
