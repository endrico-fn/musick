use musick_core::domain::{ArtworkAspect, Track, TrackSourceKind};
use musick_core::net::parser::{
    merge_artist_top_songs, parse_album_detail, parse_artist_profile_full, parse_discography_grid,
    parse_playlist_continuation, parse_playlist_detail_with_continuation, parse_radio_tracks,
    parse_watch_next_lyrics_browse_id, parse_ytm_lyrics_browse,
};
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
fn artist_profile_parses_about_videos_featured_and_ep_badges() {
    let doc = json!({
        "header": { "musicImmersiveHeaderRenderer": { "title": { "runs": [{ "text": "Ariana Grande" }] } } },
        "contents": { "singleColumnBrowseResultsRenderer": { "tabs": [{ "tabRenderer": { "content": {
            "sectionListRenderer": { "contents": [
                {
                    "musicCarouselShelfRenderer": {
                        "header": { "musicCarouselShelfBasicHeaderRenderer": {
                            "title": { "runs": [{ "text": "Singles & EPs" }] },
                            "moreContentButton": { "buttonRenderer": { "navigationEndpoint": {
                                "browseEndpoint": { "browseId": "MPADUC_AG", "params": "p_singles" }
                            } } }
                        } },
                        "contents": [{
                            "musicTwoRowItemRenderer": {
                                "title": { "runs": [{ "text": "yes, and?" }] },
                                "subtitle": { "runs": [{ "text": "EP" }, { "text": " • " }, { "text": "2024" }] },
                                "subtitleBadges": [{ "musicInlineBadgeRenderer": { "icon": { "iconType": "MUSIC_EXPLICIT_BADGE" } } }],
                                "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_EP1" } }
                            }
                        }]
                    }
                },
                {
                    "musicCarouselShelfRenderer": {
                        "header": { "musicCarouselShelfBasicHeaderRenderer": { "title": { "runs": [{ "text": "Videos" }] } } },
                        "contents": [{
                            "musicTwoRowItemRenderer": {
                                "title": { "runs": [{ "text": "we can't be friends" }] },
                                "subtitle": { "runs": [
                                    { "text": "Ariana Grande", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_AG" } } },
                                    { "text": " • " }, { "text": "200M views" }
                                ] },
                                "navigationEndpoint": { "watchEndpoint": { "videoId": "KNtJGQkC-WI" } }
                            }
                        }]
                    }
                },
                {
                    "musicCarouselShelfRenderer": {
                        "header": { "musicCarouselShelfBasicHeaderRenderer": { "title": { "runs": [{ "text": "Featured on" }] } } },
                        "contents": [
                            { "musicTwoRowItemRenderer": {
                                "title": { "runs": [{ "text": "Compilation Album" }] },
                                "subtitle": { "runs": [{ "text": "Album" }, { "text": " • " }, { "text": "2023" }] },
                                "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_COMP" } }
                            } },
                            { "musicTwoRowItemRenderer": {
                                "title": { "runs": [{ "text": "Pop Hits" }] },
                                "subtitle": { "runs": [{ "text": "Playlist" }] },
                                "navigationEndpoint": { "browseEndpoint": { "browseId": "VLRD_POP" } }
                            } }
                        ]
                    }
                },
                {
                    "musicDescriptionShelfRenderer": {
                        "header": { "runs": [{ "text": "About" }] },
                        "subheader": { "runs": [{ "text": "34,183,608,954 views" }] },
                        "description": { "runs": [{ "text": "Multi-platinum vocalist." }] }
                    }
                }
            ] }
        } } }] } }
    });

    let (mut profile, more) = parse_artist_profile_full(&doc, "UC_AG");
    assert_eq!(profile.singles.len(), 1);
    assert_eq!(profile.singles[0].album_type.as_deref(), Some("EP"));
    assert_eq!(profile.singles[0].year.as_deref(), Some("2024"));
    assert!(profile.singles[0].explicit);
    assert_eq!(
        more.singles,
        Some(("MPADUC_AG".to_string(), Some("p_singles".to_string())))
    );
    assert_eq!(profile.videos.len(), 1);
    assert_eq!(profile.featured_albums.len(), 1);
    assert_eq!(profile.featured_playlists.len(), 1);
    assert_eq!(profile.total_views.as_deref(), Some("34,183,608,954 views"));

    let extra: Vec<Track> = (0..25)
        .map(|i| mk_track(&format!("v{i}"), &format!("Song {i}")))
        .collect();
    merge_artist_top_songs(&mut profile, extra);
    assert_eq!(profile.top_songs.len(), 25);
}

