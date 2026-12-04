use musick_core::domain::{SearchFilter, SearchResults, SearchSuggestion};
use tauri::State;
use tokio_util::sync::CancellationToken;

use crate::state::AppState;

#[tauri::command]
pub async fn get_suggestions(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<SearchSuggestion>, String> {
    let token = CancellationToken::new();
    {
        let mut guard = state.suggest_cancel.lock().await;
        if let Some(prev) = guard.replace(token.clone()) {
            prev.cancel();
        }
    }

    let db = state.db.clone();
    let q_local = query.clone();
    let mut merged = tokio::task::spawn_blocking(move || db.local_suggestions(&q_local, 4))
        .await
        .ok()
        .and_then(Result::ok)
        .unwrap_or_default();

    if !query.trim().is_empty()
        && let Ok(remote) = state.innertube.suggest(&query, Some(&token)).await
    {
        for item in remote {
            if !merged
                .iter()
                .any(|existing| existing.query.eq_ignore_ascii_case(&item.query))
            {
                merged.push(item);
            }
        }
    }

    merged.truncate(10);
    Ok(merged)
}

#[tauri::command]
pub async fn search_catalog(
    state: State<'_, AppState>,
    query: String,
    filter: SearchFilter,
) -> Result<SearchResults, String> {
    let db = state.db.clone();
    let q_rec = query.clone();
    let _ = tokio::task::spawn_blocking(move || db.record_search(&q_rec)).await;
    state
        .innertube
        .search(&query, filter)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn search_more(
    state: State<'_, AppState>,
    query: String,
    filter: SearchFilter,
    continuation: String,
) -> Result<SearchResults, String> {
    state
        .innertube
        .search_more(&query, filter, &continuation)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn clear_recent_searches(state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || db.clear_recent_searches())
        .await
        .map_err(|e| format!("database worker error: {e}"))?
        .map_err(|e| e.to_string())
}
