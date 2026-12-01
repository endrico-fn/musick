import { create } from "zustand";

import { api } from "@/api/commands";
import type { AlbumSummary, ArtistSummary, LocalPlaylist, Track } from "@/api/types";

interface LibraryStore {
  likedTracks: Track[];
  likedIds: Set<string>;
  playlists: LocalPlaylist[];
  savedAlbums: AlbumSummary[];
  savedAlbumIds: Set<string>;
  followedArtists: ArtistSummary[];
  followedArtistIds: Set<string>;
  history: Track[];
  loaded: boolean;
  refresh: () => Promise<void>;
  toggleLike: (track: Track) => Promise<boolean>;
  toggleSaveAlbum: (album: AlbumSummary) => Promise<boolean>;
  toggleFollowArtist: (artist: ArtistSummary) => Promise<boolean>;
  createPlaylist: (name: string, description: string, initialTracks?: Track[]) => Promise<number>;
  renamePlaylist: (playlistId: number, newName: string) => Promise<void>;
  deletePlaylist: (playlistId: number) => Promise<void>;
  addTrackToPlaylist: (playlistId: number, track: Track) => Promise<boolean>;
  removeTrackFromPlaylist: (playlistId: number, trackId: string) => Promise<void>;
}

export const useLibraryStore = create<LibraryStore>((set, get) => ({
  likedTracks: [],
  likedIds: new Set(),
  playlists: [],
  savedAlbums: [],
  savedAlbumIds: new Set(),
  followedArtists: [],
  followedArtistIds: new Set(),
  history: [],
  loaded: false,

  refresh: async () => {
    try {
      const snap = await api.getLibrarySnapshot();
      set({
        likedTracks: snap.liked_tracks,
        likedIds: new Set(snap.liked_tracks.map((t) => t.id)),
        playlists: snap.playlists,
        savedAlbums: snap.saved_albums,
        savedAlbumIds: new Set(snap.saved_albums.map((a) => a.browse_id)),
        followedArtists: snap.followed_artists,
        followedArtistIds: new Set(snap.followed_artists.map((a) => a.browse_id)),
        history: snap.history,
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },

  toggleLike: async (track) => {
    const liked = await api.toggleLike(track);
    await get().refresh();
    return liked;
  },

  toggleSaveAlbum: async (album) => {
    const saved = await api.toggleSaveAlbum(album);
    await get().refresh();
    return saved;
  },

  toggleFollowArtist: async (artist) => {
    const followed = await api.toggleFollowArtist(artist);
    await get().refresh();
    return followed;
  },

  createPlaylist: async (name, description, initialTracks = []) => {
    const id = await api.createPlaylist(name, description, initialTracks);
    await get().refresh();
    return id;
  },

  renamePlaylist: async (playlistId, newName) => {
    await api.renamePlaylist(playlistId, newName);
    await get().refresh();
  },

  deletePlaylist: async (playlistId) => {
    await api.deletePlaylist(playlistId);
    await get().refresh();
  },

  addTrackToPlaylist: async (playlistId, track) => {
    const added = await api.addTrackToPlaylist(playlistId, track);
    await get().refresh();
    return added;
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    await api.removeTrackFromPlaylist(playlistId, trackId);
    await get().refresh();
  },
}));
