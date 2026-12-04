# musick

A quiet, fast desktop music player for Linux and Windows.

No account walls, no cookies, no algorithmic clutter, no forced loudness DSP. Just pure audio via `libmpv`, synced & kinetic lyrics with on-the-fly translation, instant search, and a local SQLite library that stays yours.

## What makes it different

- **Pure audio path** — plays streams untouched through `libmpv` (PipeWire/Pulse/ALSA on Linux, WASAPI on Windows) with gapless playback and background prefetch.
- **Zero cookies, zero sign-in** — browse charts, albums, artists, playlists, and radio mixes straight out of the box.
- **Lyrics built for listening** — switch between scrollable script lyrics (with word-level highlights) and tempo-driven kinetic typography, plus inline translation across languages.
- **Local-first library** — likes, playlists, saved albums, followed artists, and history live in local SQLite with portable JSON and M3U8 import/export.
- **Obsidian minimal UI** — neutral dark canvas, keyboard-first controls, low memory footprint.

## Download

Grab the latest build from [Releases](https://github.com/endrico-fn/musick/releases):

- **Linux (Arch / NixOS / any distro):** `musick_*_amd64.AppImage`
  ```bash
  chmod +x musick_*_amd64.AppImage
  ./musick_*_amd64.AppImage
  ```
- **Debian / Ubuntu:** `sudo apt install ./musick_*_amd64.deb`
- **Fedora / openSUSE / RHEL:** `sudo dnf install ./musick-*.x86_64.rpm`
- **Windows (x64):** run `musick_*_x64-setup.exe`

*(On Linux, `.deb`/`.rpm` add `musick` to your app menu automatically. For AppImage integration, Gear Lever or AppImageLauncher work out of the box.)*

## Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `Left` / `Right` | Seek ±5 seconds |
| `Shift+Left` / `Shift+Right` | Previous / Next track |
| `Up` / `Down` | Volume ±5% |
| `M` / `S` / `R` | Mute / Shuffle / Cycle repeat |
| `Ctrl+K` or `/` | Focus search |
| `Ctrl+L` | Toggle Now Playing & lyrics |
| `Ctrl+J` | Toggle queue sheet |
| `Ctrl+B` | Toggle sidebar |
| `F` | Cinema Focus mode (on Now Playing) |
| `[` / `]` | Nudge lyrics sync offset ±100ms |
| `Ctrl+,` | Open settings |
| `Alt+Left` / `Alt+Right` | Navigate back / forward |

## Running Locally

Requires Node 22+, `pnpm`, Rust toolchain, and `libmpv` (plus WebKitGTK 4.1 on Linux).

```bash
pnpm install
pnpm dev       # UI preview at http://localhost:1420
pnpm tauri dev # Full desktop app
```

Checks:

```bash
pnpm check:frontend
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

## License

[MIT](LICENSE)
