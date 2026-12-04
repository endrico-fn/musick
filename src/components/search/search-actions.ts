import { api } from "@/api/commands";
import type { SearchFilter, SearchSuggestion } from "@/api/types";
import type { LocalQuickHit, ParsedSmartQuery } from "@/lib/smart-search";
import type { Route } from "@/stores/navigation";

import type { SearchDropdownAction } from "./SearchDropdown";

export type DirectTarget = Exclude<ParsedSmartQuery, { kind: "search" }>;

export function runDirectTarget(
  target: DirectTarget,
  navigate: (route: Route) => void,
  pushToast: (msg: string, kind?: "info" | "error" | "success") => void,
): void {
  if (target.kind === "direct-playlist") {
    navigate({ page: "playlist", playlistId: target.playlistId, isLocal: false });
    return;
  }
  if (target.kind === "direct-album") {
    navigate({ page: "album", browseId: target.browseId });
    return;
  }
  if (target.kind === "direct-artist") {
    navigate({ page: "artist", browseId: target.browseId });
    return;
  }
  void api.playTrack({
    id: target.videoId,
    title: `Track ${target.videoId}`,
    artist: "YouTube",
    artist_id: null,
    album: null,
    album_id: null,
    duration_secs: 0,
    thumbnail_url: `https://i.ytimg.com/vi/${target.videoId}/hqdefault.jpg`,
    explicit: false,
    source_kind: "audio_track",
    artwork_aspect: "square",
  });
  pushToast("Opening direct track link…");
}

export function buildSearchActions({
  parsed,
  localHits,
  suggestions,
  closeBar,
  navigate,
  pushToast,
  submitQuery,
  executeDirect,
}: {
  parsed: ParsedSmartQuery;
  localHits: readonly LocalQuickHit[];
  suggestions: readonly SearchSuggestion[];
  closeBar: () => void;
  navigate: (route: Route) => void;
  pushToast: (msg: string, kind?: "info" | "error" | "success") => void;
  submitQuery: (raw: string, explicitFilter?: SearchFilter | null) => void;
  executeDirect: (target: DirectTarget) => void;
}): SearchDropdownAction[] {
  const list: SearchDropdownAction[] = [];

  if (parsed.kind !== "search") {
    const label =
      parsed.kind === "direct-track"
        ? `Play YouTube Track (${parsed.videoId})`
        : parsed.kind === "direct-playlist"
          ? "Open YouTube Playlist"
          : parsed.kind === "direct-album"
            ? "Open Album Link"
            : "Open Artist Profile";
    list.push({
      kind: "direct",
      key: `dir-${parsed.kind}`,
      label,
      subtitle: "Direct link detected — press Enter",
      run: () => executeDirect(parsed),
    });
    return list;
  }

  for (const hit of localHits) {
    list.push({
      kind: "local",
      key: hit.key,
      hit,
      run: () => {
        closeBar();
        if (hit.kind === "track") {
          void api.playTrack(hit.track);
          pushToast(`Playing "${hit.track.title}"`);
        } else if (hit.kind === "album") {
          navigate({ page: "album", browseId: hit.album.browse_id });
        } else if (hit.kind === "artist") {
          navigate({ page: "artist", browseId: hit.artist.browse_id });
        } else {
          navigate({ page: "playlist", playlistId: `local:${hit.playlist.id}`, isLocal: true });
        }
      },
    });
  }

  for (const item of suggestions) {
    if (item.source === "library" && localHits.length > 0) continue;
    list.push({
      kind: "suggestion",
      key: `${item.source}-${item.query}`,
      item,
      fillText: item.query,
      run: () => submitQuery(item.query, parsed.filter),
    });
  }
  return list;
}
