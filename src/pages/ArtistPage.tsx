import { Loader2, Play, Shuffle, UserCheck, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/api/commands";
import type { ArtistProfile } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { MediaCard } from "@/components/media/MediaCard";
import { EmptyState, MediaShelf, SectionHeader } from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { useLibraryStore } from "@/stores/library";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

export function ArtistPage({ browseId }: { browseId: string }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);
  const followed = useLibraryStore((s) => s.followedArtistIds.has(browseId));
  const toggleFollow = useLibraryStore((s) => s.toggleFollowArtist);
  const pushToast = useUiStore((s) => s.pushToast);

  const [artist, setArtist] = useState<ArtistProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getArtist(browseId)
      .then((data) => {
        if (active) setArtist(data);
      })
      .catch(() => {
        if (active) setArtist(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [browseId]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-body text-text-muted">
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.6} /> Loading artist profile…
      </div>
    );
  }

  if (!artist) {
    return (
      <div className="p-6">
        <EmptyState title="Artist Not Found" description="Could not load artist profile." />
      </div>
    );
  }

  return (
    <div className="space-y-8 p-6">
      <div className="flex flex-wrap items-end gap-5 rounded-lg border border-border-subtle bg-bg-surface p-5">
        <ArtworkFrame
          src={artist.thumbnail_url}
          alt={artist.name}
          rounded="full"
          className="h-36 w-36"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="kicker-label">Artist Profile</p>
          <h1 className="truncate text-display font-semibold text-text-primary">{artist.name}</h1>
          {artist.subscribers ? (
            <p className="text-meta text-text-muted">{artist.subscribers}</p>
          ) : null}
          {artist.description ? (
            <p className="line-clamp-2 max-w-2xl text-body text-text-secondary">
              {artist.description}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button
              variant="primary"
              disabled={artist.top_songs.length === 0}
              onClick={() => void api.playTracks(artist.top_songs, 0, false)}
            >
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play Top Songs
            </Button>
            <Button
              variant="secondary"
              disabled={artist.top_songs.length === 0}
              onClick={() => void api.playTracks(artist.top_songs, 0, true)}
            >
              <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} /> Shuffle
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const next = await toggleFollow({
                  browse_id: artist.browse_id,
                  name: artist.name,
                  subscribers: artist.subscribers,
                  thumbnail_url: artist.thumbnail_url,
                });
                pushToast(next ? `Following ${artist.name}` : `Unfollowed ${artist.name}`);
              }}
            >
              {followed ? (
                <UserCheck className="h-3.5 w-3.5" strokeWidth={1.6} />
              ) : (
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
              )}
              {followed ? "Following" : "Follow"}
            </Button>
          </div>
        </div>
      </div>

      {artist.top_songs.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Top Songs" />
          <div className="space-y-0.5">
            {artist.top_songs.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                isPlaying={activeTrackId === track.id}
                onPlay={() => void api.playTracks(artist.top_songs, idx, false)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {artist.albums.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Albums" />
          <MediaShelf>
            {artist.albums.map((al) => (
              <MediaCard
                key={al.browse_id}
                title={al.title}
                subtitle={al.year}
                thumbnailUrl={al.thumbnail_url}
                onClick={() => navigate({ page: "album", browseId: al.browse_id })}
              />
            ))}
          </MediaShelf>
        </section>
      ) : null}

      {artist.singles.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Singles & EPs" />
          <MediaShelf>
            {artist.singles.map((al) => (
              <MediaCard
                key={al.browse_id}
                title={al.title}
                subtitle={al.year}
                thumbnailUrl={al.thumbnail_url}
                onClick={() => navigate({ page: "album", browseId: al.browse_id })}
              />
            ))}
          </MediaShelf>
        </section>
      ) : null}

      {artist.related_artists.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Fans Also Like" />
          <MediaShelf>
            {artist.related_artists.map((rel) => (
              <MediaCard
                key={rel.browse_id}
                title={rel.name}
                subtitle={rel.subscribers}
                thumbnailUrl={rel.thumbnail_url}
                circular
                onClick={() => navigate({ page: "artist", browseId: rel.browse_id })}
              />
            ))}
          </MediaShelf>
        </section>
      ) : null}
    </div>
  );
}
