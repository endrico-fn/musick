import { ArrowDown, ArrowUp, Heart, Play } from "lucide-react";

import type { Track } from "@/api/types";
import { ContextMenu, ContextMenuTrigger } from "@/components/primitives/ContextMenu";
import { cn } from "@/lib/cn";
import { formatSeconds } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

import { ArtworkFrame } from "./ArtworkFrame";
import { TrackContextMenu } from "./TrackContextMenu";

export interface TrackRowProps {
  track: Track;
  index?: number;
  showArtwork?: boolean;
  showAlbum?: boolean;
  isPlaying?: boolean;
  localPlaylistId?: number;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onPlay: () => void;
  onRemoveFromPlaylist?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function TrackRow({
  track,
  index,
  showArtwork = true,
  showAlbum = true,
  isPlaying = false,
  localPlaylistId,
  canMoveUp,
  canMoveDown,
  onPlay,
  onRemoveFromPlaylist,
  onMoveUp,
  onMoveDown,
}: TrackRowProps) {
  const navigate = useNavigationStore((s) => s.navigate);
  const liked = useLibraryStore((s) => s.likedIds.has(track.id));
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const pushToast = useUiStore((s) => s.pushToast);

  const handleLike = async () => {
    const next = await toggleLike(track);
    pushToast(next ? `Liked "${track.title}"` : `Removed "${track.title}" from Liked`);
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group grid h-12 items-center gap-3 rounded-md px-2.5 transition-colors duration-fast ease-utilitarian hover:bg-bg-hover",
            showAlbum
              ? "grid-cols-[24px_minmax(0,2fr)_minmax(0,1fr)_auto_48px]"
              : "grid-cols-[24px_minmax(0,1fr)_auto_48px]",
            isPlaying && "bg-bg-elevated",
          )}
        >
          <button
            type="button"
            onClick={onPlay}
            aria-label={`Play ${track.title}`}
            className="flex h-full cursor-pointer items-center justify-center font-mono text-meta tabular-nums text-text-muted"
          >
            {isPlaying ? (
              <span className="inline-flex h-2 w-2 rounded-full bg-live" />
            ) : (
              <>
                <span className="group-hover:hidden">{index !== undefined ? index + 1 : "•"}</span>
                <Play
                  className="hidden h-3.5 w-3.5 fill-text-primary text-text-primary group-hover:block"
                  strokeWidth={1.6}
                />
              </>
            )}
          </button>

          <div className="flex min-w-0 items-center gap-2.5">
            {showArtwork ? (
              <button
                type="button"
                onClick={onPlay}
                aria-label={`Play ${track.title}`}
                className="cursor-pointer"
              >
                <ArtworkFrame
                  src={track.thumbnail_url}
                  alt={track.title}
                  variant="square"
                  sourceKind={track.source_kind}
                  aspect={track.artwork_aspect}
                  rounded="sm"
                  className="h-9 w-9"
                />
              </button>
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onPlay}
                  className={cn(
                    "cursor-pointer truncate text-left text-body font-medium hover:underline",
                    isPlaying ? "text-accent" : "text-text-primary",
                  )}
                >
                  {track.title}
                </button>
                {track.explicit ? (
                  <span className="rounded-sm border border-border-strong px-1 font-mono text-meta text-text-muted">
                    E
                  </span>
                ) : null}
                {track.source_kind === "video" ? (
                  <span className="rounded-sm border border-border-subtle bg-bg-surface px-1 font-mono text-meta text-text-muted">
                    VID
                  </span>
                ) : null}
              </div>
              <div className="truncate text-meta text-text-secondary">
                {track.artist_id ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (track.artist_id) {
                        navigate({ page: "artist", browseId: track.artist_id });
                      }
                    }}
                    className="cursor-pointer hover:text-text-primary hover:underline"
                  >
                    {track.artist}
                  </button>
                ) : (
                  <span>{track.artist}</span>
                )}
              </div>
            </div>
          </div>

          {showAlbum ? (
            <div className="min-w-0 truncate text-meta text-text-muted">
              {track.album && track.album_id ? (
                <button
                  type="button"
                  onClick={() => {
                    if (track.album_id) {
                      navigate({ page: "album", browseId: track.album_id });
                    }
                  }}
                  className="max-w-full cursor-pointer truncate hover:text-text-primary hover:underline"
                >
                  {track.album}
                </button>
              ) : (
                <span>{track.album ?? "—"}</span>
              )}
            </div>
          ) : null}

          <div className="flex items-center gap-1">
            {localPlaylistId !== undefined && onMoveUp ? (
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                aria-label="Move track up"
                className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-active hover:text-text-primary disabled:opacity-30 group-hover:inline-flex"
              >
                <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
            ) : null}
            {localPlaylistId !== undefined && onMoveDown ? (
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                aria-label="Move track down"
                className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-bg-active hover:text-text-primary disabled:opacity-30 group-hover:inline-flex"
              >
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void handleLike()}
              aria-label={liked ? "Unlike track" : "Like track"}
              className={cn(
                "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm transition-colors hover:bg-bg-active",
                liked
                  ? "text-text-primary opacity-100"
                  : "text-text-muted opacity-0 group-hover:opacity-100",
              )}
            >
              <Heart className={cn("h-3.5 w-3.5", liked && "fill-current")} strokeWidth={1.6} />
            </button>
          </div>

          <span className="text-right font-mono text-meta tabular-nums text-text-muted">
            {track.duration_secs > 0 ? formatSeconds(track.duration_secs) : "--:--"}
          </span>
        </div>
      </ContextMenuTrigger>

      <TrackContextMenu
        track={track}
        liked={liked}
        onPlay={onPlay}
        onToggleLike={() => void handleLike()}
        onRemoveFromPlaylist={onRemoveFromPlaylist}
      />
    </ContextMenu>
  );
}
