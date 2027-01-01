import { ArrowDown, ArrowUp, Play, X } from "lucide-react";

import { api } from "@/api/commands";
import type { Track } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { TrackContextMenu } from "@/components/media/TrackContextMenu";
import { ContextMenu, ContextMenuTrigger } from "@/components/primitives/ContextMenu";
import { EqualizerBars } from "@/components/primitives/EqualizerBars";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { cn } from "@/lib/cn";
import { formatSeconds } from "@/lib/format";
import {
  onRowBackgroundDoubleClick,
  openTrackAlbum,
  openTrackArtist,
} from "@/lib/track-navigation";
import { usePlaybackStore } from "@/stores/playback";

export function CurrentQueueCard({
  track,
  idx,
  liked,
  onToggleLike,
}: {
  track: Track;
  idx: number;
  liked: boolean;
  onToggleLike: () => void;
}) {
  const isPlaying = usePlaybackStore((s) => s.status.kind === "playing");
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="mb-1 flex items-center gap-2.5 rounded-md border border-border-strong bg-bg-elevated p-2">
          <ArtworkFrame
            src={track.thumbnail_url}
            alt={track.title}
            variant="square"
            sizeHint="thumb"
            sourceKind={track.source_kind}
            aspect={track.artwork_aspect}
            rounded="sm"
            className="h-9 w-9"
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void openTrackAlbum(track)}
                className="min-w-0 max-w-full cursor-pointer truncate text-left text-body font-medium text-text-primary hover:underline"
              >
                {track.title}
              </button>
              {track.explicit ? <ExplicitBadge /> : null}
            </div>
            <button
              type="button"
              onClick={() => void openTrackArtist(track)}
              className="block max-w-full cursor-pointer truncate text-left text-meta text-text-secondary hover:text-text-primary hover:underline"
            >
              {track.artist}
            </button>
          </div>
          <EqualizerBars active={isPlaying} className="mr-1 shrink-0" />
        </div>
      </ContextMenuTrigger>
      <TrackContextMenu
        track={track}
        liked={liked}
        onPlay={() => void api.jumpQueueIndex(idx)}
        onToggleLike={onToggleLike}
      />
    </ContextMenu>
  );
}

export function QueueRow({
  track,
  idx,
  minMoveIdx,
  maxMoveIdx,
  dimmed,
  liked,
  onToggleLike,
}: {
  track: Track;
  idx: number;
  minMoveIdx: number;
  maxMoveIdx: number;
  dimmed: boolean;
  liked: boolean;
  onToggleLike: () => void;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: Desktop row double-click shortcut; accessible Play button inside row. */}
        <div
          onDoubleClick={(e) => onRowBackgroundDoubleClick(e, () => void api.jumpQueueIndex(idx))}
          className={cn(
            "group flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors duration-fast hover:bg-bg-hover",
            dimmed && "opacity-65 hover:opacity-100",
          )}
        >
          <button
            type="button"
            onClick={() => void api.jumpQueueIndex(idx)}
            aria-label={`Play ${track.title}`}
            className="relative shrink-0 cursor-pointer"
          >
            <ArtworkFrame
              src={track.thumbnail_url}
              alt={track.title}
              variant="square"
              sizeHint="thumb"
              sourceKind={track.source_kind}
              aspect={track.artwork_aspect}
              rounded="sm"
              className="h-8 w-8"
            />
            <span className="absolute inset-0 flex items-center justify-center rounded-sm bg-bg-void/65 opacity-0 transition-opacity duration-fast group-hover:opacity-100">
              <Play className="h-3 w-3 fill-text-primary text-text-primary" />
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void openTrackAlbum(track)}
                title={`Open album · ${track.album ?? track.title}`}
                className="min-w-0 max-w-full cursor-pointer truncate text-left text-body text-text-primary hover:underline"
              >
                {track.title}
              </button>
              {track.explicit ? <ExplicitBadge /> : null}
            </div>
            <button
              type="button"
              onClick={() => void openTrackArtist(track)}
              title={`Open artist · ${track.artist}`}
              className="block max-w-full cursor-pointer truncate text-left text-meta text-text-muted hover:text-text-primary hover:underline"
            >
              {track.artist}
            </button>
          </div>

          <div className="hidden items-center gap-0.5 group-hover:flex">
            <button
              type="button"
              disabled={idx <= minMoveIdx}
              onClick={() => void api.moveQueueItem(idx, idx - 1)}
              aria-label="Move up"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary disabled:opacity-30"
            >
              <ArrowUp className="h-3 w-3" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              disabled={idx >= maxMoveIdx}
              onClick={() => void api.moveQueueItem(idx, idx + 1)}
              aria-label="Move down"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary disabled:opacity-30"
            >
              <ArrowDown className="h-3 w-3" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={() => void api.removeQueueIndex(idx)}
              aria-label="Remove from queue"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-danger/15 hover:text-danger"
            >
              <X className="h-3 w-3" strokeWidth={1.6} />
            </button>
          </div>

          {track.duration_secs > 0 ? (
            <span className="font-mono text-meta tabular-nums text-text-muted group-hover:hidden">
              {formatSeconds(track.duration_secs)}
            </span>
          ) : null}
        </div>
      </ContextMenuTrigger>
      <TrackContextMenu
        track={track}
        liked={liked}
        onPlay={() => void api.jumpQueueIndex(idx)}
        onToggleLike={onToggleLike}
      />
    </ContextMenu>
  );
}
