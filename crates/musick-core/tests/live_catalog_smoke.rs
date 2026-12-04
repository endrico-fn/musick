use musick_core::domain::{AudioQuality, SearchFilter};
use musick_core::net::{
    InnerTubeClient, LyricsClient, LyricsTranslator, NetClient, StreamResolver,
};
use musick_core::storage::AppPaths;

async fn verify_artist(
    client: &InnerTubeClient,
    query: &str,
    min_albums: usize,
    min_singles: usize,
) -> Result<musick_core::domain::ArtistProfile, Box<dyn std::error::Error>> {
    let search = client.search(query, SearchFilter::Artists).await?;
    let id = search
        .artists
        .first()
        .or(search.top_artist.as_ref())
        .map(|a| a.browse_id.clone())
        .ok_or_else(|| format!("Artist not found for {query}"))?;
    let profile = client.get_artist(&id).await?;
    println!(
        "ARTIST [{query}]: name={} songs={} albums={} singles={} videos={} live={} feat_al={} feat_pl={} artist_pl={} views={:?}",
        profile.name,
        profile.top_songs.len(),
        profile.albums.len(),
        profile.singles.len(),
        profile.videos.len(),
        profile.live_performances.len(),
        profile.featured_albums.len(),
        profile.featured_playlists.len(),
        profile.artist_playlists.len(),
        profile.total_views
    );
    assert!(
        profile.albums.len() >= min_albums,
        "incomplete albums for {query}"
    );
    assert!(
        profile.singles.len() >= min_singles,
        "incomplete singles for {query}"
    );
    assert!(
        profile.top_songs.len() >= 15,
        "incomplete top songs for {query}"
    );
    Ok(profile)
}

#[tokio::test]
#[ignore = "live network smoke test against InnerTube, LRCLIB, and Google Translate"]
async fn live_verify_beatles_ariana_audio_and_lyrics() -> Result<(), Box<dyn std::error::Error>> {
    let net = NetClient::new()?;
    let client = InnerTubeClient::new(net.clone());

    let home = client.get_home_feed(true, "US").await?;
    println!(
        "HOME FEED: quick_picks={} shelves={} mood_chips={} moods={}",
        home.quick_picks.len(),
        home.shelves.len(),
        home.mood_chips.len(),
        home.moods.len()
    );
    assert!(!home.quick_picks.is_empty(), "empty global top tracks");
    assert!(!home.shelves.is_empty(), "empty discover shelves");

    let beatles = verify_artist(&client, "The Beatles", 20, 0).await?;
    let ariana = verify_artist(&client, "Ariana Grande", 10, 15).await?;

    if let Some(first_album) = ariana.albums.first() {
        let album = client.get_album(&first_album.browse_id).await?;
        println!(
            "ALBUM: title={} type={:?} explicit={} tracks={} other_versions={}",
            album.title,
            album.album_type,
            album.explicit,
            album.tracks.len(),
            album.other_versions.len()
        );
        assert_ne!(album.tracks.len(), 0);
    }

    let pl_search = client
        .search("The Beatles", SearchFilter::Playlists)
        .await?;
    println!(
        "PLAYLIST SEARCH (The Beatles): count={} first_author={:?}",
        pl_search.playlists.len(),
        pl_search
            .playlists
            .first()
            .and_then(|p| p.author.as_deref())
    );
    assert_ne!(pl_search.playlists.len(), 0);

    let song = ariana
        .top_songs
        .first()
        .or_else(|| beatles.top_songs.first())
        .ok_or("No top song found")?;

    let paths = AppPaths::resolve();
    let resolver = StreamResolver::new(net.clone(), &paths, None);
    let stream = resolver.resolve(&song.id, AudioQuality::Best).await?;
    let probe_ok = net.probe_stream_open(&stream.url, None).await;
    println!(
        "AUDIO STREAM: track={} codec={:?} bitrate={:?} sr={:?} probe_ok={} url_host={}",
        song.title,
        stream.codec,
        stream.bitrate_kbps,
        stream.sample_rate_hz,
        probe_ok,
        stream.url.split('/').nth(2).unwrap_or("?")
    );
    assert_ne!(stream.url, "");
    assert!(probe_ok, "resolved audio stream failed un-ranged GET probe");

    let lyrics_client = LyricsClient::new(net.clone(), client);
    let lyrics = lyrics_client.fetch(song).await?;
    println!(
        "LYRICS: found={} source={:?} synced={} plain={}",
        lyrics.is_some(),
        lyrics.as_ref().map(|l| l.source.as_str()),
        lyrics.as_ref().map_or(0, |l| l.synced.len()),
        lyrics.as_ref().is_some_and(|l| l.plain.is_some())
    );
    if let Some(ref lyr) = lyrics
        && !lyr.synced.is_empty()
    {
        let translator = LyricsTranslator::new(net);
        let tr = translator.translate(lyr, Some("id")).await?;
        println!(
            "TRANSLATE: detected={:?} synced_lines={}/{}",
            tr.detected_source_lang,
            tr.synced_lines.len(),
            lyr.synced.len()
        );
        assert_eq!(tr.synced_lines.len(), lyr.synced.len());
    }

    Ok(())
}
