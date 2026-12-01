#![allow(unsafe_code)]

use std::ffi::{CStr, CString, c_char, c_double, c_int, c_void};
use std::path::Path;
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use libloading::Library;

#[cfg(target_os = "windows")]
const LC_NUMERIC: c_int = 4;
#[cfg(not(target_os = "windows"))]
const LC_NUMERIC: c_int = 1;

unsafe extern "C" {
    fn setlocale(category: c_int, locale: *const c_char) -> *const c_char;
}

#[repr(C)]
pub struct MpvHandle {
    _private: [u8; 0],
}

#[repr(C)]
pub struct MpvEvent {
    pub event_id: c_int,
    pub error: c_int,
    pub reply_userdata: u64,
    pub data: *mut c_void,
}

#[repr(C)]
pub struct MpvEventEndFile {
    pub reason: c_int,
    pub error: c_int,
    pub playlist_entry_id: i64,
    pub playlist_insert_id: i64,
    pub playlist_insert_num_entries: c_int,
}

pub const MPV_EVENT_NONE: c_int = 0;
pub const MPV_EVENT_SHUTDOWN: c_int = 1;
pub const MPV_EVENT_START_FILE: c_int = 6;
pub const MPV_EVENT_END_FILE: c_int = 7;
pub const MPV_EVENT_FILE_LOADED: c_int = 8;
pub const MPV_EVENT_PLAYBACK_RESTART: c_int = 21;

pub const MPV_END_FILE_REASON_EOF: c_int = 0;
pub const MPV_END_FILE_REASON_ERROR: c_int = 4;

type FnCreate = unsafe extern "C" fn() -> *mut MpvHandle;
type FnInitialize = unsafe extern "C" fn(*mut MpvHandle) -> c_int;
type FnSetOptionString =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type FnCommand = unsafe extern "C" fn(*mut MpvHandle, *const *const c_char) -> c_int;
type FnSetPropertyString =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type FnGetPropertyString = unsafe extern "C" fn(*mut MpvHandle, *const c_char) -> *mut c_char;
type FnFree = unsafe extern "C" fn(*mut c_void);
type FnWaitEvent = unsafe extern "C" fn(*mut MpvHandle, c_double) -> *const MpvEvent;
type FnTerminateDestroy = unsafe extern "C" fn(*mut MpvHandle);

struct MpvVtable {
    _lib: Library,
    create: FnCreate,
    initialize: FnInitialize,
    set_option_string: FnSetOptionString,
    command: FnCommand,
    set_property_string: FnSetPropertyString,
    get_property_string: FnGetPropertyString,
    free: FnFree,
    wait_event: FnWaitEvent,
    terminate_destroy: FnTerminateDestroy,
}

pub struct RawMpv {
    vt: Arc<MpvVtable>,
    handle: *mut MpvHandle,
}

// SAFETY: libmpv handle APIs are explicitly documented as thread-safe in libmpv >= 1.x.
unsafe impl Send for RawMpv {}
unsafe impl Sync for RawMpv {}

impl RawMpv {
    pub fn open_library(path: &Path) -> Result<Self> {
        let c_locale = CString::new("C")?;
        // SAFETY: Setting LC_NUMERIC to "C" is mandated by libmpv before mpv_create.
        unsafe {
            setlocale(LC_NUMERIC, c_locale.as_ptr());
        }

        // SAFETY: Loading a dynamic library verified by loader candidates.
        let lib = unsafe { Library::new(path) }
            .with_context(|| format!("unable to load libmpv from {}", path.display()))?;

        // SAFETY: Resolving standard stable libmpv C ABI symbols.
        let vt = unsafe {
            let create = *lib.get::<FnCreate>(b"mpv_create\0")?;
            let initialize = *lib.get::<FnInitialize>(b"mpv_initialize\0")?;
            let set_option_string = *lib.get::<FnSetOptionString>(b"mpv_set_option_string\0")?;
            let command = *lib.get::<FnCommand>(b"mpv_command\0")?;
            let set_property_string =
                *lib.get::<FnSetPropertyString>(b"mpv_set_property_string\0")?;
            let get_property_string =
                *lib.get::<FnGetPropertyString>(b"mpv_get_property_string\0")?;
            let free = *lib.get::<FnFree>(b"mpv_free\0")?;
            let wait_event = *lib.get::<FnWaitEvent>(b"mpv_wait_event\0")?;
            let terminate_destroy = *lib.get::<FnTerminateDestroy>(b"mpv_terminate_destroy\0")?;

            Arc::new(MpvVtable {
                _lib: lib,
                create,
                initialize,
                set_option_string,
                command,
                set_property_string,
                get_property_string,
                free,
                wait_event,
                terminate_destroy,
            })
        };

        // SAFETY: Invoking mpv_create on the loaded library.
        let handle = unsafe { (vt.create)() };
        if handle.is_null() {
            return Err(anyhow!("mpv_create returned null handle"));
        }

        Ok(Self { vt, handle })
    }

