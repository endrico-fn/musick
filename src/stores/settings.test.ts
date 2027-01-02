import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/api/commands";
import type { AppConfig, SettingsSnapshot, UpdatedSettings } from "@/api/types";
import { useSettingsStore } from "@/stores/settings";

const BASE_CONFIG: AppConfig = {
  audio_quality: "high",
  audio_device: "auto",
  volume: 0.85,
  prefetch_next: true,
  gapless_playback: true,
  auto_radio: true,
  use_native_titlebar: false,
  close_to_tray: true,
  auto_check_updates: true,
  skipped_update_version: null,
  lyrics_translate_lang: "en",
  catalog_region: "US",
};

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useSettingsStore patchConfig safety", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      config: { ...BASE_CONFIG },
      effectiveNativeTitlebar: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rolls back optimistic config when updateSettings fails", async () => {
    vi.spyOn(api, "updateSettings").mockRejectedValueOnce(new Error("disk full"));

    await expect(useSettingsStore.getState().patchConfig({ close_to_tray: false })).rejects.toThrow(
      "disk full",
    );
    expect(useSettingsStore.getState().config.close_to_tray).toBe(true);
  });

  it("ignores stale responses from overlapping patchConfig calls", async () => {
    const first = deferred<UpdatedSettings>();
    const second = deferred<UpdatedSettings>();
    vi.spyOn(api, "updateSettings")
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const p1 = useSettingsStore.getState().patchConfig({ audio_quality: "standard" });
    const p2 = useSettingsStore.getState().patchConfig({ audio_quality: "best" });

    second.resolve({
      config: { ...BASE_CONFIG, audio_quality: "best" },
      effective_native_titlebar: false,
    });
    await p2;

    first.resolve({
      config: { ...BASE_CONFIG, audio_quality: "standard" },
      effective_native_titlebar: false,
    });
    await p1;

    expect(useSettingsStore.getState().config.audio_quality).toBe("best");
  });

  it("preserves effectiveNativeTitlebar separately when Wayland defers chrome change", async () => {
    vi.spyOn(api, "updateSettings").mockResolvedValueOnce({
      config: { ...BASE_CONFIG, use_native_titlebar: true },
      effective_native_titlebar: false,
    });

    await useSettingsStore.getState().patchConfig({ use_native_titlebar: true });
    expect(useSettingsStore.getState().config.use_native_titlebar).toBe(true);
    expect(useSettingsStore.getState().effectiveNativeTitlebar).toBe(false);
  });

  it("hydrates tray availability from the settings snapshot", async () => {
    const snapshot: SettingsSnapshot = {
      config: { ...BASE_CONFIG },
      effective_native_titlebar: false,
      tray_available: false,
      audio_devices: [],
      cache_usage_bytes: 0,
      downloads_usage_bytes: 0,
      config_dir: "",
      data_dir: "",
      cache_dir: "",
      state_dir: "",
    };
    vi.spyOn(api, "getSettingsSnapshot").mockResolvedValueOnce(snapshot);

    await useSettingsStore.getState().hydrate();

    expect(useSettingsStore.getState().trayAvailable).toBe(false);
  });
});
