use std::path::{Path, PathBuf};

use anyhow::{Result, anyhow};

use super::ffi::RawMpv;

pub fn open_libmpv(resource_dir: Option<&Path>) -> Result<RawMpv> {
    let candidates = candidate_paths(resource_dir);
    let mut errors = Vec::new();

    for path in candidates {
        match RawMpv::open_library(&path) {
            Ok(mpv) => return Ok(mpv),
            Err(err) => errors.push(format!("{}: {err}", path.display())),
        }
    }

    Err(anyhow!(
        "failed to load bundled or system libmpv ({})",
        errors.join("; ")
    ))
}

fn candidate_paths(resource_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    // Windows: only load from trusted application/resource directories (never bare CWD DLL).
    #[cfg(target_os = "windows")]
    {
        if let Some(res) = resource_dir {
            paths.push(res.join("libmpv-2.dll"));
            paths.push(res.join("mpv-2.dll"));
        }
        if let Ok(exe) = std::env::current_exe()
            && let Some(parent) = exe.parent()
        {
            paths.push(parent.join("libmpv-2.dll"));
            paths.push(parent.join("resources").join("libmpv-2.dll"));
        }
    }

    // Linux: prefer system libmpv first so FFmpeg ABI matches across Arch, Fedora, Debian, NixOS.
    #[cfg(not(target_os = "windows"))]
    {
        paths.push(PathBuf::from("libmpv.so.2"));
        paths.push(PathBuf::from("libmpv.so.1"));
        paths.push(PathBuf::from("libmpv.so"));
        if let Some(res) = resource_dir {
            paths.push(res.join("libmpv.so.2"));
            paths.push(res.join("libmpv.so.1"));
            paths.push(res.join("libmpv.so"));
            paths.push(res.join("resources").join("libmpv.so.2"));
            paths.push(res.join("resources").join("libmpv.so.1"));
            paths.push(res.join("resources").join("libmpv.so"));
        }
        if let Ok(exe) = std::env::current_exe()
            && let Some(parent) = exe.parent()
        {
            paths.push(parent.join("libmpv.so.2"));
            paths.push(parent.join("../lib/libmpv.so.2"));
        }
    }

    paths
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(target_os = "windows"))]
    #[test]
    fn linux_candidate_paths_include_bundled_resources_subdir() {
        let res = Path::new("/opt/musick/lib/musick");
        let paths = candidate_paths(Some(res));
        assert!(paths.contains(&res.join("resources").join("libmpv.so.2")));
        assert!(paths.contains(&res.join("resources").join("libmpv.so.1")));
        assert!(paths.contains(&res.join("resources").join("libmpv.so")));
    }
}
