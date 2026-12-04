import { BookmarkPlus, Download, ListEnd, ListMusic, Play, Shuffle } from "lucide-react";

import { api } from "@/api/commands";
import type { PlaylistSummary } from "@/api/types";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/primitives/ContextMenu";
import { browseCache } from "@/lib/browse-cache";
import { formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

import { MediaCard } from "./MediaCard";

export function RemotePlaylistCard({
  playlist,
  subtitle,
}: {
  playlist: PlaylistSummary;
  subtitle?: string | null;
}) {
  const navigate = useNavigationStore((s) => s.navigate);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const downloadTracks = useDownloadsStore((s) => s.downloadTracks);
  const pushToast = useUiStore((s) => s.pushToast);

  const loadDetail = async () => {
    const cached = browseCache.getPlaylist(playlist.id, false);
    if (cached) return cached;
    const detail = await api.getPlaylist(playlist.id, false);
    browseCache.setPlaylist(playlist.id, false, detail);
    return detail;
  };

  const playPlaylist = async (shuffle: boolean) => {
    try {
      const detail = await loadDetail();
      if (detail.tracks.length === 0) {
        pushToast(`"${playlist.title}" has no playable tracks`);
        return;
      }
      await api.playTracks(detail.tracks, 0, shuffle, playlist.title);
    } catch {
      pushToast(`Failed to play "${playlist.title}"`, "error");
    }
  };

  const queuePlaylist = async () => {
    try {
      const detail = await loadDetail();
      if (detail.tracks.length === 0) return;
      await api.addManyToQueue(detail.tracks);
      pushToast(`Added ${formatTrackCount(detail.tracks.length)} to queue`);
    } catch {
      pushToast(`Failed to queue "${playlist.title}"`, "error");
    }
  };

  const saveLocalCopy = async () => {
    try {
      const detail = await loadDetail();
      if (detail.tracks.length === 0) return;
      await createPlaylist(detail.title, detail.description ?? "", detail.tracks);
      pushToast(`Saved "${detail.title}" to your playlists`, "success");
    } catch {
      pushToast(`Failed to save "${playlist.title}"`, "error");
    }
  };

  const downloadPlaylist = async () => {
    try {
      const detail = await loadDetail();
      const count = await downloadTracks(detail.tracks);
      pushToast(
        count > 0
          ? `Downloading ${formatTrackCount(count)}…`
          : `"${playlist.title}" is already offline`,
      );
    } catch {
      pushToast(`Failed to download "${playlist.title}"`, "error");
    }
  };

  const openPlaylist = () =>
    navigate({ page: "playlist", playlistId: playlist.id, isLocal: false });

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <MediaCard
            title={playlist.title}
            subtitle={subtitle !== undefined ? subtitle : playlist.author}
            thumbnailUrl={playlist.thumbnail_url}
            onClick={openPlaylist}
            onQuickPlay={() => void playPlaylist(false)}
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => void playPlaylist(false)}>
          <Play className="h-3.5 w-3.5" strokeWidth={1.6} /> Play Playlist
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void playPlaylist(true)}>
          <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle Playlist
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void queuePlaylist()}>
          <ListEnd className="h-3.5 w-3.5" strokeWidth={1.6} /> Add Playlist to Queue
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => void downloadPlaylist()}>
          <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Download Playlist
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void saveLocalCopy()}>
          <BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.6} /> Save Copy to Library
        </ContextMenuItem>
        <ContextMenuItem onSelect={openPlaylist}>
          <ListMusic className="h-3.5 w-3.5" strokeWidth={1.6} /> Open Playlist
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
