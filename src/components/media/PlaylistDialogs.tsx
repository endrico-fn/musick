import { ListMusic, Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/primitives/Button";
import { Dialog, DialogContent } from "@/components/primitives/Dialog";
import { Input } from "@/components/primitives/Input";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { useLibraryStore } from "@/stores/library";
import { useUiStore } from "@/stores/ui";

export function PlaylistDialogs() {
  return (
    <>
      <CreatePlaylistDialog />
      <RenamePlaylistDialog />
      <AddToPlaylistDialog />
    </>
  );
}

function CreatePlaylistDialog() {
  const tracks = useUiStore((s) => s.createPlaylistTracks);
  const close = useUiStore((s) => s.closeCreatePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (tracks !== null) {
      setName("");
      setDescription("");
    }
  }, [tracks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await createPlaylist(trimmed, description.trim(), tracks ?? []);
    pushToast(`Created playlist "${trimmed}"`, "success");
    close();
  };

  return (
    <Dialog open={tracks !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        title="New Local Playlist"
        description="Stored locally in your SQLite library."
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="pl-name" className="text-meta text-text-secondary">
              Playlist Name
            </label>
            <Input
              id="pl-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Late Night Sessions"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="pl-desc" className="text-meta text-text-secondary">
              Description (Optional)
            </label>
            <Input
              id="pl-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ambient & pure electronic"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim()}>
              Create Playlist
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenamePlaylistDialog() {
  const target = useUiStore((s) => s.renamePlaylistTarget);
  const close = useUiStore((s) => s.closeRenamePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const renamePlaylist = useLibraryStore((s) => s.renamePlaylist);

  const [name, setName] = useState("");

  useEffect(() => {
    if (target) setName(target.name);
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !name.trim()) return;
    await renamePlaylist(target.id, name.trim());
    pushToast(`Renamed playlist to "${name.trim()}"`, "success");
    close();
  };

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent title="Rename Playlist">
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Playlist name"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim()}>
              Save Name
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddToPlaylistDialog() {
  const track = useUiStore((s) => s.addToPlaylistTrack);
  const close = useUiStore((s) => s.closeAddToPlaylist);
  const openCreate = useUiStore((s) => s.openCreatePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const playlists = useLibraryStore((s) => s.playlists);
  const addTrack = useLibraryStore((s) => s.addTrackToPlaylist);

  return (
    <Dialog open={track !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        title="Add to Playlist"
        description={track ? `${track.title} — ${track.artist}` : undefined}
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
                      const added = await addTrack(pl.id, track);
                      pushToast(
                        added
                          ? `Added to "${pl.name}"`
                          : `"${track.title}" is already in "${pl.name}"`,
                      );
                      close();
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-body text-text-primary transition-colors hover:bg-bg-hover"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <ListMusic className="h-4 w-4 text-text-muted" strokeWidth={1.6} />
                      <span className="truncate">{pl.name}</span>
                    </span>
                    <span className="text-meta font-mono tabular-nums text-text-muted">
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
