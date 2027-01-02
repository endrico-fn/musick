import {
  ART_AM,
  ART_FREEDOM,
  BANNER_AM,
  PREVIEW_ALBUMS,
  PREVIEW_LYRICS,
  PREVIEW_MOOD_CHIPS,
  PREVIEW_MOODS,
  PREVIEW_TRACKS,
  PREVIEW_TRANSLATED_ID,
} from "./dev-mock-data";
import { handleDevMockUpdaterCommand } from "./dev-mock-updater";
import type {
  AlbumDetail,
  ArtistProfile,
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

const state = {
  config: {
    audio_quality: "high" as const,
    audio_device: "auto",
    volume: 0.85,
    prefetch_next: true,
    gapless_playback: true,
    auto_radio: true,
    use_native_titlebar: false,
    close_to_tray: true,
    auto_check_updates: true,
    skipped_update_version: null as string | null,
    lyrics_translate_lang: "en",
    catalog_region: "US",
  },
  queue: [...PREVIEW_TRACKS.slice(0, 6)],
  currentIndex: 0,
  positionMs: 42_500,
  playing: true,
  liked: [PREVIEW_TRACKS[0] as Track, PREVIEW_TRACKS[1] as Track],
  playlists: [
    {
      id: 1,
      name: "Late Night Monochrome",
      description: "Clean nocturnal indie & electronic.",
      track_count: 4,
      cover_url: ART_AM,
      created_at: "2026-12-01",
    },
    {
      id: 2,
      name: "Midnight Drive",
      description: "Pure analog-feel grooves.",
      track_count: 3,
      cover_url: ART_FREEDOM,
      created_at: "2026-12-01",
    },
  ],
};

export function createDevMockCommand(cmd: string, args: Record<string, unknown> = {}): unknown {
  const active = state.queue[state.currentIndex] ?? PREVIEW_TRACKS[0] ?? null;

  switch (cmd) {
    case "get_playback_state":
      return {
        status: state.playing ? { kind: "playing" } : { kind: "paused" },
        track: active,
        position_ms: state.positionMs,
        duration_ms: (active?.duration_secs ?? 240) * 1000,
        volume: state.config.volume,
        muted: false,
        stream_info: {
          codec: "AAC",
          sample_rate_hz: 44_100,
          bitrate_kbps: 129,
          channels: 2,
          output_driver: "pipewire",
        },
      } satisfies PlaybackStatePayload;

    case "get_queue":
      return {
        tracks: state.queue,
        current_index: state.currentIndex,
        shuffle: false,
        repeat: "off",
      } satisfies QueueSnapshot;

    case "get_library_snapshot":
      return {
        liked_tracks: state.liked,
        playlists: state.playlists,
        saved_albums: [],
        followed_artists: [],
        history: PREVIEW_TRACKS.slice(0, 4),
      } satisfies LibrarySnapshot;

    case "get_settings_snapshot":
      return {
        config: state.config,
        effective_native_titlebar: false,
        tray_available: true,
        audio_devices: [{ name: "auto", description: "Default System Output" }],
        cache_usage_bytes: 18 * 1024 * 1024,
        downloads_usage_bytes: 0,
        config_dir: "~/.config/musick",
        data_dir: "~/.local/share/musick",
        cache_dir: "~/.cache/musick",
        state_dir: "~/.local/state/musick",
      } satisfies SettingsSnapshot;

    case "update_settings":
      state.config = (args.next as typeof state.config) ?? state.config;
      return { config: state.config, effective_native_titlebar: false } satisfies UpdatedSettings;

    case "get_home_feed":
      return {
        quick_picks: PREVIEW_TRACKS,
        mood_chips: PREVIEW_MOOD_CHIPS,
        shelves: [
          {
            title: "New albums & singles",
            subtitle: "Global releases",
            items: PREVIEW_ALBUMS.map((data) => ({ kind: "album" as const, data })),
          },
          {
            title: "Global Top Artists",
            subtitle: "Most streamed worldwide",
            items: [
              {
                kind: "artist",
                data: {
                  browse_id: "UC-am",
                  name: "Arctic Monkeys",
                  subscribers: "9.59M subscribers",
                  thumbnail_url: ART_AM,
                },
              },
              {
                kind: "artist",
                data: {
                  browse_id: "UC-akon",
                  name: "Akon",
                  subscribers: "16.9M subscribers",
                  thumbnail_url: ART_FREEDOM,
                },
              },
            ],
          },
        ],
        moods: PREVIEW_MOODS,
      } satisfies HomeFeed;

    case "get_artist":
      return {
        browse_id: String(args.browseId ?? "UC-am"),
        name: "Arctic Monkeys",
        subscribers: "9.59M subscribers",
        monthly_listeners: "119M monthly audience",
        total_views: "12,480,000,000 views",
        description:
          "Arctic Monkeys are an English rock band formed in Sheffield in 2002. Known for razor-sharp lyricism, nocturnal grooves, and studio evolution from garage indie to lush analog pop.",
        thumbnail_url: ART_AM,
        banner_url: BANNER_AM,
        top_songs: PREVIEW_TRACKS.filter((t) => t.artist_id === "UC-am"),
        songs_playlist_id: null,
        albums: PREVIEW_ALBUMS.filter((a) => a.artist_id === "UC-am"),
        singles: [],
        videos: [],
        videos_playlist_id: null,
        live_performances: [],
        related_artists: [],
        featured_albums: [],
        featured_playlists: [],
        artist_playlists: [],
      } satisfies ArtistProfile;

    case "get_album":
      return {
        browse_id: String(args.browseId ?? "MPREb_am"),
        title: "AM",
        artist: "Arctic Monkeys",
        artist_id: "UC-am",
        year: "2013",
        album_type: "Album",
        explicit: true,
        description:
          "AM is the fifth studio album by the English rock band Arctic Monkeys, released on 6 September 2013 through Domino Recording Company. Produced by James Ford and Ross Orton.",
        thumbnail_url: ART_AM,
        tracks: PREVIEW_TRACKS.filter((t) => t.album_id === "MPREb_am"),
        other_versions: [],
      } satisfies AlbumDetail;

    case "get_playlist":
      return {
        id: String(args.playlistId ?? "local:1"),
        title: "Late Night Monochrome",
        author: "Local Library",
        description: "Clean nocturnal indie & electronic.",
        thumbnail_url: ART_AM,
        is_local: true,
        tracks: PREVIEW_TRACKS.slice(0, 4),
      } satisfies PlaylistDetail;

    case "fetch_lyrics":
      return {
        ...PREVIEW_LYRICS,
        track_id: (args.track as Track | undefined)?.id ?? PREVIEW_LYRICS.track_id,
      };

    case "translate_lyrics": {
      const lyr = args.lyrics as Lyrics;
      return {
        track_id: lyr.track_id,
        target_lang: String(args.targetLang ?? "id"),
        detected_source_lang: "en",
        synced_lines: PREVIEW_TRANSLATED_ID,
        plain_lines: [],
      } satisfies TranslatedLyrics;
    }

    case "get_suggestions":
      return [
        { query: "Arctic Monkeys", subtitle: "Artist · 9.59M subscribers", source: "remote" },
        { query: "No. 1 Party Anthem Arctic Monkeys", subtitle: "Song · AM", source: "remote" },
        { query: "Be With You Akon", subtitle: "Song · Freedom", source: "recent" },
      ] satisfies SearchSuggestion[];

    case "search_catalog":
      return {
        query: String(args.query ?? ""),
        filter: (args.filter as SearchFilter) ?? "all",
        top_track: PREVIEW_TRACKS[0] ?? null,
        top_artist: null,
        top_album: null,
        songs: PREVIEW_TRACKS.slice(0, 6),
        albums: PREVIEW_ALBUMS.slice(0, 3),
        artists: [
          {
            browse_id: "UC-am",
            name: "Arctic Monkeys",
            subscribers: "9.59M subscribers",
            thumbnail_url: ART_AM,
          },
        ],
        playlists: [],
        continuation: null,
      } satisfies SearchResults;

    case "resolve_track_links": {
      const t = args.track as Track;
      return {
        artist_id: t.artist_id ?? "UC-am",
        album: t.album ?? "AM",
        album_id: t.album_id ?? "MPREb_am",
      } satisfies TrackLinks;
    }

    case "toggle_play_pause":
      state.playing = !state.playing;
      return undefined;

    case "toggle_like": {
      const t = args.track as Track;
      const idx = state.liked.findIndex((x) => x.id === t.id);
      if (idx >= 0) {
        state.liked.splice(idx, 1);
        return false;
      }
      state.liked.push(t);
      return true;
    }

    case "window_is_maximized":
      return false;

    case "get_downloads":
      return [];
    case "download_tracks":
    case "clear_downloads":
      return 0;
    default:
      return handleDevMockUpdaterCommand(cmd, args);
  }
}