#[test]
fn parses_mpad_discography_grid_and_album_other_versions() {
    let mpad = json!({
        "contents": { "singleColumnBrowseResultsRenderer": { "tabs": [{ "tabRenderer": { "content": {
            "sectionListRenderer": { "contents": [{
                "gridRenderer": { "items": [{
                    "musicTwoRowItemRenderer": {
                        "title": { "runs": [{ "text": "Abbey Road" }] },
                        "subtitle": { "runs": [{ "text": "1969" }] },
                        "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_ABBEY" } }
                    }
                }] }
            }] }
        } } }] } }
    });
    let grid = parse_discography_grid(&mpad, "The Beatles", "UC_B", "Album");
    assert_eq!(grid.len(), 1);
    assert_eq!(grid[0].title, "Abbey Road");
    assert_eq!(grid[0].year.as_deref(), Some("1969"));

    let album_doc = json!({
        "contents": { "twoColumnBrowseResultsRenderer": {
            "tabs": [{ "tabRenderer": { "content": { "sectionListRenderer": { "contents": [{
                "musicResponsiveHeaderRenderer": {
                    "title": { "runs": [{ "text": "eternal sunshine" }] },
                    "straplineTextOne": { "runs": [
                        { "text": "The Weeknd", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_TW" } } },
                        { "text": " & " },
                        { "text": "Ariana Grande", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_AG" } } }
                    ] },
                    "subtitle": { "runs": [{ "text": "Album" }, { "text": " • " }, { "text": "2024" }] },
                    "subtitleBadges": [{ "musicInlineBadgeRenderer": { "icon": { "iconType": "MUSIC_EXPLICIT_BADGE" } } }]
                }
            }] } } } }],
            "secondaryContents": { "sectionListRenderer": { "contents": [
                { "musicShelfRenderer": { "contents": [] } },
                { "musicCarouselShelfRenderer": {
                    "header": { "musicCarouselShelfBasicHeaderRenderer": { "title": { "runs": [{ "text": "Other versions" }] } } },
                    "contents": [{
                        "musicTwoRowItemRenderer": {
                            "title": { "runs": [{ "text": "eternal sunshine (slightly deluxe)" }] },
                            "subtitle": { "runs": [{ "text": "Album" }, { "text": " • " }, { "text": "2024" }] },
                            "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_DELUXE" } }
                        }
                    }]
                } }
            ] } }
        } }
    });
    let alb = parse_album_detail(&album_doc, "MPREb_ORIG");
    assert_eq!(alb.artist, "The Weeknd & Ariana Grande");
    assert_eq!(alb.artist_id.as_deref(), Some("UC_TW"));
    assert!(alb.explicit);
    assert_eq!(alb.other_versions.len(), 1);
    assert_eq!(alb.other_versions[0].browse_id, "MPREb_DELUXE");
}

#[test]
fn parses_playlist_facepile_continuations_wrapper_radio_and_ytm_lyrics() {
    let pl_doc = json!({
        "contents": { "twoColumnBrowseResultsRenderer": {
            "tabs": [{ "tabRenderer": { "content": { "sectionListRenderer": { "contents": [{
                "musicResponsiveHeaderRenderer": {
                    "title": { "runs": [{ "text": "All Ariana Grande Songs" }] },
                    "subtitle": { "runs": [{ "text": "Playlist" }, { "text": " • " }, { "text": "2026" }] },
                    "facepile": { "avatarStackViewModel": { "text": { "content": "miley :-]" } } }
                }
            }] } } } }],
            "secondaryContents": { "sectionListRenderer": { "contents": [{
                "musicPlaylistShelfRenderer": { "contents": [{
                    "continuationItemRenderer": { "continuationEndpoint": { "continuationCommand": { "token": "tok_page_2" } } }
                }] }
            }] } }
        } }
    });
    let (pl, token) = parse_playlist_detail_with_continuation(&pl_doc, "VLPL_1");
    assert_eq!(pl.author.as_deref(), Some("miley :-]"));
    assert_eq!(token.as_deref(), Some("tok_page_2"));

    let cont_doc = json!({
        "onResponseReceivedActions": [{ "appendContinuationItemsAction": { "continuationItems": [{
            "musicResponsiveListItemRenderer": {
                "playlistItemData": { "videoId": "vid_101" },
                "flexColumns": [
                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Track 101" }] } } },
                    { "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": [{ "text": "Ariana Grande" }] } } }
                ]
            }
        }] } }]
    });
    let (more_tracks, next_tok) = parse_playlist_continuation(&cont_doc);
    assert_eq!(more_tracks.len(), 1);
    assert_eq!(more_tracks[0].id, "vid_101");
    assert!(next_tok.is_none());

    let wrapper_radio = json!({
        "contents": { "singleColumnMusicWatchNextResultsRenderer": { "tabbedRenderer": {
            "watchNextTabbedResultsRenderer": { "tabs": [
                { "tabRenderer": { "content": { "musicQueueRenderer": { "content": {
                    "playlistPanelRenderer": { "contents": [{
                        "playlistPanelVideoWrapperRenderer": {
                            "primaryRenderer": { "playlistPanelVideoRenderer": {
                                "videoId": "wrapped_1",
                                "title": { "runs": [{ "text": "Save Your Tears (Remix)" }] },
                                "longBylineText": { "runs": [
                                    { "text": "The Weeknd", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_TW" } } },
                                    { "text": " & " },
                                    { "text": "Ariana Grande", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_AG" } } }
                                ] }
                            } }
                        }
                    }] }
                } } } } },
                { "tabRenderer": { "endpoint": { "browseEndpoint": { "browseId": "MPLYt_ABC" } } } }
            ] }
        } } }
    });
    let rtracks = parse_radio_tracks(&wrapper_radio);
    assert_eq!(rtracks.len(), 1);
    assert_eq!(rtracks[0].artist, "The Weeknd & Ariana Grande");
    assert_eq!(
        parse_watch_next_lyrics_browse_id(&wrapper_radio).as_deref(),
        Some("MPLYt_ABC")
    );

    let lyr_browse = json!({
        "contents": { "sectionListRenderer": { "contents": [{
            "musicDescriptionShelfRenderer": {
                "description": { "runs": [{ "text": "Line A\nLine B" }] },
                "footer": { "runs": [{ "text": "Source: Musixmatch" }] }
            }
        }] } }
    });
    assert_eq!(
        parse_ytm_lyrics_browse(&lyr_browse),
        Some((
            "Line A\nLine B".to_string(),
            "YouTube Music (Musixmatch)".to_string()
        ))
    );
}
