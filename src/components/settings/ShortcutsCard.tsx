import { SettingsCard } from "./SettingsSection";

const SHORTCUTS = [
  ["Space", "Play / Pause active track"],
  ["Left / Right", "Seek backward / forward 5 seconds"],
  ["Shift+Left / Right", "Previous / Next track"],
  ["Up / Down  /  M", "Adjust volume ±5% / Toggle mute"],
  ["S  /  R", "Toggle shuffle / Cycle repeat mode"],
  ["[  /  ]", "Nudge lyrics sync offset ±100ms (Stage)"],
  ["F", "Toggle Cinema Focus Mode (Stage)"],
  ["Ctrl+K  /  /", "Focus search & autosuggest"],
  ["Ctrl+B  /  Ctrl+L  /  Ctrl+J", "Toggle sidebar / Stage / Queue"],
  ["Ctrl+,  /  Alt+Left / Right", "Settings / History back & forward"],
  ["Escape", "Dismiss sheets, popovers & focus mode"],
] as const;

export function ShortcutsCard() {
  return (
    <SettingsCard kicker="Keyboard Shortcuts" subtitle="Keyboard-first navigation.">
      <div className="space-y-1.5">
        {SHORTCUTS.map(([keys, desc]) => (
          <div key={keys} className="flex items-center gap-4 text-body">
            <span className="w-40 shrink-0 font-mono text-meta text-text-primary">{keys}</span>
            <span className="text-meta text-text-secondary">{desc}</span>
          </div>
        ))}
      </div>
    </SettingsCard>
  );
}
