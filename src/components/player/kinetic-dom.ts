import type { KineticStanza } from "@/lib/kinetic-lyrics";
import {
  computeLineFontSize,
  computeWordFadeDuration,
  easeOutQuad,
  scaleLineSizesToHeight,
  type TextWidthMeasurer,
} from "@/lib/kinetic-measure";

export interface MountedWordEl {
  el: HTMLSpanElement;
  start: number;
  fadeDur: number;
  lastOpacity: number;
}

const NON_LATIN_RE = /[぀-ヿ㐀-鿿가-힯؀-ۿ฀-๿֐-׿]/;

function formatKineticToken(raw: string): string {
  return NON_LATIN_RE.test(raw) ? raw : raw.toUpperCase();
}

/**
 * Pre-mounts every word of the active stanza locked to its final pixel coordinates
 * (`opacity: 0`, zero vertical/scale displacement) so words fade in cleanly on beat
 * without layout reflow or baseline jitter.
 */
export function mountKineticStanzaDom(
  blockEl: HTMLDivElement,
  stageEl: HTMLDivElement,
  columnEl: HTMLDivElement,
  stanza: KineticStanza,
  measureWidth: TextWidthMeasurer,
  reserveTranslation: boolean,
  onSeekMs: (ms: number) => void,
): MountedWordEl[] {
  const frag = document.createDocumentFragment();
  const activeWords: MountedWordEl[] = [];
  const colWidth = Math.max(220, columnEl.clientWidth - 4);
  const stageStyle = typeof window !== "undefined" ? window.getComputedStyle(stageEl) : null;
  const padTop = stageStyle ? Number.parseFloat(stageStyle.paddingTop) || 0 : 0;
  const padBottom = stageStyle ? Number.parseFloat(stageStyle.paddingBottom) || 0 : 0;
  const availHeight = Math.max(
    180,
    stageEl.clientHeight - padTop - padBottom - (reserveTranslation ? 72 : 16),
  );

  const rawSizes = stanza.visualLines.map((lineObj) =>
    computeLineFontSize(lineObj, colWidth, stanza.medianSpc, measureWidth),
  );
  const fittedSizes = scaleLineSizesToHeight(rawSizes, availHeight);

  for (let i = 0; i < stanza.visualLines.length; i++) {
    const lineObj = stanza.visualLines[i];
    const fontSize = fittedSizes[i];
    if (!lineObj || fontSize === undefined) continue;

    const lineEl = document.createElement("div");
    lineEl.className = "kinetic-line font-extrabold";
    lineEl.dir = "auto";
    lineEl.style.setProperty("--k-size", `${fontSize.toFixed(1)}px`);

    for (const w of lineObj.words) {
      const span = document.createElement("span");
      span.className = "kinetic-word cursor-pointer";
      span.textContent = formatKineticToken(w.text);
      span.style.opacity = "0";
      const seekTargetMs = Math.round(w.start * 1000);
      span.onclick = () => onSeekMs(seekTargetMs);
      lineEl.appendChild(span);
      activeWords.push({
        el: span,
        start: w.start,
        fadeDur: computeWordFadeDuration(w.dur),
        lastOpacity: 0,
      });
    }
    frag.appendChild(lineEl);
  }

  blockEl.replaceChildren(frag);
  return activeWords;
}

/**
 * Pure opacity-only word painter with dirty checking:
 * - Upcoming words stay strictly hidden (`0`)
 * - Active word eases cleanly `0 -> 1` in lockstep with its vocal onset duration
 * - Revealed words lock at pure crisp `1` (never dimming or shifting) until stanza wipe
 */
export function paintKineticWordOpacities(words: MountedWordEl[], tSec: number): void {
  for (let i = 0; i < words.length; i++) {
    const item = words[i];
    if (!item) continue;

    let target: number;
    if (tSec < item.start) {
      target = 0;
    } else if (tSec >= item.start + item.fadeDur) {
      target = 1;
    } else {
      target = easeOutQuad((tSec - item.start) / item.fadeDur);
    }

    if (
      Math.abs(target - item.lastOpacity) >= 0.004 ||
      (target !== item.lastOpacity && (target === 0 || target === 1))
    ) {
      item.lastOpacity = target;
      item.el.style.opacity = target === 0 ? "0" : target === 1 ? "1" : target.toFixed(3);
    }
  }
}
