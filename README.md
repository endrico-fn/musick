# musick

A clean, fast desktop music streaming client for **Linux** and **Windows** — dark neutral-black UI, uncolored audio output, and zero login or cookies required.

## Highlights

- **Pure Audio Playback:** Powered by `libmpv` with gapless transitions, zero forced EQ/DSP, PipeWire/PulseAudio/ALSA & WASAPI device selection, and live codec/bitrate display.
- **Fast Search & Discovery:** Instant autosuggest combining local history and remote results, full album/artist/playlist views, and synced lyrics via LRCLIB.
- **Local-First Library:** Liked tracks, custom playlists, saved albums, followed artists, and listening history stored locally in SQLite (with JSON and M3U8 export/import).
- **Desktop Native:** Linux MPRIS2 & Windows SMTC media keys, system tray controls, single-instance window management, custom or native titlebar toggle, and clean XDG directory paths.

## Download

Grab the latest release from the [Releases](https://github.com/endrico-fn/musick/releases) page:

- **Linux (Universal / Arch / NixOS / any distro):** `musick_*_amd64.AppImage`
  ```bash
  chmod +x musick_*_amd64.AppImage
  ./musick_*_amd64.AppImage
  ```
- **Debian / Ubuntu:** `sudo apt install ./musick_*_amd64.deb`
- **Fedora / openSUSE / RHEL:** `sudo dnf install ./musick-*.x86_64.rpm`
- **Windows (x64):** Run `musick_*_x64-setup.exe`

*(Linux `.deb`/`.rpm` and Windows NSIS installers automatically add `musick` to your application menu with its icon. For AppImage menu integration on Linux, tools like Gear Lever or AppImageLauncher work out of the box.)*

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Space` | Play / Pause |
| `Ctrl+K` or `/` | Focus search bar |
| `Ctrl+L` | Toggle lyrics panel |
| `Ctrl+J` | Toggle queue panel |
| `Ctrl+,` | Open settings |
| `Alt+Left` / `Alt+Right` | Navigate back / forward |

## Local Development

```bash
pnpm install
pnpm dev          # Frontend UI preview (http://localhost:1420)
pnpm tauri dev    # Full desktop app
```

## License

[MIT](LICENSE)
