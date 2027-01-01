import { useEffect, useMemo, useRef, useState } from "react";

import type { LyricLine } from "@/api/types";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { buildKineticStanzas, createKineticClock, findActiveStanza } from "@/lib/kinetic-lyrics";
import { createCanvasTextMeasurer } from "@/lib/kinetic-measure";
import { getInterpolatedPositionMs, usePlaybackStore } from "@/stores/playback";

import {
  type MountedWordEl,
  mountKineticStanzaDom,
  paintKineticWordOpacities,
} from "./kinetic-dom";
import { UnsyncedLyricsFallback } from "./UnsyncedLyricsFallback";

interface KineticLyricsViewProps {
  synced: LyricLine[];
  plainLines: string[];
  translatedSynced: string[] | null;
  translatedPlain: string[] | null;
  onSeekMs: (ms: number) => void;
}

export function KineticLyricsView({
  synced,
  plainLines,
  translatedSynced,
  translatedPlain,
  onSeekMs,
}: KineticLyricsViewProps) {
  const durationSec = usePlaybackStore((s) => s.durationMs / 1000);
  const syncOffsetMs = usePlaybackStore((s) => s.lyricsOffsetMs);
  const resetLyricsOffset = usePlaybackStore((s) => s.resetLyricsOffset);

  const stageRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const stanzaBlockRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const onSeekRef = useRef(onSeekMs);
  onSeekRef.current = onSeekMs;
  const hasTranslation = Boolean(translatedSynced);
  const hasTranslationRef = useRef(hasTranslation);
  hasTranslationRef.current = hasTranslation;
  const remountActiveRef = useRef<(() => void) | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);

  const [activeSourceIdx, setActiveSourceIdx] = useState(-1);

  useEffect(() => {
    void hasTranslation;
    remountActiveRef.current?.();
  }, [hasTranslation]);

  useEffect(() => {
    void syncOffsetMs;
    renderNowRef.current?.();
  }, [syncOffsetMs]);

  const stanzas = useMemo(() => buildKineticStanzas(synced, durationSec), [synced, durationSec]);

  useEffect(() => {
    const stageEl = stageRef.current;
    const columnEl = columnRef.current;
    const blockEl = stanzaBlockRef.current;
    const dotsEl = dotsRef.current;
    if (!stageEl || !columnEl || !blockEl || !dotsEl || stanzas.length === 0) return;

    const computedFamily =
      typeof window !== "undefined" ? window.getComputedStyle(columnEl).fontFamily : undefined;
    const measureWidth = createCanvasTextMeasurer(computedFamily);

    let activeStanzaIdx = -1;
    let activeWords: MountedWordEl[] = [];
    let rafId = 0;
    let resizeRafId = 0;
    let lastColWidth = columnEl.clientWidth;
    let lastStageHeight = stageEl.clientHeight;
    const clock = createKineticClock();

    const showWaiting = () => {
      blockEl.replaceChildren();
      activeWords = [];
      dotsEl.style.opacity = "1";
    };

    const mountCurrent = (stanza: (typeof stanzas)[number]) => {
      activeWords = mountKineticStanzaDom(
        blockEl,
        stageEl,
        columnEl,
        stanza,
        measureWidth,
        hasTranslationRef.current,
        (ms) => onSeekRef.current(ms),
      );
    };

    const currentSec = (snap = false) => {
      const st = usePlaybackStore.getState();
      const raw = (getInterpolatedPositionMs(st) + st.lyricsOffsetMs) / 1000;
      if (snap) {
        clock.reset(raw);
        return raw;
      }
      return clock.resolve(raw, st.status.kind === "playing");
    };

    const remountActive = () => {
      if (activeStanzaIdx < 0) return;
      const currentStanza = stanzas[activeStanzaIdx];
      if (!currentStanza) return;
      mountCurrent(currentStanza);
      paintKineticWordOpacities(activeWords, currentSec());
    };
    remountActiveRef.current = remountActive;

    const applyClockFrame = (tSec: number) => {
      const idx = findActiveStanza(stanzas, tSec);
      if (idx !== activeStanzaIdx) {
        const prevIdx = activeStanzaIdx;
        activeStanzaIdx = idx;
        if (idx === -1) {
          showWaiting();
          setActiveSourceIdx(-1);
        } else {
          const nextStanza = stanzas[idx];
          if (nextStanza) {
            dotsEl.style.opacity = "0";
            mountCurrent(nextStanza);
            setActiveSourceIdx(nextStanza.sourceLineIndex);
            const reduced =
              typeof window !== "undefined" &&
              window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
            if (prevIdx >= 0 && !reduced && typeof blockEl.animate === "function") {
              blockEl.animate(
                [
                  { opacity: 0, transform: "translate3d(0, 6px, 0)" },
                  { opacity: 1, transform: "translate3d(0, 0, 0)" },
                ],
                { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
              );
            }
          }
        }
      }
      paintKineticWordOpacities(activeWords, tSec);
    };

    const renderNow = () => {
      applyClockFrame(currentSec(true));
    };
    renderNowRef.current = renderNow;

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (rafId !== 0) return;
      const tick = () => {
        const state = usePlaybackStore.getState();
        const rawSec = (getInterpolatedPositionMs(state) + state.lyricsOffsetMs) / 1000;
        applyClockFrame(clock.resolve(rawSec, state.status.kind === "playing"));
        if (state.status.kind === "playing") {
          rafId = window.requestAnimationFrame(tick);
        } else {
          rafId = 0;
        }
      };
      rafId = window.requestAnimationFrame(tick);
    };

    showWaiting();
    setActiveSourceIdx(-1);
    renderNow();
    if (usePlaybackStore.getState().status.kind === "playing") {
      startLoop();
    }

    const unsubscribe = usePlaybackStore.subscribe((state, prev) => {
      if (state.status.kind === "playing") {
        startLoop();
      } else {
        stopLoop();
        if (
          state.positionMs !== prev.positionMs ||
          state.status.kind !== prev.status.kind ||
          state.lyricsOffsetMs !== prev.lyricsOffsetMs
        ) {
          renderNow();
        }
      }
    });

    const ro = new ResizeObserver(() => {
      const nextW = columnEl.clientWidth;
      const nextH = stageEl.clientHeight;
      if (Math.abs(nextW - lastColWidth) < 2 && Math.abs(nextH - lastStageHeight) < 2) {
        return;
      }
      lastColWidth = nextW;
      lastStageHeight = nextH;
      if (resizeRafId !== 0) window.cancelAnimationFrame(resizeRafId);
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        remountActive();
      });
    });
    ro.observe(stageEl);
    ro.observe(columnEl);

    let disposed = false;
    void document.fonts?.ready.then(() => {
      if (!disposed) remountActive();
    });

    return () => {
      disposed = true;
      remountActiveRef.current = null;
      renderNowRef.current = null;
      stopLoop();
      if (resizeRafId !== 0) window.cancelAnimationFrame(resizeRafId);
      unsubscribe();
      ro.disconnect();
      blockEl.replaceChildren();
    };
  }, [stanzas]);

  if (synced.length === 0) {
    return <UnsyncedLyricsFallback plainLines={plainLines} translatedPlain={translatedPlain} />;
  }

  const activeTranslatedLine =
    translatedSynced && activeSourceIdx >= 0 ? (translatedSynced[activeSourceIdx] ?? null) : null;
  const activeRawText = activeSourceIdx >= 0 ? (synced[activeSourceIdx]?.text ?? "") : "";
  const showTranslation =
    Boolean(activeTranslatedLine) && activeTranslatedLine?.trim() !== activeRawText.trim();

  return (
    <div
      ref={stageRef}
      className="relative flex h-full w-full flex-col justify-start overflow-hidden pt-[11%] pr-2 pb-4 pl-0 sm:pr-4"
    >
      <div
        ref={columnRef}
        className="relative flex w-full max-w-[560px] flex-col items-start justify-start"
      >
        <div
          ref={dotsRef}
          role="img"
          aria-label="Waiting for vocals"
          className="pointer-events-none absolute top-2.5 left-0 flex items-center gap-1.5 transition-opacity duration-fast"
        >
          <span className="animate-lyric-dot-1 h-2.5 w-2.5 rounded-full bg-text-primary" />
          <span className="animate-lyric-dot-2 h-2.5 w-2.5 rounded-full bg-text-primary" />
          <span className="animate-lyric-dot-3 h-2.5 w-2.5 rounded-full bg-text-primary" />
        </div>

        <div
          ref={stanzaBlockRef}
          className="flex w-full flex-col items-start justify-start gap-0"
        />

        <p
          dir="auto"
          className={cn(
            "mt-5 max-w-lg text-section font-normal leading-snug text-text-secondary transition-opacity duration-normal",
            showTranslation ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {showTranslation ? activeTranslatedLine : " "}
        </p>
      </div>

      {syncOffsetMs !== 0 ? (
        <div className="absolute right-4 bottom-3 sm:right-6">
          <Tooltip label="Click to reset sync offset ([ / ] ±100ms)">
            <button
              type="button"
              onClick={resetLyricsOffset}
              className="cursor-pointer rounded-md border border-border-subtle/80 bg-bg-elevated/85 px-2.5 py-1 font-mono text-meta tabular-nums text-text-secondary transition-colors duration-fast hover:border-border-strong hover:text-text-primary"
            >
              Offset {syncOffsetMs > 0 ? `+${syncOffsetMs}` : syncOffsetMs}ms
            </button>
          </Tooltip>
        </div>
      ) : null}
    </div>
  );
}
