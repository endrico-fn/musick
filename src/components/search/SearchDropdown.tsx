import { Clock, Disc3, Heart, Link2, ListMusic, Play, Search, Trash2, User } from "lucide-react";
import { memo, useMemo } from "react";

import type { SearchSuggestion } from "@/api/types";
import { PopoverContent } from "@/components/primitives/Popover";
import { cn } from "@/lib/cn";
import { type LocalQuickHit, splitHighlightSegments } from "@/lib/smart-search";

export type SearchDropdownAction =
  | { kind: "direct"; key: string; label: string; subtitle: string; run: () => void }
  | { kind: "local"; key: string; hit: LocalQuickHit; run: () => void }
  | {
      kind: "suggestion";
      key: string;
      item: SearchSuggestion;
      run: () => void;
      fillText: string;
    };

const HighlightedText = memo(function HighlightedText({
  text,
  query,
}: {
  text: string;
  query: string;
}) {
  const segments = useMemo(() => splitHighlightSegments(text, query), [text, query]);
  return (
    <>
      {segments.map((seg) =>
        seg.match ? (
          <span key={seg.key} className="font-semibold text-text-primary">
            {seg.text}
          </span>
        ) : (
          <span key={seg.key}>{seg.text}</span>
        ),
      )}
    </>
  );
});

function ActionIcon({ action }: { action: SearchDropdownAction }) {
  if (action.kind === "direct") {
    return <Link2 className="h-3.5 w-3.5 shrink-0 text-live" strokeWidth={1.7} />;
  }
  if (action.kind === "local") {
    if (action.hit.kind === "track") {
      return <Play className="h-3.5 w-3.5 shrink-0 fill-current text-accent" strokeWidth={1.6} />;
    }
    if (action.hit.kind === "album") {
      return <Disc3 className="h-3.5 w-3.5 shrink-0 text-text-secondary" strokeWidth={1.6} />;
    }
    if (action.hit.kind === "artist") {
      return <User className="h-3.5 w-3.5 shrink-0 text-text-secondary" strokeWidth={1.6} />;
    }
    return <ListMusic className="h-3.5 w-3.5 shrink-0 text-text-secondary" strokeWidth={1.6} />;
  }
  if (action.item.source === "recent") {
    return <Clock className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />;
  }
  if (action.item.source === "library") {
    return <Heart className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />;
  }
  return <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />;
}

export function SearchDropdown({
  actions,
  activeIdx,
  query,
  showRecentHeader,
  onHoverIndex,
  onClearRecent,
}: {
  actions: readonly SearchDropdownAction[];
  activeIdx: number;
  query: string;
  showRecentHeader: boolean;
  onHoverIndex: (idx: number) => void;
  onClearRecent: () => void;
}) {
  return (
    <PopoverContent
      align="center"
      sideOffset={6}
      onOpenAutoFocus={(e) => e.preventDefault()}
      className="w-[var(--radix-popover-trigger-width)] p-1"
    >
      {showRecentHeader ? (
        <div className="flex items-center justify-between px-2.5 py-1">
          <span className="kicker-label">Recent Searches</span>
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={onClearRecent}
            className="inline-flex cursor-pointer items-center gap-1 text-meta text-text-muted transition-colors hover:text-text-primary"
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.6} /> Clear
          </button>
        </div>
      ) : null}

      <div className="space-y-0.5">
        {actions.map((action, idx) => (
          <button
            key={action.key}
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => action.run()}
            onMouseEnter={() => onHoverIndex(idx)}
            className={cn(
              "flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left transition-colors duration-fast",
              idx === activeIdx
                ? "bg-bg-active text-text-primary"
                : "text-text-secondary hover:bg-bg-hover hover:text-text-primary",
            )}
          >
            <ActionIcon action={action} />

            <div className="min-w-0 flex-1">
              <p className="truncate text-body text-text-secondary">
                {action.kind === "direct" ? (
                  <span className="font-medium text-text-primary">{action.label}</span>
                ) : action.kind === "local" ? (
                  <HighlightedText text={action.hit.label} query={query} />
                ) : (
                  <HighlightedText text={action.item.query} query={query} />
                )}
              </p>
              {action.kind === "direct" ? (
                <p className="truncate text-meta text-text-muted">{action.subtitle}</p>
              ) : action.kind === "local" ? (
                <p className="truncate text-meta text-text-muted">{action.hit.subtitle}</p>
              ) : action.item.subtitle ? (
                <p className="truncate text-meta text-text-muted">{action.item.subtitle}</p>
              ) : null}
            </div>

            {action.kind === "local" ? (
              <span className="shrink-0 font-mono text-meta uppercase text-text-muted">
                {action.hit.kind === "track" ? "PLAY" : "OPEN"}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </PopoverContent>
  );
}
