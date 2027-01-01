import type { LyricLine } from "@/api/types";

import {
  choreographStanza,
  type KineticStanza,
  type RawTimedLine,
  type SongTempoBaseline,
} from "./kinetic-choreography";
import {
  estimateSyllables,
  linePronouncesFinalE,
  punctuationPause,
  tokenizeLyricLine,
} from "./kinetic-language";
import { graphemeLength, isNoSpaceScript } from "./text-metrics";

export {
  choreographStanza,
  type KineticEmphasis,
  type KineticStanza,
  type KineticVisualLine,
  type TimedWord,
} from "./kinetic-choreography";

function isGapMarker(text: string): boolean {
  const trimmed = text.trim();
  return !trimmed || trimmed === "• • •" || trimmed === "..." || trimmed === "···";
}

function estimateSongSecPerSyllable(synced: LyricLine[]): number {
  const samples: number[] = [];
  for (let i = 0; i < synced.length - 1; i++) {
    const line = synced[i];
    const next = synced[i + 1];
    if (!line || !next || isGapMarker(line.text)) continue;
    const gap = (next.time_ms - line.time_ms) / 1000;
    if (gap < 0.6 || gap > 9.0) continue;
    const tokens = tokenizeLyricLine(line.text);
    const pronounceFinalE = linePronouncesFinalE(line.text);
    const syls = tokens.reduce((acc, tok) => acc + estimateSyllables(tok, pronounceFinalE), 0);
    if (syls < 2) continue;
    const rate = (gap * 0.82) / syls;
    if (rate >= 0.14 && rate <= 0.58) {
      samples.push(rate);
    }
  }
  if (samples.length < 3) return 0.25;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)] ?? 0.25;
}

function computeSongTempoBaseline(rawLines: RawTimedLine[]): SongTempoBaseline | undefined {
  const durs: number[] = [];
  const spcs: number[] = [];
  for (const line of rawLines) {
    if (!line.hasExactWords) continue;
    for (const w of line.words) {
      const dur = Math.max(0.06, w.end - w.start);
      const cleanLen = Math.max(2, graphemeLength(w.text.replace(/[^\p{L}\p{N}]/gu, "")));
      durs.push(dur);
      spcs.push(dur / cleanLen);
    }
  }
  if (durs.length < 6) return undefined;
  durs.sort((a, b) => a - b);
  spcs.sort((a, b) => a - b);
  return {
    medianDur: Math.max(0.14, durs[Math.floor(durs.length / 2)] ?? 0.25),
    medianSpc: Math.max(0.045, spcs[Math.floor(spcs.length / 2)] ?? 0.08),
  };
}

