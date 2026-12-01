import { create } from "zustand";

import type { SearchFilter } from "@/api/types";

export type LibraryTab = "liked" | "playlists" | "albums" | "artists" | "history";

export type Route =
  | { page: "home" }
  | { page: "search"; query: string; filter: SearchFilter }
  | { page: "album"; browseId: string }
  | { page: "playlist"; playlistId: string; isLocal: boolean }
  | { page: "artist"; browseId: string }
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
  canGoBack: () => boolean;
  canGoForward: () => boolean;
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
    set({
      current: next,
      backStack: [...backStack, current],
      forwardStack: forwardStack.slice(0, -1),
    });
  },

  canGoBack: () => get().backStack.length > 0,
  canGoForward: () => get().forwardStack.length > 0,
}));
