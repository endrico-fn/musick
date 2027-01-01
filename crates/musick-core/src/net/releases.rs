use semver::Version;
use serde_json::Value;

const GITHUB_RELEASES_TAG_BASE: &str = "https://github.com/endrico-fn/musick/releases/tag";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReleaseMetadata {
    pub version: String,
    pub pub_date: Option<String>,
    pub notes: String,
    pub release_url: String,
}

fn parse_semver(raw: &str) -> Option<Version> {
    let trimmed = raw.trim();
    let stripped = trimmed.strip_prefix(['v', 'V']).unwrap_or(trimmed);
    Version::parse(stripped).ok()
}

pub fn normalize_version(raw: &str) -> Option<String> {
    parse_semver(raw).map(|ver| ver.to_string())
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    let (Some(current_ver), Some(candidate_ver)) = (parse_semver(current), parse_semver(candidate))
    else {
        return false;
    };
    if !candidate_ver.pre.is_empty() {
        return false;
    }
    candidate_ver > current_ver
}

pub fn extract_release_notes(payload: &Value) -> Option<String> {
    payload
        .get("body")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|body| !body.is_empty())
        .map(str::to_string)
}

pub fn parse_github_release(payload: &Value, current_version: &str) -> Option<ReleaseMetadata> {
    if payload
        .get("draft")
        .and_then(Value::as_bool)
        .unwrap_or(false)
        || payload
            .get("prerelease")
            .and_then(Value::as_bool)
            .unwrap_or(false)
    {
        return None;
    }

    let tag_name = payload.get("tag_name").and_then(Value::as_str)?;
    let version = normalize_version(tag_name)?;
    if !is_newer_version(current_version, &version) {
        return None;
    }

    let pub_date = payload
        .get("published_at")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|date| !date.is_empty())
        .map(str::to_string);

    let notes = extract_release_notes(payload).unwrap_or_default();

    let release_url = payload
        .get("html_url")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|url| !url.is_empty())
        .map_or_else(
            || format!("{GITHUB_RELEASES_TAG_BASE}/v{version}"),
            str::to_string,
        );

    Some(ReleaseMetadata {
        version,
        pub_date,
        notes,
        release_url,
    })
}
