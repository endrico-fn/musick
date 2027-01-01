# musick

A quiet, fast desktop music player for Linux and Windows.

No account walls, no cookies, no algorithmic clutter, no forced loudness DSP. Just pure audio via `libmpv`, synced & kinetic lyrics with on-the-fly translation, instant search, and a local SQLite library that stays yours.

## What makes it different

- **Pure audio path** — plays streams untouched through `libmpv` (PipeWire/Pulse/ALSA on Linux, WASAPI on Windows) with gapless playback and background prefetch.
- **Zero cookies, zero sign-in** — browse charts, albums, artists, playlists, and radio mixes straight out of the box.
- **Lyrics built for listening** — switch between scrollable script lyrics (with word-level highlights) and tempo-driven kinetic typography, plus inline translation across languages.
- **Local-first library** — likes, playlists, saved albums, followed artists, and history live in local SQLite with portable JSON and M3U8 import/export.
- **Obsidian minimal UI** — neutral dark canvas, keyboard-first controls, low memory footprint.

## Quick Install

### Linux (Universal, zero `sudo`)

Installs the AppImage to `~/.local/share/musick/app/`, links `~/.local/bin/musick`, adds app menu integration with icons, verifies SHA-256, and supports 1-click GUI auto-updates (on signed releases):

```sh
curl -fsSL https://raw.githubusercontent.com/endrico-fn/musick/main/install.sh | sh
```

To uninstall (preserves your library, downloads, and settings):

```sh
curl -fsSL https://raw.githubusercontent.com/endrico-fn/musick/main/install.sh | sh -s -- --uninstall
```

Pass `--purge` alongside `--uninstall` to also remove local data, config, cache, and state directories.

### Windows (PowerShell)

Installs the x64 NSIS build for the current user (no elevation required) after SHA-256 verification:

```powershell
irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1 | iex
```

To uninstall:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1))) -Uninstall
```

### Manual Downloads

Grab the latest release and `SHA256SUMS.txt` from [Releases](https://github.com/endrico-fn/musick/releases):

- **Linux (Arch / NixOS / any distro):** `musick_*_amd64.AppImage`
  ```sh
  chmod +x musick_*_amd64.AppImage
  ./musick_*_amd64.AppImage
  ```
- **Debian / Ubuntu:** `sudo apt install ./musick_*_amd64.deb`
- **Fedora / openSUSE / RHEL:** `sudo dnf install ./musick-*.x86_64.rpm`
- **Windows (x64):** run `musick_*_x64-setup.exe`

*(AppImage and Windows installs support 1-click in-app auto-updates on signed releases. `.deb` and `.rpm` installs receive in-app update notifications linking to the release page.)*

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

### Enabling Signed Auto-Updates (Maintainers)

1. Generate a minisign signing keypair:

   ```sh
   pnpm tauri signer generate -w ~/.tauri/musick.key
   ```

2. Paste the public key from `~/.tauri/musick.key.pub` into `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`.
3. Add the contents of `~/.tauri/musick.key` as `TAURI_SIGNING_PRIVATE_KEY` in GitHub Repository Secrets (**Settings → Secrets and variables → Actions**). If you set a key password, also add it as `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Tagged `v*` releases will then build with `src-tauri/tauri.release.conf.json` to attach `.sig` signatures and `latest.json` alongside `SHA256SUMS.txt`.

## License

[MIT](LICENSE)
