use std::time::Duration;

use chrono::Utc;
use musick_core::storage::config::normalize_skipped_version;
use tauri::{AppHandle, Manager};
use tracing::warn;

use crate::events;
use crate::state::AppState;

use super::fetch::{check_github_latest, check_self_update};
pub use super::install::{download_update, install_update_and_restart};
use super::{
    PendingCheckAction, PendingUpdate, UpdateInstallMode, UpdateSnapshot, UpdateStatus,
    pending_action_after_check, resolve_check_outcome, should_block_check,
    should_restore_pending_on_skip_rollback, status_after_skip_rollback,
};

const STARTUP_CHECK_DELAY: Duration = Duration::from_secs(8);
const CHECK_INTERVAL: Duration = Duration::from_hours(6);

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
        let pending_action = pending_action_after_check(succeeded, manual, &next_status);
        inner.snapshot.status = next_status.clone();
        if succeeded {
            inner.snapshot.last_checked_at = Some(checked_at);
        }
        match pending_action {
            PendingCheckAction::Replace => {
                inner.pending = match (maybe_update, next_status) {
                    (Some(update), UpdateStatus::Available { info }) => Some(PendingUpdate {
                        update,
                        bytes: None,
                        info,
                    }),
                    _ => None,
                };
            }
            PendingCheckAction::Clear => inner.pending = None,
            PendingCheckAction::Preserve => {}
        }
        inner.snapshot.clone()
    };
    events::emit_update_state(app, &final_snap);
    final_snap
}

pub async fn skip_update_version(
    state: &AppState,
    app: &AppHandle,
    version: String,
) -> Result<(), String> {
    let normalized = normalize_skipped_version(Some(&version));
    // Lock order: state.config before state.updater.inner (no caller holds inner while locking config).
    let (prev_pending, prev_status, prev_skipped, cfg_save) = {
        let mut cfg = state.config.write().await;
        let mut inner = state.updater.inner.lock().await;
        if matches!(inner.snapshot.status, UpdateStatus::Installing { .. }) {
            return Err("cannot skip update while installation is in progress".to_string());
        }
        let prev_pending = inner.pending.take();
        let prev_status = std::mem::replace(&mut inner.snapshot.status, UpdateStatus::Idle);
        let prev_skipped = std::mem::replace(&mut cfg.skipped_update_version, normalized.clone());
        (prev_pending, prev_status, prev_skipped, cfg.clone())
    };

    let paths = state.paths.clone();
    let save_res = tokio::task::spawn_blocking(move || cfg_save.save(&paths))
        .await
        .map_err(|e| format!("config worker error: {e}"))
        .and_then(|res| res.map_err(|e| e.to_string()));
    if let Err(err) = save_res {
        let rollback_snap = {
            let mut cfg = state.config.write().await;
            if cfg.skipped_update_version == normalized {
                cfg.skipped_update_version = prev_skipped;
                let mut inner = state.updater.inner.lock().await;
                if matches!(inner.snapshot.status, UpdateStatus::Idle) && inner.pending.is_none() {
                    let restored = status_after_skip_rollback(prev_status);
                    inner.pending = should_restore_pending_on_skip_rollback(&restored)
                        .then_some(prev_pending)
                        .flatten();
                    inner.snapshot.status = restored;
                    Some(inner.snapshot.clone())
                } else {
                    None
                }
            } else {
                None
            }
        };
        if let Some(snap) = rollback_snap {
            events::emit_update_state(app, &snap);
        }
        return Err(err);
    }

    let maybe_snap = {
        let inner = state.updater.inner.lock().await;
        (matches!(inner.snapshot.status, UpdateStatus::Idle) && inner.pending.is_none())
            .then(|| inner.snapshot.clone())
    };
    if let Some(snap) = maybe_snap {
        events::emit_update_state(app, &snap);
    }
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
