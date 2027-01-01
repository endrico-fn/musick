# Professional Install Scripts & In-GUI Auto-Updater Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver zero-`sudo` Linux (`install.sh`) and Windows (`install.ps1`) one-line installers with app-menu integration and SHA-256 verification, paired with a Rust-owned signed 1-click in-GUI auto-updater (`tauri-plugin-updater`) and release pipeline for `musick`.

**Architecture:** All update networking, install-mode detection (`self_update` for Linux AppImage & Windows NSIS, `package_manager` for Linux `.deb`/`.rpm`, `manual` for dev/unsigned builds), two-phase download→deferred install (`shutdown_cleanly()` + `update.install(bytes)` + Linux `app.restart()`), and best-effort GitHub release-notes enrichment live in Rust (`musick-core` + `src-tauri/src/updater/`). React renders calm obsidian-minimal surfaces (Sidebar pill, Radix Update Dialog, Settings card, one-time discovery toast) over existing Tauri `invoke` + `musick://update-state` IPC with zero new npm dependencies.

**Tech Stack:** Rust (Tauri v2, `tauri-plugin-updater`, `semver`, `chrono`, `reqwest`), React 19 + TypeScript + Zustand + Radix UI + Tailwind v4, POSIX `sh`, Windows PowerShell 5.1+/7+, GitHub Actions (`tauri-apps/tauri-action@v0`, `gh`).

**Spec:** `docs/superpowers/specs/2027-01-01-installer-and-gui-updater-design.md`

## Global Constraints

- All `.rs`, `.ts`, `.tsx` files under `crates/`, `src-tauri/src/`, and `src/` must stay `<= 300` lines (`pnpm check:boundaries`). Never push `src/api/types.ts` (291 LOC), `src/api/dev-mock.ts` (294 LOC), or `src/pages/SettingsPage.tsx` (288 LOC) past 300 lines.
- Pure achromatic obsidian tokens from `src/styles/tokens.css` only — zero hardcoded hex colors, zero `text-[...px]` arbitrary sizes, zero inline `fontSize`.
- Biome rules (`biome.json`): `noNonNullAssertion`, `useConst`, `useImportType`, `noExplicitAny`, `noUnusedImports`, `noUnusedVariables`.
- Rust workspace lints (`Cargo.toml`): `unsafe_code = "deny"`, `unused_must_use = "deny"`, `unwrap_used = "deny"`, `clippy::all = "deny"`, `clippy::pedantic = "warn"`.
- Security & privacy: strictly cookie-less network requests; least-privilege `src-tauri/capabilities/default.json` (do NOT add `updater:*` or `process:*` permissions; only add `https://github.com/endrico-fn/musick/*` to `opener:allow-open-url`); zero new npm dependencies.
- All UI copy and installer CLI output stay in crisp English matching existing `musick` UI and `README.md`.
- Local builds, `pnpm dev`, `pnpm check:frontend`, `cargo clippy`, and `cargo test` must pass cleanly when `plugins.updater.pubkey` is `""` and `TAURI_SIGNING_PRIVATE_KEY` is unset.
- Vitest runs in `environment: "node"` (`vitest.config.ts`) — mock/stub `useUiStore.pushToast` in store tests so `window.setTimeout` is never called in Node.
- Linux dev environment prerequisite for compiling `src-tauri`: if `pkg-config` reports missing `webkit2gtk-4.1`, install `sudo apt-get update && sudo apt-get install -y --no-install-recommends libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev libdbus-1-dev` (matching `.github/workflows/ci.yml`).

## Review Focus

- **Linux `.deb`/`.rpm` misclassified as `self_update`:** A system-installed binary without `APPIMAGE` must resolve to `package_manager` (never `self_update`) and reject `download_update`, preventing permission errors or overwriting `/usr/bin/musick`. (Pinned in Task 2)
- **Corrupted download or pre-`SHA256SUMS.txt` release (`v0.2.0`):** `install.sh` must abort on SHA-256 mismatch without replacing an existing AppImage or leaving temp files, and must fall back to GitHub API `asset.digest` when `SHA256SUMS.txt` is absent. (Pinned in Task 5)
- **Uninstall data safety & spaces in `HOME`/`DATA_HOME`:** `install.sh --uninstall` must preserve `$XDG_DATA_HOME/musick/library.sqlite3`, `downloads/`, and `config.toml`, and the generated `.desktop` `Exec` line must quote absolute paths containing spaces. (Pinned in Task 5)
- **Offline background checks, prereleases & toast spam:** Background check errors must silently restore prior state without showing error UI; draft/prerelease/equal/older GitHub releases must be ignored; repeated `musick://update-state` events for the same version must emit at most one toast per session. (Pinned in Tasks 1, 2, and 3)
- **Concurrent check/download races:** Triggering a manual or periodic check during `downloading`, `ready_to_install`, or `installing` must return the current snapshot without resetting status or dropping verified update bytes. (Pinned in Task 2)

---

### Task 1: Config Persistence & GitHub Release Version Logic (`musick-core`)

**Files:**
- Modify: `Cargo.toml:36-73`
- Modify: `crates/musick-core/Cargo.toml:12-26`
- Modify: `crates/musick-core/src/storage/config.rs:26-77`
- Modify: `crates/musick-core/src/net/client.rs:152-207`
- Create: `crates/musick-core/src/net/releases.rs`
- Modify: `crates/musick-core/src/net/mod.rs`
- Test: `crates/musick-core/tests/updater_core_tests.rs`

