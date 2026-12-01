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
  thumbnail_url: string | null;
  explicit: boolean;
  source_kind: TrackSourceKind;
  artwork_aspect: ArtworkAspect;
}

export interface AlbumSummary {
  browse_id: string;
  title: string;
  artist: string;
  artist_id: string | null;
  year: string | null;
  album_type: string | null;
  thumbnail_url: string | null;
}

export interface AlbumDetail {
  browse_id: string;
  title: string;
  artist: string;
  artist_id: string | null;
  year: string | null;
  description: string | null;
  thumbnail_url: string | null;
  tracks: Track[];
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
  description: string | null;
  thumbnail_url: string | null;
  top_songs: Track[];
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  related_artists: ArtistSummary[];
  featured_playlists: PlaylistSummary[];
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

export interface LyricLine {
  time_ms: number;
  text: string;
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

export interface HomeFeed {
  quick_picks: Track[];
  shelves: HomeShelf[];
}

export interface QueueSnapshot {
  tracks: Track[];
  current_index: number | null;
  shuffle: boolean;
  repeat: RepeatMode;
}

export interface PlaybackStatePayload {
  status: PlaybackStatus;
  track: Track | null;
  position_ms: number;
  duration_ms: number;
  volume: number;
  muted: boolean;
  stream_info: AudioStreamInfo;
}

export interface ProgressPayload {
  position_ms: number;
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
  use_native_titlebar: boolean;
  close_to_tray: boolean;
  max_cache_mb: number;
}

export interface SettingsSnapshot {
  config: AppConfig;
  audio_devices: AudioDevice[];
  cache_usage_bytes: number;
  config_dir: string;
  data_dir: string;
  cache_dir: string;
  state_dir: string;
}
