import { Play, Radio } from "lucide-react";

import { api } from "@/api/commands";
import type { SearchResults } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { TrackActionButton } from "@/components/media/TrackActionButton";
import { Button } from "@/components/primitives/Button";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { openTrackAlbum, openTrackArtist } from "@/lib/track-navigation";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

export function SearchTopResult({ results }: { results: SearchResults }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const topTrackLiked = useLibraryStore((s) =>
    results.top_track ? s.likedIds.has(results.top_track.id) : false,
  );
  const pushToast = useUiStore((s) => s.pushToast);

  if (results.top_track) {
    const t = results.top_track;
    return (
      <div className="group flex flex-wrap items-center gap-4 rounded-lg border border-border-subtle bg-bg-surface p-4 transition-colors duration-fast hover:border-border-strong">
        <button
          type="button"
          onClick={() => void api.playTrack(t)}
          aria-label={`Play ${t.title}`}
          className="relative shrink-0 cursor-pointer"
        >
          <ArtworkFrame
            src={t.thumbnail_url}
            alt={t.title}
            sourceKind={t.source_kind}
            aspect={t.artwork_aspect}
            className="h-20 w-20"
          />
          <span className="absolute inset-0 flex items-center justify-center rounded-md bg-bg-void/60 opacity-0 transition-opacity duration-fast group-hover:opacity-100">
            <Play className="h-5 w-5 fill-text-primary text-text-primary" />
          </span>
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="kicker-label">Top Result · Track</p>
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void openTrackAlbum(t)}
              title={`Open album · ${t.album ?? t.title}`}
              className="min-w-0 max-w-full cursor-pointer truncate text-left text-section font-semibold text-text-primary hover:underline"
            >
              {t.title}
            </button>
            {t.explicit ? <ExplicitBadge /> : null}
          </div>
          <button
            type="button"
            onClick={() => void openTrackArtist(t)}
            title={`Open artist · ${t.artist}`}
            className="block max-w-full cursor-pointer truncate text-left text-body text-text-secondary hover:text-text-primary hover:underline"
          >
            {t.artist}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={() => void api.playTrack(t)}>
            <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              void api.startRadio(t);
              pushToast(`Starting radio from "${t.title}"`);
            }}
          >
            <Radio className="h-3.5 w-3.5" strokeWidth={1.6} /> Radio
          </Button>
          <TrackActionButton
            track={t}
            liked={topTrackLiked}
            alwaysVisible
            onPlay={() => void api.playTrack(t)}
            onToggleLike={async () => {
              const next = await toggleLike(t);
              pushToast(next ? `Liked "${t.title}"` : `Removed "${t.title}" from Liked`);
            }}
          />
        </div>
      </div>
    );
  }

  if (results.top_artist) {
    const a = results.top_artist;
    const openArtist = () => navigate({ page: "artist", browseId: a.browse_id });
    return (
      <div className="flex items-center gap-4 rounded-lg border border-border-subtle bg-bg-surface p-4 transition-colors duration-fast hover:border-border-strong">
        <button
          type="button"
          onClick={openArtist}
          aria-label={`Open ${a.name}`}
          className="shrink-0 cursor-pointer"
        >
          <ArtworkFrame src={a.thumbnail_url} alt={a.name} rounded="full" className="h-20 w-20" />
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="kicker-label">Top Result · Artist</p>
          <button
            type="button"
            onClick={openArtist}
            className="block max-w-full cursor-pointer truncate text-left text-section font-semibold text-text-primary hover:underline"
          >
            {a.name}
          </button>
          {a.subscribers ? <p className="text-body text-text-secondary">{a.subscribers}</p> : null}
        </div>
        <Button variant="primary" onClick={openArtist}>
          Open Artist
        </Button>
      </div>
    );
  }

  if (results.top_album) {
    const al = results.top_album;
    const openAlbum = () => navigate({ page: "album", browseId: al.browse_id });
    const openArtist = () => {
      if (al.artist_id) {
        navigate({ page: "artist", browseId: al.artist_id });
      } else if (al.artist.trim()) {
        navigate({ page: "search", query: al.artist, filter: "artists" });
      }
    };
    return (
      <div className="flex items-center gap-4 rounded-lg border border-border-subtle bg-bg-surface p-4 transition-colors duration-fast hover:border-border-strong">
        <button
          type="button"
          onClick={openAlbum}
          aria-label={`Open ${al.title}`}
          className="shrink-0 cursor-pointer"
        >
          <ArtworkFrame src={al.thumbnail_url} alt={al.title} className="h-20 w-20" />
        </button>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="kicker-label">Top Result · Album</p>
          <button
            type="button"
            onClick={openAlbum}
            className="block max-w-full cursor-pointer truncate text-left text-section font-semibold text-text-primary hover:underline"
          >
            {al.title}
          </button>
          <button
            type="button"
            onClick={openArtist}
            className="block max-w-full cursor-pointer truncate text-left text-body text-text-secondary hover:text-text-primary hover:underline"
          >
            {al.artist}
          </button>
        </div>
        <Button variant="primary" onClick={openAlbum}>
          Open Album
        </Button>
      </div>
    );
  }

  return null;
}
