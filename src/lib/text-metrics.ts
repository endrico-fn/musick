/**
 * Script-aware text helpers shared by the kinetic engine.
 *
 * `String.length` counts UTF-16 code units, which over-counts astral characters
 * and emoji; grapheme counting keeps duration/size heuristics stable.
 */

const NO_SPACE_SCRIPT_RE =
  /[\u0e00-\u0e7f\u1780-\u17ff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;

const graphemeSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

export function graphemeLength(text: string): number {
  if (!text) return 0;
  if (!graphemeSegmenter) return Array.from(text).length;
  let count = 0;
  for (const _segment of graphemeSegmenter.segment(text)) {
    count += 1;
  }
  return count;
}

export function isNoSpaceScript(text: string): boolean {
  return NO_SPACE_SCRIPT_RE.test(text);
}

/**
 * Locale-aware display casing. Scripts without case (Han, kana, Hangul, Thai,
 * Khmer) pass through unchanged, while Latin text in mixed-script lines still
 * receives the kinetic display treatment.
 */
export function toDisplayUpperCase(text: string): string {
  return text.toLocaleUpperCase();
}
