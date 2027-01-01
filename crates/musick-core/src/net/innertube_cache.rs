use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::cache::TtlLruCache;
use crate::domain::{
    AlbumDetail, ArtistProfile, HomeFeed, HomeShelf, PlaylistDetail, PlaylistSummary, Track,
    TrackLinks,
};
use crate::storage::DiskCache;

const MAX_ENTRIES: usize = 64;
const MAX_LINKS_ENTRIES: usize = 256;
const HOME_DISK_TTL: Duration = Duration::from_secs(1800);
const BROWSE_DISK_TTL: Duration = Duration::from_hours(6);
const LINKS_CACHE_TTL: Duration = Duration::from_secs(1800);
const LINKS_DISK_TTL: Duration = Duration::from_hours(24);

#[derive(Clone)]
pub(crate) struct BrowseCache {
    home: TtlLruCache<String, HomeFeed>,
    albums: TtlLruCache<String, AlbumDetail>,
    playlists: TtlLruCache<String, PlaylistDetail>,
    artists: TtlLruCache<String, ArtistProfile>,
    links: TtlLruCache<String, TrackLinks>,
    disk: Option<DiskCache>,
}

impl BrowseCache {
    pub(crate) fn with_disk(ttl: Duration, disk: Option<DiskCache>) -> Self {
        Self {
            home: TtlLruCache::new(8, ttl),
            albums: TtlLruCache::new(MAX_ENTRIES, ttl),
            playlists: TtlLruCache::new(MAX_ENTRIES, ttl),
            artists: TtlLruCache::new(MAX_ENTRIES, ttl),
            links: TtlLruCache::new(MAX_LINKS_ENTRIES, LINKS_CACHE_TTL),
            disk,
        }
    }

    pub(crate) async fn get_home(&self, region: &str) -> Option<HomeFeed> {
        self.get_tiered(&self.home, "home", region).await
    }

    pub(crate) async fn put_home(&self, region: String, value: HomeFeed) {
        self.put_tiered(&self.home, "home", region, value, HOME_DISK_TTL)
            .await;
    }

    pub(crate) async fn get_album(&self, id: &str) -> Option<AlbumDetail> {
        self.get_tiered(&self.albums, "album", id).await
    }

    pub(crate) async fn put_album(&self, id: String, value: AlbumDetail) {
        self.put_tiered(&self.albums, "album", id, value, BROWSE_DISK_TTL)
            .await;
    }

    pub(crate) async fn get_playlist(&self, id: &str) -> Option<PlaylistDetail> {
        self.get_tiered(&self.playlists, "playlist", id).await
    }

    pub(crate) async fn put_playlist(&self, id: String, value: PlaylistDetail) {
        self.put_tiered(&self.playlists, "playlist", id, value, BROWSE_DISK_TTL)
            .await;
    }

    pub(crate) async fn get_artist(&self, id: &str) -> Option<ArtistProfile> {
        self.get_tiered(&self.artists, "artist", id).await
    }

    pub(crate) async fn put_artist(&self, id: String, value: ArtistProfile) {
        self.put_tiered(&self.artists, "artist", id, value, BROWSE_DISK_TTL)
            .await;
    }

    pub(crate) async fn get_links(&self, track_id: &str) -> Option<TrackLinks> {
        self.get_tiered(&self.links, "links", track_id).await
    }

    pub(crate) async fn put_links(&self, track_id: String, value: TrackLinks) {
        self.put_tiered(&self.links, "links", track_id, value, LINKS_DISK_TTL)
            .await;
    }

    pub(crate) fn prune_disk(&self) {
        if let Some(ref disk) = self.disk {
            disk.prune();
        }
    }

    pub(crate) async fn clear(&self) {
        self.home.clear().await;
        self.albums.clear().await;
        self.playlists.clear().await;
        self.artists.clear().await;
        self.links.clear().await;
        if let Some(disk) = self.disk.clone() {
            let _ = tokio::task::spawn_blocking(move || disk.clear()).await;
        }
    }

    async fn get_tiered<T>(
        &self,
        mem: &TtlLruCache<String, T>,
        namespace: &'static str,
        key: &str,
    ) -> Option<T>
    where
        T: Clone + DeserializeOwned + Send + 'static,
    {
        if let Some(hit) = mem.get(key).await {
            return Some(hit);
        }
        let disk = self.disk.as_ref()?.clone();
        let key_owned = key.to_string();
        let disk_hit = tokio::task::spawn_blocking(move || disk.get::<T>(namespace, &key_owned))
            .await
            .ok()
            .flatten()?;
        mem.put(key.to_string(), disk_hit.clone()).await;
        Some(disk_hit)
    }

    async fn put_tiered<T>(
        &self,
        mem: &TtlLruCache<String, T>,
        namespace: &'static str,
        key: String,
        value: T,
        disk_ttl: Duration,
    ) where
        T: Clone + Serialize + Send + Sync + 'static,
    {
        mem.put(key.clone(), value.clone()).await;
        if let Some(disk) = self.disk.clone() {
            tokio::task::spawn_blocking(move || disk.put(namespace, &key, disk_ttl, &value));
        }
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
        let cache = BrowseCache::with_disk(Duration::from_secs(60), None);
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
