import { Play } from "lucide-react";

import type { Track } from "@/api/types";
import { ContextMenu, ContextMenuTrigger } from "@/components/primitives/ContextMenu";
import { EqualizerBars } from "@/components/primitives/EqualizerBars";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { TruncatedText } from "@/components/primitives/TruncatedText";
import { cn } from "@/lib/cn";
import { formatSeconds } from "@/lib/format";
import {
  onRowBackgroundDoubleClick,
  openTrackAlbum,
  openTrackArtist,
} from "@/lib/track-navigation";
import { useLibraryStore } from "@/stores/library";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

import { ArtworkFrame } from "./ArtworkFrame";
import { TrackContextMenu } from "./TrackContextMenu";

interface HomeQuickResumeProps {
  tracks: Track[];
  activeTrackId: string | undefined;
  onPlayTrack: (index: number) => void;
}

function ActiveResumeEqualizer() {
  const playbackRunning = usePlaybackStore((s) => s.status.kind === "playing");
  return <EqualizerBars active={playbackRunning} />;
}

/**
 * Compact full-width horizontal quick-resume strip for Recently Played tracks.
 * Keeps Home uncluttered (1 row on desktop) while preserving full title legibility.
 */
export function HomeQuickResume({ tracks, activeTrackId, onPlayTrack }: HomeQuickResumeProps) {
  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const pushToast = useUiStore((s) => s.pushToast);

  const keyedTracks = (() => {
    const counts = new Map<string, number>();
    return tracks.map((track, idx) => {
      const occ = (counts.get(track.id) ?? 0) + 1;
      counts.set(track.id, occ);
      return { track, idx, key: `resume-${track.id}#${occ}` };
    });
  })();

  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2 @4xl:grid-cols-4">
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
                    "group flex h-14 min-w-0 items-center gap-3 rounded-md border px-2.5 transition-colors duration-fast ease-utilitarian",
                    isPlaying
                      ? "border-border-strong bg-bg-elevated"
                      : "border-border-subtle/70 bg-bg-surface/75 hover:border-border-strong hover:bg-bg-elevated/85",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(idx)}
                    aria-label={`Play ${track.title}`}
                    className="relative shrink-0 cursor-pointer"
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
                        <ActiveResumeEqualizer />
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
                    <button
                      type="button"
                      onClick={() => void openTrackArtist(track)}
                      className="block max-w-full cursor-pointer truncate text-left text-meta text-text-secondary hover:text-text-primary hover:underline"
                    >
                      {track.artist}
                    </button>
                  </div>

                  {track.duration_secs > 0 ? (
                    <span className="shrink-0 font-mono text-meta tabular-nums text-text-muted">
                      {formatSeconds(track.duration_secs)}
                    </span>
                  ) : null}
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
