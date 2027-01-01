#[cfg(target_os = "linux")]
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use anyhow::Result;
use directories::ProjectDirs;

static ATOMIC_TMP_SEQ: AtomicU64 = AtomicU64::new(0);

/// Strict XDG Base Directory (Linux) & Known Folder (Windows) path resolver.
#[derive(Debug, Clone)]
pub struct AppPaths {
    pub config_dir: PathBuf,
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub state_dir: PathBuf,
}

impl AppPaths {
    pub fn resolve() -> Self {
        #[cfg(target_os = "linux")]
        {
            Self::resolve_xdg()
        }
        #[cfg(not(target_os = "linux"))]
        {
            Self::resolve_standard()
        }
    }

    pub fn from_root(root: &Path) -> Self {
        Self {
            config_dir: root.join("config"),
            data_dir: root.join("data"),
            cache_dir: root.join("cache"),
            state_dir: root.join("state"),
        }
    }

    #[cfg(target_os = "linux")]
    fn resolve_xdg() -> Self {
        let proj = ProjectDirs::from("dev", "musick", "musick");
        let home = env::var_os("HOME").map_or_else(|| PathBuf::from("."), PathBuf::from);

        let config_dir = env_dir("XDG_CONFIG_HOME")
            .map(|d| d.join("musick"))
            .or_else(|| proj.as_ref().map(|p| p.config_dir().to_path_buf()))
            .unwrap_or_else(|| home.join(".config/musick"));

        let data_dir = env_dir("XDG_DATA_HOME")
            .map(|d| d.join("musick"))
            .or_else(|| proj.as_ref().map(|p| p.data_local_dir().to_path_buf()))
            .unwrap_or_else(|| home.join(".local/share/musick"));

        let cache_dir = env_dir("XDG_CACHE_HOME")
            .map(|d| d.join("musick"))
            .or_else(|| proj.as_ref().map(|p| p.cache_dir().to_path_buf()))
            .unwrap_or_else(|| home.join(".cache/musick"));

        let state_dir = env_dir("XDG_STATE_HOME")
            .map(|d| d.join("musick"))
            .or_else(|| proj.as_ref().and_then(|p| p.state_dir().map(PathBuf::from)))
            .unwrap_or_else(|| home.join(".local/state/musick"));

        Self {
            config_dir,
            data_dir,
            cache_dir,
            state_dir,
        }
    }

    #[cfg(not(target_os = "linux"))]
    fn resolve_standard() -> Self {
        let proj = ProjectDirs::from("dev", "musick", "musick");
        let config_dir = proj.as_ref().map_or_else(
            || PathBuf::from("musick/config"),
            |p| p.config_dir().to_path_buf(),
        );
        let data_dir = proj.as_ref().map_or_else(
            || PathBuf::from("musick/data"),
            |p| p.data_local_dir().to_path_buf(),
        );
        let base_root = data_dir
            .parent()
            .map_or_else(|| PathBuf::from("musick"), Path::to_path_buf);
        let cache_dir = proj
            .as_ref()
            .map_or_else(|| base_root.join("cache"), |p| p.cache_dir().to_path_buf());
        let state_dir = proj
            .as_ref()
            .and_then(|p| p.state_dir().map(PathBuf::from))
            .unwrap_or_else(|| base_root.join("state"));

        Self {
            config_dir,
            data_dir,
            cache_dir,
            state_dir,
        }
    }

    pub fn ensure_dirs(&self) -> Result<()> {
        fs::create_dir_all(&self.config_dir)?;
        fs::create_dir_all(&self.data_dir)?;
        fs::create_dir_all(&self.cache_dir)?;
        fs::create_dir_all(self.catalog_cache_dir())?;
        fs::create_dir_all(&self.state_dir)?;
        fs::create_dir_all(self.downloads_dir())?;
        Ok(())
    }

    pub fn catalog_cache_dir(&self) -> PathBuf {
        self.cache_dir.join("catalog")
    }

    pub fn config_file(&self) -> PathBuf {
        self.config_dir.join("config.toml")
    }

    pub fn database_file(&self) -> PathBuf {
        self.data_dir.join("library.sqlite3")
    }

    pub fn bin_dir(&self) -> PathBuf {
        self.data_dir.join("bin")
    }

    pub fn downloads_dir(&self) -> PathBuf {
        self.data_dir.join("downloads")
    }

    pub fn downloads_usage_bytes(&self) -> u64 {
        dir_size_bytes(&self.downloads_dir())
    }

    pub fn session_file(&self) -> PathBuf {
        self.state_dir.join("session.json")
    }

    pub fn cache_usage_bytes(&self) -> u64 {
        dir_size_bytes(&self.cache_dir)
    }

    pub fn clear_disk_cache(&self) -> Result<()> {
        if let Ok(entries) = fs::read_dir(&self.cache_dir) {
            for entry in entries.filter_map(std::result::Result::ok) {
                let path = entry.path();
                if path.is_dir() {
                    let _ = fs::remove_dir_all(&path);
                } else {
                    let _ = fs::remove_file(&path);
                }
            }
        }
        Ok(())
    }
}

/// Atomically writes `content` to `path` via sibling temp file + rename so crashes never
/// truncate `config.toml` or `session.json`. On Windows, uses backup-swap to avoid data loss.
pub(crate) fn atomic_write(path: &Path, content: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let seq = ATOMIC_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let stem = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("musick");
    let pid = std::process::id();
    let tmp_path = path.with_file_name(format!(".{stem}.tmp.{pid}.{seq}"));
    fs::write(&tmp_path, content)?;

    if let Err(rename_err) = fs::rename(&tmp_path, path) {
        if cfg!(target_os = "windows") && path.exists() {
            let bak_path = path.with_file_name(format!(".{stem}.bak.{pid}.{seq}"));
            let moved_old = fs::rename(path, &bak_path).is_ok();
            match fs::rename(&tmp_path, path) {
                Ok(()) => {
                    if moved_old {
                        let _ = fs::remove_file(&bak_path);
                    }
                }
                Err(err) => {
                    if moved_old {
                        let _ = fs::rename(&bak_path, path);
                    }
                    let _ = fs::remove_file(&tmp_path);
                    return Err(err.into());
                }
            }
        } else {
            let _ = fs::remove_file(&tmp_path);
            return Err(rename_err.into());
        }
    }
    Ok(())
}

fn dir_size_bytes(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    entries
        .filter_map(std::result::Result::ok)
        .map(|entry| {
            let p = entry.path();
            if p.is_dir() {
                dir_size_bytes(&p)
            } else {
                entry.metadata().map_or(0, |m| m.len())
            }
        })
        .sum()
}

#[cfg(target_os = "linux")]
fn env_dir(var: &str) -> Option<PathBuf> {
    env::var_os(var)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
}
