use reqwest::header::{HeaderMap, HeaderValue, USER_AGENT};
use serde_json::{Value, json};

pub(crate) struct ClientProfile {
    pub(crate) name: &'static str,
    pub(crate) version: &'static str,
    pub(crate) user_agent: &'static str,
    pub(crate) client_id: &'static str,
    pub(crate) device_make: &'static str,
    pub(crate) device_model: &'static str,
    pub(crate) os_name: &'static str,
    pub(crate) os_version: &'static str,
    pub(crate) android_sdk: Option<u32>,
}

pub(crate) const PROFILES: [ClientProfile; 3] = [
    ClientProfile {
        name: "IOS_PRODUCER",
        version: "0.147.945",
        user_agent: "com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
        client_id: "92",
        device_make: "Apple",
        device_model: "iPhone16,2",
        os_name: "iPhone",
        os_version: "18.3.2.22D82",
        android_sdk: None,
    },
    ClientProfile {
        name: "IOS",
        version: "20.10.4",
        user_agent: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
        client_id: "5",
        device_make: "Apple",
        device_model: "iPhone16,2",
        os_name: "iPhone",
        os_version: "18.3.2.22D82",
        android_sdk: None,
    },
    ClientProfile {
        name: "ANDROID_VR",
        version: "1.65.10",
        user_agent: "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
        client_id: "28",
        device_make: "Oculus",
        device_model: "Quest 3",
        os_name: "Android",
        os_version: "12L",
        android_sdk: Some(32),
    },
];

pub(crate) fn build_profile_headers(
    profile: &ClientProfile,
    visitor_data: Option<&str>,
) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static(profile.user_agent));
    headers.insert(
        "X-YouTube-Client-Name",
        HeaderValue::from_static(profile.client_id),
    );
    headers.insert(
        "X-YouTube-Client-Version",
        HeaderValue::from_static(profile.version),
    );
    if let Some(vd) = visitor_data
        && let Ok(val) = HeaderValue::from_str(vd)
    {
        headers.insert("X-Goog-Visitor-Id", val);
    }
    headers
}

pub(crate) fn build_player_body(
    profile: &ClientProfile,
    video_id: &str,
    visitor_data: Option<&str>,
) -> Value {
    let mut client = json!({
        "clientName": profile.name,
        "clientVersion": profile.version,
        "deviceMake": profile.device_make,
        "deviceModel": profile.device_model,
        "osName": profile.os_name,
        "osVersion": profile.os_version,
        "userAgent": profile.user_agent,
        "hl": "en",
        "gl": "US"
    });
    if let Some(sdk) = profile.android_sdk {
        client["androidSdkVersion"] = json!(sdk);
    }
    if let Some(vd) = visitor_data {
        client["visitorData"] = json!(vd);
    }

    json!({
        "context": { "client": client },
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true
    })
}
