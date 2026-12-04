import { api } from "@/api/commands";
import type { ArtistProfile } from "@/api/types";
import { AlbumCard } from "@/components/media/AlbumCard";
import { MediaCard } from "@/components/media/MediaCard";
import { MediaShelf } from "@/components/media/MediaSections";
import { RemotePlaylistCard } from "@/components/media/RemotePlaylistCard";
import { Button } from "@/components/primitives/Button";
import { useNavigationStore } from "@/stores/navigation";

export function ArtistMediaShelves({ artist }: { artist: ArtistProfile }) {
  const navigate = useNavigationStore((s) => s.navigate);

  const videos = artist.videos ?? [];
  const livePerformances = artist.live_performances ?? [];
  const featuredAlbums = artist.featured_albums ?? [];
  const featuredPlaylists = artist.featured_playlists ?? [];
  const artistPlaylists = artist.artist_playlists ?? [];
  const hasFeaturedOn = featuredAlbums.length > 0 || featuredPlaylists.length > 0;

  return (
    <>
      {videos.length > 0 ? (
        <MediaShelf
          title="Videos"
          subtitle={`${videos.length} ${videos.length === 1 ? "video" : "videos"}`}
          action={
            artist.videos_playlist_id ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  navigate({
                    page: "playlist",
                    playlistId: artist.videos_playlist_id as string,
                    isLocal: false,
                  })
                }
              >
                View All
              </Button>
            ) : null
          }
        >
          {videos.map((vid, idx) => (
            <MediaCard
              key={`vid-${vid.id}`}
              title={vid.title}
              subtitle={[vid.artist, vid.play_count].filter(Boolean).join(" · ")}
              thumbnailUrl={vid.thumbnail_url}
              landscape
              explicit={vid.explicit}
              onClick={() => void api.playTracks(videos, idx, false)}
              onQuickPlay={() => void api.playTracks(videos, idx, false)}
            />
          ))}
        </MediaShelf>
      ) : null}

      {livePerformances.length > 0 ? (
        <MediaShelf title="Live Performances">
          {livePerformances.map((live, idx) => (
            <MediaCard
              key={`live-${live.id}`}
              title={live.title}
              subtitle={[live.artist, live.play_count].filter(Boolean).join(" · ")}
              thumbnailUrl={live.thumbnail_url}
              landscape
              onClick={() => void api.playTracks(livePerformances, idx, false)}
              onQuickPlay={() => void api.playTracks(livePerformances, idx, false)}
            />
          ))}
        </MediaShelf>
      ) : null}

      {hasFeaturedOn ? (
        <MediaShelf title="Featured On">
          {featuredAlbums.map((al) => (
            <AlbumCard
              key={`fa-${al.browse_id}`}
              album={al}
              subtitle={[al.artist, al.year].filter(Boolean).join(" · ")}
            />
          ))}
          {featuredPlaylists.map((pl) => (
            <RemotePlaylistCard key={`fp-${pl.id}`} playlist={pl} />
          ))}
        </MediaShelf>
      ) : null}

      {artistPlaylists.length > 0 ? (
        <MediaShelf title={`Playlists by ${artist.name}`}>
          {artistPlaylists.map((pl) => (
            <RemotePlaylistCard key={`ap-${pl.id}`} playlist={pl} />
          ))}
        </MediaShelf>
      ) : null}

      {artist.related_artists.length > 0 ? (
        <MediaShelf title="Fans Also Like">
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
      ) : null}
    </>
  );
}
