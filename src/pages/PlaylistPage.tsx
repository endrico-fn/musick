import { save } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { PlaylistDetail, Track } from "@/api/types";
import { DetailHero } from "@/components/media/DetailHero";
import { DetailPageSkeleton, EmptyState, TrackTableHeader } from "@/components/media/MediaSections";
import { PlaylistHeroActions } from "@/components/media/PlaylistHeroActions";
import { VirtualizedTrackList } from "@/components/media/VirtualizedTrackList";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Input";
import { DataReveal } from "@/components/primitives/PageReveal";
import { browseCache } from "@/lib/browse-cache";
import { formatSeconds, formatTrackCount } from "@/lib/format";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function PlaylistPage({ playlistId, isLocal }: { playlistId: string; isLocal: boolean }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const localPlaylists = useLibraryStore((s) => s.playlists);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const refreshLibrary = useLibraryStore((s) => s.refresh);
  const removeTrack = useLibraryStore((s) => s.removeTrackFromPlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const cached = !isLocal ? browseCache.getPlaylist(playlistId, false) : null;
  const wasCachedRef = useRef(Boolean(cached));
  const [detail, setDetail] = useState<PlaylistDetail | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const showSkeleton = useDelayedFlag(loading && !detail, 110);
  const [savingClone, setSavingClone] = useState(false);
  const [filterText, setFilterText] = useState("");

  const numericLocalId = isLocal ? Number(playlistId.replace("local:", "")) : undefined;
  const localRecord =
    numericLocalId !== undefined ? localPlaylists.find((p) => p.id === numericLocalId) : undefined;
  const syncSignature =
    isLocal && localRecord
      ? `${localRecord.name}:${localRecord.description}:${localRecord.track_count}`
      : "";
  const mountedSyncRef = useRef<string | null>(null);
  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadDetail = useCallback(
    async (silent = false) => {
      const seq = ++reqSeqRef.current;
      const hit = !silent && !isLocal ? browseCache.getPlaylist(playlistId, false) : null;
      if (!silent) wasCachedRef.current = Boolean(hit);
      if (hit) {
        setDetail(hit);
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const data = await api.getPlaylist(playlistId, isLocal);
        if (mountedRef.current && seq === reqSeqRef.current) {
          if (!isLocal) browseCache.setPlaylist(playlistId, false, data);
          setDetail(data);
        }
      } catch {
        if (mountedRef.current && seq === reqSeqRef.current && !silent) setDetail(null);
      } finally {
        if (mountedRef.current && seq === reqSeqRef.current && !silent) setLoading(false);
      }
    },
    [playlistId, isLocal],
  );

  useEffect(() => {
    setFilterText("");
    mountedSyncRef.current = null;
    void loadDetail(false);
  }, [loadDetail]);

  useEffect(() => {
    if (!isLocal || !syncSignature) return;
    if (mountedSyncRef.current === null) {
      mountedSyncRef.current = syncSignature;
      return;
    }
    if (mountedSyncRef.current !== syncSignature) {
      mountedSyncRef.current = syncSignature;
      void loadDetail(true);
    }
  }, [isLocal, syncSignature, loadDetail]);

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
    try {
      const outPath = await save({
        defaultPath: `${detail.title}.m3u8`,
        filters: [{ name: "M3U8 Playlist", extensions: ["m3u8", "m3u"] }],
      });
      if (!outPath) return;
      await api.exportPlaylistM3u8(numericLocalId, outPath);
      pushToast("Exported playlist to M3U8", "success");
    } catch {
      pushToast("Failed to export playlist", "error");
    }
  };

  const handleSaveToLibrary = async () => {
    if (!detail || detail.tracks.length === 0 || savingClone) return;
    setSavingClone(true);
    try {
      const desc = detail.description ?? (detail.author ? `Saved from ${detail.author}` : "");
      const newId = await createPlaylist(detail.title, desc, detail.tracks);
      pushToast(`Saved "${detail.title}" to your library`, "success");
      navigate({ page: "playlist", playlistId: `local:${newId}`, isLocal: true });
    } catch {
      pushToast("Failed to save playlist to library", "error");
    } finally {
      setSavingClone(false);
    }
  };

  if (loading && !detail) {
    return showSkeleton ? <DetailPageSkeleton /> : <div className="min-h-full" />;
  }

  if (!detail) {
    return (
      <div className="px-4 py-7 sm:px-6 lg:px-8">
        <EmptyState
          title="Playlist Not Found"
          description="This playlist could not be loaded."
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadDetail(false)}>
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const totalSecs = detail.tracks.reduce((acc, t) => acc + t.duration_secs, 0);
  const canReorder = filterText.trim() === "" && numericLocalId !== undefined;

  const handleMove = async (fromIdx: number, toIdx: number) => {
    if (numericLocalId === undefined) return;
    try {
      await api.reorderPlaylistTrack(numericLocalId, fromIdx, toIdx);
      await Promise.all([loadDetail(true), refreshLibrary()]);
    } catch {
      pushToast("Failed to reorder track", "error");
    }
  };

  const handleRemove = async (track: Track) => {
    if (numericLocalId === undefined) return;
    try {
      await removeTrack(numericLocalId, track.id);
      pushToast(`Removed "${track.title}"`);
    } catch {
      pushToast("Failed to remove track", "error");
    }
  };

  return (
    <DataReveal fadeIn={!wasCachedRef.current} className="pb-6">
      <DetailHero
        mode="artwork"
        kicker={isLocal ? "Playlist · Saved" : "Playlist"}
        title={detail.title}
        imageUrl={detail.thumbnail_url}
        meta={
          <p className="flex flex-wrap items-center gap-1.5 text-meta text-text-muted">
            {detail.author ? <span className="text-text-secondary">{detail.author}</span> : null}
            {detail.author ? <span>·</span> : null}
            <span className="font-mono tabular-nums">
              {formatTrackCount(detail.tracks.length)}
              {totalSecs > 0 ? ` · ${formatSeconds(totalSecs)}` : ""}
            </span>
          </p>
        }
        description={detail.description}
        actions={
          <PlaylistHeroActions
            detail={detail}
            isLocal={isLocal}
            localRecord={localRecord}
            savingClone={savingClone}
            onSaveToLibrary={() => void handleSaveToLibrary()}
            onExportM3u8={() => void handleExportM3u8()}
          />
        }
      />

      <div className="px-4 pt-6 sm:px-6 lg:px-8">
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
            <TrackTableHeader showReorder={canReorder} />
            {visibleTracks.length > 0 ? (
              <VirtualizedTrackList
                tracks={visibleTracks}
                activeTrackId={activeTrackId}
                keyPrefix={`pl-${playlistId}-`}
                localPlaylistId={canReorder ? numericLocalId : undefined}
                onPlayTrack={(idx) => void api.playTracks(visibleTracks, idx, false, detail.title)}
                onMoveUp={canReorder ? (idx) => void handleMove(idx, idx - 1) : undefined}
                onMoveDown={canReorder ? (idx) => void handleMove(idx, idx + 1) : undefined}
                onRemoveTrack={
                  numericLocalId !== undefined ? (t) => void handleRemove(t) : undefined
                }
              />
            ) : (
              <EmptyState
                title="No Matching Tracks"
                description={`No tracks in "${detail.title}" match "${filterText}".`}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setFilterText("")}>
                    Clear Filter
                  </Button>
                }
              />
            )}
          </div>
        ) : (
          <EmptyState
            title="Playlist Is Empty"
            description="Use the menu button or right-click any track across Home, Search, or Albums to add tracks here."
          />
        )}
      </div>
    </DataReveal>
  );
}