    pub fn set_option(&self, name: &str, value: &str) -> Result<()> {
        let k = CString::new(name)?;
        let v = CString::new(value)?;
        // SAFETY: Valid handle and null-terminated C strings.
        let rc = unsafe { (self.vt.set_option_string)(self.handle, k.as_ptr(), v.as_ptr()) };
        if rc < 0 {
            return Err(anyhow!("mpv_set_option_string({name}) failed: code {rc}"));
        }
        Ok(())
    }

    pub fn initialize(&self) -> Result<()> {
        // SAFETY: Valid initialized handle.
        let rc = unsafe { (self.vt.initialize)(self.handle) };
        if rc < 0 {
            return Err(anyhow!("mpv_initialize failed: code {rc}"));
        }
        Ok(())
    }

    pub fn command(&self, args: &[&str]) -> Result<()> {
        let cstrings: Vec<CString> = args
            .iter()
            .map(|a| CString::new(*a))
            .collect::<std::result::Result<Vec<_>, _>>()?;
        let mut ptrs: Vec<*const c_char> = cstrings.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(std::ptr::null());

        // SAFETY: Null-terminated array of valid C strings kept alive across call.
        let rc = unsafe { (self.vt.command)(self.handle, ptrs.as_ptr()) };
        if rc < 0 {
            return Err(anyhow!("mpv_command({args:?}) failed: code {rc}"));
        }
        Ok(())
    }

    pub fn set_property(&self, name: &str, value: &str) -> Result<()> {
        let k = CString::new(name)?;
        let v = CString::new(value)?;
        // SAFETY: Valid handle and C strings.
        let rc = unsafe { (self.vt.set_property_string)(self.handle, k.as_ptr(), v.as_ptr()) };
        if rc < 0 {
            return Err(anyhow!("mpv_set_property_string({name}) failed: code {rc}"));
        }
        Ok(())
    }

    pub fn get_property(&self, name: &str) -> Option<String> {
        let k = CString::new(name).ok()?;
        // SAFETY: Valid handle; returned buffer is freed with mpv_free.
        let raw = unsafe { (self.vt.get_property_string)(self.handle, k.as_ptr()) };
        if raw.is_null() {
            return None;
        }
        let text = unsafe { CStr::from_ptr(raw) }
            .to_string_lossy()
            .into_owned();
        unsafe { (self.vt.free)(raw.cast::<c_void>()) };
        Some(text)
    }

    pub fn poll_event(&self, timeout_secs: f64) -> (c_int, Option<(c_int, c_int)>) {
        // SAFETY: Valid handle; pointer returned by mpv_wait_event is valid until next call.
        let ev_ptr = unsafe { (self.vt.wait_event)(self.handle, timeout_secs) };
        if ev_ptr.is_null() {
            return (MPV_EVENT_NONE, None);
        }
        let ev = unsafe { &*ev_ptr };
        let end_file = if ev.event_id == MPV_EVENT_END_FILE && !ev.data.is_null() {
            let ef = unsafe { &*(ev.data.cast::<MpvEventEndFile>()) };
            Some((ef.reason, ef.error))
        } else {
            None
        };
        (ev.event_id, end_file)
    }
}

impl Drop for RawMpv {
    fn drop(&mut self) {
        if !self.handle.is_null() {
            // SAFETY: Destroys libmpv handle exactly once on drop.
            unsafe { (self.vt.terminate_destroy)(self.handle) };
            self.handle = std::ptr::null_mut();
        }
    }
}
