import { Disc3, Heart, Home, Library, ListMusic, Plus, Settings, ShieldCheck } from "lucide-react";

import { Button } from "@/components/primitives/Button";
import { ScrollArea } from "@/components/primitives/ScrollArea";
import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

export function Sidebar() {
  const current = useNavigationStore((s) => s.current);
  const navigate = useNavigationStore((s) => s.navigate);
  const playlists = useLibraryStore((s) => s.playlists);
  const likedCount = useLibraryStore((s) => s.likedTracks.length);
  const openCreatePlaylist = useUiStore((s) => s.openCreatePlaylist);

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-border-subtle bg-bg-surface">
      <div
        data-tauri-drag-region=""
        className="flex h-11 shrink-0 items-center gap-2 border-b border-border-subtle px-4"
      >
        <span className="h-2 w-2 rounded-full bg-accent" />
        <span className="text-body font-semibold tracking-tight text-text-primary">musick</span>
        <span className="ml-auto font-mono text-meta text-text-muted">PURE</span>
      </div>

      <nav className="space-y-0.5 p-2">
        <NavItem
          icon={<Home className="h-4 w-4" strokeWidth={1.6} />}
          label="Home"
          active={current.page === "home"}
          onClick={() => navigate({ page: "home" })}
        />
        <NavItem
          icon={<Library className="h-4 w-4" strokeWidth={1.6} />}
          label="Library"
          active={current.page === "library" && current.tab !== "liked"}
          onClick={() => navigate({ page: "library", tab: "playlists" })}
        />
        <NavItem
          icon={<Heart className="h-4 w-4" strokeWidth={1.6} />}
          label="Liked Songs"
          count={likedCount}
          active={current.page === "library" && current.tab === "liked"}
          onClick={() => navigate({ page: "library", tab: "liked" })}
        />
        <NavItem
          icon={<Disc3 className="h-4 w-4" strokeWidth={1.6} />}
          label="Now Playing"
          active={current.page === "player"}
          onClick={() => navigate({ page: "player" })}
        />
        <NavItem
          icon={<Settings className="h-4 w-4" strokeWidth={1.6} />}
          label="Settings"
          active={current.page === "settings"}
          onClick={() => navigate({ page: "settings" })}
        />
      </nav>

      <div className="mx-3 my-1 h-px bg-border-subtle" />

      <div className="flex items-center justify-between px-4 py-1.5">
        <span className="kicker-label">Playlists</span>
        <Tooltip label="Create Playlist" side="right">
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() => openCreatePlaylist([])}
            aria-label="Create playlist"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
          </Button>
        </Tooltip>
      </div>

      <ScrollArea className="flex-1 px-2 pb-2">
        <div className="space-y-0.5">
          {playlists.length === 0 ? (
            <p className="px-2 py-2 text-meta text-text-muted">No local playlists yet</p>
          ) : (
            playlists.map((pl) => {
              const active =
                current.page === "playlist" &&
                current.isLocal &&
                current.playlistId === `local:${pl.id}`;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() =>
                    navigate({
                      page: "playlist",
                      playlistId: `local:${pl.id}`,
                      isLocal: true,
                    })
                  }
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-body transition-colors duration-fast",
                    active
                      ? "bg-bg-active font-medium text-text-primary"
                      : "text-text-secondary hover:bg-bg-hover hover:text-text-primary",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ListMusic className="h-3.5 w-3.5 shrink-0 text-text-muted" strokeWidth={1.6} />
                    <span className="truncate">{pl.name}</span>
                  </span>
                  <span className="font-mono text-meta tabular-nums text-text-muted">
                    {pl.track_count}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </ScrollArea>

      <div className="flex items-center gap-2 border-t border-border-subtle px-3.5 py-2 text-meta text-text-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-live" strokeWidth={1.6} />
        <span className="truncate font-mono">NO COOKIES · LOCAL</span>
      </div>
    </aside>
  );
}

function NavItem({
  icon,
  label,
  count,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-md px-2.5 py-1.5 text-body transition-colors duration-fast",
        active
          ? "bg-bg-active font-medium text-text-primary"
          : "text-text-secondary hover:bg-bg-hover hover:text-text-primary",
      )}
    >
      <span className="flex items-center gap-2.5">
        {icon}
        <span>{label}</span>
      </span>
      {count !== undefined && count > 0 ? (
        <span className="font-mono text-meta tabular-nums text-text-muted">{count}</span>
      ) : null}
    </button>
  );
}
