import { Heart, ListMusic, ListPlus, Maximize2, Mic2, Minimize2, Pause, Play } from "lucide-react";
import { useEffect } from "react";

import { api } from "@/api/commands";
import { ArtworkFrame, preloadArtwork } from "@/components/media/ArtworkFrame";
import { Button } from "@/components/primitives/Button";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { Spinner } from "@/components/primitives/Spinner";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { openTrackAlbum, openTrackArtist } from "@/lib/track-navigation";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

import { ConsoleTimelineRail, ConsoleTimeReadout } from "./ConsoleTimelineRail";
import { PlayerBarSignalPill } from "./PlayerBarSignalPill";
import { PlayerBarTransport } from "./PlayerBarTransport";
import { PlayerBarVolume } from "./PlayerBarVolume";

export function PlayerBar({ active = true }: { active?: boolean }) {
  const status = usePlaybackStore((s) => s.status);
  const track = usePlaybackStore((s) => s.track);
  const streamInfo = usePlaybackStore((s) => s.streamInfo);
  const queue = usePlaybackStore((s) => s.queue);

  const liked = useLibraryStore((s) => (track ? s.likedIds.has(track.id) : false));
  const toggleLike = useLibraryStore((s) => s.toggleLike);
  const navigate = useNavigationStore((s) => s.navigate);
  const goBack = useNavigationStore((s) => s.goBack);
  const canGoBack = useNavigationStore((s) => s.backStack.length > 0);
  const currentRoute = useNavigationStore((s) => s.current);
  const queueOpen = useUiStore((s) => s.queueOpen);
  const toggleQueue = useUiStore((s) => s.toggleQueue);
  const openAddToPlaylist = useUiStore((s) => s.openAddToPlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const onPlayerPage = currentRoute.page === "player";
  const thumbnailUrl = track?.thumbnail_url;

  // Warm the Now Playing hero artwork so opening the stage never paints an empty frame.
  useEffect(() => {
    preloadArtwork(thumbnailUrl, "hero");
  }, [thumbnailUrl]);
  const isPlaying = status.kind === "playing";
  const isBusy = status.kind === "loading" || status.kind === "buffering";
  const upcomingCount =
    queue.current_index !== null ? Math.max(0, queue.tracks.length - queue.current_index - 1) : 0;

  const handleLike = async () => {
    if (!track) return;
    try {
      const next = await toggleLike(track);
      pushToast(next ? `Liked "${track.title}"` : `Removed "${track.title}" from Liked`);
    } catch {
      pushToast("Failed to update Liked Songs", "error");
    }
  };

  const handleToggleNowPlaying = () => {
    if (onPlayerPage) {
      if (canGoBack) goBack();
      else navigate({ page: "home" });
    } else {
      navigate({ page: "player" });
    }
  };

  return (
    <footer className="float-bar-glass relative z-30 grid h-16 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border-subtle/75 px-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-4 sm:px-5">
      <ConsoleTimelineRail hasTrack={Boolean(track)} active={active} />

      <div className="flex min-w-0 items-center gap-3">
        <Tooltip label={onPlayerPage ? "Close Stage (Ctrl+L)" : "Open Stage & Lyrics (Ctrl+L)"}>
          <button
            type="button"
            disabled={!track && !onPlayerPage}
            onClick={handleToggleNowPlaying}
            aria-label={onPlayerPage ? "Close Now Playing view" : "Open Now Playing view"}
            className="group relative shrink-0 cursor-pointer rounded-md focus-visible:outline-none disabled:cursor-default"
          >
            <ArtworkFrame
              src={track?.thumbnail_url}
              alt={track?.title ?? "No track"}
              variant="square"
              sizeHint="thumb"
              sourceKind={track?.source_kind}
              aspect={track?.artwork_aspect}
              rounded="md"
              className="h-10 w-10 transition-transform duration-fast ease-utilitarian group-hover:scale-[1.03]"
            />
            {track ? (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-md bg-bg-void/55 opacity-0 transition-opacity duration-fast group-hover:opacity-100">
                {onPlayerPage ? (
                  <Minimize2 className="h-3.5 w-3.5 text-text-primary" strokeWidth={1.8} />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-text-primary" strokeWidth={1.8} />
                )}
              </span>
            ) : null}
          </button>
        </Tooltip>

        <div className="min-w-0">
          {track ? (
            <>
              <div className="flex min-w-0 items-center gap-1.5">
                <Tooltip
                  label={track.album ? `${track.title} · Album: ${track.album}` : track.title}
                >
                  <button
                    type="button"
                    onClick={() => void openTrackAlbum(track)}
                    className="min-w-0 max-w-full cursor-pointer truncate text-left text-body font-medium text-text-primary transition-colors duration-fast hover:text-accent hover:underline"
                  >
                    {track.title}
                  </button>
                </Tooltip>
                {track.explicit ? <ExplicitBadge /> : null}
              </div>
              <Tooltip label={`Artist · ${track.artist}`}>
                <button
                  type="button"
                  onClick={() => void openTrackArtist(track)}
                  className="block max-w-full cursor-pointer truncate text-left text-meta text-text-secondary transition-colors duration-fast hover:text-text-primary hover:underline"
                >
                  {track.artist}
                </button>
              </Tooltip>
            </>
          ) : (
            <>
              <p className="truncate text-body font-medium text-text-primary">Standby</p>
              <p className="truncate text-meta text-text-muted">Press Ctrl+K to search</p>
            </>
          )}
        </div>

        {track ? (
          <div className="hidden shrink-0 items-center gap-0.5 lg:flex">
            <Tooltip label={liked ? "Remove from Liked" : "Save to Liked"}>
              <Button
                variant="ghost"
                size="iconSm"
                onClick={() => void handleLike()}
                aria-label={liked ? "Unlike active track" : "Like active track"}
                className={cn("active:scale-90", liked && "text-text-primary")}
              >
                <Heart
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-fast",
                    liked && "scale-105 fill-text-primary text-text-primary",
                  )}
                  strokeWidth={1.7}
                />
              </Button>
            </Tooltip>
            <Tooltip label="Add to Playlist">
              <Button
                variant="ghost"
                size="iconSm"
                onClick={() => openAddToPlaylist(track)}
                aria-label="Add active track to playlist"
              >
                <ListPlus className="h-3.5 w-3.5" strokeWidth={1.7} />
              </Button>
            </Tooltip>
          </div>
        ) : null}
      </div>

      <div className="hidden sm:block">
        <PlayerBarTransport
          hasTrack={Boolean(track)}
          status={status}
          shuffle={queue.shuffle}
          repeat={queue.repeat}
        />
      </div>

      <div className="flex min-w-0 items-center justify-end gap-1">
        <div className="sm:hidden">
          <Button
            variant="primary"
            size="iconSm"
            disabled={!track}
            onClick={() => void api.togglePlayPause()}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="rounded-md"
          >
            {isBusy ? (
              <Spinner size="sm" label="Loading stream" />
            ) : isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" strokeWidth={1.6} />
            )}
          </Button>
        </div>

        <ConsoleTimeReadout active={active} />
        <PlayerBarSignalPill streamInfo={streamInfo} />

        <Tooltip label={onPlayerPage ? "Close Stage (Ctrl+L)" : "Lyrics & Stage (Ctrl+L)"}>
          <Button
            variant="ghost"
            size="iconSm"
            onClick={handleToggleNowPlaying}
            aria-label="Toggle Now Playing and Lyrics"
            className={cn(onPlayerPage && "bg-bg-active text-text-primary")}
          >
            {onPlayerPage ? (
              <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
            ) : (
              <Mic2 className="h-3.5 w-3.5" strokeWidth={1.7} />
            )}
          </Button>
        </Tooltip>

        <Tooltip
          label={upcomingCount > 0 ? `Queue · ${upcomingCount} up next (Ctrl+J)` : "Queue (Ctrl+J)"}
        >
          <Button
            variant="ghost"
            size="iconSm"
            onClick={toggleQueue}
            aria-label="Toggle playback queue"
            className={cn("relative", queueOpen && "bg-bg-active text-text-primary")}
          >
            <ListMusic className="h-3.5 w-3.5" strokeWidth={1.7} />
            {upcomingCount > 0 ? (
              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-live" />
            ) : null}
          </Button>
        </Tooltip>

        <PlayerBarVolume />
      </div>
    </footer>
  );
}
