import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import { api } from "@/api/commands";
import type { PlaybackStatus, RepeatMode } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Spinner } from "@/components/primitives/Spinner";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";

interface PlayerBarTransportProps {
  hasTrack: boolean;
  status: PlaybackStatus;
  shuffle: boolean;
  repeat: RepeatMode;
}

export function PlayerBarTransport({ hasTrack, status, shuffle, repeat }: PlayerBarTransportProps) {
  const isPlaying = status.kind === "playing";
  const isBusy = status.kind === "loading" || status.kind === "buffering";
  const repeatLabel =
    repeat === "one" ? "Repeat: One (R)" : repeat === "all" ? "Repeat: All (R)" : "Repeat: Off (R)";
  const playTooltip =
    status.kind === "buffering"
      ? `Buffering (${status.percent}%)`
      : status.kind === "loading"
        ? "Loading stream…"
        : isPlaying
          ? "Pause (Space)"
          : "Play (Space)";
  const iconKey = isBusy ? "busy" : isPlaying ? "pause" : "play";

  return (
    <div className="flex items-center justify-center gap-1.5">
      <Tooltip label={shuffle ? "Shuffle: On (S)" : "Shuffle: Off (S)"}>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => void api.toggleShuffle()}
          aria-label="Toggle shuffle"
          aria-pressed={shuffle}
          className={cn(shuffle && "bg-bg-active/90 text-text-primary")}
        >
          <Shuffle className="h-3.5 w-3.5" strokeWidth={1.7} />
        </Button>
      </Tooltip>

      <Tooltip label="Previous (Shift+Left)">
        <Button
          variant="ghost"
          size="iconSm"
          disabled={!hasTrack}
          onClick={() => void api.prevTrack()}
          aria-label="Previous track"
        >
          <SkipBack className="h-4 w-4" strokeWidth={1.7} />
        </Button>
      </Tooltip>

      <Tooltip label={playTooltip}>
        <Button
          variant="primary"
          size="icon"
          disabled={!hasTrack}
          onClick={() => void api.togglePlayPause()}
          aria-label={isPlaying ? "Pause" : "Play"}
          className="h-8 w-10 rounded-md shadow-md transition-transform duration-fast active:scale-95"
        >
          <AnimatePresence mode="wait" initial={false}>
            <m.span
              key={iconKey}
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
          size="iconSm"
          disabled={!hasTrack}
          onClick={() => void api.nextTrack()}
          aria-label="Next track"
        >
          <SkipForward className="h-4 w-4" strokeWidth={1.7} />
        </Button>
      </Tooltip>

      <Tooltip label={repeatLabel}>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => void api.cycleRepeat()}
          aria-label="Cycle repeat mode"
          aria-pressed={repeat !== "off"}
          className={cn(repeat !== "off" && "bg-bg-active/90 text-text-primary")}
        >
          {repeat === "one" ? (
            <Repeat1 className="h-3.5 w-3.5" strokeWidth={1.7} />
          ) : (
            <Repeat className="h-3.5 w-3.5" strokeWidth={1.7} />
          )}
        </Button>
      </Tooltip>
    </div>
  );
}
