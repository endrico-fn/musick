import { ExternalLink, Heart, ListMusic, Radio } from "lucide-react";

import { api } from "@/api/commands";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { EmptyState } from "@/components/media/MediaSections";
import { LyricsPanel } from "@/components/player/LyricsPanel";
import { Badge } from "@/components/primitives/Badge";
import { Button } from "@/components/primitives/Button";
import { resolveArtworkPlan } from "@/lib/artwork";
import { cn } from "@/lib/cn";
import { formatStreamBadge } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function PlayerPage() {
  const track = usePlaybackStore((s) => s.track);
  const streamInfo = usePlaybackStore((s) => s.streamInfo);
  const status = usePlaybackStore((s) => s.status);
  const liked = useLibraryStore((s) => (track ? s.likedIds.has(track.id) : false));
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const navigate = useNavigationStore((s) => s.navigate);
  const toggleSidePanel = useUiStore((s) => s.toggleSidePanel);
  const pushToast = useUiStore((s) => s.pushToast);

  if (!track) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          title="Nothing Playing"
          description="Choose a track from Home, Search, or your Library to open the full listening view."
        />
      </div>
    );
  }

  const artPlan = resolveArtworkPlan(
    track.thumbnail_url,
    "adaptive",
    track.source_kind,
    track.artwork_aspect,
  );
  const streamBadge = formatStreamBadge(streamInfo);
  const watchUrl =
    track.source_kind === "video"
      ? `https://www.youtube.com/watch?v=${track.id}`
      : `https://music.youtube.com/watch?v=${track.id}`;

  return (
    <div className="grid h-full grid-cols-1 gap-6 p-6 lg:grid-cols-[minmax(320px,460px)_1fr]">
      {/* Left: Adaptive Artwork & Pure Audio Telemetry */}
      <div className="flex flex-col justify-center gap-5">
        <ArtworkFrame
          src={track.thumbnail_url}
          alt={track.title}
          variant="adaptive"
          sourceKind={track.source_kind}
          aspect={track.artwork_aspect}
          rounded="lg"
          className={cn("w-full shadow-2xl", artPlan.isLandscapeFrame ? "max-w-lg" : "max-w-sm")}
        />

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {artPlan.isVideoSource ? (
              <Badge variant="neutral">VIDEO SOURCE · AUDIO ONLY</Badge>
            ) : (
              <Badge variant="neutral">PURE AUDIO TRACK</Badge>
            )}
            {streamBadge ? <Badge variant="accent">{streamBadge}</Badge> : null}
            {streamInfo.output_driver ? (
              <Badge variant="live">{streamInfo.output_driver}</Badge>
            ) : null}
            {status.kind === "buffering" ? (
              <Badge variant="neutral">BUFFER {status.percent}%</Badge>
            ) : null}
          </div>

          <h1 className="text-display font-semibold text-text-primary">{track.title}</h1>

          <div className="flex flex-wrap items-center gap-2 text-section text-text-secondary">
            {track.artist_id ? (
              <button
                type="button"
                onClick={() => {
                  if (track.artist_id) navigate({ page: "artist", browseId: track.artist_id });
                }}
                className="cursor-pointer hover:text-text-primary hover:underline"
              >
                {track.artist}
              </button>
            ) : (
              <span>{track.artist}</span>
            )}
            {track.album ? (
              <>
                <span className="text-text-muted">·</span>
                {track.album_id ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (track.album_id) navigate({ page: "album", browseId: track.album_id });
                    }}
                    className="cursor-pointer text-body text-text-muted hover:text-text-primary hover:underline"
                  >
                    {track.album}
                  </button>
                ) : (
                  <span className="text-body text-text-muted">{track.album}</span>
                )}
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              const next = await toggleLike(track);
              pushToast(next ? `Liked "${track.title}"` : `Removed "${track.title}" from Liked`);
            }}
          >
            <Heart className={cn("h-3.5 w-3.5", liked && "fill-current")} strokeWidth={1.6} />
            {liked ? "Liked" : "Like"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              void api.startRadio(track);
              pushToast("Started radio mix");
            }}
          >
            <Radio className="h-3.5 w-3.5" strokeWidth={1.6} /> Radio Mix
          </Button>
          <Button variant="secondary" onClick={() => toggleSidePanel("queue")}>
            <ListMusic className="h-3.5 w-3.5" strokeWidth={1.6} /> Queue
          </Button>
          <Button variant="ghost" onClick={() => void api.openExternalUrl(watchUrl)}>
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} /> Open on YouTube
          </Button>
        </div>
      </div>

      {/* Right: Synchronized Lyrics Canvas */}
      <div className="flex min-h-80 flex-col overflow-hidden rounded-lg border border-border-subtle bg-bg-surface">
        <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5">
          <span className="kicker-label">Synchronized Lyrics</span>
          <span className="font-mono text-meta text-text-muted">CLICK LINE TO SEEK</span>
        </div>
        <div className="min-h-0 flex-1">
          <LyricsPanel large />
        </div>
      </div>
    </div>
  );
}
