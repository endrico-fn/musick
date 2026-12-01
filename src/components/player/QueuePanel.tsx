import { ArrowDown, ArrowUp, Trash2, X } from "lucide-react";

import { api } from "@/api/commands";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { Button } from "@/components/primitives/Button";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { cn } from "@/lib/cn";
import { formatSeconds } from "@/lib/format";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function QueuePanel() {
  const queue = usePlaybackStore((s) => s.queue);
  const pushToast = useUiStore((s) => s.pushToast);

  if (queue.tracks.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <p className="text-body font-medium text-text-primary">Queue is empty</p>
        <p className="mt-1 text-meta text-text-muted">
          Play any track or album to populate your playback queue.
        </p>
      </div>
    );
  }

  const seen = new Map<string, number>();
  const keyedTracks = queue.tracks.map((track, idx) => {
    const count = (seen.get(track.id) ?? 0) + 1;
    seen.set(track.id, count);
    return { track, idx, key: `${track.id}#${count}` };
  });

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2">
        <span className="font-mono text-meta tabular-nums text-text-muted">
          {queue.tracks.length} TRACKS
        </span>
        {queue.tracks.length > 1 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void api.clearUpNext();
              pushToast("Cleared upcoming queue");
            }}
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.6} /> Clear Up Next
          </Button>
        ) : null}
      </div>

      <ScrollArea className="flex-1 p-2">
        <div className="space-y-0.5">
          {keyedTracks.map(({ track, idx, key }) => {
            const isCurrent = queue.current_index === idx;
            return (
              <div
                key={key}
                className={cn(
                  "group flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors duration-fast hover:bg-bg-hover",
                  isCurrent && "bg-bg-active",
                )}
              >
                <button
                  type="button"
                  onClick={() => void api.jumpQueueIndex(idx)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                >
                  <ArtworkFrame
                    src={track.thumbnail_url}
                    alt={track.title}
                    variant="square"
                    sourceKind={track.source_kind}
                    aspect={track.artwork_aspect}
                    rounded="sm"
                    className="h-8 w-8"
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "truncate text-body",
                        isCurrent ? "font-medium text-accent" : "text-text-primary",
                      )}
                    >
                      {track.title}
                    </p>
                    <p className="truncate text-meta text-text-muted">{track.artist}</p>
                  </div>
                </button>

                <div className="hidden items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => void api.moveQueueItem(idx, idx - 1)}
                    aria-label="Move up"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === queue.tracks.length - 1}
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

                <span className="font-mono text-meta tabular-nums text-text-muted group-hover:hidden">
                  {track.duration_secs > 0 ? formatSeconds(track.duration_secs) : "--:--"}
                </span>
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
