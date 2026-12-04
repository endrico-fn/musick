import {
  Copy,
  Disc3,
  Download,
  ExternalLink,
  ListEnd,
  ListPlus,
  MoreHorizontal,
  Trash2,
  User,
} from "lucide-react";

import { api } from "@/api/commands";
import type { Track } from "@/api/types";
import { getTrackWatchUrl } from "@/components/media/track-actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/primitives/DropdownMenu";
import { openTrackAlbum, openTrackArtist } from "@/lib/track-navigation";
import { useDownloadsStore } from "@/stores/downloads";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function StageOptionsMenu({
  track,
  isOffline,
  hasLyrics,
}: {
  track: Track;
  isOffline: boolean;
  hasLyrics: boolean;
}) {
  const lyricsOffsetMs = usePlaybackStore((s) => s.lyricsOffsetMs);
  const nudgeLyricsOffset = usePlaybackStore((s) => s.nudgeLyricsOffset);
  const resetLyricsOffset = usePlaybackStore((s) => s.resetLyricsOffset);
  const downloadTrack = useDownloadsStore((s) => s.downloadTrack);
  const deleteDownload = useDownloadsStore((s) => s.deleteDownload);
  const pushToast = useUiStore((s) => s.pushToast);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Track stage options"
          className="inline-flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-bg-hover/80 hover:text-text-primary data-[state=open]:bg-bg-active data-[state=open]:text-text-primary"
        >
          <MoreHorizontal className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuItem
          onSelect={() => {
            void api.playNext(track);
            pushToast(`Queued "${track.title}" next`);
          }}
        >
          <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} /> Play Next
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            void api.addToQueue(track);
            pushToast(`Added "${track.title}" to queue`);
          }}
        >
          <ListEnd className="h-3.5 w-3.5" strokeWidth={1.6} /> Add to Queue
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            if (isOffline) {
              void deleteDownload(track.id);
              pushToast(`Removed offline copy of "${track.title}"`);
            } else {
              void downloadTrack(track);
              pushToast(`Downloading "${track.title}"…`);
            }
          }}
          danger={isOffline}
        >
          {isOffline ? (
            <>
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Remove Offline Download
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Download for Offline
            </>
          )}
        </DropdownMenuItem>
        {hasLyrics ? (
          <>
            <DropdownMenuSeparator />
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <span className="text-meta text-text-muted">Lyrics Sync</span>
              <div className="inline-flex items-center gap-1 font-mono text-meta">
                <button
                  type="button"
                  onClick={() => nudgeLyricsOffset(-100)}
                  className="cursor-pointer rounded-sm border border-border-subtle px-1.5 py-0.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                >
                  -0.1s
                </button>
                <button
                  type="button"
                  onClick={resetLyricsOffset}
                  className="min-w-10 cursor-pointer text-center tabular-nums text-text-primary hover:underline"
                >
                  {lyricsOffsetMs === 0
                    ? "0ms"
                    : `${lyricsOffsetMs > 0 ? "+" : ""}${lyricsOffsetMs}`}
                </button>
                <button
                  type="button"
                  onClick={() => nudgeLyricsOffset(100)}
                  className="cursor-pointer rounded-sm border border-border-subtle px-1.5 py-0.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                >
                  +0.1s
                </button>
              </div>
            </div>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void openTrackArtist(track)}>
          <User className="h-3.5 w-3.5" strokeWidth={1.6} /> Go to Artist
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void openTrackAlbum(track)}>
          <Disc3 className="h-3.5 w-3.5" strokeWidth={1.6} /> Go to Album
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void navigator.clipboard
              ?.writeText(`${track.artist} - ${track.title}`)
              .then(() => pushToast("Copied track info"));
          }}
        >
          <Copy className="h-3.5 w-3.5" strokeWidth={1.6} /> Copy Track Info
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void api.openExternalUrl(getTrackWatchUrl(track))}>
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} /> Open on YouTube
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
