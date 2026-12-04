import { Fragment } from "react";

import type { Track } from "@/api/types";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/primitives/ContextMenu";
import { cn } from "@/lib/cn";

import { buildTrackMenuGroups } from "./track-actions";

interface TrackContextMenuProps {
  track: Track;
  liked: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onRemoveFromPlaylist?: () => void;
}

/**
 * Only mounted when the Radix ContextMenu portal actually opens,
 * avoiding allocating menu entries for every row on list render.
 */
function TrackContextMenuItems(props: TrackContextMenuProps) {
  const groups = buildTrackMenuGroups(props);

  return (
    <>
      {groups.map((group, groupIdx) => (
        <Fragment key={group[0]?.id ?? groupIdx}>
          {groupIdx > 0 ? <ContextMenuSeparator /> : null}
          {group.map((entry) => {
            const Icon = entry.icon;
            return (
              <ContextMenuItem key={entry.id} danger={entry.danger} onSelect={entry.onSelect}>
                <Icon
                  className={cn("h-3.5 w-3.5", entry.filled && "fill-current")}
                  strokeWidth={1.6}
                />
                {entry.label}
              </ContextMenuItem>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}

export function TrackContextMenu(props: TrackContextMenuProps) {
  return (
    <ContextMenuContent>
      <TrackContextMenuItems {...props} />
    </ContextMenuContent>
  );
}
