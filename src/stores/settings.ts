import { create } from "zustand";

import { api } from "@/api/commands";
import type { AppConfig, AudioDevice, SettingsSnapshot } from "@/api/types";

interface SettingsStore {
  config: AppConfig;
  audioDevices: AudioDevice[];
  cacheUsageBytes: number;
  configDir: string;
  dataDir: string;
  cacheDir: string;
  stateDir: string;
  loaded: boolean;
  hydrate: () => Promise<void>;
  patchConfig: (patch: Partial<AppConfig>) => Promise<void>;
  clearCaches: () => Promise<void>;
}

const DEFAULT_CONFIG: AppConfig = {
  audio_quality: "high",
  audio_device: "auto",
  volume: 0.85,
  prefetch_next: true,
  gapless_playback: true,
  use_native_titlebar: false,
  close_to_tray: true,
  max_cache_mb: 256,
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  config: DEFAULT_CONFIG,
  audioDevices: [{ name: "auto", description: "Default System Output" }],
  cacheUsageBytes: 0,
  configDir: "",
  dataDir: "",
  cacheDir: "",
  stateDir: "",
  loaded: false,

  hydrate: async () => {
    try {
      const snap: SettingsSnapshot = await api.getSettingsSnapshot();
      set({
        config: snap.config,
        audioDevices:
          snap.audio_devices.length > 0
            ? snap.audio_devices
            : [{ name: "auto", description: "Default System Output" }],
        cacheUsageBytes: snap.cache_usage_bytes,
        configDir: snap.config_dir,
        dataDir: snap.data_dir,
        cacheDir: snap.cache_dir,
        stateDir: snap.state_dir,
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },

  patchConfig: async (patch) => {
    const merged: AppConfig = { ...get().config, ...patch };
    set({ config: merged });
    const saved = await api.updateSettings(merged);
    set({ config: saved });
  },

  clearCaches: async () => {
    const bytes = await api.clearCaches();
    set({ cacheUsageBytes: bytes });
  },
}));
