import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { SearchFilter } from "@/api/types";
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
import { SearchResultsSkeleton } from "@/components/primitives/Skeleton";
import { Spinner } from "@/components/primitives/Spinner";
import { SearchTopResult } from "@/components/search/SearchTopResult";
import { browseCache } from "@/lib/browse-cache";
import { useCachedQuery } from "@/lib/use-cached-query";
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

  const {
    data: results,
    setData: setResults,
    loading,
    showSkeleton,
    load: loadSearch,
  } = useCachedQuery({
    cacheKey: `search:${filter}:${query.trim().toLowerCase()}`,
    readCache: () => browseCache.getSearch(query, filter),
    writeCache: (res) => browseCache.setSearch(query, filter, res),
    fetcher: () => api.searchCatalog(query, filter),
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const moreSeqRef = useRef(0);

  useEffect(() => {
    void query;
    void filter;
    moreSeqRef.current += 1;
    setLoadingMore(false);
  }, [query, filter]);

  const handlePlaySong = useCallback(
    (idx: number) => {
      if (!results) return;
      void api.playTracks(results.songs, idx, false);
    },
    [results],
  );

  const handleLoadMore = async () => {
    if (!results?.continuation || loadingMore) return;
    const reqQuery = query;
    const reqFilter = filter;
    const seq = ++moreSeqRef.current;
    setLoadingMore(true);
    try {
      const next = await api.searchMore(reqQuery, reqFilter, results.continuation);
      if (seq !== moreSeqRef.current) return;
      setResults((prev) => {
        if (!prev || prev.query !== reqQuery || prev.filter !== reqFilter) {
          return prev;
        }
        const merged = {
          ...prev,
          songs: dedupeById([...prev.songs, ...next.songs], (t) => t.id),
          albums: dedupeById([...prev.albums, ...next.albums], (a) => a.browse_id),
          artists: dedupeById([...prev.artists, ...next.artists], (a) => a.browse_id),
          playlists: dedupeById([...prev.playlists, ...next.playlists], (p) => p.id),
          continuation: next.continuation,
        };
        browseCache.setSearch(reqQuery, reqFilter, merged);
        return merged;
      });
    } catch {
      if (seq === moreSeqRef.current) {
        pushToast("Failed to load more results", "error");
      }
    } finally {
      if (seq === moreSeqRef.current) {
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
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Button
              key={f.id}
              variant="pill"
              size="sm"
              active={filter === f.id}
              onClick={() => navigate({ page: "search", query, filter: f.id })}
            >
              {f.label}
            </Button>
          ))}
        </div>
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
        <div className="space-y-8">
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
                      onPlayTrack={handlePlaySong}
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
        </div>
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
