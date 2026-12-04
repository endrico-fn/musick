import { api } from "@/api/commands";
import type { Track, TrackLinks } from "@/api/types";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

const linkCache = new Map<string, TrackLinks>();
const pendingLinks = new Map<string, Promise<TrackLinks>>();
let navSeq = 0;

function isMeaningfulArtist(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized.length > 0 && normalized !== "unknown artist";
}

async function resolveLinksCached(track: Track): Promise<TrackLinks> {
  if (track.artist_id && track.album_id) {
    return {
      artist_id: track.artist_id,
      album: track.album,
      album_id: track.album_id,
    };
  }
  const hit = linkCache.get(track.id);
  if (hit) return hit;

  const existing = pendingLinks.get(track.id);
  if (existing) return existing;

  const req = api
    .resolveTrackLinks(track)
    .then((links) => {
      if (links.artist_id || links.album_id) {
        if (linkCache.size >= 256) {
          const oldest = linkCache.keys().next().value;
          if (oldest !== undefined) {
            linkCache.delete(oldest);
          }
        }
        linkCache.set(track.id, links);
      }
      return links;
    })
    .catch(() => ({
      artist_id: track.artist_id,
      album: track.album,
      album_id: track.album_id,
    }))
    .finally(() => {
      pendingLinks.delete(track.id);
    });

  pendingLinks.set(track.id, req);
  return req;
}

export async function openTrackArtist(track: Track): Promise<void> {
  const seq = ++navSeq;
  const navStore = useNavigationStore.getState();
  const originRoute = navStore.current;
  if (track.artist_id) {
    navStore.navigate({ page: "artist", browseId: track.artist_id });
    return;
  }
  const links = await resolveLinksCached(track);
  if (seq !== navSeq || useNavigationStore.getState().current !== originRoute) {
    return;
  }
  if (links.artist_id) {
    useNavigationStore.getState().navigate({ page: "artist", browseId: links.artist_id });
    return;
  }
  if (isMeaningfulArtist(track.artist)) {
    useNavigationStore.getState().navigate({
      page: "search",
      query: track.artist,
      filter: "artists",
    });
  } else {
    useUiStore.getState().pushToast("Artist metadata unavailable for this track");
  }
}

export async function openTrackAlbum(track: Track): Promise<void> {
  const seq = ++navSeq;
  const navStore = useNavigationStore.getState();
  const originRoute = navStore.current;
  const pushToast = useUiStore.getState().pushToast;

  if (track.album_id) {
    navStore.navigate({ page: "album", browseId: track.album_id });
    return;
  }
  const links = await resolveLinksCached(track);
  if (seq !== navSeq || useNavigationStore.getState().current !== originRoute) {
    return;
  }
  if (links.album_id) {
    useNavigationStore.getState().navigate({ page: "album", browseId: links.album_id });
    return;
  }
  if (links.artist_id) {
    pushToast("No album metadata found — opened artist profile");
    useNavigationStore.getState().navigate({ page: "artist", browseId: links.artist_id });
    return;
  }
  const fallbackQuery = track.album
    ? isMeaningfulArtist(track.artist)
      ? `${track.artist} ${track.album}`
      : track.album
    : isMeaningfulArtist(track.artist)
      ? `${track.artist} ${track.title}`
      : track.title;
  useNavigationStore.getState().navigate({
    page: "search",
    query: fallbackQuery,
    filter: "albums",
  });
}

export function clearTrackLinkCache(): void {
  linkCache.clear();
}

export function onRowBackgroundDoubleClick(
  event: { target: EventTarget | null },
  action: () => void,
): void {
  const el = event.target instanceof HTMLElement ? event.target : null;
  if (el?.closest("button, a, input")) return;
  action();
}
