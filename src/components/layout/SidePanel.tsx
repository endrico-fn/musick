import { X } from "lucide-react";

import { QueuePanel } from "@/components/player/QueuePanel";
import { Button } from "@/components/primitives/Button";
import { cn } from "@/lib/cn";
import { useUiStore } from "@/stores/ui";

/**
 * Floating GPU-composited right overlay Queue sheet driven by pure CSS transitions
 * so `QueuePanel` never flashes an empty virtualizer frame on open.
 */
export function SidePanel() {
  const open = useUiStore((s) => s.queueOpen);
  const close = useUiStore((s) => s.closeQueue);

  return (
    <div
      aria-hidden={!open}
      inert={!open || undefined}
      className={cn("fixed inset-0 z-40 flex justify-end", !open && "pointer-events-none")}
    >
      <button
        type="button"
        aria-label="Close playback queue"
        tabIndex={open ? 0 : -1}
        onClick={close}
        className={cn(
          "absolute inset-0 bg-bg-void/55 transition-opacity duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <aside
        aria-label="Playback queue panel"
        className={cn(
          "float-sheet-glass relative flex h-full w-86 max-w-[calc(100vw-2rem)] flex-col border-l border-border-subtle/75 transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "translate-x-0" : "translate-x-full shadow-none!",
        )}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border-subtle/60 px-4">
          <span className="kicker-label">Playback Queue</span>
          <Button variant="ghost" size="iconSm" onClick={close} aria-label="Close queue panel">
            <X className="h-4 w-4" strokeWidth={1.6} />
          </Button>
        </div>

        <div className="min-h-0 flex-1">
          <QueuePanel />
        </div>
      </aside>
    </div>
  );
}
