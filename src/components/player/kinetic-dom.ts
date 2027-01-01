import type { KineticEmphasis, KineticStanza } from "@/lib/kinetic-lyrics";
import {
  clampNumber,
  computeLineFontSize,
  computeWordMotionDuration,
  computeWordRevealDuration,
  computeWordTransform,
  easeWordFade,
  scaleLineSizesToHeight,
  type TextWidthMeasurer,
} from "@/lib/kinetic-measure";
import { toDisplayUpperCase } from "@/lib/text-metrics";

export interface MountedWordEl {
  el: HTMLSpanElement;
  start: number;
  end: number;
  revealDur: number;
  motionDur: number;
  sustainBloom: number;
  liftEm: number;
  scaleFrom: number;
  lastOpacity: number;
  lastTransform: string;
}

export interface KineticStageMetrics {
  colWidth: number;
  availHeight: number;
}

const WORD_GAP = "0.22em";
const TIGHT_WORD_GAP = "0.02em";
const GHOST_ATTR = "data-kinetic-ghost";
const BLOCK_IN_DURATION_MS = 280;
const BLOCK_OUT_DURATION_MS = 280;
const PERCEPTUAL_LEAD_SEC = 0.06;
const SETTLE_DURATION_SEC = 0.26;

const EMPHASIS_WEIGHT: Record<KineticEmphasis, string> = {
  hero: "900",
  large: "800",
  normal: "700",
  tail: "650",
  rapid: "600",
};

