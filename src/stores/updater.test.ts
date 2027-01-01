import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/api/commands";
import type { UpdateInfo, UpdateSnapshot } from "@/api/updater-types";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";
import { useUpdaterStore } from "@/stores/updater";

function makeInfo(version: string): UpdateInfo {
  return {
    current_version: "0.2.0",
    version,
    pub_date: "2027-01-01T00:00:00Z",
    notes: `Release notes for ${version}`,
    release_url: `https://github.com/endrico-fn/musick/releases/tag/v${version}`,
  };
}

function makeSnapshot(status: UpdateSnapshot["status"]): UpdateSnapshot {
  return {
    current_version: "0.2.0",
    install_mode: "self_update",
    status,
    last_checked_at: "2027-01-01T00:00:00Z",
  };
}

describe("useUpdaterStore", () => {
  const originalPushToast = useUiStore.getState().pushToast;
  const originalSettingsConfig = useSettingsStore.getState().config;
  let toastSpy: ReturnType<typeof vi.fn<typeof originalPushToast>>;

  beforeEach(() => {
    toastSpy = vi.fn<typeof originalPushToast>();
    useUiStore.setState({ pushToast: toastSpy });
    useSettingsStore.setState({
      config: { ...originalSettingsConfig, skipped_update_version: null },
    });
    useUpdaterStore.setState({
      snapshot: {
        current_version: "0.2.0",
        install_mode: "manual",
        status: { kind: "idle" },
        last_checked_at: null,
      },
      dialogOpen: false,
      toastedVersion: null,
    });
  });

  afterEach(() => {
    useUiStore.setState({ pushToast: originalPushToast });
    useSettingsStore.setState({ config: originalSettingsConfig });
    vi.restoreAllMocks();
  });

  it("toasts once per available version while dialog is closed and re-toasts newer versions", () => {
    const snap030 = makeSnapshot({ kind: "available", info: makeInfo("0.3.0") });
    useUpdaterStore.getState().applySnapshot(snap030);
    expect(toastSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy).toHaveBeenLastCalledWith("musick v0.3.0 is available", "info");
    expect(useUpdaterStore.getState().toastedVersion).toBe("0.3.0");

    useUpdaterStore.getState().applySnapshot(snap030);
    expect(toastSpy).toHaveBeenCalledTimes(1);

    const snap040 = makeSnapshot({ kind: "available", info: makeInfo("0.4.0") });
    useUpdaterStore.getState().applySnapshot(snap040);
    expect(toastSpy).toHaveBeenCalledTimes(2);
    expect(toastSpy).toHaveBeenLastCalledWith("musick v0.4.0 is available", "info");
    expect(useUpdaterStore.getState().toastedVersion).toBe("0.4.0");
  });

  it("does not toast on available snapshot while dialog is open", () => {
    useUpdaterStore.getState().openDialog();
    useUpdaterStore
      .getState()
      .applySnapshot(makeSnapshot({ kind: "available", info: makeInfo("0.3.0") }));
    expect(toastSpy).not.toHaveBeenCalled();
    expect(useUpdaterStore.getState().snapshot.status.kind).toBe("available");
  });

  it("resets dialogOpen when active update info clears so future available snapshots toast", () => {
    const inactiveStatuses: UpdateSnapshot["status"][] = [
      { kind: "idle" },
      { kind: "checking" },
      { kind: "up_to_date", checked_at: "2027-01-01T00:05:00Z" },
      { kind: "error", message: "network error", info: null },
    ];

    for (const status of inactiveStatuses) {
      useUpdaterStore.setState({ dialogOpen: true, toastedVersion: null });
      useUpdaterStore.getState().applySnapshot(makeSnapshot(status));
      expect(useUpdaterStore.getState().dialogOpen).toBe(false);
    }

    useUpdaterStore
      .getState()
      .applySnapshot(makeSnapshot({ kind: "available", info: makeInfo("0.3.0") }));
    expect(useUpdaterStore.getState().dialogOpen).toBe(false);
    expect(toastSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy).toHaveBeenLastCalledWith("musick v0.3.0 is available", "info");
  });

  it("checkForUpdates(true) calls api.checkForUpdates(true) and updates snapshot", async () => {
    const next = makeSnapshot({ kind: "available", info: makeInfo("0.3.0") });
    const spy = vi.spyOn(api, "checkForUpdates").mockResolvedValueOnce(next);

    await useUpdaterStore.getState().checkForUpdates(true);

    expect(spy).toHaveBeenCalledWith(true);
    expect(useUpdaterStore.getState().snapshot).toEqual(next);
  });

  it("skipVersion calls api.skipUpdateVersion, syncs settings, closes dialog, and toasts", async () => {
    const spy = vi.spyOn(api, "skipUpdateVersion").mockResolvedValueOnce(undefined);
    useUpdaterStore.setState({
      dialogOpen: true,
      snapshot: makeSnapshot({ kind: "available", info: makeInfo("0.3.0") }),
    });

    await useUpdaterStore.getState().skipVersion("0.3.0");

    expect(spy).toHaveBeenCalledWith("0.3.0");
    expect(useSettingsStore.getState().config.skipped_update_version).toBe("0.3.0");
    expect(useUpdaterStore.getState().dialogOpen).toBe(false);
    expect(useUpdaterStore.getState().snapshot.status).toEqual({ kind: "idle" });
    expect(toastSpy).toHaveBeenCalledWith("Skipped musick v0.3.0", "info");
  });

  it("skipVersion normalizes v-prefixed version and keeps settings unchanged on rejection", async () => {
    vi.spyOn(api, "skipUpdateVersion").mockResolvedValueOnce(undefined);
    await useUpdaterStore.getState().skipVersion("v0.4.0");
    expect(useSettingsStore.getState().config.skipped_update_version).toBe("0.4.0");

    vi.spyOn(api, "skipUpdateVersion").mockRejectedValueOnce(new Error("io error"));
    useUpdaterStore.setState({
      dialogOpen: true,
      snapshot: makeSnapshot({ kind: "available", info: makeInfo("0.5.0") }),
    });
    await useUpdaterStore.getState().skipVersion("0.5.0");

    expect(useSettingsStore.getState().config.skipped_update_version).toBe("0.4.0");
    expect(useUpdaterStore.getState().dialogOpen).toBe(true);
    expect(useUpdaterStore.getState().snapshot.status.kind).toBe("available");
    expect(toastSpy).toHaveBeenLastCalledWith("Failed to skip update: io error", "error");
  });

  it("downloadUpdate and installAndRestart surface error toasts when IPC rejects", async () => {
    vi.spyOn(api, "downloadUpdate").mockRejectedValueOnce(new Error("network down"));
    vi.spyOn(api, "installUpdateAndRestart").mockRejectedValueOnce("permission denied");

    await useUpdaterStore.getState().downloadUpdate();
    await useUpdaterStore.getState().installAndRestart();

    expect(toastSpy).toHaveBeenCalledTimes(2);
    expect(toastSpy).toHaveBeenNthCalledWith(1, "Update download failed: network down", "error");
    expect(toastSpy).toHaveBeenNthCalledWith(
      2,
      "Update install failed: permission denied",
      "error",
    );
  });
});
