import { X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import { QueuePanel } from "@/components/player/QueuePanel";
import { Button } from "@/components/primitives/Button";
import { useUiStore } from "@/stores/ui";

const SHEET_EASE = [0.22, 1, 0.36, 1] as const;
const EXIT_EASE = [0.4, 0, 0.2, 1] as const;

/**
 * Floating GPU-composited right overlay Queue sheet driven by `motion/react`.
 * Unmounts cleanly when closed so `QueuePanel` consumes zero resources while hidden.
 */
export function SidePanel() {
  const open = useUiStore((s) => s.queueOpen);
  const close = useUiStore((s) => s.closeQueue);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-40 flex justify-end">
          <m.button
            type="button"
            aria-label="Close playback queue"
            onClick={close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2, ease: SHEET_EASE } }}
            exit={{ opacity: 0, transition: { duration: 0.16, ease: EXIT_EASE } }}
            className="absolute inset-0 bg-bg-void/50"
          />

          <m.aside
            aria-label="Playback queue panel"
            initial={{ x: "100%" }}
            animate={{ x: "0%", transition: { duration: 0.26, ease: SHEET_EASE } }}
            exit={{ x: "100%", transition: { duration: 0.2, ease: EXIT_EASE } }}
            className="float-sheet-glass relative flex h-full w-86 max-w-[calc(100vw-2rem)] flex-col border-l border-border-subtle/75 will-change-transform"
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
          </m.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
