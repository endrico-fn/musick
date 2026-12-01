import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useState } from "react";

import { api } from "@/api/commands";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { Badge } from "@/components/primitives/Badge";
import { Button } from "@/components/primitives/Button";
import { Slider } from "@/components/primitives/Slider";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { formatMs, formatStreamBadge } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function PlayerBar() {
  const status = usePlaybackStore((s) => s.status);
  const track = usePlaybackStore((s) => s.track);
  const positionMs = usePlaybackStore((s) => s.positionMs);
  const durationMs = usePlaybackStore((s) => s.durationMs);
  const volume = usePlaybackStore((s) => s.volume);
  const muted = usePlaybackStore((s) => s.muted);
  const streamInfo = usePlaybackStore((s) => s.streamInfo);
  const queue = usePlaybackStore((s) => s.queue);

  const liked = useLibraryStore((s) => (track ? s.likedIds.has(track.id) : false));
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const navigate = useNavigationStore((s) => s.navigate);
  const currentRoute = useNavigationStore((s) => s.current);
  const sidePanelOpen = useUiStore((s) => s.sidePanelOpen);
  const sidePanelTab = useUiStore((s) => s.sidePanelTab);
  const toggleSidePanel = useUiStore((s) => s.toggleSidePanel);

  const [scrubMs, setScrubMs] = useState<number | null>(null);

  const displayPos = scrubMs ?? positionMs;
  const isPlaying = status.kind === "playing";
  const isBusy = status.kind === "loading" || status.kind === "buffering";
  const streamBadge = formatStreamBadge(streamInfo);

  return (
    <footer className="grid h-18 shrink-0 grid-cols-[minmax(220px,1fr)_minmax(340px,1.5fr)_minmax(220px,1fr)] items-center gap-4 border-t border-border-subtle bg-bg-surface px-4">
      {/* Left: Active Track */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => navigate({ page: "player" })}
          aria-label="Open expanded player"
          className="group relative cursor-pointer"
        >
          <ArtworkFrame
            src={track?.thumbnail_url}
            alt={track?.title ?? "No track"}
            variant="square"
            sourceKind={track?.source_kind}
            aspect={track?.artwork_aspect}
            rounded="md"
            className="h-11 w-11"
          />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-medium text-text-primary">
            {track ? track.title : "Idle"}
          </p>
          <p className="truncate text-meta text-text-secondary">
            {track ? track.artist : "Select a track to begin pure-audio playback"}
          </p>
        </div>

        {track ? (
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => void toggleLike(track)}
            aria-label={liked ? "Unlike active track" : "Like active track"}
          >
            <Heart
              className={cn("h-4 w-4", liked && "fill-text-primary text-text-primary")}
              strokeWidth={1.6}
            />
          </Button>
        ) : null}
      </div>

      {/* Center: Transport & Seek */}
      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-1.5">
          <Tooltip label="Shuffle">
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => void api.toggleShuffle()}
              aria-label="Toggle shuffle"
              className={cn(queue.shuffle && "text-text-primary")}
            >
              <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} />
            </Button>
          </Tooltip>

          <Tooltip label="Previous">
            <Button
              variant="ghost"
              size="iconSm"
              disabled={!track}
              onClick={() => void api.prevTrack()}
              aria-label="Previous track"
            >
              <SkipBack className="h-4 w-4" strokeWidth={1.6} />
            </Button>
          </Tooltip>

          <Button
            variant="primary"
            size="icon"
            disabled={!track}
            onClick={() => void api.togglePlayPause()}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="rounded-full"
          >
            {isBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.8} />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" strokeWidth={1.6} />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" strokeWidth={1.6} />
            )}
          </Button>

          <Tooltip label="Next">
            <Button
              variant="ghost"
              size="iconSm"
              disabled={!track}
              onClick={() => void api.nextTrack()}
              aria-label="Next track"
            >
              <SkipForward className="h-4 w-4" strokeWidth={1.6} />
            </Button>
          </Tooltip>

          <Tooltip label={`Repeat: ${queue.repeat}`}>
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => void api.cycleRepeat()}
              aria-label="Cycle repeat mode"
              className={cn(queue.repeat !== "off" && "text-text-primary")}
            >
              {queue.repeat === "one" ? (
                <Repeat1 className="h-3.5 w-3.5" strokeWidth={1.6} />
              ) : (
                <Repeat className="h-3.5 w-3.5" strokeWidth={1.6} />
              )}
            </Button>
          </Tooltip>
        </div>

        <div className="flex w-full max-w-lg items-center gap-2.5">
          <span className="w-10 text-right font-mono text-meta tabular-nums text-text-muted">
            {formatMs(displayPos)}
          </span>
          <Slider
            value={displayPos}
            max={Math.max(durationMs, 1000)}
            step={250}
            disabled={!track || durationMs === 0}
            ariaLabel="Playback position"
            onValueChange={setScrubMs}
            onValueCommit={(ms) => {
              setScrubMs(null);
              void api.seekMs(ms);
            }}
          />
          <span className="w-10 font-mono text-meta tabular-nums text-text-muted">
            {formatMs(durationMs)}
          </span>
        </div>
      </div>

      {/* Right: Codec Telemetry, Drawers & Volume */}
      <div className="flex items-center justify-end gap-1.5">
        {streamBadge ? (
          <Badge variant="neutral" className="hidden xl:inline-flex">
            {streamBadge}
          </Badge>
        ) : null}

        <Tooltip label="Lyrics (Ctrl+L)">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => toggleSidePanel("lyrics")}
            aria-label="Toggle lyrics"
            className={cn(
              sidePanelOpen && sidePanelTab === "lyrics" && "bg-bg-active text-text-primary",
            )}
          >
            <Mic2 className="h-3.5 w-3.5" strokeWidth={1.6} />
          </Button>
        </Tooltip>

        <Tooltip label="Queue (Ctrl+J)">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => toggleSidePanel("queue")}
            aria-label="Toggle queue"
            className={cn(
              sidePanelOpen && sidePanelTab === "queue" && "bg-bg-active text-text-primary",
            )}
          >
            <ListMusic className="h-3.5 w-3.5" strokeWidth={1.6} />
          </Button>
        </Tooltip>

        <Tooltip label="Expanded Player">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => navigate({ page: "player" })}
            aria-label="Open full player"
            className={cn(currentRoute.page === "player" && "bg-bg-active text-text-primary")}
          >
            <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.6} />
          </Button>
        </Tooltip>

        <div className="ml-1 flex w-24 items-center gap-1.5">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => void api.toggleMute()}
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted || volume === 0 ? (
              <VolumeX className="h-3.5 w-3.5" strokeWidth={1.6} />
            ) : (
              <Volume2 className="h-3.5 w-3.5" strokeWidth={1.6} />
            )}
          </Button>
          <Slider
            value={muted ? 0 : Math.round(volume * 100)}
            max={100}
            step={1}
            ariaLabel="Volume"
            onValueChange={(pct) => void api.setVolume(pct / 100)}
          />
        </div>
      </div>
    </footer>
  );
}
