import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { SearchFilter, SearchResults } from "@/api/types";
import { AlbumCard } from "@/components/media/AlbumCard";
import { MediaCard } from "@/components/media/MediaCard";
import {
  EmptyState,
  MediaGrid,
  SectionHeader,
  TrackTableHeader,
} from "@/components/media/MediaSections";
import { RemotePlaylistCard } from "@/components/media/RemotePlaylistCard";
import { VirtualizedTrackList } from "@/components/media/VirtualizedTrackList";
import { Button } from "@/components/primitives/Button";
import { DataReveal } from "@/components/primitives/PageReveal";
import { SearchResultsSkeleton } from "@/components/primitives/Skeleton";
import { SlidingPillTabs } from "@/components/primitives/SlidingPillTabs";
import { Spinner } from "@/components/primitives/Spinner";
import { SearchTopResult } from "@/components/search/SearchTopResult";
import { browseCache } from "@/lib/browse-cache";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

const FILTERS: { id: SearchFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "songs", label: "Songs" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
  { id: "playlists", label: "Playlists" },
];

export function SearchPage({ query, filter }: { query: string; filter: SearchFilter }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const pushToast = useUiStore((s) => s.pushToast);

  const cached = browseCache.getSearch(query, filter);
  const wasCachedRef = useRef(Boolean(cached));
  const [results, setResults] = useState<SearchResults | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const showSkeleton = useDelayedFlag(loading, 110);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqSeqRef = useRef(0);

  const loadSearch = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoadingMore(false);
    const hit = browseCache.getSearch(query, filter);
    wasCachedRef.current = Boolean(hit);
    if (hit) {
      setResults(hit);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.searchCatalog(query, filter);
      if (seq === reqSeqRef.current) {
        browseCache.setSearch(query, filter, res);
        setResults(res);
      }
    } catch {
      if (seq === reqSeqRef.current) setResults(null);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [query, filter]);

  useEffect(() => {
    void loadSearch();
    return () => {
      reqSeqRef.current += 1;
    };
  }, [loadSearch]);

  const handleLoadMore = async () => {
    if (!results?.continuation || loadingMore) return;
    const reqQuery = query;
    const reqFilter = filter;
    const seq = reqSeqRef.current;
    setLoadingMore(true);
    try {
      const next = await api.searchMore(reqQuery, reqFilter, results.continuation);
      if (seq !== reqSeqRef.current) return;
      setResults((prev) => {
        if (!prev || prev.query !== reqQuery || prev.filter !== reqFilter) {
          return prev;
        }
        return {
          ...prev,
          songs: dedupeById([...prev.songs, ...next.songs], (t) => t.id),
          albums: dedupeById([...prev.albums, ...next.albums], (a) => a.browse_id),
          artists: dedupeById([...prev.artists, ...next.artists], (a) => a.browse_id),
          playlists: dedupeById([...prev.playlists, ...next.playlists], (p) => p.id),
          continuation: next.continuation,
        };
      });
    } catch {
      if (seq === reqSeqRef.current) {
        pushToast("Failed to load more results", "error");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setLoadingMore(false);
      }
    }
  };

  const isEmpty =
    results !== null &&
    !results.top_track &&
    !results.top_artist &&
    !results.top_album &&
    results.songs.length === 0 &&
    results.albums.length === 0 &&
    results.artists.length === 0 &&
    results.playlists.length === 0;

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <div className="space-y-0.5">
          <p className="kicker-label">Search Results</p>
          <h1 className="line-clamp-2 break-words text-display font-bold text-text-primary">
            “{query}”
          </h1>
        </div>
        <SlidingPillTabs
          items={FILTERS}
          value={filter}
          onChange={(nextFilter) => navigate({ page: "search", query, filter: nextFilter })}
          layoutId="search-filters"
          ariaLabel="Search result filters"
        />
      </div>

      {loading ? (
        showSkeleton ? (
          <SearchResultsSkeleton />
        ) : (
          <div className="min-h-64" />
        )
      ) : !results ? (
        <EmptyState
          title="Search Unavailable"
          description="Unable to reach catalog endpoint. Check your connection and try again."
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadSearch()}>
              Retry
            </Button>
          }
        />
      ) : isEmpty ? (
        <EmptyState
          title="No Results Found"
          description={`Nothing matched "${query}" in this filter. Try switching to All or refining your keywords.`}
        />
      ) : (
        <DataReveal key={`${query}-${filter}`} fadeIn={!wasCachedRef.current} className="space-y-8">
          <SearchTopResult results={results} />

          {results.songs.length > 0 ? (
            <section className="space-y-2.5">
              <SectionHeader title="Songs" subtitle={`${results.songs.length} results`} />
              {(() => {
                const hasAlbums = results.songs.some((t) => Boolean(t.album));
                const hasPlayCounts = results.songs.some((t) => Boolean(t.play_count));
                const hasDurations = results.songs.some((t) => t.duration_secs > 0);
                return (
                  <>
                    <TrackTableHeader
                      showAlbum={hasAlbums}
                      showPlayCount={hasPlayCounts}
                      showTime={hasDurations}
                    />
                    <VirtualizedTrackList
                      tracks={results.songs}
                      activeTrackId={activeTrackId}
                      keyPrefix="search-"
                      showAlbum={hasAlbums}
                      showPlayCount={hasPlayCounts}
                      showTime={hasDurations}
                      onPlayTrack={(idx) => void api.playTracks(results.songs, idx, false)}
                    />
                  </>
                );
              })()}
            </section>
          ) : null}

          {results.albums.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Albums" subtitle={`${results.albums.length} results`} />
              <MediaGrid>
                {results.albums.map((album) => (
                  <AlbumCard
                    key={album.browse_id}
                    album={album}
                    subtitle={[album.artist, album.year].filter(Boolean).join(" · ")}
                  />
                ))}
              </MediaGrid>
            </section>
          ) : null}

          {results.artists.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Artists" subtitle={`${results.artists.length} results`} />
              <MediaGrid>
                {results.artists.map((artist) => (
                  <MediaCard
                    key={artist.browse_id}
                    title={artist.name}
                    subtitle={artist.subscribers}
                    thumbnailUrl={artist.thumbnail_url}
                    circular
                    onClick={() => navigate({ page: "artist", browseId: artist.browse_id })}
                  />
                ))}
              </MediaGrid>
            </section>
          ) : null}

          {results.playlists.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Playlists" subtitle={`${results.playlists.length} results`} />
              <MediaGrid>
                {results.playlists.map((pl) => (
                  <RemotePlaylistCard key={pl.id} playlist={pl} subtitle={pl.author} />
                ))}
              </MediaGrid>
            </section>
          ) : null}

          {results.continuation ? (
            <div className="flex justify-center pt-2">
              <Button
                variant="secondary"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? (
                  <>
                    <Spinner size="sm" label="Loading more results" /> Loading…
                  </>
                ) : (
                  "Load More Results"
                )}
              </Button>
            </div>
          ) : null}
        </DataReveal>
      )}
    </div>
  );
}

function dedupeById<T>(items: T[], getId: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = getId(item);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
