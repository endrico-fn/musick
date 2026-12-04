import { useEffect, useMemo, useRef } from "react";

import type { LyricLine, LyricWord } from "@/api/types";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { getInterpolatedPositionMs, usePlaybackStore } from "@/stores/playback";

interface ScriptLyricsViewProps {
  synced: LyricLine[];
  plainLines: string[];
  translatedSynced: string[] | null;
  translatedPlain: string[] | null;
  onSeekMs: (ms: number) => void;
}

const MANUAL_SCROLL_PAUSE_MS = 3500;

function lineOpacityClass(dist: number, hasActive: boolean, isPast: boolean): string {
  if (!hasActive) return "opacity-85";
  if (dist === 0) return "opacity-100";
  if (dist === 1) return isPast ? "opacity-45" : "opacity-60";
  if (dist === 2) return "opacity-35";
  return "opacity-22";
}

function findScriptActiveIndex(synced: LyricLine[], positionMs: number, offsetMs: number): number {
  if (synced.length === 0) return -1;
  const pos = positionMs + offsetMs + 150;
  let idx = -1;
  for (let i = 0; i < synced.length; i++) {
    const line = synced[i];
    if (line && line.time_ms <= pos) {
      idx = i;
    } else {
      break;
    }
  }
  return idx;
}

