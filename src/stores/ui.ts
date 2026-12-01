import { create } from "zustand";

import type { LocalPlaylist, Track } from "@/api/types";

export type SidePanelTab = "queue" | "lyrics";

export interface ToastItem {
  id: number;
  message: string;
  kind: "info" | "error" | "success";
}

interface UiStore {
  sidePanelOpen: boolean;
  sidePanelTab: SidePanelTab;
  toasts: ToastItem[];
  createPlaylistTracks: Track[] | null;
  renamePlaylistTarget: LocalPlaylist | null;
  addToPlaylistTrack: Track | null;
  searchFocusSeq: number;
  toggleSidePanel: (tab: SidePanelTab) => void;
  closeSidePanel: () => void;
  pushToast: (message: string, kind?: "info" | "error" | "success") => void;
  dismissToast: (id: number) => void;
  openCreatePlaylist: (initialTracks?: Track[]) => void;
  closeCreatePlaylist: () => void;
  openRenamePlaylist: (playlist: LocalPlaylist) => void;
  closeRenamePlaylist: () => void;
  openAddToPlaylist: (track: Track) => void;
  closeAddToPlaylist: () => void;
  triggerSearchFocus: () => void;
}

let toastSeq = 0;

export const useUiStore = create<UiStore>((set, get) => ({
  sidePanelOpen: false,
  sidePanelTab: "queue",
  toasts: [],
  createPlaylistTracks: null,
  renamePlaylistTarget: null,
  addToPlaylistTrack: null,
  searchFocusSeq: 0,

  toggleSidePanel: (tab) => {
    const { sidePanelOpen, sidePanelTab } = get();
    if (sidePanelOpen && sidePanelTab === tab) {
      set({ sidePanelOpen: false });
    } else {
      set({ sidePanelOpen: true, sidePanelTab: tab });
    }
  },

  closeSidePanel: () => set({ sidePanelOpen: false }),

  pushToast: (message, kind = "info") => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((item) => item.id !== id) })),

  openCreatePlaylist: (initialTracks = []) => set({ createPlaylistTracks: initialTracks }),
  closeCreatePlaylist: () => set({ createPlaylistTracks: null }),

  openRenamePlaylist: (playlist) => set({ renamePlaylistTarget: playlist }),
  closeRenamePlaylist: () => set({ renamePlaylistTarget: null }),

  openAddToPlaylist: (track) => set({ addToPlaylistTrack: track }),
  closeAddToPlaylist: () => set({ addToPlaylistTrack: null }),

  triggerSearchFocus: () => set((s) => ({ searchFocusSeq: s.searchFocusSeq + 1 })),
}));
