import { Loader2, Play } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "@/api/commands";
import type { SearchFilter, SearchResults } from "@/api/types";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { MediaCard } from "@/components/media/MediaCard";
import {
  EmptyState,
  MediaGrid,
  SectionHeader,
  TrackTableHeader,
} from "@/components/media/MediaSections";
import { TrackRow } from "@/components/media/TrackRow";
import { Button } from "@/components/primitives/Button";
import { useNavigationStore } from "@/stores/navigation";
import { usePlaybackStore } from "@/stores/playback";

const FILTERS: { id: SearchFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "songs", label: "Songs" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
  { id: "playlists", label: "Playlists" },
];

export function SearchPage({ query, filter }: { query: string; filter: SearchFilter }) {
  const navigate = useNavigationStore((s) => s.navigate);
  const activeTrackId = usePlaybackStore((s) => s.track?.id);

  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .searchCatalog(query, filter)
      .then((res) => {
        if (active) setResults(res);
      })
      .catch(() => {
        if (active) setResults(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, filter]);

  const handleLoadMore = async () => {
    if (!results?.continuation || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await api.searchMore(query, filter, results.continuation);
      setResults((prev) =>
        prev
          ? {
              ...prev,
              songs: [...prev.songs, ...next.songs],
              albums: [...prev.albums, ...next.albums],
              artists: [...prev.artists, ...next.artists],
              playlists: [...prev.playlists, ...next.playlists],
              continuation: next.continuation,
            }
          : next,
      );
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="space-y-3">
        <div className="space-y-0.5">
          <p className="kicker-label">Search Results</p>
          <h1 className="text-display font-semibold text-text-primary">“{query}”</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Button
              key={f.id}
              variant="pill"
              size="sm"
              active={filter === f.id}
              onClick={() => navigate({ page: "search", query, filter: f.id })}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-12 text-body text-text-muted">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.6} /> Searching catalog…
        </div>
      ) : !results ? (
        <EmptyState
          title="Search Unavailable"
          description="Unable to reach catalog endpoint. Check your connection and try again."
        />
      ) : (
        <div className="space-y-8">
          <TopResultCard results={results} />

          {results.songs.length > 0 ? (
            <section className="space-y-2.5">
              <SectionHeader title="Songs" />
              <TrackTableHeader />
              <div className="space-y-0.5">
                {results.songs.map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={idx}
                    isPlaying={activeTrackId === track.id}
                    onPlay={() => void api.playTracks(results.songs, idx, false)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {results.albums.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Albums" />
              <MediaGrid>
                {results.albums.map((album) => (
                  <MediaCard
                    key={album.browse_id}
                    title={album.title}
                    subtitle={[album.artist, album.year].filter(Boolean).join(" · ")}
                    thumbnailUrl={album.thumbnail_url}
                    onClick={() => navigate({ page: "album", browseId: album.browse_id })}
                  />
                ))}
              </MediaGrid>
            </section>
          ) : null}

          {results.artists.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Artists" />
              <MediaGrid>
                {results.artists.map((artist) => (
                  <MediaCard
                    key={artist.browse_id}
                    title={artist.name}
                    subtitle={artist.subscribers}
                    thumbnailUrl={artist.thumbnail_url}
                    circular
                    onClick={() => navigate({ page: "artist", browseId: artist.browse_id })}
                  />
                ))}
              </MediaGrid>
            </section>
          ) : null}

          {results.playlists.length > 0 ? (
            <section className="space-y-3">
              <SectionHeader title="Playlists" />
              <MediaGrid>
                {results.playlists.map((pl) => (
                  <MediaCard
                    key={pl.id}
                    title={pl.title}
                    subtitle={pl.author}
                    thumbnailUrl={pl.thumbnail_url}
                    onClick={() =>
                      navigate({ page: "playlist", playlistId: pl.id, isLocal: false })
                    }
                  />
                ))}
              </MediaGrid>
            </section>
          ) : null}

          {results.continuation ? (
            <div className="flex justify-center pt-2">
              <Button
                variant="secondary"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.6} /> Loading…
                  </>
                ) : (
                  "Load More Results"
                )}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function TopResultCard({ results }: { results: SearchResults }) {
  const navigate = useNavigationStore((s) => s.navigate);

  if (results.top_track) {
    const t = results.top_track;
    return (
      <div className="flex items-center gap-4 rounded-lg border border-border-subtle bg-bg-surface p-4">
        <ArtworkFrame
          src={t.thumbnail_url}
          alt={t.title}
          sourceKind={t.source_kind}
          aspect={t.artwork_aspect}
          className="h-20 w-20"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="kicker-label">Top Result · Track</p>
          <p className="truncate text-section font-semibold text-text-primary">{t.title}</p>
          <p className="truncate text-body text-text-secondary">{t.artist}</p>
        </div>
        <Button variant="primary" onClick={() => void api.playTrack(t)}>
          <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
        </Button>
      </div>
    );
  }

  if (results.top_artist) {
    const a = results.top_artist;
    return (
      <div className="flex items-center gap-4 rounded-lg border border-border-subtle bg-bg-surface p-4">
        <ArtworkFrame src={a.thumbnail_url} alt={a.name} rounded="full" className="h-20 w-20" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="kicker-label">Top Result · Artist</p>
          <p className="truncate text-section font-semibold text-text-primary">{a.name}</p>
          {a.subscribers ? <p className="text-body text-text-secondary">{a.subscribers}</p> : null}
        </div>
        <Button
          variant="secondary"
          onClick={() => navigate({ page: "artist", browseId: a.browse_id })}
        >
          Open Artist
        </Button>
      </div>
    );
  }

  if (results.top_album) {
    const al = results.top_album;
    return (
      <div className="flex items-center gap-4 rounded-lg border border-border-subtle bg-bg-surface p-4">
        <ArtworkFrame src={al.thumbnail_url} alt={al.title} className="h-20 w-20" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="kicker-label">Top Result · Album</p>
          <p className="truncate text-section font-semibold text-text-primary">{al.title}</p>
          <p className="truncate text-body text-text-secondary">{al.artist}</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => navigate({ page: "album", browseId: al.browse_id })}
        >
          Open Album
        </Button>
      </div>
    );
  }

  return null;
}
