import { Check } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";

import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { EmptyState } from "@/components/media/MediaSections";
import { LyricsPanel } from "@/components/player/LyricsPanel";
import { PlayerStageControls } from "@/components/player/PlayerStageControls";
import { PlayerStageHeader } from "@/components/player/PlayerStageHeader";
import { Button } from "@/components/primitives/Button";
import { cn } from "@/lib/cn";
import { DURATION_CONTROL, EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import { useAlbumTrackPosition } from "@/lib/use-album-track-position";
import { useDownloadsStore } from "@/stores/downloads";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function PlayerPage() {
  const track = usePlaybackStore((s) => s.track);
  const status = usePlaybackStore((s) => s.status);
  const streamInfo = usePlaybackStore((s) => s.streamInfo);
  const queue = usePlaybackStore((s) => s.queue);
  const isOffline = useDownloadsStore((s) => (track ? s.downloadedIds.has(track.id) : false));

  const navigate = useNavigationStore((s) => s.navigate);
  const goBack = useNavigationStore((s) => s.goBack);
  const canGoBack = useNavigationStore((s) => s.backStack.length > 0);
  const focusMode = useUiStore((s) => s.focusMode);
  const exitFocusMode = useUiStore((s) => s.exitFocusMode);

  const [mobilePane, setMobilePane] = useState<"stage" | "lyrics">("stage");
  const albumPosition = useAlbumTrackPosition(track);

  const handleClosePlayer = () => {
    if (focusMode) exitFocusMode();
    if (canGoBack) goBack();
    else navigate({ page: "home" });
  };

  if (!track) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          title="Nothing Playing"
          description="Choose a track from Home, Search, or your Library to open the listening stage."
          action={
            <Button variant="secondary" size="sm" onClick={handleClosePlayer}>
              Back to Discover
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-clip bg-bg-void px-5 pt-3 pb-4 sm:px-8 lg:px-12 lg:pt-4 lg:pb-5">
      <div className="mx-auto flex min-h-0 w-full max-w-[1200px] flex-1 flex-col justify-between">
        <PlayerStageHeader
          track={track}
          albumPosition={albumPosition}
          isOffline={isOffline}
          mobilePane={mobilePane}
          onChangeMobilePane={setMobilePane}
        />

        <div className="flex min-h-0 flex-1 items-center overflow-hidden py-3">
          <div className="grid h-full w-full grid-cols-1 items-center gap-6 overflow-hidden @2xl:h-[min(55vh,440px)] @2xl:grid-cols-[min(55vh,440px)_minmax(0,1fr)] @2xl:gap-12 lg:gap-16 xl:gap-20">
            <div
              className={cn(
                "min-h-0 h-full flex-col items-center justify-center overflow-hidden @2xl:items-start",
                mobilePane === "stage" ? "flex" : "hidden @2xl:flex",
              )}
            >
              <div className="relative aspect-square h-full max-h-[min(55vh,440px)] w-auto max-w-full overflow-hidden rounded-md border border-border-subtle/50 bg-bg-void shadow-2xl">
                <AnimatePresence initial={false}>
                  <m.div
                    key={track.id}
                    initial={{ opacity: 0, scale: 0.985 }}
                    animate={{
                      opacity: 1,
                      scale: 1,
                      transition: { duration: DURATION_CONTROL + 0.06, ease: EASE_ENTER },
                    }}
                    exit={{
                      opacity: 0,
                      transition: { duration: 0.16, ease: EASE_EXIT },
                    }}
                    className="absolute inset-0"
                  >
                    <ArtworkFrame
                      src={track.thumbnail_url}
                      alt={track.title}
                      variant="square"
                      sizeHint="hero"
                      sourceKind={track.source_kind}
                      aspect={track.artwork_aspect}
                      rounded="md"
                      className="aspect-square h-full w-full border-0"
                    />
                  </m.div>
                </AnimatePresence>
                <AnimatePresence>
                  {isOffline ? (
                    <m.span
                      key="offline-badge"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.16, ease: EASE_ENTER }}
                      title="Available offline"
                      className="absolute right-2.5 bottom-2.5 z-10 inline-flex items-center gap-1 rounded-sm border border-live/40 bg-bg-void/85 px-1.5 py-0.5 font-mono text-meta text-live"
                    >
                      <Check className="h-3 w-3" strokeWidth={2} /> OFFLINE
                    </m.span>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>

            <div
              className={cn(
                "min-h-0 h-full overflow-hidden",
                mobilePane === "lyrics" ? "flex flex-col" : "hidden @2xl:flex @2xl:flex-col",
              )}
            >
              <LyricsPanel />
            </div>
          </div>
        </div>

        <PlayerStageControls track={track} status={status} queue={queue} streamInfo={streamInfo} />
      </div>
    </div>
  );
}
