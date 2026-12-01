import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

import { Sidebar } from "@/components/layout/Sidebar";
import { SidePanel } from "@/components/layout/SidePanel";
import { TitleBar } from "@/components/layout/TitleBar";
import { PlaylistDialogs } from "@/components/media/PlaylistDialogs";
import { PlayerBar } from "@/components/player/PlayerBar";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { ToastViewport } from "@/components/primitives/ToastViewport";

export function AppShell({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-bg-void text-text-primary">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TitleBar />

          <div className="flex min-h-0 flex-1 overflow-hidden">
            <main className="min-w-0 flex-1 overflow-hidden bg-bg-void">
              <ScrollArea className="h-full w-full">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={routeKey}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                    className="min-h-full"
                  >
                    {children}
                  </motion.div>
                </AnimatePresence>
              </ScrollArea>
            </main>

            <SidePanel />
          </div>
        </div>
      </div>

      <PlayerBar />
      <PlaylistDialogs />
      <ToastViewport />
    </div>
  );
}
