import { ExternalLink, Heart, ListEnd, ListPlus, Play, Plus, Radio, Trash2 } from "lucide-react";

import { api } from "@/api/commands";
import type { Track } from "@/api/types";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/primitives/ContextMenu";
import { cn } from "@/lib/cn";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

export function TrackContextMenu({
  track,
  liked,
  onPlay,
  onToggleLike,
  onRemoveFromPlaylist,
}: {
  track: Track;
  liked: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onRemoveFromPlaylist?: () => void;
}) {
  const navigate = useNavigationStore((s) => s.navigate);
  const openAddToPlaylist = useUiStore((s) => s.openAddToPlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const watchUrl =
    track.source_kind === "video"
      ? `https://www.youtube.com/watch?v=${track.id}`
      : `https://music.youtube.com/watch?v=${track.id}`;

  return (
    <ContextMenuContent>
      <ContextMenuItem onSelect={onPlay}>
        <Play className="h-3.5 w-3.5" strokeWidth={1.6} /> Play Now
      </ContextMenuItem>
      <ContextMenuItem
        onSelect={() => {
          void api.playNext(track);
          pushToast(`Queued "${track.title}" next`);
        }}
      >
        <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} /> Play Next
      </ContextMenuItem>
      <ContextMenuItem
        onSelect={() => {
          void api.addToQueue(track);
          pushToast(`Added "${track.title}" to queue`);
        }}
      >
        <ListEnd className="h-3.5 w-3.5" strokeWidth={1.6} /> Add to Queue
      </ContextMenuItem>
      <ContextMenuItem
        onSelect={() => {
          void api.startRadio(track);
          pushToast(`Starting radio from "${track.title}"`);
        }}
      >
        <Radio className="h-3.5 w-3.5" strokeWidth={1.6} /> Start Radio Mix
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onToggleLike}>
        <Heart className={cn("h-3.5 w-3.5", liked && "fill-current")} strokeWidth={1.6} />
        {liked ? "Remove from Liked" : "Save to Liked"}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => openAddToPlaylist(track)}>
        <Plus className="h-3.5 w-3.5" strokeWidth={1.6} /> Add to Playlist…
      </ContextMenuItem>
      {track.artist_id ? (
        <ContextMenuItem
          onSelect={() => {
            if (track.artist_id) navigate({ page: "artist", browseId: track.artist_id });
          }}
        >
          Go to Artist
        </ContextMenuItem>
      ) : null}
      {track.album_id ? (
        <ContextMenuItem
          onSelect={() => {
            if (track.album_id) navigate({ page: "album", browseId: track.album_id });
          }}
        >
          Go to Album
        </ContextMenuItem>
      ) : null}
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={() => void api.openExternalUrl(watchUrl)}>
        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} /> Open on YouTube
      </ContextMenuItem>
      {onRemoveFromPlaylist ? (
        <ContextMenuItem danger onSelect={onRemoveFromPlaylist}>
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Remove from Playlist
        </ContextMenuItem>
      ) : null}
    </ContextMenuContent>
  );
}
