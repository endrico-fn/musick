import { create } from "zustand";

import { api } from "@/api/commands";
import type { UpdateSnapshot } from "@/api/updater-types";
import { getActiveUpdateInfo } from "@/lib/updater-format";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

const INITIAL_SNAPSHOT: UpdateSnapshot = {
  current_version: __APP_VERSION__,
  install_mode: "manual",
  status: { kind: "idle" },
  last_checked_at: null,
};

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return "Unexpected error";
}

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, "");
}

interface UpdaterStore {
  snapshot: UpdateSnapshot;
  dialogOpen: boolean;
  toastedVersion: string | null;
  hydrate: () => Promise<void>;
  applySnapshot: (snapshot: UpdateSnapshot) => void;
  checkForUpdates: (manual: boolean) => Promise<void>;
  downloadUpdate: () => Promise<void>;
  installAndRestart: () => Promise<void>;
  skipVersion: (version: string) => Promise<void>;
  openDialog: () => void;
  closeDialog: () => void;
}

export const useUpdaterStore = create<UpdaterStore>((set, get) => ({
  snapshot: INITIAL_SNAPSHOT,
  dialogOpen: false,
  toastedVersion: null,

  hydrate: async () => {
    try {
      const snapshot = await api.getUpdateSnapshot();
      get().applySnapshot(snapshot);
    } catch {
      // Ignore outside Tauri runtime or before updater service is ready.
    }
  },

  applySnapshot: (snapshot) => {
    const { dialogOpen, toastedVersion } = get();
    const hasActiveInfo = getActiveUpdateInfo(snapshot.status) !== null;
    const shouldToast =
      snapshot.status.kind === "available" &&
      !dialogOpen &&
      toastedVersion !== snapshot.status.info.version;

    if (shouldToast && snapshot.status.kind === "available") {
      const version = snapshot.status.info.version;
      set({ snapshot, toastedVersion: version });
      useUiStore.getState().pushToast(`musick v${version} is available`, "info");
      return;
    }

    set({ snapshot, dialogOpen: hasActiveInfo ? dialogOpen : false });
  },

  checkForUpdates: async (manual) => {
    try {
      const next = await api.checkForUpdates(manual);
      get().applySnapshot(next);
    } catch (err) {
      if (manual) {
        useUiStore.getState().pushToast(`Update check failed: ${errorMessage(err)}`, "error");
      }
    }
  },

  downloadUpdate: async () => {
    try {
      await api.downloadUpdate();
    } catch (err) {
      useUiStore.getState().pushToast(`Update download failed: ${errorMessage(err)}`, "error");
    }
  },

  installAndRestart: async () => {
    try {
      await api.installUpdateAndRestart();
    } catch (err) {
      useUiStore.getState().pushToast(`Update install failed: ${errorMessage(err)}`, "error");
    }
  },

  skipVersion: async (version) => {
    try {
      await api.skipUpdateVersion(version);
      const target = normalizeVersion(version);
      useSettingsStore.setState((s) => ({
        config: { ...s.config, skipped_update_version: target || null },
      }));
      set((s) => {
        const matchesSkipped =
          "info" in s.snapshot.status &&
          s.snapshot.status.info !== null &&
          normalizeVersion(s.snapshot.status.info.version) === target;
        return {
          dialogOpen: false,
          snapshot: matchesSkipped ? { ...s.snapshot, status: { kind: "idle" } } : s.snapshot,
        };
      });
      useUiStore.getState().pushToast(`Skipped musick v${version}`, "info");
    } catch (err) {
      useUiStore.getState().pushToast(`Failed to skip update: ${errorMessage(err)}`, "error");
    }
  },

  openDialog: () => set({ dialogOpen: true }),
  closeDialog: () => set({ dialogOpen: false }),
}));
