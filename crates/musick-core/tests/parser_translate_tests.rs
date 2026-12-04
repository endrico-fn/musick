use musick_core::domain::{ArtworkAspect, SearchFilter, Track, TrackSourceKind};
use musick_core::net::parser::{
    parse_artist_profile, parse_global_charts_feed, parse_radio_tracks, parse_search_results,
    parse_suggestions,
};
use musick_core::net::translate::{
    DEFAULT_TRANSLATE_LANG, normalize_lang_code, parse_gtx_response,
};
use musick_core::player::QueueManager;
use serde_json::{Value, json};

fn make_track(id: &str, title: &str) -> Track {
    Track {
        id: id.to_string(),
        title: title.to_string(),
        artist: "Akon".to_string(),
        artist_id: Some("UC_AKON".to_string()),
        album: Some("Freedom".to_string()),
        album_id: Some("MPREb_FREEDOM".to_string()),
        duration_secs: 232,
        play_count: None,
        thumbnail_url: None,
        explicit: false,
        source_kind: TrackSourceKind::AudioTrack,
        artwork_aspect: ArtworkAspect::Square,
    }
}

fn flex_col(runs: &Value) -> Value {
    json!({ "musicResponsiveListItemFlexColumnRenderer": { "text": { "runs": runs } } })
}

fn browse_sections_doc(header: &Value, sections: &Value) -> Value {
    json!({
        "header": header,
        "contents": {
            "singleColumnBrowseResultsRenderer": {
                "tabs": [{ "tabRenderer": { "content": { "sectionListRenderer": { "contents": sections } } } }]
            }
        }
    })
}

#[test]
fn search_all_parses_item_section_renderers_and_card_menu_links() {
    let payload = json!({
        "contents": { "tabbedSearchResultsRenderer": { "tabs": [{ "tabRenderer": { "content": {
            "sectionListRenderer": { "contents": [
                {
                    "musicCardShelfRenderer": {
                        "title": { "runs": [{ "text": "Be With You", "navigationEndpoint": { "watchEndpoint": { "videoId": "dN6JeV3jC8Y" } } }] },
                        "subtitle": { "runs": [
                            { "text": "Song" }, { "text": " • " },
                            { "text": "Akon", "navigationEndpoint": { "browseEndpoint": { "browseId": "UCRWV7T1N1UFFYsiiEAoUbFw" } } },
                            { "text": " • " }, { "text": "3:52" }
                        ] },
                        "menu": { "menuRenderer": { "items": [{
                            "menuNavigationItemRenderer": { "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_LOUF7ORWU3K" } } }
                        }] } }
                    }
                },
                {
                    "itemSectionRenderer": { "contents": [{
                        "musicResponsiveListItemRenderer": {
                            "playlistItemData": { "videoId": "nK7NirDYMFI" },
                            "flexColumns": [
                                flex_col(&json!([{ "text": "Be With You" }])),
                                flex_col(&json!([
                                    { "text": "Song" }, { "text": " • " },
                                    { "text": "Atomic Kitten", "navigationEndpoint": { "browseEndpoint": { "browseId": "UCtfco2_AQ3jruwldB-ry4oQ" } } }
                                ]))
                            ]
                        }
                    }] }
                },
                {
                    "itemSectionRenderer": { "contents": [{
                        "musicResponsiveListItemRenderer": {
                            "navigationEndpoint": { "browseEndpoint": {
                                "browseId": "UCWK0-VDkqDSM_w01FYTjE5Q",
                                "browseEndpointContextSupportedConfigs": {
                                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                                }
                            } },
                            "flexColumns": [
                                flex_col(&json!([{ "text": "Mr. Big" }])),
                                flex_col(&json!([{ "text": "Artist • 2.84M monthly audience" }]))
                            ]
                        }
                    }] }
                }
            ] }
        } } }] } }
    });

    let res = parse_search_results(&payload, "be with you", SearchFilter::All);
    let top = res.top_track.as_ref();
    assert!(top.is_some());
    assert_eq!(
        top.and_then(|t| t.album_id.as_deref()),
        Some("MPREb_LOUF7ORWU3K")
    );
    assert_eq!(
        top.and_then(|t| t.artist_id.as_deref()),
        Some("UCRWV7T1N1UFFYsiiEAoUbFw")
    );
    assert_eq!(res.songs.len(), 1);
    assert_eq!(res.songs[0].id, "nK7NirDYMFI");
    assert_eq!(res.artists.len(), 1);
    assert_eq!(res.artists[0].name, "Mr. Big");
}

