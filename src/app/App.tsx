import { useEffect } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { TooltipProvider } from "@/components/primitives/Tooltip";
import { AlbumPage } from "@/pages/AlbumPage";
import { ArtistPage } from "@/pages/ArtistPage";
import { HomePage } from "@/pages/HomePage";
import { LibraryPage } from "@/pages/LibraryPage";
import { PlayerPage } from "@/pages/PlayerPage";
import { PlaylistPage } from "@/pages/PlaylistPage";
import { SearchPage } from "@/pages/SearchPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { useLibraryStore } from "@/stores/library";
import { type Route, useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";

import { bindKeyboardShortcuts } from "./shortcuts";
import { subscribeTauriEvents } from "./tauri-events";

function renderRoute(route: Route) {
  switch (route.page) {
    case "home":
      return <HomePage />;
    case "search":
      return <SearchPage query={route.query} filter={route.filter} />;
    case "album":
      return <AlbumPage browseId={route.browseId} />;
    case "playlist":
      return <PlaylistPage playlistId={route.playlistId} isLocal={route.isLocal} />;
    case "artist":
      return <ArtistPage browseId={route.browseId} />;
    case "library":
      return <LibraryPage tab={route.tab} />;
    case "player":
      return <PlayerPage />;
    case "settings":
      return <SettingsPage />;
  }
}

export function App() {
  const current = useNavigationStore((s) => s.current);

  useEffect(() => {
    void useSettingsStore.getState().hydrate();
    void useLibraryStore.getState().refresh();
    void usePlaybackStore.getState().hydrate();

    const unbindKeys = bindKeyboardShortcuts();
    let unlistenEvents: (() => void) | undefined;
    void subscribeTauriEvents().then((fn) => {
      unlistenEvents = fn;
    });

    return () => {
      unbindKeys();
      unlistenEvents?.();
    };
  }, []);

  return (
    <TooltipProvider>
      <AppShell routeKey={JSON.stringify(current)}>{renderRoute(current)}</AppShell>
    </TooltipProvider>
  );
}
