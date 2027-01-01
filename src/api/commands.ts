import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

import type {
  AlbumDetail,
  AlbumSummary,
  AppConfig,
  ArtistProfile,
  ArtistSummary,
  DownloadedTrack,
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
  TrackLinks,
  TranslatedLyrics,
  UpdatedSettings,
} from "./types";
import type { UpdateSnapshot } from "./updater-types";

let devMockLoader: Promise<typeof import("./dev-mock")> | null = null;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (import.meta.env.DEV && !isTauriRuntime()) {
    devMockLoader ??= import("./dev-mock");
    const mod = await devMockLoader;
    return mod.createDevMockCommand(cmd, args) as T;
  }
  return invoke<T>(cmd, args);
}

export const api = {
  // Browse
  getHomeFeed: (forceRefresh = false) => call<HomeFeed>("get_home_feed", { forceRefresh }),
  getAlbum: (browseId: string) => call<AlbumDetail>("get_album", { browseId }),
  getPlaylist: (playlistId: string, isLocal: boolean) =>
    call<PlaylistDetail>("get_playlist", { playlistId, isLocal }),
  getArtist: (browseId: string) => call<ArtistProfile>("get_artist", { browseId }),
  resolveTrackLinks: (track: Track) => call<TrackLinks>("resolve_track_links", { track }),

  // Search
  getSuggestions: (query: string) => call<SearchSuggestion[]>("get_suggestions", { query }),
  searchCatalog: (query: string, filter: SearchFilter) =>
    call<SearchResults>("search_catalog", { query, filter }),
  searchMore: (query: string, filter: SearchFilter, continuation: string) =>
    call<SearchResults>("search_more", { query, filter, continuation }),
  clearRecentSearches: () => call<void>("clear_recent_searches"),

  // Playback & Lyrics
  getPlaybackState: () => call<PlaybackStatePayload>("get_playback_state"),
  playTrack: (track: Track) => call<void>("play_track", { track }),
  playTracks: (tracks: Track[], startIndex: number, shuffle: boolean, contextLabel?: string) =>
    call<void>("play_tracks", { tracks, startIndex, shuffle, contextLabel: contextLabel ?? null }),
  togglePlayPause: () => call<void>("toggle_play_pause"),
  nextTrack: () => call<void>("next_track"),
  prevTrack: () => call<void>("prev_track"),
  seekMs: (positionMs: number) => call<void>("seek_ms", { positionMs }),
  setVolume: (volume: number) => call<void>("set_volume", { volume }),
  toggleMute: () => call<boolean>("toggle_mute"),
  fetchLyrics: (track: Track) => call<Lyrics | null>("fetch_lyrics", { track }),
  translateLyrics: (lyrics: Lyrics, targetLang?: string) =>
    call<TranslatedLyrics>("translate_lyrics", { lyrics, targetLang }),

  // Queue
  getQueue: () => call<QueueSnapshot>("get_queue"),
  playNext: (track: Track) => call<void>("play_next", { track }),
  addToQueue: (track: Track) => call<void>("add_to_queue", { track }),
  addManyToQueue: (tracks: Track[]) => call<void>("add_many_to_queue", { tracks }),
  startRadio: (seed: Track) => call<void>("start_radio", { seed }),
  toggleShuffle: () => call<boolean>("toggle_shuffle"),
  cycleRepeat: () => call<void>("cycle_repeat"),
  jumpQueueIndex: (index: number) => call<void>("jump_queue_index", { index }),
  removeQueueIndex: (index: number) => call<void>("remove_queue_index", { index }),
  moveQueueItem: (from: number, to: number) => call<void>("move_queue_item", { from, to }),
  clearPriorityQueue: () => call<void>("clear_priority_queue"),
  clearUpNext: () => call<void>("clear_up_next"),

  // Library
  getLibrarySnapshot: () => call<LibrarySnapshot>("get_library_snapshot"),
  toggleLike: (track: Track) => call<boolean>("toggle_like", { track }),
  toggleSaveAlbum: (album: AlbumSummary) => call<boolean>("toggle_save_album", { album }),
  toggleFollowArtist: (artist: ArtistSummary) => call<boolean>("toggle_follow_artist", { artist }),
  createPlaylist: (name: string, description: string, initialTracks: Track[] = []) =>
    call<number>("create_playlist", { name, description, initialTracks }),
  renamePlaylist: (playlistId: number, newName: string) =>
    call<void>("rename_playlist", { playlistId, newName }),
  updatePlaylist: (playlistId: number, newName: string, newDescription: string) =>
    call<void>("update_playlist", { playlistId, newName, newDescription }),
  deletePlaylist: (playlistId: number) => call<void>("delete_playlist", { playlistId }),
  addTrackToPlaylist: (playlistId: number, track: Track) =>
    call<boolean>("add_track_to_playlist", { playlistId, track }),
  removeTrackFromPlaylist: (playlistId: number, trackId: string) =>
    call<void>("remove_track_from_playlist", { playlistId, trackId }),
  reorderPlaylistTrack: (playlistId: number, fromIndex: number, toIndex: number) =>
    call<void>("reorder_playlist_track", { playlistId, fromIndex, toIndex }),
  exportLibraryJson: (path: string) => call<void>("export_library_json", { path }),
  importLibraryJson: (path: string) => call<number>("import_library_json", { path }),
  exportPlaylistM3u8: (playlistId: number, path: string) =>
    call<void>("export_playlist_m3u8", { playlistId, path }),
  importPlaylistM3u8: (path: string) => call<number>("import_playlist_m3u8", { path }),

  // Offline Downloads
  getDownloads: () => call<DownloadedTrack[]>("get_downloads"),
  downloadTrack: (track: Track) => call<void>("download_track", { track }),
  downloadTracks: (tracks: Track[]) => call<number>("download_tracks", { tracks }),
  deleteDownload: (trackId: string) => call<void>("delete_download", { trackId }),
  clearDownloads: () => call<number>("clear_downloads"),

  // Settings & Window
  getSettingsSnapshot: () => call<SettingsSnapshot>("get_settings_snapshot"),
  updateSettings: (next: AppConfig) => call<UpdatedSettings>("update_settings", { next }),
  clearCaches: () => call<number>("clear_caches"),
  windowMinimize: () => call<void>("window_minimize"),
  windowToggleMaximize: () => call<boolean>("window_toggle_maximize"),
  windowClose: () => call<void>("window_close"),
  windowIsMaximized: () => call<boolean>("window_is_maximized"),
  openExternalUrl: (url: string) =>
    import.meta.env.DEV && !isTauriRuntime() ? Promise.resolve() : openUrl(url),

  // Updates
  getUpdateSnapshot: () => call<UpdateSnapshot>("get_update_snapshot"),
  checkForUpdates: (manual: boolean) => call<UpdateSnapshot>("check_for_updates", { manual }),
  downloadUpdate: () => call<void>("download_update"),
  installUpdateAndRestart: () => call<void>("install_update_and_restart"),
  skipUpdateVersion: (version: string) => call<void>("skip_update_version", { version }),
};
