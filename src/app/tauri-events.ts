import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type {
  AudioStreamInfo,
  DownloadProgressPayload,
  LyricsPayload,
  PlaybackStatePayload,
  ProgressPayload,
  QueueSnapshot,
  ToastPayload,
} from "@/api/types";
import type { UpdateSnapshot } from "@/api/updater-types";
import { browseCache } from "@/lib/browse-cache";
import { clearTrackLinkCache } from "@/lib/track-navigation";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";
import { useUpdaterStore } from "@/stores/updater";

export async function subscribeTauriEvents(): Promise<() => void> {
  const unlisteners: UnlistenFn[] = [];

  try {
    unlisteners.push(
      await listen<PlaybackStatePayload>("musick://playback-state", (e) => {
        const prevId = usePlaybackStore.getState().track?.id;
        usePlaybackStore.getState().applyState(e.payload);
        if (e.payload.track && e.payload.track.id !== prevId) {
          useLibraryStore.getState().prependHistory(e.payload.track);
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

    unlisteners.push(
      await listen("musick://caches-cleared", () => {
        clearTrackLinkCache();
        browseCache.clearAll();
      }),
    );

    unlisteners.push(
      await listen<DownloadProgressPayload>("musick://downloads-updated", (e) => {
        useDownloadsStore.getState().applyProgress(e.payload);
        if (e.payload.status === "failed" && e.payload.error) {
          useUiStore.getState().pushToast(`Download failed: ${e.payload.error}`, "error");
        }
      }),
    );

    unlisteners.push(
      await listen<UpdateSnapshot>("musick://update-state", (e) => {
        useUpdaterStore.getState().applySnapshot(e.payload);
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
