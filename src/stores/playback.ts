import { create } from "zustand";

import { api } from "@/api/commands";
import type {
  AudioStreamInfo,
  Lyrics,
  PlaybackStatePayload,
  PlaybackStatus,
  QueueSnapshot,
  Track,
} from "@/api/types";

interface PlaybackStore {
  status: PlaybackStatus;
  track: Track | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  streamInfo: AudioStreamInfo;
  queue: QueueSnapshot;
  lyrics: Lyrics | null;
  lyricsLoading: boolean;
  hydrate: () => Promise<void>;
  applyState: (payload: PlaybackStatePayload) => void;
  applyProgress: (positionMs: number, durationMs: number) => void;
  applyStreamInfo: (info: AudioStreamInfo) => void;
  applyQueue: (queue: QueueSnapshot) => void;
  applyLyrics: (trackId: string, loading: boolean, lyrics: Lyrics | null) => void;
  retryLyrics: () => Promise<void>;
}

const EMPTY_STREAM: AudioStreamInfo = {
  codec: null,
  sample_rate_hz: null,
  bitrate_kbps: null,
  channels: null,
  output_driver: null,
};

const EMPTY_QUEUE: QueueSnapshot = {
  tracks: [],
  current_index: null,
  shuffle: false,
  repeat: "off",
};

export const usePlaybackStore = create<PlaybackStore>((set, get) => ({
  status: { kind: "stopped" },
  track: null,
  positionMs: 0,
  durationMs: 0,
  volume: 0.85,
  muted: false,
  streamInfo: EMPTY_STREAM,
  queue: EMPTY_QUEUE,
  lyrics: null,
  lyricsLoading: false,

  hydrate: async () => {
    try {
      const [pb, q] = await Promise.all([api.getPlaybackState(), api.getQueue()]);
      get().applyState(pb);
      set({ queue: q });
    } catch {
      // Safe fallback when previewing UI outside Tauri runtime.
    }
  },

  applyState: (payload) =>
    set({
      status: payload.status,
      track: payload.track,
      positionMs: payload.position_ms,
      durationMs: payload.duration_ms,
      volume: payload.volume,
      muted: payload.muted,
      streamInfo: payload.stream_info,
    }),

  applyProgress: (positionMs, durationMs) => set({ positionMs, durationMs }),

  applyStreamInfo: (streamInfo) => set({ streamInfo }),

  applyQueue: (queue) => set({ queue }),

  applyLyrics: (trackId, loading, lyrics) => {
    const activeId = get().track?.id;
    if (activeId && activeId !== trackId) return;
    set({ lyricsLoading: loading, lyrics });
  },

  retryLyrics: async () => {
    const active = get().track;
    if (!active) return;
    set({ lyricsLoading: true });
    try {
      const found = await api.fetchLyrics(active);
      if (get().track?.id === active.id) {
        set({ lyrics: found, lyricsLoading: false });
      }
    } catch {
      set({ lyricsLoading: false });
    }
  },
}));
