use std::time::Duration;

use chrono::DateTime;
use musick_core::net::releases::{extract_release_notes, normalize_version, parse_github_release};
use reqwest::header::{ACCEPT, HeaderMap, HeaderValue, USER_AGENT};
use tauri::AppHandle;
use tauri_plugin_updater::UpdaterExt;
use tokio_util::sync::CancellationToken;

use crate::state::AppState;

use super::{GITHUB_RELEASES_API_BASE, UpdateInfo, sanitize_release_url};

const NOTES_FETCH_TIMEOUT: Duration = Duration::from_secs(5);

fn github_headers(current_version: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(
        ACCEPT,
        HeaderValue::from_static("application/vnd.github+json"),
    );
    if let Ok(ua) = HeaderValue::from_str(&format!("musick/{current_version}")) {
        headers.insert(USER_AGENT, ua);
    }
    headers
}

async fn fetch_github_release_notes(
    state: &AppState,
    version: &str,
    current_version: &str,
) -> Option<String> {
    let url = format!("{GITHUB_RELEASES_API_BASE}/tags/v{version}");
    let headers = github_headers(current_version);
    let cancel = CancellationToken::new();
    let res = tokio::time::timeout(
        NOTES_FETCH_TIMEOUT,
        state
            .net
            .get_json_with_headers(&url, Some(headers), Some(&cancel)),
    )
    .await;
    match res {
        Ok(Ok(payload)) => extract_release_notes(&payload),
        Ok(Err(_)) => None,
        Err(_) => {
            cancel.cancel();
            None
        }
    }
}

pub async fn check_self_update(
    state: &AppState,
    app: &AppHandle,
    current_version: &str,
) -> Result<Option<(tauri_plugin_updater::Update, UpdateInfo)>, String> {
    let updater = app
        .updater()
        .map_err(|e| format!("failed to initialize updater: {e}"))?;
    let maybe_update = updater
        .check()
        .await
        .map_err(|e| format!("failed to check for updates: {e}"))?;
    let Some(update) = maybe_update else {
        return Ok(None);
    };

    let version = normalize_version(&update.version).unwrap_or_else(|| update.version.clone());
    let pub_date = update
        .date
        .and_then(|d| DateTime::from_timestamp(d.unix_timestamp(), 0))
        .map(|dt| dt.to_rfc3339());
    let fallback_notes = update.body.as_deref().map_or_default(str::trim).to_string();
    let notes = fetch_github_release_notes(state, &version, current_version)
        .await
        .unwrap_or(fallback_notes);
    let release_url = sanitize_release_url(None, &version);

    Ok(Some((
        update,
        UpdateInfo {
            current_version: current_version.to_string(),
            version,
            pub_date,
            notes,
            release_url,
        },
    )))
}

pub async fn check_github_latest(
    state: &AppState,
    current_version: &str,
) -> Result<Option<UpdateInfo>, String> {
    let url = format!("{GITHUB_RELEASES_API_BASE}/latest");
    let headers = github_headers(current_version);
    let payload = state
        .net
        .get_json_with_headers(&url, Some(headers), None)
        .await
        .map_err(|e| format!("failed to check for updates: {e}"))?;
    let Some(meta) = parse_github_release(&payload, current_version) else {
        return Ok(None);
    };
    let release_url = sanitize_release_url(Some(&meta.release_url), &meta.version);
    Ok(Some(UpdateInfo {
        current_version: current_version.to_string(),
        version: meta.version,
        pub_date: meta.pub_date,
        notes: meta.notes,
        release_url,
    }))
}
