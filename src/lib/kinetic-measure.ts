import type { KineticVisualLine } from "@/lib/kinetic-lyrics";

export function clampNumber(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function easeOutQuad(x: number): number {
  const t = clampNumber(x, 0, 1);
  return 1 - (1 - t) * (1 - t);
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

export type TextWidthMeasurer = (text: string, refPx: number) => number;

const DEFAULT_KINETIC_FONT_FAMILY = '"Inter Variable", "Inter", system-ui, sans-serif';

export function createCanvasTextMeasurer(fontFamily?: string): TextWidthMeasurer {
  const family = fontFamily?.trim() || DEFAULT_KINETIC_FONT_FAMILY;
  return (text: string, refPx: number): number => {
    const ctx = getMeasureContext();
    if (!ctx) {
      return text.length * refPx * 0.62;
    }
    ctx.font = `800 ${refPx}px ${family}`;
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
): number {
  const text = lineObj.words.map((w) => w.text.toUpperCase()).join(" ");
  const charLen = Math.max(3, text.length);
  const lineDur = lineObj.words.reduce((acc, w) => acc + w.dur, 0);
  const spc = lineDur / charLen;

  const sizeSmall = colWidth * 0.068;
  const sizeMedium = colWidth * 0.118;
  const sizeLarge = colWidth * 0.155;
  const sizeHero = colWidth * 0.235;

  const relPace = clampNumber((spc / Math.max(0.04, stanzaMedianSpc) - 0.55) / 1.15, 0, 1);

  let targetPx: number;
  if (lineObj.emphasis === "hero") {
    targetPx = sizeLarge + (sizeHero - sizeLarge) * Math.max(0.55, relPace);
  } else if (lineObj.emphasis === "tail") {
    targetPx = colWidth * 0.072;
  } else if (lineObj.emphasis === "rapid") {
    targetPx = sizeSmall + (sizeMedium - sizeSmall) * (relPace * 0.35);
  } else if (lineObj.emphasis === "large") {
    targetPx = sizeMedium + (sizeLarge - sizeMedium) * Math.max(0.45, relPace);
  } else {
    const lenFactor = clampNumber(1 - (charLen - 6) / 14, 0, 1);
    targetPx = sizeSmall + (sizeLarge - sizeSmall) * (0.45 * relPace + 0.55 * lenFactor);
  }

  const refPx = 100;
  const measuredAt100 = measureWidth(text, refPx);
  if (measuredAt100 > 0) {
    const maxFill = lineObj.emphasis === "hero" ? 0.78 : charLen <= 7 ? 0.74 : 0.95;
    const maxFittingPx = ((colWidth * maxFill) / measuredAt100) * refPx;
    targetPx = Math.min(targetPx, maxFittingPx);
  }

  return clampNumber(targetPx, Math.max(15, colWidth * 0.056), Math.min(116, colWidth * 0.255));
}

export function computeWordFadeDuration(wordDurSec: number): number {
  return clampNumber(wordDurSec * 0.68, 0.055, 0.54);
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
