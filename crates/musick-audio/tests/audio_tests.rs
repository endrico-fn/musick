use musick_audio::{AudioBackend, AudioEvent, MockAudioBackend, PlaybackStatus};
use tokio::sync::mpsc;

#[test]
fn mock_audio_backend_emits_pure_stream_and_gapless_events() {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let engine = MockAudioBackend::new(Some(tx));

    assert!(
        engine
            .load_url("https://example.invalid/audio.webm")
            .is_ok()
    );
    assert!(
        engine
            .append_gapless_url("https://example.invalid/next.webm")
            .is_ok()
    );
    assert!(engine.seek_ms(42_000).is_ok());
    assert!(engine.pause().is_ok());

    let snap = engine.snapshot().ok();
    assert!(snap.is_some());
    if let Some(st) = snap {
        assert_eq!(st.status, PlaybackStatus::Paused);
        assert_eq!(st.position_ms, 42_000);
        assert_eq!(
            st.gapless_next_url.as_deref(),
            Some("https://example.invalid/next.webm")
        );
    }

    assert!(engine.clear_gapless_queue().is_ok());
    assert!(engine.set_gapless(false).is_ok());
    assert_eq!(
        engine.snapshot().ok().and_then(|s| s.gapless_next_url),
        None
    );
    assert_eq!(
        engine.snapshot().ok().map(|s| s.gapless_enabled),
        Some(false)
    );

    assert_eq!(
        rx.try_recv().ok(),
        Some(AudioEvent::StatusChanged(PlaybackStatus::Playing))
    );
    assert!(matches!(
        rx.try_recv().ok(),
        Some(AudioEvent::StreamInfoChanged(_))
    ));
}
