import { beforeEach, describe, expect, it } from "vitest";

import type { Track } from "@/api/types";
import { useLibraryStore } from "@/stores/library";
import {
  getInterpolatedAudioPositionMs,
  getInterpolatedPositionMs,
  usePlaybackStore,
} from "@/stores/playback";

function makeTrack(id: string): Track {
  return {
    id,
    title: `Song ${id}`,
    artist: "Artist",
    artist_id: null,
    album: null,
    album_id: null,
    duration_secs: 200,
    thumbnail_url: null,
    explicit: false,
    source_kind: "audio_track",
    artwork_aspect: "square",
  };
}

describe("playback smooth clock & pendingSeek anti-snapback", () => {
  beforeEach(() => {
    usePlaybackStore.setState({
      status: { kind: "playing" },
      track: makeTrack("t1"),
      positionMs: 10_000,
      positionUpdatedAt: performance.now(),
      durationMs: 200_000,
      pendingSeek: null,
    });
  });

  it("interpolates forward only when playing and clamps at durationMs", () => {
    const now = performance.now();
    const playingPos = getInterpolatedPositionMs({
      status: { kind: "playing" },
      positionMs: 10_000,
      positionUpdatedAt: now - 300,
      durationMs: 200_000,
    });
    expect(playingPos).toBeGreaterThanOrEqual(10_250);
    expect(playingPos).toBeLessThan(11_000);

    const pausedPos = getInterpolatedPositionMs({
      status: { kind: "paused" },
      positionMs: 10_000,
      positionUpdatedAt: now - 1000,
      durationMs: 200_000,
    });
    expect(pausedPos).toBe(10_000);

    const clamped = getInterpolatedPositionMs({
      status: { kind: "playing" },
      positionMs: 199_700,
      positionUpdatedAt: now - 600,
      durationMs: 200_000,
    });
    expect(clamped).toBe(200_000);
  });

  it("caps extrapolation at 400 ms so a stalled progress pump freezes instead of drifting", () => {
    const now = performance.now();
    const stalled = getInterpolatedPositionMs({
      status: { kind: "playing" },
      positionMs: 10_000,
      positionUpdatedAt: now - 2_500,
      durationMs: 200_000,
    });
    expect(stalled).toBe(10_400);
  });

  it("derives the lyric clock from audio-pts instead of time-pos", () => {
    const now = performance.now();
    const audioClock = getInterpolatedAudioPositionMs({
      status: { kind: "playing" },
      audioPositionMs: 10_000,
      audioPositionUpdatedAt: now - 200,
      durationMs: 200_000,
    });
    expect(audioClock).toBeGreaterThanOrEqual(10_150);
    expect(audioClock).toBeLessThan(10_500);
  });

  it("ignores stale pre-seek progress ticks while pendingSeek is active", () => {
    usePlaybackStore.getState().setPendingSeek(80_000);
    expect(usePlaybackStore.getState().positionMs).toBe(80_000);

    // Stale backend tick from before seek arrived — must NOT snap seekbar back to 10s
    usePlaybackStore.getState().applyProgress(10_400, 200_000);
    expect(usePlaybackStore.getState().positionMs).toBe(80_000);

    // Real post-seek tick arrives near target — clears pendingSeek and updates smoothly
    usePlaybackStore.getState().applyProgress(80_250, 200_000);
    expect(usePlaybackStore.getState().positionMs).toBe(80_250);
    expect(usePlaybackStore.getState().pendingSeek).toBeNull();
  });
});

describe("useLibraryStore prependHistory O(1) deduplication", () => {
  it("prepends new tracks and deduplicates existing entries without reloading SQLite", () => {
    const a = makeTrack("a");
    const b = makeTrack("b");
    const c = makeTrack("c");
    useLibraryStore.setState({ history: [a, b] });

    useLibraryStore.getState().prependHistory(c);
    expect(useLibraryStore.getState().history.map((t) => t.id)).toEqual(["c", "a", "b"]);

    useLibraryStore.getState().prependHistory(b);
    expect(useLibraryStore.getState().history.map((t) => t.id)).toEqual(["b", "c", "a"]);
  });
});
