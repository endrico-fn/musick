import { save } from "@tauri-apps/plugin-dialog";
import { Download, Loader2, Pencil, Play, Shuffle, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "@/api/commands";
import type { PlaylistDetail } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { EmptyState, TrackTableHeader } from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Input";
import { formatSeconds, formatTrackCount } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function PlaylistPage({ playlistId, isLocal }: { playlistId: string; isLocal: boolean }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const localPlaylists = useLibraryStore((s) => s.playlists);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);
  const removeTrack = useLibraryStore((s) => s.removeTrackFromPlaylist);
  const openRename = useUiStore((s) => s.openRenamePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const [detail, setDetail] = useState<PlaylistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterText, setFilterText] = useState("");

  const numericLocalId = isLocal ? Number(playlistId.replace("local:", "")) : undefined;

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getPlaylist(playlistId, isLocal);
      setDetail(data);
    } catch {
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [playlistId, isLocal]);

  useEffect(() => {
    setFilterText("");
    void loadDetail();
  }, [loadDetail]);

  const visibleTracks = useMemo(() => {
    if (!detail) return [];
    const q = filterText.trim().toLowerCase();
    if (!q) return detail.tracks;
    return detail.tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q),
    );
  }, [detail, filterText]);

  const handleExportM3u8 = async () => {
    if (numericLocalId === undefined || !detail) return;
    const outPath = await save({
      defaultPath: `${detail.title}.m3u8`,
      filters: [{ name: "M3U8 Playlist", extensions: ["m3u8", "m3u"] }],
    });
    if (!outPath) return;
    await api.exportPlaylistM3u8(numericLocalId, outPath);
    pushToast("Exported playlist to M3U8", "success");
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-body text-text-muted">
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.6} /> Loading playlist…
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="p-6">
        <EmptyState title="Playlist Not Found" description="This playlist could not be loaded." />
      </div>
    );
  }

  const totalSecs = detail.tracks.reduce((acc, t) => acc + t.duration_secs, 0);
  const localRecord =
    numericLocalId !== undefined ? localPlaylists.find((p) => p.id === numericLocalId) : undefined;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-end gap-5 rounded-lg border border-border-subtle bg-bg-surface p-5">
        <ArtworkFrame
          src={detail.thumbnail_url}
          alt={detail.title}
          rounded="lg"
          className="h-40 w-40"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="kicker-label">{isLocal ? "Local Playlist" : "Playlist"}</p>
          <h1 className="truncate text-display font-semibold text-text-primary">{detail.title}</h1>
          {detail.description ? (
            <p className="line-clamp-2 text-body text-text-secondary">{detail.description}</p>
          ) : null}
          <p className="font-mono text-meta tabular-nums text-text-muted">
            {detail.author ? `${detail.author} · ` : ""}
            {formatTrackCount(detail.tracks.length)}
            {totalSecs > 0 ? ` · ${formatSeconds(totalSecs)}` : ""}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button
              variant="primary"
              disabled={detail.tracks.length === 0}
              onClick={() => void api.playTracks(detail.tracks, 0, false)}
            >
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
            </Button>
            <Button
              variant="secondary"
              disabled={detail.tracks.length === 0}
              onClick={() => void api.playTracks(detail.tracks, 0, true)}
            >
              <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
            </Button>
            {isLocal && localRecord ? (
              <>
                <Button variant="secondary" onClick={() => openRename(localRecord)}>
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} /> Rename
                </Button>
                <Button variant="secondary" onClick={() => void handleExportM3u8()}>
                  <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Export M3U8
                </Button>
                <Button
                  variant="danger"
                  onClick={async () => {
                    await deletePlaylist(localRecord.id);
                    pushToast(`Deleted "${localRecord.name}"`);
                    navigate({ page: "library", tab: "playlists" });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Delete
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {detail.tracks.length > 0 ? (
        <div className="space-y-3">
          <div className="max-w-xs">
            <Input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter tracks in playlist…"
              aria-label="Filter playlist tracks"
            />
          </div>
          <TrackTableHeader />
          <div className="space-y-0.5">
            {visibleTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                isPlaying={activeTrackId === track.id}
                localPlaylistId={filterText.trim() === "" ? numericLocalId : undefined}
                canMoveUp={idx > 0}
                canMoveDown={idx < visibleTracks.length - 1}
                onPlay={() => void api.playTracks(visibleTracks, idx, false)}
                onMoveUp={
                  numericLocalId !== undefined
                    ? async () => {
                        await api.reorderPlaylistTrack(numericLocalId, idx, idx - 1);
                        await loadDetail();
                      }
                    : undefined
                }
                onMoveDown={
                  numericLocalId !== undefined
                    ? async () => {
                        await api.reorderPlaylistTrack(numericLocalId, idx, idx + 1);
                        await loadDetail();
                      }
                    : undefined
                }
                onRemoveFromPlaylist={
                  numericLocalId !== undefined
                    ? async () => {
                        await removeTrack(numericLocalId, track.id);
                        await loadDetail();
                        pushToast(`Removed "${track.title}"`);
                      }
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          title="Playlist Is Empty"
          description="Right-click any track across Search, Home, or Album pages to add it here."
        />
      )}
    </div>
  );
}
