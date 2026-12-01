import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { LyricsPanel } from "@/components/player/LyricsPanel";
import { QueuePanel } from "@/components/player/QueuePanel";
import { Button } from "@/components/primitives/Button";
import { Tabs, TabsList, TabsTrigger } from "@/components/primitives/Tabs";
import { type SidePanelTab, useUiStore } from "@/stores/ui";

export function SidePanel() {
  const open = useUiStore((s) => s.sidePanelOpen);
  const tab = useUiStore((s) => s.sidePanelTab);
  const toggleSidePanel = useUiStore((s) => s.toggleSidePanel);
  const close = useUiStore((s) => s.closeSidePanel);

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 320, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          className="flex h-full shrink-0 flex-col overflow-hidden border-l border-border-subtle bg-bg-surface"
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border-subtle px-3">
            <Tabs
              value={tab}
              onValueChange={(v) => {
                if (v === "queue" || v === "lyrics") {
                  if (v !== tab) toggleSidePanel(v as SidePanelTab);
                }
              }}
            >
              <TabsList>
                <TabsTrigger value="queue">Queue</TabsTrigger>
                <TabsTrigger value="lyrics">Lyrics</TabsTrigger>
              </TabsList>
            </Tabs>
            <Button variant="ghost" size="iconSm" onClick={close} aria-label="Close side panel">
              <X className="h-4 w-4" strokeWidth={1.6} />
            </Button>
          </div>

          <div className="min-h-0 flex-1">{tab === "queue" ? <QueuePanel /> : <LyricsPanel />}</div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
