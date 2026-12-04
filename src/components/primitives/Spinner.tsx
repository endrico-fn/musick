import { m } from "motion/react";

import { cn } from "@/lib/cn";

type SpinnerSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASSES: Record<SpinnerSize, string> = {
  xs: "h-3 w-3",
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-5 w-5",
};

const SPIN_TRANSITION = {
  repeat: Number.POSITIVE_INFINITY,
  ease: "linear" as const,
  duration: 0.72,
};

/**
 * Precision ring spinner driven by `motion/react` on a GPU-composited HTML layer.
 * Uses a clean 100-degree arc over a subtle track ring so it stays crisp and fluid
 * across WebKitGTK (Linux) and WebView2 (Windows).
 */
export function Spinner({
  size = "md",
  className,
  label = "Loading",
}: {
  size?: SpinnerSize;
  className?: string;
  label?: string;
}) {
  return (
    <m.span
      role="status"
      aria-label={label}
      animate={{ rotate: 360 }}
      transition={SPIN_TRANSITION}
      className={cn(
        "inline-flex shrink-0 items-center justify-center will-change-transform",
        SIZE_CLASSES[size],
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-full w-full">
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeWidth="2.5"
          className="opacity-20"
        />
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="16 42"
        />
      </svg>
    </m.span>
  );
}
