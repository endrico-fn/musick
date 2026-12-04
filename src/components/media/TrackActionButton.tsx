import { MoreHorizontal } from "lucide-react";
import { Fragment, useState } from "react";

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

export function TrackActionButton({
  alwaysVisible = false,
  ...menuProps
}: {
  track: Track;
  liked: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onRemoveFromPlaylist?: () => void;
  hidePlayNow?: boolean;
  alwaysVisible?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const groups = open ? buildTrackMenuGroups(menuProps) : null;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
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
      {groups ? (
        <DropdownMenuContent align="end">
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
        </DropdownMenuContent>
      ) : null}
    </DropdownMenu>
  );
}
