import { ListMusic, Pencil, Play, Plus, Search, Shuffle, Trash2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useState } from "react";

import { api } from "@/api/commands";
import type { LocalPlaylist } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { Button } from "@/components/primitives/Button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/primitives/ContextMenu";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Tooltip } from "@/components/primitives/Tooltip";
import { TruncatedText } from "@/components/primitives/TruncatedText";
import { cn } from "@/lib/cn";
import { formatTrackCount } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

const FILTER_EASE = [0.22, 1, 0.36, 1] as const;

export function SidebarPlaylists({
  collapsed,
  disabled,
  onSelect,
}: {
  collapsed: boolean;
  disabled?: boolean;
  onSelect?: () => void;
}) {
  const current = useNavigationStore((s) => s.current);
  const navigate = useNavigationStore((s) => s.navigate);
  const playlists = useLibraryStore((s) => s.playlists);
  const openCreatePlaylist = useUiStore((s) => s.openCreatePlaylist);
  const openRenamePlaylist = useUiStore((s) => s.openRenamePlaylist);
  const openDeletePlaylist = useUiStore((s) => s.openDeletePlaylist);
  const pushToast = useUiStore((s) => s.pushToast);

  const [playlistFilter, setPlaylistFilter] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);

  const q = collapsed ? "" : playlistFilter.trim().toLowerCase();
  const visiblePlaylists = q
    ? playlists.filter((pl) => pl.name.toLowerCase().includes(q))
    : playlists;

  const playLocalPlaylist = async (pl: LocalPlaylist, shuffle: boolean) => {
    try {
      const detail = await api.getPlaylist(`local:${pl.id}`, true);
      if (detail.tracks.length === 0) {
        pushToast(`"${pl.name}" is empty`);
        return;
      }
      await api.playTracks(detail.tracks, 0, shuffle);
    } catch {
      pushToast(`Failed to play "${pl.name}"`, "error");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Minimal Playlists Header (w-12 + slot centers mathematically at 32px in w-16) */}
      <div className="flex shrink-0 items-center px-2 pb-1.5">
        <div
          className={cn(
            "min-w-0 flex-1 overflow-hidden transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
            collapsed
              ? "pointer-events-none -translate-x-1.5 opacity-0"
              : "translate-x-0 opacity-100",
          )}
        >
          <div className="flex items-center justify-between whitespace-nowrap pl-2.5">
            <span className="kicker-label">Playlists</span>
            {playlists.length >= 4 ? (
              <Tooltip label="Filter playlists" side="top">
                <Button
                  variant="ghost"
                  size="iconSm"
                  tabIndex={disabled || collapsed ? -1 : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setFilterOpen((prev) => !prev);
                    if (filterOpen) setPlaylistFilter("");
                  }}
                  aria-label="Filter playlists"
                  className={cn(filterOpen && "bg-bg-active text-text-primary")}
                >
                  <Search className="h-3.5 w-3.5" strokeWidth={1.6} />
                </Button>
              </Tooltip>
            ) : null}
          </div>
        </div>

        <div className="flex w-12 shrink-0 items-center justify-center">
          <Tooltip label="Create Playlist" side="right">
            <Button
              variant="ghost"
              size="iconSm"
              tabIndex={disabled ? -1 : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => openCreatePlaylist([])}
              aria-label="Create playlist"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.7} />
            </Button>
          </Tooltip>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {!collapsed && filterOpen ? (
          <m.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: FILTER_EASE }}
            className="overflow-hidden px-2.5"
          >
            <div className="pb-1.5">
              <input
                type="text"
                value={playlistFilter}
                onChange={(e) => setPlaylistFilter(e.target.value)}
                placeholder="Filter playlists…"
                aria-label="Filter sidebar playlists"
                className="h-7 w-full rounded-md border border-border-subtle bg-bg-void/70 px-2.5 text-meta text-text-primary placeholder:text-text-muted focus:border-border-strong focus:outline-none"
              />
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>

      <ScrollArea className="min-h-0 flex-1 px-2 pb-2">
        <div className="space-y-0.5">
          {visiblePlaylists.length === 0 && !collapsed ? (
            <p className="px-3 py-2 text-meta text-text-muted transition-opacity duration-normal">
              {q ? "No matching playlists" : "Create a playlist with +"}
            </p>
          ) : (
            visiblePlaylists.map((pl) => {
              const active =
                current.page === "playlist" &&
                current.isLocal &&
                current.playlistId === `local:${pl.id}`;
              const trigger = (
                <button
                  type="button"
                  tabIndex={disabled ? -1 : undefined}
                  onClick={() => {
                    navigate({ page: "playlist", playlistId: `local:${pl.id}`, isLocal: true });
                    onSelect?.();
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center rounded-md px-0 py-1.5 text-left transition-colors duration-fast",
                    active
                      ? "bg-bg-active/90 text-text-primary"
                      : "text-text-secondary hover:bg-bg-hover/75 hover:text-text-primary",
                  )}
                >
                  <span className="flex w-12 shrink-0 items-center justify-center">
                    {pl.cover_url ? (
                      <ArtworkFrame
                        src={pl.cover_url}
                        alt={pl.name}
                        sizeHint="thumb"
                        rounded="sm"
                        className="h-8 w-8"
                      />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-border-subtle/80 bg-bg-elevated/80 text-text-muted">
                        <ListMusic className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </span>
                    )}
                  </span>
                  <span
                    aria-hidden={collapsed}
                    className={cn(
                      "min-w-0 flex-1 overflow-hidden whitespace-nowrap pr-2.5 transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                      collapsed
                        ? "pointer-events-none -translate-x-1.5 opacity-0"
                        : "translate-x-0 opacity-100",
                    )}
                  >
                    <TruncatedText text={pl.name} className="text-body font-medium leading-tight" />
                    <span className="block truncate font-mono text-meta text-text-muted">
                      {formatTrackCount(pl.track_count)}
                    </span>
                  </span>
                </button>
              );

              return (
                <ContextMenu key={pl.id}>
                  {collapsed && !disabled ? (
                    <Tooltip
                      label={`${pl.name} · ${formatTrackCount(pl.track_count)}`}
                      side="right"
                    >
                      <ContextMenuTrigger asChild>{trigger}</ContextMenuTrigger>
                    </Tooltip>
                  ) : (
                    <ContextMenuTrigger asChild>{trigger}</ContextMenuTrigger>
                  )}
                  <ContextMenuContent>
                    <ContextMenuItem onSelect={() => void playLocalPlaylist(pl, false)}>
                      <Play className="h-3.5 w-3.5" strokeWidth={1.6} /> Play
                    </ContextMenuItem>
                    <ContextMenuItem onSelect={() => void playLocalPlaylist(pl, true)}>
                      <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={() => openRenamePlaylist(pl)}>
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} /> Rename
                    </ContextMenuItem>
                    <ContextMenuItem danger onSelect={() => openDeletePlaylist(pl)}>
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Delete Playlist
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
