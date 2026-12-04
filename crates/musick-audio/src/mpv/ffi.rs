#![allow(unsafe_code)]

use std::ffi::{CStr, CString, c_char, c_double, c_int, c_void};
use std::path::Path;
use std::sync::Arc;

use anyhow::{Context, Result, anyhow};
use libloading::Library;

pub use super::types::{
    MPV_END_FILE_REASON_EOF, MPV_END_FILE_REASON_ERROR, MPV_EVENT_END_FILE, MPV_EVENT_FILE_LOADED,
    MPV_EVENT_NONE, MPV_EVENT_PLAYBACK_RESTART, MPV_EVENT_PROPERTY_CHANGE, MPV_EVENT_SHUTDOWN,
    MPV_EVENT_START_FILE, MPV_FORMAT_DOUBLE, MPV_FORMAT_FLAG, MPV_FORMAT_INT64, MPV_FORMAT_STRING,
    MpvPolledEvent, MpvPropValue,
};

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

/// First two fields of `mpv_event_end_file` are ABI-identical across libmpv 1.x and 2.x.
/// Reading only this header avoids out-of-bounds reads on legacy `libmpv.so.1` builds.
#[repr(C)]
struct MpvEventEndFileHead {
    reason: c_int,
    error: c_int,
}

#[repr(C)]
struct MpvEventProperty {
    name: *const c_char,
    format: c_int,
    data: *mut c_void,
}

type FnCreate = unsafe extern "C" fn() -> *mut MpvHandle;
type FnInitialize = unsafe extern "C" fn(*mut MpvHandle) -> c_int;
type FnSetOptionString =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type FnCommand = unsafe extern "C" fn(*mut MpvHandle, *const *const c_char) -> c_int;
type FnSetPropertyString =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type FnGetPropertyString = unsafe extern "C" fn(*mut MpvHandle, *const c_char) -> *mut c_char;
type FnObserveProperty = unsafe extern "C" fn(*mut MpvHandle, u64, *const c_char, c_int) -> c_int;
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
    observe_property: FnObserveProperty,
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
            let observe_property = *lib.get::<FnObserveProperty>(b"mpv_observe_property\0")?;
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
                observe_property,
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

    pub fn observe_property(&self, userdata: u64, name: &str, format: c_int) -> Result<()> {
        let k = CString::new(name)?;
        // SAFETY: Valid handle and null-terminated property name.
        let rc = unsafe { (self.vt.observe_property)(self.handle, userdata, k.as_ptr(), format) };
        if rc < 0 {
            return Err(anyhow!("mpv_observe_property({name}) failed: code {rc}"));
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

    pub fn poll_event(&self, timeout_secs: f64) -> MpvPolledEvent {
        // SAFETY: Valid handle; pointer returned by mpv_wait_event is valid until next call.
        let ev_ptr = unsafe { (self.vt.wait_event)(self.handle, timeout_secs) };
        if ev_ptr.is_null() {
            return MpvPolledEvent::None;
        }
        let ev = unsafe { &*ev_ptr };
        match ev.event_id {
            MPV_EVENT_NONE => MpvPolledEvent::None,
            MPV_EVENT_SHUTDOWN => MpvPolledEvent::Shutdown,
            MPV_EVENT_START_FILE => MpvPolledEvent::StartFile,
            MPV_EVENT_FILE_LOADED => MpvPolledEvent::FileLoaded,
            MPV_EVENT_PLAYBACK_RESTART => MpvPolledEvent::PlaybackRestart,
            MPV_EVENT_END_FILE if !ev.data.is_null() => {
                // SAFETY: First two c_int fields are identical in libmpv 1.x and 2.x.
                let head = unsafe { &*(ev.data.cast::<MpvEventEndFileHead>()) };
                MpvPolledEvent::EndFile {
                    reason: head.reason,
                    error: head.error,
                }
            }
            MPV_EVENT_PROPERTY_CHANGE if !ev.data.is_null() => {
                // SAFETY: `ev.data` points to `mpv_event_property` for MPV_EVENT_PROPERTY_CHANGE.
                let prop = unsafe { &*(ev.data.cast::<MpvEventProperty>()) };
                let value = decode_prop_value(prop);
                MpvPolledEvent::PropertyChange {
                    userdata: ev.reply_userdata,
                    value,
                }
            }
            _ => MpvPolledEvent::Other,
        }
    }
}

unsafe fn decode_str_ptr(ptr: *const c_char) -> Option<String> {
    if ptr.is_null() {
        None
    } else {
        Some(
            unsafe { CStr::from_ptr(ptr) }
                .to_string_lossy()
                .into_owned(),
        )
    }
}

fn decode_prop_value(prop: &MpvEventProperty) -> MpvPropValue {
    if prop.data.is_null() {
        return MpvPropValue::None;
    }
    // SAFETY: `prop.data` matches `prop.format` per libmpv contract.
    unsafe {
        match prop.format {
            MPV_FORMAT_FLAG => MpvPropValue::Flag(*(prop.data.cast::<c_int>()) != 0),
            MPV_FORMAT_INT64 => MpvPropValue::Int64(*(prop.data.cast::<i64>())),
            MPV_FORMAT_DOUBLE => MpvPropValue::Double(*(prop.data.cast::<c_double>())),
            MPV_FORMAT_STRING => decode_str_ptr(*(prop.data.cast::<*const c_char>()))
                .map_or(MpvPropValue::None, MpvPropValue::String),
            _ => MpvPropValue::None,
        }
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
