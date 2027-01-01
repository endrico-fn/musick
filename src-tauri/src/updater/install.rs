use std::time::Instant;

use tauri::{AppHandle, Manager};

use crate::events;
use crate::state::AppState;

use super::{
    UpdateInfo, UpdateInstallMode, UpdateSnapshot, UpdateStatus, can_commit_download,
    should_block_check, should_emit_progress,
};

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
        let (update, info) = (pending.update.clone(), pending.info.clone());
        inner.snapshot.status = UpdateStatus::Downloading {
            info: info.clone(),
            downloaded_bytes: 0,
            total_bytes: None,
            progress_pct: 0,
        };
        (update, info, inner.snapshot.clone())
    };
    events::emit_update_state(app, &start_snap);

    let (mut downloaded_bytes, mut prev_pct, mut last_emit) = (0u64, 0u8, Instant::now());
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
                    if let Ok(mut guard) = state.updater.inner.try_lock()
                        && can_commit_download(
                            &guard.snapshot.status,
                            guard.pending.is_some(),
                            &info.version,
                        )
                    {
                        guard.snapshot.status = UpdateStatus::Downloading {
                            info: info.clone(),
                            downloaded_bytes,
                            total_bytes: content_length,
                            progress_pct: pct,
                        };
                        let snap = guard.snapshot.clone();
                        drop(guard);
                        events::emit_update_state(app, &snap);
                    }
                }
            },
            || {},
        )
        .await;

    let (snap, ret) = {
        let mut inner = state.updater.inner.lock().await;
        if !can_commit_download(
            &inner.snapshot.status,
            inner.pending.is_some(),
            &info.version,
        ) {
            return Ok(());
        }
        match download_res {
            Ok(bytes) => {
                if let Some(pending) = inner.pending.as_mut() {
                    pending.bytes = Some(bytes);
                }
                inner.snapshot.status = UpdateStatus::ReadyToInstall { info };
                (inner.snapshot.clone(), Ok(()))
            }
            Err(err) => {
                let message = format!("failed to download update: {err}");
                if let Some(pending) = inner.pending.as_mut() {
                    pending.bytes = None;
                }
                inner.snapshot.status = UpdateStatus::Error {
                    message: message.clone(),
                    info: Some(info),
                };
                (inner.snapshot.clone(), Err(message))
            }
        }
    };
    events::emit_update_state(app, &snap);
    ret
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
