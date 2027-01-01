import type { UpdateSnapshot } from "./updater-types";

let snapshot: UpdateSnapshot = {
  current_version: __APP_VERSION__,
  install_mode: "manual",
  status: { kind: "idle" },
  last_checked_at: null,
};

export function handleDevMockUpdaterCommand(cmd: string, args: Record<string, unknown>): unknown {
  switch (cmd) {
    case "get_update_snapshot":
      return snapshot;

    case "check_for_updates": {
      const manual = Boolean(args.manual);
      const checkedAt = "2027-01-01T00:00:00Z";
      snapshot = {
        ...snapshot,
        last_checked_at: checkedAt,
        status: manual
          ? {
              kind: "available",
              info: {
                current_version: __APP_VERSION__,
                version: "0.3.0",
                pub_date: checkedAt,
                notes:
                  "Simulated update preview for development.\n\n- Added one-line installers\n- Added in-GUI update dialog",
                release_url: "https://github.com/endrico-fn/musick/releases/tag/v0.3.0",
              },
            }
          : { kind: "up_to_date", checked_at: checkedAt },
      };
      return snapshot;
    }

    case "skip_update_version":
      snapshot = {
        ...snapshot,
        status: { kind: "idle" },
      };
      return undefined;

    case "download_update":
    case "install_update_and_restart":
      return undefined;

    default:
      return undefined;
  }
}
