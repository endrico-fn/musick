import { ExternalLink, RefreshCw } from "lucide-react";

import { api } from "@/api/commands";
import type { UpdateSnapshot } from "@/api/updater-types";
import { Badge } from "@/components/primitives/Badge";
import { Button } from "@/components/primitives/Button";
import { Spinner } from "@/components/primitives/Spinner";
import {
  clampProgressPct,
  formatInstallModeBadge,
  formatInstallModeHint,
  formatUpdateDate,
  getActiveUpdateInfo,
} from "@/lib/updater-format";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";
import { useUpdaterStore } from "@/stores/updater";

import { SettingsCard, SettingsToggleRow } from "./SettingsSection";

const RELEASES_URL = "https://github.com/endrico-fn/musick/releases";

function formatStatusSummary(snapshot: UpdateSnapshot): { text: string; isError: boolean } {
  const { status, last_checked_at: lastCheckedAt } = snapshot;
  switch (status.kind) {
    case "checking":
      return { text: "Checking for updates…", isError: false };
    case "up_to_date": {
      const checkedDate = formatUpdateDate(status.checked_at);
      return {
        text: checkedDate ? `Up to date · Last checked ${checkedDate}` : "Up to date",
        isError: false,
      };
    }
    case "available":
      return { text: `Update v${status.info.version} is available.`, isError: false };
    case "downloading":
      return {
        text: `Downloading v${status.info.version} (${clampProgressPct(status.progress_pct)}%)…`,
        isError: false,
      };
    case "ready_to_install":
      return { text: `v${status.info.version} is ready to install.`, isError: false };
    case "installing":
      return { text: `Installing v${status.info.version}…`, isError: false };
    case "error":
      return { text: status.message, isError: true };
    case "idle": {
      const checkedDate = formatUpdateDate(lastCheckedAt);
      return {
        text: checkedDate ? `Last checked ${checkedDate}` : "Not checked yet.",
        isError: false,
      };
    }
  }
}

export function UpdatesSettingsCard() {
  const autoCheckUpdates = useSettingsStore((s) => s.config.auto_check_updates);
  const patchConfig = useSettingsStore((s) => s.patchConfig);
  const snapshot = useUpdaterStore((s) => s.snapshot);
  const checkForUpdates = useUpdaterStore((s) => s.checkForUpdates);
  const installAndRestart = useUpdaterStore((s) => s.installAndRestart);
  const openDialog = useUpdaterStore((s) => s.openDialog);
  const pushToast = useUiStore((s) => s.pushToast);

  const { status, install_mode: installMode } = snapshot;
  const activeInfo = getActiveUpdateInfo(status);
  const summary = formatStatusSummary(snapshot);
  const modeHint = formatInstallModeHint(installMode);
  const badgeVariant =
    installMode === "self_update"
      ? "live"
      : installMode === "package_manager"
        ? "accent"
        : "neutral";

  const handleToggleAutoCheck = (next: boolean) => {
    void patchConfig({ auto_check_updates: next }).catch(() => {
      pushToast("Failed to save settings", "error");
    });
  };

  const handleOpenReleases = () => {
    void api.openExternalUrl(RELEASES_URL).catch(() => {
      pushToast("Failed to open releases page", "error");
    });
  };

  const renderPrimaryAction = () => {
    if (status.kind === "checking") {
      return (
        <Button variant="primary" disabled>
          <Spinner size="xs" label="Checking for updates" /> Checking…
        </Button>
      );
    }
    if (status.kind === "installing") {
      return (
        <Button variant="primary" disabled>
          <Spinner size="xs" label="Restarting" /> Restarting…
        </Button>
      );
    }
    if (status.kind === "ready_to_install") {
      return (
        <Button variant="primary" onClick={() => void installAndRestart()}>
          Restart to Update
        </Button>
      );
    }
    if (activeInfo) {
      return (
        <Button variant="primary" onClick={openDialog}>
          View Update v{activeInfo.version}
        </Button>
      );
    }
    return (
      <Button variant="primary" onClick={() => void checkForUpdates(true)}>
        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} /> Check for Updates
      </Button>
    );
  };

  return (
    <SettingsCard
      kicker="Updates & About"
      subtitle="Release channel, update mode, and version information."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-body font-medium text-text-primary">
                musick v{snapshot.current_version}
              </span>
              <Badge variant={badgeVariant}>{formatInstallModeBadge(installMode)}</Badge>
            </div>
            <p className={summary.isError ? "text-meta text-danger" : "text-meta text-text-muted"}>
              {summary.text}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={handleOpenReleases}>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} /> Releases
            </Button>
            {renderPrimaryAction()}
          </div>
        </div>

        {modeHint ? <p className="text-meta text-text-muted">{modeHint}</p> : null}

        <SettingsToggleRow
          title="Check for Updates Automatically"
          description="Check GitHub Releases silently in the background on startup and every 6 hours."
          checked={autoCheckUpdates}
          onChange={handleToggleAutoCheck}
        />
      </div>
    </SettingsCard>
  );
}
