import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

import type {
  AlbumDetail,
  AlbumSummary,
  AppConfig,
  ArtistProfile,
  ArtistSummary,
  HomeFeed,
  LibrarySnapshot,
  Lyrics,
  PlaybackStatePayload,
  PlaylistDetail,
  QueueSnapshot,
  SearchFilter,
  SearchResults,
  SearchSuggestion,
  SettingsSnapshot,
  Track,
} from "./types";

export const api = {
  // Browse
  getHomeFeed: () => invoke<HomeFeed>("get_home_feed"),
  getAlbum: (browseId: string) => invoke<AlbumDetail>("get_album", { browseId }),
  getPlaylist: (playlistId: string, isLocal: boolean) =>
    invoke<PlaylistDetail>("get_playlist", { playlistId, isLocal }),
  getArtist: (browseId: string) => invoke<ArtistProfile>("get_artist", { browseId }),

  // Search
  getSuggestions: (query: string) => invoke<SearchSuggestion[]>("get_suggestions", { query }),
  searchCatalog: (query: string, filter: SearchFilter) =>
    invoke<SearchResults>("search_catalog", { query, filter }),
  searchMore: (query: string, filter: SearchFilter, continuation: string) =>
    invoke<SearchResults>("search_more", { query, filter, continuation }),
  clearRecentSearches: () => invoke<void>("clear_recent_searches"),

  // Playback
  getPlaybackState: () => invoke<PlaybackStatePayload>("get_playback_state"),
  playTrack: (track: Track) => invoke<void>("play_track", { track }),
  playTracks: (tracks: Track[], startIndex: number, shuffle: boolean) =>
    invoke<void>("play_tracks", { tracks, startIndex, shuffle }),
  togglePlayPause: () => invoke<void>("toggle_play_pause"),
  nextTrack: () => invoke<void>("next_track"),
  prevTrack: () => invoke<void>("prev_track"),
  seekMs: (positionMs: number) => invoke<void>("seek_ms", { positionMs }),
  setVolume: (volume: number) => invoke<void>("set_volume", { volume }),
  toggleMute: () => invoke<boolean>("toggle_mute"),
  fetchLyrics: (track: Track) => invoke<Lyrics | null>("fetch_lyrics", { track }),

  // Queue
  getQueue: () => invoke<QueueSnapshot>("get_queue"),
  playNext: (track: Track) => invoke<void>("play_next", { track }),
  addToQueue: (track: Track) => invoke<void>("add_to_queue", { track }),
  addManyToQueue: (tracks: Track[]) => invoke<void>("add_many_to_queue", { tracks }),
  startRadio: (seed: Track) => invoke<void>("start_radio", { seed }),
  toggleShuffle: () => invoke<boolean>("toggle_shuffle"),
  cycleRepeat: () => invoke<void>("cycle_repeat"),
  jumpQueueIndex: (index: number) => invoke<void>("jump_queue_index", { index }),
  removeQueueIndex: (index: number) => invoke<void>("remove_queue_index", { index }),
  moveQueueItem: (from: number, to: number) => invoke<void>("move_queue_item", { from, to }),
  clearUpNext: () => invoke<void>("clear_up_next"),

  // Library
  getLibrarySnapshot: () => invoke<LibrarySnapshot>("get_library_snapshot"),
  toggleLike: (track: Track) => invoke<boolean>("toggle_like", { track }),
  toggleSaveAlbum: (album: AlbumSummary) => invoke<boolean>("toggle_save_album", { album }),
  toggleFollowArtist: (artist: ArtistSummary) =>
    invoke<boolean>("toggle_follow_artist", { artist }),
  createPlaylist: (name: string, description: string, initialTracks: Track[] = []) =>
    invoke<number>("create_playlist", { name, description, initialTracks }),
  renamePlaylist: (playlistId: number, newName: string) =>
    invoke<void>("rename_playlist", { playlistId, newName }),
  deletePlaylist: (playlistId: number) => invoke<void>("delete_playlist", { playlistId }),
  addTrackToPlaylist: (playlistId: number, track: Track) =>
    invoke<boolean>("add_track_to_playlist", { playlistId, track }),
  removeTrackFromPlaylist: (playlistId: number, trackId: string) =>
    invoke<void>("remove_track_from_playlist", { playlistId, trackId }),
  reorderPlaylistTrack: (playlistId: number, fromIndex: number, toIndex: number) =>
    invoke<void>("reorder_playlist_track", { playlistId, fromIndex, toIndex }),
  exportLibraryJson: (path: string) => invoke<void>("export_library_json", { path }),
  importLibraryJson: (path: string) => invoke<number>("import_library_json", { path }),
  exportPlaylistM3u8: (playlistId: number, path: string) =>
    invoke<void>("export_playlist_m3u8", { playlistId, path }),
  importPlaylistM3u8: (path: string) => invoke<number>("import_playlist_m3u8", { path }),

  // Settings & Window
  getSettingsSnapshot: () => invoke<SettingsSnapshot>("get_settings_snapshot"),
  updateSettings: (next: AppConfig) => invoke<AppConfig>("update_settings", { next }),
  clearCaches: () => invoke<number>("clear_caches"),
  windowMinimize: () => invoke<void>("window_minimize"),
  windowToggleMaximize: () => invoke<boolean>("window_toggle_maximize"),
  windowClose: () => invoke<void>("window_close"),
  windowIsMaximized: () => invoke<boolean>("window_is_maximized"),
  openExternalUrl: (url: string) => openUrl(url),
};
