export type UpdateInstallMode = "self_update" | "package_manager" | "manual";

export interface UpdateInfo {
  current_version: string;
  version: string;
  pub_date: string | null;
  notes: string;
  release_url: string;
}

export type UpdateStatus =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "up_to_date"; checked_at: string }
  | { kind: "available"; info: UpdateInfo }
  | {
      kind: "downloading";
      info: UpdateInfo;
      downloaded_bytes: number;
      total_bytes: number | null;
      progress_pct: number;
    }
  | { kind: "ready_to_install"; info: UpdateInfo }
  | { kind: "installing"; info: UpdateInfo }
  | { kind: "error"; message: string; info: UpdateInfo | null };

export interface UpdateSnapshot {
  current_version: string;
  install_mode: UpdateInstallMode;
  status: UpdateStatus;
  last_checked_at: string | null;
}
