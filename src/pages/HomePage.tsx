import { Globe, Play, RefreshCw, Shuffle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { HomeFeed, HomeShelfItem } from "@/api/types";
import { AlbumCard } from "@/components/media/AlbumCard";
import { HomeQuickResume } from "@/components/media/HomeQuickResume";
import { HomeTrendingGrid } from "@/components/media/HomeTrendingGrid";
import { LocalPlaylistCard } from "@/components/media/LocalPlaylistCard";
import { MediaCard } from "@/components/media/MediaCard";
import { EmptyState, MediaShelf, SectionHeader } from "@/components/media/MediaSections";
import { RemotePlaylistCard } from "@/components/media/RemotePlaylistCard";
import { Button } from "@/components/primitives/Button";
import { DataReveal } from "@/components/primitives/PageReveal";
import { HomeFeedSkeleton } from "@/components/primitives/Skeleton";
import { browseCache } from "@/lib/browse-cache";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { useLibraryStore } from "@/stores/library";
import { type Route, useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

export function clearHomeFeedCache(): void {
  browseCache.clearAll();
}

function renderShelfItem(item: HomeShelfItem, navigate: (r: Route) => void) {
  if (item.kind === "album") {
    return <AlbumCard key={`al-${item.data.browse_id}`} album={item.data} />;
  }
  if (item.kind === "playlist") {
    return <RemotePlaylistCard key={`pl-${item.data.id}`} playlist={item.data} />;
  }
  if (item.kind === "artist") {
    return (
      <MediaCard
        key={`ar-${item.data.browse_id}`}
        title={item.data.name}
        subtitle={item.data.subscribers}
        thumbnailUrl={item.data.thumbnail_url}
        circular
        onClick={() => navigate({ page: "artist", browseId: item.data.browse_id })}
      />
    );
  }
  return (
    <MediaCard
      key={`tr-${item.data.id}`}
      title={item.data.title}
      subtitle={item.data.artist}
      thumbnailUrl={item.data.thumbnail_url}
      onClick={() => void api.playTrack(item.data)}
      onQuickPlay={() => void api.playTrack(item.data)}
    />
  );
}

export function HomePage() {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const history = useLibraryStore((s) => s.history);
  const playlists = useLibraryStore((s) => s.playlists);
  const catalogRegion = useSettingsStore((s) => s.config.catalog_region || "US");
  const pushToast = useUiStore((s) => s.pushToast);

  const initialCache = browseCache.getHome();
  const hadInitialCacheRef = useRef(Boolean(initialCache));
  const [feed, setFeed] = useState<HomeFeed | null>(initialCache);
  const [loading, setLoading] = useState(!initialCache);
  const showSkeleton = useDelayedFlag(loading && !feed, 110);
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadFeed = useCallback(
    async (forceRefresh = false) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      try {
        const data = await api.getHomeFeed(forceRefresh);
        if (!mountedRef.current || seq !== reqSeqRef.current) return;
        browseCache.setHome(data);
        setFeed(data);
        if (forceRefresh) pushToast("Refreshed global charts & releases");
      } catch {
        if (!mountedRef.current || seq !== reqSeqRef.current) return;
        setFeed((prev) => prev ?? { quick_picks: [], shelves: [], mood_chips: [], moods: [] });
        pushToast("Unable to load global feed", "error");
      } finally {
        if (mountedRef.current && seq === reqSeqRef.current) setLoading(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    void catalogRegion;
    if (!browseCache.getHome()) void loadFeed(false);
  }, [loadFeed, catalogRegion]);

  const topTracks = feed?.quick_picks ?? [];
  const trendingTracks = topTracks.slice(0, 12);
  const moodChips = feed?.mood_chips ?? [];
  const moods = feed?.moods ?? [];
  const recentTracks = history.slice(0, 4);

  return (
    <div className="min-w-0 space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      {/* Masthead + Quick Mood Strip */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle/60 pb-4">
          <div className="space-y-1">
            <p className="kicker-label flex items-center gap-1.5">
              <Globe className="h-3 w-3 text-text-secondary" strokeWidth={1.6} />
              {catalogRegion === "ZZ" ? "Global Index" : `${catalogRegion} Catalog`} · Live Charts
            </p>
            <h1 className="text-display font-bold text-text-primary">Discover</h1>
          </div>

          <div className="flex items-center gap-2">
            {topTracks.length > 0 ? (
              <>
                <Button
                  variant="primary"
                  onClick={() => void api.playTracks(topTracks, 0, false, "Top Charts")}
                >
                  <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play Global
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => void api.playTracks(topTracks, 0, true, "Top Charts")}
                >
                  <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
                </Button>
              </>
            ) : null}
            <Button
              variant="secondary"
              size="icon"
              disabled={loading}
              onClick={() => void loadFeed(true)}
              aria-label="Refresh global feed"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                strokeWidth={1.6}
              />
            </Button>
          </div>
        </div>

        {moodChips.length > 0 ? (
          <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto">
            {moodChips.map((chip) => (
              <button
                key={chip.title}
                type="button"
                onClick={() => navigate({ page: "search", query: chip.query, filter: "playlists" })}
                className="shrink-0 cursor-pointer rounded-sm border border-border-subtle bg-bg-surface px-2.5 py-1 font-mono text-meta text-text-secondary transition-[color,background-color,border-color,transform] duration-fast ease-utilitarian hover:border-border-strong hover:bg-bg-active hover:text-text-primary active:scale-[0.97]"
              >
                {chip.title}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Compact Full-Width Recently Played Strip (Single Row on Desktop) */}
      {recentTracks.length > 0 ? (
        <section className="min-w-0 space-y-3">
          <SectionHeader
            title="Recently Played"
            action={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate({ page: "library", tab: "history" })}
              >
                View All
              </Button>
            }
          />
          <HomeQuickResume
            tracks={recentTracks}
            activeTrackId={activeTrackId}
            onPlayTrack={(idx) =>
              void api.playTracks(history.slice(0, 20), idx, false, "Recently Played")
            }
          />
        </section>
      ) : null}

      {/* Full-Width Global Top Tracks Ledger */}
      <section className="min-w-0 space-y-3">
        <SectionHeader
          title={catalogRegion === "ZZ" ? "Global Top Tracks" : `Top Tracks (${catalogRegion})`}
          subtitle="Live chart rankings — change region in Settings"
        />
        {loading && !feed ? (
          showSkeleton ? (
            <HomeFeedSkeleton />
          ) : (
            <div className="min-h-64" />
          )
        ) : trendingTracks.length > 0 ? (
          <DataReveal fadeIn={!hadInitialCacheRef.current}>
            <HomeTrendingGrid
              tracks={trendingTracks}
              activeTrackId={activeTrackId}
              onPlayTrack={(idx) => void api.playTracks(topTracks, idx, false, "Top Charts")}
            />
          </DataReveal>
        ) : (
          <EmptyState
            title="Global Feed Unavailable"
            description="Press Ctrl+K or / to search any song, album, artist, or playlist."
            action={
              <Button variant="secondary" size="sm" onClick={() => void loadFeed(true)}>
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} /> Retry
              </Button>
            }
          />
        )}
      </section>

      {/* Curated Release & Chart Shelves */}
      {feed?.shelves.map((shelf) => (
        <MediaShelf key={shelf.title} title={shelf.title} subtitle={shelf.subtitle ?? undefined}>
          {shelf.items.map((item) => renderShelfItem(item, navigate))}
        </MediaShelf>
      ))}

      {/* Local Playlists */}
      {playlists.length > 0 ? (
        <div className="border-t border-border-subtle/70 pt-6">
          <MediaShelf title="Your Playlists">
            {playlists.map((pl) => (
              <LocalPlaylistCard key={pl.id} playlist={pl} />
            ))}
          </MediaShelf>
        </div>
      ) : null}

      {/* Full-Width Bottom Moods & Genres Index */}
      {moods.length > 0 ? (
        <section className="min-w-0 space-y-3 border-t border-border-subtle/60 pt-6">
          <SectionHeader title="Moods & Genres" subtitle="Explore global soundscapes" />
          <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4 @5xl:grid-cols-6">
            {moods.map((mood) => (
              <button
                key={mood.title}
                type="button"
                onClick={() => navigate({ page: "search", query: mood.query, filter: "playlists" })}
                className="group relative flex h-10 cursor-pointer items-center overflow-hidden rounded-sm border border-border-subtle/80 bg-bg-surface px-3 text-left text-meta font-medium text-text-secondary transition-[color,background-color,border-color,transform] duration-fast ease-utilitarian hover:border-border-strong hover:bg-bg-active hover:text-text-primary active:scale-[0.98]"
              >
                <span className="absolute top-0 bottom-0 left-0 w-0.5 bg-text-muted/45 transition-colors duration-fast group-hover:bg-accent" />
                <span className="truncate pl-1">{mood.title}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
