import type { AlbumSummary, ArtistSummary, LocalPlaylist, SearchFilter, Track } from "@/api/types";

export type ParsedSmartQuery =
  | { kind: "direct-track"; videoId: string }
  | { kind: "direct-playlist"; playlistId: string }
  | { kind: "direct-album"; browseId: string }
  | { kind: "direct-artist"; browseId: string }
  | { kind: "search"; query: string; filter: SearchFilter | null; explicitPrefix: boolean };

export type LocalQuickHit =
  | { kind: "track"; key: string; label: string; subtitle: string; score: number; track: Track }
  | {
      kind: "album";
      key: string;
      label: string;
      subtitle: string;
      score: number;
      album: AlbumSummary;
    }
  | {
      kind: "artist";
      key: string;
      label: string;
      subtitle: string;
      score: number;
      artist: ArtistSummary;
    }
  | {
      kind: "playlist";
      key: string;
      label: string;
      subtitle: string;
      score: number;
      playlist: LocalPlaylist;
    };

export interface LocalLibraryIndex {
  likedTracks: readonly Track[];
  history: readonly Track[];
  playlists: readonly LocalPlaylist[];
  savedAlbums: readonly AlbumSummary[];
  followedArtists: readonly ArtistSummary[];
}

const PREFIX_MAP: Record<string, SearchFilter> = {
  song: "songs",
  songs: "songs",
  track: "songs",
  tracks: "songs",
  album: "albums",
  albums: "albums",
  artist: "artists",
  artists: "artists",
  playlist: "playlists",
  playlists: "playlists",
  pl: "playlists",
};

const VALID_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Parses direct YouTube/YTM URLs (`watch?v=`, `youtu.be/`, `playlist?list=`, `browse/MPREb_`,
 * `channel/UC`) and scoped search prefixes (`artist:`, `album:`, `song:`, `playlist:`).
 */
export function parseSmartQuery(raw: string): ParsedSmartQuery {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "search", query: "", filter: null, explicitPrefix: false };
  }

  if (/^https?:\/\/(music\.|www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const host = url.hostname.toLowerCase();
      if (host.includes("youtu.be")) {
        const vid = url.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
        if (VALID_ID_RE.test(vid)) return { kind: "direct-track", videoId: vid };
      }
      const vParam = url.searchParams.get("v");
      if (vParam && VALID_ID_RE.test(vParam)) {
        return { kind: "direct-track", videoId: vParam };
      }
      const listParam = url.searchParams.get("list");
      if (listParam && VALID_ID_RE.test(listParam)) {
        return { kind: "direct-playlist", playlistId: listParam };
      }
      const segs = url.pathname.split("/").filter(Boolean);
      const browseIdx = segs.indexOf("browse");
      const browseId = browseIdx >= 0 ? (segs[browseIdx + 1] ?? "") : "";
      if (browseId.startsWith("MPREb_") && VALID_ID_RE.test(browseId)) {
        return { kind: "direct-album", browseId };
      }
      const chanIdx = segs.indexOf("channel");
      const chanId = chanIdx >= 0 ? (segs[chanIdx + 1] ?? "") : "";
      if (chanId.startsWith("UC") && VALID_ID_RE.test(chanId)) {
        return { kind: "direct-artist", browseId: chanId };
      }
    } catch {
      // Fall through to standard search.
    }
  }

  const prefixMatch = trimmed.match(/^([a-z]+):(.*)$/i);
  if (prefixMatch) {
    const key = (prefixMatch[1] ?? "").toLowerCase();
    const mapped = PREFIX_MAP[key];
    if (mapped) {
      return {
        kind: "search",
        query: (prefixMatch[2] ?? "").trim(),
        filter: mapped,
        explicitPrefix: true,
      };
    }
  }

  return { kind: "search", query: trimmed, filter: null, explicitPrefix: false };
}

