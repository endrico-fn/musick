import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { useEffect, useRef } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { TooltipProvider } from "@/components/primitives/Tooltip";
import { AlbumPage } from "@/pages/AlbumPage";
import { ArtistPage } from "@/pages/ArtistPage";
import { HomePage } from "@/pages/HomePage";
import { LibraryPage } from "@/pages/LibraryPage";
import { LikedPage } from "@/pages/LikedPage";
import { PlayerPage } from "@/pages/PlayerPage";
import { PlaylistPage } from "@/pages/PlaylistPage";
import { SearchPage } from "@/pages/SearchPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { type Route, useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUpdaterStore } from "@/stores/updater";

import { bindKeyboardShortcuts } from "./shortcuts";
import { subscribeTauriEvents } from "./tauri-events";

type BrowseRoute = Exclude<Route, { page: "player" }>;

function routeTransitionKey(route: BrowseRoute): string {
  switch (route.page) {
    case "album":
      return `album:${route.browseId}`;
    case "artist":
      return `artist:${route.browseId}`;
    case "playlist":
      return `playlist:${route.isLocal ? "local" : "remote"}:${route.playlistId}`;
    default:
      return route.page;
  }
}

function renderBrowseRoute(route: BrowseRoute) {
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
    case "liked":
      return <LikedPage />;
    case "library":
      return <LibraryPage tab={route.tab} />;
    case "settings":
      return <SettingsPage />;
  }
}

export function App() {
  const current = useNavigationStore((s) => s.current);
  const lastBrowseRef = useRef<BrowseRoute>({ page: "home" });

  if (current.page !== "player") {
    lastBrowseRef.current = current;
  }

  const activeBrowse = current.page === "player" ? lastBrowseRef.current : current;
  const playerOpen = current.page === "player";

  useEffect(() => {
    void useSettingsStore.getState().hydrate();
    void useLibraryStore.getState().refresh();
    void useDownloadsStore.getState().refresh();
    void usePlaybackStore.getState().hydrate();
    void useUpdaterStore.getState().hydrate();

    const unbindKeys = bindKeyboardShortcuts();
    let cancelled = false;
    let unlistenEvents: (() => void) | undefined;
    void subscribeTauriEvents().then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlistenEvents = fn;
      }
    });

    return () => {
      cancelled = true;
      unbindKeys();
      unlistenEvents?.();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax}>
        <TooltipProvider skipDelayDuration={120}>
          <AppShell
            routeKey={routeTransitionKey(activeBrowse)}
            playerOpen={playerOpen}
            playerStage={<PlayerPage />}
          >
            {renderBrowseRoute(activeBrowse)}
          </AppShell>
        </TooltipProvider>
      </LazyMotion>
    </MotionConfig>
  );
}
