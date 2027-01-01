/**
 * Shared GPU-composited motion presets matching `src/styles/tokens.css`.
 * Pure achromatic utilitarian obsidian timing: fast arrival, calm deceleration,
 * shorter exit, and zero layout-thrashing bounces.
 */
export const EASE_ENTER = [0.22, 1, 0.36, 1] as const;
export const EASE_EXIT = [0.4, 0, 1, 1] as const;

export const SPRING_INDICATOR = {
  type: "spring",
  stiffness: 380,
  damping: 34,
  mass: 0.85,
} as const;

export const DURATION_MICRO = 0.12;
export const DURATION_CONTROL = 0.18;
export const DURATION_VIEW = 0.22;
export const DURATION_EXIT = 0.14;
export const DURATION_LYRIC = 0.32;

const MAX_STAGGER_ITEMS = 8;

/** Caps stagger so long lists stay responsive while initial rows cascade smoothly. */
export function staggerDelay(index: number, stepSeconds = 0.03): number {
  return Math.min(Math.max(0, index), MAX_STAGGER_ITEMS) * stepSeconds;
}
