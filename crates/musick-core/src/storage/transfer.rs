use std::fmt::Write as _;

use serde::{Deserialize, Serialize};

use crate::domain::{
    AlbumSummary, ArtistSummary, ArtworkAspect, PlaylistDetail, Track, TrackSourceKind,
    is_valid_video_id,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryExport {
    pub schema_version: u32,
    pub exported_at: String,
    pub liked_tracks: Vec<Track>,
    pub playlists: Vec<PlaylistDetail>,
    pub saved_albums: Vec<AlbumSummary>,
    pub followed_artists: Vec<ArtistSummary>,
}

pub fn export_m3u8(playlist_name: &str, tracks: &[Track]) -> String {
    let mut out = String::from("#EXTM3U\n");
    let clean_name = playlist_name.replace(['\r', '\n'], " ");
    let _ = writeln!(out, "#PLAYLIST:{clean_name}");
    for track in tracks {
        let secs = if track.duration_secs == 0 {
            -1
        } else {
            track.duration_secs as i64
        };
        let artist = track.artist.replace(['\r', '\n'], " ");
        let title = track.title.replace(['\r', '\n'], " ");
        let _ = writeln!(out, "#EXTINF:{secs},{artist} - {title}");
        let _ = writeln!(out, "{}", track.watch_url());
    }
    out
}

pub fn parse_m3u8(content: &str) -> (Option<String>, Vec<Track>) {
    let mut playlist_name = None;
    let mut tracks = Vec::new();
    let mut pending_meta: Option<(u64, String, String)> = None;

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(name) = line.strip_prefix("#PLAYLIST:") {
            let trimmed = name.trim();
            if !trimmed.is_empty() {
                playlist_name = Some(trimmed.to_string());
            }
            continue;
        }
        if let Some(extinf) = line.strip_prefix("#EXTINF:") {
            pending_meta = parse_extinf(extinf);
            continue;
        }
        if line.starts_with('#') {
            continue;
        }
        if let Some(video_id) = extract_video_id(line) {
            let (duration_secs, artist, title) = pending_meta
                .take()
                .unwrap_or_else(|| (0, "Unknown Artist".to_string(), format!("Track {video_id}")));
            tracks.push(Track {
                id: video_id,
                title,
                artist,
                artist_id: None,
                album: None,
                album_id: None,
                duration_secs,
                play_count: None,
                thumbnail_url: None,
                explicit: false,
                source_kind: TrackSourceKind::AudioTrack,
                artwork_aspect: ArtworkAspect::Square,
            });
        } else {
            pending_meta = None;
        }
    }

    (playlist_name, tracks)
}

fn parse_extinf(extinf: &str) -> Option<(u64, String, String)> {
    let (dur_part, title_part) = extinf.split_once(',')?;
    let duration = dur_part.trim().parse::<i64>().unwrap_or(0).max(0) as u64;
    let trimmed = title_part.trim();
    if let Some((artist, title)) = trimmed.split_once(" - ") {
        Some((
            duration,
            artist.trim().to_string(),
            title.trim().to_string(),
        ))
    } else {
        Some((duration, "Unknown Artist".to_string(), trimmed.to_string()))
    }
}

fn extract_video_id(line: &str) -> Option<String> {
    if let Some((_, query)) = line.split_once("v=") {
        let id = query.split(['&', '#', ' ']).next()?.trim();
        if is_valid_video_id(id) {
            return Some(id.to_string());
        }
    }
    if let Some((_, rest)) = line.split_once("youtu.be/") {
        let id = rest.split(['?', '&', '/', '#', ' ']).next()?.trim();
        if is_valid_video_id(id) {
            return Some(id.to_string());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::parse_m3u8;

    #[test]
    fn clears_extinf_metadata_across_non_youtube_urls() {
        let m3u8 = "#EXTM3U\n#EXTINF:210,Local Artist - Local Song\nfile:///tmp/local.flac\nhttps://music.youtube.com/watch?v=dQw4w9WgXcQ\n";
        let (_, tracks) = parse_m3u8(m3u8);
        assert_eq!(tracks.len(), 1);
        assert_eq!(tracks[0].id, "dQw4w9WgXcQ");
        assert_eq!(tracks[0].artist, "Unknown Artist");
    }
}
