import type { LyricLine } from "@/api/types";

import { choreographStanza, type KineticStanza, type RawTimedLine } from "./kinetic-choreography";

export {
  choreographStanza,
  type KineticEmphasis,
  type KineticStanza,
  type KineticVisualLine,
  type TimedWord,
} from "./kinetic-choreography";

const FUNCTION_WORDS = new Set([
  "a",
  "i",
  "in",
  "on",
  "to",
  "of",
  "at",
  "by",
  "the",
  "and",
  "or",
  "is",
  "an",
  "with",
  "her",
  "his",
  "my",
  "our",
  "its",
  "for",
]);

const NON_LATIN_SCRIPT_RE = /[぀-ヿ㐀-鿿가-힯؀-ۿ฀-๿]/g;
const NO_SPACE_SCRIPT_RE = /[぀-ヿ㐀-鿿฀-๿ក-៿]/;

const wordSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "word" })
    : null;

export function tokenizeLyricLine(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (!NO_SPACE_SCRIPT_RE.test(trimmed) || !wordSegmenter) {
    return trimmed.split(/\s+/).filter(Boolean);
  }
  const tokens: string[] = [];
  for (const seg of wordSegmenter.segment(trimmed)) {
    const piece = seg.segment.trim();
    if (!piece) continue;
    if (seg.isWordLike || tokens.length === 0) {
      tokens.push(piece);
    } else {
      const lastIdx = tokens.length - 1;
      const prev = tokens[lastIdx];
      if (prev !== undefined) {
        tokens[lastIdx] = `${prev}${piece}`;
      }
    }
  }
  return tokens;
}

export function estimateSyllables(word: string): number {
  const nonLatin = word.match(NON_LATIN_SCRIPT_RE);
  if (nonLatin && nonLatin.length > 0) {
    return Math.max(1, nonLatin.length * 0.85);
  }
  const clean = word.toLowerCase().replace(/[^\p{L}]/gu, "");
  if (!clean) return 0.7;

  const vowels = clean.match(/[aeiouyà-öø-ÿ]+/g) ?? [];
  let count = Math.max(1, vowels.length);
  if (clean.endsWith("e") && count > 1) {
    count -= 1;
  }
  if (FUNCTION_WORDS.has(clean)) {
    return Math.max(0.48, count * 0.58);
  }
  return count;
}

export function punctuationPause(word: string): number {
  if (/[.!?。！？]$/.test(word)) return 0.55;
  if (/[,;:、，]$/.test(word)) return 0.3;
  return 0;
}

function isGapMarker(text: string): boolean {
  const trimmed = text.trim();
  return !trimmed || trimmed === "• • •" || trimmed === "..." || trimmed === "···";
}

function splitLongStanzas(lines: RawTimedLine[]): RawTimedLine[] {
  const out: RawTimedLine[] = [];
  for (const line of lines) {
    const ws = line.words;
    const totalChars = ws.reduce((acc, w) => acc + w.text.length + 1, 0);
    if (ws.length <= 9 && totalChars <= 46) {
      out.push(line);
      continue;
    }

    const mid = Math.floor(ws.length / 2);
    let bestIdx = mid;
    let bestScore = -1;
    const lo = Math.max(3, mid - 3);
    const hi = Math.min(ws.length - 3, mid + 3);
    for (let idx = lo; idx <= hi; idx++) {
      const prev = ws[idx - 1];
      const curr = ws[idx];
      if (!prev || !curr) continue;
      const gap = Math.max(0, curr.start - prev.end);
      const punct = punctuationPause(prev.text);
      const centerBias = 1 - Math.abs(idx - mid) / Math.max(1, mid);
      const score = gap * 4 + punct * 2 + centerBias * 0.5;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }

    for (const part of [ws.slice(0, bestIdx), ws.slice(bestIdx)]) {
      const first = part[0];
      const last = part[part.length - 1];
      if (first && last) {
        out.push({
          sourceLineIndex: line.sourceLineIndex,
          start: first.start,
          end: last.end,
          hasExactWords: line.hasExactWords,
          words: part,
        });
      }
    }
  }
  return out;
}

