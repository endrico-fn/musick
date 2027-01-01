use musick_core::net::releases::{
    extract_release_notes, is_newer_version, normalize_version, parse_github_release,
};
use musick_core::storage::{AppConfig, AppPaths};
use serde_json::json;
use tempfile::tempdir;

#[test]
fn app_config_defaults_and_normalizes_update_fields() {
    let dir = tempdir().ok();
    assert!(dir.is_some());
    let Some(dir) = dir else { return };
    let paths = AppPaths::from_root(dir.path());
    assert!(paths.ensure_dirs().is_ok());

    let default_cfg = AppConfig::load(&paths);
    assert!(default_cfg.auto_check_updates);
    assert_eq!(default_cfg.skipped_update_version, None);

    assert!(
        std::fs::write(
            paths.config_file(),
            "auto_check_updates = false\nskipped_update_version = \"  v0.3.0  \"\n",
        )
        .is_ok()
    );
    let loaded = AppConfig::load(&paths);
    assert!(!loaded.auto_check_updates);
    assert_eq!(loaded.skipped_update_version.as_deref(), Some("0.3.0"));

    assert!(std::fs::write(paths.config_file(), "skipped_update_version = \"   \"\n").is_ok());
    let blank = AppConfig::load(&paths);
    assert_eq!(blank.skipped_update_version, None);
}

#[test]
fn semver_comparison_and_github_release_filtering() {
    assert_eq!(normalize_version("v0.3.0"), Some("0.3.0".to_string()));
    assert_eq!(normalize_version("  V1.2.3  "), Some("1.2.3".to_string()));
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

    let fallback_url = json!({
        "tag_name": "v0.3.1",
        "draft": false,
        "prerelease": false,
        "body": "  Notes here  "
    });
    let parsed_fallback = parse_github_release(&fallback_url, "0.2.0");
    assert!(parsed_fallback.is_some());
    if let Some(meta) = parsed_fallback {
        assert_eq!(meta.version, "0.3.1");
        assert_eq!(meta.pub_date, None);
        assert_eq!(meta.notes, "Notes here");
        assert_eq!(
            meta.release_url,
            "https://github.com/endrico-fn/musick/releases/tag/v0.3.1"
        );
    }
}