export function buildKineticStanzas(synced: LyricLine[], totalDurationSec = 0): KineticStanza[] {
  const rawLines: RawTimedLine[] = [];
  const songSecPerSyl = estimateSongSecPerSyllable(synced);

  for (let idx = 0; idx < synced.length; idx++) {
    const line = synced[idx];
    if (!line || isGapMarker(line.text)) continue;

    const start = line.time_ms / 1000;
    const nextLine = synced[idx + 1];
    const nextStart = nextLine ? nextLine.time_ms / 1000 : Math.max(totalDurationSec, start + 4);
    const gap = Math.max(0.4, nextStart - start);
    const lineEndSec = line.end_ms != null ? line.end_ms / 1000 : null;

    if (line.words && line.words.length > 0) {
      const words: RawTimedLine["words"] = [];
      for (let j = 0; j < line.words.length; j++) {
        const w = line.words[j];
        if (!w?.text.trim()) continue;
        const wStart = w.time_ms / 1000;
        const nextW = line.words[j + 1];
        const fallbackTail = Math.max(0.75, Math.min(1.6, gap * 0.42));
        const derivedEnd = nextW
          ? nextW.time_ms / 1000
          : (lineEndSec ?? Math.min(nextStart - 0.03, wStart + fallbackTail));
        const wEnd = w.end_ms != null ? w.end_ms / 1000 : derivedEnd;
        words.push({
          text: w.text.trim(),
          start: wStart,
          end: Math.max(wEnd, wStart + 0.08),
          spaceAfter: /\s$/.test(w.text) || !isNoSpaceScript(w.text),
        });
      }
      const last = words[words.length - 1];
      if (words.length > 0 && last) {
        rawLines.push({
          sourceLineIndex: idx,
          start,
          end: last.end,
          hasExactWords: true,
          words,
        });
      }
      continue;
    }

    const tokens = tokenizeLyricLine(line.text);
    if (tokens.length === 0) continue;
    const pronounceFinalE = linePronouncesFinalE(line.text);

    const estNaturalDur = tokens.reduce(
      (acc, tok) =>
        acc +
        estimateSyllables(tok, pronounceFinalE) * songSecPerSyl +
        punctuationPause(tok) * 0.22,
      0,
    );
    // Bound vocal window proportionally to song-adapted phrase length so short lines inside long
    // instrumental gaps don't crawl, while slow ballads sustain naturally.
    const naturalCap = Math.max(0.7, estNaturalDur * 1.48 + 0.45);
    const targetWindow = Math.max(estNaturalDur * 1.15 + 0.18, Math.min(gap * 0.86, naturalCap));
    const vocalWindow = Math.max(0.35, Math.min(gap * 0.92, targetWindow));

    const weights = tokens.map((tok, j) => {
      const base = estimateSyllables(tok, pronounceFinalE) + punctuationPause(tok);
      const isLast = j === tokens.length - 1 && tokens.length >= 2;
      return isLast ? base * 1.16 : base;
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

    const words: RawTimedLine["words"] = [];
    let cursor = start;
    for (let j = 0; j < tokens.length; j++) {
      const tok = tokens[j] ?? "";
      const wDur = ((weights[j] ?? 1) / totalWeight) * vocalWindow;
      words.push({
        text: tok,
        start: cursor,
        end: cursor + wDur,
        spaceAfter: !isNoSpaceScript(tok),
      });
      cursor += wDur;
    }

    rawLines.push({
      sourceLineIndex: idx,
      start,
      end: cursor,
      hasExactWords: false,
      words,
    });
  }

  const baseline = computeSongTempoBaseline(rawLines);
  return rawLines
    .map((line) => choreographStanza(line, baseline))
    .filter((s): s is KineticStanza => s !== null);
}

/**
 * O(log N) stanza lookup with clean instrumental gap cutoff (>= 2.2s -> waiting dots)
 * and a beat-locked 20 ms handoff; the view crossfades the two stanza layers.
 */
export function findActiveStanza(stanzas: KineticStanza[], tSec: number): number {
  const first = stanzas[0];
  if (!first || tSec < first.start - 0.02) return -1;

  let lo = 0;
  let hi = stanzas.length - 1;
  let cand = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const item = stanzas[mid];
    if (item && item.start - 0.02 <= tSec) {
      cand = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (cand < 0) return -1;

  const curr = stanzas[cand];
  if (!curr) return -1;
  const next = stanzas[cand + 1];
  const nextStart = next ? next.start : curr.end + 2.8;
  const gapAfter = nextStart - curr.end;
  // Exact word timings know the true release timestamp; line-synced estimates use a wider
  // gap cutoff so slow ballads never vanish prematurely into waiting dots mid-sustain.
  const gapThreshold = curr.hasExactWords ? 2.2 : 3.4;
  const holdTail = curr.hasExactWords ? 1.0 : 1.6;
  const holdUntil =
    gapAfter >= gapThreshold ? Math.min(nextStart - 0.03, curr.end + holdTail) : nextStart - 0.02;

  return tSec < holdUntil ? cand : -1;
}

export interface KineticClock {
  resolve: (rawSec: number, isPlaying: boolean, now?: number) => number;
  reset: (seedSec?: number) => void;
}

const CLOCK_SEEK_SNAP_SEC = 0.5;
const CLOCK_MAX_FRAME_SEC = 0.1;
// Exponential smoothing time constant (106ms -> ~0.14 catchup per 16ms frame at 60Hz,
// identical real-time convergence at 120Hz/144Hz/240Hz).
const CLOCK_TAU_SEC = 0.106;

function clockNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Phase-locked lyric clock. The display time advances with the wall clock and
 * eases toward the reported audio position, so IPC latency jitter never freezes
 * or rewinds the typography. Genuine seeks and pause/resume snap immediately.
 */
export function createKineticClock(): KineticClock {
  let displaySec: number | null = null;
  let lastTickMs: number | null = null;

  return {
    resolve(rawSec: number, isPlaying: boolean, now = clockNow()): number {
      if (!isPlaying || displaySec === null || lastTickMs === null) {
        displaySec = rawSec;
        lastTickMs = now;
        return rawSec;
      }

      const dt = Math.min(Math.max((now - lastTickMs) / 1000, 0), CLOCK_MAX_FRAME_SEC);
      lastTickMs = now;
      const predicted = displaySec + dt;
      const error = rawSec - predicted;

      if (Math.abs(error) >= CLOCK_SEEK_SNAP_SEC) {
        displaySec = rawSec;
      } else {
        const alpha = dt > 0 ? 1 - Math.exp(-dt / CLOCK_TAU_SEC) : 0;
        displaySec = predicted + error * alpha;
      }
      return displaySec;
    },
    reset(seedSec?: number) {
      displaySec = seedSec ?? null;
      lastTickMs = seedSec === undefined ? null : clockNow();
    },
  };
}
