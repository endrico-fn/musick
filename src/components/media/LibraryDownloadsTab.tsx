import { Download, Play, Trash2 } from "lucide-react";

import { api } from "@/api/commands";
import type { DownloadedTrack } from "@/api/types";
import { EmptyState, TrackTableHeader } from "@/components/media/MediaSections";
import { VirtualizedTrackList } from "@/components/media/VirtualizedTrackList";
import { Button } from "@/components/primitives/Button";
import { formatBytes, formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useUiStore } from "@/stores/ui";

export function LibraryDownloadsTab({
  downloads,
  filterQuery,
  activeTrackId,
}: {
  downloads: readonly DownloadedTrack[];
  filterQuery: string;
  activeTrackId: string | undefined;
}) {
  const activeCount = useDownloadsStore((s) => Object.keys(s.active).length);
  const clearDownloads = useDownloadsStore((s) => s.clearDownloads);
  const pushToast = useUiStore((s) => s.pushToast);

  const q = filterQuery.trim().toLowerCase();
  const tracks = q
    ? downloads
        .map((d) => d.track)
        .filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q))
    : downloads.map((d) => d.track);
  const totalBytes = downloads.reduce((sum, item) => sum + item.size_bytes, 0);

  if (tracks.length === 0) {
    return (
      <EmptyState
        title={q ? "No Matching Downloads" : "No Offline Downloads Yet"}
        description={
          activeCount > 0
            ? `Downloading ${activeCount} track(s) in the background…`
            : "Download any track, album, or playlist to listen offline with pure libmpv audio."
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle/70 bg-bg-surface/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-meta text-text-secondary">
          <Download className="h-3.5 w-3.5 text-live" strokeWidth={1.7} />
          <span className="font-mono tabular-nums">
            {formatTrackCount(downloads.length)} · {formatBytes(totalBytes)}
            {activeCount > 0 ? ` · ${activeCount} downloading` : ""}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => void api.playTracks(tracks, 0, false, "Downloads")}
          >
            <Play className="h-3 w-3 fill-current" strokeWidth={1.6} /> Play Offline
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              await clearDownloads();
              pushToast("Cleared offline downloads");
            }}
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.6} /> Clear
          </Button>
        </div>
      </div>
      <TrackTableHeader />
      <VirtualizedTrackList
        tracks={tracks}
        activeTrackId={activeTrackId}
        keyPrefix="dl-"
        onPlayTrack={(idx) => void api.playTracks(tracks, idx, false, "Downloads")}
      />
    </div>
  );
}