#[test]
fn artist_profile_parses_long_subscribers_monthly_and_album_column() {
    let payload = browse_sections_doc(
        &json!({
            "musicImmersiveHeaderRenderer": {
                "title": { "runs": [{ "text": "Akon" }] },
                "monthlyListenerCount": { "runs": [{ "text": "234M monthly audience" }] },
                "subscriptionButton": {
                    "subscribeButtonRenderer": {
                        "subscriberCountText": { "runs": [{ "text": "16.9M" }] },
                        "longSubscriberCountText": { "runs": [{ "text": "16.9M subscribers" }] }
                    }
                }
            }
        }),
        &json!([{
            "musicShelfRenderer": {
                "contents": [{
                    "musicResponsiveListItemRenderer": {
                        "playlistItemData": { "videoId": "Y943FiZ-Uqw" },
                        "flexColumns": [
                            flex_col(&json!([{ "text": "Chammak Challo" }])),
                            flex_col(&json!([{ "text": "Akon", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_AKON" } } }])),
                            flex_col(&json!([{ "text": "1.2B plays" }])),
                            flex_col(&json!([{ "text": "Ra-One", "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_oHjYV6kVmgr" } } }]))
                        ]
                    }
                }]
            }
        }]),
    );

    let profile = parse_artist_profile(&payload, "UC_AKON");
    assert_eq!(profile.subscribers.as_deref(), Some("16.9M subscribers"));
    assert_eq!(
        profile.monthly_listeners.as_deref(),
        Some("234M monthly audience")
    );
    assert_eq!(profile.top_songs.len(), 1);
    assert_eq!(
        profile.top_songs[0].play_count.as_deref(),
        Some("1.2B plays")
    );
    assert_eq!(profile.top_songs[0].album.as_deref(), Some("Ra-One"));
    assert_eq!(
        profile.top_songs[0].album_id.as_deref(),
        Some("MPREb_oHjYV6kVmgr")
    );
}

#[test]
fn global_charts_and_radio_extract_links_cleanly() {
    let charts = browse_sections_doc(
        &json!({}),
        &json!([
            {
                "musicCarouselShelfRenderer": {
                    "header": { "musicCarouselShelfBasicHeaderRenderer": { "title": { "runs": [{ "text": "Video charts" }] } } },
                    "contents": [{
                        "musicTwoRowItemRenderer": {
                            "title": { "runs": [{ "text": "Daily Top Music Videos - Global" }] },
                            "subtitle": { "runs": [{ "text": "Chart • YouTube Charts" }] },
                            "navigationEndpoint": { "browseEndpoint": { "browseId": "VLPL_GLOBAL_TOP" } }
                        }
                    }]
                }
            },
            {
                "musicCarouselShelfRenderer": {
                    "header": { "musicCarouselShelfBasicHeaderRenderer": { "title": { "runs": [{ "text": "Top artists" }] } } },
                    "contents": [{
                        "musicResponsiveListItemRenderer": {
                            "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_TOP_1" } },
                            "flexColumns": [
                                flex_col(&json!([{ "text": "Global Artist" }])),
                                flex_col(&json!([{ "text": "10M subscribers" }]))
                            ]
                        }
                    }]
                }
            }
        ]),
    );

    let (shelves, chart_id) = parse_global_charts_feed(&charts);
    assert_eq!(chart_id.as_deref(), Some("VLPL_GLOBAL_TOP"));
    assert_eq!(shelves.len(), 2);
    assert_eq!(shelves[0].title, "Global Charts");
    assert_eq!(shelves[1].title, "Global Top Artists");

    let radio = json!({
        "contents": {
            "singleColumnMusicWatchNextResultsRenderer": {
                "tabbedRenderer": {
                    "watchNextTabbedResultsRenderer": {
                        "tabs": [{ "tabRenderer": { "content": { "musicQueueRenderer": { "content": {
                            "playlistPanelRenderer": { "contents": [{
                                "playlistPanelVideoRenderer": {
                                    "videoId": "dN6JeV3jC8Y",
                                    "title": { "runs": [{ "text": "Be With You" }] },
                                    "lengthText": { "runs": [{ "text": "3:52" }] },
                                    "longBylineText": { "runs": [
                                        { "text": "Akon", "navigationEndpoint": { "browseEndpoint": { "browseId": "UC_AKON" } } },
                                        { "text": " • " },
                                        { "text": "Freedom", "navigationEndpoint": { "browseEndpoint": { "browseId": "MPREb_FREEDOM" } } }
                                    ] }
                                }
                            }] }
                        } } } } }]
                    }
                }
            }
        }
    });

    let radio_tracks = parse_radio_tracks(&radio);
    assert_eq!(radio_tracks.len(), 1);
    assert_eq!(radio_tracks[0].artist_id.as_deref(), Some("UC_AKON"));
    assert_eq!(radio_tracks[0].album_id.as_deref(), Some("MPREb_FREEDOM"));
}

