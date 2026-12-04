import { cn } from "@/lib/cn";

/**
 * Pixel-symmetrical inline SVG explicit indicator (`[E]`).
 * Immune to OS monospace glyph ascent/descent bias across Linux WebKitGTK and Windows WebView2.
 */
export function ExplicitBadge({ className }: { className?: string }) {
  return (
    <span
      role="img"
      title="Explicit"
      aria-label="Explicit"
      className={cn(
        "inline-flex h-4 w-4 shrink-0 items-center justify-center select-none text-text-secondary",
        className,
      )}
    >
      <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" focusable="false">
        <rect
          x="0.75"
          y="0.75"
          width="14.5"
          height="14.5"
          rx="2.5"
          fill="currentColor"
          fillOpacity="0.1"
          stroke="currentColor"
          strokeOpacity="0.4"
          strokeWidth="1"
        />
        <path
          d="M5.25 4.25h5.5v1.4H6.8v1.65h3.35v1.4H6.8v1.65h3.95v1.4h-5.5V4.25Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}
