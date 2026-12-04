import { ChevronLeft, ChevronRight, Copy, Menu, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/api/commands";
import { Button } from "@/components/primitives/Button";
import { Tooltip } from "@/components/primitives/Tooltip";
import { SearchBar } from "@/components/search/SearchBar";
import { cn } from "@/lib/cn";
import { useNavigationStore } from "@/stores/navigation";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

export function TitleBar({ hidden = false }: { hidden?: boolean }) {
  const goBack = useNavigationStore((s) => s.goBack);
  const goForward = useNavigationStore((s) => s.goForward);
  const canGoBack = useNavigationStore((s) => s.backStack.length > 0);
  const canGoForward = useNavigationStore((s) => s.forwardStack.length > 0);
  const effectiveNativeTitlebar = useSettingsStore((s) => s.effectiveNativeTitlebar);
  const toggleMobileNav = useUiStore((s) => s.toggleMobileNav);

  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: number | null = null;
    const syncMaximized = () => {
      api
        .windowIsMaximized()
        .then((isMax) => {
          if (active) setMaximized(isMax);
        })
        .catch(() => {});
    };
    const onResize = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        syncMaximized();
      }, 150);
    };
    syncMaximized();
    window.addEventListener("resize", onResize);
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const dragAttr = !effectiveNativeTitlebar ? "" : undefined;

  return (
    <header
      aria-hidden={hidden}
      inert={hidden || undefined}
      data-tauri-drag-region={dragAttr}
      className={cn(
        "float-bar-glass z-20 flex shrink-0 items-center gap-1.5 overflow-hidden px-2.5 transition-[height,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(200px,460px)_minmax(0,1fr)] sm:gap-3 sm:px-4",
        hidden
          ? "pointer-events-none h-0 border-b-0 opacity-0"
          : "h-12 border-b border-border-subtle/40 opacity-100",
      )}
    >
      <div
        data-tauri-drag-region={dragAttr}
        className="flex shrink-0 items-center gap-0.5 sm:min-w-0 sm:gap-1"
      >
        <Button
          variant="ghost"
          size="iconSm"
          onClick={toggleMobileNav}
          aria-label="Open navigation menu"
          className="md:hidden"
        >
          <Menu className="h-4 w-4" strokeWidth={1.7} />
        </Button>

        <Tooltip label="Back (Alt+Left)" side="bottom">
          <Button
            variant="ghost"
            size="iconSm"
            disabled={!canGoBack}
            onClick={goBack}
            aria-label="Go back"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.6} />
          </Button>
        </Tooltip>
        <div className="hidden sm:block">
          <Tooltip label="Forward (Alt+Right)" side="bottom">
            <Button
              variant="ghost"
              size="iconSm"
              disabled={!canGoForward}
              onClick={goForward}
              aria-label="Go forward"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.6} />
            </Button>
          </Tooltip>
        </div>
        <div data-tauri-drag-region={dragAttr} className="hidden h-7 flex-1 sm:block" />
      </div>

      <div className="flex min-w-0 flex-1 justify-center sm:flex-none">
        <SearchBar />
      </div>

      {!effectiveNativeTitlebar ? (
        <div
          data-tauri-drag-region={dragAttr}
          className="flex shrink-0 items-center justify-end gap-0.5 sm:min-w-0"
        >
          <div data-tauri-drag-region={dragAttr} className="hidden h-7 flex-1 sm:block" />
          <button
            type="button"
            onClick={() => void api.windowMinimize()}
            aria-label="Minimize window"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-bg-hover/80 hover:text-text-primary sm:w-8"
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={async () => {
              const next = await api.windowToggleMaximize();
              setMaximized(next);
            }}
            aria-label={maximized ? "Restore window" : "Maximize window"}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-bg-hover/80 hover:text-text-primary sm:w-8"
          >
            {maximized ? (
              <Copy className="h-3 w-3" strokeWidth={1.6} />
            ) : (
              <Square className="h-3 w-3" strokeWidth={1.6} />
            )}
          </button>
          <button
            type="button"
            onClick={() => void api.windowClose()}
            aria-label="Close window"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors duration-fast hover:bg-danger/20 hover:text-danger sm:w-8"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
        </div>
      ) : (
        <div data-tauri-drag-region={dragAttr} className="hidden h-7 sm:block" />
      )}
    </header>
  );
}
