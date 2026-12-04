import { describe, expect, it } from "vitest";

import { getTrackGridCols } from "@/components/media/track-grid";

import { resolveArtworkPlan, sizeArtworkUrl } from "./artwork";
import { cn } from "./cn";
import {
  formatBytes,
  formatCompactPlayCount,
  formatCompactStreamBadge,
  formatMs,
  formatSeconds,
  formatStreamBadge,
} from "./format";
import { DEFAULT_TRANSLATE_LANG, getLanguageOption, isSameLanguage } from "./languages";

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
      formatCompactStreamBadge({
        codec: "aac",
        sample_rate_hz: 44100,
        bitrate_kbps: 131,
        channels: 2,
        output_driver: "pipewire",
      }),
    ).toBe("AAC · 131k");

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

describe("resolveArtworkPlan & sizeArtworkUrl", () => {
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

  it("falls back to 16:9 landscape frame in adaptive containers for video sources", () => {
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

  it("downscales Google CDN artwork URLs by sizeHint while leaving non-Google URLs intact", () => {
    const url = "https://lh3.googleusercontent.com/abc=w544-h544-l90-rj";
    expect(sizeArtworkUrl(url, "thumb")).toBe(
      "https://lh3.googleusercontent.com/abc=w120-h120-l90-rj",
    );
    expect(sizeArtworkUrl(url, "card")).toBe(
      "https://lh3.googleusercontent.com/abc=w360-h360-l90-rj",
    );
    expect(sizeArtworkUrl("https://i.ytimg.com/vi/abc/hqdefault.jpg", "thumb")).toBe(
      "https://i.ytimg.com/vi/abc/hqdefault.jpg",
    );
    expect(sizeArtworkUrl(null, "thumb")).toBeNull();
  });
});

describe("cn & track grid helpers", () => {
  it("preserves text color classes alongside custom 4-level font-size tokens", () => {
    const merged = cn("bg-accent text-accent-fg rounded-md", "h-8 w-8 p-0 text-body");
    expect(merged).toContain("text-accent-fg");
    expect(merged).toContain("text-body");
  });

  it("reserves fixed action column width for local playlist reorder buttons", () => {
    expect(getTrackGridCols({ showReorder: false })).toContain("_60px_");
    expect(getTrackGridCols({ showReorder: true })).toContain("_112px_");
    expect(getTrackGridCols({ showAlbum: true, showPlayCount: true })).toContain("@xl:grid-cols-");
    expect(getTrackGridCols({ showAlbum: true, showPlayCount: true })).toContain("@2xl:grid-cols-");
  });

  it("strips redundant plays/views suffix for compact tabular play counts", () => {
    expect(formatCompactPlayCount("665M plays")).toBe("665M");
    expect(formatCompactPlayCount("1.4B plays")).toBe("1.4B");
    expect(formatCompactPlayCount("45M views")).toBe("45M");
    expect(formatCompactPlayCount("1 play")).toBe("1");
    expect(formatCompactPlayCount(null)).toBe("");
  });
});

describe("lyrics translation language defaults", () => {
  it("defaults to English (en) and resolves known codes cleanly", () => {
    expect(DEFAULT_TRANSLATE_LANG).toBe("en");
    expect(getLanguageOption("en").label).toBe("English");
    expect(getLanguageOption("unknown-code").code).toBe("en");
    expect(getLanguageOption("ID").label).toBe("Indonesian");
  });

  it("detects same-language matches including region-tagged codes like zh-CN", () => {
    expect(isSameLanguage("id", "id")).toBe(true);
    expect(isSameLanguage("zh-cn", "zh-CN")).toBe(true);
    expect(isSameLanguage("zh-CN", "zh-CN")).toBe(true);
    expect(isSameLanguage("en-US", "en")).toBe(true);
    expect(isSameLanguage("en", "id")).toBe(false);
    expect(isSameLanguage(null, "en")).toBe(false);
  });
});
