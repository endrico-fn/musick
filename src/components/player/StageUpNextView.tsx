import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ListMusic, Play, Radio, RefreshCw, Trash2, X } from "lucide-react";
import { useMemo, useRef } from "react";

import { api } from "@/api/commands";
import type { Track } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { TrackContextMenu } from "@/components/media/TrackContextMenu";
import { Button } from "@/components/primitives/Button";
import { ContextMenu, ContextMenuTrigger } from "@/components/primitives/ContextMenu";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Tooltip } from "@/components/primitives/Tooltip";
import { formatSeconds } from "@/lib/format";
import {
  onRowBackgroundDoubleClick,
  openTrackAlbum,
  openTrackArtist,
} from "@/lib/track-navigation";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export type StageUpNextReason = "manual" | "instrumental" | "unavailable";

interface StageUpNextViewProps {
  reason: StageUpNextReason;
  onRetryLyrics?: () => void;
}

/**
 * Dedicated floating split Up Next / Queue stage card embedded inside the Now Playing
 * right column (separate from the right-edge `SidePanel` drawer). Automatically appears
 * as a clean fallback for instrumental tracks or tracks without lyrics.
 */
export function StageUpNextView({ reason, onRetryLyrics }: StageUpNextViewProps) {
  const track = usePlaybackStore((s) => s.track);
  const queue = usePlaybackStore((s) => s.queue);
  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const pushToast = useUiStore((s) => s.pushToast);
  const viewportRef = useRef<HTMLDivElement>(null);

  const currentIdx = queue.current_index;
  const prioCount = queue.priority_count ?? 0;
  const upNext = useMemo(() => {
    const start = currentIdx !== null ? currentIdx + 1 : 0;
    const seen = new Map<string, number>();
    return queue.tracks.slice(start).map((item, offset) => {
      const count = (seen.get(item.id) ?? 0) + 1;
      seen.set(item.id, count);
      return {
        track: item,
        idx: start + offset,
        order: offset + 1,
        isPriority: offset < prioCount,
        key: `${item.id}#${count}`,
      };
    });
  }, [queue.tracks, currentIdx, prioCount]);

  const minMoveIdx = currentIdx !== null ? currentIdx + 1 : 0;
  const maxMoveIdx = queue.tracks.length - 1;

  const virtualizer = useVirtualizer({
    count: upNext.length,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => 52,
    overscan: 6,
  });

  const handleToggleLike = async (target: Track) => {
    try {
      const next = await toggleLike(target);
      pushToast(next ? `Liked "${target.title}"` : `Removed "${target.title}" from Liked`);
    } catch {
      pushToast("Failed to update Liked Songs", "error");
    }
  };

  const handleStartRadio = () => {
    if (!track) return;
    void api.startRadio(track);
    pushToast(`Starting radio mix from "${track.title}"`);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-clip rounded-lg border border-border-subtle/70 bg-bg-surface/45">
      {/* Compact Floating Card Header */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border-subtle/60 px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="kicker-label shrink-0 text-text-secondary">
            Up Next{upNext.length > 0 ? ` · ${upNext.length}` : ""}
          </span>

          {reason === "instrumental" ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border-subtle/80 bg-bg-elevated/80 px-2 py-0.5 font-mono text-meta text-text-muted">
              <span className="animate-lyric-dot-1 h-1 w-1 rounded-full bg-text-secondary" />
              <span className="animate-lyric-dot-2 h-1 w-1 rounded-full bg-text-secondary" />
              <span className="animate-lyric-dot-3 h-1 w-1 rounded-full bg-text-secondary" />
              INSTRUMENTAL
            </span>
          ) : reason === "unavailable" ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-border-subtle/80 bg-bg-elevated/80 px-2 py-0.5 font-mono text-meta text-text-muted">
              NO LYRICS
              {onRetryLyrics ? (
                <Tooltip label="Retry fetching lyrics" side="bottom">
                  <button
                    type="button"
                    onClick={onRetryLyrics}
                    aria-label="Retry fetching lyrics"
                    className="ml-0.5 inline-flex cursor-pointer items-center text-text-secondary transition-colors duration-fast hover:text-text-primary"
                  >
                    <RefreshCw className="h-3 w-3" strokeWidth={1.7} />
                  </button>
                </Tooltip>
              ) : null}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {track ? (
            <Tooltip label="Generate similar tracks (Radio Mix)" side="bottom">
              <Button
                variant="ghost"
                size="iconSm"
                onClick={handleStartRadio}
                aria-label="Start radio mix"
              >
                <Radio className="h-3.5 w-3.5" strokeWidth={1.7} />
              </Button>
            </Tooltip>
          ) : null}
          {upNext.length > 0 ? (
            <Tooltip label="Clear upcoming tracks" side="bottom">
              <Button
                variant="ghost"
                size="iconSm"
                onClick={() => {
                  void api.clearUpNext();
                  pushToast("Cleared upcoming tracks");
                }}
                aria-label="Clear upcoming tracks"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
              </Button>
            </Tooltip>
          ) : null}
        </div>
      </div>

      {/* Virtualized Up Next Track List or One-Click Radio Seed */}
      {upNext.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <ListMusic className="h-6 w-6 text-text-muted/70" strokeWidth={1.5} />
          <div className="space-y-1">
            <p className="text-body font-medium text-text-primary">No tracks queued next</p>
            <p className="max-w-xs text-meta text-text-muted">
              Start a radio mix from this track or queue songs from anywhere in your catalog.
            </p>
          </div>
          {track ? (
            <Button variant="primary" size="sm" onClick={handleStartRadio}>
              <Radio className="h-3.5 w-3.5" strokeWidth={1.7} /> Start Radio Mix
            </Button>
          ) : null}
        </div>
      ) : (
        <ScrollArea viewportRef={viewportRef} className="min-h-0 flex-1 px-2 py-1.5">
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
            {virtualizer.getVirtualItems().map((vItem) => {
              const item = upNext[vItem.index];
              if (!item) return null;
              return (
                <div
                  key={item.key}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${vItem.start}px)`,
                  }}
                >
                  <ContextMenu>
                    <ContextMenuTrigger asChild>
                      {/* biome-ignore lint/a11y/noStaticElementInteractions: Desktop row double-click shortcut; accessible Play button inside row. */}
                      <div
                        onDoubleClick={(e) =>
                          onRowBackgroundDoubleClick(e, () => void api.jumpQueueIndex(item.idx))
                        }
                        className="group flex h-[50px] items-center gap-2.5 rounded-md px-2 transition-colors duration-fast hover:bg-bg-hover/85"
                      >
                        <span className="w-5 shrink-0 text-right font-mono text-meta tabular-nums text-text-muted">
                          {String(item.order).padStart(2, "0")}
                        </span>
                        <button
                          type="button"
                          onClick={() => void api.jumpQueueIndex(item.idx)}
                          aria-label={`Play ${item.track.title}`}
                          className="relative shrink-0 cursor-pointer"
                        >
                          <ArtworkFrame
                            src={item.track.thumbnail_url}
                            alt={item.track.title}
                            variant="square"
                            sizeHint="thumb"
                            sourceKind={item.track.source_kind}
                            aspect={item.track.artwork_aspect}
                            rounded="sm"
                            className="h-9 w-9"
                          />
                          <span className="absolute inset-0 flex items-center justify-center rounded-sm bg-bg-void/65 opacity-0 transition-opacity duration-fast group-hover:opacity-100">
                            <Play className="h-3.5 w-3.5 fill-text-primary text-text-primary" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openTrackAlbum(item.track)}
                              title={`Open album · ${item.track.album ?? item.track.title}`}
                              className="min-w-0 max-w-full cursor-pointer truncate text-left text-body font-medium text-text-primary hover:underline"
                            >
                              {item.track.title}
                            </button>
                            {item.isPriority ? (
                              <span className="shrink-0 rounded-sm bg-bg-active px-1 py-0.5 font-mono text-meta text-text-secondary">
                                QUEUED
                              </span>
                            ) : null}
                            {item.track.explicit ? <ExplicitBadge /> : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => void openTrackArtist(item.track)}
                            title={`Open artist · ${item.track.artist}`}
                            className="block max-w-full cursor-pointer truncate text-left text-meta text-text-secondary hover:text-text-primary hover:underline"
                          >
                            {item.track.artist}
                          </button>
                        </div>

                        <div className="hidden items-center gap-0.5 group-hover:flex">
                          <button
                            type="button"
                            disabled={item.idx <= minMoveIdx}
                            onClick={() => void api.moveQueueItem(item.idx, item.idx - 1)}
                            aria-label="Move up"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            disabled={item.idx >= maxMoveIdx}
                            onClick={() => void api.moveQueueItem(item.idx, item.idx + 1)}
                            aria-label="Move down"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void api.removeQueueIndex(item.idx)}
                            aria-label="Remove from queue"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-danger/15 hover:text-danger"
                          >
                            <X className="h-3 w-3" strokeWidth={1.6} />
                          </button>
                        </div>

                        {item.track.duration_secs > 0 ? (
                          <span className="shrink-0 font-mono text-meta tabular-nums text-text-muted group-hover:hidden">
                            {formatSeconds(item.track.duration_secs)}
                          </span>
                        ) : null}
                      </div>
                    </ContextMenuTrigger>
                    <TrackContextMenu
                      track={item.track}
                      liked={likedIds.has(item.track.id)}
                      onPlay={() => void api.jumpQueueIndex(item.idx)}
                      onToggleLike={() => void handleToggleLike(item.track)}
                    />
                  </ContextMenu>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
