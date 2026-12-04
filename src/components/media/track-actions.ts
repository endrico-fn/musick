import {
  Copy,
  Disc3,
  Download,
  ExternalLink,
  Heart,
  ListEnd,
  ListPlus,
  type LucideIcon,
  Play,
  Plus,
  Radio,
  Trash2,
  User,
} from "lucide-react";

import { api } from "@/api/commands";
import type { Track } from "@/api/types";
import { openTrackAlbum, openTrackArtist } from "@/lib/track-navigation";
import { useDownloadsStore } from "@/stores/downloads";
import { useUiStore } from "@/stores/ui";

export interface TrackMenuEntry {
  id: string;
  label: string;
  icon: LucideIcon;
  filled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

export function getTrackWatchUrl(track: Track): string {
  return track.source_kind === "video"
    ? `https://www.youtube.com/watch?v=${track.id}`
    : `https://music.youtube.com/watch?v=${track.id}`;
}

export function buildTrackMenuGroups({
  track,
  liked,
  onPlay,
  onToggleLike,
  onRemoveFromPlaylist,
  hidePlayNow = false,
}: {
  track: Track;
  liked: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onRemoveFromPlaylist?: () => void;
  hidePlayNow?: boolean;
}): TrackMenuEntry[][] {
  const { openAddToPlaylist, pushToast } = useUiStore.getState();
  const dlStore = useDownloadsStore.getState();
  const isDownloaded = dlStore.downloadedIds.has(track.id);
  const watchUrl = getTrackWatchUrl(track);

  const playbackGroup: TrackMenuEntry[] = [];
  if (!hidePlayNow) {
    playbackGroup.push({ id: "play", label: "Play Now", icon: Play, onSelect: onPlay });
  }
  playbackGroup.push(
    {
      id: "next",
      label: "Play Next",
      icon: ListPlus,
      onSelect: () => {
        void api.playNext(track);
        pushToast(`Queued "${track.title}" next`);
      },
    },
    {
      id: "queue",
      label: "Add to Queue",
      icon: ListEnd,
      onSelect: () => {
        void api.addToQueue(track);
        pushToast(`Added "${track.title}" to queue`);
      },
    },
    {
      id: "radio",
      label: "Start Radio Mix",
      icon: Radio,
      onSelect: () => {
        void api.startRadio(track);
        pushToast(`Starting radio from "${track.title}"`);
      },
    },
  );

  const externalGroup: TrackMenuEntry[] = [
    {
      id: "copy",
      label: "Copy Track Info",
      icon: Copy,
      onSelect: () => {
        void navigator.clipboard?.writeText(`${track.artist} - ${track.title}`).then(
          () => pushToast("Copied track info"),
          () => pushToast("Unable to copy to clipboard", "error"),
        );
      },
    },
    {
      id: "youtube",
      label: "Open on YouTube",
      icon: ExternalLink,
      onSelect: () => void api.openExternalUrl(watchUrl),
    },
  ];
  if (onRemoveFromPlaylist) {
    externalGroup.push({
      id: "remove",
      label: "Remove from Playlist",
      icon: Trash2,
      danger: true,
      onSelect: onRemoveFromPlaylist,
    });
  }

  return [
    playbackGroup,
    [
      {
        id: "like",
        label: liked ? "Remove from Liked" : "Save to Liked",
        icon: Heart,
        filled: liked,
        onSelect: onToggleLike,
      },
      {
        id: "playlist",
        label: "Add to Playlist…",
        icon: Plus,
        onSelect: () => openAddToPlaylist(track),
      },
      {
        id: "download",
        label: isDownloaded ? "Remove Offline Download" : "Download for Offline",
        icon: isDownloaded ? Trash2 : Download,
        danger: isDownloaded,
        onSelect: () => {
          if (isDownloaded) {
            void dlStore.deleteDownload(track.id);
            pushToast(`Removed offline copy of "${track.title}"`);
          } else {
            void dlStore.downloadTrack(track);
            pushToast(`Downloading "${track.title}"…`);
          }
        },
      },
    ],
    [
      {
        id: "artist",
        label: "Go to Artist",
        icon: User,
        onSelect: () => void openTrackArtist(track),
      },
      {
        id: "album",
        label: "Go to Album",
        icon: Disc3,
        onSelect: () => void openTrackAlbum(track),
      },
    ],
    externalGroup,
  ];
}
