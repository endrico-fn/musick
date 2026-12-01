import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type {
  AudioStreamInfo,
  LyricsPayload,
  PlaybackStatePayload,
  ProgressPayload,
  QueueSnapshot,
  ToastPayload,
} from "@/api/types";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export async function subscribeTauriEvents(): Promise<() => void> {
  const unlisteners: UnlistenFn[] = [];

  try {
    unlisteners.push(
      await listen<PlaybackStatePayload>("musick://playback-state", (e) => {
        const prevId = usePlaybackStore.getState().track?.id;
        usePlaybackStore.getState().applyState(e.payload);
        if (e.payload.track && e.payload.track.id !== prevId) {
          void useLibraryStore.getState().refresh();
        }
      }),
    );

    unlisteners.push(
      await listen<ProgressPayload>("musick://progress", (e) => {
        usePlaybackStore.getState().applyProgress(e.payload.position_ms, e.payload.duration_ms);
      }),
    );

    unlisteners.push(
      await listen<AudioStreamInfo>("musick://stream-info", (e) => {
        usePlaybackStore.getState().applyStreamInfo(e.payload);
      }),
    );

    unlisteners.push(
      await listen<QueueSnapshot>("musick://queue-updated", (e) => {
        usePlaybackStore.getState().applyQueue(e.payload);
      }),
    );

    unlisteners.push(
      await listen<LyricsPayload>("musick://lyrics-updated", (e) => {
        usePlaybackStore
          .getState()
          .applyLyrics(e.payload.track_id, e.payload.loading, e.payload.lyrics);
      }),
    );

    unlisteners.push(
      await listen<ToastPayload>("musick://toast", (e) => {
        useUiStore.getState().pushToast(e.payload.message, e.payload.kind);
      }),
    );
  } catch {
    // Graceful no-op when running outside Tauri runtime (e.g. plain Vite preview).
  }

  return () => {
    for (const unlisten of unlisteners) {
      unlisten();
    }
  };
}
