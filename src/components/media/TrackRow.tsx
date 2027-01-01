import { ArrowDown, ArrowUp, Heart, ListPlus, Play } from "lucide-react";
import { memo } from "react";

import type { Track } from "@/api/types";
import { ContextMenu, ContextMenuTrigger } from "@/components/primitives/ContextMenu";
import { EqualizerBars } from "@/components/primitives/EqualizerBars";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { Tooltip } from "@/components/primitives/Tooltip";
import { TruncatedText } from "@/components/primitives/TruncatedText";
import { cn } from "@/lib/cn";
import { formatCompactPlayCount, formatSeconds } from "@/lib/format";
import { toggleTrackLikeWithToast } from "@/lib/track-helpers";
import {
  onRowBackgroundDoubleClick,
  openTrackAlbum,
  openTrackArtist,
} from "@/lib/track-navigation";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

import { ArtworkFrame } from "./ArtworkFrame";
import { TrackActionButton } from "./TrackActionButton";
import { TrackContextMenu } from "./TrackContextMenu";
import { getTrackGridCols } from "./track-grid";

export interface TrackRowProps {
  track: Track;
  index?: number;
  showArtwork?: boolean;
  showAlbum?: boolean;
  showPlayCount?: boolean;
  showTime?: boolean;
  showVideoBadge?: boolean;
  isPlaying?: boolean;
  inAlbumView?: boolean;
  localPlaylistId?: number;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onPlay?: () => void;
  onPlayIndex?: (index: number) => void;
  onRemoveFromPlaylist?: () => void;
  onRemoveTrack?: (track: Track) => void;
  onMoveUp?: () => void;
  onMoveUpIndex?: (index: number) => void;
  onMoveDown?: () => void;
  onMoveDownIndex?: (index: number) => void;
}

/**
 * Isolated equalizer subscription so Play/Pause toggles only re-render the single active row
 * rather than every visible TrackRow in a 200-track playlist.
 */
function ActiveTrackEqualizer() {
  const playbackRunning = usePlaybackStore((s) => s.status.kind === "playing");
  return <EqualizerBars active={playbackRunning} />;
}

