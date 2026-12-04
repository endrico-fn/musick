import * as RadixScrollArea from "@radix-ui/react-scroll-area";
import type { ReactNode, Ref } from "react";

import { cn } from "@/lib/cn";

export function ScrollArea({
  children,
  className,
  viewportClassName,
  viewportRef,
  orientation = "vertical",
}: {
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  viewportRef?: Ref<HTMLDivElement>;
  orientation?: "vertical" | "horizontal" | "both";
}) {
  return (
    <RadixScrollArea.Root
      type="scroll"
      scrollHideDelay={450}
      className={cn("relative overflow-hidden", className)}
    >
      <RadixScrollArea.Viewport
        ref={viewportRef}
        className={cn(
          "h-full w-full rounded-[inherit]",
          orientation === "vertical" && "[&>div]:!block [&>div]:min-w-0 [&>div]:w-full",
          viewportClassName,
        )}
      >
        {children}
      </RadixScrollArea.Viewport>
      {orientation !== "horizontal" ? (
        <RadixScrollArea.Scrollbar
          orientation="vertical"
          className="flex w-1.5 touch-none p-0.5 transition-opacity duration-normal select-none data-[state=hidden]:opacity-0"
        >
          <RadixScrollArea.Thumb className="relative flex-1 rounded-full bg-text-muted/35 transition-colors duration-fast hover:bg-text-secondary/55" />
        </RadixScrollArea.Scrollbar>
      ) : null}
      {orientation !== "vertical" ? (
        <RadixScrollArea.Scrollbar
          orientation="horizontal"
          className="flex h-1.5 flex-col touch-none p-0.5 transition-opacity duration-normal select-none data-[state=hidden]:opacity-0"
        >
          <RadixScrollArea.Thumb className="relative flex-1 rounded-full bg-text-muted/35 transition-colors duration-fast hover:bg-text-secondary/55" />
        </RadixScrollArea.Scrollbar>
      ) : null}
      <RadixScrollArea.Corner />
    </RadixScrollArea.Root>
  );
}
