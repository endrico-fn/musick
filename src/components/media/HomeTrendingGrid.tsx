import { Heart, Play } from "lucide-react";

import type { Track } from "@/api/types";
import { ContextMenu, ContextMenuTrigger } from "@/components/primitives/ContextMenu";
import { EqualizerBars } from "@/components/primitives/EqualizerBars";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { Tooltip } from "@/components/primitives/Tooltip";
import { TruncatedText } from "@/components/primitives/TruncatedText";
import { cn } from "@/lib/cn";
import {
  onRowBackgroundDoubleClick,
  openTrackAlbum,
  openTrackArtist,
} from "@/lib/track-navigation";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

import { ArtworkFrame } from "./ArtworkFrame";
import { TrackActionButton } from "./TrackActionButton";
import { TrackContextMenu } from "./TrackContextMenu";

interface HomeTrendingGridProps {
  tracks: Track[];
  activeTrackId: string | undefined;
  onPlayTrack: (index: number) => void;
}

function ActiveTrendingEqualizer() {
  const playbackRunning = usePlaybackStore((s) => s.status.kind === "playing");
  return <EqualizerBars active={playbackRunning} />;
}

/**
 * Self-contained responsive trending chart ledger in pure obsidian minimalism
 * with zero-padded tabular ranking, play count, Heart status, and contextual actions.
 */
export function HomeTrendingGrid({ tracks, activeTrackId, onPlayTrack }: HomeTrendingGridProps) {
  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const pushToast = useUiStore((s) => s.pushToast);

  const keyedTracks = (() => {
    const counts = new Map<string, number>();
    return tracks.map((track, idx) => {
      const occ = (counts.get(track.id) ?? 0) + 1;
      counts.set(track.id, occ);
      return { track, idx, key: `trend-${track.id}#${occ}` };
    });
  })();

  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-x-5 gap-y-1 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {keyedTracks.map(({ track, idx, key }) => {
          const isPlaying = activeTrackId === track.id;
          const liked = likedIds.has(track.id);

          const handleLike = async () => {
            try {
              const next = await toggleLike(track);
              pushToast(next ? `Liked "${track.title}"` : `Removed "${track.title}" from Liked`);
            } catch {
              pushToast("Failed to update Liked Songs", "error");
            }
          };

          return (
            <ContextMenu key={key}>
              <ContextMenuTrigger asChild>
                {/* biome-ignore lint/a11y/noStaticElementInteractions: Desktop row double-click shortcut; accessible Play button inside row. */}
                <div
                  onDoubleClick={(e) => onRowBackgroundDoubleClick(e, () => onPlayTrack(idx))}
                  className={cn(
                    "group flex h-14 min-w-0 items-center gap-2.5 rounded-md border border-transparent px-2 transition-colors duration-fast ease-utilitarian hover:border-border-subtle/80 hover:bg-bg-hover/80",
                    isPlaying && "border-border-subtle bg-bg-elevated/90",
                  )}
                >
                  <span className="w-6 shrink-0 text-right font-mono text-meta tabular-nums text-text-muted">
                    {String(idx + 1).padStart(2, "0")}
                  </span>

                  <button
                    type="button"
                    onClick={() => onPlayTrack(idx)}
                    aria-label={`Play ${track.title}`}
                    className="group/art relative shrink-0 cursor-pointer"
                  >
                    <ArtworkFrame
                      src={track.thumbnail_url}
                      alt={track.title}
                      variant="square"
                      sizeHint="thumb"
                      sourceKind={track.source_kind}
                      aspect={track.artwork_aspect}
                      rounded="sm"
                      className="h-10 w-10"
                    />
                    <span
                      className={cn(
                        "absolute inset-0 flex items-center justify-center rounded-sm bg-bg-void/65 transition-opacity duration-fast",
                        isPlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                      )}
                    >
                      {isPlaying ? (
                        <ActiveTrendingEqualizer />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-text-primary text-text-primary" />
                      )}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void openTrackAlbum(track)}
                        title={`Open album · ${track.album ?? track.title}`}
                        className={cn(
                          "min-w-0 max-w-full cursor-pointer text-left text-body font-medium hover:underline",
                          isPlaying ? "text-accent" : "text-text-primary",
                        )}
                      >
                        <TruncatedText text={track.title} />
                      </button>
                      {track.explicit ? <ExplicitBadge /> : null}
                    </div>
                    <div className="flex min-w-0 items-center gap-1 text-meta text-text-muted">
                      <button
                        type="button"
                        onClick={() => void openTrackArtist(track)}
                        className="min-w-0 max-w-full cursor-pointer truncate text-left text-text-secondary hover:text-text-primary hover:underline"
                      >
                        {track.artist}
                      </button>
                      {track.play_count ? (
                        <span className="shrink-0 font-mono tabular-nums">
                          · {track.play_count}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <Tooltip label={liked ? "Remove from Liked" : "Save to Liked"}>
                      <button
                        type="button"
                        onClick={() => void handleLike()}
                        aria-label={liked ? "Unlike track" : "Like track"}
                        className={cn(
                          "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm transition-colors hover:bg-bg-active",
                          liked
                            ? "text-text-primary opacity-100"
                            : "text-text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                        )}
                      >
                        <Heart
                          className={cn("h-3.5 w-3.5", liked && "fill-current")}
                          strokeWidth={1.6}
                        />
                      </button>
                    </Tooltip>
                    <TrackActionButton
                      track={track}
                      liked={liked}
                      onPlay={() => onPlayTrack(idx)}
                      onToggleLike={() => void handleLike()}
                    />
                  </div>
                </div>
              </ContextMenuTrigger>

              <TrackContextMenu
                track={track}
                liked={liked}
                onPlay={() => onPlayTrack(idx)}
                onToggleLike={() => void handleLike()}
              />
            </ContextMenu>
          );
        })}
      </div>
    </div>
  );
}