function formatKineticToken(raw: string): string {
  return toDisplayUpperCase(raw);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function animateBlockIn(blockEl: HTMLDivElement): void {
  if (prefersReducedMotion() || typeof blockEl.animate !== "function") return;
  if (typeof blockEl.getAnimations === "function") {
    for (const stale of blockEl.getAnimations()) stale.cancel();
  }
  blockEl.animate(
    [
      { opacity: 0.72, transform: "translate3d(0, 6px, 0)" },
      { opacity: 1, transform: "translate3d(0, 0, 0)" },
    ],
    { duration: BLOCK_IN_DURATION_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}

export function measureKineticStage(
  stageEl: HTMLDivElement,
  columnEl: HTMLDivElement,
  reserveTranslation: boolean,
): KineticStageMetrics {
  const colWidth = Math.max(220, columnEl.clientWidth - 4);
  const stageStyle = typeof window !== "undefined" ? window.getComputedStyle(stageEl) : null;
  const padTop = stageStyle ? Number.parseFloat(stageStyle.paddingTop) || 0 : 0;
  const padBottom = stageStyle ? Number.parseFloat(stageStyle.paddingBottom) || 0 : 0;
  const availHeight = Math.max(
    180,
    stageEl.clientHeight - padTop - padBottom - (reserveTranslation ? 72 : 16),
  );
  return { colWidth, availHeight };
}

/**
 * Cross-fades the outgoing stanza while the incoming one mounts underneath.
 * Reads computed transform BEFORE mutating the DOM to prevent forced layout flushes.
 */
export function fadeOutKineticBlock(blockEl: HTMLDivElement, hostEl: HTMLElement): void {
  if (blockEl.childElementCount === 0) {
    for (const stale of hostEl.querySelectorAll(`[${GHOST_ATTR}]`)) stale.remove();
    return;
  }

  const reducedMotion = prefersReducedMotion();
  const computedTransform =
    !reducedMotion && typeof window !== "undefined"
      ? window.getComputedStyle(blockEl).transform
      : "none";
  const startTransform =
    computedTransform && computedTransform !== "none"
      ? computedTransform
      : "translate3d(0, 0, 0) scale(1)";

  for (const stale of hostEl.querySelectorAll(`[${GHOST_ATTR}]`)) {
    stale.remove();
  }

  const ghost = blockEl.cloneNode(true) as HTMLDivElement;
  if (typeof ghost.animate !== "function") return;
  ghost.setAttribute(GHOST_ATTR, "");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.position = "absolute";
  ghost.style.top = "0";
  ghost.style.left = "0";
  ghost.style.width = "100%";
  ghost.style.pointerEvents = "none";
  ghost.style.zIndex = "2";
  ghost.style.transformOrigin = "left top";
  hostEl.appendChild(ghost);

  // Under reduced motion, keep a calm opacity cross-fade while omitting spatial translation.
  const keyframes = reducedMotion
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [
        { opacity: 1, transform: startTransform },
        { opacity: 0, transform: "translate3d(0, -4px, 0) scale(0.998)" },
      ];
  const animation = ghost.animate(keyframes, {
    duration: BLOCK_OUT_DURATION_MS,
    easing: "cubic-bezier(0.4, 0, 0.2, 1)",
    fill: "forwards",
  });
  animation.finished.then(
    () => ghost.remove(),
    () => ghost.remove(),
  );
}

/**
 * Pre-mounts every word of the active stanza so layout never reflows mid-vocal.
 * Accepts pre-read stage metrics so layout reads and DOM writes stay strictly batched.
 */
export function mountKineticStanzaDom(
  blockEl: HTMLDivElement,
  metrics: KineticStageMetrics,
  stanza: KineticStanza,
  measureWidth: TextWidthMeasurer,
  onSeekMs: (ms: number) => void,
  animate = true,
): MountedWordEl[] {
  const frag = document.createDocumentFragment();
  const activeWords: MountedWordEl[] = [];

  const rawSizes = stanza.visualLines.map((lineObj) =>
    computeLineFontSize(
      lineObj,
      metrics.colWidth,
      stanza.medianSpc,
      measureWidth,
      stanza.hasExactWords,
    ),
  );
  const fittedSizes = scaleLineSizesToHeight(rawSizes, metrics.availHeight);
  const reducedMotion = prefersReducedMotion();

  for (let i = 0; i < stanza.visualLines.length; i++) {
    const lineObj = stanza.visualLines[i];
    const fontSize = fittedSizes[i];
    if (!lineObj || fontSize === undefined) continue;

    const lineEl = document.createElement("div");
    lineEl.className = "kinetic-line";
    lineEl.dir = "auto";
    lineEl.style.fontWeight = EMPHASIS_WEIGHT[lineObj.emphasis];
    lineEl.style.setProperty("--k-size", `${fontSize.toFixed(1)}px`);

    const liftEm = lineObj.emphasis === "hero" ? 0.1 : lineObj.emphasis === "rapid" ? 0.04 : 0.07;
    const scaleFrom = lineObj.emphasis === "hero" ? 0.975 : 0.99;

    for (const w of lineObj.words) {
      const span = document.createElement("span");
      span.className = "kinetic-word cursor-pointer";
      span.textContent = formatKineticToken(w.text);
      span.style.opacity = "0";
      span.style.marginRight = w.spaceAfter === false ? TIGHT_WORD_GAP : WORD_GAP;
      // Always run the calm opacity fade (dim -> bright); reduced-motion only disables spatial movement.
      const revealDur = computeWordRevealDuration(w.dur);
      const motionDur = reducedMotion ? 0 : computeWordMotionDuration(revealDur);
      const sustainBloom =
        reducedMotion || w.dur < 0.55
          ? 0
          : clampNumber((w.dur - 0.5) * 0.022, 0.006, lineObj.emphasis === "hero" ? 0.028 : 0.016);
      const initialTransform = reducedMotion
        ? "none"
        : computeWordTransform(0, w.dur, motionDur, liftEm, scaleFrom, sustainBloom);
      span.style.transform = initialTransform;
      const seekTargetMs = Math.round(w.start * 1000);
      span.onclick = () => onSeekMs(seekTargetMs);
      lineEl.appendChild(span);
      activeWords.push({
        el: span,
        start: w.start,
        end: w.end,
        revealDur,
        motionDur,
        sustainBloom,
        liftEm,
        scaleFrom,
        lastOpacity: 0,
        lastTransform: initialTransform,
      });
    }
    frag.appendChild(lineEl);
  }

  blockEl.replaceChildren(frag);
  if (animate) animateBlockIn(blockEl);
  return activeWords;
}

/**
 * Imperative word-by-word fade-to-bright painter with dirty checking.
 */
export function paintKineticWordFrames(words: MountedWordEl[], tSec: number): void {
  for (let i = 0; i < words.length; i++) {
    const item = words[i];
    if (!item) continue;

    const elapsed = tSec + PERCEPTUAL_LEAD_SEC - item.start;
    const dur = Math.max(0.06, item.end - item.start);

    let target: number;
    if (elapsed <= 0) {
      target = 0;
    } else if (item.revealDur <= 0 || elapsed >= item.revealDur) {
      target = 1;
    } else {
      target = easeWordFade(elapsed / item.revealDur);
    }

    if (
      Math.abs(target - item.lastOpacity) >= 0.002 ||
      (target !== item.lastOpacity && (target === 0 || target === 1))
    ) {
      item.lastOpacity = target;
      item.el.style.opacity = target === 0 ? "0" : target === 1 ? "1" : target.toFixed(3);
    }

    if (item.motionDur > 0) {
      const transform = computeWordTransform(
        elapsed,
        dur,
        item.motionDur,
        item.liftEm,
        item.scaleFrom,
        item.sustainBloom,
        SETTLE_DURATION_SEC,
      );
      if (transform !== item.lastTransform) {
        item.lastTransform = transform;
        item.el.style.transform = transform;
      }
    }
  }
}
