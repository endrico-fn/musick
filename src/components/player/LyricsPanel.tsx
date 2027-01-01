import { AnimatePresence, m } from "motion/react";
import { useMemo } from "react";

import { api } from "@/api/commands";
import { LyricsSkeleton } from "@/components/primitives/Skeleton";
import { DEFAULT_TRANSLATE_LANG, getLanguageOption, isSameLanguage } from "@/lib/languages";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { usePlaybackStore } from "@/stores/playback";
import { useSettingsStore } from "@/stores/settings";
import { useUiStore } from "@/stores/ui";

import { EASE_ENTER, EASE_EXIT } from "@/lib/motion";

import { KineticLyricsView } from "./KineticLyricsView";
import { ScriptLyricsView } from "./ScriptLyricsView";
import { StageUpNextView } from "./StageUpNextView";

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

  let viewKey: string;
  let content: React.ReactNode;

  if (stageRightPane === "upnext") {
    viewKey = "stage-upnext-manual";
    content = <StageUpNextView reason="manual" />;
  } else if (loading) {
    viewKey = "stage-loading";
    content = showSkeleton ? <LyricsSkeleton /> : <div className="h-full" />;
  } else if (!lyrics) {
    viewKey = "stage-upnext-unavailable";
    content = <StageUpNextView reason="unavailable" onRetryLyrics={() => void retryLyrics()} />;
  } else if (lyrics.instrumental) {
    viewKey = "stage-upnext-instrumental";
    content = <StageUpNextView reason="instrumental" />;
  } else if (mode === "kinetic") {
    viewKey = "stage-kinetic";
    content = (
      <KineticLyricsView
        synced={lyrics.synced}
        plainLines={plainLines}
        translatedSynced={translatedSynced}
        translatedPlain={translatedPlain}
        onSeekMs={handleSeekMs}
      />
    );
  } else {
    viewKey = "stage-script";
    content = (
      <ScriptLyricsView
        synced={lyrics.synced}
        plainLines={plainLines}
        translatedSynced={translatedSynced}
        translatedPlain={translatedPlain}
        onSeekMs={handleSeekMs}
      />
    );
  }

  return (
    <div className="flex h-full flex-col overflow-clip">
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={viewKey}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_ENTER } }}
          exit={{ opacity: 0, y: -3, transition: { duration: 0.1, ease: EASE_EXIT } }}
          className="flex min-h-0 flex-1 flex-col overflow-clip"
        >
          {content}
        </m.div>
      </AnimatePresence>
    </div>
  );
}
