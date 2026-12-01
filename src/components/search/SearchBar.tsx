import { Clock, Heart, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { SearchSuggestion } from "@/api/types";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/primitives/Popover";
import { cn } from "@/lib/cn";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

export function SearchBar() {
  const navigate = useNavigationStore((s) => s.navigate);
  const currentRoute = useNavigationStore((s) => s.current);
  const focusSeq = useUiStore((s) => s.searchFocusSeq);

  const inputRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    if (focusSeq > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
      setOpen(true);
    }
  }, [focusSeq]);

  useEffect(() => {
    if (!open) return;
    const seq = ++reqSeqRef.current;
    const delay = query.trim().length === 0 ? 0 : 180;
    const timer = window.setTimeout(async () => {
      try {
        const items = await api.getSuggestions(query);
        if (reqSeqRef.current === seq) {
          setSuggestions(items);
          setActiveIdx(-1);
        }
      } catch {
        if (reqSeqRef.current === seq) {
          setSuggestions([]);
        }
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [query, open]);

  const submitQuery = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    setQuery(cleaned);
    setOpen(false);
    inputRef.current?.blur();
    const filter = currentRoute.page === "search" ? currentRoute.filter : "all";
    navigate({ page: "search", query: cleaned, filter });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIdx((prev) => (suggestions.length === 0 ? -1 : (prev + 1) % suggestions.length));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((prev) =>
        suggestions.length === 0 ? -1 : prev <= 0 ? suggestions.length - 1 : prev - 1,
      );
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const picked = activeIdx >= 0 ? suggestions[activeIdx] : undefined;
      submitQuery(picked ? picked.query : query);
    }
  };

  return (
    <Popover open={open && suggestions.length > 0} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative flex w-full max-w-md items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-text-muted"
            strokeWidth={1.6}
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 140)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search songs, albums, artists… (Ctrl+K)"
            aria-label="Search music catalog"
            className="h-7 w-full rounded-md border border-border-subtle bg-bg-elevated pr-7 pl-8 text-body text-text-primary placeholder:text-text-muted transition-colors duration-fast hover:border-border-strong focus:border-border-strong focus:outline-none"
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2 cursor-pointer text-text-muted hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          ) : null}
        </div>
      </PopoverAnchor>

      <PopoverContent
        align="center"
        sideOffset={6}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[var(--radix-popover-trigger-width)] p-1"
      >
        <div className="space-y-0.5">
          {suggestions.map((item, idx) => (
            <button
              key={`${item.source}-${item.query}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                submitQuery(item.query);
              }}
              onMouseEnter={() => setActiveIdx(idx)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left transition-colors duration-fast",
                idx === activeIdx
                  ? "bg-bg-active text-text-primary"
                  : "text-text-secondary hover:bg-bg-hover hover:text-text-primary",
              )}
            >
              {item.source === "recent" ? (
                <Clock className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />
              ) : item.source === "library" ? (
                <Heart className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />
              ) : (
                <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-body text-text-primary">{item.query}</p>
                {item.subtitle ? (
                  <p className="truncate text-meta text-text-muted">{item.subtitle}</p>
                ) : null}
              </div>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