function scoreMatch(primary: string, secondary: string, tokens: readonly string[]): number {
  const pLower = primary.toLowerCase();
  const combined = `${pLower} ${secondary.toLowerCase()}`;
  for (const tok of tokens) {
    if (!combined.includes(tok)) return 0;
  }
  const joined = tokens.join(" ");
  let score = 20;
  if (pLower === joined) score += 100;
  else if (pLower.startsWith(joined)) score += 60;
  else if (pLower.includes(joined)) score += 35;

  for (const tok of tokens) {
    if (pLower.startsWith(tok)) score += 18;
    else if (pLower.includes(tok)) score += 10;
  }
  return score;
}

/**
 * Ranks instant 0ms local library matches across liked tracks, history, playlists,
 * saved albums, and followed artists using multi-token scoring.
 */
export function rankLocalMatches(
  rawQuery: string,
  library: LocalLibraryIndex,
  limit = 4,
): LocalQuickHit[] {
  const parsed = parseSmartQuery(rawQuery);
  if (parsed.kind !== "search") return [];
  const tokens = parsed.query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return [];

  const filter = parsed.filter;
  const hits: LocalQuickHit[] = [];

  if (!filter || filter === "all" || filter === "songs") {
    const seenIds = new Set<string>();
    const pool = [...library.likedTracks, ...library.history];
    for (let i = 0; i < pool.length; i++) {
      const track = pool[i];
      if (!track || seenIds.has(track.id)) continue;
      seenIds.add(track.id);
      const isLiked = i < library.likedTracks.length;
      const base = scoreMatch(track.title, `${track.artist} ${track.album ?? ""}`, tokens);
      if (base > 0) {
        hits.push({
          kind: "track",
          key: `loc-tr-${track.id}`,
          label: track.title,
          subtitle: `${isLiked ? "Liked" : "Recent"} · ${track.artist}`,
          score: base + (isLiked ? 12 : 4),
          track,
        });
      }
    }
  }

  if (!filter || filter === "all" || filter === "artists") {
    for (const artist of library.followedArtists) {
      const base = scoreMatch(artist.name, "", tokens);
      if (base > 0) {
        hits.push({
          kind: "artist",
          key: `loc-ar-${artist.browse_id}`,
          label: artist.name,
          subtitle: "Followed artist",
          score: base + 14,
          artist,
        });
      }
    }
  }

  if (!filter || filter === "all" || filter === "albums") {
    for (const album of library.savedAlbums) {
      const base = scoreMatch(album.title, album.artist, tokens);
      if (base > 0) {
        hits.push({
          kind: "album",
          key: `loc-al-${album.browse_id}`,
          label: album.title,
          subtitle: `Saved album · ${album.artist}`,
          score: base + 10,
          album,
        });
      }
    }
  }

  if (!filter || filter === "all" || filter === "playlists") {
    for (const playlist of library.playlists) {
      const base = scoreMatch(playlist.name, playlist.description, tokens);
      if (base > 0) {
        hits.push({
          kind: "playlist",
          key: `loc-pl-${playlist.id}`,
          label: playlist.name,
          subtitle: `Local playlist · ${playlist.track_count} tracks`,
          score: base + 8,
          playlist,
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

export interface HighlightSegment {
  text: string;
  match: boolean;
  key: string;
}

export function splitHighlightSegments(text: string, rawQuery: string): HighlightSegment[] {
  const parsed = parseSmartQuery(rawQuery);
  const query = parsed.kind === "search" ? parsed.query : "";
  const tokens = Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2),
    ),
  );
  if (tokens.length === 0) {
    return [{ text, match: false, key: "all" }];
  }
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const rx = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(rx).filter((p) => p.length > 0);
  const counts = new Map<string, number>();
  return parts.map((part) => {
    const isMatch = tokens.includes(part.toLowerCase());
    const occ = (counts.get(part) ?? 0) + 1;
    counts.set(part, occ);
    return { text: part, match: isMatch, key: `${part}#${occ}` };
  });
}
