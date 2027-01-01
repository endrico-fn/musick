import { describe, expect, it, vi } from "vitest";

import type { HomeFeed, Track } from "@/api/types";
import { BoundedSet, BoundedTtlCache, browseCache, dedupeInFlight } from "@/lib/browse-cache";
import { buildTrackOccurrenceKeys, mapKeyedTracks } from "@/lib/track-helpers";

function sampleHome(title: string): HomeFeed {
  return {
    quick_picks: [],
    shelves: [{ title, subtitle: null, items: [] }],
    mood_chips: [],
    moods: [],
  };
}

function sampleTrack(id: string): Track {
  return {
    id,
    title: id,
    artist: "Artist",
    artist_id: null,
    album: null,
    album_id: null,
    duration_secs: 180,
    play_count: null,
    thumbnail_url: null,
    explicit: false,
    source_kind: "audio_track",
    artwork_aspect: "square",
  };
}

describe("BoundedTtlCache & BoundedSet", () => {
  it("evicts least recently used entries and respects TTL", () => {
    vi.useFakeTimers();
    try {
      const cache = new BoundedTtlCache<string>(2, 1000);
      cache.set("a", "1");
      cache.set("b", "2");
      expect(cache.get("a")).toBe("1");
      cache.set("c", "3");
      expect(cache.get("a")).toBe("1");
      expect(cache.get("b")).toBeNull();
      expect(cache.get("c")).toBe("3");

      vi.advanceTimersByTime(1001);
      expect(cache.get("a")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("bounds decoded artwork URLs in insertion/recency order", () => {
    const set = new BoundedSet(2);
    set.add("u1");
    set.add("u2");
    set.add("u1");
    set.add("u3");
    expect(set.has("u1")).toBe(true);
    expect(set.has("u2")).toBe(false);
    expect(set.has("u3")).toBe(true);
  });
});

describe("browseCache & dedupeInFlight", () => {
  it("isolates home feed entries by catalog region", () => {
    browseCache.clearAll();
    browseCache.setHome(sampleHome("US Charts"), "US");
    browseCache.setHome(sampleHome("ID Charts"), "ID");

    expect(browseCache.getHome("US")?.shelves[0]?.title).toBe("US Charts");
    expect(browseCache.getHome("id")?.shelves[0]?.title).toBe("ID Charts");
  });

  it("deduplicates concurrent requests sharing the same cache key", async () => {
    let calls = 0;
    const fetcher = () =>
      new Promise<string>((resolve) => {
        calls += 1;
        setTimeout(() => resolve("ok"), 10);
      });

    const [a, b] = await Promise.all([
      dedupeInFlight("same-key", fetcher),
      dedupeInFlight("same-key", fetcher),
    ]);
    expect(a).toBe("ok");
    expect(b).toBe("ok");
    expect(calls).toBe(1);
  });
});

describe("track occurrence keys", () => {
  it("generates stable unique keys for duplicate track IDs", () => {
    const tracks = [sampleTrack("x"), sampleTrack("y"), sampleTrack("x")];
    expect(buildTrackOccurrenceKeys(tracks, "q-")).toEqual(["q-x#1", "q-y#1", "q-x#2"]);
    expect(mapKeyedTracks(tracks).map((k) => k.key)).toEqual(["x#1", "y#1", "x#2"]);
  });
});
