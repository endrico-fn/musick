import { Download, ListEnd, ListMusic, Pencil, Play, Shuffle, Trash2 } from "lucide-react";

import { api } from "@/api/commands";
import type { LocalPlaylist } from "@/api/types";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/primitives/ContextMenu";
import { formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

import { MediaCard } from "./MediaCard";

export function LocalPlaylistCard({ playlist }: { playlist: LocalPlaylist }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const openRenamePlaylist = useUiStore((s) => s.openRenamePlaylist);
  const openDeletePlaylist = useUiStore((s) => s.openDeletePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const downloadTracks = useDownloadsStore((s) => s.downloadTracks);

  const openPlaylist = () =>
    navigate({
      page: "playlist",
      playlistId: `local:${playlist.id}`,
      isLocal: true,
    });

  const playPlaylist = async (shuffle: boolean) => {
    try {
      const detail = await api.getPlaylist(`local:${playlist.id}`, true);
      if (detail.tracks.length === 0) {
        pushToast(`"${playlist.name}" is empty`);
        return;
      }
      await api.playTracks(detail.tracks, 0, shuffle, playlist.name);
    } catch {
      pushToast(`Failed to play "${playlist.name}"`, "error");
    }
  };

  const queuePlaylist = async () => {
    try {
      const detail = await api.getPlaylist(`local:${playlist.id}`, true);
      if (detail.tracks.length === 0) {
        pushToast(`"${playlist.name}" is empty`);
        return;
      }
      await api.addManyToQueue(detail.tracks);
      pushToast(`Added ${formatTrackCount(detail.tracks.length)} to queue`);
    } catch {
      pushToast(`Failed to queue "${playlist.name}"`, "error");
    }
  };

  const downloadPlaylist = async () => {
    try {
      const detail = await api.getPlaylist(`local:${playlist.id}`, true);
      const count = await downloadTracks(detail.tracks);
      pushToast(
        count > 0
          ? `Downloading ${formatTrackCount(count)}…`
          : `"${playlist.name}" is already offline`,
      );
    } catch {
      pushToast(`Failed to download "${playlist.name}"`, "error");
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <MediaCard
            title={playlist.name}
            subtitle={formatTrackCount(playlist.track_count)}
            thumbnailUrl={playlist.cover_url}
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
        <ContextMenuItem onSelect={openPlaylist}>
          <ListMusic className="h-3.5 w-3.5" strokeWidth={1.6} /> Open Playlist
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void downloadPlaylist()}>
          <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Download Playlist
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => openRenamePlaylist(playlist)}>
          <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} /> Edit Playlist
        </ContextMenuItem>
        <ContextMenuItem danger onSelect={() => openDeletePlaylist(playlist)}>
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Delete Playlist
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
