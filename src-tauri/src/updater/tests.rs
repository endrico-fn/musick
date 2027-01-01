use std::path::Path;

use super::*;

fn sample_info(version: &str) -> UpdateInfo {
    UpdateInfo {
        current_version: "0.2.0".to_string(),
        version: version.to_string(),
        pub_date: Some("2027-01-01T00:00:00Z".to_string()),
        notes: "Bug fixes".to_string(),
        release_url: format!("{GITHUB_RELEASES_TAG_BASE}/v{version}"),
    }
}

#[test]
fn detect_install_mode_respects_platform_packaging_and_pubkey() {
    use UpdateInstallMode::{Manual, PackageManager, SelfUpdate};
    let mode = |dbg, key, img, p, os| detect_install_mode(dbg, key, img, Some(Path::new(p)), os);
    assert_eq!(
        mode(false, true, true, "/tmp/a.AppImage", "linux"),
        SelfUpdate
    );
    assert_eq!(
        mode(false, true, false, "/usr/bin/musick", "linux"),
        PackageManager
    );
    assert_eq!(mode(false, false, true, "/tmp/a.AppImage", "linux"), Manual);
    assert_eq!(
        mode(false, true, false, "C:\\musick.exe", "windows"),
        SelfUpdate
    );
    assert_eq!(mode(true, true, true, "/tmp/a.AppImage", "linux"), Manual);
    assert_eq!(mode(true, true, false, "C:\\musick.exe", "windows"), Manual);
}

#[test]
fn should_block_check_protects_in_flight_and_ready_states() {
    let info = sample_info("0.3.0");
    assert!(should_block_check(&UpdateStatus::Checking));
    assert!(should_block_check(&UpdateStatus::Downloading {
        info: info.clone(),
        downloaded_bytes: 50,
        total_bytes: Some(100),
        progress_pct: 50,
    }));
    assert!(should_block_check(&UpdateStatus::ReadyToInstall {
        info: info.clone(),
    }));
    assert!(should_block_check(&UpdateStatus::Installing {
        info: info.clone(),
    }));

    assert!(!should_block_check(&UpdateStatus::Idle));
    assert!(!should_block_check(&UpdateStatus::UpToDate {
        checked_at: "2027-01-01T00:00:00Z".to_string(),
    }));
    assert!(!should_block_check(&UpdateStatus::Available { info }));
    assert!(!should_block_check(&UpdateStatus::Error {
        message: "offline".to_string(),
        info: None,
    }));
}

#[test]
fn should_emit_progress_throttles_small_fast_deltas() {
    assert!(should_emit_progress(0, 2, 10));
    assert!(should_emit_progress(98, 100, 10));
    assert!(should_emit_progress(0, 1, 150));
    assert!(!should_emit_progress(0, 1, 50));
}

#[test]
fn resolve_check_outcome_handles_skip_and_errors() {
    let info = sample_info("0.3.0");
    let checked_at = "2027-01-01T01:00:00Z";

    assert_eq!(
        resolve_check_outcome(
            false,
            UpdateStatus::Idle,
            Some("v0.3.0"),
            checked_at,
            Ok(Some(info.clone()))
        ),
        UpdateStatus::UpToDate {
            checked_at: checked_at.to_string(),
        }
    );

    assert_eq!(
        resolve_check_outcome(
            true,
            UpdateStatus::Idle,
            Some("0.3.0"),
            checked_at,
            Ok(Some(info.clone()))
        ),
        UpdateStatus::Available { info }
    );

    let prev_up_to_date = UpdateStatus::UpToDate {
        checked_at: "2026-12-31T00:00:00Z".to_string(),
    };
    assert_eq!(
        resolve_check_outcome(
            false,
            UpdateStatus::Idle,
            None,
            checked_at,
            Err("network timeout".to_string())
        ),
        UpdateStatus::Idle
    );
    assert_eq!(
        resolve_check_outcome(
            false,
            prev_up_to_date.clone(),
            None,
            checked_at,
            Err("network timeout".to_string())
        ),
        prev_up_to_date
    );

    assert_eq!(
        resolve_check_outcome(
            true,
            UpdateStatus::Idle,
            None,
            checked_at,
            Err("network timeout".to_string())
        ),
        UpdateStatus::Error {
            message: "network timeout".to_string(),
            info: None,
        }
    );
}

