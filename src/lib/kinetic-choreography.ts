export type KineticEmphasis = "hero" | "large" | "normal" | "tail" | "rapid";

export interface TimedWord {
  text: string;
  start: number;
  end: number;
  dur: number;
  spc: number;
}

export interface KineticVisualLine {
  words: TimedWord[];
  emphasis: KineticEmphasis;
}

export interface KineticStanza {
  sourceLineIndex: number;
  start: number;
  end: number;
  medianSpc: number;
  visualLines: KineticVisualLine[];
}

export interface RawTimedLine {
  sourceLineIndex: number;
  start: number;
  end: number;
  hasExactWords: boolean;
  words: Array<{ text: string; start: number; end: number }>;
}

function classifyGroup(groupWords: TimedWord[], medianSpc: number): KineticEmphasis {
  const totalChars = groupWords.reduce((a, w) => a + w.text.length, 0);
  const totalDur = groupWords.reduce((a, w) => a + w.dur, 0);
  const groupSpc = totalDur / Math.max(3, totalChars);
  if (groupWords.length >= 3 && totalChars >= 13 && groupSpc <= medianSpc * 0.98) {
    return "rapid";
  }
  if (groupWords.length <= 2 && totalChars <= 9 && groupSpc >= medianSpc * 1.25) {
    return "large";
  }
  return "normal";
}

/**
 * Tempo-driven 5-tier tempo-driven stanza choreographer
 * (`hero`, `large`, `normal`, `tail`, `rapid`) based on word duration & seconds-per-char.
 */
export function choreographStanza(rawLine: RawTimedLine): KineticStanza | null {
  const words: TimedWord[] = rawLine.words.map((w) => {
    const dur = Math.max(0.06, w.end - w.start);
    const cleanLen = Math.max(2, w.text.replace(/[^\p{L}\p{N}]/gu, "").length);
    return { text: w.text, start: w.start, end: w.end, dur, spc: dur / cleanLen };
  });
  if (words.length === 0) return null;

  const sortedDurs = words.map((w) => w.dur).sort((a, b) => a - b);
  const medianDur = Math.max(0.14, sortedDurs[Math.floor(sortedDurs.length / 2)] ?? 0.25);
  const sortedSpc = words.map((w) => w.spc).sort((a, b) => a - b);
  const medianSpc = Math.max(0.045, sortedSpc[Math.floor(sortedSpc.length / 2)] ?? 0.08);

  const visualLines: KineticVisualLine[] = [];
  let current: TimedWord[] = [];
  let currentChars = 0;

  const flush = (emphasis: KineticEmphasis = "normal") => {
    if (current.length === 0) return;
    visualLines.push({ words: current, emphasis });
    current = [];
    currentChars = 0;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    const upperLen = w.text.length;
    const prev = i > 0 ? words[i - 1] : undefined;
    const next = i + 1 < words.length ? words[i + 1] : undefined;
    const pauseBefore = prev ? Math.max(0, w.start - prev.end) : 0;

    const isHeroWord =
      upperLen <= 8 &&
      ((w.dur >= medianDur * 1.48 && w.dur >= 0.42) ||
        (w.spc >= medianSpc * 1.65 && w.dur >= 0.36));
    const isRapidWord = w.dur <= medianDur * 0.85 && w.spc <= 0.065;

    // Special case 1: Short sustained opener ("SHE")
    if (i === 0 && isHeroWord && words.length >= 4 && upperLen <= 5) {
      current.push(w);
      flush("hero");
      continue;
    }

    // Special case 2: Short tail word right after a hero line ("TIME" after "ONE")
    const prevLine = visualLines[visualLines.length - 1];
    const prevHeroWord = prevLine?.words[0];
    if (
      i === words.length - 1 &&
      current.length === 0 &&
      prevLine?.emphasis === "hero" &&
      prevHeroWord &&
      upperLen <= 6 &&
      w.dur < prevHeroWord.dur * 0.78
    ) {
      current.push(w);
      flush("tail");
      continue;
    }

    if (current.length > 0 && pauseBefore >= 0.24) {
      flush(classifyGroup(current, medianSpc));
    }

    if (isHeroWord && current.length > 0) {
      const firstCurr = current[0];
      const canPairHero =
        current.length === 1 &&
        firstCurr !== undefined &&
        currentChars + 1 + upperLen <= 9 &&
        firstCurr.dur >= medianDur * 1.1;
      if (!canPairHero) {
        flush(classifyGroup(current, medianSpc));
      }
    }

    const maxChars = isRapidWord ? 19 : 12;
    const maxWords = isRapidWord ? 4 : 3;
    if (
      current.length > 0 &&
      (currentChars + 1 + upperLen > maxChars || current.length >= maxWords)
    ) {
      flush(classifyGroup(current, medianSpc));
    }

    current.push(w);
    currentChars += (current.length > 1 ? 1 : 0) + upperLen;

    if (
      isHeroWord &&
      current.length === 1 &&
      next &&
      next.text.length <= 6 &&
      next.dur < w.dur * 0.78
    ) {
      flush("hero");
    }
  }

  if (current.length > 0) {
    const solo = current[0];
    const finalType =
      current.length === 1 && solo && solo.dur >= medianDur * 1.35 && solo.text.length <= 8
        ? "hero"
        : classifyGroup(current, medianSpc);
    flush(finalType);
  }

  return {
    sourceLineIndex: rawLine.sourceLineIndex,
    start: rawLine.start,
    end: rawLine.end,
    medianSpc,
    visualLines,
  };
}
