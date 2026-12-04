use musick_core::domain::{
    ArtworkAspect, AudioQuality, Lyrics, SearchFilter, Track, TrackSourceKind,
};
use musick_core::net::parser::{parse_explore_feed, parse_search_results, parse_suggestions};
use musick_core::net::resolver::select_audio_hls_playlist;
use musick_core::net::translate::normalize_lang_code;
use musick_core::player::{QueueManager, RepeatMode};
use musick_core::storage::{AppConfig, AppPaths, LibraryDb, export_m3u8, parse_m3u8};
use serde_json::json;
use tempfile::tempdir;

fn sample_track(id: &str, title: &str) -> Track {
    Track {
        id: id.to_string(),
        title: title.to_string(),
        artist: "Boards of Canada".to_string(),
        artist_id: Some("UC123".to_string()),
        album: Some("Geogaddi".to_string()),
        album_id: Some("MPREb_abc".to_string()),
        duration_secs: 215,
        play_count: None,
        thumbnail_url: Some("https://lh3.googleusercontent.com/abc=w544-h544-l90-rj".to_string()),
        explicit: false,
        source_kind: TrackSourceKind::AudioTrack,
        artwork_aspect: ArtworkAspect::Square,
    }
}

#[test]
fn lrc_parser_and_active_line_tracking() {
    let raw = "[00:05.00]First line\n[00:12.50]<00:12.50>Second <00:13.20>line\n[00:20.00]\n";
    let parsed = Lyrics::parse_lrc(raw);
    assert_eq!(parsed.len(), 3);
    assert_eq!(parsed[0].time_ms, 5000);
    assert_eq!(parsed[0].words.len(), 0);
    assert_eq!(parsed[1].time_ms, 12500);
    assert_eq!(parsed[1].text, "Second line");
    assert_eq!(parsed[1].words.len(), 2);
    assert_eq!(parsed[1].words[1].time_ms, 13200);
    assert_eq!(parsed[2].text, "• • •");

    let lyrics = Lyrics {
        track_id: "x".to_string(),
        track_name: "Test".to_string(),
        artist_name: "Artist".to_string(),
        synced: parsed,
        plain: None,
        instrumental: false,
        source: "LRCLIB".to_string(),
    };
    assert_eq!(lyrics.active_line_index(4000), None);
    assert_eq!(lyrics.active_line_index(5000), Some(0));
    assert_eq!(lyrics.active_line_index(13000), Some(1));
}

#[test]
fn queue_shuffle_restore_and_repeat_modes() {
    let mut q = QueueManager::default();
    let list = vec![
        sample_track("a", "One"),
        sample_track("b", "Two"),
        sample_track("c", "Three"),
    ];
    let first = q.set_queue_and_play(list, 1);
    assert_eq!(first.as_ref().map(|t| t.id.as_str()), Some("b"));

    assert!(q.toggle_shuffle());
    assert_eq!(q.current().map(|t| t.id.as_str()), Some("b"));

    assert!(!q.toggle_shuffle());
    assert_eq!(q.tracks()[0].id, "a");
    assert_eq!(q.current().map(|t| t.id.as_str()), Some("b"));

    assert_eq!(q.cycle_repeat(), RepeatMode::All);
    assert_eq!(q.next_track(false).map(|t| t.id), Some("c".to_string()));
    assert_eq!(q.next_track(false).map(|t| t.id), Some("a".to_string()));

    let mut restored = QueueManager::default();
    restored.restore(
        vec![sample_track("x", "X")],
        Some(99),
        false,
        RepeatMode::Off,
    );
    assert_eq!(restored.current().map(|t| t.id.as_str()), Some("x"));
}

#[test]
fn sqlite_library_playlists_reorder_and_export_roundtrip() {
    let dir = tempdir().ok();
    assert!(dir.is_some());
    let Some(dir) = dir else { return };
    let paths = AppPaths::from_root(dir.path());
    assert!(paths.ensure_dirs().is_ok());

    let db = LibraryDb::open(&paths).ok();
    assert!(db.is_some());
    let Some(db) = db else { return };

    let t1 = sample_track("v1", "Music Is Math");
    let t2 = sample_track("v2", "Julie and Candy");

    assert_eq!(db.toggle_like(&t1).ok(), Some(true));
    assert!(db.is_liked("v1"));

    assert!(db.create_playlist("   ", "").is_err());
    let pid = db.create_playlist("Late Night", "Ambient").unwrap_or(0);
    assert!(pid > 0);
    assert!(db.rename_playlist(pid, "  ").is_err());
    assert_eq!(db.add_track_to_playlist(pid, &t1).ok(), Some(true));
    assert_eq!(db.add_track_to_playlist(pid, &t2).ok(), Some(true));
    assert!(db.reorder_playlist_track(pid, 0, 1).is_ok());

    let detail = db.get_local_playlist_detail(pid).ok().flatten();
    assert_eq!(detail.as_ref().map(|p| p.tracks[0].id.as_str()), Some("v2"));

    let m3u = export_m3u8("Late Night", &[t1, t2]);
    let (name, parsed) = parse_m3u8(&m3u);
    assert_eq!(name.as_deref(), Some("Late Night"));
    assert_eq!(parsed.len(), 2);
    assert_eq!(parsed[0].id, "v1");
}

