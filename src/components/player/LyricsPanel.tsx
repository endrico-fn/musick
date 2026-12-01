import { RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";

import { api } from "@/api/commands";
import { Button } from "@/components/primitives/Button";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { cn } from "@/lib/cn";
import { usePlaybackStore } from "@/stores/playback";

export function LyricsPanel({ large = false }: { large?: boolean }) {
  const track = usePlaybackStore((s) => s.track);
  const lyrics = usePlaybackStore((s) => s.lyrics);
  const loading = usePlaybackStore((s) => s.lyricsLoading);
  const positionMs = usePlaybackStore((s) => s.positionMs);
  const retryLyrics = usePlaybackStore((s) => s.retryLyrics);

  const activeRef = useRef<HTMLButtonElement>(null);

  const activeIndex = useMemo(() => {
    if (!lyrics || lyrics.synced.length === 0) return -1;
    const pos = positionMs + 150;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      const line = lyrics.synced[i];
      if (line && line.time_ms <= pos) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, positionMs]);

  useEffect(() => {
    if (activeIndex >= 0) {
      activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeIndex]);

  if (!track) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-body text-text-muted">
        Play a track to load synchronized lyrics.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-body text-text-muted">
        Fetching lyrics from LRCLIB…
      </div>
    );
  }

  if (!lyrics) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-body font-medium text-text-primary">No lyrics available</p>
        <p className="text-meta text-text-muted">{track.title}</p>
        <Button variant="secondary" size="sm" onClick={() => void retryLyrics()}>
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} /> Retry
        </Button>
      </div>
    );
  }

  if (lyrics.instrumental) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center">
        <p className="text-section font-medium text-text-primary">Instrumental</p>
        <p className="text-meta text-text-muted">Verified via {lyrics.source}</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className={cn("space-y-2 p-4", large && "space-y-3 px-6 py-8")}>
        {lyrics.synced.length > 0 ? (
          lyrics.synced.map((line, idx) => {
            const isActive = idx === activeIndex;
            const isPast = idx < activeIndex;
            return (
              <button
                key={`${line.time_ms}-${line.text}`}
                ref={isActive ? activeRef : undefined}
                type="button"
                onClick={() => void api.seekMs(line.time_ms)}
                className={cn(
                  "block w-full cursor-pointer rounded-md px-2 py-1 text-left transition-all duration-normal ease-utilitarian hover:bg-bg-hover",
                  large ? "text-section" : "text-body",
                  isActive
                    ? "font-semibold text-text-primary"
                    : isPast
                      ? "text-text-muted"
                      : "text-text-secondary/80",
                )}
              >
                {line.text}
              </button>
            );
          })
        ) : (
          <pre className="whitespace-pre-wrap font-sans text-body leading-relaxed text-text-secondary">
            {lyrics.plain}
          </pre>
        )}
        <p className="pt-4 font-mono text-meta text-text-muted">SOURCE · {lyrics.source}</p>
      </div>
    </ScrollArea>
  );
}