**Interfaces:**
- Consumes: `musick_core::net::NetClient`, `musick_core::storage::{AppConfig, AppPaths}`
- Produces:
  - `AppConfig` fields: `pub auto_check_updates: bool` (default `true`), `pub skipped_update_version: Option<String>` (default `None`, trimmed/normalized in `AppConfig::load` and `normalize_skipped_version(raw: Option<&str>) -> Option<String>`)
  - `NetClient::get_json_with_headers(&self, url: &str, extra_headers: Option<HeaderMap>, cancel: Option<&CancellationToken>) -> Result<Value>`
  - `musick_core::net::releases`:
    - `pub struct ReleaseMetadata { pub version: String, pub pub_date: Option<String>, pub notes: String, pub release_url: String }`
    - `pub fn normalize_version(raw: &str) -> Option<String>`
    - `pub fn is_newer_version(current: &str, candidate: &str) -> bool`
    - `pub fn parse_github_release(payload: &Value, current_version: &str) -> Option<ReleaseMetadata>`
    - `pub fn extract_release_notes(payload: &Value) -> Option<String>`

- [ ] **Step 1: Add workspace dependencies (`semver = "1"`, `tauri-plugin-updater = "2"`)**

In `Cargo.toml` under `[workspace.dependencies]`, add `tauri-plugin-updater = "2"` (under Tauri v2 desktop shell) and `semver = "1"` (under Utilities & logging). In `crates/musick-core/Cargo.toml`, add `semver.workspace = true`.

- [ ] **Step 2: Write failing tests in `crates/musick-core/tests/updater_core_tests.rs`**

```rust
use musick_core::net::releases::{
    extract_release_notes, is_newer_version, normalize_version, parse_github_release,
};
use musick_core::storage::{AppConfig, AppPaths};
use serde_json::json;
use tempfile::tempdir;

#[test]
fn app_config_defaults_and_normalizes_update_fields() {
    let dir = tempdir().expect("tempdir");
    let paths = AppPaths::from_root(dir.path());
    paths.ensure_dirs().expect("dirs");

    let default_cfg = AppConfig::load(&paths);
    assert!(default_cfg.auto_check_updates);
    assert_eq!(default_cfg.skipped_update_version, None);

    std::fs::write(
        paths.config_file(),
        "auto_check_updates = false\nskipped_update_version = \"  v0.3.0  \"\n",
    )
    .expect("write");
    let loaded = AppConfig::load(&paths);
    assert!(!loaded.auto_check_updates);
    assert_eq!(loaded.skipped_update_version.as_deref(), Some("0.3.0"));

    std::fs::write(paths.config_file(), "skipped_update_version = \"   \"\n").expect("write");
    let blank = AppConfig::load(&paths);
    assert_eq!(blank.skipped_update_version, None);
}

#[test]
fn semver_comparison_and_github_release_filtering() {
    assert_eq!(normalize_version("v0.3.0"), Some("0.3.0".to_string()));
    assert_eq!(normalize_version("not-a-version"), None);
    assert!(is_newer_version("0.2.0", "v0.3.0"));
    assert!(!is_newer_version("0.2.0", "0.2.0"));
    assert!(!is_newer_version("0.2.0", "0.1.9"));
    assert!(!is_newer_version("0.2.0", "v0.3.0-rc.1"));

    let draft = json!({ "tag_name": "v0.4.0", "draft": true, "prerelease": false });
    assert!(parse_github_release(&draft, "0.2.0").is_none());

    let pre = json!({ "tag_name": "v0.4.0-beta.1", "draft": false, "prerelease": true });
    assert!(parse_github_release(&pre, "0.2.0").is_none());

    let stable = json!({
        "tag_name": "v0.3.0",
        "draft": false,
        "prerelease": false,
        "published_at": "2027-01-01T12:00:00Z",
        "body": "### Highlights\n- Added auto-updater",
        "html_url": "https://github.com/endrico-fn/musick/releases/tag/v0.3.0"
    });
    let parsed = parse_github_release(&stable, "0.2.0");
    assert!(parsed.is_some());
    if let Some(meta) = parsed {
        assert_eq!(meta.version, "0.3.0");
        assert_eq!(meta.pub_date.as_deref(), Some("2027-01-01T12:00:00Z"));
        assert!(meta.notes.contains("Added auto-updater"));
        assert_eq!(
            meta.release_url,
            "https://github.com/endrico-fn/musick/releases/tag/v0.3.0"
        );
    }
    assert_eq!(
        extract_release_notes(&stable).as_deref(),
        Some("### Highlights\n- Added auto-updater")
    );
    assert_eq!(extract_release_notes(&json!({ "body": "   " })), None);
}
```
*(Note: use `let Some(dir) = tempdir().ok() else { panic!(...) }` or `assert!` pattern matching `core_tests.rs` so `clippy::unwrap_used` and `expect_used` stay clean!)*

- [ ] **Step 3: Run test to verify it fails**

Run: `cargo test -p musick-core --test updater_core_tests`
Expected: FAIL to compile (`releases` module and `auto_check_updates` field not defined).

- [ ] **Step 4: Implement `AppConfig` fields, `NetClient::get_json_with_headers`, and `crates/musick-core/src/net/releases.rs`**

- In `crates/musick-core/src/storage/config.rs`:
  - Add `pub fn normalize_skipped_version(raw: Option<&str>) -> Option<String>` that trims whitespace, strips a leading `'v'`/`'V'`, and returns `None` if empty.
  - Add `pub auto_check_updates: bool` (default `true`) and `pub skipped_update_version: Option<String>` (default `None`) to `AppConfig`, normalizing `skipped_update_version` inside `AppConfig::load`.
- In `crates/musick-core/src/net/client.rs`:
  - Refactor `get_json_with_cancel` to delegate to `pub async fn get_json_with_headers(&self, url: &str, extra_headers: Option<HeaderMap>, cancel: Option<&CancellationToken>) -> Result<Value>` (keep total file LOC `<= 275`).
