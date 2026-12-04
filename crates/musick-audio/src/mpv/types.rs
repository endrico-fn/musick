use std::ffi::c_int;

pub const MPV_EVENT_NONE: c_int = 0;
pub const MPV_EVENT_SHUTDOWN: c_int = 1;
pub const MPV_EVENT_START_FILE: c_int = 6;
pub const MPV_EVENT_END_FILE: c_int = 7;
pub const MPV_EVENT_FILE_LOADED: c_int = 8;
pub const MPV_EVENT_PLAYBACK_RESTART: c_int = 21;
pub const MPV_EVENT_PROPERTY_CHANGE: c_int = 22;

pub const MPV_END_FILE_REASON_EOF: c_int = 0;
pub const MPV_END_FILE_REASON_ERROR: c_int = 4;

pub const MPV_FORMAT_STRING: c_int = 1;
pub const MPV_FORMAT_FLAG: c_int = 3;
pub const MPV_FORMAT_INT64: c_int = 4;
pub const MPV_FORMAT_DOUBLE: c_int = 5;

#[derive(Debug, Clone)]
pub enum MpvPropValue {
    None,
    Flag(bool),
    Int64(i64),
    Double(f64),
    String(String),
}

#[derive(Debug, Clone)]
pub enum MpvPolledEvent {
    None,
    Shutdown,
    StartFile,
    FileLoaded,
    PlaybackRestart,
    EndFile { reason: c_int, error: c_int },
    PropertyChange { userdata: u64, value: MpvPropValue },
    Other,
}
