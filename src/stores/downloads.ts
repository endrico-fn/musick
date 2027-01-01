import { create } from "zustand";

import { api } from "@/api/commands";
import type { DownloadedTrack, DownloadProgressPayload, Track } from "@/api/types";

interface ActiveDownload {
  status: "queued" | "downloading";
  progressPct: number;
}

interface DownloadsStore {
  items: DownloadedTrack[];
  downloadedIds: Set<string>;
  active: Record<string, ActiveDownload>;
  loaded: boolean;
  refresh: () => Promise<void>;
  applyProgress: (payload: DownloadProgressPayload) => void;
  downloadTrack: (track: Track) => Promise<void>;
  downloadTracks: (tracks: Track[]) => Promise<number>;
  deleteDownload: (trackId: string) => Promise<void>;
  clearDownloads: () => Promise<void>;
}

export const useDownloadsStore = create<DownloadsStore>((set, get) => ({
  items: [],
  downloadedIds: new Set(),
  active: {},
  loaded: false,

  refresh: async () => {
    try {
      const items = await api.getDownloads();
      set({
        items,
        downloadedIds: new Set(items.map((d) => d.track.id)),
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },

  applyProgress: (payload) => {
    const { track_id: id, status, progress_pct: progressPct } = payload;
    if (status === "queued" || status === "downloading") {
      set((s) => ({
        active: { ...s.active, [id]: { status, progressPct } },
      }));
      return;
    }
    set((s) => {
      const nextActive = { ...s.active };
      delete nextActive[id];
      return { active: nextActive };
    });
    if (status === "completed") {
      void get().refresh();
    } else if (status === "removed") {
      set((s) => {
        if (!s.downloadedIds.has(id)) return s;
        const items = s.items.filter((d) => d.track.id !== id);
        const downloadedIds = new Set(s.downloadedIds);
        downloadedIds.delete(id);
        return { items, downloadedIds };
      });
    }
  },

  downloadTrack: async (track) => {
    await api.downloadTrack(track);
  },

  downloadTracks: async (tracks) => {
    const missing = tracks.filter((t) => !get().downloadedIds.has(t.id));
    if (missing.length === 0) return 0;
    return api.downloadTracks(missing);
  },

  deleteDownload: async (trackId) => {
    await api.deleteDownload(trackId);
    set((s) => {
      const items = s.items.filter((d) => d.track.id !== trackId);
      const downloadedIds = new Set(s.downloadedIds);
      downloadedIds.delete(trackId);
      return { items, downloadedIds };
    });
  },

  clearDownloads: async () => {
    await api.clearDownloads();
    set({ items: [], downloadedIds: new Set(), active: {} });
  },
}));
