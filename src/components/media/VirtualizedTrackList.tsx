import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { Track } from "@/api/types";
import { useScrollContainerRef } from "@/components/layout/scroll-context";
import { buildTrackOccurrenceKeys } from "@/lib/track-helpers";

import { TrackRow } from "./TrackRow";

const VIRTUALIZE_THRESHOLD = 40;
const ROW_ESTIMATE_PX = 50;

interface VirtualizedTrackListProps {
  tracks: Track[];
  activeTrackId?: string;
  keyPrefix?: string;
  showArtwork?: boolean;
  showAlbum?: boolean;
  showPlayCount?: boolean;
  showTime?: boolean;
  showVideoBadge?: boolean;
  inAlbumView?: boolean;
  localPlaylistId?: number;
  onPlayTrack: (index: number) => void;
  onMoveUp?: (index: number) => void;
  onMoveDown?: (index: number) => void;
  onRemoveTrack?: (track: Track) => void;
}

/**
 * Renders track rows directly for short lists (<= 40 items) and automatically engages
 * `@tanstack/react-virtual` hooked to the main AppShell scroll viewport for long lists
 * (100+ track playlists, Liked Songs, History, Artist Top Songs).
 */
export const VirtualizedTrackList = memo(function VirtualizedTrackList(
  props: VirtualizedTrackListProps,
) {
  const scrollRef = useScrollContainerRef();
  if (props.tracks.length <= VIRTUALIZE_THRESHOLD || !scrollRef) {
    return <PlainTrackList {...props} />;
  }
  return <VirtualTrackListInner {...props} scrollRef={scrollRef} />;
});

function PlainTrackList({
  tracks,
  activeTrackId,
  keyPrefix = "",
  showArtwork = true,
  showAlbum = true,
  showPlayCount = false,
  showTime = true,
  showVideoBadge = true,
  inAlbumView = false,
  localPlaylistId,
  onPlayTrack,
  onMoveUp,
  onMoveDown,
  onRemoveTrack,
}: VirtualizedTrackListProps) {
  const rowKeys = useMemo(() => buildTrackOccurrenceKeys(tracks, keyPrefix), [tracks, keyPrefix]);
  return (
    <div className="space-y-0.5">
      {tracks.map((track, idx) => (
        <TrackRow
          key={rowKeys[idx]}
          track={track}
          index={idx}
          showArtwork={showArtwork}
          showAlbum={showAlbum}
          showPlayCount={showPlayCount}
          showTime={showTime}
          showVideoBadge={showVideoBadge}
          isPlaying={activeTrackId === track.id}
          inAlbumView={inAlbumView}
          localPlaylistId={localPlaylistId}
          canMoveUp={idx > 0}
          canMoveDown={idx < tracks.length - 1}
          onPlayIndex={onPlayTrack}
          onMoveUpIndex={onMoveUp}
          onMoveDownIndex={onMoveDown}
          onRemoveTrack={onRemoveTrack}
        />
      ))}
    </div>
  );
}

function VirtualTrackListInner({
  tracks,
  activeTrackId,
  keyPrefix = "",
  showArtwork = true,
  showAlbum = true,
  showPlayCount = false,
  showTime = true,
  showVideoBadge = true,
  inAlbumView = false,
  localPlaylistId,
  onPlayTrack,
  onMoveUp,
  onMoveDown,
  onRemoveTrack,
  scrollRef,
}: VirtualizedTrackListProps & { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const rowKeys = useMemo(() => buildTrackOccurrenceKeys(tracks, keyPrefix), [tracks, keyPrefix]);

  useLayoutEffect(() => {
    const measureMargin = () => {
      const scrollEl = scrollRef.current;
      const listEl = listRef.current;
      if (!scrollEl || !listEl) return;
      const offset =
        listEl.getBoundingClientRect().top -
        scrollEl.getBoundingClientRect().top +
        scrollEl.scrollTop;
      const next = Math.max(0, Math.round(offset));
      setScrollMargin((prev) => (prev === next ? prev : next));
    };

    measureMargin();
    const ro = new ResizeObserver(measureMargin);
    if (scrollRef.current?.firstElementChild) {
      ro.observe(scrollRef.current.firstElementChild);
    }
    if (listRef.current) {
      ro.observe(listRef.current);
    }
    return () => ro.disconnect();
  }, [scrollRef]);

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: 8,
    scrollMargin,
  });

  const items = virtualizer.getVirtualItems();

  return (
    <div
      ref={listRef}
      style={{ height: `${virtualizer.getTotalSize()}px` }}
      className="relative w-full"
    >
      {items.map((item) => {
        const track = tracks[item.index];
        if (!track) return null;
        return (
          <div
            key={rowKeys[item.index]}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${item.start - scrollMargin}px)`,
            }}
          >
            <TrackRow
              track={track}
              index={item.index}
              showArtwork={showArtwork}
              showAlbum={showAlbum}
              showPlayCount={showPlayCount}
              showTime={showTime}
              showVideoBadge={showVideoBadge}
              isPlaying={activeTrackId === track.id}
              inAlbumView={inAlbumView}
              localPlaylistId={localPlaylistId}
              canMoveUp={item.index > 0}
              canMoveDown={item.index < tracks.length - 1}
              onPlayIndex={onPlayTrack}
              onMoveUpIndex={onMoveUp}
              onMoveDownIndex={onMoveDown}
              onRemoveTrack={onRemoveTrack}
            />
          </div>
        );
      })}
    </div>
  );
}