export const TrackRow = memo(function TrackRow({
  track,
  index,
  showArtwork = true,
  showAlbum = true,
  showPlayCount = false,
  showTime = true,
  showVideoBadge = true,
  isPlaying = false,
  inAlbumView = false,
  localPlaylistId,
  canMoveUp,
  canMoveDown,
  onPlay,
  onPlayIndex,
  onRemoveFromPlaylist,
  onRemoveTrack,
  onMoveUp,
  onMoveUpIndex,
  onMoveDown,
  onMoveDownIndex,
}: TrackRowProps) {
  const liked = useLibraryStore((s) => s.likedIds.has(track.id));
  const openAddToPlaylist = useUiStore((s) => s.openAddToPlaylist);

  const handlePlay = () => {
    if (onPlay) onPlay();
    else if (onPlayIndex && index !== undefined) onPlayIndex(index);
  };
  const handleMoveUp =
    onMoveUp ?? (onMoveUpIndex && index !== undefined ? () => onMoveUpIndex(index) : undefined);
  const handleMoveDown =
    onMoveDown ??
    (onMoveDownIndex && index !== undefined ? () => onMoveDownIndex(index) : undefined);
  const handleRemove =
    onRemoveFromPlaylist ?? (onRemoveTrack ? () => onRemoveTrack(track) : undefined);

  const showReorder = localPlaylistId !== undefined && Boolean(handleMoveUp || handleMoveDown);
  const gridCols = getTrackGridCols({ showAlbum, showPlayCount, showTime, showReorder });

  const handleLike = () => toggleTrackLikeWithToast(track);

  const handleTitleClick = () => {
    const route = useNavigationStore.getState().current;
    const alreadyOnTrackAlbum =
      inAlbumView ||
      (route.page === "album" && Boolean(track.album_id) && route.browseId === track.album_id);
    if (alreadyOnTrackAlbum) {
      handlePlay();
    } else {
      void openTrackAlbum(track);
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: Desktop row double-click shortcut; accessible Play button inside row. */}
        <div
          onDoubleClick={(e) => onRowBackgroundDoubleClick(e, handlePlay)}
          className={cn(
            "group grid h-12 items-center gap-2 rounded-md px-1.5 transition-colors duration-fast ease-utilitarian hover:bg-bg-hover/80 @lg:gap-3 @lg:px-2.5",
            gridCols,
            isPlaying && "bg-bg-elevated/85",
          )}
        >
          <button
            type="button"
            onClick={handlePlay}
            aria-label={`Play ${track.title}`}
            className="flex h-full cursor-pointer items-center justify-center font-mono text-meta tabular-nums text-text-muted"
          >
            {isPlaying ? (
              <ActiveTrackEqualizer />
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
                onClick={handlePlay}
                aria-label={`Play ${track.title}`}
                className="shrink-0 cursor-pointer"
              >
                <ArtworkFrame
                  src={track.thumbnail_url}
                  alt={track.title}
                  variant="square"
                  sizeHint="thumb"
                  sourceKind={track.source_kind}
                  aspect={track.artwork_aspect}
                  rounded="sm"
                  className="h-9 w-9"
                />
              </button>
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTitleClick}
                  title={
                    inAlbumView
                      ? `Play ${track.title}`
                      : `Open album · ${track.album ?? track.title}`
                  }
                  className={cn(
                    "min-w-0 max-w-full cursor-pointer text-left text-body font-medium hover:underline",
                    isPlaying ? "text-accent" : "text-text-primary",
                  )}
                >
                  <TruncatedText text={track.title} />
                </button>
                {track.explicit ? <ExplicitBadge /> : null}
                {showVideoBadge && track.source_kind === "video" ? (
                  <span className="shrink-0 rounded-sm border border-border-subtle bg-bg-elevated/80 px-1 font-mono text-meta text-text-muted">
                    VID
                  </span>
                ) : null}
              </div>
              <div className="min-w-0 text-meta text-text-secondary">
                <button
                  type="button"
                  onClick={() => void openTrackArtist(track)}
                  title={`Open artist · ${track.artist}`}
                  className="block max-w-full cursor-pointer text-left hover:text-text-primary hover:underline"
                >
                  <TruncatedText text={track.artist} />
                </button>
              </div>
            </div>
          </div>

          {showAlbum ? (
            <div className="hidden min-w-0 text-meta text-text-muted @xl:block">
              {track.album ? (
                <button
                  type="button"
                  onClick={() => void openTrackAlbum(track)}
                  className="block max-w-full cursor-pointer text-left hover:text-text-primary hover:underline"
                >
                  <TruncatedText text={track.album} />
                </button>
              ) : null}
            </div>
          ) : null}

          {showPlayCount ? (
            <span className="hidden truncate text-right font-mono text-meta tabular-nums text-text-muted @2xl:block">
              {formatCompactPlayCount(track.play_count)}
            </span>
          ) : null}

          <div className="hidden items-center justify-end gap-0.5 @lg:flex">
            {showReorder ? (
              <>
                <button
                  type="button"
                  disabled={!canMoveUp || !handleMoveUp}
                  onClick={handleMoveUp}
                  aria-label="Move track up"
                  className="pointer-events-none inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted opacity-0 transition-opacity duration-fast hover:bg-bg-active hover:text-text-primary disabled:opacity-25 group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
                >
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown || !handleMoveDown}
                  onClick={handleMoveDown}
                  aria-label="Move track down"
                  className="pointer-events-none inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-text-muted opacity-0 transition-opacity duration-fast hover:bg-bg-active hover:text-text-primary disabled:opacity-25 group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
                >
                  <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
              </>
            ) : null}
            <Tooltip label="Add to Playlist">
              <button
                type="button"
                onClick={() => openAddToPlaylist(track)}
                aria-label={`Add ${track.title} to playlist`}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-text-muted opacity-0 transition-opacity duration-fast hover:bg-bg-active hover:text-text-primary group-hover:opacity-100 focus-visible:opacity-100"
              >
                <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
            </Tooltip>
            <Tooltip label={liked ? "Remove from Liked" : "Save to Liked"}>
              <button
                type="button"
                onClick={() => void handleLike()}
                aria-label={liked ? "Unlike track" : "Like track"}
                className={cn(
                  "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm transition-colors duration-fast hover:bg-bg-active",
                  liked
                    ? "text-text-primary opacity-100"
                    : "text-text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                )}
              >
                <Heart className={cn("h-3.5 w-3.5", liked && "fill-current")} strokeWidth={1.6} />
              </button>
            </Tooltip>
          </div>

          {showTime ? (
            <span className="text-right font-mono text-meta tabular-nums text-text-muted">
              {track.duration_secs > 0 ? formatSeconds(track.duration_secs) : ""}
            </span>
          ) : null}

          <div className="flex justify-end">
            <TrackActionButton
              track={track}
              liked={liked}
              onPlay={handlePlay}
              onToggleLike={() => void handleLike()}
              onRemoveFromPlaylist={handleRemove}
            />
          </div>
        </div>
      </ContextMenuTrigger>

      <TrackContextMenu
        track={track}
        liked={liked}
        onPlay={handlePlay}
        onToggleLike={() => void handleLike()}
        onRemoveFromPlaylist={handleRemove}
      />
    </ContextMenu>
  );
});
