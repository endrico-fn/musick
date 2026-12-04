use std::time::Duration;

use crate::cache::TtlLruCache;
use crate::domain::{
    AlbumDetail, ArtistProfile, HomeShelf, PlaylistDetail, PlaylistSummary, Track,
};

const MAX_ENTRIES: usize = 64;

#[derive(Clone)]
pub(crate) struct BrowseCache {
    albums: TtlLruCache<String, AlbumDetail>,
    playlists: TtlLruCache<String, PlaylistDetail>,
    artists: TtlLruCache<String, ArtistProfile>,
}

impl BrowseCache {
    pub(crate) fn new(ttl: Duration) -> Self {
        Self {
            albums: TtlLruCache::new(MAX_ENTRIES, ttl),
            playlists: TtlLruCache::new(MAX_ENTRIES, ttl),
            artists: TtlLruCache::new(MAX_ENTRIES, ttl),
        }
    }

    pub(crate) async fn get_album(&self, id: &str) -> Option<AlbumDetail> {
        self.albums.get(id).await
    }

    pub(crate) async fn put_album(&self, id: String, value: AlbumDetail) {
        self.albums.put(id, value).await;
    }

    pub(crate) async fn get_playlist(&self, id: &str) -> Option<PlaylistDetail> {
        self.playlists.get(id).await
    }

    pub(crate) async fn put_playlist(&self, id: String, value: PlaylistDetail) {
        self.playlists.put(id, value).await;
    }

    pub(crate) async fn get_artist(&self, id: &str) -> Option<ArtistProfile> {
        self.artists.get(id).await
    }

    pub(crate) async fn put_artist(&self, id: String, value: ArtistProfile) {
        self.artists.put(id, value).await;
    }

    pub(crate) async fn clear(&self) {
        self.albums.clear().await;
        self.playlists.clear().await;
        self.artists.clear().await;
    }
}

pub(crate) fn append_unique_tracks(target: &mut Vec<Track>, extra: Vec<Track>, limit: usize) {
    for track in extra {
        if target.len() >= limit {
            break;
        }
        if !target.iter().any(|existing| existing.id == track.id) {
            target.push(track);
        }
    }
}

pub(crate) fn merge_unique_shelves(groups: [Vec<HomeShelf>; 3], limit: usize) -> Vec<HomeShelf> {
    let mut out: Vec<HomeShelf> = Vec::new();
    for shelf in groups.into_iter().flatten() {
        if !out
            .iter()
            .any(|existing| existing.title.eq_ignore_ascii_case(&shelf.title))
        {
            out.push(shelf);
            if out.len() >= limit {
                break;
            }
        }
    }
    out
}

pub(crate) fn merge_interleaved_playlists(
    out: &mut Vec<PlaylistSummary>,
    featured: Vec<PlaylistSummary>,
    community: Vec<PlaylistSummary>,
) {
    let mut f_iter = featured.into_iter();
    let mut c_iter = community.into_iter();
    loop {
        let mut progressed = false;
        if let Some(item) = f_iter.next() {
            if !out.iter().any(|p| p.id == item.id) {
                out.push(item);
            }
            progressed = true;
        }
        if let Some(item) = c_iter.next() {
            if !out.iter().any(|p| p.id == item.id) {
                out.push(item);
            }
            progressed = true;
        }
        if !progressed {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use crate::domain::AlbumDetail;

    use super::BrowseCache;

    #[tokio::test]
    async fn browse_cache_hits_and_clears() {
        let cache = BrowseCache::new(Duration::from_secs(60));
        let detail = AlbumDetail {
            browse_id: "MPREb_test".to_string(),
            title: "Test Album".to_string(),
            artist: "Ashe".to_string(),
            artist_id: None,
            year: Some("2026".to_string()),
            album_type: Some("Album".to_string()),
            explicit: false,
            description: None,
            thumbnail_url: None,
            tracks: Vec::new(),
            other_versions: Vec::new(),
        };
        cache.put_album("MPREb_test".to_string(), detail).await;
        assert_eq!(
            cache.get_album("MPREb_test").await.map(|a| a.title),
            Some("Test Album".to_string())
        );
        cache.clear().await;
        assert!(cache.get_album("MPREb_test").await.is_none());
    }
}
