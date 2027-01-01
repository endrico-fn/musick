use std::time::{Duration, Instant};

use chrono::Utc;
use musick_core::storage::config::normalize_skipped_version;
use tauri::{AppHandle, Manager};
use tracing::warn;

use crate::events;
use crate::state::AppState;

use super::fetch::{check_github_latest, check_self_update};
use super::{
    PendingUpdate, UpdateInfo, UpdateInstallMode, UpdateSnapshot, UpdateStatus,
    resolve_check_outcome, should_block_check, should_emit_progress,
};

const STARTUP_CHECK_DELAY: Duration = Duration::from_secs(8);
const CHECK_INTERVAL: Duration = Duration::from_hours(6);

async fn set_error_with_info(
    state: &AppState,
    message: String,
    info: UpdateInfo,
) -> UpdateSnapshot {
    let mut inner = state.updater.inner.lock().await;
    if let Some(pending) = inner.pending.as_mut() {
        pending.bytes = None;
    }
    inner.snapshot.status = UpdateStatus::Error {
        message,
        info: Some(info),
    };
    inner.snapshot.clone()
}

pub async fn check_for_updates(state: &AppState, app: &AppHandle, manual: bool) -> UpdateSnapshot {
    let (prev_status, mode, current_version, checking_snap) = {
        let mut inner = state.updater.inner.lock().await;
        if should_block_check(&inner.snapshot.status) {
            return inner.snapshot.clone();
        }
        let prev = inner.snapshot.status.clone();
        let mode = inner.snapshot.install_mode;
        let current = inner.snapshot.current_version.clone();
        inner.snapshot.status = UpdateStatus::Checking;
        (prev, mode, current, inner.snapshot.clone())
    };
    events::emit_update_state(app, &checking_snap);

    let (outcome, maybe_update) = match mode {
        UpdateInstallMode::SelfUpdate => {
            match check_self_update(state, app, &current_version).await {
                Ok(Some((update, info))) => (Ok(Some(info)), Some(update)),
                Ok(None) => (Ok(None), None),
                Err(err) => (Err(err), None),
            }
        }
        UpdateInstallMode::PackageManager | UpdateInstallMode::Manual => {
            (check_github_latest(state, &current_version).await, None)
        }
    };

    if !manual && let Err(ref err) = outcome {
        warn!(error = %err, "background update check failed");
    }

    let checked_at = Utc::now().to_rfc3339();
    let skipped = state.config.read().await.skipped_update_version.clone();
    let succeeded = outcome.is_ok();
    let next_status = resolve_check_outcome(
        manual,
        prev_status,
        skipped.as_deref(),
        &checked_at,
        outcome,
    );

    let final_snap = {
        let mut inner = state.updater.inner.lock().await;
        if !matches!(inner.snapshot.status, UpdateStatus::Checking) {
            return inner.snapshot.clone();
        }
        inner.snapshot.status = next_status.clone();
        if succeeded {
            inner.snapshot.last_checked_at = Some(checked_at);
        }
        match next_status {
            UpdateStatus::Available { info } => {
                inner.pending = maybe_update.map(|update| PendingUpdate {
                    update,
                    bytes: None,
                    info,
                });
            }
            UpdateStatus::UpToDate { .. } | UpdateStatus::Error { .. } | UpdateStatus::Idle => {
                inner.pending = None;
            }
            _ => {}
        }
        inner.snapshot.clone()
    };
    events::emit_update_state(app, &final_snap);
    final_snap
}

