import { AnimatePresence, m } from "motion/react";
import { useEffect, useMemo, useRef } from "react";

import type { LyricLine } from "@/api/types";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { DURATION_MICRO, EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import { usePlaybackStore } from "@/stores/playback";

import { ScriptActiveWordLine } from "./ScriptActiveWordLine";
import { smoothScrollViewportTo } from "./script-lyrics-helpers";

interface ScriptLyricsViewProps {
  synced: LyricLine[];
  plainLines: string[];
  translatedSynced: string[] | null;
  translatedPlain: string[] | null;
  onSeekMs: (ms: number) => void;
}

const MANUAL_SCROLL_PAUSE_MS = 3500;
const LYRIC_SCROLL_DURATION_MS = 360;

function lineOpacityClass(dist: number, hasActive: boolean, isPast: boolean): string {
  if (!hasActive) return "opacity-85";
  if (dist === 0) return "opacity-100";
  if (dist === 1) return isPast ? "opacity-42" : "opacity-56";
  if (dist === 2) return "opacity-30";
  return "opacity-20";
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
  const cancelScrollRef = useRef<(() => void) | null>(null);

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

  useEffect(() => {
    if (activeIndex < 0) return;
    if (performance.now() < pauseAutoScrollUntilRef.current) return;
    const viewport = viewportRef.current;
    const target = activeRef.current;
    if (!viewport || !target) return;

    cancelScrollRef.current?.();
    const vpRect = viewport.getBoundingClientRect();
    const elRect = target.getBoundingClientRect();
    const desiredTop =
      viewport.scrollTop + (elRect.top - vpRect.top) - vpRect.height / 2 + elRect.height / 2;
    cancelScrollRef.current = smoothScrollViewportTo(
      viewport,
      desiredTop,
      LYRIC_SCROLL_DURATION_MS,
    );

    return () => {
      cancelScrollRef.current?.();
      cancelScrollRef.current = null;
    };
  }, [activeIndex]);

  const noteUserScroll = () => {
    cancelScrollRef.current?.();
    cancelScrollRef.current = null;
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
                      "block w-full origin-left cursor-pointer py-1 text-left transition-[opacity,transform,color] duration-lyric ease-utilitarian hover:opacity-100 hover:text-text-primary will-change-transform",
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
                      <ScriptActiveWordLine words={line.words} offsetMs={lyricsOffsetMs} />
                    ) : (
                      // Keep font-weight locked at font-semibold so line width never snaps
                      // when activating or deactivating a row.
                      <span
                        className={cn(
                          "block text-section font-semibold leading-snug transition-colors duration-lyric",
                          isActive && "text-text-primary",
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

      <AnimatePresence>
        {hasSynced && lyricsOffsetMs !== 0 ? (
          <m.div
            key="lyrics-offset-badge"
            initial={{ opacity: 0, scale: 0.9, y: 4 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: 0.18, ease: EASE_ENTER },
            }}
            exit={{
              opacity: 0,
              scale: 0.92,
              y: 2,
              transition: { duration: DURATION_MICRO, ease: EASE_EXIT },
            }}
            className="absolute right-4 bottom-3 sm:right-6"
          >
            <Tooltip label="Click to reset sync offset ([ / ] ±100ms)">
              <button
                type="button"
                onClick={resetLyricsOffset}
                className="cursor-pointer rounded-full border border-border-subtle/80 bg-bg-elevated/85 px-2.5 py-1 font-mono text-meta tabular-nums text-text-secondary transition-[color,background-color,border-color,transform] duration-fast hover:border-border-strong hover:text-text-primary active:scale-95"
              >
                Offset {lyricsOffsetMs > 0 ? `+${lyricsOffsetMs}` : lyricsOffsetMs}ms
              </button>
            </Tooltip>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
