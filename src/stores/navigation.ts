import { create } from "zustand";

import type { SearchFilter } from "@/api/types";
import { useUiStore } from "@/stores/ui";

export type LibraryTab = "playlists" | "downloads" | "albums" | "artists" | "history";

export type Route =
  | { page: "home" }
  | { page: "search"; query: string; filter: SearchFilter }
  | { page: "album"; browseId: string }
  | { page: "playlist"; playlistId: string; isLocal: boolean }
  | { page: "artist"; browseId: string }
  | { page: "liked" }
  | { page: "library"; tab: LibraryTab }
  | { page: "player" }
  | { page: "settings" };

interface NavigationState {
  current: Route;
  backStack: Route[];
  forwardStack: Route[];
  navigate: (next: Route) => void;
  goBack: () => void;
  goForward: () => void;
}

function routesEqual(a: Route, b: Route): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const useNavigationStore = create<NavigationState>((set, get) => ({
  current: { page: "home" },
  backStack: [],
  forwardStack: [],

  navigate: (next) => {
    const { current, backStack } = get();
    if (routesEqual(current, next)) return;
    useUiStore.getState().syncRouteSidebar(next.page);
    set({
      current: next,
      backStack: [...backStack.slice(-49), current],
      forwardStack: [],
    });
  },

  goBack: () => {
    const { current, backStack, forwardStack } = get();
    const prev = backStack[backStack.length - 1];
    if (!prev) return;
    useUiStore.getState().syncRouteSidebar(prev.page);
    set({
      current: prev,
      backStack: backStack.slice(0, -1),
      forwardStack: [...forwardStack, current],
    });
  },

  goForward: () => {
    const { current, backStack, forwardStack } = get();
    const next = forwardStack[forwardStack.length - 1];
    if (!next) return;
    useUiStore.getState().syncRouteSidebar(next.page);
    set({
      current: next,
      backStack: [...backStack, current],
      forwardStack: forwardStack.slice(0, -1),
    });
  },
}));
