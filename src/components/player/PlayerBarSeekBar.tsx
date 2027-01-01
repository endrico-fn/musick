import { type PointerEvent, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import { Slider } from "@/components/primitives/Slider";
import { formatMs } from "@/lib/format";
import { getInterpolatedPositionMs, usePlaybackStore } from "@/stores/playback";

export function PlayerBarSeekBar({
  hasTrack,
  edgeAligned = false,
  active = true,
}: {
  hasTrack: boolean;
  edgeAligned?: boolean;
  active?: boolean;
}) {
  const isPlaying = usePlaybackStore((s) => s.status.kind === "playing");
  const isConnecting = usePlaybackStore(
    (s) => s.status.kind === "loading" || s.status.kind === "buffering",
  );
  const durationMs = usePlaybackStore((s) => s.durationMs);

  const [displayMs, setDisplayMs] = useState(() =>
    getInterpolatedPositionMs(usePlaybackStore.getState()),
  );
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{ ratio: number; ms: number } | null>(null);
  const trackWrapRef = useRef<HTMLDivElement>(null);
  const cachedRectRef = useRef<DOMRect | null>(null);

  useEffect(() => {
    let lastBucket = Math.floor(getInterpolatedPositionMs(usePlaybackStore.getState()) / 250);
    setDisplayMs(getInterpolatedPositionMs(usePlaybackStore.getState()));

    const unsub = usePlaybackStore.subscribe((state, prev) => {
      if (
        state.track?.id !== prev.track?.id ||
        state.status.kind !== prev.status.kind ||
        (!isPlaying && state.positionMs !== prev.positionMs) ||
        Math.abs(state.positionMs - prev.positionMs) > 600
      ) {
        const nextMs = getInterpolatedPositionMs(state);
        lastBucket = Math.floor(nextMs / 250);
        setDisplayMs(nextMs);
      }
    });

    if (!isPlaying || !active) return unsub;
    const id = window.setInterval(() => {
      const nextMs = getInterpolatedPositionMs(usePlaybackStore.getState());
      const bucket = Math.floor(nextMs / 250);
      if (bucket !== lastBucket) {
        lastBucket = bucket;
        setDisplayMs(nextMs);
      }
    }, 250);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, [isPlaying, active]);

  const shownPos = scrubMs ?? displayMs;
  const interactive = hasTrack && durationMs > 0;
  const activeTooltip =
    scrubMs !== null && durationMs > 0
      ? { ratio: Math.min(1, Math.max(0, scrubMs / durationMs)), ms: scrubMs }
      : hoverPreview;

  const handlePointerEnter = () => {
    cachedRectRef.current = trackWrapRef.current?.getBoundingClientRect() ?? null;
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = cachedRectRef.current ?? trackWrapRef.current?.getBoundingClientRect() ?? null;
    if (!rect || rect.width <= 0) return;
    cachedRectRef.current = rect;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ms = Math.round(ratio * durationMs);
    setHoverPreview((prev) =>
      prev && Math.abs(prev.ms - ms) < 250 && Math.abs(prev.ratio - ratio) < 0.004
        ? prev
        : { ratio, ms },
    );
  };

  const tooltipLeftPct = activeTooltip ? Math.min(94, Math.max(6, activeTooltip.ratio * 100)) : 0;

  return (
    <div className="flex w-full items-center gap-2.5">
      <span
        className={
          edgeAligned
            ? "shrink-0 font-mono text-meta tabular-nums text-text-muted"
            : "w-10 text-right font-mono text-meta tabular-nums text-text-muted"
        }
      >
        {formatMs(shownPos)}
      </span>

      <div
        ref={trackWrapRef}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          cachedRectRef.current = null;
          setHoverPreview(null);
        }}
        className="relative flex flex-1 items-center"
      >
        {activeTooltip ? (
          <span
            style={{ left: `${tooltipLeftPct}%` }}
            className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-sm border border-border-strong bg-bg-elevated px-1.5 py-0.5 font-mono text-meta tabular-nums text-text-primary shadow-lg"
          >
            {formatMs(activeTooltip.ms)}
          </span>
        ) : null}

        {isConnecting ? (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-bg-active">
            <span className="seekbar-indeterminate" />
          </div>
        ) : null}

        <Slider
          value={shownPos}
          max={Math.max(durationMs, 1000)}
          step={100}
          disabled={!interactive}
          alwaysShowThumb={edgeAligned}
          ariaLabel="Playback position"
          className={isConnecting && durationMs === 0 ? "opacity-0" : undefined}
          onValueChange={setScrubMs}
          onValueCommit={(ms) => {
            usePlaybackStore.getState().setPendingSeek(ms);
            setDisplayMs(ms);
            setScrubMs(null);
            void api.seekMs(ms);
          }}
        />
      </div>

      <span
        className={
          edgeAligned
            ? "shrink-0 text-right font-mono text-meta tabular-nums text-text-muted"
            : "w-10 font-mono text-meta tabular-nums text-text-muted"
        }
      >
        {formatMs(durationMs)}
      </span>
    </div>
  );
}
