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
  prependHistory: (track: Track) => void;
  toggleLike: (track: Track) => Promise<boolean>;
  toggleSaveAlbum: (album: AlbumSummary) => Promise<boolean>;
  toggleFollowArtist: (artist: ArtistSummary) => Promise<boolean>;
  createPlaylist: (name: string, description: string, initialTracks?: Track[]) => Promise<number>;
  renamePlaylist: (playlistId: number, newName: string) => Promise<void>;
  updatePlaylist: (playlistId: number, newName: string, newDescription: string) => Promise<void>;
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

  prependHistory: (track) =>
    set((s) => ({
      history: [track, ...s.history.filter((item) => item.id !== track.id)].slice(0, 100),
    })),

  toggleLike: async (track) => {
    const prevTracks = get().likedTracks;
    const prevIds = get().likedIds;
    const willLike = !prevIds.has(track.id);
    const nextIds = new Set(prevIds);
    if (willLike) nextIds.add(track.id);
    else nextIds.delete(track.id);

    set({
      likedIds: nextIds,
      likedTracks: willLike
        ? [track, ...prevTracks.filter((t) => t.id !== track.id)]
        : prevTracks.filter((t) => t.id !== track.id),
    });

    try {
      const liked = await api.toggleLike(track);
      if (liked !== willLike) {
        await get().refresh();
      }
      return liked;
    } catch (err) {
      set({ likedTracks: prevTracks, likedIds: prevIds });
      throw err;
    }
  },

  toggleSaveAlbum: async (album) => {
    const prevAlbums = get().savedAlbums;
    const prevIds = get().savedAlbumIds;
    const willSave = !prevIds.has(album.browse_id);
    const nextIds = new Set(prevIds);
    if (willSave) nextIds.add(album.browse_id);
    else nextIds.delete(album.browse_id);

    set({
      savedAlbumIds: nextIds,
      savedAlbums: willSave
        ? [album, ...prevAlbums.filter((a) => a.browse_id !== album.browse_id)]
        : prevAlbums.filter((a) => a.browse_id !== album.browse_id),
    });

    try {
      const saved = await api.toggleSaveAlbum(album);
      if (saved !== willSave) {
        await get().refresh();
      }
      return saved;
    } catch (err) {
      set({ savedAlbums: prevAlbums, savedAlbumIds: prevIds });
      throw err;
    }
  },

  toggleFollowArtist: async (artist) => {
    const prevArtists = get().followedArtists;
    const prevIds = get().followedArtistIds;
    const willFollow = !prevIds.has(artist.browse_id);
    const nextIds = new Set(prevIds);
    if (willFollow) nextIds.add(artist.browse_id);
    else nextIds.delete(artist.browse_id);

    set({
      followedArtistIds: nextIds,
      followedArtists: willFollow
        ? [artist, ...prevArtists.filter((a) => a.browse_id !== artist.browse_id)]
        : prevArtists.filter((a) => a.browse_id !== artist.browse_id),
    });

    try {
      const followed = await api.toggleFollowArtist(artist);
      if (followed !== willFollow) {
        await get().refresh();
      }
      return followed;
    } catch (err) {
      set({ followedArtists: prevArtists, followedArtistIds: prevIds });
      throw err;
    }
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

  updatePlaylist: async (playlistId, newName, newDescription) => {
    await api.updatePlaylist(playlistId, newName, newDescription);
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
