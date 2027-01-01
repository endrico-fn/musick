import { useLayoutEffect, useMemo, useRef } from "react";

import type { LyricLine } from "@/api/types";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { usePlaybackStore } from "@/stores/playback";

import { ScriptActiveWordLine } from "./ScriptActiveWordLine";

interface ScriptLyricsViewProps {
  synced: LyricLine[];
  plainLines: string[];
  translatedSynced: string[] | null;
  translatedPlain: string[] | null;
  active?: boolean;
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
  const len = synced.length;
  if (len === 0) return -1;
  const pos = positionMs + offsetMs;
  let lo = 0;
  let hi = len - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const line = synced[mid];
    if (line && line.time_ms <= pos) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

export function ScriptLyricsView({
  synced,
  plainLines,
  translatedSynced,
  translatedPlain,
  active = true,
  onSeekMs,
}: ScriptLyricsViewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const pauseAutoScrollUntilRef = useRef(0);
  const scrollInitRef = useRef<{ synced: LyricLine[]; done: boolean }>({ synced, done: false });

  const lyricsOffsetMs = usePlaybackStore((s) => s.lyricsOffsetMs);
  const resetLyricsOffset = usePlaybackStore((s) => s.resetLyricsOffset);
  const activeIndex = usePlaybackStore((s) =>
    active ? findScriptActiveIndex(synced, s.audioPositionMs, s.lyricsOffsetMs) : -1,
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

  const wasActiveRef = useRef(active);
  useLayoutEffect(() => {
    const isNewTrack = scrollInitRef.current.synced !== synced;
    if (isNewTrack) scrollInitRef.current = { synced, done: false };
    const becameActive = active && !wasActiveRef.current;
    wasActiveRef.current = active;
    if (!active || activeIndex < 0) return;
    const snap = !scrollInitRef.current.done || becameActive;
    if (!snap && performance.now() < pauseAutoScrollUntilRef.current) return;
    const viewport = viewportRef.current;
    const target = activeRef.current;
    if (!viewport || !target) return;
    const vpRect = viewport.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    const desiredTop =
      viewport.scrollTop + (elRect.top - vpRect.top) - vpRect.height / 2 + elRect.height / 2;
    const clampedTop = Math.max(
      0,
      Math.min(Math.max(0, viewport.scrollHeight - viewport.clientHeight), desiredTop),
    );
    scrollInitRef.current.done = true;
    if (snap) viewport.scrollTop = clampedTop;
    else viewport.scrollTo({ top: clampedTop, behavior: "smooth" });
  }, [activeIndex, synced, active]);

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
                        {["animate-lyric-dot-1", "animate-lyric-dot-2", "animate-lyric-dot-3"].map(
                          (dotAnim) => (
                            <span
                              key={dotAnim}
                              className={cn(
                                "h-1.5 w-1.5 rounded-full bg-text-primary",
                                isActive ? dotAnim : "opacity-35",
                              )}
                            />
                          ),
                        )}
                      </span>
                    ) : isActive && line.words && line.words.length > 0 ? (
                      <ScriptActiveWordLine
                        words={line.words}
                        offsetMs={lyricsOffsetMs}
                        active={active}
                      />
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
