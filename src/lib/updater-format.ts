import type { UpdateInfo, UpdateInstallMode, UpdateStatus } from "@/api/updater-types";

const EMPTY_RELEASE_NOTES = "Release notes are available on GitHub.";

const INSTALL_MODE_LABELS: Record<UpdateInstallMode, string> = {
  self_update: "Auto-Update",
  package_manager: "System Package",
  manual: "Manual Updates",
};

const INSTALL_MODE_HINTS: Record<UpdateInstallMode, string | null> = {
  self_update: null,
  package_manager:
    "Installed via a system package. Update through your package manager or download the latest release from GitHub Releases.",
  manual:
    "In-app updates are unavailable for this build. Download the latest release from GitHub Releases to update.",
};

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatInstallModeBadge(mode: UpdateInstallMode): string {
  return INSTALL_MODE_LABELS[mode];
}

export function formatInstallModeHint(mode: UpdateInstallMode): string | null {
  return INSTALL_MODE_HINTS[mode];
}

export function formatUpdateDate(iso: string | null): string | null {
  if (!iso?.trim()) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATE_FORMATTER.format(parsed);
}

export function normalizeReleaseNotes(raw: string): string {
  const cleaned = raw
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/\n{3,}/g, "\n\n");
  return cleaned.length > 0 ? cleaned : EMPTY_RELEASE_NOTES;
}

export function getActiveUpdateInfo(status: UpdateStatus): UpdateInfo | null {
  switch (status.kind) {
    case "available":
    case "downloading":
    case "ready_to_install":
    case "installing":
      return status.info;
    case "error":
      return status.info;
    case "idle":
    case "checking":
    case "up_to_date":
      return null;
  }
}

export function clampProgressPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.round(Math.min(100, Math.max(0, pct)));
}
