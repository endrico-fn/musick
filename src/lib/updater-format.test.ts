import { describe, expect, it } from "vitest";

import type { UpdateInfo } from "@/api/updater-types";
import {
  formatInstallModeBadge,
  formatInstallModeHint,
  formatUpdateDate,
  getActiveUpdateInfo,
  normalizeReleaseNotes,
} from "@/lib/updater-format";

const SAMPLE_INFO: UpdateInfo = {
  current_version: "0.2.0",
  version: "0.3.0",
  pub_date: "2027-01-01T12:00:00Z",
  notes: "Added signed auto-updates.",
  release_url: "https://github.com/endrico-fn/musick/releases/tag/v0.3.0",
};

describe("updater-format", () => {
  it("formatInstallModeBadge maps install modes to human labels", () => {
    expect(formatInstallModeBadge("self_update")).toBe("Auto-Update");
    expect(formatInstallModeBadge("package_manager")).toBe("System Package");
    expect(formatInstallModeBadge("manual")).toBe("Manual Updates");
  });

  it("formatInstallModeHint returns guidance only for non-self-update modes", () => {
    expect(formatInstallModeHint("self_update")).toBeNull();

    const pkgHint = formatInstallModeHint("package_manager");
    expect(pkgHint).not.toBeNull();
    expect(pkgHint).toMatch(/package manager/i);
    expect(pkgHint).toMatch(/GitHub Releases/i);

    const manualHint = formatInstallModeHint("manual");
    expect(manualHint).not.toBeNull();
    expect(manualHint).toMatch(/GitHub Releases/i);
  });

  it("formatUpdateDate formats ISO timestamps and handles missing/invalid values", () => {
    expect(formatUpdateDate("2027-01-01T00:00:00Z")).toBe("Jan 1, 2027");
    expect(formatUpdateDate(null)).toBeNull();
    expect(formatUpdateDate("")).toBeNull();
    expect(formatUpdateDate("not-a-date")).toBeNull();
  });

  it("normalizeReleaseNotes trims, supplies fallback copy, and collapses extra newlines", () => {
    expect(normalizeReleaseNotes("")).toBe("Release notes are available on GitHub.");
    expect(normalizeReleaseNotes("   \n\t\n  ")).toBe("Release notes are available on GitHub.");
    expect(normalizeReleaseNotes("  First line\r\n\r\n\r\n\r\nSecond line  ")).toBe(
      "First line\n\nSecond line",
    );
    expect(normalizeReleaseNotes("One\n\n\nTwo\n\nThree")).toBe("One\n\nTwo\n\nThree");
  });

  it("getActiveUpdateInfo returns UpdateInfo only for active update statuses", () => {
    expect(getActiveUpdateInfo({ kind: "idle" })).toBeNull();
    expect(getActiveUpdateInfo({ kind: "checking" })).toBeNull();
    expect(
      getActiveUpdateInfo({ kind: "up_to_date", checked_at: "2027-01-01T00:00:00Z" }),
    ).toBeNull();
    expect(getActiveUpdateInfo({ kind: "error", message: "boom", info: null })).toBeNull();

    expect(getActiveUpdateInfo({ kind: "available", info: SAMPLE_INFO })).toBe(SAMPLE_INFO);
    expect(
      getActiveUpdateInfo({
        kind: "downloading",
        info: SAMPLE_INFO,
        downloaded_bytes: 50,
        total_bytes: 100,
        progress_pct: 50,
      }),
    ).toBe(SAMPLE_INFO);
    expect(getActiveUpdateInfo({ kind: "ready_to_install", info: SAMPLE_INFO })).toBe(SAMPLE_INFO);
    expect(getActiveUpdateInfo({ kind: "installing", info: SAMPLE_INFO })).toBe(SAMPLE_INFO);
    expect(getActiveUpdateInfo({ kind: "error", message: "boom", info: SAMPLE_INFO })).toBe(
      SAMPLE_INFO,
    );
  });
});