function ActiveWordLine({ words, offsetMs }: { words: LyricWord[]; offsetMs: number }) {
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

  useEffect(() => {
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

export function ScriptLyricsView({
  synced,
  plainLines,
  translatedSynced,
  translatedPlain,
  onSeekMs,
}: ScriptLyricsViewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const pauseAutoScrollUntilRef = useRef(0);

  const lyricsOffsetMs = usePlaybackStore((s) => s.lyricsOffsetMs);
  const resetLyricsOffset = usePlaybackStore((s) => s.resetLyricsOffset);
  const activeIndex = usePlaybackStore((s) =>
    findScriptActiveIndex(synced, s.positionMs, s.lyricsOffsetMs),
  );

  const syncedEntries = useMemo(() => {
    const counts = new Map<string, number>();
    return synced.map((line, idx) => {
      const base = `${line.time_ms}-${line.text}`;
      const occ = (counts.get(base) ?? 0) + 1;
      counts.set(base, occ);
      return { line, idx, key: `${base}#${occ}` };
    });
  }, [synced]);

  const plainEntries = useMemo(() => {
    const counts = new Map<string, number>();
    return plainLines.map((text, idx) => {
      const occ = (counts.get(text) ?? 0) + 1;
      counts.set(text, occ);
      return { text, idx, key: `${text || "blank"}#${occ}` };
    });
  }, [plainLines]);

  // Scroll strictly within the lyrics ScrollArea viewport — NEVER use `scrollIntoView()`,
  // which propagates to outer `overflow-hidden` ancestors at the end of a song and lifts the UI.
  useEffect(() => {
    if (activeIndex < 0) return;
    if (performance.now() < pauseAutoScrollUntilRef.current) return;
    const viewport = viewportRef.current;
    const target = activeRef.current;
    if (!viewport || !target) return;

    const vpRect = viewport.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    const desiredTop =
      viewport.scrollTop + (elRect.top - vpRect.top) - vpRect.height / 2 + elRect.height / 2;
    const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    const clampedTop = Math.max(0, Math.min(maxScroll, desiredTop));
    viewport.scrollTo({ top: clampedTop, behavior: "smooth" });
  }, [activeIndex]);

  const noteUserScroll = () => {
    pauseAutoScrollUntilRef.current = performance.now() + MANUAL_SCROLL_PAUSE_MS;
  };

  const hasSynced = syncedEntries.length > 0;

  return (
    <div className="relative h-full w-full overflow-clip">
      <ScrollArea viewportRef={viewportRef} className="lyrics-mask h-full w-full">
        <div
          onWheel={noteUserScroll}
          onTouchStart={noteUserScroll}
          className="space-y-4 pt-8 pb-36 pr-2 pl-0 sm:pr-4"
        >
          {hasSynced
            ? syncedEntries.map(({ line, idx, key }) => {
                const isActive = idx === activeIndex;
                const isPast = activeIndex >= 0 && idx < activeIndex;
                const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : 0;
                const isGap = line.text === "• • •" || line.text === "...";
                const translatedLine = translatedSynced ? translatedSynced[idx] : null;
                const showTranslated =
                  Boolean(translatedLine) && translatedLine?.trim() !== line.text.trim() && !isGap;

                return (
                  <button
                    key={key}
                    ref={isActive ? activeRef : undefined}
                    type="button"
                    dir="auto"
                    onClick={() => {
                      pauseAutoScrollUntilRef.current = 0;
                      onSeekMs(line.time_ms);
                    }}
                    className={cn(
                      "block w-full origin-left cursor-pointer py-1 text-left transition-[opacity,transform,color] duration-view ease-utilitarian hover:opacity-100 hover:text-text-primary",
                      lineOpacityClass(dist, activeIndex >= 0, isPast),
                      isActive
                        ? "scale-[1.015] text-text-primary"
                        : activeIndex < 0
                          ? "scale-100 text-text-primary/85"
                          : "scale-100 text-text-secondary",
                    )}
                  >
                    {isGap ? (
                      <span
                        role="img"
                        aria-label="Instrumental interlude"
                        className="inline-flex items-center gap-1.5 py-2"
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full bg-text-primary",
                            isActive ? "animate-lyric-dot-1" : "opacity-35",
                          )}
                        />
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full bg-text-primary",
                            isActive ? "animate-lyric-dot-2" : "opacity-35",
                          )}
                        />
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full bg-text-primary",
                            isActive ? "animate-lyric-dot-3" : "opacity-35",
                          )}
                        />
                      </span>
                    ) : isActive && line.words && line.words.length > 0 ? (
                      <ActiveWordLine words={line.words} offsetMs={lyricsOffsetMs} />
                    ) : (
                      <span
                        className={cn(
                          "block text-section leading-snug transition-colors duration-view",
                          isActive ? "font-semibold text-text-primary" : "font-medium",
                        )}
                      >
                        {line.text}
                      </span>
                    )}

                    {showTranslated ? (
                      <span
                        dir="auto"
                        className={cn(
                          "mt-1 block text-body font-normal leading-snug transition-colors duration-normal",
                          isActive ? "text-text-secondary" : "text-text-muted",
                        )}
                      >
                        {translatedLine}
                      </span>
                    ) : null}
                  </button>
                );
              })
            : plainEntries.map(({ text, idx, key }) => {
                const translatedLine = translatedPlain ? translatedPlain[idx] : null;
                const showTranslated =
                  Boolean(translatedLine) && translatedLine?.trim() !== text.trim();
                if (!text.trim()) {
                  return <div key={key} className="h-3" />;
                }
                return (
                  <div key={key} dir="auto" className="py-0.5">
                    <p className="text-section font-medium leading-snug text-text-primary/90">
                      {text}
                    </p>
                    {showTranslated ? (
                      <p className="mt-1 text-body text-text-muted">{translatedLine}</p>
                    ) : null}
                  </div>
                );
              })}
        </div>
      </ScrollArea>

      {hasSynced && lyricsOffsetMs !== 0 ? (
        <div className="absolute right-4 bottom-3 sm:right-6">
          <Tooltip label="Click to reset sync offset ([ / ] ±100ms)">
            <button
              type="button"
              onClick={resetLyricsOffset}
              className="cursor-pointer rounded-full border border-border-subtle/80 bg-bg-elevated/85 px-2.5 py-1 font-mono text-meta tabular-nums text-text-secondary transition-colors duration-fast hover:border-border-strong hover:text-text-primary"
            >
              Offset {lyricsOffsetMs > 0 ? `+${lyricsOffsetMs}` : lyricsOffsetMs}ms
            </button>
          </Tooltip>
        </div>
      ) : null}
    </div>
  );
}
