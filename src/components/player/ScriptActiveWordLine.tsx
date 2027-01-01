import { useEffect, useMemo, useRef } from "react";

import type { LyricWord } from "@/api/types";
import { isNoSpaceScript } from "@/lib/text-metrics";
import { getInterpolatedAudioPositionMs, usePlaybackStore } from "@/stores/playback";

/**
 * Word-level highlighter for Script mode; pauses RAF completely when inactive.
 */
export function ScriptActiveWordLine({
  words,
  offsetMs,
  active,
}: {
  words: LyricWord[];
  offsetMs: number;
  active: boolean;
}) {
  const containerRef = useRef<HTMLSpanElement>(null);

  const wordEntries = useMemo(() => {
    const counts = new Map<string, number>();
    return words.map((word, idx) => {
      const base = `${word.time_ms}-${word.text}`;
      const occ = (counts.get(base) ?? 0) + 1;
      counts.set(base, occ);
      const previous = idx > 0 ? words[idx - 1] : undefined;
      const hasLeadingSpace =
        previous !== undefined &&
        !/\s$/.test(previous.text) &&
        !isNoSpaceScript(previous.text) &&
        !isNoSpaceScript(word.text);
      return { word, hasLeadingSpace, key: `${base}#${occ}` };
    });
  }, [words]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || words.length === 0 || !active) return;
    const spans = Array.from(root.children) as HTMLSpanElement[];
    const startTimes = words.map((w) => w.time_ms);
    let rafId = 0;

    const paint = () => {
      const state = usePlaybackStore.getState();
      const tMs = getInterpolatedAudioPositionMs(state) + offsetMs;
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
  }, [words, offsetMs, active]);

  return (
    <span ref={containerRef} dir="auto" className="block text-section font-semibold leading-snug">
      {wordEntries.map(({ word, hasLeadingSpace, key }) => (
        <span key={key} className="transition-opacity duration-fast">
          {hasLeadingSpace ? " " : ""}
          {word.text}
        </span>
      ))}
    </span>
  );
}
