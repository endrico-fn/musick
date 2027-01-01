import { create } from "zustand";

import { api } from "@/api/commands";
import type { AppConfig, AudioDevice, SettingsSnapshot, UpdatedSettings } from "@/api/types";
import { clearArtworkCache } from "@/components/media/ArtworkFrame";
import { browseCache } from "@/lib/browse-cache";
import { clearTrackLinkCache } from "@/lib/track-navigation";

interface SettingsStore {
  config: AppConfig;
  effectiveNativeTitlebar: boolean;
  trayAvailable: boolean;
  audioDevices: AudioDevice[];
  cacheUsageBytes: number;
  downloadsUsageBytes: number;
  configDir: string;
  dataDir: string;
  cacheDir: string;
  stateDir: string;
  loaded: boolean;
  hydrate: () => Promise<void>;
  patchConfig: (patch: Partial<AppConfig>) => Promise<UpdatedSettings>;
  clearCaches: () => Promise<void>;
}

const DEFAULT_CONFIG: AppConfig = {
  audio_quality: "high",
  audio_device: "auto",
  volume: 0.85,
  prefetch_next: true,
  gapless_playback: true,
  auto_radio: true,
  use_native_titlebar: false,
  close_to_tray: true,
  lyrics_translate_lang: "en",
  catalog_region: "US",
};

let settingsPatchSeq = 0;

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  config: DEFAULT_CONFIG,
  effectiveNativeTitlebar: DEFAULT_CONFIG.use_native_titlebar,
  trayAvailable: true,
  audioDevices: [{ name: "auto", description: "Default System Output" }],
  cacheUsageBytes: 0,
  downloadsUsageBytes: 0,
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
        effectiveNativeTitlebar: snap.effective_native_titlebar,
        trayAvailable: snap.tray_available,
        audioDevices:
          snap.audio_devices.length > 0
            ? snap.audio_devices
            : [{ name: "auto", description: "Default System Output" }],
        cacheUsageBytes: snap.cache_usage_bytes,
        downloadsUsageBytes: snap.downloads_usage_bytes,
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
    const prev = get().config;
    const merged: AppConfig = { ...prev, ...patch };
    const seq = ++settingsPatchSeq;
    set({ config: merged });
    try {
      const updated = await api.updateSettings(merged);
      if (seq === settingsPatchSeq) {
        set({
          config: updated.config,
          effectiveNativeTitlebar: updated.effective_native_titlebar,
        });
      }
      return updated;
    } catch (err) {
      if (seq === settingsPatchSeq) {
        set({ config: prev });
      }
      throw err;
    }
  },

  clearCaches: async () => {
    const bytes = await api.clearCaches();
    clearTrackLinkCache();
    clearArtworkCache();
    browseCache.clearAll();
    set({ cacheUsageBytes: bytes });
  },
}));
