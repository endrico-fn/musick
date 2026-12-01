import { ChevronLeft, ChevronRight, Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/api/commands";
import { Button } from "@/components/primitives/Button";
import { Tooltip } from "@/components/primitives/Tooltip";
import { SearchBar } from "@/components/search/SearchBar";
import { useNavigationStore } from "@/stores/navigation";
import { useSettingsStore } from "@/stores/settings";

export function TitleBar() {
  const goBack = useNavigationStore((s) => s.goBack);
  const goForward = useNavigationStore((s) => s.goForward);
  const canGoBack = useNavigationStore((s) => s.backStack.length > 0);
  const canGoForward = useNavigationStore((s) => s.forwardStack.length > 0);
  const useNativeTitlebar = useSettingsStore((s) => s.config.use_native_titlebar);

  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    api
      .windowIsMaximized()
      .then(setMaximized)
      .catch(() => {});
  }, []);

  return (
    <header
      data-tauri-drag-region={!useNativeTitlebar ? "" : undefined}
      className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-bg-surface px-3"
    >
      <div className="flex items-center gap-1">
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

      <div className="flex flex-1 justify-center px-2">
        <SearchBar />
      </div>

      {!useNativeTitlebar ? (
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => void api.windowMinimize()}
            aria-label="Minimize window"
            className="inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-fast hover:bg-bg-hover hover:text-text-primary"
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
            className="inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-fast hover:bg-bg-hover hover:text-text-primary"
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
            className="inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-fast hover:bg-danger/20 hover:text-danger"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
        </div>
      ) : (
        <div className="w-16" />
      )}
    </header>
  );
}
