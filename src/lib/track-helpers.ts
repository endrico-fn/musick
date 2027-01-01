import type { Track } from "@/api/types";
import { useLibraryStore } from "@/stores/library";
import { useUiStore } from "@/stores/ui";

export interface KeyedTrack {
  track: Track;
  index: number;
  key: string;
}

/** Builds stable React keys even when the same track ID appears multiple times in a list. */
export function buildTrackOccurrenceKeys(tracks: readonly Track[], prefix = ""): string[] {
  const counts = new Map<string, number>();
  return tracks.map((track) => {
    const occ = (counts.get(track.id) ?? 0) + 1;
    counts.set(track.id, occ);
    return `${prefix}${track.id}#${occ}`;
  });
}

export function mapKeyedTracks(tracks: readonly Track[], prefix = ""): KeyedTrack[] {
  const keys = buildTrackOccurrenceKeys(tracks, prefix);
  return tracks.map((track, index) => ({
    track,
    index,
    key: keys[index] ?? `${prefix}${track.id}#${index}`,
  }));
}

export async function toggleTrackLikeWithToast(track: Track): Promise<void> {
  const pushToast = useUiStore.getState().pushToast;
  try {
    const next = await useLibraryStore.getState().toggleLike(track);
    pushToast(next ? `Liked "${track.title}"` : `Removed "${track.title}" from Liked`);
  } catch {
    pushToast("Failed to update Liked Songs", "error");
  }
}
