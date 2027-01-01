import { m } from "motion/react";
import type { ReactNode } from "react";

import { DURATION_CONTROL, EASE_ENTER } from "@/lib/motion";

/**
 * Reveals async page or section content without causing a black flash on cache hits:
 * - Cached instant navigation: starts at `opacity: 1` with a calm micro-slide only.
 * - Cold fetch after skeleton: gently fades `0 -> 1` while lifting into place.
 */
export function DataReveal({
  fadeIn = false,
  className,
  children,
}: {
  fadeIn?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <m.div
      initial={fadeIn ? { opacity: 0, y: 4 } : { y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION_CONTROL, ease: EASE_ENTER }}
      className={className}
    >
      {children}
    </m.div>
  );
}
