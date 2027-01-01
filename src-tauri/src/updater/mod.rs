mod fetch;
mod install;
pub mod service;

use std::path::Path;

use musick_core::net::releases::normalize_version;
use musick_core::storage::config::normalize_skipped_version;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;
use tokio::sync::Mutex;
use tracing::warn;

pub const GITHUB_REPO_URL_PREFIX: &str = "https://github.com/endrico-fn/musick/";
pub const GITHUB_RELEASES_TAG_BASE: &str = "https://github.com/endrico-fn/musick/releases/tag";
pub const GITHUB_RELEASES_API_BASE: &str =
    "https://api.github.com/repos/endrico-fn/musick/releases";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UpdateInstallMode {
    SelfUpdate,
    PackageManager,
    Manual,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub version: String,
    pub pub_date: Option<String>,
    pub notes: String,
    pub release_url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum UpdateStatus {
    Idle,
    Checking,
    UpToDate {
        checked_at: String,
    },
    Available {
        info: UpdateInfo,
    },
    Downloading {
        info: UpdateInfo,
        downloaded_bytes: u64,
        total_bytes: Option<u64>,
        progress_pct: u8,
    },
    ReadyToInstall {
        info: UpdateInfo,
    },
    Installing {
        info: UpdateInfo,
    },
    Error {
        message: String,
        info: Option<UpdateInfo>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateSnapshot {
    pub current_version: String,
    pub install_mode: UpdateInstallMode,
    pub status: UpdateStatus,
    pub last_checked_at: Option<String>,
}

pub struct PendingUpdate {
    pub update: tauri_plugin_updater::Update,
    pub bytes: Option<Vec<u8>>,
    pub info: UpdateInfo,
}

pub struct UpdaterInner {
    pub snapshot: UpdateSnapshot,
    pub pending: Option<PendingUpdate>,
}

pub struct UpdaterService {
    pub inner: Mutex<UpdaterInner>,
}

impl Default for UpdaterService {
    fn default() -> Self {
        Self::new()
    }
}

impl UpdaterService {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(UpdaterInner {
                snapshot: UpdateSnapshot {
                    current_version: env!("CARGO_PKG_VERSION").to_string(),
                    install_mode: UpdateInstallMode::Manual,
                    status: UpdateStatus::Idle,
                    last_checked_at: None,
                },
                pending: None,
            }),
        }
    }

    pub fn configure_from_app(&self, app: &AppHandle) {
        let has_pubkey = configured_pubkey(app);
        let has_appimage = std::env::var_os("APPIMAGE").is_some_and(|v| !v.is_empty());
        let exe_path = std::env::current_exe().ok();
        let mode = detect_install_mode(
            cfg!(debug_assertions),
            has_pubkey,
            has_appimage,
            exe_path.as_deref(),
            std::env::consts::OS,
        );
        if let Ok(mut inner) = self.inner.try_lock() {
            inner.snapshot.install_mode = mode;
        } else {
            warn!("failed to lock updater service during configuration");
        }
    }
}

pub fn configured_pubkey(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|v| v.get("pubkey"))
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty())
}

#[allow(clippy::fn_params_excessive_bools)]
pub fn detect_install_mode(
    is_debug: bool,
    has_pubkey: bool,
    has_appimage: bool,
    exe_path: Option<&Path>,
    target_os: &str,
) -> UpdateInstallMode {
    if is_debug {
        return UpdateInstallMode::Manual;
    }
    match target_os {
        "linux" if has_appimage => {
            if has_pubkey {
                UpdateInstallMode::SelfUpdate
            } else {
                UpdateInstallMode::Manual
            }
        }
        "linux" => {
            // Release Linux builds without APPIMAGE are treated as package-managed (.deb/.rpm/etc.).
            let _ = exe_path;
            UpdateInstallMode::PackageManager
        }
        "windows" if has_pubkey => UpdateInstallMode::SelfUpdate,
        _ => UpdateInstallMode::Manual,
    }
}

pub const fn should_block_check(status: &UpdateStatus) -> bool {
    matches!(
        status,
        UpdateStatus::Checking
            | UpdateStatus::Downloading { .. }
            | UpdateStatus::ReadyToInstall { .. }
            | UpdateStatus::Installing { .. }
    )
}

pub fn should_emit_progress(prev_pct: u8, next_pct: u8, elapsed_ms: u128) -> bool {
    next_pct == 100 || next_pct >= prev_pct.saturating_add(2) || elapsed_ms >= 150
}

pub fn sanitize_release_url(raw: Option<&str>, version: &str) -> String {
    raw.map(str::trim)
        .filter(|url| url.starts_with(GITHUB_REPO_URL_PREFIX))
        .map_or_else(
            || format!("{GITHUB_RELEASES_TAG_BASE}/v{version}"),
            str::to_string,
        )
}

pub fn resolve_check_outcome(
    manual: bool,
    previous_status: UpdateStatus,
    skipped_version: Option<&str>,
    checked_at: &str,
    result: Result<Option<UpdateInfo>, String>,
) -> UpdateStatus {
    match result {
        Ok(Some(info)) => {
            let candidate = normalize_version(&info.version);
            let skipped = normalize_skipped_version(skipped_version);
            let is_skipped = !manual
                && skipped.is_some()
                && (skipped.as_deref() == candidate.as_deref()
                    || skipped.as_deref() == Some(info.version.trim()));
            if is_skipped {
                UpdateStatus::UpToDate {
                    checked_at: checked_at.to_string(),
                }
            } else {
                UpdateStatus::Available { info }
            }
        }
        Ok(None) => UpdateStatus::UpToDate {
            checked_at: checked_at.to_string(),
        },
        Err(message) if manual => UpdateStatus::Error {
            message,
            info: None,
        },
        Err(_) if matches!(previous_status, UpdateStatus::Checking) => UpdateStatus::Idle,
        Err(_) => previous_status,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PendingCheckAction {
    Preserve,
    Replace,
    Clear,
}

pub const fn pending_action_after_check(
    succeeded: bool,
    manual: bool,
    next_status: &UpdateStatus,
) -> PendingCheckAction {
    if !succeeded && !manual {
        return PendingCheckAction::Preserve;
    }
    match next_status {
        UpdateStatus::Available { .. } => PendingCheckAction::Replace,
        UpdateStatus::UpToDate { .. } | UpdateStatus::Error { .. } | UpdateStatus::Idle => {
            PendingCheckAction::Clear
        }
        _ => PendingCheckAction::Preserve,
    }
}

pub fn can_commit_download(status: &UpdateStatus, has_pending: bool, version: &str) -> bool {
    has_pending
        && matches!(status, UpdateStatus::Downloading { info, .. } if info.version == version)
}

pub fn status_after_skip_rollback(prev_status: UpdateStatus) -> UpdateStatus {
    match prev_status {
        UpdateStatus::Downloading { info, .. } => UpdateStatus::Available { info },
        UpdateStatus::Checking => UpdateStatus::Idle,
        other => other,
    }
}

pub const fn should_restore_pending_on_skip_rollback(restored_status: &UpdateStatus) -> bool {
    matches!(
        restored_status,
        UpdateStatus::Available { .. }
            | UpdateStatus::ReadyToInstall { .. }
            | UpdateStatus::Error { info: Some(_), .. }
    )
}

#[cfg(test)]
mod tests;
