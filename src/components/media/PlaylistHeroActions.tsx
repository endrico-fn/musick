import { BookmarkPlus, Download, ListPlus, Pencil, Play, Shuffle, Trash2 } from "lucide-react";

import { api } from "@/api/commands";
import type { LocalPlaylist, PlaylistDetail } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useUiStore } from "@/stores/ui";

interface PlaylistHeroActionsProps {
  detail: PlaylistDetail;
  isLocal: boolean;
  localRecord: LocalPlaylist | undefined;
  savingClone: boolean;
  onSaveToLibrary: () => void;
  onExportM3u8: () => void;
}

export function PlaylistHeroActions({
  detail,
  isLocal,
  localRecord,
  savingClone,
  onSaveToLibrary,
  onExportM3u8,
}: PlaylistHeroActionsProps) {
  const openEdit = useUiStore((s) => s.openRenamePlaylist);
  const openDelete = useUiStore((s) => s.openDeletePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const downloadTracks = useDownloadsStore((s) => s.downloadTracks);

  const handleDownload = async () => {
    try {
      const count = await downloadTracks(detail.tracks);
      pushToast(
        count > 0 ? `Downloading ${formatTrackCount(count)}…` : "Playlist is already offline",
      );
    } catch {
      pushToast("Failed to queue playlist download", "error");
    }
  };

  return (
    <>
      <Button
        variant="primary"
        disabled={detail.tracks.length === 0}
        onClick={() => void api.playTracks(detail.tracks, 0, false, detail.title)}
      >
        <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
      </Button>
      <Button
        variant="secondary"
        disabled={detail.tracks.length === 0}
        onClick={() => void api.playTracks(detail.tracks, 0, true, detail.title)}
      >
        <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
      </Button>
      <Button
        variant="secondary"
        disabled={detail.tracks.length === 0}
        onClick={() => {
          void api.addManyToQueue(detail.tracks);
          pushToast(`Added ${formatTrackCount(detail.tracks.length)} to queue`);
        }}
      >
        <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} /> Queue
      </Button>
      <Button
        variant="secondary"
        disabled={detail.tracks.length === 0}
        onClick={() => void handleDownload()}
      >
        <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Download
      </Button>
      {!isLocal ? (
        <Button
          variant="secondary"
          disabled={detail.tracks.length === 0 || savingClone}
          onClick={onSaveToLibrary}
        >
          <BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
          {savingClone ? "Saving…" : "Save to Library"}
        </Button>
      ) : null}
      {isLocal && localRecord ? (
        <>
          <Button variant="secondary" onClick={() => openEdit(localRecord)}>
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} /> Edit
          </Button>
          <Button variant="secondary" onClick={onExportM3u8}>
            Export M3U8
          </Button>
          <Button variant="danger" onClick={() => openDelete(localRecord)}>
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Delete
          </Button>
        </>
      ) : null}
    </>
  );
}
