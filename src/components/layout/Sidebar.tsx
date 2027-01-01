import {
  Disc3,
  Heart,
  Home,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import { Button } from "@/components/primitives/Button";
import { EqualizerBars } from "@/components/primitives/EqualizerBars";
import { Tooltip } from "@/components/primitives/Tooltip";
import { SidebarUpdatePill } from "@/components/updater/SidebarUpdatePill";
import { cn } from "@/lib/cn";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

import { SidebarNavItem } from "./SidebarNavItem";
import { SidebarPlaylists } from "./SidebarPlaylists";

export function Sidebar({
  hidden = false,
  dockOffset = false,
}: {
  hidden?: boolean;
  dockOffset?: boolean;
}) {
  const current = useNavigationStore((s) => s.current);
  const navigate = useNavigationStore((s) => s.navigate);
  const likedCount = useLibraryStore((s) => s.likedTracks.length);
  const isPlaying = usePlaybackStore((s) => s.status.kind === "playing");
  const effectiveNativeTitlebar = useSettingsStore((s) => s.effectiveNativeTitlebar);
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const mobileNavOpen = useUiStore((s) => s.mobileNavOpen);
  const closeMobileNav = useUiStore((s) => s.closeMobileNav);

  const handleNavigate = (action: () => void) => {
    action();
    closeMobileNav();
  };

  const renderRailContent = (isCompact: boolean, isMobileDrawer: boolean) => {
    const dragAttr = !effectiveNativeTitlebar && !isMobileDrawer ? "" : undefined;
    const controlsDisabled = hidden && !isMobileDrawer;
    const indicatorScope = isMobileDrawer ? "mobile" : "desktop";

    return (
      <div className="flex h-full w-full min-w-0 flex-col">
        {/* Top Brand + Collapse / Close Control (w-12 right slot centers at 32px in w-16) */}
        <div data-tauri-drag-region={dragAttr} className="flex h-12 shrink-0 items-center px-2">
          <div
            className={cn(
              "min-w-0 flex-1 overflow-hidden transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
              isCompact
                ? "pointer-events-none -translate-x-1.5 opacity-0"
                : "translate-x-0 opacity-100",
            )}
          >
            <div className="flex items-center gap-2 whitespace-nowrap pl-3">
              <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
              <span className="text-body font-semibold tracking-tight text-text-primary">
                musick
              </span>
            </div>
          </div>

          <div className="flex w-12 shrink-0 items-center justify-center">
            {isMobileDrawer ? (
              <Button
                variant="ghost"
                size="iconSm"
                onMouseDown={(e) => e.preventDefault()}
                onClick={closeMobileNav}
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </Button>
            ) : (
              <Tooltip
                label={isCompact ? "Expand navigation (Ctrl+B)" : "Collapse navigation (Ctrl+B)"}
                side="right"
              >
                <Button
                  variant="ghost"
                  size="iconSm"
                  tabIndex={controlsDisabled ? -1 : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={toggleSidebar}
                  aria-label={isCompact ? "Expand sidebar" : "Collapse sidebar"}
                  className="transition-transform duration-fast active:scale-95"
                >
                  {isCompact ? (
                    <PanelLeftOpen className="h-4 w-4" strokeWidth={1.6} />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" strokeWidth={1.6} />
                  )}
                </Button>
              </Tooltip>
            )}
          </div>
        </div>

        {/* Borderless Editorial Primary Navigation */}
        <nav aria-label="Primary navigation" className="space-y-0.5 px-2 py-1">
          <SidebarNavItem
            icon={<Home className="h-4 w-4" strokeWidth={1.6} />}
            label="Home"
            collapsed={isCompact}
            disabled={controlsDisabled}
            indicatorScope={indicatorScope}
            active={current.page === "home"}
            onClick={() => handleNavigate(() => navigate({ page: "home" }))}
          />
          <SidebarNavItem
            icon={<Library className="h-4 w-4" strokeWidth={1.6} />}
            label="Library"
            collapsed={isCompact}
            disabled={controlsDisabled}
            indicatorScope={indicatorScope}
            active={current.page === "library"}
            onClick={() => handleNavigate(() => navigate({ page: "library", tab: "playlists" }))}
          />
          <SidebarNavItem
            icon={
              <Heart
                className={cn("h-4 w-4", current.page === "liked" && "fill-current")}
                strokeWidth={1.6}
              />
            }
            label="Liked Songs"
            trailing={
              likedCount > 0 ? (
                <span className="font-mono text-meta tabular-nums text-text-muted">
                  {likedCount}
                </span>
              ) : undefined
            }
            collapsed={isCompact}
            disabled={controlsDisabled}
            indicatorScope={indicatorScope}
            active={current.page === "liked"}
            onClick={() => handleNavigate(() => navigate({ page: "liked" }))}
          />
          <SidebarNavItem
            icon={<Disc3 className="h-4 w-4" strokeWidth={1.6} />}
            label="Now Playing"
            trailing={isPlaying ? <EqualizerBars active /> : undefined}
            collapsed={isCompact}
            disabled={controlsDisabled}
            indicatorScope={indicatorScope}
            active={current.page === "player"}
            onClick={() => handleNavigate(() => navigate({ page: "player" }))}
          />
        </nav>

        <div className="mx-3 my-2 h-px bg-border-subtle/45" />

        <SidebarPlaylists
          collapsed={isCompact}
          disabled={controlsDisabled}
          onSelect={closeMobileNav}
        />

        {/* Quiet Settings Utility Anchor */}
        <div className="shrink-0 space-y-1.5 border-t border-border-subtle/40 px-2 py-2">
          <SidebarUpdatePill
            collapsed={isCompact}
            disabled={controlsDisabled}
            onOpen={isMobileDrawer ? closeMobileNav : undefined}
          />
          <SidebarNavItem
            icon={<Settings className="h-4 w-4" strokeWidth={1.6} />}
            label="Settings"
            collapsed={isCompact}
            disabled={controlsDisabled}
            indicatorScope={indicatorScope}
            active={current.page === "settings"}
            onClick={() => handleNavigate(() => navigate({ page: "settings" }))}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        aria-hidden={hidden}
        inert={hidden || undefined}
        className={cn(
          "relative hidden h-full shrink-0 flex-col overflow-hidden bg-bg-void/45 transition-[width,opacity,padding] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border-subtle/40 md:flex",
          dockOffset ? "pb-16" : "pb-0",
          hidden ? "pointer-events-none w-0 opacity-0" : collapsed ? "w-16" : "w-56",
        )}
      >
        {renderRailContent(collapsed, false)}
      </aside>
      <AnimatePresence>
        {mobileNavOpen ? (
          <div className="fixed inset-0 z-40 md:hidden">
            <m.button
              type="button"
              aria-label="Close navigation menu"
              onClick={closeMobileNav}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, transition: { duration: 0.16, ease: [0.4, 0, 0.2, 1] } }}
              className="absolute inset-0 bg-bg-void/72"
            />
            <m.aside
              initial={{ x: "-100%" }}
              animate={{ x: "0%", transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ x: "-100%", transition: { duration: 0.2, ease: [0.4, 0, 0.2, 1] } }}
              className="float-sheet-glass relative flex h-full w-64 max-w-[82vw] flex-col border-r border-border-subtle/70 will-change-transform"
            >
              {renderRailContent(false, true)}
            </m.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
