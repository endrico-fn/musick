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
            // Tauri preserves the `resources/` glob prefix in release bundles,
            // so shipped libraries land in `<resource_dir>/resources/`.
            for dir in [res.to_path_buf(), res.join("resources")] {
                paths.push(dir.join("libmpv.so.2"));
                paths.push(dir.join("libmpv.so.1"));
                paths.push(dir.join("libmpv.so"));
            }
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
mod loader_path_tests {
    use std::path::PathBuf;

    use super::candidate_paths;

    #[test]
    fn includes_resources_subdir_for_bundled_libmpv() {
        let resource_dir = PathBuf::from("/opt/musick/usr/lib/musick");
        let paths = candidate_paths(Some(&resource_dir));
        assert!(
            paths.iter().any(|p| p.ends_with("resources/libmpv.so.2")),
            "expected a resources/libmpv.so.2 candidate, got {paths:?}"
        );
    }

    #[test]
    fn includes_versioned_resources_candidates() {
        let resource_dir = PathBuf::from("/opt/musick/usr/lib/musick");
        let paths = candidate_paths(Some(&resource_dir));
        for soname in ["libmpv.so.2", "libmpv.so.1", "libmpv.so"] {
            let expected = PathBuf::from("resources").join(soname);
            assert!(
                paths.iter().any(|p| p.ends_with(&expected)),
                "missing {expected:?} in {paths:?}"
            );
        }
    }
}
