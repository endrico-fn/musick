use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(target_os = "linux")]
use libloading::Library;
use tauri::menu::{MenuBuilder, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::playback_ops;
use crate::state::AppState;

/// Sonames dlopened by `libappindicator-sys`, including the unversioned names
/// its `backcompat` feature tries, in the exact crate lookup order.
#[cfg(target_os = "linux")]
const TRAY_SONAMES: &[&str] = &[
    "libayatana-appindicator3.so.1",
    "libappindicator3.so.1",
    "libayatana-appindicator3.so",
    "libappindicator3.so",
];

/// Tray runtime sonames shipped under `resources/` in self-contained bundles,
/// ordered so each `DT_NEEDED` dependency loads before its dependents.
///
/// On glibc, preloading each DSO by absolute path registers its `DT_SONAME` in
/// the process link map so subsequent `dlopen` calls reuse the bundled copies
/// instead of pulling host libraries built against a newer GLib.
#[cfg(target_os = "linux")]
const BUNDLED_TRAY_LIBS: &[&str] = &[
    "libdbusmenu-glib.so.4",
    "libdbusmenu-gtk3.so.4",
    "libayatana-ido3-0.4.so.0",
    "libayatana-indicator3.so.7",
    "libayatana-appindicator3.so.1",
];

static TRAY_AVAILABLE: AtomicBool = AtomicBool::new(false);

/// Whether a working system tray was initialized for this process.
pub fn is_available() -> bool {
    TRAY_AVAILABLE.load(Ordering::Relaxed)
}

/// First soname the loader can resolve, preserving the crate's lookup order.
#[cfg(target_os = "linux")]
fn select_loadable_tray_lib(load: impl Fn(&str) -> bool) -> Option<&'static str> {
    for &name in TRAY_SONAMES {
        if load(name) {
            return Some(name);
        }
    }
    None
}

#[cfg(target_os = "linux")]
#[allow(unsafe_code)] // dlopen probe only; no symbols are read.
fn system_tray_lib_available() -> bool {
    select_loadable_tray_lib(|name| {
        // SAFETY: loading a well-known soname is safe; the handle is dropped
        // immediately and the real tray loader reopens the same library.
        unsafe { Library::new(name) }.is_ok()
    })
    .is_some()
}

#[cfg(target_os = "linux")]
fn ensure_tray_lib(app: &AppHandle) -> bool {
    if std::env::var_os("APPIMAGE").is_some() {
        preload_bundled_tray_libs(app);
        return system_tray_lib_available();
    }
    if system_tray_lib_available() {
        return true;
    }
    preload_bundled_tray_libs(app);
    system_tray_lib_available()
}

/// Preloads the tray stack shipped inside the bundle by absolute path in
/// dependency order.
///
/// The tray crate resolves its library by bare soname, so on rolling distros it
/// can bind to a host build whose transitive dependencies (such as
/// `libdbusmenu-glib.so.4`) require a newer GLib than the one bundled with the
/// AppImage. Loading the bundled copies first registers their `DT_SONAME`s so
/// both dependent preloads and the later bare-soname `dlopen` reuse them.
#[cfg(target_os = "linux")]
#[allow(unsafe_code)] // dlopen of files from the app's own resource directory.
fn preload_bundled_tray_libs(app: &AppHandle) {
    let Ok(resource_dir) = app.path().resource_dir() else {
        return;
    };
    let res_subdir = resource_dir.join("resources");
    let lib_dir = if res_subdir.is_dir() {
        res_subdir
    } else {
        resource_dir
    };
    for name in BUNDLED_TRAY_LIBS {
        let path = lib_dir.join(name);
        if !path.is_file() {
            continue;
        }
        // SAFETY: `path` is a library shipped in the release resource dir; only
        // loading is requested, no symbols are accessed. The handle is leaked
        // intentionally so the object stays resident for the whole process.
        if let Ok(lib) = unsafe { Library::new(&path) } {
            std::mem::forget(lib);
        }
    }
}

pub fn setup_tray(app: &AppHandle) -> anyhow::Result<()> {
    #[cfg(target_os = "linux")]
    if !ensure_tray_lib(app) {
        anyhow::bail!(
            "system tray unavailable: no compatible ayatana-appindicator/appindicator library could be loaded"
        );
    }

    let show = MenuItem::with_id(app, "show", "Show musick", true, None::<&str>)?;
    let play_pause = MenuItem::with_id(app, "toggle", "Play / Pause", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Next Track", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", "Previous Track", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    let menu = MenuBuilder::new(app)
        .item(&show)
        .separator()
        .item(&play_pause)
        .item(&next)
        .item(&prev)
        .separator()
        .item(&quit)
        .build()?;

    let mut builder = TrayIconBuilder::with_id("musick-tray")
        .tooltip("musick")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|handle, event| {
            handle_tray_menu(handle, event.id.as_ref());
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    let _ = builder.build(app)?;
    TRAY_AVAILABLE.store(true, Ordering::Relaxed);
    Ok(())
}

fn handle_tray_menu(app: &AppHandle, id: &str) {
    match id {
        "show" => focus_main_window(app),
        "toggle" => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app_c.state::<AppState>();
                let _ = playback_ops::toggle_play_pause(&state, &app_c).await;
            });
        }
        "next" => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app_c.state::<AppState>();
                let _ = playback_ops::next_track(&state, &app_c, true).await;
            });
        }
        "prev" => {
            let app_c = app.clone();
            tauri::async_runtime::spawn(async move {
                let state = app_c.state::<AppState>();
                let _ = playback_ops::prev_track(&state, &app_c).await;
            });
        }
        "quit" => {
            let state = app.state::<AppState>();
            state.shutdown_cleanly();
            app.exit(0);
        }
        _ => {}
    }
}

pub fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tray_preflight_tests {
    use super::{BUNDLED_TRAY_LIBS, select_loadable_tray_lib};

    #[test]
    fn selects_first_loadable_soname_in_crate_order() {
        let picked = select_loadable_tray_lib(|name| name == "libayatana-appindicator3.so.1");
        assert_eq!(picked, Some("libayatana-appindicator3.so.1"));
    }

    #[test]
    fn skips_unavailable_names_and_returns_first_later_match() {
        let picked = select_loadable_tray_lib(|name| name == "libappindicator3.so");
        assert_eq!(picked, Some("libappindicator3.so"));
    }

    #[test]
    fn returns_none_when_every_soname_fails() {
        assert_eq!(select_loadable_tray_lib(|_| false), None);
    }

    #[test]
    fn preloads_tray_dependencies_before_dependents() {
        let pos = |name: &str| BUNDLED_TRAY_LIBS.iter().position(|&lib| lib == name);
        assert!(matches!(
            (
                pos("libdbusmenu-glib.so.4"),
                pos("libdbusmenu-gtk3.so.4"),
                pos("libayatana-appindicator3.so.1"),
            ),
            (Some(glib), Some(gtk), Some(app)) if glib < gtk && gtk < app
        ));
        assert!(matches!(
            (
                pos("libayatana-ido3-0.4.so.0"),
                pos("libayatana-indicator3.so.7"),
            ),
            (Some(ido), Some(ind)) if ido < ind
        ));
    }
}
