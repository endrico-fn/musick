import { open } from "@tauri-apps/plugin-dialog";
import { Heart, Play, Plus, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { api } from "@/api/commands";
import { AlbumCard } from "@/components/media/AlbumCard";
import { LibraryDownloadsTab } from "@/components/media/LibraryDownloadsTab";
import { LocalPlaylistCard } from "@/components/media/LocalPlaylistCard";
import { MediaCard } from "@/components/media/MediaCard";
import { EmptyState, MediaGrid, TrackTableHeader } from "@/components/media/MediaSections";
import { VirtualizedTrackList } from "@/components/media/VirtualizedTrackList";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Input";
import { DataReveal } from "@/components/primitives/PageReveal";
import { SlidingPillTabs } from "@/components/primitives/SlidingPillTabs";
import { formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { type LibraryTab, useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

const LIBRARY_TABS: { id: LibraryTab; label: string }[] = [
  { id: "playlists", label: "Playlists" },
  { id: "downloads", label: "Downloads" },
  { id: "albums", label: "Saved Albums" },
  { id: "artists", label: "Artists" },
  { id: "history", label: "History" },
];

export function LibraryPage({ tab }: { tab: LibraryTab }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const likedTracks = useLibraryStore((s) => s.likedTracks);
  const playlists = useLibraryStore((s) => s.playlists);
  const savedAlbums = useLibraryStore((s) => s.savedAlbums);
  const followedArtists = useLibraryStore((s) => s.followedArtists);
  const history = useLibraryStore((s) => s.history);
  const downloads = useDownloadsStore((s) => s.items);
  const refresh = useLibraryStore((s) => s.refresh);
  const openCreatePlaylist = useUiStore((s) => s.openCreatePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const [filterText, setFilterText] = useState("");
  const q = filterText.trim().toLowerCase();

  useEffect(() => {
    void activeTrackId;
    if (tab === "history") {
      void refresh();
    }
  }, [tab, activeTrackId, refresh]);

  const filteredHistory = useMemo(
    () =>
      q
        ? history.filter(
            (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q),
          )
        : history,
    [history, q],
  );
  const filteredPlaylists = useMemo(
    () => (q ? playlists.filter((p) => p.name.toLowerCase().includes(q)) : playlists),
    [playlists, q],
  );
  const filteredAlbums = useMemo(
    () =>
      q
        ? savedAlbums.filter(
            (a) => a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q),
          )
        : savedAlbums,
    [savedAlbums, q],
  );
  const filteredArtists = useMemo(
    () => (q ? followedArtists.filter((a) => a.name.toLowerCase().includes(q)) : followedArtists),
    [followedArtists, q],
  );

  const handleImportM3u8 = async () => {
    try {
      const picked = await open({
        multiple: false,
        filters: [{ name: "M3U8 Playlist", extensions: ["m3u8", "m3u"] }],
      });
      if (typeof picked !== "string") return;
      const pid = await api.importPlaylistM3u8(picked);
      await refresh();
      pushToast("Imported M3U8 playlist", "success");
      navigate({ page: "playlist", playlistId: `local:${pid}`, isLocal: true });
    } catch {
      pushToast("Failed to import M3U8 playlist", "error");
    }
  };

  const tabCounts: Record<LibraryTab, number> = {
    playlists: playlists.length,
    downloads: downloads.length,
    albums: savedAlbums.length,
    artists: followedArtists.length,
    history: history.length,
  };

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="kicker-label">Your Collection</p>
          <h1 className="text-display font-bold text-text-primary">Library</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => void handleImportM3u8()}>
            <Upload className="h-3.5 w-3.5" strokeWidth={1.6} /> Import M3U8
          </Button>
          <Button variant="primary" onClick={() => openCreatePlaylist([])}>
            <Plus className="h-3.5 w-3.5" strokeWidth={1.6} /> New Playlist
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SlidingPillTabs
          items={LIBRARY_TABS.map((t) => ({ id: t.id, label: t.label, count: tabCounts[t.id] }))}
          value={tab}
          onChange={(nextTab) => navigate({ page: "library", tab: nextTab })}
          layoutId="library-tabs"
          ariaLabel="Library sections"
        />
        <div className="w-56">
          <Input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter library…"
            aria-label="Filter library items"
          />
        </div>
      </div>

      <DataReveal key={tab}>
          {tab === "playlists" ? (
            <div className="space-y-5">
            {!q ? (
              <div className="group flex items-center justify-between gap-4 rounded-xl border border-border-subtle/80 bg-bg-surface/65 p-4 transition-colors duration-fast hover:border-border-strong hover:bg-bg-elevated/80">
                <button
                  type="button"
                  onClick={() => navigate({ page: "liked" })}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 text-left"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border-strong/70 bg-bg-elevated text-text-primary">
                    <Heart className="h-5 w-5 fill-current" strokeWidth={1.6} />
                  </span>
                  <span className="min-w-0 space-y-0.5">
                    <span className="block truncate text-section font-semibold text-text-primary">
                      Liked Songs
                    </span>
                    <span className="block font-mono text-meta text-text-muted">
                      {formatTrackCount(likedTracks.length)} saved
                    </span>
                  </span>
                </button>
                {likedTracks.length > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void api.playTracks(likedTracks, 0, false, "Liked Songs")}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
                  </Button>
                ) : null}
              </div>
            ) : null}

            {filteredPlaylists.length === 0 ? (
              <EmptyState
                title={q ? "No Matching Playlists" : "No Playlists Yet"}
                description={
                  q
                    ? `No playlists match "${filterText.trim()}".`
                    : "Create a playlist or import an M3U8 file to organize your music."
                }
              />
            ) : (
              <MediaGrid>
                {filteredPlaylists.map((pl) => (
                  <LocalPlaylistCard key={pl.id} playlist={pl} />
                ))}
              </MediaGrid>
            )}
          </div>
        ) : null}

        {tab === "downloads" ? (
          <LibraryDownloadsTab
            downloads={downloads}
            filterQuery={filterText}
            activeTrackId={activeTrackId}
          />
        ) : null}

        {tab === "albums" ? (
          filteredAlbums.length === 0 ? (
            <EmptyState
              title={q ? "No Matching Albums" : "No Saved Albums"}
              description={
                q
                  ? `No saved albums match "${filterText.trim()}".`
                  : "Bookmark albums from search results or album pages."
              }
            />
          ) : (
            <MediaGrid>
              {filteredAlbums.map((al) => (
                <AlbumCard key={al.browse_id} album={al} />
              ))}
            </MediaGrid>
          )
        ) : null}

        {tab === "artists" ? (
          filteredArtists.length === 0 ? (
            <EmptyState
              title={q ? "No Matching Artists" : "No Followed Artists"}
              description={
                q
                  ? `No followed artists match "${filterText.trim()}".`
                  : "Follow artists on their profile pages for quick access."
              }
            />
          ) : (
            <MediaGrid>
              {filteredArtists.map((ar) => (
                <MediaCard
                  key={ar.browse_id}
                  title={ar.name}
                  subtitle={ar.subscribers}
                  thumbnailUrl={ar.thumbnail_url}
                  circular
                  onClick={() => navigate({ page: "artist", browseId: ar.browse_id })}
                />
              ))}
            </MediaGrid>
          )
        ) : null}

        {tab === "history" ? (
          filteredHistory.length === 0 ? (
            <EmptyState
              title={q ? "No Matching History" : "No Playback History"}
              description={
                q
                  ? `No recently played tracks match "${filterText.trim()}".`
                  : "Tracks you play appear here in chronological order."
              }
            />
          ) : (
            <div className="space-y-2">
              <TrackTableHeader />
              <VirtualizedTrackList
                tracks={filteredHistory}
                activeTrackId={activeTrackId}
                keyPrefix="hist-"
                onPlayTrack={(idx) => void api.playTracks(filteredHistory, idx, false, "History")}
              />
            </div>
          )
        ) : null}
      </DataReveal>
    </div>
  );
}
