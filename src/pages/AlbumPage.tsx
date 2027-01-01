import { Bookmark, Download, ListPlus, Play, Radio, Shuffle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { AlbumDetail } from "@/api/types";
import { AlbumOtherVersions } from "@/components/media/AlbumOtherVersions";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { ExpandableBio } from "@/components/media/ExpandableBio";
import { DetailPageSkeleton, EmptyState } from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { DataReveal } from "@/components/primitives/PageReveal";
import { Tooltip } from "@/components/primitives/Tooltip";
import { browseCache } from "@/lib/browse-cache";
import { cn } from "@/lib/cn";
import { formatSeconds, formatTrackCount } from "@/lib/format";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { useDownloadsStore } from "@/stores/downloads";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function AlbumPage({ browseId }: { browseId: string }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const saved = useLibraryStore((s) => s.savedAlbumIds.has(browseId));
  const toggleSaveAlbum = useLibraryStore((s) => s.toggleSaveAlbum);
  const pushToast = useUiStore((s) => s.pushToast);
  const downloadTracks = useDownloadsStore((s) => s.downloadTracks);

  const cached = browseCache.getAlbum(browseId);
  const wasCachedRef = useRef(Boolean(cached));
  const [album, setAlbum] = useState<AlbumDetail | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const showSkeleton = useDelayedFlag(loading && !album, 110);
  const reqSeqRef = useRef(0);

  const loadAlbum = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const hit = browseCache.getAlbum(browseId);
    wasCachedRef.current = Boolean(hit);
    if (hit) {
      setAlbum(hit);
      setLoading(false);
      return;
    }
    setAlbum(null);
    setLoading(true);
    try {
      const data = await api.getAlbum(browseId);
      if (seq === reqSeqRef.current) {
        browseCache.setAlbum(browseId, data);
        setAlbum(data);
      }
    } catch {
      if (seq === reqSeqRef.current) setAlbum(null);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [browseId]);

  useEffect(() => {
    void loadAlbum();
    return () => {
      reqSeqRef.current += 1;
    };
  }, [loadAlbum]);

  if (loading && !album) {
    return showSkeleton ? <DetailPageSkeleton layout="split" /> : <div className="min-h-full" />;
  }

  if (!album) {
    return (
      <div className="px-4 py-7 sm:px-6 lg:px-8">
        <EmptyState
          title="Album Not Found"
          description="Could not load album metadata."
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadAlbum()}>
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const totalSecs = album.tracks.reduce((acc, t) => acc + t.duration_secs, 0);
  const releaseType = album.album_type || "Album";
  const otherVersions = (album.other_versions ?? []).filter((v) => v.browse_id !== album.browse_id);
  const leadTrack = album.tracks[0];

  return (
    <DataReveal
      fadeIn={!wasCachedRef.current}
      className="ambient-backdrop min-h-full px-4 py-7 sm:px-6 lg:px-8"
    >
      <div className="space-y-9">
        {/* Balanced Editorial Split-Stage: Sticky Artwork + Borderless Tracklist */}
        <div className="grid grid-cols-1 gap-8 @3xl:grid-cols-[minmax(232px,264px)_minmax(0,1fr)] @3xl:items-start @3xl:gap-10">
          <div className="space-y-4 @3xl:sticky @3xl:top-6">
            <ArtworkFrame
              src={album.thumbnail_url}
              alt={album.title}
              variant="square"
              sizeHint="hero"
              rounded="md"
              className="w-full max-w-[232px] border-border-strong/60 shadow-2xl @5xl:max-w-[260px]"
            />

            <div className="min-w-0 space-y-1.5">
              <p className="kicker-label">
                {releaseType}
                {album.year ? ` · ${album.year}` : ""}
              </p>
              <div className="flex items-start gap-2">
                <h1
                  title={album.title}
                  className="line-clamp-3 min-w-0 flex-1 pb-0.5 text-display font-bold text-text-primary"
                >
                  {album.title}
                </h1>
                {album.explicit ? (
                  <span className="mt-2 shrink-0">
                    <ExplicitBadge />
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-body text-text-secondary">
                <button
                  type="button"
                  onClick={() => {
                    if (album.artist_id) {
                      navigate({ page: "artist", browseId: album.artist_id });
                    } else {
                      navigate({ page: "search", query: album.artist, filter: "artists" });
                    }
                  }}
                  className="cursor-pointer font-medium text-text-primary hover:underline"
                >
                  {album.artist}
                </button>
                <span className="text-text-muted">·</span>
                <span className="font-mono text-meta tabular-nums text-text-muted">
                  {formatTrackCount(album.tracks.length)}
                  {totalSecs > 0 ? ` · ${formatSeconds(totalSecs)}` : ""}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                variant="primary"
                disabled={album.tracks.length === 0}
                onClick={() => void api.playTracks(album.tracks, 0, false, album.title)}
              >
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
              </Button>
              <Button
                variant="secondary"
                disabled={album.tracks.length === 0}
                onClick={() => void api.playTracks(album.tracks, 0, true, album.title)}
              >
                <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
              </Button>
              <Tooltip label={saved ? "Remove album from library" : "Save album to library"}>
                <Button
                  variant={saved ? "primary" : "secondary"}
                  size="icon"
                  aria-label={saved ? "Remove album from library" : "Save album to library"}
                  onClick={async () => {
                    try {
                      const next = await toggleSaveAlbum({
                        browse_id: album.browse_id,
                        title: album.title,
                        artist: album.artist,
                        artist_id: album.artist_id,
                        year: album.year,
                        album_type: releaseType,
                        explicit: album.explicit,
                        thumbnail_url: album.thumbnail_url,
                      });
                      pushToast(next ? "Saved album to library" : "Removed album from library");
                    } catch {
                      pushToast("Failed to update saved albums", "error");
                    }
                  }}
                >
                  <Bookmark
                    className={cn("h-3.5 w-3.5", saved && "fill-current")}
                    strokeWidth={1.6}
                  />
                </Button>
              </Tooltip>
              <Tooltip label="Download album for offline">
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Download album"
                  disabled={album.tracks.length === 0}
                  onClick={async () => {
                    const n = await downloadTracks(album.tracks);
                    pushToast(n > 0 ? `Downloading ${formatTrackCount(n)}…` : "Already offline");
                  }}
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
                </Button>
              </Tooltip>
              <Tooltip label="Add album to queue">
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Add album to queue"
                  disabled={album.tracks.length === 0}
                  onClick={() => {
                    void api.addManyToQueue(album.tracks);
                    pushToast(`Added ${formatTrackCount(album.tracks.length)} to queue`);
                  }}
                >
                  <ListPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
                </Button>
              </Tooltip>
              {leadTrack ? (
                <Tooltip label="Start Album Radio">
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="Start album radio"
                    onClick={() => {
                      void api.startRadio(leadTrack);
                      pushToast(`Starting radio from "${album.title}"`);
                    }}
                  >
                    <Radio className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </Button>
                </Tooltip>
              ) : null}
            </div>

            <ExpandableBio
              text={album.description}
              threshold={150}
              scrollable
              className="border-t border-border-subtle/50 pt-3"
              textClassName="text-meta"
            />
          </div>

          {/* Right: Clean Borderless Tracklist (uniform h-12 rows, no divide-y height shrink) */}
          <section className="min-w-0 space-y-2">
            <div className="flex items-center justify-between border-b border-border-subtle/70 px-2.5 pb-2.5">
              <span className="kicker-label">Tracklist</span>
              <span className="kicker-label">Time</span>
            </div>

            <div className="space-y-0.5">
              {(() => {
                const counts = new Map<string, number>();
                return album.tracks.map((track, idx) => {
                  const occ = (counts.get(track.id) ?? 0) + 1;
                  counts.set(track.id, occ);
                  return (
                    <TrackRow
                      key={`${track.id}#${occ}`}
                      track={track}
                      index={idx}
                      showArtwork={false}
                      showAlbum={false}
                      showVideoBadge={false}
                      isPlaying={activeTrackId === track.id}
                      onPlay={() => void api.playTracks(album.tracks, idx, false, album.title)}
                    />
                  );
                });
              })()}
            </div>
          </section>
        </div>

        {/* Other Versions (Deluxe, Explicit/Clean, Remasters) */}
        <AlbumOtherVersions versions={otherVersions} parentExplicit={Boolean(album.explicit)} />
      </div>
    </DataReveal>
  );
}
