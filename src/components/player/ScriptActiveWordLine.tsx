import { useLayoutEffect, useMemo, useRef } from "react";

import type { LyricWord } from "@/api/types";
import { getInterpolatedPositionMs, usePlaybackStore } from "@/stores/playback";

/**
 * Renders word-by-word opacity progression for the active synced lyric line.
 * Paints synchronously in `useLayoutEffect` and initializes inline opacity on
 * first render so upcoming words never flash bright for a frame on activation.
 */
export function ScriptActiveWordLine({
  words,
  offsetMs,
}: {
  words: LyricWord[];
  offsetMs: number;
}) {
  const containerRef = useRef<HTMLSpanElement>(null);

  const wordEntries = useMemo(() => {
    const counts = new Map<string, number>();
    return words.map((word, idx) => {
      const base = `${word.time_ms}-${word.text}`;
      const occ = (counts.get(base) ?? 0) + 1;
      counts.set(base, occ);
      return { word, hasLeadingSpace: idx > 0, key: `${base}#${occ}` };
    });
  }, [words]);

  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root || words.length === 0) return;
    const spans = Array.from(root.children) as HTMLSpanElement[];
    const startTimes = words.map((w) => w.time_ms);
    let rafId = 0;

    const paint = () => {
      const state = usePlaybackStore.getState();
      const tMs = getInterpolatedPositionMs(state) + offsetMs + 60;
      for (let i = 0; i < spans.length; i++) {
        const span = spans[i];
        const startMs = startTimes[i];
        if (span && startMs !== undefined) {
          span.style.opacity = tMs >= startMs ? "1" : "0.42";
        }
      }
      if (state.status.kind === "playing") {
        rafId = window.requestAnimationFrame(paint);
      } else {
        rafId = 0;
      }
    };

    paint();
    const unsub = usePlaybackStore.subscribe((st) => {
      if (st.status.kind === "playing" && rafId === 0) {
        rafId = window.requestAnimationFrame(paint);
      } else if (st.status.kind !== "playing") {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        paint();
      }
    });

    return () => {
      unsub();
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [words, offsetMs]);

  const initialPosMs = getInterpolatedPositionMs(usePlaybackStore.getState()) + offsetMs + 60;

  return (
    <span ref={containerRef} dir="auto" className="block text-section font-semibold leading-snug">
      {wordEntries.map(({ word, hasLeadingSpace, key }) => (
        <span
          key={key}
          style={{ opacity: initialPosMs >= word.time_ms ? 1 : 0.42 }}
          className="transition-opacity duration-fast ease-utilitarian"
        >
          {hasLeadingSpace ? " " : ""}
          {word.text}
        </span>
      ))}
    </span>
  );
}
