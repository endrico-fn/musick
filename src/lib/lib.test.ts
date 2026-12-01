import { describe, expect, it } from "vitest";

import { resolveArtworkPlan } from "./artwork";
import { formatBytes, formatMs, formatSeconds, formatStreamBadge } from "./format";

describe("format helpers", () => {
  it("formats durations cleanly with tabular padding", () => {
    expect(formatSeconds(0)).toBe("0:00");
    expect(formatSeconds(65)).toBe("1:05");
    expect(formatSeconds(3661)).toBe("1:01:01");
    expect(formatMs(125_000)).toBe("2:05");
  });

  it("formats pure-audio stream telemetry badge", () => {
    expect(
      formatStreamBadge({
        codec: "opus",
        sample_rate_hz: 48000,
        bitrate_kbps: 160,
        channels: 2,
        output_driver: "pipewire",
      }),
    ).toBe("OPUS · 48 kHz · 160 kbps");

    expect(
      formatStreamBadge({
        codec: null,
        sample_rate_hz: null,
        bitrate_kbps: null,
        channels: null,
        output_driver: null,
      }),
    ).toBeNull();
  });

  it("formats byte sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.00 MB");
  });
});

describe("resolveArtworkPlan", () => {
  it("keeps 1:1 square containers uniform while zooming 4:3 letterboxed YT thumbs", () => {
    const plan = resolveArtworkPlan(
      "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
      "square",
      "video",
      "landscape",
    );
    expect(plan.isLandscapeFrame).toBe(false);
    expect(plan.needsLetterboxZoom).toBe(true);
    expect(plan.isVideoSource).toBe(true);
  });

  it("falls back to 16:9 landscape frame in Expanded Player for video sources", () => {
    const videoPlan = resolveArtworkPlan(
      "https://i.ytimg.com/vi/abc123/sddefault.jpg",
      "adaptive",
      "video",
      "landscape",
    );
    expect(videoPlan.isLandscapeFrame).toBe(true);

    const artTrackPlan = resolveArtworkPlan(
      "https://lh3.googleusercontent.com/xyz=w544-h544-l90-rj",
      "adaptive",
      "audio_track",
      "square",
    );
    expect(artTrackPlan.isLandscapeFrame).toBe(false);
    expect(artTrackPlan.needsLetterboxZoom).toBe(false);
  });
});
