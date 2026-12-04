import type {
  AlbumDetail,
  ArtistProfile,
  HomeFeed,
  PlaylistDetail,
  SearchFilter,
  SearchResults,
} from "@/api/types";

interface CacheEntry<T> {
  data: T;
  at: number;
}

class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly maxEntries: number,
    private readonly ttlMs: number,
  ) {}

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() - entry.at > this.ttlMs) {
      this.store.delete(key);
      return null;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.data;
  }

  set(key: string, data: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) {
        this.store.delete(oldest);
      }
    }
    this.store.set(key, { data, at: Date.now() });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }
}

const HOME_TTL_MS = 120_000;
const DETAIL_TTL_MS = 180_000;
const SEARCH_TTL_MS = 120_000;

const homeStore = new BoundedTtlCache<HomeFeed>(1, HOME_TTL_MS);
const albumStore = new BoundedTtlCache<AlbumDetail>(24, DETAIL_TTL_MS);
const artistStore = new BoundedTtlCache<ArtistProfile>(24, DETAIL_TTL_MS);
const playlistStore = new BoundedTtlCache<PlaylistDetail>(24, DETAIL_TTL_MS);
const searchStore = new BoundedTtlCache<SearchResults>(32, SEARCH_TTL_MS);

export const browseCache = {
  getHome(): HomeFeed | null {
    const hit = homeStore.get("home");
    if (!hit || (hit.quick_picks.length === 0 && hit.shelves.length === 0)) return null;
    return hit;
  },
  setHome(feed: HomeFeed): void {
    if (feed.quick_picks.length > 0 || feed.shelves.length > 0) {
      homeStore.set("home", feed);
    }
  },
  getAlbum(browseId: string): AlbumDetail | null {
    return albumStore.get(browseId);
  },
  setAlbum(browseId: string, detail: AlbumDetail): void {
    if (detail.tracks.length > 0) albumStore.set(browseId, detail);
  },
  getArtist(browseId: string): ArtistProfile | null {
    return artistStore.get(browseId);
  },
  setArtist(browseId: string, profile: ArtistProfile): void {
    artistStore.set(browseId, profile);
  },
  getPlaylist(playlistId: string, isLocal: boolean): PlaylistDetail | null {
    return playlistStore.get(`${isLocal ? "local" : "remote"}:${playlistId}`);
  },
  setPlaylist(playlistId: string, isLocal: boolean, detail: PlaylistDetail): void {
    playlistStore.set(`${isLocal ? "local" : "remote"}:${playlistId}`, detail);
  },
  invalidatePlaylist(playlistId: string, isLocal: boolean): void {
    playlistStore.delete(`${isLocal ? "local" : "remote"}:${playlistId}`);
  },
  getSearch(query: string, filter: SearchFilter): SearchResults | null {
    return searchStore.get(`${filter}::${query.trim().toLowerCase()}`);
  },
  setSearch(query: string, filter: SearchFilter, results: SearchResults): void {
    searchStore.set(`${filter}::${query.trim().toLowerCase()}`, results);
  },
  clearAll(): void {
    homeStore.clear();
    albumStore.clear();
    artistStore.clear();
    playlistStore.clear();
    searchStore.clear();
  },
};
