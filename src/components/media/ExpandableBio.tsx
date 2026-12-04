import { useState } from "react";

import { cn } from "@/lib/cn";

interface ExpandableBioProps {
  text: string | null | undefined;
  threshold?: number;
  className?: string;
  textClassName?: string;
  scrollable?: boolean;
}

export function ExpandableBio({
  text,
  threshold = 160,
  className,
  textClassName,
  scrollable = false,
}: ExpandableBioProps) {
  const [expanded, setExpanded] = useState(false);
  const clean = text?.replace(/https?:\/\/\S+/g, "").trim() ?? "";
  if (!clean) return null;

  const isLong = clean.length > threshold;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className={cn(expanded && scrollable && "dark-scrollbar max-h-44 overflow-y-auto pr-1")}>
        <p
          className={cn(
            "text-body leading-relaxed text-text-secondary/90",
            !expanded && "line-clamp-2",
            textClassName,
          )}
        >
          {clean}
        </p>
      </div>
      {isLong ? (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="kicker-label cursor-pointer transition-colors duration-fast hover:text-text-primary"
        >
          {expanded ? "Show less" : "More"}
        </button>
      ) : null}
    </div>
  );
}
