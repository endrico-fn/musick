import { open } from "@tauri-apps/plugin-dialog";
import { Play, Plus, Shuffle, Upload } from "lucide-react";
import { useMemo, useState } from "react";

import { api } from "@/api/commands";
import { MediaCard } from "@/components/media/MediaCard";
import { EmptyState, MediaGrid, TrackTableHeader } from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Input";
import { formatTrackCount } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { type LibraryTab, useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

const LIBRARY_TABS: { id: LibraryTab; label: string }[] = [
  { id: "liked", label: "Liked Songs" },
  { id: "playlists", label: "Playlists" },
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
  const refresh = useLibraryStore((s) => s.refresh);
  const openCreatePlaylist = useUiStore((s) => s.openCreatePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const [filterText, setFilterText] = useState("");
  const q = filterText.trim().toLowerCase();

  const filteredLiked = useMemo(
    () =>
      q
        ? likedTracks.filter(
            (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q),
          )
        : likedTracks,
    [likedTracks, q],
  );

  const filteredHistory = useMemo(
    () =>
      q
        ? history.filter(
            (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q),
          )
        : history,
    [history, q],
  );

  const handleImportM3u8 = async () => {
    const picked = await open({
      multiple: false,
      filters: [{ name: "M3U8 Playlist", extensions: ["m3u8", "m3u"] }],
    });
    if (typeof picked !== "string") return;
    const pid = await api.importPlaylistM3u8(picked);
    await refresh();
    pushToast("Imported M3U8 playlist", "success");
    navigate({ page: "playlist", playlistId: `local:${pid}`, isLocal: true });
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="kicker-label">Local SQLite Library · Zero Account Required</p>
          <h1 className="text-display font-semibold text-text-primary">Library</h1>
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
        <div className="flex flex-wrap gap-1.5">
          {LIBRARY_TABS.map((t) => (
            <Button
              key={t.id}
              variant="pill"
              size="sm"
              active={tab === t.id}
              onClick={() => navigate({ page: "library", tab: t.id })}
            >
              {t.label}
            </Button>
          ))}
        </div>
        <div className="w-56">
          <Input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter library…"
            aria-label="Filter library items"
          />
        </div>
      </div>

      {tab === "liked" ? (
        filteredLiked.length === 0 ? (
          <EmptyState
            title="No Liked Songs"
            description="Click the heart icon on any track to keep it saved locally."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                onClick={() => void api.playTracks(filteredLiked, 0, false)}
              >
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play All
              </Button>
              <Button
                variant="secondary"
                onClick={() => void api.playTracks(filteredLiked, 0, true)}
              >
                <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
              </Button>
            </div>
            <TrackTableHeader />
            <div className="space-y-0.5">
              {filteredLiked.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  isPlaying={activeTrackId === track.id}
                  onPlay={() => void api.playTracks(filteredLiked, idx, false)}
                />
              ))}
            </div>
          </div>
        )
      ) : null}

      {tab === "playlists" ? (
        playlists.length === 0 ? (
          <EmptyState
            title="No Local Playlists"
            description="Create a playlist or import an M3U8 file to organize tracks locally."
          />
        ) : (
          <MediaGrid>
            {playlists
              .filter((p) => !q || p.name.toLowerCase().includes(q))
              .map((pl) => (
                <MediaCard
                  key={pl.id}
                  title={pl.name}
                  subtitle={formatTrackCount(pl.track_count)}
                  thumbnailUrl={pl.cover_url}
                  onClick={() =>
                    navigate({ page: "playlist", playlistId: `local:${pl.id}`, isLocal: true })
                  }
                />
              ))}
          </MediaGrid>
        )
      ) : null}

      {tab === "albums" ? (
        savedAlbums.length === 0 ? (
          <EmptyState
            title="No Saved Albums"
            description="Bookmark albums from search results or album pages."
          />
        ) : (
          <MediaGrid>
            {savedAlbums
              .filter(
                (a) =>
                  !q || a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q),
              )
              .map((al) => (
                <MediaCard
                  key={al.browse_id}
                  title={al.title}
                  subtitle={al.artist}
                  thumbnailUrl={al.thumbnail_url}
                  onClick={() => navigate({ page: "album", browseId: al.browse_id })}
                />
              ))}
          </MediaGrid>
        )
      ) : null}

      {tab === "artists" ? (
        followedArtists.length === 0 ? (
          <EmptyState
            title="No Followed Artists"
            description="Follow artists on their profile pages for quick access."
          />
        ) : (
          <MediaGrid>
            {followedArtists
              .filter((a) => !q || a.name.toLowerCase().includes(q))
              .map((ar) => (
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
            title="No Playback History"
            description="Tracks you play are recorded locally in chronological order."
          />
        ) : (
          <div className="space-y-2">
            <TrackTableHeader />
            <div className="space-y-0.5">
              {filteredHistory.map((track, idx) => (
                <TrackRow
                  key={`hist-${track.id}`}
                  track={track}
                  index={idx}
                  isPlaying={activeTrackId === track.id}
                  onPlay={() => void api.playTracks(filteredHistory, idx, false)}
                />
              ))}
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}
