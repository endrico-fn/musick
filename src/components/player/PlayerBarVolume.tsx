import { Volume1, Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";

import { api } from "@/api/commands";
import { Button } from "@/components/primitives/Button";
import { Slider } from "@/components/primitives/Slider";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { usePlaybackStore } from "@/stores/playback";

const VOLUME_IPC_THROTTLE_MS = 50;

/**
 * Isolated volume slider + mute toggle with mouse-wheel support and throttled IPC.
 */
export function PlayerBarVolume({ variant = "dock" }: { variant?: "dock" | "canvas" }) {
  const volume = usePlaybackStore((s) => s.volume);
  const muted = usePlaybackStore((s) => s.muted);
  const [dragVolumePct, setDragVolumePct] = useState<number | null>(null);
  const lastIpcRef = useRef(0);

  const displayedPct = dragVolumePct ?? (muted ? 0 : Math.round(volume * 100));

  const pushVolume = (pct: number, force = false) => {
    const now = performance.now();
    if (force || now - lastIpcRef.current >= VOLUME_IPC_THROTTLE_MS) {
      lastIpcRef.current = now;
      void api.setVolume(Math.min(1, Math.max(0, pct / 100)));
    }
  };

  return (
    <div
      onWheel={(e) => {
        e.preventDefault();
        const step = e.deltaY < 0 ? 5 : -5;
        const next = Math.min(100, Math.max(0, displayedPct + step));
        setDragVolumePct(null);
        pushVolume(next, true);
      }}
      className={cn(
        "shrink-0 items-center gap-1.5",
        variant === "canvas"
          ? "flex w-28 justify-end"
          : "ml-1 hidden w-26 border-l border-border-subtle/70 pl-2 md:flex",
      )}
    >
      <Tooltip label={muted ? "Unmute" : `Volume ${displayedPct}%`}>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={() => void api.toggleMute()}
          aria-label={muted ? "Unmute" : "Mute"}
        >
          {muted || displayedPct === 0 ? (
            <VolumeX className="h-3.5 w-3.5" strokeWidth={1.7} />
          ) : displayedPct <= 50 ? (
            <Volume1 className="h-3.5 w-3.5" strokeWidth={1.7} />
          ) : (
            <Volume2 className="h-3.5 w-3.5" strokeWidth={1.7} />
          )}
        </Button>
      </Tooltip>
      <Slider
        value={displayedPct}
        max={100}
        step={1}
        ariaLabel="Volume"
        onValueChange={(pct) => {
          setDragVolumePct(pct);
          pushVolume(pct);
        }}
        onValueCommit={(pct) => {
          setDragVolumePct(null);
          pushVolume(pct, true);
        }}
      />
    </div>
  );
}
