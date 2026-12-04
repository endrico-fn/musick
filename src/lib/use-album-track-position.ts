import { useEffect, useState } from "react";

import { api } from "@/api/commands";
import type { AlbumDetail, Track } from "@/api/types";
import { browseCache } from "@/lib/browse-cache";

export interface AlbumTrackPosition {
  /** 1-based position of the track on its album. */
  index: number;
  total: number;
}

const inFlight = new Map<string, Promise<AlbumDetail | null>>();

function loadAlbum(browseId: string): Promise<AlbumDetail | null> {
  const cached = browseCache.getAlbum(browseId);
  if (cached) return Promise.resolve(cached);

  const pending = inFlight.get(browseId);
  if (pending) return pending;

  const request = api
    .getAlbum(browseId)
    .then((detail) => {
      browseCache.setAlbum(browseId, detail);
      return detail;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(browseId));
  inFlight.set(browseId, request);
  return request;
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]\s*/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Resolves where `track` sits on its album. Matches by id first, then by normalized title,
 * because the playing id (e.g. a music video) can differ from the album's audio-track id.
 */
export function resolveAlbumTrackPosition(
  album: AlbumDetail,
  track: Pick<Track, "id" | "title">,
): AlbumTrackPosition | null {
  const total = album.tracks.length;
  if (total === 0) return null;

  let idx = album.tracks.findIndex((t) => t.id === track.id);
  if (idx < 0) {
    const wanted = normalizeTitle(track.title);
    if (wanted) idx = album.tracks.findIndex((t) => normalizeTitle(t.title) === wanted);
  }
  return idx < 0 ? null : { index: idx + 1, total };
}

/** Album position of the given track, or `null` while loading / when it has no album. */
export function useAlbumTrackPosition(track: Track | null): AlbumTrackPosition | null {
  const trackId = track?.id ?? null;
  const trackTitle = track?.title ?? "";
  const albumId = track?.album_id ?? null;

  const [state, setState] = useState<{ key: string; position: AlbumTrackPosition | null }>({
    key: "",
    position: null,
  });
  const key = trackId && albumId ? `${albumId}::${trackId}` : "";

  useEffect(() => {
    if (!trackId || !albumId) return;
    let cancelled = false;
    void loadAlbum(albumId).then((album) => {
      if (cancelled) return;
      const position = album
        ? resolveAlbumTrackPosition(album, { id: trackId, title: trackTitle })
        : null;
      setState({ key: `${albumId}::${trackId}`, position });
    });
    return () => {
      cancelled = true;
    };
  }, [albumId, trackId, trackTitle]);

  return key && state.key === key ? state.position : null;
}
