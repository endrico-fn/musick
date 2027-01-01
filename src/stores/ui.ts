import { create } from "zustand";

import type { LocalPlaylist, Track } from "@/api/types";

export type LyricsDisplayMode = "script" | "kinetic";
export type StageRightPane = "lyrics" | "upnext";

interface ToastItem {
  id: number;
  message: string;
  kind: "info" | "error" | "success";
  closing?: boolean;
}

interface UiStore {
  queueOpen: boolean;
  focusMode: boolean;
  mobileNavOpen: boolean;
  sidebarCollapsed: boolean;
  sidebarUserCollapsed: boolean;
  onPlayerRoute: boolean;
  lyricsMode: LyricsDisplayMode;
  stageRightPane: StageRightPane;
  toasts: ToastItem[];
  createPlaylistTracks: Track[] | null;
  renamePlaylistTarget: LocalPlaylist | null;
  deletePlaylistTarget: LocalPlaylist | null;
  addToPlaylistTrack: Track | null;
  searchFocusSeq: number;
  toggleQueue: () => void;
  closeQueue: () => void;
  toggleFocusMode: () => void;
  exitFocusMode: () => void;
  toggleMobileNav: () => void;
  closeMobileNav: () => void;
  toggleSidebar: () => void;
  syncRouteSidebar: (page: string) => void;
  setLyricsMode: (mode: LyricsDisplayMode) => void;
  setStageRightPane: (pane: StageRightPane) => void;
  pushToast: (message: string, kind?: "info" | "error" | "success") => void;
  dismissToast: (id: number) => void;
  openCreatePlaylist: (initialTracks?: Track[]) => void;
  closeCreatePlaylist: () => void;
  openRenamePlaylist: (playlist: LocalPlaylist) => void;
  closeRenamePlaylist: () => void;
  openDeletePlaylist: (playlist: LocalPlaylist) => void;
  closeDeletePlaylist: () => void;
  openAddToPlaylist: (track: Track) => void;
  closeAddToPlaylist: () => void;
  triggerSearchFocus: () => void;
}

const SIDEBAR_STORAGE_KEY = "musick:sidebar-collapsed";
const LYRICS_MODE_KEY = "musick:lyrics-mode";
let toastSeq = 0;

function readInitialSidebarCollapsed(): boolean {
  try {
    return (
      typeof window !== "undefined" && window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

function readInitialLyricsMode(): LyricsDisplayMode {
  try {
    return typeof window !== "undefined" &&
      window.localStorage.getItem(LYRICS_MODE_KEY) === "kinetic"
      ? "kinetic"
      : "script";
  } catch {
    return "script";
  }
}

const initialUserCollapsed = readInitialSidebarCollapsed();

export const useUiStore = create<UiStore>((set, get) => ({
  queueOpen: false,
  focusMode: false,
  mobileNavOpen: false,
  sidebarCollapsed: initialUserCollapsed,
  sidebarUserCollapsed: initialUserCollapsed,
  onPlayerRoute: false,
  lyricsMode: readInitialLyricsMode(),
  stageRightPane: "lyrics",
  toasts: [],
  createPlaylistTracks: null,
  renamePlaylistTarget: null,
  deletePlaylistTarget: null,
  addToPlaylistTrack: null,
  searchFocusSeq: 0,

  toggleQueue: () => set((s) => ({ queueOpen: !s.queueOpen })),
  closeQueue: () => set({ queueOpen: false }),
  toggleFocusMode: () => set((s) => ({ focusMode: !s.focusMode })),
  exitFocusMode: () => set({ focusMode: false }),
  toggleMobileNav: () => set((s) => ({ mobileNavOpen: !s.mobileNavOpen })),
  closeMobileNav: () => set({ mobileNavOpen: false }),

  toggleSidebar: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      if (s.onPlayerRoute) {
        return { sidebarCollapsed: next };
      }
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors in restricted contexts.
      }
      return { sidebarCollapsed: next, sidebarUserCollapsed: next };
    }),

  syncRouteSidebar: (page) =>
    set((s) => {
      const enteringPlayer = page === "player";
      if (enteringPlayer === s.onPlayerRoute) {
        return s.mobileNavOpen ? { mobileNavOpen: false } : s;
      }
      return {
        onPlayerRoute: enteringPlayer,
        mobileNavOpen: false,
        focusMode: enteringPlayer ? s.focusMode : false,
      };
    }),

  setLyricsMode: (mode) => {
    try {
      window.localStorage.setItem(LYRICS_MODE_KEY, mode);
    } catch {
      // Ignore storage write errors in restricted contexts.
    }
    set({ lyricsMode: mode, stageRightPane: "lyrics" });
  },

  setStageRightPane: (stageRightPane) => set({ stageRightPane }),

  pushToast: (message, kind = "info") => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind, closing: false }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3000);
  },

  dismissToast: (id) => {
    const existing = get().toasts.find((item) => item.id === id);
    if (!existing || existing.closing) return;
    set((s) => ({
      toasts: s.toasts.map((item) => (item.id === id ? { ...item, closing: true } : item)),
    }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((item) => item.id !== id) }));
    }, 180);
  },

  openCreatePlaylist: (initialTracks = []) => set({ createPlaylistTracks: initialTracks }),
  closeCreatePlaylist: () => set({ createPlaylistTracks: null }),

  openRenamePlaylist: (playlist) => set({ renamePlaylistTarget: playlist }),
  closeRenamePlaylist: () => set({ renamePlaylistTarget: null }),

  openDeletePlaylist: (playlist) => set({ deletePlaylistTarget: playlist }),
  closeDeletePlaylist: () => set({ deletePlaylistTarget: null }),

  openAddToPlaylist: (track) => set({ addToPlaylistTrack: track }),
  closeAddToPlaylist: () => set({ addToPlaylistTrack: null }),

  triggerSearchFocus: () => set((s) => ({ searchFocusSeq: s.searchFocusSeq + 1 })),
}));
