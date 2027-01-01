import {
  ChevronRight,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import { api } from "@/api/commands";
import type { AudioStreamInfo, PlaybackStatus, QueueSnapshot, Track } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { Spinner } from "@/components/primitives/Spinner";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { DURATION_CONTROL, DURATION_MICRO, EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import { openTrackAlbum, openTrackArtist } from "@/lib/track-navigation";
import { useUiStore } from "@/stores/ui";

import { PlayerBarSeekBar } from "./PlayerBarSeekBar";
import { PlayerBarVolume } from "./PlayerBarVolume";
import { PlayerStageActions } from "./PlayerStageActions";

interface PlayerStageControlsProps {
  track: Track;
  status: PlaybackStatus;
  queue: QueueSnapshot;
  streamInfo: AudioStreamInfo;
}

function ActiveDot({ visible }: { visible: boolean }) {
  return (
    <AnimatePresence>
      {visible ? (
        <m.span
          key="active-dot"
          initial={{ opacity: 0, scale: 0 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0 }}
          transition={{ duration: DURATION_MICRO, ease: EASE_ENTER }}
          className="absolute bottom-0.5 h-1 w-1 rounded-full bg-accent"
        />
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Full-width bottom stage console anchoring track title/artist + inline signal/actions
 * directly above the edge-aligned seekbar and minimalist transport + volume row.
 */
export function PlayerStageControls({
  track,
  status,
  queue,
  streamInfo,
}: PlayerStageControlsProps) {
  const queueOpen = useUiStore((s) => s.queueOpen);
  const toggleQueue = useUiStore((s) => s.toggleQueue);

  const isPlaying = status.kind === "playing";
  const isBusy = status.kind === "loading" || status.kind === "buffering";
  const currentIdx = queue.current_index;
  const upcomingCount = currentIdx !== null ? Math.max(0, queue.tracks.length - currentIdx - 1) : 0;

  let nextIdx: number | null = null;
  if (currentIdx !== null && queue.tracks.length > 0 && queue.repeat !== "one") {
    if (currentIdx + 1 < queue.tracks.length) {
      nextIdx = currentIdx + 1;
    } else if (queue.repeat === "all" && queue.tracks.length > 1) {
      nextIdx = 0;
    }
  }
  const upNextTrack = nextIdx !== null ? queue.tracks[nextIdx] : undefined;

  const repeatLabel =
    queue.repeat === "one" ? "Repeat: One" : queue.repeat === "all" ? "Repeat: All" : "Repeat: Off";
  const playTooltip =
    status.kind === "buffering"
      ? `Buffering (${status.percent}%)`
      : status.kind === "loading"
        ? "Loading stream…"
        : isPlaying
          ? "Pause (Space)"
          : "Play (Space)";

  return (
    <div className="shrink-0 space-y-2.5 pt-2 pb-1">
      {/* Row 1: Single-Line Track Title & Artist (Left) + Signal Badge & Quick Actions (Right) */}
      <div className="flex items-end justify-between gap-4">
        <m.div
          key={track.id}
          initial={{ opacity: 0.72, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: DURATION_CONTROL + 0.04, ease: EASE_ENTER }}
          className="min-w-0 flex-1 space-y-0.5"
        >
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void openTrackAlbum(track)}
              title={track.title}
              className="min-w-0 max-w-full cursor-pointer truncate whitespace-nowrap text-left text-display font-bold text-text-primary transition-colors duration-fast hover:underline"
            >
              {track.title}
            </button>
            {track.explicit ? <ExplicitBadge className="shrink-0" /> : null}
          </div>

          <div className="flex min-w-0 items-center gap-1.5 text-body text-text-secondary">
            <button
              type="button"
              onClick={() => void openTrackArtist(track)}
              className="min-w-0 max-w-[55%] shrink-0 cursor-pointer truncate whitespace-nowrap text-left font-medium text-text-secondary transition-colors duration-fast hover:text-text-primary hover:underline"
            >
              {track.artist}
            </button>
            {track.album ? (
              <>
                <span className="shrink-0 text-text-muted/60">/</span>
                <button
                  type="button"
                  onClick={() => void openTrackAlbum(track)}
                  className="min-w-0 flex-1 cursor-pointer truncate whitespace-nowrap text-left text-text-muted transition-colors duration-fast hover:text-text-primary hover:underline"
                >
                  {track.album}
                </button>
              </>
            ) : null}
          </div>
        </m.div>

        <PlayerStageActions track={track} streamInfo={streamInfo} />
      </div>

      {/* Row 2: Full-Span Edge-Aligned Seekbar */}
      <div className="pt-1">
        <PlayerBarSeekBar hasTrack edgeAligned />
      </div>

      {/* Row 3: Minimalist Uniform h-8 Transport & Up Next (Left) + Queue & Volume (Right) */}
      <div className="flex items-center justify-between gap-3 pt-0.5">
        <div className="flex min-w-0 items-center gap-1">
          <Tooltip label={queue.shuffle ? "Shuffle: On (S)" : "Shuffle: Off (S)"}>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void api.toggleShuffle()}
              aria-label="Toggle shuffle"
              className={cn("relative h-8 w-8 rounded-md", queue.shuffle && "text-text-primary")}
            >
              <Shuffle className="h-3.5 w-3.5" strokeWidth={1.7} />
              <ActiveDot visible={queue.shuffle} />
            </Button>
          </Tooltip>

          <Tooltip label="Previous (Shift+Left)">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void api.prevTrack()}
              aria-label="Previous track"
              className="h-8 w-8 rounded-md"
            >
              <SkipBack className="h-4 w-4" strokeWidth={1.7} />
            </Button>
          </Tooltip>

          <Tooltip label={playTooltip}>
            <Button
              variant="primary"
              size="icon"
              onClick={() => void api.togglePlayPause()}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="h-8 w-9 rounded-md shadow-md transition-transform duration-fast active:scale-95"
            >
              <AnimatePresence mode="wait" initial={false}>
                <m.span
                  key={isBusy ? "busy" : isPlaying ? "pause" : "play"}
                  initial={{ opacity: 0, scale: 0.78 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.78 }}
                  transition={{ duration: 0.12 }}
                  className="inline-flex items-center justify-center"
                >
                  {isBusy ? (
                    <Spinner size="md" label="Loading stream" />
                  ) : isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" strokeWidth={1.6} />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" strokeWidth={1.6} />
                  )}
                </m.span>
              </AnimatePresence>
            </Button>
          </Tooltip>

          <Tooltip label="Next (Shift+Right)">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void api.nextTrack()}
              aria-label="Next track"
              className="h-8 w-8 rounded-md"
            >
              <SkipForward className="h-4 w-4" strokeWidth={1.7} />
            </Button>
          </Tooltip>

          <Tooltip label={repeatLabel}>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void api.cycleRepeat()}
              aria-label="Cycle repeat mode"
              className={cn(
                "relative h-8 w-8 rounded-md",
                queue.repeat !== "off" && "text-text-primary",
              )}
            >
              {queue.repeat === "one" ? (
                <Repeat1 className="h-3.5 w-3.5" strokeWidth={1.7} />
              ) : (
                <Repeat className="h-3.5 w-3.5" strokeWidth={1.7} />
              )}
              <ActiveDot visible={queue.repeat !== "off"} />
            </Button>
          </Tooltip>

          <AnimatePresence mode="wait" initial={false}>
            {upNextTrack && nextIdx !== null ? (
              <m.div
                key={upNextTrack.id}
                initial={{ opacity: 0, x: -4 }}
                animate={{
                  opacity: 1,
                  x: 0,
                  transition: { duration: DURATION_CONTROL, ease: EASE_ENTER },
                }}
                exit={{ opacity: 0, transition: { duration: DURATION_MICRO, ease: EASE_EXIT } }}
                className="hidden min-w-0 max-w-xs lg:flex"
              >
                <Tooltip label={`Play next: ${upNextTrack.title} · ${upNextTrack.artist}`}>
                  <button
                    type="button"
                    onClick={() => void api.jumpQueueIndex(nextIdx)}
                    className="group ml-2 inline-flex min-w-0 cursor-pointer items-center gap-1 border-l border-border-subtle/50 pl-3 text-left transition-colors duration-fast"
                  >
                    <span className="truncate text-meta text-text-muted group-hover:text-text-primary">
                      {upNextTrack.title}
                    </span>
                    <ChevronRight
                      className="h-3 w-3 shrink-0 text-text-muted/70 transition-transform duration-fast group-hover:translate-x-0.5 group-hover:text-text-primary"
                      strokeWidth={1.7}
                    />
                  </button>
                </Tooltip>
              </m.div>
            ) : null}
          </AnimatePresence>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Tooltip
            label={
              upcomingCount > 0 ? `Queue · ${upcomingCount} up next (Ctrl+J)` : "Queue (Ctrl+J)"
            }
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleQueue}
              aria-label="Toggle playback queue"
              className={cn(
                "relative h-8 w-8 rounded-md",
                queueOpen && "bg-bg-active text-text-primary",
              )}
            >
              <ListMusic className="h-4 w-4" strokeWidth={1.7} />
              {upcomingCount > 0 ? (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-live" />
              ) : null}
            </Button>
          </Tooltip>

          <div className="hidden items-center sm:flex">
            <PlayerBarVolume variant="canvas" />
          </div>
        </div>
      </div>
    </div>
  );
}
