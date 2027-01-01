const STORAGE_KEY = "musick:lyrics-offsets:v1";

export const MAX_LYRICS_OFFSET_MS = 2500;

type OffsetMap = Record<string, number>;

function readOffsets(): OffsetMap {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as OffsetMap;
  } catch {
    return {};
  }
}

export function clampLyricsOffset(offsetMs: number): number {
  if (!Number.isFinite(offsetMs)) return 0;
  return Math.max(-MAX_LYRICS_OFFSET_MS, Math.min(MAX_LYRICS_OFFSET_MS, Math.round(offsetMs)));
}

export function loadLyricsOffset(trackId: string): number {
  const value = readOffsets()[trackId];
  return typeof value === "number" ? clampLyricsOffset(value) : 0;
}

export function saveLyricsOffset(trackId: string, offsetMs: number): void {
  if (typeof localStorage === "undefined") return;
  const offsets = readOffsets();
  const next = clampLyricsOffset(offsetMs);
  if (next === 0) {
    delete offsets[trackId];
  } else {
    offsets[trackId] = next;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(offsets));
  } catch {
    // Storage can be unavailable (private mode/quota); the in-memory value still works.
  }
}
