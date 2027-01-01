import { useVirtualizer } from "@tanstack/react-virtual";
import { Trash2 } from "lucide-react";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

import { api } from "@/api/commands";
import type { Track } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { mapKeyedTracks, toggleTrackLikeWithToast } from "@/lib/track-helpers";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

import { CurrentQueueCard, QueueRow } from "./QueueRows";

type QueueListRow =
  | { kind: "header"; label: string; clearPriority?: boolean; key: string }
  | { kind: "current"; track: Track; idx: number; key: string }
  | {
      kind: "item";
      track: Track;
      idx: number;
      minMoveIdx: number;
      maxMoveIdx: number;
      dimmed: boolean;
      key: string;
    };

function estimateQueueRowSize(row: QueueListRow | undefined): number {
  if (!row) return 48;
  if (row.kind === "header") return 30;
  if (row.kind === "current") return 62;
  return 48;
}

export function QueuePanel() {
  const queue = usePlaybackStore((s) => s.queue);
  const likedIds = useLibraryStore((s) => s.likedIds);
  const pushToast = useUiStore((s) => s.pushToast);
  const viewportRef = useRef<HTMLDivElement>(null);

  const { rows, upNextCount } = useMemo(() => {
    const keyed = mapKeyedTracks(queue.tracks).map((item) => ({
      track: item.track,
      idx: item.index,
      key: item.key,
    }));

    const currentIdx = queue.current_index;
    const currentItem = currentIdx !== null ? keyed[currentIdx] : undefined;
    const afterCurrent = currentIdx !== null ? keyed.slice(currentIdx + 1) : keyed;
    const prioCount = Math.min(queue.priority_count ?? 0, afterCurrent.length);
    const priorityItems = afterCurrent.slice(0, prioCount);
    const contextItems = afterCurrent.slice(prioCount);
    const played = currentIdx !== null && currentIdx > 0 ? keyed.slice(0, currentIdx) : [];

    const flat: QueueListRow[] = [];
    if (currentItem) {
      flat.push({ kind: "header", label: "Now Playing", key: "hdr-now" });
      flat.push({
        kind: "current",
        track: currentItem.track,
        idx: currentItem.idx,
        key: `now-${currentItem.key}`,
      });
    }
    if (priorityItems.length > 0) {
      flat.push({
        kind: "header",
        label: `Next in Queue · ${priorityItems.length}`,
        clearPriority: true,
        key: "hdr-prio",
      });
      const minMove = currentIdx !== null ? currentIdx + 1 : 0;
      const maxMove = minMove + priorityItems.length - 1;
      for (const item of priorityItems) {
        flat.push({
          kind: "item",
          track: item.track,
          idx: item.idx,
          minMoveIdx: minMove,
          maxMoveIdx: maxMove,
          dimmed: false,
          key: item.key,
        });
      }
    }
    if (contextItems.length > 0) {
      const ctxLabel = queue.context_label ? `Next from: ${queue.context_label}` : "Up Next";
      flat.push({ kind: "header", label: ctxLabel, key: "hdr-ctx" });
      const minMove = (currentIdx !== null ? currentIdx + 1 : 0) + priorityItems.length;
      const maxMove = queue.tracks.length - 1;
      for (const item of contextItems) {
        flat.push({
          kind: "item",
          track: item.track,
          idx: item.idx,
          minMoveIdx: minMove,
          maxMoveIdx: maxMove,
          dimmed: false,
          key: item.key,
        });
      }
    }
    if (played.length > 0) {
      flat.push({ kind: "header", label: "Previously Played", key: "hdr-prev" });
      const maxMove = currentIdx !== null ? currentIdx - 1 : queue.tracks.length - 1;
      for (const item of played) {
        flat.push({
          kind: "item",
          track: item.track,
          idx: item.idx,
          minMoveIdx: 0,
          maxMoveIdx: maxMove,
          dimmed: true,
          key: item.key,
        });
      }
    }
    return { rows: flat, upNextCount: afterCurrent.length };
  }, [queue.tracks, queue.current_index, queue.priority_count, queue.context_label]);

  const getItemKey = useCallback((index: number) => rows[index]?.key ?? index, [rows]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewportRef.current,
    getItemKey,
    estimateSize: (index) => estimateQueueRowSize(rows[index]),
    overscan: 8,
  });

  useLayoutEffect(() => {
    void rows;
    virtualizer.measure();
  }, [rows, virtualizer]);
  const virtualItems = virtualizer.getVirtualItems();
  const renderedItems = useMemo(() => {
    if (virtualItems.length > 0) return virtualItems;
    let offset = 0;
    return rows.slice(0, 14).map((row, index) => {
      const start = offset;
      offset += estimateQueueRowSize(row);
      return { index, start };
    });
  }, [virtualItems, rows]);

  if (queue.tracks.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <p className="text-body font-medium text-text-primary">Queue is empty</p>
        <p className="mt-1 text-meta text-text-muted">
          Play any track, album, or radio mix to populate your playback queue.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2">
        <span className="font-mono text-meta tabular-nums text-text-muted">
          {upNextCount} UP NEXT · {queue.tracks.length} TOTAL
        </span>
        {upNextCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void api.clearUpNext();
              pushToast("Cleared upcoming tracks");
            }}
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.6} /> Clear All
          </Button>
        ) : null}
      </div>

      <ScrollArea viewportRef={viewportRef} className="min-h-0 flex-1 px-2.5 py-2">
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
          {renderedItems.map((vItem) => {
            const row = rows[vItem.index];
            if (!row) return null;
            return (
              <div
                key={row.key}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${vItem.start}px)`,
                }}
              >
                {row.kind === "header" ? (
                  <div className="flex items-center justify-between px-1.5 pt-2 pb-1">
                    <p className="kicker-label truncate">{row.label}</p>
                    {row.clearPriority ? (
                      <button
                        type="button"
                        onClick={() => {
                          void api.clearPriorityQueue();
                          pushToast("Cleared queued tracks");
                        }}
                        className="cursor-pointer text-meta text-text-muted transition-colors hover:text-text-primary"
                      >
                        Clear Queue
                      </button>
                    ) : null}
                  </div>
                ) : row.kind === "current" ? (
                  <CurrentQueueCard
                    track={row.track}
                    idx={row.idx}
                    liked={likedIds.has(row.track.id)}
                    onToggleLike={() => void toggleTrackLikeWithToast(row.track)}
                  />
                ) : (
                  <QueueRow
                    track={row.track}
                    idx={row.idx}
                    minMoveIdx={row.minMoveIdx}
                    maxMoveIdx={row.maxMoveIdx}
                    dimmed={row.dimmed}
                    liked={likedIds.has(row.track.id)}
                    onToggleLike={() => void toggleTrackLikeWithToast(row.track)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
