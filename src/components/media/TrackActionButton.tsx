import { MoreHorizontal } from "lucide-react";
import { Fragment } from "react";

import type { Track } from "@/api/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/primitives/DropdownMenu";
import { cn } from "@/lib/cn";

import { buildTrackMenuGroups } from "./track-actions";

interface TrackActionMenuProps {
  track: Track;
  liked: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onRemoveFromPlaylist?: () => void;
  hidePlayNow?: boolean;
}

/**
 * Rendered lazily by Radix DropdownMenuContent's Presence lifecycle so menu groups
 * are only built while open or playing the 160ms close transition.
 */
function TrackActionMenuItems(menuProps: TrackActionMenuProps) {
  const groups = buildTrackMenuGroups(menuProps);
  return (
    <>
      {groups.map((group, groupIdx) => (
        <Fragment key={group[0]?.id ?? groupIdx}>
          {groupIdx > 0 ? <DropdownMenuSeparator /> : null}
          {group.map((entry) => {
            const Icon = entry.icon;
            return (
              <DropdownMenuItem key={entry.id} danger={entry.danger} onSelect={entry.onSelect}>
                <Icon
                  className={cn("h-3.5 w-3.5", entry.filled && "fill-current")}
                  strokeWidth={1.6}
                />
                {entry.label}
              </DropdownMenuItem>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}

export function TrackActionButton({
  alwaysVisible = false,
  ...menuProps
}: TrackActionMenuProps & { alwaysVisible?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`More actions for ${menuProps.track.title}`}
          className={cn(
            "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-text-muted transition-colors duration-fast hover:bg-bg-active hover:text-text-primary",
            !alwaysVisible && "opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100",
          )}
        >
          <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <TrackActionMenuItems {...menuProps} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
