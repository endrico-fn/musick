use musick_core::domain::{ArtworkAspect, SearchFilter, Track, TrackSourceKind};
use musick_core::net::parser::parse_search_results;
use musick_core::player::QueueManager;
use musick_core::storage::LibraryDb;
use serde_json::json;

fn sample_sparse_track(id: &str) -> Track {
    Track {
        id: id.to_string(),
        title: "One Last Time".to_string(),
        artist: "Ariana Grande".to_string(),
        artist_id: None,
        album: None,
        album_id: None,
        duration_secs: 0,
        play_count: None,
        thumbnail_url: None,
        explicit: false,
        source_kind: TrackSourceKind::AudioTrack,
        artwork_aspect: ArtworkAspect::Square,
    }
}

#[test]
fn search_all_filters_out_podcast_episodes_podcasts_and_user_profiles() {
    let payload = json!({
        "contents": { "tabbedSearchResultsRenderer": { "tabs": [{ "tabRenderer": {
            "content": { "sectionListRenderer": { "contents": [
                { "itemSectionRenderer": { "contents": [
                    { "musicResponsiveListItemRenderer": {
                        "playlistItemData": { "videoId": "song_1" },
                        "flexColumns": [
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "One Last Time" }] } } },
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Song" }, { "text": " • " }, { "text": "Ariana Grande" }] } } }
                        ]
                    } },
                    { "musicResponsiveListItemRenderer": {
                        "playlistItemData": { "videoId": "ep_1" },
                        "flexColumns": [
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Gossip Podcast Episode" }] } } },
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Episode" }, { "text": " • " }, { "text": "Podcast Show" }] } } }
                        ]
                    } },
                    { "musicResponsiveListItemRenderer": {
                        "navigationEndpoint": { "browseEndpoint": {
                            "browseId": "UC_FAN_PROFILE",
                            "browseEndpointContextSupportedConfigs": { "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_USER_CHANNEL" } }
                        } },
                        "flexColumns": [
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Fan Account" }] } } },
                            { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Profile" }, { "text": " • " }, { "text": "@fan" }] } } }
                        ]
                    } }
                ] } }
            ] } }
        } }] } }
    });

    let res = parse_search_results(&payload, "Ariana Grande", SearchFilter::All);
    assert_eq!(res.songs.len(), 1);
    assert_eq!(res.songs[0].id, "song_1");
    assert_eq!(res.artists.len(), 0);
}

#[test]
fn queue_and_db_backfill_missing_duration_and_album_and_coalesce_replays()
-> Result<(), Box<dyn std::error::Error>> {
    let mut q = QueueManager::default();
    q.set_queue_and_play(vec![sample_sparse_track("t1")], 0);
    assert!(q.backfill_track_metadata(
        "t1",
        Some(197),
        Some("My Everything"),
        Some("MPREb_ME"),
        Some("UC_AG")
    ));
    let curr = q.current().ok_or("missing current track")?;
    assert_eq!(curr.duration_secs, 197);
    assert_eq!(curr.album.as_deref(), Some("My Everything"));
    assert_eq!(curr.album_id.as_deref(), Some("MPREb_ME"));
    assert_eq!(curr.artist_id.as_deref(), Some("UC_AG"));

    let db_path = std::env::temp_dir().join(format!(
        "musick-backfill-test-{}.sqlite3",
        std::process::id()
    ));
    let _ = std::fs::remove_file(&db_path);
    let db = LibraryDb::open_path(&db_path)?;

    db.record_play(&sample_sparse_track("t1"))?;
    db.backfill_track_metadata(
        "t1",
        Some(197),
        Some("My Everything"),
        Some("MPREb_ME"),
        Some("UC_AG"),
    )?;

    // Replaying a sparse copy must coalesce previously learned metadata rather than wiping it.
    db.record_play(&sample_sparse_track("t1"))?;
    let recent = db.get_recent_tracks(5)?;
    assert_eq!(recent.len(), 1);
    assert_eq!(recent[0].duration_secs, 197);
    assert_eq!(recent[0].album.as_deref(), Some("My Everything"));
    assert_eq!(recent[0].album_id.as_deref(), Some("MPREb_ME"));
    assert_eq!(recent[0].artist_id.as_deref(), Some("UC_AG"));

    let _ = std::fs::remove_file(&db_path);
    Ok(())
}
