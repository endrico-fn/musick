import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/api/commands";
import type { Lyrics, PlaybackStatePayload, Track, TranslatedLyrics } from "@/api/types";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";

function makeTrack(id: string): Track {
  return {
    id,
    title: `Track ${id}`,
    artist: "Artist",
    artist_id: null,
    album: "Album",
    album_id: null,
    duration_secs: 180,
    thumbnail_url: null,
    explicit: false,
    source_kind: "audio_track",
    artwork_aspect: "square",
  };
}

function makeState(track: Track | null): PlaybackStatePayload {
  return {
    status: track ? { kind: "playing" } : { kind: "stopped" },
    track,
    position_ms: 0,
    audio_position_ms: 0,
    duration_ms: track ? track.duration_secs * 1000 : 0,
    volume: 0.85,
    muted: false,
    stream_info: {
      codec: null,
      sample_rate_hz: null,
      bitrate_kbps: null,
      channels: null,
      output_driver: null,
    },
  };
}

function makeLyrics(trackId: string, text = "Hello world"): Lyrics {
  return {
    track_id: trackId,
    track_name: `Track ${trackId}`,
    artist_name: "Artist",
    synced: [{ time_ms: 1000, text }],
    plain: text,
    instrumental: false,
    source: "lrclib",
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("usePlaybackStore lyrics & translation race guards", () => {
  beforeEach(() => {
    usePlaybackStore.getState().applyState(makeState(null));
    usePlaybackStore.setState({
      translateEnabled: false,
      translatedLyrics: null,
      translating: false,
      translateError: null,
      lyrics: null,
      lyricsLoading: false,
    });
    useSettingsStore.setState((prev) => ({
      config: { ...prev.config, lyrics_translate_lang: "id" },
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("invalidates an in-flight translation when applyLyrics refreshes lyrics", async () => {
    const trackA = makeTrack("a");
    const lyricsV1 = makeLyrics("a", "First version");
    const lyricsV2 = makeLyrics("a", "Refreshed version");

    const pending = deferred<TranslatedLyrics>();
    vi.spyOn(api, "translateLyrics").mockReturnValueOnce(pending.promise);

    usePlaybackStore.getState().applyState(makeState(trackA));
    usePlaybackStore.getState().applyLyrics("a", false, lyricsV1);

    const translatePromise = usePlaybackStore.getState().translateCurrentLyrics("id");
    expect(usePlaybackStore.getState().translating).toBe(true);

    // Refreshed lyrics arrive while the first translation is still in flight.
    usePlaybackStore.getState().applyLyrics("a", false, lyricsV2);
    expect(usePlaybackStore.getState().translating).toBe(false);
    expect(usePlaybackStore.getState().lyrics?.plain).toBe("Refreshed version");

    // Stale translation resolves after applyLyrics — must be ignored.
    pending.resolve({
      track_id: "a",
      target_lang: "id",
      detected_source_lang: "en",
      synced_lines: ["Versi pertama"],
      plain_lines: [],
    });
    await translatePromise;

    expect(usePlaybackStore.getState().translatedLyrics).toBeNull();
    expect(usePlaybackStore.getState().translating).toBe(false);
    expect(usePlaybackStore.getState().translateError).toBeNull();
  });

  it("ignores stale translation errors after applyLyrics or toggling translate off", async () => {
    const trackA = makeTrack("a");
    const lyricsA = makeLyrics("a", "Line one");

    const pending = deferred<TranslatedLyrics>();
    vi.spyOn(api, "translateLyrics").mockReturnValueOnce(pending.promise);

    usePlaybackStore.getState().applyState(makeState(trackA));
    usePlaybackStore.getState().applyLyrics("a", false, lyricsA);

    const togglePromise = usePlaybackStore.getState().toggleTranslate();
    expect(usePlaybackStore.getState().translateEnabled).toBe(true);
    expect(usePlaybackStore.getState().translating).toBe(true);

    // User disables translation before the network call fails.
    await usePlaybackStore.getState().toggleTranslate();
    expect(usePlaybackStore.getState().translateEnabled).toBe(false);
    expect(usePlaybackStore.getState().translating).toBe(false);

    pending.reject(new Error("network down"));
    await togglePromise;

    expect(usePlaybackStore.getState().translateError).toBeNull();
    expect(usePlaybackStore.getState().translating).toBe(false);
  });

  it("matches cached translatedLyrics target_lang case-insensitively in toggleTranslate", async () => {
    const trackA = makeTrack("a");
    const lyricsA = makeLyrics("a", "Hello");
    const translateSpy = vi.spyOn(api, "translateLyrics").mockResolvedValue({
      track_id: "a",
      target_lang: "ja",
      detected_source_lang: "en",
      synced_lines: ["こんにちは"],
      plain_lines: [],
    });

    useSettingsStore.setState((prev) => ({
      config: { ...prev.config, lyrics_translate_lang: "zh-CN" },
    }));

    usePlaybackStore.getState().applyState(makeState(trackA));
    usePlaybackStore.getState().applyLyrics("a", false, lyricsA);
    usePlaybackStore.setState({
      translatedLyrics: {
        track_id: "a",
        target_lang: "zh-cn",
        detected_source_lang: "en",
        synced_lines: ["你好"],
        plain_lines: [],
      },
    });

    // Cached "zh-cn" matches config "zh-CN" case-insensitively — no redundant API call.
    await usePlaybackStore.getState().toggleTranslate();
    expect(usePlaybackStore.getState().translateEnabled).toBe(true);
    expect(translateSpy).not.toHaveBeenCalled();

    // Switching target language triggers fresh translation on re-enable.
    await usePlaybackStore.getState().toggleTranslate();
    useSettingsStore.setState((prev) => ({
      config: { ...prev.config, lyrics_translate_lang: "ja" },
    }));
    await usePlaybackStore.getState().toggleTranslate();
    expect(translateSpy).toHaveBeenCalledTimes(1);
    expect(translateSpy).toHaveBeenCalledWith(lyricsA, "ja");
  });

  it("does not clear lyricsLoading on a new track when an earlier retryLyrics fails", async () => {
    const trackA = makeTrack("a");
    const trackB = makeTrack("b");
    const pendingFetch = deferred<Lyrics | null>();
    vi.spyOn(api, "fetchLyrics").mockReturnValueOnce(pendingFetch.promise);

    usePlaybackStore.getState().applyState(makeState(trackA));
    const retryPromise = usePlaybackStore.getState().retryLyrics();
    expect(usePlaybackStore.getState().lyricsLoading).toBe(true);

    // Switch to Track B and begin loading Track B's lyrics.
    usePlaybackStore.getState().applyState(makeState(trackB));
    usePlaybackStore.getState().applyLyrics("b", true, null);
    expect(usePlaybackStore.getState().track?.id).toBe("b");
    expect(usePlaybackStore.getState().lyricsLoading).toBe(true);

    // Track A's earlier retryLyrics rejects — Track B's loading state must remain intact.
    pendingFetch.reject(new Error("timeout"));
    await retryPromise;

    expect(usePlaybackStore.getState().track?.id).toBe("b");
    expect(usePlaybackStore.getState().lyricsLoading).toBe(true);
  });

  it("prevents a stale retryLyrics resolution from overwriting newer applyLyrics", async () => {
    const trackA = makeTrack("a");
    const freshLyrics = makeLyrics("a", "Fresh from backend");
    const staleLyrics = makeLyrics("a", "Stale retry");
    const pendingFetch = deferred<Lyrics | null>();
    vi.spyOn(api, "fetchLyrics").mockReturnValueOnce(pendingFetch.promise);

    usePlaybackStore.getState().applyState(makeState(trackA));
    const retryPromise = usePlaybackStore.getState().retryLyrics();

    // Backend pushes authoritative lyrics before retryLyrics resolves.
    usePlaybackStore.getState().applyLyrics("a", false, freshLyrics);
    expect(usePlaybackStore.getState().lyrics?.plain).toBe("Fresh from backend");

    pendingFetch.resolve(staleLyrics);
    await retryPromise;

    expect(usePlaybackStore.getState().lyrics?.plain).toBe("Fresh from backend");
  });

  it("ignores applyLyrics when idle or when trackId does not match the active track", () => {
    const lyricsA = makeLyrics("a");
    usePlaybackStore.getState().applyLyrics("a", false, lyricsA);
    expect(usePlaybackStore.getState().lyrics).toBeNull();

    usePlaybackStore.getState().applyState(makeState(makeTrack("b")));
    usePlaybackStore.getState().applyLyrics("a", false, lyricsA);
    expect(usePlaybackStore.getState().lyrics).toBeNull();
  });

  it("canonicalizes unknown or lowercase target language codes before translating", async () => {
    const trackA = makeTrack("a");
    const lyricsA = makeLyrics("a", "Hello");
    const translateSpy = vi.spyOn(api, "translateLyrics").mockImplementation(async (_l, lang) => ({
      track_id: "a",
      target_lang: lang ?? "id",
      detected_source_lang: "en",
      synced_lines: ["Halo"],
      plain_lines: [],
    }));

    usePlaybackStore.getState().applyState(makeState(trackA));
    usePlaybackStore.getState().applyLyrics("a", false, lyricsA);

    useSettingsStore.setState((prev) => ({
      config: { ...prev.config, lyrics_translate_lang: "xx" },
    }));
    await usePlaybackStore.getState().toggleTranslate();
    expect(translateSpy).toHaveBeenLastCalledWith(lyricsA, "en");

    await usePlaybackStore.getState().translateCurrentLyrics("zh-cn");
    expect(translateSpy).toHaveBeenLastCalledWith(lyricsA, "zh-CN");
  });
});
