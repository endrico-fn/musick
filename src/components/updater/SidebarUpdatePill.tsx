import { ArrowDownToLine, RotateCw } from "lucide-react";

import type { UpdateInfo, UpdateInstallMode, UpdateStatus } from "@/api/updater-types";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { clampProgressPct, getActiveUpdateInfo } from "@/lib/updater-format";
import { useUpdaterStore } from "@/stores/updater";

interface PillCopy {
  title: string;
  subtitle: string;
  pct: number | null;
  isError: boolean;
  isReady: boolean;
}

function getPillCopy(
  status: UpdateStatus,
  info: UpdateInfo,
  installMode: UpdateInstallMode,
): PillCopy {
  switch (status.kind) {
    case "downloading": {
      const pct = clampProgressPct(status.progress_pct);
      return {
        title: `Downloading ${pct}%`,
        subtitle: `v${info.version}`,
        pct,
        isError: false,
        isReady: false,
      };
    }
    case "ready_to_install":
      return {
        title: "Restart to update",
        subtitle: `v${info.version} ready`,
        pct: null,
        isError: false,
        isReady: true,
      };
    case "installing":
      return {
        title: "Restarting…",
        subtitle: `Installing v${info.version}`,
        pct: null,
        isError: false,
        isReady: true,
      };
    case "error":
      return {
        title: "Update failed",
        subtitle: `v${info.version}`,
        pct: null,
        isError: true,
        isReady: false,
      };
    default:
      return {
        title: `Update v${info.version}`,
        subtitle: installMode === "self_update" ? "Ready to download" : "View release notes",
        pct: null,
        isError: false,
        isReady: false,
      };
  }
}

export function SidebarUpdatePill({
  collapsed,
  disabled,
  onOpen,
}: {
  collapsed: boolean;
  disabled?: boolean;
  onOpen?: () => void;
}) {
  const snapshot = useUpdaterStore((s) => s.snapshot);
  const openDialog = useUpdaterStore((s) => s.openDialog);

  const info = getActiveUpdateInfo(snapshot.status);
  if (!info) return null;

  const copy = getPillCopy(snapshot.status, info, snapshot.install_mode);
  const dotClass = copy.isError ? "bg-danger" : "bg-live";

  const handleClick = () => {
    openDialog();
    onOpen?.();
  };

  if (collapsed) {
    const button = (
      <button
        type="button"
        onClick={handleClick}
        aria-label={copy.title}
        tabIndex={disabled ? -1 : undefined}
        className="relative flex h-9 w-full cursor-pointer items-center justify-center rounded-md border border-border-strong bg-bg-elevated/90 text-text-primary transition-colors duration-fast hover:bg-bg-hover"
      >
        {copy.isReady ? (
          <RotateCw className="h-4 w-4" strokeWidth={1.6} />
        ) : (
          <ArrowDownToLine className="h-4 w-4" strokeWidth={1.6} />
        )}
        <span
          aria-hidden="true"
          className={cn(
            "absolute right-2.5 top-1.5 h-1.5 w-1.5 rounded-full ring-2 ring-bg-elevated",
            dotClass,
          )}
        />
      </button>
    );

    return !disabled ? (
      <Tooltip label={copy.title} side="right">
        {button}
      </Tooltip>
    ) : (
      button
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      tabIndex={disabled ? -1 : undefined}
      className="w-full cursor-pointer space-y-1.5 rounded-md border border-border-strong bg-bg-elevated/90 px-2.5 py-2 text-left transition-colors duration-fast hover:bg-bg-hover"
    >
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotClass)} />
        <span className="min-w-0 flex-1 truncate text-body font-medium text-text-primary">
          {copy.title}
        </span>
      </div>
      <p className="truncate pl-3.5 text-meta text-text-muted">{copy.subtitle}</p>
      {copy.pct !== null ? (
        <div
          role="progressbar"
          aria-valuenow={copy.pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Update download progress"
          className="h-1 w-full overflow-hidden rounded-full bg-bg-active"
        >
          <div
            className="h-full rounded-full bg-live transition-[width] duration-normal ease-utilitarian"
            style={{ width: `${copy.pct}%` }}
          />
        </div>
      ) : null}
    </button>
  );
}
