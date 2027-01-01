import { Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/api/commands";
import type {
  AlbumSummary,
  ArtistSummary,
  LocalPlaylist,
  SearchFilter,
  SearchSuggestion,
  Track,
} from "@/api/types";
import { Popover, PopoverAnchor } from "@/components/primitives/Popover";
import { Spinner } from "@/components/primitives/Spinner";
import { parseSmartQuery, rankLocalMatches } from "@/lib/smart-search";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

import { SearchDropdown } from "./SearchDropdown";
import { buildSearchActions, type DirectTarget, runDirectTarget } from "./search-actions";

const EMPTY_TRACKS: Track[] = [];
const EMPTY_PLAYLISTS: LocalPlaylist[] = [];
const EMPTY_ALBUMS: AlbumSummary[] = [];
const EMPTY_ARTISTS: ArtistSummary[] = [];

export function SearchBar() {
  const navigate = useNavigationStore((s) => s.navigate);
  const currentRoute = useNavigationStore((s) => s.current);
  const focusSeq = useUiStore((s) => s.searchFocusSeq);
  const pushToast = useUiStore((s) => s.pushToast);

  const inputRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [fetching, setFetching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  // Return stable empty arrays while closed so background library/history updates never re-render SearchBar.
  const likedTracks = useLibraryStore((s) => (open ? s.likedTracks : EMPTY_TRACKS));
  const history = useLibraryStore((s) => (open ? s.history : EMPTY_TRACKS));
  const playlists = useLibraryStore((s) => (open ? s.playlists : EMPTY_PLAYLISTS));
  const savedAlbums = useLibraryStore((s) => (open ? s.savedAlbums : EMPTY_ALBUMS));
  const followedArtists = useLibraryStore((s) => (open ? s.followedArtists : EMPTY_ARTISTS));

  const parsed = useMemo(() => parseSmartQuery(query), [query]);
  const effectiveQuery = parsed.kind === "search" ? parsed.query : "";

  const localHits = useMemo(
    () =>
      open
        ? rankLocalMatches(query, {
            likedTracks,
            history,
            playlists,
            savedAlbums,
            followedArtists,
          })
        : [],
    [open, query, likedTracks, history, playlists, savedAlbums, followedArtists],
  );

  useEffect(() => {
    if (currentRoute.page === "search") {
      setQuery(currentRoute.query);
    } else {
      setQuery("");
    }
    setOpen(false);
  }, [currentRoute]);

  useEffect(() => {
    if (focusSeq > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
      setOpen(true);
    }
  }, [focusSeq]);

  useEffect(() => {
    if (!open || parsed.kind !== "search") {
      reqSeqRef.current += 1;
      setFetching(false);
      setSuggestions([]);
      return;
    }
    const seq = ++reqSeqRef.current;
    const isTyped = effectiveQuery.length > 0;
    if (!isTyped) {
      setSuggestions((prev) => prev.filter((item) => item.source === "recent"));
    }
    const delay = isTyped ? 150 : 0;
    let spinnerTimer: number | null = null;
    const timer = window.setTimeout(async () => {
      if (isTyped) {
        spinnerTimer = window.setTimeout(() => {
          if (reqSeqRef.current === seq) setFetching(true);
        }, 200);
      }
      try {
        const items = await api.getSuggestions(effectiveQuery);
        if (reqSeqRef.current === seq) {
          setSuggestions(items);
          setActiveIdx(-1);
        }
      } catch {
        if (reqSeqRef.current === seq) setSuggestions([]);
      } finally {
        if (spinnerTimer !== null) window.clearTimeout(spinnerTimer);
        if (reqSeqRef.current === seq) setFetching(false);
      }
    }, delay);

    return () => {
      window.clearTimeout(timer);
      if (spinnerTimer !== null) window.clearTimeout(spinnerTimer);
    };
  }, [effectiveQuery, parsed.kind, open]);

  const closeBar = useCallback(() => {
    setOpen(false);
    inputRef.current?.blur();
  }, []);

  const executeDirect = useCallback(
    (target: DirectTarget) => {
      closeBar();
      setQuery("");
      runDirectTarget(target, navigate, pushToast);
    },
    [closeBar, navigate, pushToast],
  );

  const submitQuery = useCallback(
    (raw: string, explicitFilter?: SearchFilter | null) => {
      const smart = parseSmartQuery(raw);
      if (smart.kind !== "search") {
        executeDirect(smart);
        return;
      }
      if (!smart.query) return;
      setQuery(smart.query);
      closeBar();
      const filter =
        explicitFilter ??
        smart.filter ??
        (currentRoute.page === "search" ? currentRoute.filter : "all");
      navigate({ page: "search", query: smart.query, filter });
    },
    [closeBar, currentRoute, executeDirect, navigate],
  );

  const actions = useMemo(
    () =>
      buildSearchActions({
        parsed,
        localHits,
        suggestions,
        closeBar,
        navigate,
        pushToast,
        submitQuery,
        executeDirect,
      }),
    [parsed, localHits, suggestions, closeBar, navigate, pushToast, submitQuery, executeDirect],
  );

  const handleClearRecent = async () => {
    try {
      await api.clearRecentSearches();
      setSuggestions((prev) => prev.filter((item) => item.source !== "recent"));
      pushToast("Cleared recent searches");
    } catch {
      pushToast("Failed to clear recent searches", "error");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      closeBar();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIdx((prev) => (actions.length === 0 ? -1 : (prev + 1) % actions.length));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((prev) =>
        actions.length === 0 ? -1 : prev <= 0 ? actions.length - 1 : prev - 1,
      );
      return;
    }
    if (e.key === "Tab" && activeIdx >= 0) {
      const picked = actions[activeIdx];
      if (picked?.kind === "suggestion") {
        e.preventDefault();
        setQuery(picked.fillText);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const picked = activeIdx >= 0 ? actions[activeIdx] : undefined;
      if (picked) picked.run();
      else submitQuery(query);
    }
  };

  const showRecentHeader =
    effectiveQuery.length === 0 && suggestions.some((s) => s.source === "recent");
  const prefixBadge = parsed.kind === "search" && parsed.explicitPrefix ? parsed.filter : null;

  return (
    <Popover open={open && actions.length > 0} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative flex w-full max-w-md items-center">
          {fetching ? (
            <Spinner
              size="sm"
              label="Fetching suggestions"
              className="pointer-events-none absolute left-2.5 text-text-secondary"
            />
          ) : (
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-text-muted"
              strokeWidth={1.6}
            />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(-1);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search or paste link… (artist:, album:, Ctrl+K)"
            aria-label="Search music catalog"
            className="h-8 w-full rounded-full border border-border-subtle/80 bg-bg-elevated/70 pr-14 pl-8.5 text-body text-text-primary placeholder:text-text-muted transition-colors duration-fast hover:border-border-strong hover:bg-bg-elevated focus:border-border-strong focus:bg-bg-elevated focus:outline-none"
          />
          {prefixBadge ? (
            <span className="pointer-events-none absolute right-8 rounded-sm bg-bg-active px-1.5 py-0.5 font-mono text-meta uppercase text-text-secondary">
              {prefixBadge}
            </span>
          ) : null}
          {query.length > 0 ? (
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                setActiveIdx(-1);
                setOpen(true);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2.5 cursor-pointer text-text-muted transition-colors duration-fast hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          ) : null}
        </div>
      </PopoverAnchor>

      <SearchDropdown
        actions={actions}
        activeIdx={activeIdx}
        query={query}
        showRecentHeader={showRecentHeader}
        onHoverIndex={setActiveIdx}
        onClearRecent={() => void handleClearRecent()}
      />
    </Popover>
  );
}
