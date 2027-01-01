import type { KineticVisualLine } from "@/lib/kinetic-lyrics";
import { graphemeLength, toDisplayUpperCase } from "@/lib/text-metrics";

export function clampNumber(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function easeOutQuad(x: number): number {
  const t = clampNumber(x, 0, 1);
  return 1 - (1 - t) * (1 - t);
}

export function easeOutCubic(x: number): number {
  const t = clampNumber(x, 0, 1);
  return 1 - (1 - t) ** 3;
}

export function smoothstep(x: number): number {
  const t = clampNumber(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Perceptual gamma-weighted fade curve for dark obsidian backgrounds:
 * lingers gently through the dim/faded range before blooming cleanly to full brightness.
 */
export function easeWordFade(x: number): number {
  const s = smoothstep(x);
  return s <= 0 ? 0 : s >= 1 ? 1 : s ** 1.25;
}

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedMeasureCtx !== undefined) return cachedMeasureCtx;
  if (typeof document === "undefined") {
    cachedMeasureCtx = null;
    return null;
  }
  const canvas = document.createElement("canvas");
  cachedMeasureCtx = canvas.getContext("2d");
  return cachedMeasureCtx;
}

export type TextWidthMeasurer = (text: string, refPx: number, weight?: string) => number;

const DEFAULT_KINETIC_FONT_FAMILY = '"Inter Variable", "Inter", system-ui, sans-serif';

const EMPHASIS_MEASURE_WEIGHT: Record<KineticVisualLine["emphasis"], string> = {
  hero: "900",
  large: "800",
  normal: "700",
  tail: "650",
  rapid: "600",
};

export function createCanvasTextMeasurer(fontFamily?: string): TextWidthMeasurer {
  const family = fontFamily?.trim() || DEFAULT_KINETIC_FONT_FAMILY;
  return (text: string, refPx: number, weight = "800"): number => {
    const ctx = getMeasureContext();
    if (!ctx) {
      return text.length * refPx * 0.62;
    }
    ctx.font = `${weight} ${refPx}px ${family}`;
    return ctx.measureText(text).width * 0.972;
  };
}

const defaultMeasureTextWidth = createCanvasTextMeasurer();

/**
 * Tempo-driven organic ragged-right font sizing driven by vocal tempo
 * and bounded strictly by canvas text measurement so lines never overflow or wrap.
 */
export function computeLineFontSize(
  lineObj: KineticVisualLine,
  colWidth: number,
  stanzaMedianSpc: number,
  measureWidth: TextWidthMeasurer = defaultMeasureTextWidth,
  exactWords = true,
): number {
  const text = lineObj.words
    .map((w) => `${toDisplayUpperCase(w.text)}${w.spaceAfter === false ? "" : " "}`)
    .join("")
    .trimEnd();
  const charLen = Math.max(3, graphemeLength(text));
  const lineDur = lineObj.words.reduce((acc, w) => acc + w.dur, 0);
  const spc = lineDur / charLen;

  const sizeSmall = colWidth * 0.068;
  const sizeMedium = colWidth * 0.118;
  const sizeLarge = colWidth * 0.155;
  const sizeHero = colWidth * 0.235;

  const relPace = clampNumber((spc / Math.max(0.04, stanzaMedianSpc) - 0.55) / 1.15, 0, 1);

  // Line-level timings are estimates: never render them at "hero" scale, which
  // would claim an accuracy the source data does not have.
  const emphasis = lineObj.emphasis === "hero" && !exactWords ? "large" : lineObj.emphasis;

  let targetPx: number;
  if (emphasis === "hero") {
    targetPx = sizeLarge + (sizeHero - sizeLarge) * Math.max(0.55, relPace);
  } else if (emphasis === "tail") {
    targetPx = colWidth * 0.072;
  } else if (emphasis === "rapid") {
    targetPx = sizeSmall + (sizeMedium - sizeSmall) * (relPace * 0.35);
  } else if (emphasis === "large") {
    targetPx = sizeMedium + (sizeLarge - sizeMedium) * Math.max(0.45, relPace);
  } else {
    const lenFactor = clampNumber(1 - (charLen - 6) / 14, 0, 1);
    targetPx = sizeSmall + (sizeLarge - sizeSmall) * (0.45 * relPace + 0.55 * lenFactor);
  }

  const refPx = 100;
  const measuredAt100 = measureWidth(text, refPx, EMPHASIS_MEASURE_WEIGHT[emphasis]);
  if (measuredAt100 > 0) {
    const maxFill = emphasis === "hero" ? 0.78 : charLen <= 7 ? 0.74 : 0.95;
    const maxFittingPx = ((colWidth * maxFill) / measuredAt100) * refPx;
    targetPx = Math.min(targetPx, maxFittingPx);
  }

  return clampNumber(targetPx, Math.max(15, colWidth * 0.056), Math.min(116, colWidth * 0.255));
}

export function computeWordFadeDuration(wordDurSec: number): number {
  // Short syllables used to snap in under 60 ms, which read as a hard cut.
  // A slightly longer floor lets rapid words cross-fade instead of popping.
  return clampNumber(wordDurSec * 0.72, 0.14, 0.62);
}

/**
 * Silky fade-in duration (280–560 ms) so every word visibly glides from
 * faded to bright on dark backgrounds without harsh snaps.
 */
export function computeWordRevealDuration(wordDurSec: number): number {
  return clampNumber(wordDurSec * 0.82, 0.28, 0.56);
}

export function computeWordMotionDuration(revealDurSec: number): number {
  return clampNumber(revealDurSec * 1.18, 0.28, 0.58);
}

/**
 * Silky 3-phase compositor transform:
 * 1. Reveal: gentle glide + micro-scale synced with smoothstep fade-in.
 * 2. Sustain (held notes >= 0.55s): subtle GPU-only scale bloom across `start..end`.
 * 3. Settle: smooth release back to neutral resting scale (1.0).
 */
export function computeWordTransform(
  elapsed: number,
  dur: number,
  motionDur: number,
  liftEm: number,
  scaleFrom: number,
  sustainBloom: number,
  settleDurSec = 0.26,
): string {
  if (elapsed <= 0) {
    return `translate3d(0, ${liftEm.toFixed(3)}em, 0) scale(${scaleFrom.toFixed(3)})`;
  }
  if (elapsed < motionDur) {
    const eased = easeOutCubic(elapsed / motionDur);
    const y = (1 - eased) * liftEm;
    const scale = scaleFrom + (1 - scaleFrom) * eased;
    return `translate3d(0, ${y.toFixed(3)}em, 0) scale(${scale.toFixed(3)})`;
  }
  if (sustainBloom <= 0.001) {
    return "translate3d(0, 0em, 0) scale(1.000)";
  }
  if (elapsed <= dur) {
    const sustainFrac = clampNumber((elapsed - motionDur) / Math.max(0.12, dur - motionDur), 0, 1);
    const bloom = sustainBloom * easeOutQuad(sustainFrac);
    return `translate3d(0, 0em, 0) scale(${(1 + bloom).toFixed(3)})`;
  }
  const settleFrac = clampNumber((elapsed - dur) / settleDurSec, 0, 1);
  if (settleFrac >= 1) {
    return "translate3d(0, 0em, 0) scale(1.000)";
  }
  const bloom = sustainBloom * (1 - easeOutCubic(settleFrac));
  return `translate3d(0, 0em, 0) scale(${(1 + bloom).toFixed(3)})`;
}

/**
 * Uniformly scales all visual lines in a stanza when their combined vertical stack
 * exceeds the available stage height, preserving 1:1 vocal-tempo size contrast while
 * preventing bottom-edge clipping on split-pane and compact viewports.
 */
export function scaleLineSizesToHeight(
  rawSizes: readonly number[],
  availHeight: number,
  lineHeightRatio = 0.92,
): number[] {
  if (rawSizes.length === 0 || availHeight <= 0) return [...rawSizes];
  const totalHeight = rawSizes.reduce((acc, px) => acc + px * lineHeightRatio, 0);
  if (totalHeight <= availHeight) return [...rawSizes];
  const scale = clampNumber(availHeight / totalHeight, 0.45, 1);
  return rawSizes.map((px) => Math.max(14, px * scale));
}