export function buildKineticStanzas(synced: LyricLine[], totalDurationSec = 0): KineticStanza[] {
  const rawLines: RawTimedLine[] = [];

  for (let idx = 0; idx < synced.length; idx++) {
    const line = synced[idx];
    if (!line || isGapMarker(line.text)) continue;

    const start = line.time_ms / 1000;
    const nextLine = synced[idx + 1];
    const nextStart = nextLine ? nextLine.time_ms / 1000 : Math.max(totalDurationSec, start + 4);
    const gap = Math.max(0.4, nextStart - start);

    if (line.words && line.words.length > 0) {
      const words: Array<{ text: string; start: number; end: number }> = [];
      for (let j = 0; j < line.words.length; j++) {
        const w = line.words[j];
        if (!w?.text.trim()) continue;
        const wStart = w.time_ms / 1000;
        const nextW = line.words[j + 1];
        const fallbackTail = Math.max(0.75, Math.min(1.6, gap * 0.42));
        const wEnd = nextW
          ? nextW.time_ms / 1000
          : Math.min(nextStart - 0.03, wStart + fallbackTail);
        words.push({
          text: w.text.trim(),
          start: wStart,
          end: Math.max(wEnd, wStart + 0.08),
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

    const estNaturalDur = tokens.reduce(
      (acc, tok) => acc + estimateSyllables(tok) * 0.25 + punctuationPause(tok) * 0.22,
      0,
    );
    // Bound vocal window proportionally to natural phrase length so short lines inside long
    // instrumental gaps never crawl across 4–5 seconds behind the vocalist.
    const naturalCap = Math.max(0.7, estNaturalDur * 1.48 + 0.45);
    const targetWindow = Math.max(estNaturalDur * 1.15 + 0.18, Math.min(gap * 0.86, naturalCap));
    const vocalWindow = Math.max(0.35, Math.min(gap * 0.92, targetWindow));

    const weights = tokens.map((tok, j) => {
      const base = estimateSyllables(tok) + punctuationPause(tok);
      const isLast = j === tokens.length - 1 && tokens.length >= 2;
      return isLast ? base * 1.16 : base;
    });
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

    const words: Array<{ text: string; start: number; end: number }> = [];
    let cursor = start;
    for (let j = 0; j < tokens.length; j++) {
      const tok = tokens[j] ?? "";
      const wDur = ((weights[j] ?? 1) / totalWeight) * vocalWindow;
      words.push({ text: tok, start: cursor, end: cursor + wDur });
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

  return splitLongStanzas(rawLines)
    .map(choreographStanza)
    .filter((s): s is KineticStanza => s !== null);
}

/**
 * O(log N) stanza lookup with clean instrumental gap cutoff (>= 2.2s -> waiting dots)
 * and crisp beat-locked `-20ms` hard-cut between consecutive stanzas.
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
  const holdUntil = gapAfter >= 2.2 ? Math.min(nextStart - 0.03, curr.end + 1.0) : nextStart - 0.02;

  return tSec < holdUntil ? cand : -1;
}

export interface KineticClock {
  resolve: (rawSec: number, isPlaying: boolean) => number;
  reset: (seedSec?: number) => void;
}

/**
 * Monotonic phase-locked clock suppressing tiny backward IPC jitter (< 360ms) during active
 * playback so stanza boundaries and word fades never oscillate or double-flash.
 * Genuine seeks (|delta| >= 360ms) and pause/resume snap immediately.
 */
export function createKineticClock(): KineticClock {
  let lastSec: number | null = null;
  const JITTER_GUARD_SEC = 0.36;

  return {
    resolve(rawSec: number, isPlaying: boolean): number {
      if (!isPlaying || lastSec === null) {
        lastSec = rawSec;
        return rawSec;
      }
      const delta = rawSec - lastSec;
      if (delta < 0 && -delta < JITTER_GUARD_SEC) {
        return lastSec;
      }
      lastSec = rawSec;
      return rawSec;
    },
    reset(seedSec?: number) {
      lastSec = seedSec ?? null;
    },
  };
}
