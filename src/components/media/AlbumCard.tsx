import { Bookmark, Disc3, Download, ListEnd, Play, Shuffle, User } from "lucide-react";

import { api } from "@/api/commands";
import type { AlbumSummary } from "@/api/types";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/primitives/ContextMenu";
import { browseCache } from "@/lib/browse-cache";
import { cn } from "@/lib/cn";
import { formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

import { MediaCard } from "./MediaCard";

export function AlbumCard({ album, subtitle }: { album: AlbumSummary; subtitle?: string | null }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const saved = useLibraryStore((s) => s.savedAlbumIds.has(album.browse_id));
  const toggleSaveAlbum = useLibraryStore((s) => s.toggleSaveAlbum);
  const downloadTracks = useDownloadsStore((s) => s.downloadTracks);
  const pushToast = useUiStore((s) => s.pushToast);

  const loadTracks = async () => {
    const cached = browseCache.getAlbum(album.browse_id);
    if (cached) return cached.tracks;
    const detail = await api.getAlbum(album.browse_id);
    browseCache.setAlbum(album.browse_id, detail);
    return detail.tracks;
  };

  const playAlbum = async (shuffle: boolean) => {
    try {
      const tracks = await loadTracks();
      if (tracks.length === 0) {
        pushToast(`"${album.title}" has no playable tracks`);
        return;
      }
      await api.playTracks(tracks, 0, shuffle, album.title);
    } catch {
      pushToast(`Failed to play "${album.title}"`, "error");
    }
  };

  const queueAlbum = async () => {
    try {
      const tracks = await loadTracks();
      if (tracks.length === 0) return;
      await api.addManyToQueue(tracks);
      pushToast(`Added ${formatTrackCount(tracks.length)} from "${album.title}" to queue`);
    } catch {
      pushToast(`Failed to queue "${album.title}"`, "error");
    }
  };

  const downloadAlbum = async () => {
    try {
      const tracks = await loadTracks();
      const count = await downloadTracks(tracks);
      pushToast(
        count > 0
          ? `Downloading ${formatTrackCount(count)} from "${album.title}"…`
          : `"${album.title}" is already available offline`,
      );
    } catch {
      pushToast(`Failed to download "${album.title}"`, "error");
    }
  };

  const handleSave = async () => {
    try {
      const next = await toggleSaveAlbum(album);
      pushToast(next ? `Saved "${album.title}"` : `Removed "${album.title}" from Saved Albums`);
    } catch {
      pushToast("Failed to update Saved Albums", "error");
    }
  };

  const openAlbum = () => navigate({ page: "album", browseId: album.browse_id });
  const openArtist = () => {
    if (album.artist_id) {
      navigate({ page: "artist", browseId: album.artist_id });
    } else if (album.artist.trim()) {
      navigate({ page: "search", query: album.artist, filter: "artists" });
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <MediaCard
            title={album.title}
            subtitle={subtitle !== undefined ? subtitle : album.artist}
            thumbnailUrl={album.thumbnail_url}
            explicit={Boolean(album.explicit)}
            onClick={openAlbum}
            onQuickPlay={() => void playAlbum(false)}
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => void playAlbum(false)}>
          <Play className="h-3.5 w-3.5" strokeWidth={1.6} /> Play Album
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void playAlbum(true)}>
          <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle Album
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void queueAlbum()}>
          <ListEnd className="h-3.5 w-3.5" strokeWidth={1.6} /> Add Album to Queue
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => void downloadAlbum()}>
          <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Download Album
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void handleSave()}>
          <Bookmark className={cn("h-3.5 w-3.5", saved && "fill-current")} strokeWidth={1.6} />
          {saved ? "Remove from Library" : "Save Album"}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={openAlbum}>
          <Disc3 className="h-3.5 w-3.5" strokeWidth={1.6} /> Open Album
        </ContextMenuItem>
        {album.artist.trim() ? (
          <ContextMenuItem onSelect={openArtist}>
            <User className="h-3.5 w-3.5" strokeWidth={1.6} /> Go to Artist
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
