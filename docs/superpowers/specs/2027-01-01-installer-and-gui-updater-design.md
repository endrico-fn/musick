# Professional Install Scripts & In-GUI Auto-Updater Design

**Date:** 2027-01-01  
**Project:** `musick` (`endrico-fn/musick`)  
**Status:** Draft — awaiting approval

## Intent & Why

Users currently have to browse GitHub Releases manually, identify the right asset for their OS/distro, and (on Linux AppImage) manually `chmod +x` and configure third-party helpers like Gear Lever or AppImageLauncher just to get `musick` into their application menu. Once installed, `musick` also has no awareness of newer releases.

This design solves both problems as one cohesive distribution system:
1. **One-line install scripts** (`install.sh` for Linux, `install.ps1` for Windows) that verify checksums and register `musick` cleanly into the user's application launcher / Start Menu with zero `sudo` on Linux.
2. **Modern, calm in-GUI signed auto-updates** backed by `tauri-plugin-updater` (with graceful read-only notification fallback for `.deb`/`.rpm` Linux installs) that match `musick`'s utilitarian obsidian minimal UI and never interrupt listening.

## Goals, Non-Goals, and Anti-Goals

### Goals
- **Linux one-line installer (`install.sh`):** Zero-`sudo` user-space installer deploying the `.AppImage` to `${XDG_DATA_HOME:-$HOME/.local/share}/musick/app/musick.AppImage`, CLI symlink at `${MUSICK_BIN_DIR:-$HOME/.local/bin}/musick`, FreeDesktop `.desktop` launcher with absolute quoted `Exec` path, hicolor SVG + 256×256 PNG icons, desktop/icon cache refresh, strict SHA-256 verification, and `--update`, `--version <tag>`, `--uninstall`, and `--uninstall --purge [--yes]` flags.
- **Windows one-line installer (`install.ps1`):** PowerShell 5.1+/7+ installer for Windows x64 fetching `*_x64-setup.exe`, verifying SHA-256, and running NSIS silently (`/S`) for `currentUser` (no UAC needed, adds Start Menu shortcut + Uninstall entry), with `-Version`, `-Interactive`, and `-Uninstall` parameters.
- **Immediate compatibility with existing & future releases:** Both install scripts verify checksums via `SHA256SUMS.txt` on `v0.3.0+` releases and fall back to the GitHub Releases API `asset.digest` (`sha256:...`) field for existing releases like `v0.2.0`.
- **Rust-owned signed 1-click GUI auto-updater:** Silent background version checks on startup (8s delay) and every 6 hours, user-initiated download with live progress bar and cryptographic minisign verification, and deferred install/restart (`shutdown_cleanly()` + `update.install(bytes)` + Linux `app.restart()`) so playback continues during downloads and queue/position/SQLite WAL persist safely across updates on both Linux and Windows.
- **Graceful read-only fallback:** Linux `.deb`/`.rpm` installs (without `APPIMAGE` env var) and unsigned dev/local builds without a configured `pubkey` still check GitHub Releases via the existing cookie-less `NetClient` and display release notes + "Open Release Page" instead of attempting a broken in-place overwrite.
- **Consistent release notes across install modes *(our call)*:** Because `.github/workflows/release.yml` uses `releaseDraft: true` with a static boilerplate `releaseBody` (which the maintainer edits on GitHub before publishing, while `tauri-action` bakes the static text into `latest.json`), `SelfUpdate` mode performs a best-effort cookie-less GET to `https://api.github.com/repos/endrico-fn/musick/releases/tags/v{version}` once a newer version is found to populate `UpdateInfo.notes` (falling back cleanly to `latest.json`'s `body` if offline or rate-limited).
- **Modern, non-intrusive GUI surfaces:**
  - Sidebar footer update pill (and collapsed emerald dot icon) above Settings.
  - One-time non-blocking toast on first discovery of a new unskipped version per session.
  - Update Details Dialog (current → target version, release date, scrollable release notes, download progress bar, Skip version / Later / Download & Update / Restart to Update / Retry / Open Release Page).
  - "Updates & About" card in Settings (`SettingsPage.tsx`) showing version, install mode, automatic-check toggle, last-checked status, and manual *Check for Updates* button.
- **Signed release & checksums pipeline:** Update `.github/workflows/release.yml` to build signed Tauri updater artifacts (`latest.json` + `.sig`) when `TAURI_SIGNING_PRIVATE_KEY` is configured and publish `SHA256SUMS.txt` for all release installers.
- **Documentation:** Update `README.md` with Linux/Windows one-line install commands and maintainer signing-key setup instructions.

### Non-Goals
- macOS installers or updater builds (`musick` targets Linux and Windows).
- In-GUI privilege escalation (`pkexec`/`sudo`) to auto-update system `.deb`/`.rpm` packages.
- Custom update servers or CDNs outside GitHub Releases.
- Pre-release / beta update channels in v1 (stable GitHub Releases only).
- Silent background downloading of 65–180 MB update payloads without user confirmation.
- ARM64 builds (the current release matrix builds `x86_64`/`amd64` only).

### Anti-Goals
- Auto-opening a blocking modal dialog or interrupting audio playback when an update is detected.
- Rendering update chrome while Cinema Focus mode (`playerOpen && focusMode`) is active.
- Deleting user library (`library.sqlite3`), offline `downloads/`, `config.toml`, or `session.json` during `--update` or plain `--uninstall`.
- Attempting to overwrite `/usr/bin/musick` when running as `.deb`/`.rpm`.
- Violating `scripts/check-boundaries.mjs` (300 LOC file limit, centralized `@theme` tokens) or Rust workspace lints (`unsafe_code = "deny"`, `unwrap_used = "deny"`, `clippy::all = "deny"`).
- Breaking `pnpm check:frontend`, `pnpm dev`, `cargo clippy`, `cargo test`, or local unsigned `tauri build` before `TAURI_SIGNING_PRIVATE_KEY` / `pubkey` is configured.

## Constraints
- **Architecture & Boundaries:** All `.rs`, `.ts`, `.tsx` files under `crates/`, `src-tauri/src/`, and `src/` must stay ≤ 300 lines (`scripts/check-boundaries.mjs`). Because `src/api/types.ts` (291 LOC), `src/api/dev-mock.ts` (294 LOC), and `src/pages/SettingsPage.tsx` (288 LOC) are near the limit, new updater types, dev mocks, and settings UI must live in dedicated modules (`src/api/updater-types.ts`, `src/api/dev-mock-updater.ts`, `src/components/settings/UpdatesSettingsCard.tsx`).
- **Design System:** Pure achromatic obsidian tokens in `src/styles/tokens.css` only — no hardcoded hex colors, no arbitrary font sizes (`text-[...px]`), no inline `fontSize`. Existing app UI copy and `README.md` are in English; new updater UI copy and installer CLI output remain in crisp English *(our call)*.
- **Security & Privacy:** Strictly cookie-less network requests. Least-privilege capabilities in `src-tauri/capabilities/default.json`: do NOT grant webview `updater:*` or `process:*` permissions; only add `https://github.com/endrico-fn/musick/*` to `opener:allow-open-url`.
- **Zero new npm dependencies:** Updater runs in Rust and communicates over existing Tauri `invoke` commands + `musick://update-state` event.
- **Signing key bootstrap *(our call)*:** `tauri-plugin-updater` uses a minisign keypair (`pnpm tauri signer generate`). Base `tauri.conf.json` ships with `"pubkey": ""` and without `bundle.createUpdaterArtifacts: true` until the maintainer commits their public key and sets `TAURI_SIGNING_PRIVATE_KEY` in GitHub Secrets; `src-tauri/tauri.release.conf.json` enables `createUpdaterArtifacts: true` only during signed release builds. Local builds and CI pass cleanly before and after key configuration.

## Approaches Considered

1. **Approach A — Rust-owned Updater Service (`tauri-plugin-updater` in Rust + custom Tauri commands/events) [CHOSEN]:**
   - Keeps all update networking, install-mode detection (`APPIMAGE` vs `.deb`/`.rpm` vs Windows NSIS), cryptographic verification, two-phase download/install, and `shutdown_cleanly()` strictly inside Rust (`src-tauri/src/updater/`).
   - Matches `musick`'s existing architecture (`api` commands + `dev-mock.ts` + `tauri-events.ts`), keeps capabilities least-privilege, requires zero new npm packages, and guarantees identical non-disruptive download→restart behavior on Linux and Windows.
2. **Approach B — Frontend-driven Tauri JS Plugins (`@tauri-apps/plugin-updater` + `@tauri-apps/plugin-process`):**
   - Trades slightly less Rust code for 2 new npm dependencies, wider webview capability permissions, split logic across JS and Rust (still needing Rust commands for Linux AppImage detection, `.deb`/`.rpm` fallback, and `shutdown_cleanly()`), and harder dev-mock/Vitest coverage.
3. **Approach C — Custom Rust Updater (without `tauri-plugin-updater`, SHA-256 only):**
   - Avoids managing a minisign keypair, but sacrifices offline cryptographic signature verification and requires hand-maintaining Windows NSIS upgrade and atomic AppImage replacement edge cases.

Approach A was selected by the user.

## Detailed Design

### Part 1: Install Scripts (`install.sh` & `install.ps1`)

#### 1.1 Linux Installer (`/install.sh`)
- **Invocation:**
  - `curl -fsSL https://raw.githubusercontent.com/endrico-fn/musick/main/install.sh | sh`
  - Parameterized: `curl -fsSL ... | sh -s -- --version v0.3.0`, `--update`, `--uninstall`, `--uninstall --purge [--yes]`, `--help`.
- **Implementation:** Strict POSIX `sh` (`#!/usr/bin/env sh`, `set -eu`), zero `sudo`, clean terminal output (ANSI color disabled when stdout is not a TTY or `NO_COLOR` is set).
- **Minimal runtime dependencies *(our call)*:** Requires only `curl` or `wget`, `sha256sum` or `shasum`, and standard POSIX utilities (`sh`, `awk`, `sed`, `grep`, `uname`, `chmod`, `mv`, `rm`, `ln`, `mkdir`). Uses `jq` or `python3` for GitHub API JSON parsing if present, with a clean POSIX `awk` fallback so fresh minimal distros work out of the box.
- **Paths (respecting XDG & overrides) *(our call)*:**
  - `DATA_HOME="${MUSICK_DATA_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}}"`
  - `BIN_DIR="${MUSICK_BIN_DIR:-$HOME/.local/bin}"`
  - AppImage destination: `$DATA_HOME/musick/app/musick.AppImage` (kept in an `app/` subdirectory separate from `$DATA_HOME/musick/library.sqlite3`, `downloads/`, and `bin/`).
  - CLI symlink: `$BIN_DIR/musick -> $DATA_HOME/musick/app/musick.AppImage`.
  - Desktop entry: `$DATA_HOME/applications/musick.desktop` — mirrors `src-tauri/linux/musick.desktop` metadata (`Name=musick`, `GenericName=Music Streaming Client`, `Comment=...`, `Icon=musick`, `Categories=AudioVideo;Audio;Music;Player;`, `StartupWMClass=musick`, `Keywords=...`) with an **absolute quoted `Exec` line** (`Exec="<path-to-musick.AppImage>" %U`) so desktop launchers that do not include `~/.local/bin` in `$PATH` still launch `musick`.
  - Icons: `$DATA_HOME/icons/hicolor/scalable/apps/musick.svg` and `$DATA_HOME/icons/hicolor/256x256/apps/musick.png` fetched from the release tag (`https://raw.githubusercontent.com/endrico-fn/musick/<tag>/src-tauri/icons/icon.svg` and `128x128@2x.png`; best-effort so icon fetch failure warns without aborting app installation).
- **Preflight & Safety:**
  - Verifies `uname -s = Linux` and `uname -m = x86_64` (exits with clear error otherwise).
  - Checks for FUSE2 (`libfuse.so.2`) via `ldconfig -p` and standard lib paths. If missing, completes installation and prints a distro-specific hint (Ubuntu 24.04+ `libfuse2t64`, Debian `libfuse2`, Fedora `fuse-libs`, Arch `fuse2`) plus the `APPIMAGE_EXTRACT_AND_RUN=1` workaround.
  - Downloads AppImage to a temp file inside `$DATA_HOME/musick/app/` (same filesystem for atomic `mv -f` even if `musick` is running), verifies SHA-256 against `SHA256SUMS.txt` (falling back to GitHub Releases API `asset.digest` `"sha256:..."` for older releases like `v0.2.0`), aborts if no checksum can be verified or on mismatch, `chmod 0755`, then atomically moves into place. Cleans up temp files via `trap`.
  - Refreshes desktop and icon caches best-effort (`update-desktop-database`, `gtk-update-icon-cache`).
  - Checks if `$BIN_DIR` is in `$PATH` and prints a short tip for CLI use while confirming the app menu launcher works immediately.
- **Uninstall:**
  - `--uninstall` removes only `$DATA_HOME/musick/app/musick.AppImage` (and `app/` if empty), `$BIN_DIR/musick` (only if symlink/file points to the installed AppImage), `$DATA_HOME/applications/musick.desktop`, and the two installed icon files; refreshes caches; preserves library, config, downloads, cache, and state, and prints their paths.
  - `--uninstall --purge` additionally removes `$DATA_HOME/musick`, `${XDG_CONFIG_HOME:-$HOME/.config}/musick`, `${XDG_CACHE_HOME:-$HOME/.cache}/musick`, and `${XDG_STATE_HOME:-$HOME/.local/state}/musick` after confirmation (or immediately with `--yes`).

#### 1.2 Windows Installer (`/install.ps1`)
- **Invocation:**
  - `irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1 | iex`
  - Parameterized: `& ([scriptblock]::Create((irm ...))) -Version v0.3.0`, `-Interactive`, `-Uninstall`.
- **Implementation:** Compatible with Windows PowerShell 5.1 and PowerShell 7+, `Set-StrictMode -Version Latest`, `$ErrorActionPreference = 'Stop'`, TLS 1.2 enforced.
- **Preflight & Safety:**
  - Verifies 64-bit x64 Windows (`AMD64`).
  - Queries GitHub Releases API (`User-Agent: musick-installer`), locates `*_x64-setup.exe`.
  - Resolves expected SHA-256 from `SHA256SUMS.txt` (fallback to GitHub API `asset.digest`), downloads installer to a unique `$env:TEMP` folder, verifies with `Get-FileHash -Algorithm SHA256`, aborts on mismatch.
  - Executes `Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru` (omitting `/S` when `-Interactive` is set), verifies exit code `0`, removes temp folder in `finally`, and confirms `musick` is installed and available in Start Menu.
  - `-Uninstall` locates `musick`'s NSIS `UninstallString` under `HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*` and runs it silently (`/S`) or interactively (`-Interactive`).

### Part 2: In-GUI Auto-Updater & Release Pipeline

#### 2.1 Configuration & Persistence
- `crates/musick-core/src/storage/config.rs` (`AppConfig`, preserving `#[serde(default)]`):
  - `pub auto_check_updates: bool` (default: `true`)
  - `pub skipped_update_version: Option<String>` (default: `None`)
- `src-tauri/tauri.conf.json`:
  - Add `plugins.updater`:
    ```json
    "plugins": {
      "updater": {
        "pubkey": "",
        "endpoints": [
          "https://github.com/endrico-fn/musick/releases/latest/download/latest.json"
        ],
        "windows": {
          "installMode": "passive"
        }
      }
    }
    ```
  - Base `bundle.createUpdaterArtifacts` remains unset/false so unsigned local builds succeed.
- `src-tauri/tauri.release.conf.json`:
  - `{ "bundle": { "createUpdaterArtifacts": true } }` passed only in `release.yml` when signing is active.
- `src-tauri/capabilities/default.json`:
  - Add `{ "url": "https://github.com/endrico-fn/musick/*" }` to `opener:allow-open-url`.
- `Cargo.toml` & `src-tauri/Cargo.toml`:
  - Add `tauri-plugin-updater = "2"` and `semver = "1"` (already present in `Cargo.lock`).

#### 2.2 Rust Updater Service (`src-tauri/src/updater/` + `src-tauri/src/commands/updater.rs`)
- **Types (mirrored in `src/api/updater-types.ts`):**
  - `UpdateInstallMode`: `"self_update" | "package_manager" | "manual"`
  - `UpdateInfo`: `{ current_version, version, pub_date: Option<String>, notes: String, release_url: String }`
  - `UpdateStatus` (tagged `kind`): `idle`, `checking`, `up_to_date { checked_at }`, `available { info }`, `downloading { info, downloaded_bytes, total_bytes, progress_pct }`, `ready_to_install { info }`, `installing { info }`, `error { message, info }`
  - `UpdateSnapshot`: `{ current_version, install_mode, status, last_checked_at }`
  - Event: `musick://update-state` emitting `UpdateSnapshot`.
- **Install Mode Detection:**
  - Checks whether configured updater `pubkey` (from `app.config().plugins.0.get("updater")` → `"pubkey"`) is non-empty.
  - On Linux:
    - `APPIMAGE` env var non-empty → `SelfUpdate` if `pubkey` non-empty and `!cfg!(debug_assertions)`, else `Manual`.
    - `APPIMAGE` absent → `PackageManager` if `!cfg!(debug_assertions)` or executable resides under `/usr/` or `/opt/`, else `Manual`.
  - On Windows:
    - `SelfUpdate` if `pubkey` non-empty and `!cfg!(debug_assertions)`, else `Manual`.
  - Dev builds (`cfg!(debug_assertions)`) always use `Manual` read-only mode so `pnpm tauri dev` never attempts to overwrite itself.
- **Check Flow (`check_for_updates(manual: bool)`):**
  - Deduplicates concurrent checks and never clobbers an active `downloading`, `ready_to_install`, or `installing` state (returns current snapshot immediately).
  - In `SelfUpdate` mode: calls `app.updater()?.check().await`. If an update is found, performs a best-effort cookie-less GET via `state.net` to `https://api.github.com/repos/endrico-fn/musick/releases/tags/v{version}` (short timeout) to enrich `notes` with the published GitHub release body, falling back to `update.body` from `latest.json` if empty/unavailable.
  - In `PackageManager` / `Manual` mode: queries `https://api.github.com/repos/endrico-fn/musick/releases/latest` via cookie-less `state.net` with `Accept: application/vnd.github+json` and `User-Agent: musick/<version>`, parses `tag_name`, compares with `semver::Version` against `env!("CARGO_PKG_VERSION")`, ignoring drafts and prereleases.
  - Skip handling:
    - If `!manual` and `config.skipped_update_version.as_deref() == Some(info.version.as_str())` → suppress silently (status `up_to_date { checked_at }`).
    - If `manual` → surface `available { info }` even if previously skipped so the user can reconsider.
  - Error handling:
    - If `!manual` → `tracing::warn!` and restore previous non-checking state (`idle` or previous `up_to_date`) silently without error UI.
    - If `manual` → transition to `error { message, info: None }`.
- **Two-Phase Download & Install:**
  - `download_update()`: only valid in `SelfUpdate` mode with a stored `PendingUpdate`. Transitions to `downloading`, streams throttled progress events (≥ 2% delta or ≥ 150ms), runs `update.download(...)` (which verifies the minisign signature automatically), stores verified `Vec<u8>`, transitions to `ready_to_install { info }`. On error, transitions to `error { message, info: Some(info) }` while preserving `PendingUpdate.update` so **Retry** works without re-checking.
  - `install_update_and_restart()`: only valid when verified bytes are ready. Transitions to `installing { info }`, emits event, calls `state.shutdown_cleanly()`, then `update.install(bytes)`. On Linux, calls `app.restart()` after `install` succeeds. On Windows, the NSIS `passive` installer runs and exits the app cleanly. If `install` returns an error, transitions to `error { message, info: Some(info) }`.
- **Skip Flow (`skip_update_version(version)`):**
  - Persists `skipped_update_version = Some(version)` in `AppConfig` (`config.toml`), clears pending update/bytes, transitions to `idle`, emits event.
- **Background Scheduler (in `src-tauri/src/lib.rs` setup):**
  - Spawns an async task: sleeps 8 seconds → if `config.auto_check_updates`, runs `check_for_updates(false)` → loops every 6 hours checking `config.auto_check_updates`.
- **Tauri Commands:** `get_update_snapshot`, `check_for_updates`, `download_update`, `install_update_and_restart`, `skip_update_version`.

#### 2.3 Frontend Store & UI Components
- **Types & Dev Mock:**
  - `src/api/updater-types.ts` (imported by `src/api/commands.ts` & `src/stores/updater.ts`).
  - `src/api/dev-mock-updater.ts` delegated from `src/api/dev-mock.ts` so `pnpm dev` can preview and test updater states cleanly.
- **Store (`src/stores/updater.ts`):**
  - Hydrates on app startup (`App.tsx`) alongside settings/library/downloads/playback; subscribes to `musick://update-state` in `src/app/tauri-events.ts`.
  - Fires a single non-blocking toast (`useUiStore.getState().pushToast(...)`) on the first transition to `available` for an un-toasted version in the current session (when `dialogOpen` is false).
- **Sidebar Update Pill (`src/components/updater/SidebarUpdatePill.tsx`):**
  - Rendered right above the Settings anchor in `Sidebar.tsx` when status is `available`, `downloading`, `ready_to_install`, `installing`, or `error` (with `info`).
  - Expanded: compact obsidian surface card (`bg-bg-elevated border border-border-strong rounded-md`) with `bg-live` indicator dot (or slim inline progress bar during download) and version/status label; click opens `UpdateDialog`.
  - Collapsed (`w-16`): centered icon button with live dot badge and Radix Tooltip.
  - Hidden in Cinema Focus mode automatically along with `Sidebar`.
- **Update Details Dialog (`src/components/updater/UpdateDialog.tsx`):**
  - Mounted once in `AppShell.tsx` beside `PlaylistDialogs`, using existing Radix `Dialog`/`DialogContent`.
  - Displays current → target version in `font-mono text-meta`, published date, scrollable release notes (plain text with clean line breaks/paragraphs — no raw HTML injection), progress bar (`%` + bytes) when downloading, and contextual footer buttons:
    - `available` + `self_update`: `Skip version`, `Later`, `Download & Update`
    - `available` + `package_manager`/`manual`: short install-mode hint + `Skip version`, `Later`, `Open Release Page`
    - `downloading`: `Hide` (download continues in background)
    - `ready_to_install`: `Later`, `Restart to Update`
    - `installing`: disabled spinner `Restarting…`
    - `error`: `Open Release Page`, `Retry`
- **Settings "Updates & About" Card (`src/components/settings/UpdatesSettingsCard.tsx`):**
  - Mounted in `SettingsPage.tsx` above `ShortcutsCard` using existing `SettingsCard` & `SettingsToggleRow`.
  - Displays `musick v{currentVersion}`, install-mode badge, automatic-check toggle (`config.auto_check_updates`), status text / last checked timestamp, primary button (*Check for Updates* / *View Update* / *Restart to Update*), and external link to GitHub Releases.

#### 2.4 Release Pipeline (`.github/workflows/release.yml`)
- Pass `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets into the `Build Tauri bundles` step.
- Pre-build guard step: inspect `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`:
  - If `pubkey` is non-empty and `TAURI_SIGNING_PRIVATE_KEY` is empty → fail the release job immediately with clear instructions.
  - If `TAURI_SIGNING_PRIVATE_KEY` is non-empty → append `--config src-tauri/tauri.release.conf.json` to `tauri-action` `args` and set `includeUpdaterJson: true` so `.sig` files and merged `latest.json` are uploaded to the draft release.
  - If both are empty → log warning and build normal unsigned bundles.
- Add `checksums` job (`needs: build`, `runs-on: ubuntu-22.04`) that downloads the release installer assets from the draft release via `gh release download` (handling draft release lookup by tag via `gh`), computes `SHA256SUMS.txt` (`sha256sum`), and uploads `SHA256SUMS.txt` via `gh release upload --clobber`.

## What's Left to the Builder
- Exact file splitting inside `src-tauri/src/updater/` and `src/components/updater/` to keep every file well under the 300-line boundary limit.
- Exact English microcopy phrasing for status labels, tooltips, and CLI progress lines (consistent with existing `musick` UI).
- Exact unit/integration test cases covering semver parsing, install-mode detection, state transitions, frontend store behavior, and shell script syntax/mocked checks.
