import { useEffect, useRef, useState } from "react";

import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";

interface TruncatedTextProps {
  text: string;
  className?: string;
  side?: "top" | "bottom" | "left" | "right";
}

/**
 * Renders single-line truncated text and measures overflow lazily only when
 * the pointer enters the element (eliminating ~180 active ResizeObservers on Home
 * for smooth 60fps scrolling on Linux WebKitGTK & Windows).
 */
export function TruncatedText({ text, className, side = "top" }: TruncatedTextProps) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el = spanRef.current;
    if (!el || text.length === 0) {
      setOverflowing(false);
      return;
    }
    const checkOverflow = () => {
      const next = el.scrollWidth > el.clientWidth + 1;
      setOverflowing((prev) => (prev === next ? prev : next));
    };
    el.addEventListener("pointerenter", checkOverflow, { passive: true });
    return () => {
      el.removeEventListener("pointerenter", checkOverflow);
    };
  }, [text]);

  const node = (
    <span ref={spanRef} className={cn("block truncate", className)}>
      {text}
    </span>
  );

  return overflowing ? (
    <Tooltip label={text} side={side}>
      {node}
    </Tooltip>
  ) : (
    node
  );
}
