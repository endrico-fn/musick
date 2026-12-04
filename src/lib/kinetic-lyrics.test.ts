import { describe, expect, it } from "vitest";

import {
  buildKineticStanzas,
  choreographStanza,
  createKineticClock,
  estimateSyllables,
  findActiveStanza,
  punctuationPause,
} from "./kinetic-lyrics";
import {
  computeLineFontSize,
  computeWordFadeDuration,
  easeOutQuad,
  scaleLineSizesToHeight,
} from "./kinetic-measure";

describe("kinetic lyrics engine", () => {
  it("estimates syllables accurately across English function words and non-Latin Unicode", () => {
    expect(estimateSyllables("the")).toBeLessThan(1);
    expect(estimateSyllables("love")).toBe(1);
    expect(estimateSyllables("beautiful")).toBeGreaterThanOrEqual(2);
    // Japanese / Korean words must never collapse to 0 or lose length weighting
    expect(estimateSyllables("ありがとう")).toBeGreaterThan(3);
    expect(estimateSyllables("사랑해요")).toBeGreaterThan(2.5);
    expect(punctuationPause("wait.")).toBe(0.55);
    expect(punctuationPause("now,")).toBe(0.3);
    expect(punctuationPause("clean")).toBe(0);
  });

  it("uses exact Enhanced LRC word timestamps when provided", () => {
    const stanzas = buildKineticStanzas(
      [
        {
          time_ms: 1000,
          text: "One two three",
          words: [
            { time_ms: 1000, text: "One" },
            { time_ms: 1900, text: "two" },
            { time_ms: 2400, text: "three" },
          ],
        },
      ],
      30,
    );
    expect(stanzas).toHaveLength(1);
    const words = stanzas[0]?.visualLines.flatMap((l) => l.words) ?? [];
    expect(words.map((w) => w.start)).toEqual([1.0, 1.9, 2.4]);
    expect(words.map((w) => w.text)).toEqual(["One", "two", "three"]);
  });

  it("splits long stanzas (>9 words / >46 chars) at natural pause boundaries", () => {
    const stanzas = buildKineticStanzas(
      [
        {
          time_ms: 10_000,
          text: "I met a girl in Montana with a few freckles under her bright green eyes, and she smiled back",
        },
        { time_ms: 18_000, text: "Next line" },
      ],
      60,
    );
    // First long line must split into 2 stanzas sharing sourceLineIndex 0
    expect(stanzas.length).toBe(3);
    expect(stanzas[0]?.sourceLineIndex).toBe(0);
    expect(stanzas[1]?.sourceLineIndex).toBe(0);
    expect(stanzas[2]?.sourceLineIndex).toBe(1);
  });

  it("choreographs sustained opener as hero and short trailing word as tail", () => {
    const stanza = choreographStanza({
      sourceLineIndex: 0,
      start: 0,
      end: 3.1,
      hasExactWords: true,
      words: [
        { text: "She", start: 0.0, end: 0.9 }, // sustained hero opener
        { text: "was", start: 0.92, end: 1.1 },
        { text: "up", start: 1.12, end: 1.3 },
        { text: "all", start: 1.32, end: 1.55 },
        { text: "one", start: 1.6, end: 2.65 }, // sustained hero
        { text: "time", start: 2.68, end: 3.05 }, // short tail after hero
      ],
    });
    expect(stanza).not.toBeNull();
    expect(stanza?.visualLines[0]?.emphasis).toBe("hero");
    expect(stanza?.visualLines[0]?.words[0]?.text).toBe("She");
    const lastLine = stanza?.visualLines[stanza.visualLines.length - 1];
    expect(lastLine?.emphasis).toBe("tail");
    expect(lastLine?.words[0]?.text).toBe("time");
  });

  it("enforces canvas width ceiling so hero lines remain bigger than rapid lines without overflow", () => {
    const colWidth = 420;
    const measure = (text: string, refPx: number) => text.length * refPx * 0.6;
    const heroSize = computeLineFontSize(
      {
        emphasis: "hero",
        words: [{ text: "ONE", start: 0, end: 1.0, dur: 1.0, spc: 0.33 }],
      },
      colWidth,
      0.08,
      measure,
    );
    const rapidSize = computeLineFontSize(
      {
        emphasis: "rapid",
        words: [
          { text: "FEW", start: 0, end: 0.14, dur: 0.14, spc: 0.046 },
          { text: "FRECKLES", start: 0.14, end: 0.42, dur: 0.28, spc: 0.035 },
          { text: "UNDER", start: 0.42, end: 0.65, dur: 0.23, spc: 0.046 },
        ],
      },
      colWidth,
      0.08,
      measure,
    );
    expect(heroSize).toBeGreaterThan(rapidSize * 1.6);
    // Verify rapid line never exceeds column width
    const rapidRenderedWidth = measure("FEW FRECKLES UNDER", 100) * (rapidSize / 100);
    expect(rapidRenderedWidth).toBeLessThanOrEqual(colWidth * 0.96);
  });

  it("shows waiting dots (-1) before first stanza and during gaps >= 2.2s, hard-cutting at -20ms for short gaps", () => {
    const stanzas = buildKineticStanzas(
      [
        {
          time_ms: 5000,
          text: "First",
          words: [{ time_ms: 5000, text: "First" }], // ends 5.8s
        },
        {
          time_ms: 6800, // gapAfter = 1.0s (< 2.2s -> hold until 6.78s hard cut)
          text: "Second",
          words: [{ time_ms: 6800, text: "Second" }], // ends 7.6s
        },
        {
          time_ms: 14000, // gapAfter = 6.4s (>= 2.2s -> clear at 8.6s and show waiting dots)
          text: "Third",
          words: [{ time_ms: 14000, text: "Third" }],
        },
      ],
      30,
    );

    expect(findActiveStanza(stanzas, 2.0)).toBe(-1); // intro waiting dots
    expect(findActiveStanza(stanzas, 5.0)).toBe(0);
    expect(findActiveStanza(stanzas, 6.7)).toBe(0); // held across short gap
    expect(findActiveStanza(stanzas, 6.79)).toBe(1); // hard cut -20ms before 6.80s
    expect(findActiveStanza(stanzas, 10.5)).toBe(-1); // instrumental gap >= 2.2s -> dots
    expect(findActiveStanza(stanzas, 14.0)).toBe(2);
  });

  it("computes smooth quadratic opacity ease and bounded word fade durations", () => {
    expect(easeOutQuad(0)).toBe(0);
    expect(easeOutQuad(0.5)).toBeCloseTo(0.75);
    expect(easeOutQuad(1)).toBe(1);
    expect(computeWordFadeDuration(0.05)).toBe(0.055);
    expect(computeWordFadeDuration(2.0)).toBe(0.54);
  });

  it("uniformly scales tall multi-line stanzas to fit vertical stage budget while preserving contrast ratio", () => {
    const raw = [88, 60, 56, 56, 56, 56]; // total ~342px at 0.92 line-height
    const fitted = scaleLineSizesToHeight(raw, 240, 0.92);
    const totalFitted = fitted.reduce((acc, px) => acc + px * 0.92, 0);
    expect(totalFitted).toBeLessThanOrEqual(240.5);
    // Hero-to-normal ratio must remain preserved after uniform height scaling
    const rawRatio = (raw[0] ?? 1) / (raw[2] ?? 1);
    const fittedRatio = (fitted[0] ?? 1) / (fitted[2] ?? 1);
    expect(fittedRatio).toBeCloseTo(rawRatio, 2);
  });

  it("caps short line-synced phrases instead of stretching them across long instrumental gaps", () => {
    const stanzas = buildKineticStanzas(
      [
        { time_ms: 1000, text: "I love you" },
        { time_ms: 7000, text: "Next verse begins here" },
      ],
      30,
    );
    const first = stanzas[0];
    expect(first).toBeDefined();
    expect((first?.end ?? 99) - (first?.start ?? 0)).toBeLessThan(2.4);
  });

  it("suppresses minor backward IPC clock jitter while snapping immediately on real seeks", () => {
    const clock = createKineticClock();
    expect(clock.resolve(10.0, true)).toBeCloseTo(10.0);
    expect(clock.resolve(10.12, true)).toBeCloseTo(10.12);
    expect(clock.resolve(10.06, true)).toBeCloseTo(10.12);
    expect(clock.resolve(5.0, true)).toBeCloseTo(5.0);
    expect(clock.resolve(4.9, false)).toBeCloseTo(4.9);
  });
});