#[test]
fn config_clamps_values_and_persists_cleanly() {
    let dir = tempdir().ok();
    assert!(dir.is_some());
    let Some(dir) = dir else { return };
    let paths = AppPaths::from_root(dir.path());

    let cfg = AppConfig {
        audio_quality: AudioQuality::Best,
        volume: 1.5,
        lyrics_translate_lang: "  zh-cn  ".to_string(),
        ..AppConfig::default()
    };
    assert!(cfg.save(&paths).is_ok());
    let loaded = AppConfig::load(&paths);
    assert!((loaded.volume - 1.0).abs() < f64::EPSILON);
    assert_eq!(loaded.audio_quality, AudioQuality::Best);
    assert_eq!(loaded.lyrics_translate_lang, "zh-CN");

    let bad_cfg = AppConfig {
        lyrics_translate_lang: "bad/code!".to_string(),
        ..AppConfig::default()
    };
    assert!(bad_cfg.save(&paths).is_ok());
    let loaded_bad = AppConfig::load(&paths);
    assert_eq!(loaded_bad.lyrics_translate_lang, "en");
}

#[test]
fn innertube_parsers_detect_video_aspect_and_continuations() {
    let sample_search = json!({
        "contents": {
            "tabbedSearchResultsRenderer": {
                "tabs": [{
                    "tabRenderer": {
                        "content": {
                            "sectionListRenderer": {
                                "contents": [{
                                    "musicShelfRenderer": {
                                        "title": { "runs": [{ "text": "Videos" }] },
                                        "continuations": [{
                                            "nextContinuationData": { "continuation": "tok_next_1" }
                                        }],
                                        "contents": [{
                                            "musicResponsiveListItemRenderer": {
                                                "playlistItemData": { "videoId": "vid12345678" },
                                                "flexColumns": [
                                                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Live Session" }] } } },
                                                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Video" }, { "text": " • " }, { "text": "Artist A" }, { "text": " • " }, { "text": "4:10" }] } } }
                                                ],
                                                "thumbnail": {
                                                    "musicThumbnailRenderer": {
                                                        "thumbnail": {
                                                            "thumbnails": [{ "url": "https://i.ytimg.com/vi/vid12345678/hqdefault.jpg", "width": 480, "height": 270 }]
                                                        }
                                                    }
                                                }
                                            }
                                        }]
                                    }
                                }]
                            }
                        }
                    }
                }]
            }
        }
    });

    let results = parse_search_results(&sample_search, "live", SearchFilter::All);
    assert_eq!(results.continuation.as_deref(), Some("tok_next_1"));
    assert_eq!(results.songs.len(), 1);
    assert_eq!(results.songs[0].source_kind, TrackSourceKind::Video);
    assert_eq!(results.songs[0].artwork_aspect, ArtworkAspect::Landscape);

    let suggest_json = json!({
        "contents": [{
            "searchSuggestionsSectionRenderer": {
                "contents": [{
                    "searchSuggestionRenderer": {
                        "suggestion": { "runs": [{ "text": "radiohead" }] }
                    }
                }]
            }
        }]
    });
    let suggs = parse_suggestions(&suggest_json);
    assert_eq!(suggs.len(), 1);
    assert_eq!(suggs[0].query, "radiohead");

    let (empty_tracks, empty_shelves, empty_moods) = parse_explore_feed(&json!({}));
    assert_eq!(empty_tracks.len(), 0);
    assert_eq!(empty_shelves.len(), 0);
    assert_eq!(empty_moods.len(), 0);
}

#[test]
fn hls_manifest_parser_selects_default_audio_rendition_by_quality() {
    let manifest = r#"#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="233",NAME="Spanish",DEFAULT=NO,AUTOSELECT=NO,URI="https://manifest.googlevideo.com/api/manifest/hls_playlist/itag/233/es.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="233",NAME="English",DEFAULT=YES,AUTOSELECT=YES,URI="https://manifest.googlevideo.com/api/manifest/hls_playlist/itag/233/en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="234",NAME="Spanish",DEFAULT=NO,AUTOSELECT=NO,URI="https://manifest.googlevideo.com/api/manifest/hls_playlist/itag/234/es.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="234",NAME="English",DEFAULT=YES,AUTOSELECT=YES,URI="https://manifest.googlevideo.com/api/manifest/hls_playlist/itag/234/en.m3u8"
"#;

    let high = select_audio_hls_playlist(manifest, AudioQuality::High);
    assert_eq!(
        high,
        Some((
            "https://manifest.googlevideo.com/api/manifest/hls_playlist/itag/234/en.m3u8"
                .to_string(),
            Some(128)
        ))
    );

    let standard = select_audio_hls_playlist(manifest, AudioQuality::Standard);
    assert_eq!(
        standard,
        Some((
            "https://manifest.googlevideo.com/api/manifest/hls_playlist/itag/233/en.m3u8"
                .to_string(),
            Some(48)
        ))
    );
}

#[test]
fn normalize_lang_code_canonicalizes_bcp47_and_rejects_malformed_tags() {
    assert_eq!(normalize_lang_code(Some("EN")), "en");
    assert_eq!(normalize_lang_code(Some("zh-cn")), "zh-CN");
    assert_eq!(normalize_lang_code(Some("ZH-tw")), "zh-TW");
    assert_eq!(normalize_lang_code(Some("-en")), "en");
    assert_eq!(normalize_lang_code(Some("zh-")), "en");
    assert_eq!(normalize_lang_code(Some("a-b-c")), "en");
}
