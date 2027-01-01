import { useMemo } from "react";

import { api } from "@/api/commands";
import { LyricsSkeleton } from "@/components/primitives/Skeleton";
import { cn } from "@/lib/cn";
import { DEFAULT_TRANSLATE_LANG, getLanguageOption, isSameLanguage } from "@/lib/languages";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

import { KineticLyricsView } from "./KineticLyricsView";
import { ScriptLyricsView } from "./ScriptLyricsView";
import { StageUpNextView } from "./StageUpNextView";

type PaneId = "script" | "kinetic" | "upnext";

const PANE_ORDER: Record<PaneId, number> = {
  script: 0,
  kinetic: 1,
  upnext: 2,
};

function paneLayerClass(id: PaneId, activeId: PaneId): string {
  if (id === activeId) {
    return "z-10 opacity-100 translate-x-0 pointer-events-auto";
  }
  const offset = PANE_ORDER[id] < PANE_ORDER[activeId] ? "-translate-x-2" : "translate-x-2";
  return `z-0 opacity-0 ${offset} pointer-events-none`;
}

export function LyricsPanel() {
  const track = usePlaybackStore((s) => s.track);
  const lyrics = usePlaybackStore((s) => s.lyrics);
  const loading = usePlaybackStore((s) => s.lyricsLoading);
  const retryLyrics = usePlaybackStore((s) => s.retryLyrics);
  const translateEnabled = usePlaybackStore((s) => s.translateEnabled);
  const translatedLyrics = usePlaybackStore((s) => s.translatedLyrics);

  const translateLang = useSettingsStore(
    (s) => s.config.lyrics_translate_lang || DEFAULT_TRANSLATE_LANG,
  );
  const mode = useUiStore((s) => s.lyricsMode);
  const stageRightPane = useUiStore((s) => s.stageRightPane);
  const showSkeleton = useDelayedFlag(loading && stageRightPane === "lyrics", 120);

  const langOption = getLanguageOption(translateLang);
  const plainLines = useMemo(() => (lyrics?.plain ? lyrics.plain.split(/\r?\n/) : []), [lyrics]);

  if (!track) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-body text-text-muted">
        Play a track to follow synchronized lyrics or upcoming queue.
      </div>
    );
  }

  const activeTranslation =
    translateEnabled &&
    lyrics &&
    translatedLyrics &&
    translatedLyrics.track_id === lyrics.track_id &&
    translatedLyrics.target_lang.toLowerCase() === langOption.code.toLowerCase()
      ? translatedLyrics
      : null;
  const sameLanguage = isSameLanguage(activeTranslation?.detected_source_lang, langOption.code);
  const translatedSynced =
    !sameLanguage && activeTranslation ? activeTranslation.synced_lines : null;
  const translatedPlain = !sameLanguage && activeTranslation ? activeTranslation.plain_lines : null;

  const handleSeekMs = (ms: number) => {
    usePlaybackStore.getState().setPendingSeek(ms);
    void api.seekMs(ms);
  };

  const hasPlayableLyrics = Boolean(lyrics && !lyrics.instrumental);

  if (!hasPlayableLyrics) {
    if (stageRightPane === "upnext") {
      return <StageUpNextView reason="manual" />;
    }
    if (loading) {
      return showSkeleton ? <LyricsSkeleton /> : <div className="h-full" />;
    }
    if (!lyrics) {
      return <StageUpNextView reason="unavailable" onRetryLyrics={() => void retryLyrics()} />;
    }
    return <StageUpNextView reason="instrumental" />;
  }

  const activePane: PaneId = stageRightPane === "upnext" ? "upnext" : mode;

  return (
    <div className="relative h-full overflow-hidden">
      <div
        aria-hidden={activePane !== "script"}
        inert={activePane !== "script" || undefined}
        className={cn(
          "absolute inset-0 flex flex-col overflow-hidden bg-bg-void transition-[opacity,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          paneLayerClass("script", activePane),
        )}
      >
        <ScriptLyricsView
          synced={lyrics?.synced ?? []}
          plainLines={plainLines}
          translatedSynced={translatedSynced}
          translatedPlain={translatedPlain}
          active={activePane === "script"}
          onSeekMs={handleSeekMs}
        />
      </div>

      <div
        aria-hidden={activePane !== "kinetic"}
        inert={activePane !== "kinetic" || undefined}
        className={cn(
          "absolute inset-0 flex flex-col overflow-hidden bg-bg-void transition-[opacity,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          paneLayerClass("kinetic", activePane),
        )}
      >
        <KineticLyricsView
          synced={lyrics?.synced ?? []}
          plainLines={plainLines}
          translatedSynced={translatedSynced}
          translatedPlain={translatedPlain}
          active={activePane === "kinetic"}
          onSeekMs={handleSeekMs}
        />
      </div>

      <div
        aria-hidden={activePane !== "upnext"}
        inert={activePane !== "upnext" || undefined}
        className={cn(
          "absolute inset-0 flex flex-col overflow-hidden bg-bg-void transition-[opacity,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          paneLayerClass("upnext", activePane),
        )}
      >
        <StageUpNextView reason="manual" />
      </div>
    </div>
  );
}
