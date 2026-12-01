import { Bookmark, ListPlus, Loader2, Play, Shuffle } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/api/commands";
import type { AlbumDetail } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { EmptyState, TrackTableHeader } from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { formatSeconds, formatTrackCount } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function AlbumPage({ browseId }: { browseId: string }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const saved = useLibraryStore((s) => s.savedAlbumIds.has(browseId));
  const toggleSaveAlbum = useLibraryStore((s) => s.toggleSaveAlbum);
  const pushToast = useUiStore((s) => s.pushToast);

  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAlbum(browseId)
      .then((data) => {
        if (active) setAlbum(data);
      })
      .catch(() => {
        if (active) setAlbum(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [browseId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-body text-text-muted">
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.6} /> Loading album…
      </div>
    );
  }

  if (!album) {
    return (
      <div className="p-6">
        <EmptyState title="Album Not Found" description="Could not load album metadata." />
      </div>
    );
  }

  const totalSecs = album.tracks.reduce((acc, t) => acc + t.duration_secs, 0);

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-end gap-5 rounded-lg border border-border-subtle bg-bg-surface p-5">
        <ArtworkFrame
          src={album.thumbnail_url}
          alt={album.title}
          rounded="lg"
          className="h-40 w-40"
        />

        <div className="min-w-0 flex-1 space-y-2">
          <p className="kicker-label">Album {album.year ? `· ${album.year}` : ""}</p>
          <h1 className="truncate text-display font-semibold text-text-primary">{album.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-body text-text-secondary">
            {album.artist_id ? (
              <button
                type="button"
                onClick={() => {
                  if (album.artist_id) navigate({ page: "artist", browseId: album.artist_id });
                }}
                className="cursor-pointer font-medium text-text-primary hover:underline"
              >
                {album.artist}
              </button>
            ) : (
              <span className="font-medium text-text-primary">{album.artist}</span>
            )}
            <span className="text-text-muted">·</span>
            <span className="font-mono text-meta tabular-nums text-text-muted">
              {formatTrackCount(album.tracks.length)}
              {totalSecs > 0 ? ` · ${formatSeconds(totalSecs)}` : ""}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button
              variant="primary"
              disabled={album.tracks.length === 0}
              onClick={() => void api.playTracks(album.tracks, 0, false)}
            >
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
            </Button>
            <Button
              variant="secondary"
              disabled={album.tracks.length === 0}
              onClick={() => void api.playTracks(album.tracks, 0, true)}
            >
              <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const next = await toggleSaveAlbum({
                  browse_id: album.browse_id,
                  title: album.title,
                  artist: album.artist,
                  artist_id: album.artist_id,
                  year: album.year,
                  album_type: "Album",
                  thumbnail_url: album.thumbnail_url,
                });
                pushToast(next ? "Saved album to library" : "Removed album from library");
              }}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${saved ? "fill-current" : ""}`}
                strokeWidth={1.6}
              />
              {saved ? "Saved" : "Save"}
            </Button>
            <Button
              variant="ghost"
              disabled={album.tracks.length === 0}
              onClick={() => {
                void api.addManyToQueue(album.tracks);
                pushToast(`Added ${formatTrackCount(album.tracks.length)} to queue`);
              }}
            >
              <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} /> Queue
            </Button>
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <TrackTableHeader showAlbum={false} />
        <div className="space-y-0.5">
          {album.tracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              showArtwork={false}
              showAlbum={false}
              isPlaying={activeTrackId === track.id}
              onPlay={() => void api.playTracks(album.tracks, idx, false)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
