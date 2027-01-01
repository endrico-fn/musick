import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { LocalPlaylist, Track } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Dialog, DialogContent } from "@/components/primitives/Dialog";
import { Input } from "@/components/primitives/Input";
import { formatTrackCount } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

import { AddToPlaylistDialog } from "./AddToPlaylistDialog";

export function PlaylistDialogs() {
  return (
    <>
      <CreatePlaylistDialog />
      <EditPlaylistDialog />
      <DeletePlaylistDialog />
      <AddToPlaylistDialog />
    </>
  );
}

function CreatePlaylistDialog() {
  const tracks = useUiStore((s) => s.createPlaylistTracks);
  const lastTracksRef = useRef<Track[] | null>(null);
  if (tracks !== null) lastTracksRef.current = tracks;
  const displayTracks = tracks ?? lastTracksRef.current;
  const close = useUiStore((s) => s.closeCreatePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (tracks !== null) {
      setName("");
      setDescription("");
      setSaving(false);
    }
  }, [tracks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await createPlaylist(trimmed, description.trim(), tracks ?? []);
      pushToast(`Created playlist "${trimmed}"`, "success");
      close();
    } catch {
      pushToast("Failed to create playlist", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={tracks !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        title="New Local Playlist"
        description={
          displayTracks && displayTracks.length > 0
            ? `Creates a local playlist with ${formatTrackCount(displayTracks.length)}.`
            : "Stored locally in your SQLite library."
        }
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
            <Button type="submit" variant="primary" disabled={!name.trim() || saving}>
              Create Playlist
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditPlaylistDialog() {
  const target = useUiStore((s) => s.renamePlaylistTarget);
  const close = useUiStore((s) => s.closeRenamePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const updatePlaylist = useLibraryStore((s) => s.updatePlaylist);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (target) {
      setName(target.name);
      setDescription(target.description ?? "");
      setSaving(false);
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !name.trim() || saving) return;
    setSaving(true);
    try {
      await updatePlaylist(target.id, name.trim(), description.trim());
      pushToast(`Updated "${name.trim()}"`, "success");
      close();
    } catch {
      pushToast("Failed to update playlist", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent title="Edit Playlist" description="Update playlist name and description.">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="edit-pl-name" className="text-meta text-text-secondary">
              Playlist Name
            </label>
            <Input
              id="edit-pl-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Playlist name"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="edit-pl-desc" className="text-meta text-text-secondary">
              Description
            </label>
            <Input
              id="edit-pl-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || saving}>
              Save Changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeletePlaylistDialog() {
  const target = useUiStore((s) => s.deletePlaylistTarget);
  const lastTargetRef = useRef<LocalPlaylist | null>(null);
  if (target) lastTargetRef.current = target;
  const displayTarget = target ?? lastTargetRef.current;
  const close = useUiStore((s) => s.closeDeletePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);
  const current = useNavigationStore((s) => s.current);
  const navigate = useNavigationStore((s) => s.navigate);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!target || deleting) return;
    setDeleting(true);
    try {
      await deletePlaylist(target.id);
      pushToast(`Deleted "${target.name}"`);
      if (
        current.page === "playlist" &&
        current.isLocal &&
        current.playlistId === `local:${target.id}`
      ) {
        navigate({ page: "library", tab: "playlists" });
      }
      close();
    } catch {
      pushToast("Failed to delete playlist", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        title="Delete Playlist"
        description={
          displayTarget
            ? `Permanently delete "${displayTarget.name}" (${formatTrackCount(displayTarget.track_count)})?`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="danger" disabled={deleting} onClick={() => void handleDelete()}>
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
