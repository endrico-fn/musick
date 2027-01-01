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

export class BoundedTtlCache<T> {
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

export class BoundedSet {
  private readonly items = new Set<string>();

  constructor(private readonly maxEntries: number) {}

  has(key: string): boolean {
    return this.items.has(key);
  }

  add(key: string): void {
    if (this.items.has(key)) {
      this.items.delete(key);
    } else if (this.items.size >= this.maxEntries) {
      const oldest = this.items.values().next().value;
      if (oldest !== undefined) {
        this.items.delete(oldest);
      }
    }
    this.items.add(key);
  }

  clear(): void {
    this.items.clear();
  }
}

const inFlightRequests = new Map<string, Promise<unknown>>();

export function dedupeInFlight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const req = fetcher().finally(() => {
    if (inFlightRequests.get(key) === req) {
      inFlightRequests.delete(key);
    }
  });
  inFlightRequests.set(key, req);
  return req;
}

const HOME_TTL_MS = 120_000;
const DETAIL_TTL_MS = 180_000;
const SEARCH_TTL_MS = 120_000;

const homeStore = new BoundedTtlCache<HomeFeed>(4, HOME_TTL_MS);
const albumStore = new BoundedTtlCache<AlbumDetail>(32, DETAIL_TTL_MS);
const artistStore = new BoundedTtlCache<ArtistProfile>(32, DETAIL_TTL_MS);
const playlistStore = new BoundedTtlCache<PlaylistDetail>(32, DETAIL_TTL_MS);
const searchStore = new BoundedTtlCache<SearchResults>(32, SEARCH_TTL_MS);

function normalizeRegion(region = "US"): string {
  return region.trim().toUpperCase() || "US";
}

function searchKey(query: string, filter: SearchFilter): string {
  return `${filter}::${query.trim().toLowerCase()}`;
}

export const browseCache = {
  getHome(region = "US"): HomeFeed | null {
    const hit = homeStore.get(normalizeRegion(region));
    if (!hit || (hit.quick_picks.length === 0 && hit.shelves.length === 0)) return null;
    return hit;
  },
  setHome(feed: HomeFeed, region = "US"): void {
    if (feed.quick_picks.length > 0 || feed.shelves.length > 0) {
      homeStore.set(normalizeRegion(region), feed);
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
    return searchStore.get(searchKey(query, filter));
  },
  setSearch(query: string, filter: SearchFilter, results: SearchResults): void {
    searchStore.set(searchKey(query, filter), results);
  },
  clearAll(): void {
    homeStore.clear();
    albumStore.clear();
    artistStore.clear();
    playlistStore.clear();
    searchStore.clear();
    inFlightRequests.clear();
  },
};
