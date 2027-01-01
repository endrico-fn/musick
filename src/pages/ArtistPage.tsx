import { Play, Radio, Shuffle, UserCheck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/api/commands";
import type { ArtistProfile } from "@/api/types";
import { ArtistAboutSection } from "@/components/artist/ArtistAboutSection";
import { ArtistDiscography } from "@/components/artist/ArtistDiscography";
import { ArtistMediaShelves } from "@/components/artist/ArtistMediaShelves";
import { DetailHero } from "@/components/media/DetailHero";
import {
  DetailPageSkeleton,
  EmptyState,
  SectionHeader,
  TrackTableHeader,
} from "@/components/media/MediaSections";
import { VirtualizedTrackList } from "@/components/media/VirtualizedTrackList";
import { Button } from "@/components/primitives/Button";
import { DataReveal } from "@/components/primitives/PageReveal";
import { browseCache } from "@/lib/browse-cache";
import { useDelayedFlag } from "@/lib/use-delayed-flag";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

const COLLAPSED_SONG_LIMIT = 5;
const EXPANDED_SONG_LIMIT = 20;

export function ArtistPage({ browseId }: { browseId: string }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const followed = useLibraryStore((s) => s.followedArtistIds.has(browseId));
  const toggleFollow = useLibraryStore((s) => s.toggleFollowArtist);
  const pushToast = useUiStore((s) => s.pushToast);

  const cached = browseCache.getArtist(browseId);
  const wasCachedRef = useRef(Boolean(cached));
  const [artist, setArtist] = useState<ArtistProfile | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const showSkeleton = useDelayedFlag(loading && !artist, 110);
  const [songExpandStage, setSongExpandStage] = useState<0 | 1 | 2>(0);
  const reqSeqRef = useRef(0);

  const loadArtist = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setSongExpandStage(0);
    const hit = browseCache.getArtist(browseId);
    wasCachedRef.current = Boolean(hit);
    if (hit) {
      setArtist(hit);
      setLoading(false);
      return;
    }
    setArtist(null);
    setLoading(true);
    try {
      const data = await api.getArtist(browseId);
      if (seq === reqSeqRef.current) {
        browseCache.setArtist(browseId, data);
        setArtist(data);
      }
    } catch {
      if (seq === reqSeqRef.current) setArtist(null);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [browseId]);

  useEffect(() => {
    void loadArtist();
    return () => {
      reqSeqRef.current += 1;
    };
  }, [loadArtist]);

  if (loading && !artist) {
    return showSkeleton ? <DetailPageSkeleton layout="banner" /> : <div className="min-h-full" />;
  }

  if (!artist) {
    return (
      <div className="px-4 py-7 sm:px-6 lg:px-8">
        <EmptyState
          title="Artist Not Found"
          description="Could not load artist profile."
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadArtist()}>
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const statsLine = [artist.monthly_listeners, artist.subscribers].filter(Boolean).join(" · ");
  const topSongs = artist.top_songs;
  const visibleLimit =
    songExpandStage === 0
      ? COLLAPSED_SONG_LIMIT
      : songExpandStage === 1
        ? EXPANDED_SONG_LIMIT
        : topSongs.length;
  const visibleSongs = topSongs.slice(0, visibleLimit);
  const hasPlayCounts = topSongs.some((t) => Boolean(t.play_count));
  const hasAlbumMetadata = topSongs.some((t) => Boolean(t.album));
  const hasDurations = topSongs.some((t) => t.duration_secs > 0);
  const leadTrack = topSongs[0];

  return (
    <DataReveal fadeIn={!wasCachedRef.current} className="pb-6">
      <DetailHero
        mode="banner"
        bleedBottom
        kicker="Artist"
        title={artist.name}
        imageUrl={artist.banner_url}
        fallbackAvatarUrl={artist.thumbnail_url}
        meta={
          statsLine ? (
            <p className="text-meta tabular-nums text-text-secondary">{statsLine}</p>
          ) : null
        }
        description={artist.description}
        actions={
          <>
            <Button
              variant="primary"
              disabled={topSongs.length === 0}
              onClick={() => void api.playTracks(topSongs, 0, false, artist.name)}
            >
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
            </Button>
            <Button
              variant="secondary"
              disabled={topSongs.length === 0}
              onClick={() => void api.playTracks(topSongs, 0, true, artist.name)}
            >
              <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
            </Button>
            {leadTrack ? (
              <Button
                variant="secondary"
                onClick={() => {
                  void api.startRadio(leadTrack);
                  pushToast(`Starting ${artist.name} radio mix`);
                }}
              >
                <Radio className="h-3.5 w-3.5" strokeWidth={1.6} /> Radio
              </Button>
            ) : null}
            <Button
              variant={followed ? "primary" : "secondary"}
              onClick={async () => {
                try {
                  const next = await toggleFollow({
                    browse_id: artist.browse_id,
                    name: artist.name,
                    subscribers: artist.subscribers,
                    thumbnail_url: artist.thumbnail_url,
                  });
                  pushToast(next ? `Following ${artist.name}` : `Unfollowed ${artist.name}`);
                } catch {
                  pushToast("Failed to update followed artists", "error");
                }
              }}
            >
              {followed ? (
                <UserCheck className="h-3.5 w-3.5" strokeWidth={1.6} />
              ) : (
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
              )}
              {followed ? "Following" : "Follow"}
            </Button>
          </>
        }
      />

      <div className="relative z-10 -mt-7 space-y-10 px-4 sm:px-6 lg:px-8">
        {topSongs.length > 0 ? (
          <section className="space-y-2.5">
            <SectionHeader
              title="Top Songs"
              subtitle={`${topSongs.length} ${topSongs.length === 1 ? "song" : "songs"} · Global popularity`}
              action={
                artist.songs_playlist_id ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      navigate({
                        page: "playlist",
                        playlistId: artist.songs_playlist_id as string,
                        isLocal: false,
                      })
                    }
                  >
                    Open Playlist
                  </Button>
                ) : null
              }
            />
            <TrackTableHeader
              showAlbum={hasAlbumMetadata}
              showPlayCount={hasPlayCounts}
              showTime={hasDurations}
            />
            <VirtualizedTrackList
              tracks={visibleSongs}
              activeTrackId={activeTrackId}
              keyPrefix="artist-top-"
              showPlayCount={hasPlayCounts}
              showAlbum={hasAlbumMetadata}
              showTime={hasDurations}
              onPlayTrack={(idx) => void api.playTracks(topSongs, idx, false, artist.name)}
            />
            {topSongs.length > COLLAPSED_SONG_LIMIT ? (
              <div className="flex items-center gap-3 px-2.5 pt-1">
                {visibleSongs.length < topSongs.length ? (
                  <button
                    type="button"
                    onClick={() => setSongExpandStage((prev) => (prev === 0 ? 1 : 2))}
                    className="cursor-pointer text-meta font-semibold text-text-secondary transition-colors duration-fast hover:text-text-primary"
                  >
                    {songExpandStage === 0 && topSongs.length > EXPANDED_SONG_LIMIT
                      ? `Show more (${EXPANDED_SONG_LIMIT} of ${topSongs.length})`
                      : `Show all (${topSongs.length})`}
                  </button>
                ) : null}
                {songExpandStage > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSongExpandStage(0)}
                    className="cursor-pointer text-meta font-semibold text-text-muted transition-colors duration-fast hover:text-text-primary"
                  >
                    Show less
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        <ArtistDiscography albums={artist.albums} singles={artist.singles} />
        <ArtistMediaShelves artist={artist} />
        <ArtistAboutSection
          name={artist.name}
          description={artist.description}
          totalViews={artist.total_views}
          monthlyListeners={artist.monthly_listeners}
          subscribers={artist.subscribers}
        />
      </div>
    </DataReveal>
  );
}
