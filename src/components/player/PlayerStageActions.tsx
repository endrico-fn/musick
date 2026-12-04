import { Check, Download, Heart, ListPlus, Radio } from "lucide-react";

import { api } from "@/api/commands";
import type { AudioStreamInfo, Track } from "@/api/types";
import { PlayerBarSignalPill } from "@/components/player/PlayerBarSignalPill";
import { Spinner } from "@/components/primitives/Spinner";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { useUiStore } from "@/stores/ui";

interface PlayerStageActionsProps {
  track: Track;
  streamInfo: AudioStreamInfo;
}

export function PlayerStageActions({ track, streamInfo }: PlayerStageActionsProps) {
  const liked = useLibraryStore((s) => s.likedIds.has(track.id));
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const downloaded = useDownloadsStore((s) => s.downloadedIds.has(track.id));
  const activeDl = useDownloadsStore((s) => s.active[track.id]);
  const downloadTrack = useDownloadsStore((s) => s.downloadTrack);
  const deleteDownload = useDownloadsStore((s) => s.deleteDownload);
  const openAddToPlaylist = useUiStore((s) => s.openAddToPlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const handleLike = async () => {
    try {
      const next = await toggleLike(track);
      pushToast(next ? `Liked "${track.title}"` : `Removed "${track.title}" from Liked`);
    } catch {
      pushToast("Failed to update Liked Songs", "error");
    }
  };

  const handleDownload = async () => {
    if (activeDl) return;
    try {
      if (downloaded) {
        await deleteDownload(track.id);
        pushToast(`Removed offline copy of "${track.title}"`);
      } else {
        await downloadTrack(track);
        pushToast(`Downloading "${track.title}"…`);
      }
    } catch {
      pushToast("Download action failed", "error");
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-2">
      <div className="hidden sm:flex">
        <PlayerBarSignalPill streamInfo={streamInfo} alwaysShow />
      </div>

      <div className="flex items-center gap-0.5">
        <Tooltip
          label={
            activeDl
              ? `Downloading (${activeDl.progressPct}%)`
              : downloaded
                ? "Downloaded (click to remove)"
                : "Download for Offline"
          }
        >
          <button
            type="button"
            disabled={Boolean(activeDl)}
            onClick={() => void handleDownload()}
            aria-label={downloaded ? "Remove offline download" : "Download track"}
            className={cn(
              "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors duration-fast",
              downloaded
                ? "text-live hover:bg-bg-hover/80"
                : "text-text-secondary hover:bg-bg-hover/80 hover:text-text-primary",
            )}
          >
            {activeDl ? (
              <Spinner size="sm" label="Downloading track" />
            ) : downloaded ? (
              <Check className="h-4 w-4" strokeWidth={1.9} />
            ) : (
              <Download className="h-4 w-4" strokeWidth={1.7} />
            )}
          </button>
        </Tooltip>

        <Tooltip label={liked ? "Remove from Liked" : "Save to Liked"}>
          <button
            type="button"
            onClick={() => void handleLike()}
            aria-label={liked ? "Unlike track" : "Like track"}
            className={cn(
              "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors duration-fast",
              liked
                ? "text-text-primary"
                : "text-text-secondary hover:bg-bg-hover/80 hover:text-text-primary",
            )}
          >
            <Heart className={cn("h-4 w-4", liked && "fill-current")} strokeWidth={1.7} />
          </button>
        </Tooltip>

        <Tooltip label="Add to Playlist">
          <button
            type="button"
            onClick={() => openAddToPlaylist(track)}
            aria-label="Add track to playlist"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-bg-hover/80 hover:text-text-primary"
          >
            <ListPlus className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </Tooltip>

        <Tooltip label="Start Radio Mix">
          <button
            type="button"
            onClick={() => {
              void api.startRadio(track);
              pushToast(`Starting radio from "${track.title}"`);
            }}
            aria-label="Start radio mix"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-bg-hover/80 hover:text-text-primary"
          >
            <Radio className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