#[test]
fn queue_edge_cases_and_gtx_translation_helpers() {
    let mut q = QueueManager::default();
    assert!(q.insert_next(make_track("1", "One")));
    assert_eq!(q.current().map(|t| t.id.as_str()), Some("1"));
    assert!(!q.push_back(make_track("2", "Two")));
    assert!(!q.push_back(make_track("3", "Three")));

    q.jump_to(1);
    q.clear_up_next();
    assert_eq!(q.tracks().len(), 2);
    assert_eq!(q.tracks()[0].id, "1");
    assert_eq!(q.tracks()[1].id, "2");

    assert!(q.remove_at(1));
    assert_eq!(q.current().map(|t| t.id.as_str()), Some("1"));

    assert_eq!(normalize_lang_code(None), DEFAULT_TRANSLATE_LANG);
    assert_eq!(normalize_lang_code(Some("  ")), "en");
    assert_eq!(normalize_lang_code(Some("id")), "id");
    assert_eq!(normalize_lang_code(Some("invalid/lang?")), "en");

    let gtx = json!([
        [["Baris satu\n", "Line one\n"], ["Baris dua", "Line two"]],
        null,
        "en"
    ]);
    assert_eq!(
        parse_gtx_response(&gtx),
        Some(("Baris satu\nBaris dua".to_string(), Some("en".to_string())))
    );

    let rich_suggest = json!({
        "contents": [{
            "searchSuggestionsSectionRenderer": {
                "contents": [
                    { "searchSuggestionRenderer": { "suggestion": { "runs": [{ "text": "be with you" }] } } },
                    { "searchSuggestionRenderer": { "suggestion": { "runs": [{ "text": "Be With You" }] } } },
                    { "musicResponsiveListItemRenderer": { "flexColumns": [
                        flex_col(&json!([{ "text": "Be with You" }])),
                        flex_col(&json!([{ "text": "Song • Enrique Iglesias • 96K plays" }]))
                    ] } }
                ]
            }
        }]
    });
    let suggs = parse_suggestions(&rich_suggest);
    assert_eq!(suggs.len(), 2);
    assert_eq!(suggs[0].query, "be with you");
    assert_eq!(suggs[1].query, "Be with You Enrique Iglesias");
}
