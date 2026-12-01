#[cfg(target_os = "linux")]
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::Result;
use directories::ProjectDirs;

/// Strict XDG Base Directory (Linux) & Known Folder (Windows) path resolver.
///
/// Linux:
/// - config: `$XDG_CONFIG_HOME/musick` (`~/.config/musick`)
/// - data:   `$XDG_DATA_HOME/musick` (`~/.local/share/musick`)
/// - cache:  `$XDG_CACHE_HOME/musick` (`~/.cache/musick`)
/// - state:  `$XDG_STATE_HOME/musick` (`~/.local/state/musick`)
///
/// Windows:
/// - config: `%APPDATA%\musick`
/// - data:   `%LOCALAPPDATA%\musick\data`
/// - cache:  `%LOCALAPPDATA%\musick\cache`
/// - state:  `%LOCALAPPDATA%\musick\state`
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
        let local_root = proj.as_ref().map_or_else(
            || PathBuf::from("musick"),
            |p| p.data_local_dir().to_path_buf(),
        );
        let cache_dir = proj
            .as_ref()
            .map_or_else(|| local_root.join("cache"), |p| p.cache_dir().to_path_buf());

        Self {
            config_dir,
            data_dir: local_root.join("data"),
            cache_dir,
            state_dir: local_root.join("state"),
        }
    }

    pub fn ensure_dirs(&self) -> Result<()> {
        fs::create_dir_all(&self.config_dir)?;
        fs::create_dir_all(&self.data_dir)?;
        fs::create_dir_all(&self.cache_dir)?;
        fs::create_dir_all(&self.state_dir)?;
        fs::create_dir_all(self.images_cache_dir())?;
        fs::create_dir_all(self.logs_dir())?;
        Ok(())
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

    pub fn images_cache_dir(&self) -> PathBuf {
        self.cache_dir.join("images")
    }

    pub fn webview_cache_dir(&self) -> PathBuf {
        self.cache_dir.join("webview")
    }

    pub fn session_file(&self) -> PathBuf {
        self.state_dir.join("session.json")
    }

    pub fn logs_dir(&self) -> PathBuf {
        self.state_dir.join("logs")
    }
}

#[cfg(target_os = "linux")]
fn env_dir(var: &str) -> Option<PathBuf> {
    env::var_os(var)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
}
