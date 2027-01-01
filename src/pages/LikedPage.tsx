import { Download, Heart, ListPlus, Play, Shuffle } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { api } from "@/api/commands";
import { EmptyState, TrackTableHeader } from "@/components/media/MediaSections";
import { VirtualizedTrackList } from "@/components/media/VirtualizedTrackList";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Input";
import { formatSeconds, formatTrackCount } from "@/lib/format";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function LikedPage() {
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const likedTracks = useLibraryStore((s) => s.likedTracks);
  const pushToast = useUiStore((s) => s.pushToast);
  const downloadTracks = useDownloadsStore((s) => s.downloadTracks);

  const [filterText, setFilterText] = useState("");
  const q = filterText.trim().toLowerCase();

  const filteredLiked = useMemo(
    () =>
      q
        ? likedTracks.filter(
            (t) =>
              t.title.toLowerCase().includes(q) ||
              t.artist.toLowerCase().includes(q) ||
              (t.album?.toLowerCase().includes(q) ?? false),
          )
        : likedTracks,
    [likedTracks, q],
  );

  const handlePlayLiked = useCallback(
    (idx: number) => {
      void api.playTracks(filteredLiked, idx, false, "Liked Songs");
    },
    [filteredLiked],
  );

  const totalSecs = useMemo(
    () => likedTracks.reduce((acc, t) => acc + t.duration_secs, 0),
    [likedTracks],
  );

  return (
    <div className="pb-6">
      <section className="ambient-hero relative border-b border-border-subtle/50 px-4 pt-8 pb-7 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end gap-6">
          <div className="flex h-40 w-40 shrink-0 items-center justify-center rounded-lg border border-border-strong/70 bg-bg-elevated/90 shadow-2xl sm:h-44 sm:w-44">
            <Heart className="h-14 w-14 fill-text-primary text-text-primary" strokeWidth={1.4} />
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="space-y-1">
              <p className="kicker-label">Pinned Collection</p>
              <h1 className="text-display font-bold text-text-primary">Liked Songs</h1>
              <p className="font-mono text-meta tabular-nums text-text-muted">
                {formatTrackCount(likedTracks.length)}
                {totalSecs > 0 ? ` · ${formatSeconds(totalSecs)}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                variant="primary"
                disabled={filteredLiked.length === 0}
                onClick={() => void api.playTracks(filteredLiked, 0, false, "Liked Songs")}
              >
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
              </Button>
              <Button
                variant="secondary"
                disabled={filteredLiked.length === 0}
                onClick={() => void api.playTracks(filteredLiked, 0, true, "Liked Songs")}
              >
                <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
              </Button>
              <Button
                variant="secondary"
                disabled={filteredLiked.length === 0}
                onClick={() => {
                  void api.addManyToQueue(filteredLiked);
                  pushToast(`Added ${formatTrackCount(filteredLiked.length)} to queue`);
                }}
              >
                <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} /> Queue
              </Button>
              <Button
                variant="secondary"
                disabled={filteredLiked.length === 0}
                onClick={async () => {
                  const n = await downloadTracks(filteredLiked);
                  pushToast(
                    n > 0 ? `Downloading ${formatTrackCount(n)}…` : "All liked songs are offline",
                  );
                }}
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.6} /> Download
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="px-4 pt-6 sm:px-6 lg:px-8">
        {likedTracks.length === 0 ? (
          <EmptyState
            title="No Liked Songs Yet"
            description="Click the heart icon on any song across Home, Search, Albums, or Artists to save it here."
          />
        ) : (
          <div className="space-y-3">
            <div className="max-w-xs">
              <Input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter liked songs…"
                aria-label="Filter liked songs"
              />
            </div>

            {filteredLiked.length === 0 ? (
              <EmptyState
                title="No Matching Songs"
                description={`No liked tracks match "${filterText.trim()}".`}
              />
            ) : (
              <>
                <TrackTableHeader />
                <VirtualizedTrackList
                  tracks={filteredLiked}
                  activeTrackId={activeTrackId}
                  keyPrefix="liked-"
                  onPlayTrack={handlePlayLiked}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
