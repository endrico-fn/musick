import { m } from "motion/react";

import { cn } from "@/lib/cn";
import { SPRING_INDICATOR } from "@/lib/motion";

export interface SlidingPillTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface SlidingPillTabsProps<T extends string> {
  items: readonly SlidingPillTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  layoutId: string;
  ariaLabel: string;
  className?: string;
}

/**
 * Reusable pill tab strip with a GPU-composited spring-sliding `layoutId`
 * indicator. Keeps zero layout shift when switching tabs or updating counts.
 */
export function SlidingPillTabs<T extends string>({
  items,
  value,
  onChange,
  layoutId,
  ariaLabel,
  className,
}: SlidingPillTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "relative inline-flex h-7 cursor-pointer select-none items-center justify-center gap-1.5 rounded-full border px-2.5 text-meta font-medium transition-[color,background-color,border-color,transform] duration-fast ease-utilitarian active:scale-[0.97]",
              active
                ? "border-accent text-accent-fg"
                : "border-border-subtle bg-bg-surface text-text-secondary hover:bg-bg-hover hover:text-text-primary",
            )}
          >
            {active ? (
              <m.span
                layoutId={layoutId}
                transition={SPRING_INDICATOR}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full bg-accent"
              />
            ) : null}
            <span className="relative z-10">{item.label}</span>
            {item.count !== undefined && item.count > 0 ? (
              <span className="relative z-10 font-mono text-meta tabular-nums opacity-70">
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