pub async fn download_update(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let (update, info, start_snap) = {
        let mut inner = state.updater.inner.lock().await;
        if inner.snapshot.install_mode != UpdateInstallMode::SelfUpdate {
            return Err("in-app updates are unavailable for this installation mode".to_string());
        }
        if should_block_check(&inner.snapshot.status) {
            return Err("an update operation is already in progress".to_string());
        }
        let Some(pending) = inner.pending.as_ref() else {
            return Err("no update available to download".to_string());
        };
        let update = pending.update.clone();
        let info = pending.info.clone();
        inner.snapshot.status = UpdateStatus::Downloading {
            info: info.clone(),
            downloaded_bytes: 0,
            total_bytes: None,
            progress_pct: 0,
        };
        (update, info, inner.snapshot.clone())
    };
    events::emit_update_state(app, &start_snap);

    let mut downloaded_bytes: u64 = 0;
    let mut prev_pct: u8 = 0;
    let mut last_emit = Instant::now();
    let download_res = update
        .download(
            |chunk_len, content_length| {
                downloaded_bytes = downloaded_bytes.saturating_add(chunk_len as u64);
                let pct = content_length.filter(|&t| t > 0).map_or(0, |t| {
                    (downloaded_bytes.saturating_mul(100) / t).min(100) as u8
                });
                if should_emit_progress(prev_pct, pct, last_emit.elapsed().as_millis()) {
                    prev_pct = pct;
                    last_emit = Instant::now();
                    let status = UpdateStatus::Downloading {
                        info: info.clone(),
                        downloaded_bytes,
                        total_bytes: content_length,
                        progress_pct: pct,
                    };
                    if let Ok(mut guard) = state.updater.inner.try_lock()
                        && matches!(guard.snapshot.status, UpdateStatus::Downloading { .. })
                    {
                        guard.snapshot.status = status.clone();
                    }
                    events::emit_update_state(
                        app,
                        &UpdateSnapshot {
                            current_version: start_snap.current_version.clone(),
                            install_mode: start_snap.install_mode,
                            status,
                            last_checked_at: start_snap.last_checked_at.clone(),
                        },
                    );
                }
            },
            || {},
        )
        .await;

    match download_res {
        Ok(bytes) => {
            let snap = {
                let mut inner = state.updater.inner.lock().await;
                if let Some(pending) = inner.pending.as_mut() {
                    pending.bytes = Some(bytes);
                }
                inner.snapshot.status = UpdateStatus::ReadyToInstall { info };
                inner.snapshot.clone()
            };
            events::emit_update_state(app, &snap);
            Ok(())
        }
        Err(err) => {
            let message = format!("failed to download update: {err}");
            let snap = set_error_with_info(state, message.clone(), info).await;
            events::emit_update_state(app, &snap);
            Err(message)
        }
    }
}

pub async fn install_update_and_restart(state: &AppState, app: &AppHandle) -> Result<(), String> {
    let (update, bytes, info, installing_snap) = {
        let mut inner = state.updater.inner.lock().await;
        if inner.snapshot.install_mode != UpdateInstallMode::SelfUpdate {
            return Err("in-app updates are unavailable for this installation mode".to_string());
        }
        let Some(pending) = inner.pending.as_mut() else {
            return Err("no update ready to install".to_string());
        };
        let Some(bytes) = pending.bytes.take() else {
            return Err("no verified update package ready to install".to_string());
        };
        let update = pending.update.clone();
        let info = pending.info.clone();
        inner.snapshot.status = UpdateStatus::Installing { info: info.clone() };
        (update, bytes, info, inner.snapshot.clone())
    };
    events::emit_update_state(app, &installing_snap);

    let app_install = app.clone();
    let install_res = tokio::task::spawn_blocking(move || {
        // shutdown_cleanly uses blocking_lock() internally, so it must run on the blocking pool.
        app_install.state::<AppState>().shutdown_cleanly();
        update.install(&bytes)
    })
    .await;

    match install_res {
        Ok(Ok(())) => {
            #[cfg(target_os = "linux")]
            {
                app.restart();
            }
            #[cfg(not(target_os = "linux"))]
            {
                Ok(())
            }
        }
        Ok(Err(err)) => {
            let message = format!("failed to install update: {err}");
            let snap = set_error_with_info(state, message.clone(), info).await;
            events::emit_update_state(app, &snap);
            Err(message)
        }
        Err(join_err) => {
            let message = format!("update installer worker failed: {join_err}");
            let snap = set_error_with_info(state, message.clone(), info).await;
            events::emit_update_state(app, &snap);
            Err(message)
        }
    }
}

pub async fn skip_update_version(
    state: &AppState,
    app: &AppHandle,
    version: String,
) -> Result<(), String> {
    let normalized = normalize_skipped_version(Some(&version));
    let mut cfg_save = state.config.read().await.clone();
    cfg_save.skipped_update_version.clone_from(&normalized);
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || cfg_save.save(&paths))
        .await
        .map_err(|e| format!("config worker error: {e}"))?
        .map_err(|e| e.to_string())?;
    state.config.write().await.skipped_update_version = normalized;

    let snap = {
        let mut inner = state.updater.inner.lock().await;
        inner.pending = None;
        inner.snapshot.status = UpdateStatus::Idle;
        inner.snapshot.clone()
    };
    events::emit_update_state(app, &snap);
    Ok(())
}

pub fn spawn_background_checker(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(STARTUP_CHECK_DELAY).await;
        loop {
            let auto_check = {
                let state = app.state::<AppState>();
                state.config.read().await.auto_check_updates
            };
            if auto_check {
                let state = app.state::<AppState>();
                let _ = check_for_updates(&state, &app, false).await;
            }
            tokio::time::sleep(CHECK_INTERVAL).await;
        }
    });
}