#[test]
fn sanitize_release_url_restricts_to_repo_prefix() {
    assert_eq!(
        sanitize_release_url(
            Some("https://github.com/endrico-fn/musick/releases/tag/v0.3.0"),
            "0.3.0"
        ),
        "https://github.com/endrico-fn/musick/releases/tag/v0.3.0"
    );
    assert_eq!(
        sanitize_release_url(Some("https://evil.example/payload"), "0.3.0"),
        "https://github.com/endrico-fn/musick/releases/tag/v0.3.0"
    );
    assert_eq!(
        sanitize_release_url(None, "0.3.0"),
        "https://github.com/endrico-fn/musick/releases/tag/v0.3.0"
    );
}

#[test]
fn pending_action_after_check_preserves_pending_on_failed_background_checks() {
    let info = sample_info("0.3.0");
    let available = UpdateStatus::Available { info: info.clone() };
    let error_with_info = UpdateStatus::Error {
        message: "download failed".to_string(),
        info: Some(info),
    };
    let error_no_info = UpdateStatus::Error {
        message: "offline".to_string(),
        info: None,
    };
    let up_to_date = UpdateStatus::UpToDate {
        checked_at: "2027-01-01T01:00:00Z".to_string(),
    };

    assert_eq!(
        pending_action_after_check(false, false, &available),
        PendingCheckAction::Preserve
    );
    assert_eq!(
        pending_action_after_check(false, false, &error_with_info),
        PendingCheckAction::Preserve
    );
    assert_eq!(
        pending_action_after_check(false, true, &error_no_info),
        PendingCheckAction::Clear
    );
    assert_eq!(
        pending_action_after_check(true, false, &available),
        PendingCheckAction::Replace
    );
    assert_eq!(
        pending_action_after_check(true, true, &available),
        PendingCheckAction::Replace
    );
    assert_eq!(
        pending_action_after_check(true, false, &up_to_date),
        PendingCheckAction::Clear
    );
}

#[test]
fn can_commit_download_rejects_skipped_or_replaced_downloads() {
    let info = sample_info("0.3.0");
    let downloading = UpdateStatus::Downloading {
        info: info.clone(),
        downloaded_bytes: 10,
        total_bytes: Some(100),
        progress_pct: 10,
    };

    assert!(can_commit_download(&downloading, true, "0.3.0"));
    assert!(!can_commit_download(&downloading, false, "0.3.0"));
    assert!(!can_commit_download(&downloading, true, "0.3.1"));
    assert!(!can_commit_download(&UpdateStatus::Idle, false, "0.3.0"));
    assert!(!can_commit_download(&UpdateStatus::Idle, true, "0.3.0"));
    assert!(!can_commit_download(
        &UpdateStatus::ReadyToInstall { info },
        true,
        "0.3.0"
    ));
}

#[test]
fn status_after_skip_rollback_avoids_stuck_in_flight_states() {
    let info = sample_info("0.3.0");
    assert_eq!(
        status_after_skip_rollback(UpdateStatus::Downloading {
            info: info.clone(),
            downloaded_bytes: 50,
            total_bytes: Some(100),
            progress_pct: 50,
        }),
        UpdateStatus::Available { info: info.clone() }
    );
    assert_eq!(
        status_after_skip_rollback(UpdateStatus::Checking),
        UpdateStatus::Idle
    );
    assert_eq!(
        status_after_skip_rollback(UpdateStatus::ReadyToInstall { info: info.clone() }),
        UpdateStatus::ReadyToInstall { info: info.clone() }
    );
    assert!(!should_restore_pending_on_skip_rollback(
        &UpdateStatus::Idle
    ));
    assert!(!should_restore_pending_on_skip_rollback(
        &UpdateStatus::Checking
    ));
    assert!(should_restore_pending_on_skip_rollback(
        &UpdateStatus::Available { info: info.clone() }
    ));
    assert!(should_restore_pending_on_skip_rollback(
        &UpdateStatus::ReadyToInstall { info: info.clone() }
    ));
    assert!(should_restore_pending_on_skip_rollback(
        &UpdateStatus::Error {
            message: "err".to_string(),
            info: Some(info),
        }
    ));
    assert!(!should_restore_pending_on_skip_rollback(
        &UpdateStatus::Error {
            message: "err".to_string(),
            info: None,
        }
    ));
}
