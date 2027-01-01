import { ExternalLink } from "lucide-react";

import { api } from "@/api/commands";
import type { UpdateStatus } from "@/api/updater-types";
import { Badge } from "@/components/primitives/Badge";
import { Button } from "@/components/primitives/Button";
import { Dialog, DialogContent } from "@/components/primitives/Dialog";
import { Spinner } from "@/components/primitives/Spinner";
import { formatBytes } from "@/lib/format";
import {
  clampProgressPct,
  formatInstallModeBadge,
  formatInstallModeHint,
  formatUpdateDate,
  getActiveUpdateInfo,
  normalizeReleaseNotes,
} from "@/lib/updater-format";
import { useUiStore } from "@/stores/ui";
import { useUpdaterStore } from "@/stores/updater";

function getDialogTitle(status: UpdateStatus): string {
  switch (status.kind) {
    case "downloading":
      return "Downloading Update";
    case "ready_to_install":
      return "Update Ready";
    case "installing":
      return "Installing Update";
    case "error":
      return "Update Failed";
    default:
      return "Update Available";
  }
}

export function UpdateDialog() {
  const snapshot = useUpdaterStore((s) => s.snapshot);
  const dialogOpen = useUpdaterStore((s) => s.dialogOpen);
  const closeDialog = useUpdaterStore((s) => s.closeDialog);
  const downloadUpdate = useUpdaterStore((s) => s.downloadUpdate);
  const installAndRestart = useUpdaterStore((s) => s.installAndRestart);
  const skipVersion = useUpdaterStore((s) => s.skipVersion);
  const checkForUpdates = useUpdaterStore((s) => s.checkForUpdates);
  const pushToast = useUiStore((s) => s.pushToast);

  const info = getActiveUpdateInfo(snapshot.status);
  const isOpen = dialogOpen && info !== null;

  const openReleaseUrl = (url: string) => {
    void api.openExternalUrl(url).catch(() => {
      pushToast("Failed to open release page", "error");
    });
  };

  if (!info) return null;

  const { status, install_mode: installMode } = snapshot;
  const pubDate = formatUpdateDate(info.pub_date);
  const modeHint = formatInstallModeHint(installMode);
  const badgeVariant =
    installMode === "self_update"
      ? "live"
      : installMode === "package_manager"
        ? "accent"
        : "neutral";
  const pct = status.kind === "downloading" ? clampProgressPct(status.progress_pct) : 0;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeDialog()}>
      <DialogContent title={getDialogTitle(status)} className="max-w-lg">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-meta text-text-secondary">
              <span>
                v{info.current_version} →{" "}
                <strong className="text-text-primary">v{info.version}</strong>
              </span>
              {pubDate ? <span className="text-text-muted">· {pubDate}</span> : null}
            </div>
            <Badge variant={badgeVariant}>{formatInstallModeBadge(installMode)}</Badge>
          </div>

          <div className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-border-subtle bg-bg-void/70 p-3 text-body text-text-secondary">
            {normalizeReleaseNotes(info.notes)}
          </div>

          {status.kind === "downloading" ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-meta tabular-nums text-text-muted">
                <span>Downloading package… {pct}%</span>
                <span>
                  {formatBytes(status.downloaded_bytes)}
                  {status.total_bytes !== null ? ` / ${formatBytes(status.total_bytes)}` : ""}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Update download progress"
                className="h-1.5 w-full overflow-hidden rounded-full bg-bg-active"
              >
                <div
                  className="h-full rounded-full bg-live transition-[width] duration-normal ease-utilitarian"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ) : null}

          {status.kind === "error" ? (
            <div
              role="alert"
              className="rounded-md border border-danger/50 bg-danger/10 p-3 text-body text-danger"
            >
              {status.message}
            </div>
          ) : null}

          {modeHint ? (
            <p className="rounded-md border border-border-subtle bg-bg-elevated/70 p-3 text-meta text-text-secondary">
              {modeHint}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {status.kind === "available" ? (
              <>
                <Button variant="ghost" onClick={() => void skipVersion(info.version)}>
                  Skip version
                </Button>
                <Button variant="secondary" onClick={closeDialog}>
                  Later
                </Button>
                {installMode === "self_update" ? (
                  <Button variant="primary" onClick={() => void downloadUpdate()}>
                    Download &amp; Update
                  </Button>
                ) : (
                  <Button variant="primary" onClick={() => openReleaseUrl(info.release_url)}>
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} /> Open Release Page
                  </Button>
                )}
              </>
            ) : null}

            {status.kind === "downloading" ? (
              <Button variant="secondary" onClick={closeDialog}>
                Hide
              </Button>
            ) : null}

            {status.kind === "ready_to_install" ? (
              <>
                <Button variant="secondary" onClick={closeDialog}>
                  Later
                </Button>
                <Button variant="primary" onClick={() => void installAndRestart()}>
                  Restart to Update
                </Button>
              </>
            ) : null}

            {status.kind === "installing" ? (
              <Button variant="primary" disabled>
                <Spinner size="xs" label="Restarting" /> Restarting…
              </Button>
            ) : null}

            {status.kind === "error" ? (
              <>
                <Button variant="secondary" onClick={() => openReleaseUrl(info.release_url)}>
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} /> Open Release Page
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    if (installMode === "self_update") {
                      void downloadUpdate();
                      return;
                    }
                    closeDialog();
                    void checkForUpdates(true);
                  }}
                >
                  Retry
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
