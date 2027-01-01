import { type PointerEvent, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import { cn } from "@/lib/cn";
import { formatMs } from "@/lib/format";
import { getInterpolatedPositionMs, usePlaybackStore } from "@/stores/playback";

/**
 * Full-width interactive top-edge console timeline rail.
 * Drives 60fps visual progress via GPU `transform: scaleX(...)` with zero React re-renders.
 */
export function ConsoleTimelineRail({
  hasTrack,
  active = true,
}: {
  hasTrack: boolean;
  active?: boolean;
}) {
  const isPlaying = usePlaybackStore((s) => s.status.kind === "playing");
  const isConnecting = usePlaybackStore(
    (s) => s.status.kind === "loading" || s.status.kind === "buffering",
  );
  const durationMs = usePlaybackStore((s) => s.durationMs);

  const railRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const draggingRef = useRef(false);
  const [hoverState, setHoverState] = useState<{ ratio: number; ms: number } | null>(null);

  const interactive = hasTrack && durationMs > 0;

  useEffect(() => {
    const paintRatio = (ms: number, dur: number) => {
      if (!fillRef.current) return;
      const ratio = dur > 0 ? Math.min(1, Math.max(0, ms / dur)) : 0;
      fillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      railRef.current?.setAttribute("aria-valuenow", String(Math.round(ms)));
    };

    const initial = usePlaybackStore.getState();
    if (!draggingRef.current) {
      paintRatio(getInterpolatedPositionMs(initial), initial.durationMs);
    }

    const unsub = usePlaybackStore.subscribe((state, prev) => {
      if (draggingRef.current) return;
      if (
        state.positionMs !== prev.positionMs ||
        state.durationMs !== prev.durationMs ||
        state.track?.id !== prev.track?.id
      ) {
        paintRatio(getInterpolatedPositionMs(state), state.durationMs);
      }
    });

    if (!isPlaying || !active || durationMs <= 0) {
      return unsub;
    }
    let rafId = 0;
    const tick = () => {
      if (!draggingRef.current) {
        const s = usePlaybackStore.getState();
        paintRatio(getInterpolatedPositionMs(s), s.durationMs);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      unsub();
      window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, active, durationMs]);

  const computeFromEvent = (
    e: PointerEvent<HTMLDivElement>,
  ): { ratio: number; ms: number } | null => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || durationMs <= 0) return null;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    return { ratio, ms: Math.round(ratio * durationMs) };
  };

  const commitSeek = (ms: number, ratio: number) => {
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    usePlaybackStore.getState().setPendingSeek(ms);
    void api.seekMs(ms);
  };

  const tooltipPct = hoverState ? Math.min(96, Math.max(4, hoverState.ratio * 100)) : 0;

  return (
    <div
      ref={railRef}
      role="slider"
      tabIndex={interactive ? 0 : -1}
      aria-label="Playback timeline"
      aria-valuemin={0}
      aria-valuemax={Math.max(durationMs, 0)}
      aria-valuenow={0}
      onPointerDown={(e) => {
        if (!interactive) return;
        const hit = computeFromEvent(e);
        if (!hit) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        draggingRef.current = true;
        setHoverState(hit);
        if (fillRef.current) {
          fillRef.current.style.transform = `scaleX(${hit.ratio.toFixed(4)})`;
        }
      }}
      onPointerMove={(e) => {
        if (!interactive) return;
        const hit = computeFromEvent(e);
        if (!hit) return;
        setHoverState(hit);
        if (draggingRef.current && fillRef.current) {
          fillRef.current.style.transform = `scaleX(${hit.ratio.toFixed(4)})`;
        }
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        const hit = computeFromEvent(e);
        if (hit) commitSeek(hit.ms, hit.ratio);
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
        setHoverState(null);
      }}
      onPointerLeave={() => {
        if (!draggingRef.current) setHoverState(null);
      }}
      className={cn(
        "group absolute inset-x-0 top-0 z-40 flex h-[9px] items-start",
        interactive ? "cursor-pointer" : "pointer-events-none",
      )}
    >
      {hoverState ? (
        <span
          style={{ left: `${tooltipPct}%` }}
          className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-sm border border-border-strong bg-bg-elevated px-1.5 py-0.5 font-mono text-meta tabular-nums text-text-primary shadow-lg"
        >
          {formatMs(hoverState.ms)}
        </span>
      ) : null}

      <div className="relative h-[2px] w-full overflow-hidden bg-border-subtle/90 transition-[height] duration-fast group-hover:h-[4px]">
        {isConnecting ? (
          <span className="seekbar-indeterminate" />
        ) : (
          <span
            ref={fillRef}
            style={{ transform: "scaleX(0)" }}
            className="console-rail-fill block h-full w-full bg-accent"
          />
        )}
      </div>
    </div>
  );
}

export function ConsoleTimeReadout({ active = true }: { active?: boolean }) {
  const isPlaying = usePlaybackStore((s) => s.status.kind === "playing");
  const durationMs = usePlaybackStore((s) => s.durationMs);
  const [shownSec, setShownSec] = useState(() =>
    Math.floor(getInterpolatedPositionMs(usePlaybackStore.getState()) / 1000),
  );

  useEffect(() => {
    const sync = () => {
      const next = Math.floor(getInterpolatedPositionMs(usePlaybackStore.getState()) / 1000);
      setShownSec((prev) => (prev === next ? prev : next));
    };
    sync();
    const unsub = usePlaybackStore.subscribe((state, prev) => {
      if (state.positionMs !== prev.positionMs || state.track?.id !== prev.track?.id) {
        const next = Math.floor(getInterpolatedPositionMs(state) / 1000);
        setShownSec((p) => (p === next ? p : next));
      }
    });
    if (!isPlaying || !active) return unsub;
    const id = window.setInterval(sync, 350);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, [isPlaying, active]);

  return (
    <span className="hidden shrink-0 font-mono text-meta tabular-nums text-text-muted lg:inline">
      {formatMs(shownSec * 1000)}
      <span className="mx-1 opacity-40">/</span>
      {formatMs(durationMs)}
    </span>
  );
}
