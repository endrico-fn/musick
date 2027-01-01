import { open, save } from "@tauri-apps/plugin-dialog";
import { Download, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useEffect } from "react";

import { api } from "@/api/commands";
import type { AppConfig, AudioQuality } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Select } from "@/components/primitives/Select";
import { SettingsCard, SettingsToggleRow } from "@/components/settings/SettingsSection";
import { ShortcutsCard } from "@/components/settings/ShortcutsCard";
import { formatBytes } from "@/lib/format";
import { getLanguageOption, TRANSLATE_LANGUAGES } from "@/lib/languages";
import { CATALOG_REGIONS } from "@/lib/regions";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

const QUALITY_OPTIONS: { id: AudioQuality; label: string }[] = [
  { id: "standard", label: "Standard (≤ 96 kbps)" },
  { id: "high", label: "High (≤ 140 kbps)" },
  { id: "best", label: "Best Available (Opus 48 kHz)" },
];

export function SettingsPage() {
  const config = useSettingsStore((s) => s.config);
  const effectiveNativeTitlebar = useSettingsStore((s) => s.effectiveNativeTitlebar);
  const trayAvailable = useSettingsStore((s) => s.trayAvailable);
  const audioDevices = useSettingsStore((s) => s.audioDevices);
  const cacheUsageBytes = useSettingsStore((s) => s.cacheUsageBytes);
  const downloadsUsageBytes = useSettingsStore((s) => s.downloadsUsageBytes);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const configDir = useSettingsStore((s) => s.configDir);
  const dataDir = useSettingsStore((s) => s.dataDir);
  const cacheDir = useSettingsStore((s) => s.cacheDir);
  const stateDir = useSettingsStore((s) => s.stateDir);
  const patchConfig = useSettingsStore((s) => s.patchConfig);
  const clearCaches = useSettingsStore((s) => s.clearCaches);
  const downloads = useDownloadsStore((s) => s.items);
  const clearDownloads = useDownloadsStore((s) => s.clearDownloads);
  const refreshLibrary = useLibraryStore((s) => s.refresh);
  const pushToast = useUiStore((s) => s.pushToast);

  useEffect(() => {
    void hydrateSettings();
  }, [hydrateSettings]);

  const titlebarPendingRestart = effectiveNativeTitlebar !== config.use_native_titlebar;
  const closeToTrayDescription = trayAvailable
    ? "Keep playback running in the background when closing the main window."
    : "System tray is unavailable in this runtime, so closing the window quits musick.";

  const updateSetting = async (patch: Partial<AppConfig>) => {
    try {
      const updated = await patchConfig(patch);
      if (
        "use_native_titlebar" in patch &&
        updated.effective_native_titlebar !== updated.config.use_native_titlebar
      ) {
        pushToast("Saved — restart musick to apply titlebar mode");
      }
      return updated;
    } catch {
      pushToast("Failed to save settings", "error");
      return null;
    }
  };

  const handleExportBackup = async () => {
    try {
      const outPath = await save({
        defaultPath: "musick-library-backup.json",
        filters: [{ name: "JSON Backup", extensions: ["json"] }],
      });
      if (!outPath) return;
      await api.exportLibraryJson(outPath);
      pushToast("Exported library backup", "success");
    } catch {
      pushToast("Failed to export library backup", "error");
    }
  };

  const handleImportBackup = async () => {
    try {
      const picked = await open({
        multiple: false,
        filters: [{ name: "JSON Backup", extensions: ["json"] }],
      });
      if (typeof picked !== "string") return;
      const count = await api.importLibraryJson(picked);
      await refreshLibrary();
      pushToast(`Imported ${count} tracks from backup`, "success");
    } catch {
      pushToast("Failed to import library backup", "error");
    }
  };

  const deviceOptions = audioDevices.map((dev) => ({
    value: dev.name,
    label: dev.description === dev.name ? dev.description : `${dev.description} (${dev.name})`,
  }));

  const languageOptions = TRANSLATE_LANGUAGES.map((lang) => ({
    value: lang.code,
    label: lang.label,
    badge: lang.short,
  }));

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <p className="kicker-label">Preferences</p>
        <h1 className="text-display font-bold text-text-primary">Settings</h1>
      </div>

      {/* Pure Audio Engine */}
      <SettingsCard
        kicker="Audio Engine"
        subtitle="Original pure playback with zero DSP coloration or forced loudness normalization."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-meta text-text-secondary">Preferred Stream Quality</p>
            <div className="flex flex-wrap gap-1.5">
              {QUALITY_OPTIONS.map((q) => (
                <Button
                  key={q.id}
                  variant="pill"
                  size="sm"
                  active={config.audio_quality === q.id}
                  onClick={() => void updateSetting({ audio_quality: q.id })}
                >
                  {q.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="audio-device-select" className="text-meta text-text-secondary">
              Audio Output Device
            </label>
            <Select
              id="audio-device-select"
              value={config.audio_device}
              onValueChange={(val) => void updateSetting({ audio_device: val })}
              options={deviceOptions}
              ariaLabel="Audio output device"
            />
          </div>

          <SettingsToggleRow
            title="Gapless Playback"
            description="Pre-queue the next track directly in the audio backend for seamless album transitions."
            checked={config.gapless_playback}
            onChange={(v) => void updateSetting({ gapless_playback: v })}
          />
          <SettingsToggleRow
            title="Background Next-Track Prefetch"
            description="Resolve the upcoming queue item stream ahead of time."
            checked={config.prefetch_next}
            onChange={(v) => void updateSetting({ prefetch_next: v })}
          />
          <SettingsToggleRow
            title="Auto-Radio at End of Queue"
            description="Continue playing similar tracks automatically when the queue finishes with Repeat Off."
            checked={config.auto_radio}
            onChange={(v) => void updateSetting({ auto_radio: v })}
          />
        </div>
      </SettingsCard>

      {/* Lyrics & Desktop Integration */}
      <SettingsCard
        kicker="Lyrics & Window"
        subtitle="Default translation target, window chrome, and background tray behavior."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="catalog-region-select" className="text-meta text-text-secondary">
              Discover & Charts Catalog Region
            </label>
            <Select
              id="catalog-region-select"
              value={config.catalog_region || "US"}
              onValueChange={(nextRegion) => {
                void updateSetting({ catalog_region: nextRegion }).then((saved) => {
                  if (saved) {
                    pushToast(`Catalog region set to ${saved.config.catalog_region}`);
                  }
                });
              }}
              options={CATALOG_REGIONS}
              ariaLabel="Catalog region"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lyrics-lang-select" className="text-meta text-text-secondary">
              Default Lyrics Translation Language
            </label>
            <Select
              id="lyrics-lang-select"
              value={getLanguageOption(config.lyrics_translate_lang).code}
              onValueChange={(nextLang) => {
                void updateSetting({ lyrics_translate_lang: nextLang }).then((saved) => {
                  const pb = usePlaybackStore.getState();
                  if (saved && pb.translateEnabled) {
                    void pb.translateCurrentLyrics(saved.config.lyrics_translate_lang);
                  }
                });
              }}
              options={languageOptions}
              ariaLabel="Default lyrics translation language"
            />
          </div>

          <SettingsToggleRow
            title="Use Native OS Titlebar"
            description={
              titlebarPendingRestart
                ? "Restart musick to apply window chrome change."
                : "Use system window manager decorations (ideal for Linux tiling WMs)."
            }
            checked={config.use_native_titlebar}
            onChange={(v) => void updateSetting({ use_native_titlebar: v })}
          />
          <SettingsToggleRow
            title="Close Window to System Tray"
            description={closeToTrayDescription}
            checked={trayAvailable && config.close_to_tray}
            disabled={!trayAvailable}
            onChange={(v) => void updateSetting({ close_to_tray: v })}
          />
        </div>
      </SettingsCard>

      {/* Privacy, Local Backup & Cache */}
      <SettingsCard
        kicker="Privacy & Storage"
        subtitle="Cookie-free local sessions with portable JSON and M3U8 backups."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-body text-text-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0 text-live" strokeWidth={1.6} />
            <span>All catalog, lyrics, translation, and stream requests run without cookies.</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => void handleExportBackup()}>
              <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Export Library JSON
            </Button>
            <Button variant="secondary" onClick={() => void handleImportBackup()}>
              <Upload className="h-3.5 w-3.5" strokeWidth={1.6} /> Import Library JSON
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                try {
                  await clearCaches();
                  pushToast("Cleared catalog, stream, lyrics, and translation caches");
                } catch {
                  pushToast("Failed to clear caches", "error");
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Clear Caches (
              {formatBytes(cacheUsageBytes)})
            </Button>
            {downloads.length > 0 ? (
              <Button
                variant="danger"
                onClick={async () => {
                  await clearDownloads();
                  pushToast("Cleared offline downloads");
                }}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Clear Downloads (
                {formatBytes(
                  downloadsUsageBytes || downloads.reduce((s, d) => s + d.size_bytes, 0),
                )}
                )
              </Button>
            ) : null}
          </div>

          <div className="space-y-1 rounded-md border border-border-subtle/70 bg-bg-void/70 p-3 font-mono text-meta text-text-muted">
            <p className="truncate">CONFIG · {configDir || "XDG_CONFIG_HOME/musick"}</p>
            <p className="truncate">DATA · {dataDir || "XDG_DATA_HOME/musick"}</p>
            <p className="truncate">CACHE · {cacheDir || "XDG_CACHE_HOME/musick"}</p>
            <p className="truncate">STATE · {stateDir || "XDG_STATE_HOME/musick"}</p>
          </div>
        </div>
      </SettingsCard>

      <ShortcutsCard />
    </div>
  );
}
