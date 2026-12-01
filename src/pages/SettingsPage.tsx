import { open, save } from "@tauri-apps/plugin-dialog";
import { Download, ShieldCheck, Trash2, Upload } from "lucide-react";

import { api } from "@/api/commands";
import type { AudioQuality } from "@/api/types";
import { Badge } from "@/components/primitives/Badge";
import { Button } from "@/components/primitives/Button";
import { Switch } from "@/components/primitives/Switch";
import { formatBytes } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

const QUALITY_OPTIONS: { id: AudioQuality; label: string }[] = [
  { id: "standard", label: "Standard (128 kbps)" },
  { id: "high", label: "High (Opus / AAC)" },
  { id: "best", label: "Best Available" },
];

const SHORTCUTS = [
  ["Space", "Play / Pause active track"],
  ["Ctrl+K  /  /", "Focus search & autosuggest"],
  ["Ctrl+L", "Toggle lyrics drawer"],
  ["Ctrl+J", "Toggle queue drawer"],
  ["Ctrl+,", "Open settings"],
  ["Alt+Left / Right", "Navigate back / forward"],
  ["Escape", "Dismiss popovers"],
] as const;

export function SettingsPage() {
  const config = useSettingsStore((s) => s.config);
  const audioDevices = useSettingsStore((s) => s.audioDevices);
  const cacheUsageBytes = useSettingsStore((s) => s.cacheUsageBytes);
  const configDir = useSettingsStore((s) => s.configDir);
  const dataDir = useSettingsStore((s) => s.dataDir);
  const cacheDir = useSettingsStore((s) => s.cacheDir);
  const stateDir = useSettingsStore((s) => s.stateDir);
  const patchConfig = useSettingsStore((s) => s.patchConfig);
  const clearCaches = useSettingsStore((s) => s.clearCaches);
  const refreshLibrary = useLibraryStore((s) => s.refresh);
  const pushToast = useUiStore((s) => s.pushToast);

  const handleExportBackup = async () => {
    const outPath = await save({
      defaultPath: "musick-library-backup.json",
      filters: [{ name: "JSON Backup", extensions: ["json"] }],
    });
    if (!outPath) return;
    await api.exportLibraryJson(outPath);
    pushToast("Exported local library backup", "success");
  };

  const handleImportBackup = async () => {
    const picked = await open({
      multiple: false,
      filters: [{ name: "JSON Backup", extensions: ["json"] }],
    });
    if (typeof picked !== "string") return;
    const count = await api.importLibraryJson(picked);
    await refreshLibrary();
    pushToast(`Imported ${count} tracks from backup`, "success");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="space-y-1">
        <p className="kicker-label">System Preferences</p>
        <h1 className="text-display font-semibold text-text-primary">Settings</h1>
      </div>

      {/* Pure Audio Engine */}
      <SettingsCard
        kicker="Pure Audio Engine · libmpv"
        subtitle="Original uncolored output with zero DSP alteration or forced loudness compression."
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
                  onClick={() => void patchConfig({ audio_quality: q.id })}
                >
                  {q.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="audio-device-select" className="text-meta text-text-secondary">
              Audio Output Device (PipeWire / PulseAudio / WASAPI)
            </label>
            <select
              id="audio-device-select"
              value={config.audio_device}
              onChange={(e) => void patchConfig({ audio_device: e.target.value })}
              className="h-8 w-full rounded-md border border-border-subtle bg-bg-elevated px-2.5 text-body text-text-primary focus:border-border-strong focus:outline-none"
            >
              {audioDevices.map((dev) => (
                <option key={dev.name} value={dev.name}>
                  {dev.description} ({dev.name})
                </option>
              ))}
            </select>
          </div>

          <ToggleRow
            title="Gapless Playback"
            description="Pre-queue the next track directly into libmpv for zero-gap album transitions."
            checked={config.gapless_playback}
            onChange={(v) => void patchConfig({ gapless_playback: v })}
          />
          <ToggleRow
            title="Background Next-Track Prefetch"
            description="Resolve the upcoming queue item URL ahead of time."
            checked={config.prefetch_next}
            onChange={(v) => void patchConfig({ prefetch_next: v })}
          />
        </div>
      </SettingsCard>

      {/* Desktop Integration */}
      <SettingsCard
        kicker="Desktop Integration"
        subtitle="Native window chrome, tray lifecycle, and XDG/Known Folders compliance."
      >
        <div className="space-y-3">
          <ToggleRow
            title="Use Native OS Titlebar"
            description="Switch to window manager decorations (ideal for Linux tiling WMs like Hyprland/Sway/i3)."
            checked={config.use_native_titlebar}
            onChange={(v) => void patchConfig({ use_native_titlebar: v })}
          />
          <ToggleRow
            title="Close Window to System Tray"
            description="Keep pure-audio playback running in background when closing the main window."
            checked={config.close_to_tray}
            onChange={(v) => void patchConfig({ close_to_tray: v })}
          />
        </div>
      </SettingsCard>

      {/* Privacy, Local Backup & Cache */}
      <SettingsCard
        kicker="Privacy, Backup & Storage"
        subtitle="100% cookie-less local-only architecture with portable JSON/M3U8 backups."
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-body text-text-secondary">
              <ShieldCheck className="h-4 w-4 text-live" strokeWidth={1.6} />
              All InnerTube, LRCLIB, and fallback resolver requests run strictly without cookies.
            </span>
            <Badge variant="live">NO COOKIES</Badge>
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
                await clearCaches();
                pushToast("Cleared artwork and stream caches");
              }}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Clear Caches (
              {formatBytes(cacheUsageBytes)})
            </Button>
          </div>

          <div className="space-y-1 rounded-md border border-border-subtle bg-bg-void p-3 font-mono text-meta text-text-muted">
            <p className="truncate">CONFIG · {configDir || "XDG_CONFIG_HOME/musick"}</p>
            <p className="truncate">DATA · {dataDir || "XDG_DATA_HOME/musick"}</p>
            <p className="truncate">CACHE · {cacheDir || "XDG_CACHE_HOME/musick"}</p>
            <p className="truncate">STATE · {stateDir || "XDG_STATE_HOME/musick"}</p>
          </div>
        </div>
      </SettingsCard>

      {/* Keyboard Shortcuts */}
      <SettingsCard kicker="Keyboard Shortcuts" subtitle="Keyboard-first desktop navigation.">
        <div className="space-y-1.5">
          {SHORTCUTS.map(([keys, desc]) => (
            <div key={keys} className="flex items-center gap-4 text-body">
              <span className="w-40 font-mono text-meta text-text-primary">{keys}</span>
              <span className="text-meta text-text-secondary">{desc}</span>
            </div>
          ))}
        </div>
      </SettingsCard>
    </div>
  );
}

function SettingsCard({
  kicker,
  subtitle,
  children,
}: {
  kicker: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-lg border border-border-subtle bg-bg-surface p-5">
      <div className="space-y-0.5">
        <p className="kicker-label">{kicker}</p>
        <p className="text-meta text-text-muted">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <p className="text-body font-medium text-text-primary">{title}</p>
        <p className="text-meta text-text-muted">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} ariaLabel={title} />
    </div>
  );
}