- Create `crates/musick-core/src/net/releases.rs` and export `pub mod releases;` in `crates/musick-core/src/net/mod.rs`:
  - `normalize_version(raw: &str)` trims, strips optional leading `v`/`V`, validates with `semver::Version::parse`, and returns normalized `ver.to_string()` (rejecting invalid semver).
  - `is_newer_version(current: &str, candidate: &str)` parses both as `semver::Version`, returns `false` if `candidate.pre` is non-empty (stable releases only) or either fails to parse, otherwise `candidate > current`.
  - `parse_github_release(payload, current_version)` rejects `draft == true`, `prerelease == true`, or non-newer versions; builds `ReleaseMetadata` defaulting `release_url` to `https://github.com/endrico-fn/musick/releases/tag/v{version}` if `html_url` is absent.
  - `extract_release_notes(payload)` returns trimmed non-empty `payload["body"]`.

- [ ] **Step 5: Run tests and clippy for `musick-core`**

Run: `cargo test -p musick-core && cargo clippy -p musick-core --all-targets -- -D warnings`
Expected: PASS (all tests green, zero clippy warnings).

- [ ] **Step 6: Commit**

```bash
git add Cargo.toml Cargo.lock crates/musick-core/Cargo.toml crates/musick-core/src/storage/config.rs crates/musick-core/src/net/client.rs crates/musick-core/src/net/releases.rs crates/musick-core/src/net/mod.rs crates/musick-core/tests/updater_core_tests.rs
git commit -m "feat(core): add updater config fields and GitHub release parser"
```

---

### Task 2: Tauri Updater Config, Capabilities & Rust `UpdaterService`

**Files:**
- Modify: `src-tauri/Cargo.toml:20-36`
- Modify: `src-tauri/tauri.conf.json:70-80`
- Create: `src-tauri/tauri.release.conf.json`
- Modify: `src-tauri/capabilities/default.json:21-36`
- Modify: `src-tauri/src/events.rs:7-104`
- Create: `src-tauri/src/updater/mod.rs`
- Create: `src-tauri/src/updater/service.rs`
- Create: `src-tauri/src/commands/updater.rs`
- Modify: `src-tauri/src/commands/mod.rs:1-11`
- Modify: `src-tauri/src/commands/settings.rs:64-80` (normalize `skipped_update_version` on save)
- Modify: `src-tauri/src/state.rs:35-146`
- Modify: `src-tauri/src/lib.rs:1-164`

**Interfaces:**
- Consumes: `musick_core::net::releases::*`, `musick_core::net::NetClient::get_json_with_headers`, `musick_core::storage::config::normalize_skipped_version`, `AppState::shutdown_cleanly`
- Produces:
  - Event: `EVENT_UPDATE_STATE = "musick://update-state"` with payload `UpdateSnapshot`
  - Types in `src-tauri/src/updater/mod.rs`:
    - `UpdateInstallMode` (`SelfUpdate`, `PackageManager`, `Manual` — `#[serde(rename_all = "snake_case")]`)
    - `UpdateInfo { current_version: String, version: String, pub_date: Option<String>, notes: String, release_url: String }`
    - `UpdateStatus` (`#[serde(tag = "kind", rename_all = "snake_case")]`: `Idle`, `Checking`, `UpToDate { checked_at }`, `Available { info }`, `Downloading { info, downloaded_bytes, total_bytes, progress_pct }`, `ReadyToInstall { info }`, `Installing { info }`, `Error { message, info }`)
    - `UpdateSnapshot { current_version: String, install_mode: UpdateInstallMode, status: UpdateStatus, last_checked_at: Option<String> }`
  - Commands in `src-tauri/src/commands/updater.rs`:
    - `get_update_snapshot() -> Result<UpdateSnapshot, String>`
    - `check_for_updates(manual: bool) -> Result<UpdateSnapshot, String>`
    - `download_update() -> Result<(), String>`
    - `install_update_and_restart() -> Result<(), String>`
    - `skip_update_version(version: String) -> Result<(), String>`

- [ ] **Step 1: Verify Linux Tauri dev libraries & update config/manifests**

Ensure `pkg-config --exists webkit2gtk-4.1` succeeds (install `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev libdbus-1-dev` via `sudo apt-get` if absent).
Update:
- `src-tauri/Cargo.toml`: add `chrono.workspace = true` and `tauri-plugin-updater.workspace = true`.
- `src-tauri/tauri.conf.json`: add top-level `"plugins": { "updater": { "pubkey": "", "endpoints": ["https://github.com/endrico-fn/musick/releases/latest/download/latest.json"], "windows": { "installMode": "passive" } } }`. Leave `bundle.createUpdaterArtifacts` unset.
- `src-tauri/tauri.release.conf.json`: `{ "bundle": { "createUpdaterArtifacts": true } }`.
- `src-tauri/capabilities/default.json`: add `{ "url": "https://github.com/endrico-fn/musick/*" }` under `opener:allow-open-url` `allow` list. Do NOT add `updater` or `process` permissions.

- [ ] **Step 2: Create `src-tauri/src/updater/mod.rs` with types, state machine helpers, and failing unit tests**

Define `UpdateInstallMode`, `UpdateInfo`, `UpdateStatus`, `UpdateSnapshot`, `detect_install_mode(is_debug: bool, has_pubkey: bool, has_appimage: bool, exe_path: Option<&Path>, target_os: &str) -> UpdateInstallMode`, `should_block_check(status: &UpdateStatus) -> bool`, `should_emit_progress(prev_pct: u8, next_pct: u8, elapsed_ms: u128) -> bool`, and `UpdaterService`.

