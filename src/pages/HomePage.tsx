import { Play, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/api/commands";
import type { HomeFeed } from "@/api/types";
import { MediaCard } from "@/components/media/MediaCard";
import { EmptyState, MediaShelf, SectionHeader } from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { formatTrackCount } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";

const SKELETON_ROWS = ["s1", "s2", "s3", "s4", "s5"] as const;

export function HomePage() {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const likedTracks = useLibraryStore((s) => s.likedTracks);
  const history = useLibraryStore((s) => s.history);
  const savedAlbums = useLibraryStore((s) => s.savedAlbums);
  const playlists = useLibraryStore((s) => s.playlists);
  const followedArtists = useLibraryStore((s) => s.followedArtists);

  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [loading, setLoading] = useState(true);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getHomeFeed();
      setFeed(data);
    } catch {
      setFeed({ quick_picks: [], shelves: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  return (
    <div className="space-y-8 p-6">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="kicker-label">Pure Audio · No-Cookie Workspace</p>
          <h1 className="text-display font-semibold text-text-primary">Home</h1>
        </div>
        <div className="flex items-center gap-2">
          {likedTracks.length > 0 ? (
            <Button variant="primary" onClick={() => void api.playTracks(likedTracks, 0, false)}>
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play Liked
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="icon"
            onClick={() => void loadFeed()}
            aria-label="Refresh home"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              strokeWidth={1.6}
            />
          </Button>
        </div>
      </div>

      {history.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader
            title="Recently Played"
            subtitle="Local playback log"
            action={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate({ page: "library", tab: "history" })}
              >
                View All
              </Button>
            }
          />
          <div className="space-y-0.5">
            {history.slice(0, 6).map((track, idx) => (
              <TrackRow
                key={`recent-${track.id}`}
                track={track}
                index={idx}
                isPlaying={activeTrackId === track.id}
                onPlay={() => void api.playTracks(history.slice(0, 20), idx, false)}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <SectionHeader
          title="Quick Picks"
          subtitle="Direct high-fidelity streams"
          action={
            feed && feed.quick_picks.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void api.playTracks(feed.quick_picks, 0, false)}
              >
                Play All
              </Button>
            ) : null
          }
        />

        {loading && !feed ? (
          <div className="space-y-1.5">
            {SKELETON_ROWS.map((rowKey) => (
              <div key={rowKey} className="h-12 animate-pulse rounded-md bg-bg-surface" />
            ))}
          </div>
        ) : feed && feed.quick_picks.length > 0 ? (
          <div className="space-y-0.5">
            {feed.quick_picks.map((track, idx) => (
              <TrackRow
                key={`qp-${track.id}`}
                track={track}
                index={idx}
                isPlaying={activeTrackId === track.id}
                onPlay={() => void api.playTracks(feed.quick_picks, idx, false)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title="Ready to Stream"
            description="Press Ctrl+K or / to search songs, albums, artists, and playlists."
          />
        )}
      </section>

      {feed?.shelves.map((shelf) => (
        <section key={shelf.title} className="space-y-3">
          <SectionHeader title={shelf.title} subtitle={shelf.subtitle ?? undefined} />
          <MediaShelf>
            {shelf.items.map((item) => {
              if (item.kind === "album") {
                return (
                  <MediaCard
                    key={`al-${item.data.browse_id}`}
                    title={item.data.title}
                    subtitle={item.data.artist}
                    thumbnailUrl={item.data.thumbnail_url}
                    onClick={() => navigate({ page: "album", browseId: item.data.browse_id })}
                  />
                );
              }
              if (item.kind === "playlist") {
                return (
                  <MediaCard
                    key={`pl-${item.data.id}`}
                    title={item.data.title}
                    subtitle={item.data.author}
                    thumbnailUrl={item.data.thumbnail_url}
                    onClick={() =>
                      navigate({ page: "playlist", playlistId: item.data.id, isLocal: false })
                    }
                  />
                );
              }
              if (item.kind === "artist") {
                return (
                  <MediaCard
                    key={`ar-${item.data.browse_id}`}
                    title={item.data.name}
                    subtitle={item.data.subscribers}
                    thumbnailUrl={item.data.thumbnail_url}
                    circular
                    onClick={() => navigate({ page: "artist", browseId: item.data.browse_id })}
                  />
                );
              }
              return (
                <MediaCard
                  key={`tr-${item.data.id}`}
                  title={item.data.title}
                  subtitle={item.data.artist}
                  thumbnailUrl={item.data.thumbnail_url}
                  onClick={() => void api.playTrack(item.data)}
                  onQuickPlay={() => void api.playTrack(item.data)}
                />
              );
            })}
          </MediaShelf>
        </section>
      ))}

      {savedAlbums.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Saved Albums" />
          <MediaShelf>
            {savedAlbums.slice(0, 12).map((album) => (
              <MediaCard
                key={album.browse_id}
                title={album.title}
                subtitle={album.artist}
                thumbnailUrl={album.thumbnail_url}
                onClick={() => navigate({ page: "album", browseId: album.browse_id })}
              />
            ))}
          </MediaShelf>
        </section>
      ) : null}

      {playlists.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Your Playlists" />
          <MediaShelf>
            {playlists.map((pl) => (
              <MediaCard
                key={pl.id}
                title={pl.name}
                subtitle={formatTrackCount(pl.track_count)}
                thumbnailUrl={pl.cover_url}
                onClick={() =>
                  navigate({ page: "playlist", playlistId: `local:${pl.id}`, isLocal: true })
                }
              />
            ))}
          </MediaShelf>
        </section>
      ) : null}

      {followedArtists.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Followed Artists" />
          <MediaShelf>
            {followedArtists.slice(0, 12).map((artist) => (
              <MediaCard
                key={artist.browse_id}
                title={artist.name}
                subtitle={artist.subscribers}
                thumbnailUrl={artist.thumbnail_url}
                circular
                onClick={() => navigate({ page: "artist", browseId: artist.browse_id })}
              />
            ))}
          </MediaShelf>
        </section>
      ) : null}
    </div>
  );
}
