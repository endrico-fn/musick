import { describe, expect, it } from "vitest";

import type { Track } from "@/api/types";

import { parseSmartQuery, rankLocalMatches, splitHighlightSegments } from "./smart-search";

function mkTrack(id: string, title: string, artist: string): Track {
  return {
    id,
    title,
    artist,
    artist_id: null,
    album: "OK Computer",
    album_id: null,
    duration_secs: 387,
    thumbnail_url: null,
    explicit: false,
    source_kind: "audio_track",
    artwork_aspect: "square",
  };
}

describe("smart search query parser", () => {
  it("detects direct YouTube and YouTube Music URLs", () => {
    expect(parseSmartQuery("https://music.youtube.com/watch?v=-SLb6BdCHlE&si=abc")).toEqual({
      kind: "direct-track",
      videoId: "-SLb6BdCHlE",
    });
    expect(parseSmartQuery("https://youtu.be/fHiGbolFFGw")).toEqual({
      kind: "direct-track",
      videoId: "fHiGbolFFGw",
    });
    expect(parseSmartQuery("https://music.youtube.com/playlist?list=PL1234567890")).toEqual({
      kind: "direct-playlist",
      playlistId: "PL1234567890",
    });
    expect(parseSmartQuery("https://music.youtube.com/browse/MPREb_abc12345")).toEqual({
      kind: "direct-album",
      browseId: "MPREb_abc12345",
    });
  });

  it("parses scoped filter prefixes cleanly", () => {
    expect(parseSmartQuery("artist: radiohead")).toEqual({
      kind: "search",
      query: "radiohead",
      filter: "artists",
      explicitPrefix: true,
    });
    expect(parseSmartQuery("album:in rainbows")).toEqual({
      kind: "search",
      query: "in rainbows",
      filter: "albums",
      explicitPrefix: true,
    });
    expect(parseSmartQuery("pl:late night")).toEqual({
      kind: "search",
      query: "late night",
      filter: "playlists",
      explicitPrefix: true,
    });
  });
});

describe("instant local library ranking & highlight segments", () => {
  it("matches reversed multi-token queries across title and artist", () => {
    const hits = rankLocalMatches("radiohead paranoid", {
      likedTracks: [mkTrack("t1", "Paranoid Android", "Radiohead")],
      history: [],
      playlists: [],
      savedAlbums: [],
      followedArtists: [],
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.kind).toBe("track");
    expect(hits[0]?.label).toBe("Paranoid Android");
  });

  it("respects scoped filter prefix when ranking local matches", () => {
    const hits = rankLocalMatches("artist:radio", {
      likedTracks: [mkTrack("t1", "Paranoid Android", "Radiohead")],
      history: [],
      playlists: [],
      savedAlbums: [],
      followedArtists: [
        { browse_id: "UC_RH", name: "Radiohead", subscribers: "4M", thumbnail_url: null },
      ],
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.kind).toBe("artist");
  });

  it("splits matched query tokens cleanly for highlighting", () => {
    const segs = splitHighlightSegments("Paranoid Android", "android");
    expect(segs.some((s) => s.match && s.text === "Android")).toBe(true);
    expect(segs.some((s) => !s.match && s.text === "Paranoid ")).toBe(true);
  });
});