Add `#[cfg(test)] mod tests` asserting:
1. `detect_install_mode`:
   - Linux release + `APPIMAGE` + `pubkey` → `SelfUpdate`
   - Linux release + no `APPIMAGE` + `/usr/bin/musick` + `pubkey` → `PackageManager` (Review Focus #1)
   - Linux release + `APPIMAGE` + empty `pubkey` → `Manual`
   - Windows release + `pubkey` → `SelfUpdate`
   - Any platform with `is_debug == true` → `Manual`
2. `should_block_check`: returns `true` for `Checking`, `Downloading`, `ReadyToInstall`, `Installing`; returns `false` for `Idle`, `UpToDate`, `Available`, `Error` (Review Focus #5).
3. `should_emit_progress`: returns `true` when `next_pct >= prev_pct + 2`, `next_pct == 100`, or `elapsed_ms >= 150`; returns `false` for `0 → 1` within `50ms`.
4. `resolve_check_outcome` (pure helper):
   - Background (`manual = false`) + skipped version match → suppresses to `UpToDate` (Review Focus #4).
   - Manual (`manual = true`) + skipped version match → surfaces `Available`.
   - Background (`manual = false`) + error → restores previous non-checking status (`Idle`/`UpToDate`) instead of `Error` (Review Focus #4).
   - Manual (`manual = true`) + error → returns `Error { message, info: None }`.

- [ ] **Step 3: Run tests to verify `updater` module compiles and fails before implementation (or stub `todo!()` first)**

Run: `cargo test -p musick updater::tests`
Expected: FAIL before completing implementation of `detect_install_mode` / `resolve_check_outcome`.

- [ ] **Step 4: Implement `src-tauri/src/updater/mod.rs`, `src-tauri/src/updater/service.rs`, `src-tauri/src/commands/updater.rs`, and wire `events.rs`, `state.rs`, `commands/settings.rs`, and `lib.rs`**

Key pinned implementation details (keep each file `<= 250` LOC):
- `src-tauri/src/updater/mod.rs`:
  - `PendingUpdate { update: tauri_plugin_updater::Update, bytes: Option<Vec<u8>>, info: UpdateInfo }` stored behind `tokio::sync::Mutex` inside `UpdaterService`.
  - `configured_pubkey(app: &AppHandle) -> bool` reads `app.config().plugins.0.get("updater").and_then(|v| v.get("pubkey")).and_then(Value::as_str).is_some_and(|s| !s.trim().is_empty())`.
- `src-tauri/src/updater/service.rs`:
  - `check_for_updates(state: &AppState, app: &AppHandle, manual: bool) -> UpdateSnapshot`:
    - If `should_block_check(&current_status)`, return current snapshot immediately.
    - Save `prev_status`, emit `Checking`.
    - In `SelfUpdate` mode: call `app.updater().map_err(...)?.check().await`. When `Some(update)` is returned, convert `update.date` via `d.unix_timestamp()` → `chrono::DateTime::from_timestamp(ts, 0)` RFC3339 (no extra `time` crate dep), build `release_url = format!("https://github.com/endrico-fn/musick/releases/tag/v{}", update.version)`, and perform a best-effort 5s-timeout cookie-less GET via `state.net.get_json_with_headers` to `https://api.github.com/repos/endrico-fn/musick/releases/tags/v{version}` (`Accept: application/vnd.github+json`, `User-Agent: musick/{current_version}`) using `extract_release_notes` with fallback to `update.body`.
    - In `PackageManager` / `Manual` mode: GET `https://api.github.com/repos/endrico-fn/musick/releases/latest` via `state.net.get_json_with_headers` and parse with `parse_github_release`.
    - Apply `resolve_check_outcome` against `config.skipped_update_version`, store `PendingUpdate` (in `SelfUpdate` mode) or clear it, emit `musick://update-state`, return snapshot.
  - `download_update(state: &AppState, app: &AppHandle) -> Result<(), String>`:
    - Reject with explicit error if `install_mode != SelfUpdate` or no `PendingUpdate` exists (Review Focus #1).
    - Clone `update` and `info` while releasing lock during async network download; emit throttled `Downloading` progress events; on success store verified `Vec<u8>` into `PendingUpdate.bytes` and emit `ReadyToInstall`; on error keep `PendingUpdate.update` and emit `Error { message, info: Some(info) }`.
  - `install_update_and_restart(state: &AppState, app: &AppHandle) -> Result<(), String>`:
    - Take verified `bytes` + clone `update` and `info`; emit `Installing`; call `state.shutdown_cleanly()`; execute `update.install(bytes)` inside `tokio::task::spawn_blocking`. On `Ok(())`: on `#[cfg(target_os = "linux")]` call `app.restart()`. On `Err(err)`: restore `Error { message, info: Some(info) }` and return `Err`.
  - `skip_update_version(state: &AppState, app: &AppHandle, version: String) -> Result<(), String>`:
    - Normalize version, persist `config.skipped_update_version = normalized` via `AppConfig::save`, clear pending update, set status `Idle`, emit `musick://update-state`.
  - `spawn_background_checker(app: AppHandle)`:
    - `tokio::time::sleep(Duration::from_secs(8)).await`; loop: if `state.config.read().await.auto_check_updates` then `check_for_updates(&state, &app, false).await`; `tokio::time::sleep(Duration::from_secs(6 * 60 * 60)).await`.
- `src-tauri/src/lib.rs`:
  - Register `.plugin(tauri_plugin_updater::Builder::new().build())` inside `setup` (with `#[cfg(desktop)]`), initialize `app_state.updater.configure_from_app(app.handle())`, call `updater::service::spawn_background_checker(app.handle().clone())`, and register all 5 commands in `tauri::generate_handler!`.
- `src-tauri/src/commands/settings.rs`:
  - Normalize `sanitized.skipped_update_version = normalize_skipped_version(sanitized.skipped_update_version.as_deref())`.

- [ ] **Step 5: Run Rust tests, clippy, formatting, and boundary check**

Run: `mkdir -p dist && touch dist/index.html && cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace && pnpm check:boundaries`
Expected: PASS (zero clippy warnings, all Rust tests pass including `updater::tests`, boundary check passes with all `.rs` files `<= 300` lines).

- [ ] **Step 6: Commit**

```bash
git add src-tauri/Cargo.toml Cargo.lock src-tauri/tauri.conf.json src-tauri/tauri.release.conf.json src-tauri/capabilities/default.json src-tauri/src/events.rs src-tauri/src/updater src-tauri/src/commands/updater.rs src-tauri/src/commands/mod.rs src-tauri/src/commands/settings.rs src-tauri/src/state.rs src-tauri/src/lib.rs
git commit -m "feat(tauri): add Rust-owned signed auto-updater service and commands"
```

---

### Task 3: Frontend Updater API Contract, Dev Mock, Events & Zustand Store

**Files:**
- Create: `src/api/updater-types.ts`
- Modify: `src/api/types.ts:262-274`
- Create: `src/api/dev-mock-updater.ts`
- Modify: `src/api/dev-mock.ts:31-45,285-294`
- Modify: `src/api/commands.ts:1-30,119-130`
- Modify: `src/stores/settings.ts:21-33`
- Modify: `src/stores/settings.test.ts:7-19`
- Create: `src/stores/updater.ts`
- Modify: `src/app/tauri-events.ts:1-20,70-90`
- Modify: `src/app/App.tsx:15-25,71-80`
- Test: `src/stores/updater.test.ts`

**Interfaces:**
- Consumes: `api.getUpdateSnapshot`, `api.checkForUpdates`, `api.downloadUpdate`, `api.installUpdateAndRestart`, `api.skipUpdateVersion`, `useUiStore`
- Produces:
  - `src/api/updater-types.ts`: `UpdateInstallMode`, `UpdateInfo`, `UpdateStatus`, `UpdateSnapshot`
  - `src/stores/updater.ts`: `useUpdaterStore` (`snapshot`, `dialogOpen`, `toastedVersion`, `hydrate`, `applySnapshot`, `checkForUpdates`, `downloadUpdate`, `installAndRestart`, `skipVersion`, `openDialog`, `closeDialog`)

- [ ] **Step 1: Create `src/api/updater-types.ts` and write failing store tests in `src/stores/updater.test.ts`**

Create `src/api/updater-types.ts` matching Rust's serde representation verbatim.
In `src/stores/updater.test.ts`, stub `useUiStore.setState({ pushToast: toastSpy })` in `beforeEach` (Node Vitest environment!) and assert:
1. `applySnapshot` transitioning to `available` for `"0.3.0"` while `dialogOpen === false` fires `pushToast` exactly once; a second `available` snapshot for `"0.3.0"` does NOT fire another toast; a newer `"0.4.0"` fires a fresh toast (Review Focus #4).
2. `applySnapshot` transitioning to `available` while `dialogOpen === true` does NOT fire a toast.
3. `checkForUpdates(true)` calls `api.checkForUpdates(true)` and updates `snapshot`.
4. `skipVersion("0.3.0")` calls `api.skipUpdateVersion("0.3.0")`, closes dialog, and emits confirmation toast.
5. `downloadUpdate()` and `installAndRestart()` surface error toasts if the IPC call rejects.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test src/stores/updater.test.ts`
Expected: FAIL (`@/stores/updater` does not exist).

- [ ] **Step 3: Implement `dev-mock-updater.ts`, `commands.ts`, `updater.ts`, `tauri-events.ts`, `App.tsx`, and config field updates**

- Update `AppConfig` in `src/api/types.ts` (+2 lines → 293 LOC), `DEFAULT_CONFIG` in `src/stores/settings.ts`, `BASE_CONFIG` in `src/stores/settings.test.ts`, and `state.config` in `src/api/dev-mock.ts`.
- Create `src/api/dev-mock-updater.ts` exporting `handleDevMockUpdaterCommand(cmd: string, args: Record<string, unknown>): unknown` returning a deterministic `manual` snapshot (`0.2.0` → simulated `0.3.0` on manual check, `idle` on skip) and delegate from `src/api/dev-mock.ts`'s `default:` branch (verify `dev-mock.ts` stays `<= 299` LOC).
- Add the 5 updater methods to `src/api/commands.ts` (`getUpdateSnapshot`, `checkForUpdates`, `downloadUpdate`, `installUpdateAndRestart`, `skipUpdateVersion`).
- Implement `src/stores/updater.ts` (`INITIAL_SNAPSHOT` with `current_version: "0.2.0"`, `install_mode: "manual"`, `status: { kind: "idle" }`, `last_checked_at: null`).
- Subscribe to `"musick://update-state"` in `src/app/tauri-events.ts` and call `void useUpdaterStore.getState().hydrate()` in `src/app/App.tsx`.

- [ ] **Step 4: Run frontend checks**

Run: `pnpm check:frontend`
Expected: PASS (Biome CI, TypeScript, Boundary check `<= 300` LOC, all Vitest suites including `updater.test.ts` and `settings.test.ts`).

- [ ] **Step 5: Commit**

```bash
git add src/api/updater-types.ts src/api/types.ts src/api/dev-mock-updater.ts src/api/dev-mock.ts src/api/commands.ts src/stores/settings.ts src/stores/settings.test.ts src/stores/updater.ts src/stores/updater.test.ts src/app/tauri-events.ts src/app/App.tsx
git commit -m "feat(ui): wire updater IPC types, store, event listener, and dev mock"
```

---

### Task 4: Modern In-GUI Update Surfaces (Sidebar Pill, Update Dialog, Settings Card)

**Files:**
- Create: `src/lib/updater-format.ts`
- Test: `src/lib/updater-format.test.ts`
- Create: `src/components/updater/SidebarUpdatePill.tsx`
- Create: `src/components/updater/UpdateDialog.tsx`
- Create: `src/components/settings/UpdatesSettingsCard.tsx`
- Modify: `src/components/layout/Sidebar.tsx:165-178`
- Modify: `src/components/layout/AppShell.tsx:140-147`
- Modify: `src/pages/SettingsPage.tsx:1-20,280-288`

**Interfaces:**
- Consumes: `useUpdaterStore`, `useSettingsStore`, `api.openExternalUrl`, `formatBytes`, `Dialog`/`DialogContent`, `Button`, `Badge`, `Spinner`, `Tooltip`, `SettingsCard`, `SettingsToggleRow`
- Produces:
  - `src/lib/updater-format.ts`: `formatInstallModeBadge(mode)`, `formatInstallModeHint(mode)`, `formatUpdateDate(iso)`, `normalizeReleaseNotes(raw)`, `getActiveUpdateInfo(status)`
  - `SidebarUpdatePill({ collapsed, disabled, onOpen })`
  - `UpdateDialog()`
  - `UpdatesSettingsCard()`

- [ ] **Step 1: Write failing tests in `src/lib/updater-format.test.ts`**

Test:
- `formatInstallModeBadge`: `"self_update"` → `"Auto-Update"`, `"package_manager"` → `"System Package"`, `"manual"` → `"Manual Updates"`.
- `formatInstallModeHint`: returns clear guidance for `"package_manager"` (mentions package manager / GitHub Releases) and `"manual"`; returns `null` for `"self_update"`.
- `normalizeReleaseNotes`: trims whitespace, returns `"Release notes are available on GitHub."` when empty, collapses 3+ blank lines to 2.
- `getActiveUpdateInfo`: returns `UpdateInfo` for `available`, `downloading`, `ready_to_install`, `installing`, and `error` with `info`; returns `null` for `idle`, `checking`, `up_to_date`, and `error` with `info: null`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test src/lib/updater-format.test.ts`
Expected: FAIL (`@/lib/updater-format` does not exist).

- [ ] **Step 3: Implement `updater-format.ts` and the 3 UI components, then mount in `Sidebar`, `AppShell`, and `SettingsPage`**

Design-system & behavior requirements (strictly `@theme` tokens from `src/styles/tokens.css`, each file `<= 220` LOC):
- `SidebarUpdatePill.tsx`:
  - Renders `null` when `getActiveUpdateInfo(snapshot.status)` is `null`.
  - Expanded: compact button card (`bg-bg-elevated/90 border border-border-strong hover:bg-bg-hover rounded-md px-2.5 py-2`) showing live dot (`bg-live`), title (`Update v{version}` / `Downloading {pct}%` / `Restart to update` / `Update failed`), subtitle, and a slim `h-1` progress bar (`bg-live`) when `status.kind === "downloading"`.
  - Collapsed (`w-16`): centered icon button (`ArrowDownToLine` or `RotateCw` for `ready_to_install`) with small `bg-live` dot and Radix `Tooltip` (`side="right"`).
  - Clicking opens `UpdateDialog` and invokes `onOpen?.()` (closes mobile nav drawer).
  - Automatically hidden in Cinema Focus mode because `Sidebar` itself sets `hidden={cinemaActive}`.
- `UpdateDialog.tsx`:
  - Uses Radix `Dialog` + `DialogContent` (`max-w-lg`), controlled by `dialogOpen` / `closeDialog`.
  - Header metadata row: `v{current} → v{target}` in `font-mono text-meta` + formatted publish date.
  - Scrollable plain-text release notes panel (`max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-border-subtle bg-bg-void/70 p-3 text-body text-text-secondary`) — never use `dangerouslySetInnerHTML`.
  - Download progress bar showing `%` and `formatBytes(downloaded)` / `formatBytes(total)` when downloading; error banner (`border-danger/50 bg-danger/10 text-danger`) on error; install-mode hint when `install_mode !== "self_update"`.
  - Contextual action footer matching the spec's 6 states (`available` + `self_update`, `available` + non-`self_update`, `downloading`, `ready_to_install`, `installing`, `error`).
- `UpdatesSettingsCard.tsx`:
  - Uses `SettingsCard` (`kicker="Updates & About"`) and `SettingsToggleRow` bound to `config.auto_check_updates`.
  - Shows `musick v{snapshot.current_version}`, `<Badge variant={...}>` for install mode, status/last-checked summary, primary button (*Check for Updates* / *Checking…* / *View Update vX.Y.Z* / *Restart to Update*), and secondary *Releases* button calling `api.openExternalUrl("https://github.com/endrico-fn/musick/releases")`.
- Mount in `Sidebar.tsx` (right above Settings footer), `AppShell.tsx` (beside `<PlaylistDialogs />`), and `SettingsPage.tsx` (above `<ShortcutsCard />`, keeping `SettingsPage.tsx <= 292` LOC).

- [ ] **Step 4: Run full frontend checks & production build**

Run: `pnpm check:frontend && pnpm build`
Expected: PASS (Biome CI, TypeScript, Boundary check confirming zero hardcoded hex/arbitrary sizes and all files `<= 300` LOC, Vitest green, Vite production build succeeds).

- [ ] **Step 5: Commit**

```bash
git add src/lib/updater-format.ts src/lib/updater-format.test.ts src/components/updater src/components/settings/UpdatesSettingsCard.tsx src/components/layout/Sidebar.tsx src/components/layout/AppShell.tsx src/pages/SettingsPage.tsx
git commit -m "feat(ui): add obsidian sidebar pill, update dialog, and settings updates card"
```

---

### Task 5: Linux One-Line Installer (`/install.sh`) & Mocked End-to-End Test Suite

**Files:**
- Create: `install.sh` (executable `0755`)
- Create: `scripts/test-install-sh.mjs`

**Interfaces:**
- Consumes: GitHub Releases API (`${MUSICK_API_BASE:-https://api.github.com}/repos/endrico-fn/musick/releases/...`), raw GitHub icons (`${MUSICK_RAW_BASE:-https://raw.githubusercontent.com}/endrico-fn/musick/<tag>/src-tauri/icons/...`)
- Produces:
  - Installed AppImage: `$DATA_HOME/musick/app/musick.AppImage`
  - CLI symlink: `$BIN_DIR/musick`
  - Desktop launcher: `$DATA_HOME/applications/musick.desktop` (with absolute quoted `Exec="..." %U`)
  - Icons: `$DATA_HOME/icons/hicolor/scalable/apps/musick.svg` and `256x256/apps/musick.png`

- [ ] **Step 1: Write failing automated end-to-end test harness in `scripts/test-install-sh.mjs`**

Using Node's built-in `http.createServer`, `node:test`/`assert`, `crypto.createHash('sha256')`, and isolated temp dirs (including a temp path **containing a space**!), test `install.sh` against a local mock server overriding `MUSICK_API_BASE`, `MUSICK_RAW_BASE`, `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME`, and `MUSICK_BIN_DIR`:
1. **Fresh install with `SHA256SUMS.txt`:** installs executable AppImage, symlink, `.desktop` with absolute quoted `Exec="<data_home>/musick/app/musick.AppImage" %U`, SVG & PNG icons; exits `0`.
2. **Legacy `v0.2.0` fallback (no `SHA256SUMS.txt`, uses GitHub API `asset.digest`):** succeeds and verifies SHA-256 (Review Focus #2).
3. **Checksum mismatch abort:** pre-seed an existing working AppImage, serve tampered payload → exits non-zero, preserves previous AppImage byte-for-byte, leaves zero `.tmp.*` files behind (Review Focus #2).
4. **Atomic `--update`:** upgrades existing AppImage to a newer version cleanly.
5. **`--uninstall` preserves user data:** pre-seed `library.sqlite3`, `downloads/track.opus`, and `config.toml` → removes AppImage, symlink, `.desktop`, and icons, while `library.sqlite3`, `downloads/track.opus`, and `config.toml` remain intact (Review Focus #3).
6. **`--uninstall --purge --yes`:** removes all musick XDG directories cleanly.
7. **POSIX syntax check:** runs `sh -n install.sh` and `dash -n install.sh`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-install-sh.mjs`
Expected: FAIL (`install.sh` does not exist).

- [ ] **Step 3: Implement `/install.sh`**

Strict POSIX `sh` (`#!/usr/bin/env sh`, `set -eu`):
- Flags: `--update`, `--version <tag>`, `--uninstall`, `--purge`, `--yes`, `--help`/`-h`.
- Env overrides: `MUSICK_DATA_HOME` / `XDG_DATA_HOME`, `MUSICK_BIN_DIR`, `MUSICK_VERSION`, `MUSICK_API_BASE`, `MUSICK_RAW_BASE`, `NO_COLOR`.
- OS/arch preflight (`Linux` + `x86_64`), downloader detection (`curl` or `wget`), hasher detection (`sha256sum` or `shasum -a 256`), JSON parser (`jq` → `python3` → POSIX `awk` fallback so zero non-POSIX tools are required).
- Atomic same-filesystem download to `$DATA_HOME/musick/app/.musick.AppImage.tmp.$$`, `trap` cleanup on `EXIT INT TERM`, strict SHA-256 verification (`SHA256SUMS.txt` then GitHub API `asset.digest`; hard fail if neither exists or mismatch), `chmod 0755`, `mv -f`.
- Desktop entry matching `src-tauri/linux/musick.desktop` with absolute quoted `Exec`, best-effort icon fetch (`.svg` + `128x128@2x.png`), best-effort `update-desktop-database` & `gtk-update-icon-cache`, FUSE2 (`libfuse.so.2`) check with distro-specific install hint, and `$PATH` hint for `$BIN_DIR`.
- Safe `--uninstall` (never deletes `library.sqlite3`/`downloads/`/`config.toml`) and confirmed `--uninstall --purge [--yes]`.

- [ ] **Step 4: Run test suite and syntax checks**

Run: `chmod +x install.sh && node scripts/test-install-sh.mjs && pnpm check:frontend`
Expected: PASS (all 7 assertions in `test-install-sh.mjs` pass, Biome passes on `scripts/test-install-sh.mjs`).

- [ ] **Step 5: Commit**

```bash
git add install.sh scripts/test-install-sh.mjs
git commit -m "feat(installer): add POSIX Linux one-line AppImage installer with app menu integration"
```

---

### Task 6: Windows One-Line Installer (`/install.ps1`)

**Files:**
- Create: `install.ps1`
- Create: `scripts/test-install-ps1-static.mjs`

**Interfaces:**
- Consumes: GitHub Releases API (`https://api.github.com/repos/endrico-fn/musick/releases/...`)
- Produces: PowerShell 5.1+/7+ installer supporting `irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1 | iex` and parameters `-Version`, `-Interactive`, `-Uninstall`.

- [ ] **Step 1: Write failing static/contract verifier in `scripts/test-install-ps1-static.mjs`**

Asserts `install.ps1` exists, has balanced `{}` / `()` / `[]`, enables `Set-StrictMode -Version Latest` and TLS 1.2 (`SecurityProtocolType]::Tls12`), validates x64 architecture, defines `-Version`, `-Interactive`, and `-Uninstall` parameters, verifies SHA-256 via `Get-FileHash -Algorithm SHA256` with `SHA256SUMS.txt` + `asset.digest` fallback, passes uppercase `'/S'` to NSIS unless `-Interactive`, checks exit code `0`, cleans up temp directory in `finally`, and implements `HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*` lookup for `-Uninstall`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/test-install-ps1-static.mjs`
Expected: FAIL (`install.ps1` does not exist).

- [ ] **Step 3: Implement `/install.ps1`**

Compatible with Windows PowerShell 5.1 and PowerShell 7+ (`param([string]$Version = "latest", [switch]$Interactive, [switch]$Uninstall)` at top so both `irm ... | iex` and `& ([scriptblock]::Create((irm ...))) -Version v0.3.0` work cleanly). Wrap execution in `try { ... } finally { Remove-Item -Recurse -Force ... }`.

- [ ] **Step 4: Run verifier and lint**

Run: `node scripts/test-install-ps1-static.mjs && pnpm check:frontend`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add install.ps1 scripts/test-install-ps1-static.mjs
git commit -m "feat(installer): add Windows PowerShell one-line NSIS installer"
```

---

### Task 7: Release Pipeline (`.github/workflows/release.yml`) & `README.md`

**Files:**
- Modify: `.github/workflows/release.yml:63-171`
- Modify: `README.md:15-69`

**Interfaces:**
- Consumes: `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`), `src-tauri/tauri.release.conf.json`, secrets `TAURI_SIGNING_PRIVATE_KEY` & `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `install.sh`, `install.ps1`
- Produces: Signed updater artifacts (`.sig` + merged `latest.json` when signing key is set) + `SHA256SUMS.txt` uploaded to the GitHub Release, plus updated user & maintainer docs in `README.md`.

- [ ] **Step 1: Update `.github/workflows/release.yml`**

- In `build` job before `Build Tauri bundles`:
  - Add a cross-platform `Configure updater signing` step (bash on Linux, pwsh on Windows — or unified `shell: bash` since Git Bash is available on `windows-latest`!) that inspects `plugins.updater.pubkey` in `src-tauri/tauri.conf.json` and `env.TAURI_SIGNING_PRIVATE_KEY`:
    - If `pubkey` is non-empty and `TAURI_SIGNING_PRIVATE_KEY` is empty → print clear error and `exit 1`.
    - If `TAURI_SIGNING_PRIVATE_KEY` is non-empty → export `TAURI_ARGS=--bundles ${{ matrix.bundles }} --config src-tauri/tauri.release.conf.json` and `INCLUDE_UPDATER_JSON=true` via `$GITHUB_OUTPUT`.
    - Otherwise → log warning and export `TAURI_ARGS=--bundles ${{ matrix.bundles }}` and `INCLUDE_UPDATER_JSON=false`.
  - Pass `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` to `tauri-apps/tauri-action@v0`, set `includeUpdaterJson: ${{ steps.signing.outputs.include_updater_json == 'true' }}` and `args: ${{ steps.signing.outputs.tauri_args }}`.
- Add `checksums` job (`needs: build`, `runs-on: ubuntu-22.04`, `permissions: { contents: write }`):
  - Uses `gh` with `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}` to locate the draft/published release matching `${{ github.ref_name }}` (via `gh release download "${{ github.ref_name }}"`), downloads `*.AppImage`, `*.deb`, `*.rpm`, `*-setup.exe`, generates `SHA256SUMS.txt` (`sha256sum` sorted by filename), and uploads it with `gh release upload "${{ github.ref_name }}" SHA256SUMS.txt --clobber`.

- [ ] **Step 2: Update `README.md`**

- Replace the Download section with **Quick Install** one-liners at the top:
  - Linux (universal, zero `sudo`, app menu + 1-click GUI auto-updates): `curl -fsSL https://raw.githubusercontent.com/endrico-fn/musick/main/install.sh | sh` (plus `--uninstall` note).
  - Windows (PowerShell): `irm https://raw.githubusercontent.com/endrico-fn/musick/main/install.ps1 | iex`.
  - Keep Manual Downloads (`.AppImage`, `.deb`, `.rpm`, `x64-setup.exe`) right below, noting that AppImage and Windows installs support 1-click in-app auto-updates while `.deb`/`.rpm` receive in-app update notifications.
- Add a concise **Enabling Signed Auto-Updates (Maintainers)** subsection under Running Locally documenting `pnpm tauri signer generate -w ~/.tauri/musick.key`, pasting the public key into `src-tauri/tauri.conf.json`, and adding `TAURI_SIGNING_PRIVATE_KEY` (+ optional `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) to GitHub Repository Secrets.

- [ ] **Step 3: Validate YAML and run the complete repository verification suite**

Run:
```bash
python3 -c 'import yaml; yaml.safe_load(open(".github/workflows/release.yml"))' && echo "YAML OK"
pnpm check:frontend
pnpm build
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
node scripts/test-install-sh.mjs
node scripts/test-install-ps1-static.mjs
```
Expected: ALL commands exit `0` with zero warnings/errors.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/release.yml README.md
git commit -m "ci(release): add signed updater artifacts, SHA256SUMS, and install docs"
```
