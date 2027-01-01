export type AudioQuality = "standard" | "high" | "best";
export type TrackSourceKind = "audio_track" | "video";
export type ArtworkAspect = "square" | "landscape";
export type SearchFilter = "all" | "songs" | "albums" | "artists" | "playlists";
export type SuggestionSource = "remote" | "recent" | "library";
export type RepeatMode = "off" | "all" | "one";

export type PlaybackStatus =
  | { kind: "stopped" }
  | { kind: "loading" }
  | { kind: "buffering"; percent: number }
  | { kind: "playing" }
  | { kind: "paused" };

export interface AudioStreamInfo {
  codec: string | null;
  sample_rate_hz: number | null;
  bitrate_kbps: number | null;
  channels: number | null;
  output_driver: string | null;
}

export interface AudioDevice {
  name: string;
  description: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  artist_id: string | null;
  album: string | null;
  album_id: string | null;
  duration_secs: number;
  play_count?: string | null;
  thumbnail_url: string | null;
  explicit: boolean;
  source_kind: TrackSourceKind;
  artwork_aspect: ArtworkAspect;
}

export interface TrackLinks {
  artist_id: string | null;
  album: string | null;
  album_id: string | null;
}

export interface DownloadedTrack {
  track: Track;
  file_path: string;
  codec: string | null;
  bitrate_kbps: number | null;
  size_bytes: number;
  downloaded_at: string;
}

export interface DownloadProgressPayload {
  track_id: string;
  status: "queued" | "downloading" | "completed" | "failed" | "removed";
  progress_pct: number;
  error: string | null;
}

export interface AlbumSummary {
  browse_id: string;
  title: string;
  artist: string;
  artist_id: string | null;
  year: string | null;
  album_type: string | null;
  explicit?: boolean;
  thumbnail_url: string | null;
}

export interface AlbumDetail {
  browse_id: string;
  title: string;
  artist: string;
  artist_id: string | null;
  year: string | null;
  album_type?: string | null;
  explicit?: boolean;
  description: string | null;
  thumbnail_url: string | null;
  tracks: Track[];
  other_versions?: AlbumSummary[];
}

export interface ArtistSummary {
  browse_id: string;
  name: string;
  subscribers: string | null;
  thumbnail_url: string | null;
}

export interface ArtistProfile {
  browse_id: string;
  name: string;
  subscribers: string | null;
  monthly_listeners: string | null;
  total_views?: string | null;
  description: string | null;
  thumbnail_url: string | null;
  banner_url: string | null;
  top_songs: Track[];
  songs_playlist_id?: string | null;
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  videos?: Track[];
  videos_playlist_id?: string | null;
  live_performances?: Track[];
  related_artists: ArtistSummary[];
  featured_albums?: AlbumSummary[];
  featured_playlists: PlaylistSummary[];
  artist_playlists?: PlaylistSummary[];
}

export interface PlaylistSummary {
  id: string;
  title: string;
  author: string | null;
  track_count: string | null;
  thumbnail_url: string | null;
  is_local: boolean;
}

export interface PlaylistDetail {
  id: string;
  title: string;
  author: string | null;
  description: string | null;
  thumbnail_url: string | null;
  is_local: boolean;
  tracks: Track[];
}

export interface LocalPlaylist {
  id: number;
  name: string;
  description: string;
  track_count: number;
  cover_url: string | null;
  created_at: string;
}

export interface LyricWord {
  time_ms: number;
  text: string;
  end_ms?: number;
}

export interface LyricLine {
  time_ms: number;
  text: string;
  words?: LyricWord[];
  end_ms?: number;
}

export interface Lyrics {
  track_id: string;
  track_name: string;
  artist_name: string;
  synced: LyricLine[];
  plain: string | null;
  instrumental: boolean;
  source: string;
}

export interface TranslatedLyrics {
  track_id: string;
  target_lang: string;
  detected_source_lang: string | null;
  synced_lines: string[];
  plain_lines: string[];
}

export interface SearchSuggestion {
  query: string;
  subtitle: string | null;
  source: SuggestionSource;
}

export interface SearchResults {
  query: string;
  filter: SearchFilter;
  top_track: Track | null;
  top_artist: ArtistSummary | null;
  top_album: AlbumSummary | null;
  songs: Track[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  playlists: PlaylistSummary[];
  continuation: string | null;
}

export type HomeShelfItem =
  | { kind: "track"; data: Track }
  | { kind: "album"; data: AlbumSummary }
  | { kind: "playlist"; data: PlaylistSummary }
  | { kind: "artist"; data: ArtistSummary };

export interface HomeShelf {
  title: string;
  subtitle: string | null;
  items: HomeShelfItem[];
}

export interface MoodCategory {
  title: string;
  query: string;
}

export interface HomeFeed {
  quick_picks: Track[];
  shelves: HomeShelf[];
  mood_chips?: MoodCategory[];
  moods: MoodCategory[];
}

export interface QueueSnapshot {
  tracks: Track[];
  current_index: number | null;
  priority_count?: number;
  context_label?: string | null;
  shuffle: boolean;
  repeat: RepeatMode;
}

export interface PlaybackStatePayload {
  status: PlaybackStatus;
  track: Track | null;
  position_ms: number;
  /** mpv `audio-pts`: playback position corrected for audio output latency. */
  audio_position_ms: number;
  duration_ms: number;
  volume: number;
  muted: boolean;
  stream_info: AudioStreamInfo;
}

export interface ProgressPayload {
  position_ms: number;
  /** mpv `audio-pts`: playback position corrected for audio output latency. */
  audio_position_ms: number;
  duration_ms: number;
}

export interface LyricsPayload {
  track_id: string;
  loading: boolean;
  lyrics: Lyrics | null;
}

export interface ToastPayload {
  message: string;
  kind: "info" | "error" | "success";
}

export interface LibrarySnapshot {
  liked_tracks: Track[];
  playlists: LocalPlaylist[];
  saved_albums: AlbumSummary[];
  followed_artists: ArtistSummary[];
  history: Track[];
}

export interface AppConfig {
  audio_quality: AudioQuality;
  audio_device: string;
  volume: number;
  prefetch_next: boolean;
  gapless_playback: boolean;
  auto_radio: boolean;
  use_native_titlebar: boolean;
  close_to_tray: boolean;
  lyrics_translate_lang: string;
  catalog_region: string;
}

export interface SettingsSnapshot {
  config: AppConfig;
  effective_native_titlebar: boolean;
  tray_available: boolean;
  audio_devices: AudioDevice[];
  cache_usage_bytes: number;
  downloads_usage_bytes: number;
  config_dir: string;
  data_dir: string;
  cache_dir: string;
  state_dir: string;
}

export interface UpdatedSettings {
  config: AppConfig;
  effective_native_titlebar: boolean;
}
