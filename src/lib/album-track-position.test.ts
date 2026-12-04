import { describe, expect, it } from "vitest";

import type { AlbumDetail, Track } from "@/api/types";

import { resolveAlbumTrackPosition } from "./use-album-track-position";

function track(id: string, title: string): Track {
  return {
    id,
    title,
    artist: "Artist",
    artist_id: null,
    album: "Album",
    album_id: "MPRE1",
    duration_secs: 200,
    thumbnail_url: null,
    explicit: false,
    source_kind: "audio_track",
    artwork_aspect: "square",
  };
}

const album: AlbumDetail = {
  browse_id: "MPRE1",
  title: "Album",
  artist: "Artist",
  artist_id: null,
  year: null,
  description: null,
  thumbnail_url: null,
  tracks: [track("a1", "Intro"), track("a2", "Stuck with U"), track("a3", "Outro")],
};

describe("resolveAlbumTrackPosition", () => {
  it("matches by track id", () => {
    expect(resolveAlbumTrackPosition(album, { id: "a3", title: "x" })).toEqual({
      index: 3,
      total: 3,
    });
  });

  it("falls back to a normalized title when ids differ (music video vs audio track)", () => {
    expect(
      resolveAlbumTrackPosition(album, { id: "omv", title: "Stuck With U (Official Video)" }),
    ).toEqual({ index: 2, total: 3 });
  });

  it("returns null when the track is not on the album", () => {
    expect(resolveAlbumTrackPosition(album, { id: "zz", title: "Other Song" })).toBeNull();
  });

  it("returns null for an empty album", () => {
    expect(resolveAlbumTrackPosition({ ...album, tracks: [] }, { id: "a1", title: "Intro" })).toBe(
      null,
    );
  });
});
