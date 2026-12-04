import { ScrollArea } from "@/components/primitives/ScrollArea";

export function UnsyncedLyricsFallback({
  plainLines,
  translatedPlain,
}: {
  plainLines: readonly string[];
  translatedPlain: readonly string[] | null;
}) {
  const counts = new Map<string, number>();
  const entries = plainLines.map((text, idx) => {
    const occ = (counts.get(text) ?? 0) + 1;
    counts.set(text, occ);
    return { text, idx, key: `${text || "blank"}#${occ}` };
  });

  return (
    <ScrollArea className="lyrics-mask h-full w-full">
      <div className="flex flex-col gap-3 py-10 pr-2 pl-0 sm:pr-4">
        <span className="kicker-label">Unsynced Lyrics</span>
        <div className="max-w-xl space-y-2.5">
          {entries.map((entry) => {
            if (!entry.text.trim()) {
              return <div key={entry.key} className="h-2.5" />;
            }
            const tr = translatedPlain ? translatedPlain[entry.idx] : null;
            const showTr = Boolean(tr) && tr?.trim() !== entry.text.trim();
            return (
              <div key={entry.key} dir="auto">
                <p className="text-section font-semibold leading-snug tracking-tight text-text-primary/90">
                  {entry.text}
                </p>
                {showTr ? <p className="mt-1 text-body text-text-muted">{tr}</p> : null}
              </div>
            );
          })}
        </div>
      </div>
    </ScrollArea>
  );
}
