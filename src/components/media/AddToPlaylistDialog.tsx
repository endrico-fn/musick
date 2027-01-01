import { ListMusic, Plus } from "lucide-react";
import { useRef } from "react";

import type { Track } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Dialog, DialogContent } from "@/components/primitives/Dialog";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { useLibraryStore } from "@/stores/library";
import { useUiStore } from "@/stores/ui";

export function AddToPlaylistDialog() {
  const track = useUiStore((s) => s.addToPlaylistTrack);
  const lastTrackRef = useRef<Track | null>(null);
  if (track) lastTrackRef.current = track;
  const displayTrack = track ?? lastTrackRef.current;
  const close = useUiStore((s) => s.closeAddToPlaylist);
  const openCreate = useUiStore((s) => s.openCreatePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const playlists = useLibraryStore((s) => s.playlists);
  const addTrack = useLibraryStore((s) => s.addTrackToPlaylist);

  return (
    <Dialog open={track !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        title="Add to Playlist"
        description={displayTrack ? `${displayTrack.title} — ${displayTrack.artist}` : undefined}
      >
        <div className="space-y-3">
          <ScrollArea className="max-h-60">
            <div className="space-y-1">
              {playlists.length === 0 ? (
                <p className="py-4 text-center text-body text-text-muted">
                  No local playlists yet.
                </p>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={async () => {
                      if (!track) return;
                      try {
                        const added = await addTrack(pl.id, track);
                        pushToast(
                          added
                            ? `Added to "${pl.name}"`
                            : `"${track.title}" is already in "${pl.name}"`,
                          added ? "success" : "info",
                        );
                        close();
                      } catch {
                        pushToast("Failed to add track to playlist", "error");
                      }
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-body text-text-primary transition-colors hover:bg-bg-hover"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <ListMusic className="h-4 w-4 shrink-0 text-text-muted" strokeWidth={1.6} />
                      <span className="truncate">{pl.name}</span>
                    </span>
                    <span className="font-mono text-meta tabular-nums text-text-muted">
                      {pl.track_count}
                    </span>
                  </button>
                ))
              )}
            </div>
          </ScrollArea>

          <div className="flex justify-between border-t border-border-subtle pt-3">
            <Button
              variant="secondary"
              onClick={() => {
                const t = track;
                close();
                if (t) openCreate([t]);
              }}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.6} /> New Playlist
            </Button>
            <Button variant="ghost" onClick={close}>
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
