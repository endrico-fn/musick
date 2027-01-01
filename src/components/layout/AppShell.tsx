import { AnimatePresence, m } from "motion/react";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";

import { Sidebar } from "@/components/layout/Sidebar";
import { SidePanel } from "@/components/layout/SidePanel";
import { ScrollContainerContext } from "@/components/layout/scroll-context";
import { TitleBar } from "@/components/layout/TitleBar";
import { PlaylistDialogs } from "@/components/media/PlaylistDialogs";
import { PlayerBar } from "@/components/player/PlayerBar";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { ToastViewport } from "@/components/primitives/ToastViewport";
import { UpdateDialog } from "@/components/updater/UpdateDialog";
import { cn } from "@/lib/cn";
import { DURATION_VIEW, EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import { useUiStore } from "@/stores/ui";

export function AppShell({
  routeKey,
  playerOpen = false,
  playerStage,
  children,
}: {
  routeKey: string;
  playerOpen?: boolean;
  playerStage: ReactNode;
  children: ReactNode;
}) {
  const focusMode = useUiStore((s) => s.focusMode);
  const exitFocusMode = useUiStore((s) => s.exitFocusMode);
  const queueOpen = useUiStore((s) => s.queueOpen);
  const closeQueue = useUiStore((s) => s.closeQueue);
  const mobileNavOpen = useUiStore((s) => s.mobileNavOpen);
  const closeMobileNav = useUiStore((s) => s.closeMobileNav);

  const scrollViewportRef = useRef<HTMLDivElement>(null);
  const prevRouteKeyRef = useRef(routeKey);

  useEffect(() => {
    if (!focusMode && !queueOpen && !mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (queueOpen) {
        closeQueue();
      } else if (mobileNavOpen) {
        closeMobileNav();
      } else if (focusMode) {
        exitFocusMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode, exitFocusMode, queueOpen, closeQueue, mobileNavOpen, closeMobileNav]);

  // Reset scroll synchronously before paint when switching browse pages so the
  // incoming page never flashes 1 frame at the previous page's scroll offset.
  useLayoutEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      if (scrollViewportRef.current) {
        scrollViewportRef.current.scrollTop = 0;
      }
    }
  }, [routeKey]);

  const cinemaActive = playerOpen && focusMode;

  return (
    <div className="ambient-canvas relative flex h-screen w-screen overflow-clip text-text-primary">
      <Sidebar hidden={cinemaActive} dockOffset={!playerOpen} />

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-clip">
        <TitleBar hidden={cinemaActive} />

        <main className="@container relative min-h-0 min-w-0 flex-1 overflow-clip">
          {/* Persistent Browse Layer: stays mounted underneath Now Playing so zero blink occurs */}
          <div
            aria-hidden={playerOpen}
            inert={playerOpen || undefined}
            className="h-full w-full pb-16"
          >
            <ScrollContainerContext.Provider value={scrollViewportRef}>
              <ScrollArea viewportRef={scrollViewportRef} className="h-full w-full">
                <m.div
                  key={routeKey}
                  initial={{ y: 5 }}
                  animate={{ y: 0 }}
                  transition={{ duration: DURATION_VIEW, ease: EASE_ENTER }}
                  className="min-h-full min-w-0 pb-10"
                >
                  {children}
                </m.div>
              </ScrollArea>
            </ScrollContainerContext.Provider>
          </div>

          {/*
           * Now Playing stage: 100% opaque GPU slide-over (never alpha-blends over Browse).
           * Keeping opacity locked at 1 eliminates split-second double-page ghosting and
           * empty black-void frames in both directions.
           */}
          <AnimatePresence>
            {playerOpen ? (
              <m.div
                key="now-playing-stage"
                initial={{ y: "100%" }}
                animate={{
                  y: "0%",
                  transition: { duration: 0.26, ease: EASE_ENTER },
                }}
                exit={{
                  y: "100%",
                  transition: { duration: 0.22, ease: EASE_EXIT },
                }}
                className="absolute inset-0 z-20 overflow-clip bg-bg-void will-change-transform"
              >
                {playerStage}
              </m.div>
            ) : null}
          </AnimatePresence>
        </main>
      </div>

      {/* Solid GPU-composited dock: glides off-screen without semi-transparent overlap */}
      <m.div
        initial={false}
        animate={{ y: playerOpen ? "100%" : "0%" }}
        transition={{
          duration: playerOpen ? 0.16 : 0.24,
          ease: playerOpen ? EASE_EXIT : EASE_ENTER,
        }}
        aria-hidden={playerOpen}
        inert={playerOpen || undefined}
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 will-change-transform",
          playerOpen && "pointer-events-none",
        )}
      >
        <PlayerBar active={!playerOpen} />
      </m.div>

      <SidePanel />

      <PlaylistDialogs />
      <UpdateDialog />
      <ToastViewport />
    </div>
  );
}
