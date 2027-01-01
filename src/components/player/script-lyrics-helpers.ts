/**
 * Smooth GPU-friendly vertical scroll helper for the lyrics viewport.
 * Avoids WebKitGTK's jerky native `scrollTo({ behavior: "smooth" })` competing
 * with active-line transforms during rapid chorus transitions or seeks.
 */
export function smoothScrollViewportTo(
  viewport: HTMLElement,
  targetTop: number,
  durationMs = 360,
): () => void {
  const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const clampedTarget = Math.max(0, Math.min(maxScroll, targetTop));
  const startTop = viewport.scrollTop;
  const delta = clampedTarget - startTop;

  if (Math.abs(delta) < 1) {
    viewport.scrollTop = clampedTarget;
    return () => {};
  }

  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) {
    viewport.scrollTop = clampedTarget;
    return () => {};
  }

  const startTime = performance.now();
  let rafId = 0;
  let cancelled = false;

  const step = (now: number) => {
    if (cancelled) return;
    const progress = Math.min(1, (now - startTime) / durationMs);
    // Ease-out cubic for calm, weighted editorial deceleration.
    const eased = 1 - (1 - progress) ** 3;
    viewport.scrollTop = startTop + delta * eased;
    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      rafId = 0;
    }
  };

  rafId = window.requestAnimationFrame(step);
  return () => {
    cancelled = true;
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
}
