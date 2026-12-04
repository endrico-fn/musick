import { create } from "zustand";

import { api } from "@/api/commands";
import type {
  AudioStreamInfo,
  Lyrics,
  PlaybackStatePayload,
  PlaybackStatus,
  QueueSnapshot,
  Track,
  TranslatedLyrics,
} from "@/api/types";
import { getLanguageOption } from "@/lib/languages";
import { useSettingsStore } from "@/stores/settings";

interface PendingSeek {
  targetMs: number;
  expiresAt: number;
}

interface PlaybackStore {
  status: PlaybackStatus;
  track: Track | null;
  positionMs: number;
  positionUpdatedAt: number;
  durationMs: number;
  pendingSeek: PendingSeek | null;
  volume: number;
  muted: boolean;
  streamInfo: AudioStreamInfo;
  queue: QueueSnapshot;
  lyrics: Lyrics | null;
  lyricsLoading: boolean;
  lyricsOffsetMs: number;
  translateEnabled: boolean;
  translatedLyrics: TranslatedLyrics | null;
  translating: boolean;
  translateError: string | null;
  hydrate: () => Promise<void>;
  applyState: (payload: PlaybackStatePayload) => void;
  applyProgress: (positionMs: number, durationMs: number) => void;
  setPendingSeek: (targetMs: number) => void;
  applyStreamInfo: (info: AudioStreamInfo) => void;
  applyQueue: (queue: QueueSnapshot) => void;
  applyLyrics: (trackId: string, loading: boolean, lyrics: Lyrics | null) => void;
  nudgeLyricsOffset: (deltaMs: number) => void;
  resetLyricsOffset: () => void;
  retryLyrics: () => Promise<void>;
  toggleTranslate: () => Promise<void>;
  translateCurrentLyrics: (lang?: string) => Promise<void>;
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

let lyricsReqSeq = 0;
let translateReqSeq = 0;

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function normalizeLangKey(lang: string): string {
  return lang.trim().toLowerCase();
}

export function getInterpolatedPositionMs(
  state: Pick<PlaybackStore, "status" | "positionMs" | "positionUpdatedAt" | "durationMs">,
): number {
  if (state.status.kind !== "playing") {
    return state.positionMs;
  }
  const elapsed = Math.max(0, nowMs() - state.positionUpdatedAt);
  const interpolated = state.positionMs + Math.min(elapsed, 2500);
  return state.durationMs > 0 ? Math.min(interpolated, state.durationMs) : interpolated;
}

export const usePlaybackStore = create<PlaybackStore>((set, get) => ({
  status: { kind: "stopped" },
  track: null,
  positionMs: 0,
  positionUpdatedAt: nowMs(),
  durationMs: 0,
  pendingSeek: null,
  volume: 0.85,
  muted: false,
  streamInfo: EMPTY_STREAM,
  queue: EMPTY_QUEUE,
  lyrics: null,
  lyricsLoading: false,
  lyricsOffsetMs: 0,
  translateEnabled: false,
  translatedLyrics: null,
  translating: false,
  translateError: null,

  hydrate: async () => {
    try {
      const [pb, q] = await Promise.all([api.getPlaybackState(), api.getQueue()]);
      get().applyState(pb);
      set({ queue: q });
      if (pb.track && !get().lyrics && !get().lyricsLoading) {
        void get().retryLyrics();
      }
    } catch {
      // Safe fallback when previewing UI outside Tauri runtime.
    }
  },

  applyState: (payload) =>
    set((prev) => {
      const changed = prev.track?.id !== payload.track?.id;
      if (changed) {
        lyricsReqSeq += 1;
        translateReqSeq += 1;
      }
      return {
        status: payload.status,
        track: payload.track,
        positionMs: payload.position_ms,
        positionUpdatedAt: nowMs(),
        durationMs: payload.duration_ms,
        pendingSeek: changed ? null : prev.pendingSeek,
        volume: payload.volume,
        muted: payload.muted,
        streamInfo: payload.stream_info,
        ...(changed
          ? {
              lyrics: null,
              lyricsLoading: false,
              lyricsOffsetMs: 0,
              translatedLyrics: null,
              translating: false,
              translateError: null,
            }
          : {}),
      };
    }),

  applyProgress: (positionMs, durationMs) =>
    set((prev) => {
      const now = nowMs();
      if (prev.pendingSeek) {
        const withinWindow = now < prev.pendingSeek.expiresAt;
        const nearTarget = Math.abs(positionMs - prev.pendingSeek.targetMs) <= 1500;
        if (withinWindow && !nearTarget) {
          return { durationMs };
        }
      }
      return {
        positionMs,
        positionUpdatedAt: now,
        durationMs,
        pendingSeek: null,
      };
    }),

  setPendingSeek: (targetMs) => {
    const now = nowMs();
    set({
      positionMs: targetMs,
      positionUpdatedAt: now,
      pendingSeek: { targetMs, expiresAt: now + 900 },
    });
  },

  applyStreamInfo: (streamInfo) => set({ streamInfo }),

  applyQueue: (queue) => set({ queue }),

  applyLyrics: (trackId, loading, lyrics) => {
    const activeId = get().track?.id;
    if (!activeId || activeId !== trackId) return;
    lyricsReqSeq += 1;
    translateReqSeq += 1;
    set({
      lyricsLoading: loading,
      lyrics,
      translatedLyrics: null,
      translating: false,
      translateError: null,
    });
    if (!loading && lyrics && !lyrics.instrumental && get().translateEnabled) {
      void get().translateCurrentLyrics();
    }
  },

  nudgeLyricsOffset: (deltaMs) =>
    set((s) => ({
      lyricsOffsetMs: Math.max(-2500, Math.min(2500, s.lyricsOffsetMs + deltaMs)),
    })),

  resetLyricsOffset: () => set({ lyricsOffsetMs: 0 }),

  retryLyrics: async () => {
    const active = get().track;
    if (!active) return;
    const reqSeq = ++lyricsReqSeq;
    translateReqSeq += 1;
    set({
      lyricsLoading: true,
      translatedLyrics: null,
      translating: false,
      translateError: null,
    });
    try {
      const found = await api.fetchLyrics(active);
      if (reqSeq === lyricsReqSeq && get().track?.id === active.id) {
        set({ lyrics: found, lyricsLoading: false });
        if (found && !found.instrumental && get().translateEnabled) {
          void get().translateCurrentLyrics();
        }
      }
    } catch {
      if (reqSeq === lyricsReqSeq && get().track?.id === active.id) {
        set({ lyricsLoading: false });
      }
    }
  },

  toggleTranslate: async () => {
    const next = !get().translateEnabled;
    if (!next) {
      translateReqSeq += 1;
      set({ translateEnabled: false, translating: false, translateError: null });
      return;
    }
    set({ translateEnabled: true, translateError: null });
    const { lyrics, translatedLyrics } = get();
    const targetLang = getLanguageOption(
      useSettingsStore.getState().config.lyrics_translate_lang,
    ).code;
    if (
      lyrics &&
      !lyrics.instrumental &&
      (!translatedLyrics ||
        translatedLyrics.track_id !== lyrics.track_id ||
        normalizeLangKey(translatedLyrics.target_lang) !== normalizeLangKey(targetLang))
    ) {
      await get().translateCurrentLyrics(targetLang);
    }
  },

  translateCurrentLyrics: async (lang) => {
    const { lyrics } = get();
    if (!lyrics || lyrics.instrumental) return;
    const targetLang = getLanguageOption(
      lang ?? useSettingsStore.getState().config.lyrics_translate_lang,
    ).code;
    const seq = ++translateReqSeq;
    set({ translating: true, translateError: null });
    try {
      const translated = await api.translateLyrics(lyrics, targetLang);
      if (seq === translateReqSeq && get().lyrics?.track_id === lyrics.track_id) {
        set({ translatedLyrics: translated, translating: false, translateError: null });
      }
    } catch {
      if (seq === translateReqSeq) {
        set({
          translating: false,
          translateError: "Translation unavailable right now",
        });
      }
    }
  },
}));
