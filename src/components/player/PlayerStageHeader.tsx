import { AlignLeft, Disc3, ListMusic, Maximize2, Minimize2, RotateCcw, Type } from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import type { Track } from "@/api/types";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { DEFAULT_TRANSLATE_LANG, getLanguageOption, isSameLanguage } from "@/lib/languages";
import { EASE_ENTER, EASE_EXIT } from "@/lib/motion";
import type { AlbumTrackPosition } from "@/lib/use-album-track-position";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

import { LyricsTranslateControl } from "./LyricsTranslateControl";
import { StageOptionsMenu } from "./StageOptionsMenu";

function formatAlbumPosition({ index, total }: AlbumTrackPosition): string {
  const padLen = Math.max(2, String(total).length);
  return `${String(index).padStart(padLen, "0")} / ${String(total).padStart(padLen, "0")}`;
}

interface PlayerStageHeaderProps {
  track: Track;
  albumPosition: AlbumTrackPosition | null;
  isOffline: boolean;
  mobilePane: "stage" | "lyrics";
  onChangeMobilePane: (pane: "stage" | "lyrics") => void;
}

export function PlayerStageHeader({
  track,
  albumPosition,
  isOffline,
  mobilePane,
  onChangeMobilePane,
}: PlayerStageHeaderProps) {
  const lyrics = usePlaybackStore((s) => s.lyrics);
  const lyricsLoading = usePlaybackStore((s) => s.lyricsLoading);
  const retryLyrics = usePlaybackStore((s) => s.retryLyrics);
  const translateEnabled = usePlaybackStore((s) => s.translateEnabled);
  const translatedLyrics = usePlaybackStore((s) => s.translatedLyrics);
  const translating = usePlaybackStore((s) => s.translating);
  const translateError = usePlaybackStore((s) => s.translateError);
  const toggleTranslate = usePlaybackStore((s) => s.toggleTranslate);
  const translateCurrentLyrics = usePlaybackStore((s) => s.translateCurrentLyrics);

  const translateLang = useSettingsStore(
    (s) => s.config.lyrics_translate_lang || DEFAULT_TRANSLATE_LANG,
  );
  const patchConfig = useSettingsStore((s) => s.patchConfig);
  const mode = useUiStore((s) => s.lyricsMode);
  const setMode = useUiStore((s) => s.setLyricsMode);
  const stageRightPane = useUiStore((s) => s.stageRightPane);
  const setStageRightPane = useUiStore((s) => s.setStageRightPane);
  const focusMode = useUiStore((s) => s.focusMode);
  const toggleFocusMode = useUiStore((s) => s.toggleFocusMode);
  const pushToast = useUiStore((s) => s.pushToast);

  const langOption = getLanguageOption(translateLang);
  const hasLyrics = Boolean(lyrics && !lyrics.instrumental);
  const showingUpNext = stageRightPane === "upnext" || (!lyricsLoading && !hasLyrics);
  const activeTab = showingUpNext ? "upnext" : mode;
  const activeTranslation =
    translateEnabled &&
    lyrics &&
    translatedLyrics &&
    translatedLyrics.track_id === lyrics.track_id &&
    translatedLyrics.target_lang.toLowerCase() === langOption.code.toLowerCase()
      ? translatedLyrics
      : null;
  const sameLanguage = isSameLanguage(activeTranslation?.detected_source_lang, langOption.code);
  const sourceLabel = lyrics
    ? lyrics.synced.length > 0
      ? `Synced · ${lyrics.source}`
      : lyrics.source
    : null;

  const handleSelectLanguage = async (code: string) => {
    try {
      await patchConfig({ lyrics_translate_lang: code });
    } catch {
      pushToast("Failed to save translation language", "error");
      return;
    }
    if (usePlaybackStore.getState().translateEnabled) {
      await translateCurrentLyrics(code);
    } else {
      await toggleTranslate();
    }
  };

  const handleSelectLyricsMode = (nextMode: "script" | "kinetic") => {
    setMode(nextMode);
    if (!lyrics && !lyricsLoading) void retryLyrics();
  };

  const tabs = [
    {
      id: "script" as const,
      label: sourceLabel ? `Script Lyrics · ${sourceLabel}` : "Script Lyrics",
      aria: "Script lyrics mode",
      icon: AlignLeft,
      onClick: () => handleSelectLyricsMode("script"),
    },
    {
      id: "kinetic" as const,
      label: sourceLabel ? `Kinetic Lyrics · ${sourceLabel}` : "Kinetic Motion Lyrics",
      aria: "Kinetic lyrics mode",
      icon: Type,
      onClick: () => handleSelectLyricsMode("kinetic"),
    },
    {
      id: "upnext" as const,
      label: "Up Next Split View",
      aria: "Up Next split view",
      icon: ListMusic,
      onClick: () => setStageRightPane("upnext"),
    },
  ];

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.id === activeTab),
  );

  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="inline-flex items-center rounded-md border border-border-subtle/80 bg-bg-surface/85 p-0.5 @2xl:hidden">
          <button
            type="button"
            onClick={() => onChangeMobilePane("stage")}
            aria-label="Show artwork"
            className={cn(
              "inline-flex h-6 w-8 cursor-pointer items-center justify-center rounded-sm transition-colors duration-fast",
              mobilePane === "stage"
                ? "bg-accent text-accent-fg"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            <Disc3 className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
          <button
            type="button"
            onClick={() => onChangeMobilePane("lyrics")}
            aria-label={showingUpNext ? "Show Up Next" : "Show lyrics"}
            className={cn(
              "inline-flex h-6 w-8 cursor-pointer items-center justify-center rounded-sm transition-colors duration-fast",
              mobilePane === "lyrics"
                ? "bg-accent text-accent-fg"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {showingUpNext ? (
              <ListMusic className="h-3.5 w-3.5" strokeWidth={1.7} />
            ) : (
              <AlignLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
            )}
          </button>
        </div>

        <AnimatePresence initial={false} mode="wait">
          {albumPosition ? (
            <m.span
              key={`${albumPosition.index}/${albumPosition.total}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_ENTER } }}
              exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_EXIT } }}
              title={`Track ${albumPosition.index} of ${albumPosition.total} on this album`}
              className="shrink-0 font-mono text-meta font-medium tabular-nums tracking-wider text-text-secondary"
            >
              {formatAlbumPosition(albumPosition)}
            </m.span>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {hasLyrics && !showingUpNext && translateError ? (
          <Tooltip label={`${translateError} — Click to retry`} side="bottom">
            <button
              type="button"
              onClick={() => void translateCurrentLyrics(langOption.code)}
              aria-label="Retry translation"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-danger/40 bg-bg-surface/90 text-danger transition-colors duration-fast hover:bg-bg-hover"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
          </Tooltip>
        ) : null}

        <fieldset
          aria-label="Stage right pane mode"
          className="inline-flex items-center rounded-md border border-border-subtle/80 bg-bg-surface/85 p-0.5"
        >
          <div className="relative inline-flex items-center">
            <m.span
              aria-hidden="true"
              initial={false}
              animate={{ x: `${activeIndex * 100}%` }}
              transition={{ type: "spring", stiffness: 360, damping: 32, mass: 0.85 }}
              className="pointer-events-none absolute inset-y-0 left-0 w-7 rounded-sm bg-accent"
            />
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <Tooltip key={tab.id} label={tab.label} side="bottom">
                  <button
                    type="button"
                    onClick={tab.onClick}
                    aria-label={tab.aria}
                    aria-pressed={active}
                    className={cn(
                      "relative z-10 inline-flex h-6 w-7 cursor-pointer items-center justify-center rounded-sm transition-[color,transform] duration-fast ease-utilitarian active:scale-90",
                      active ? "text-accent-fg" : "text-text-secondary hover:text-text-primary",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                  </button>
                </Tooltip>
              );
            })}
          </div>
        </fieldset>

        {/* Width-collapsing slot: siblings glide instead of jumping when lyrics come and go.
            The negative margin cancels the parent's 6px gap while collapsed. */}
        <AnimatePresence initial={false}>
          {hasLyrics && !showingUpNext ? (
            <m.div
              key="translate-control"
              initial={{ width: 0, opacity: 0, marginLeft: -6 }}
              animate={{
                width: "auto",
                opacity: 1,
                marginLeft: 0,
                transition: {
                  width: { duration: 0.22, ease: EASE_ENTER },
                  marginLeft: { duration: 0.22, ease: EASE_ENTER },
                  opacity: { duration: 0.16, delay: 0.05, ease: EASE_ENTER },
                },
              }}
              exit={{
                width: 0,
                opacity: 0,
                marginLeft: -6,
                transition: {
                  width: { duration: 0.18, ease: EASE_EXIT },
                  marginLeft: { duration: 0.18, ease: EASE_EXIT },
                  opacity: { duration: 0.1, ease: EASE_EXIT },
                },
              }}
              className="flex shrink-0 justify-end overflow-hidden"
            >
              <LyricsTranslateControl
                langOption={langOption}
                translateEnabled={translateEnabled}
                translating={translating}
                sameLanguage={sameLanguage}
                onToggleTranslate={() => void toggleTranslate()}
                onSelectLanguage={(code) => void handleSelectLanguage(code)}
              />
            </m.div>
          ) : null}
        </AnimatePresence>

        <span className="mx-0.5 hidden h-4 w-px bg-border-subtle/70 @2xl:block" />

        <Tooltip
          label={focusMode ? "Exit Focus Mode (Esc)" : "Cinema Focus Mode (F)"}
          side="bottom"
        >
          <button
            type="button"
            onClick={toggleFocusMode}
            aria-label={focusMode ? "Exit focus mode" : "Enter focus mode"}
            className={cn(
              "hidden h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-md border transition-[color,background-color,border-color,transform] duration-fast ease-utilitarian active:scale-95 @2xl:inline-flex",
              focusMode
                ? "border-border-strong bg-bg-active text-text-primary"
                : "border-transparent text-text-secondary hover:bg-bg-hover/80 hover:text-text-primary",
            )}
          >
            {focusMode ? (
              <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
            )}
          </button>
        </Tooltip>

        <StageOptionsMenu track={track} isOffline={isOffline} hasLyrics={hasLyrics} />
      </div>
    </div>
  );
}
