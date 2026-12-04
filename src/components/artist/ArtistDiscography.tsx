import { LayoutGrid, Play, Rows3 } from "lucide-react";
import { m } from "motion/react";
import { useMemo, useState } from "react";

import { api } from "@/api/commands";
import type { AlbumSummary } from "@/api/types";
import { AlbumCard } from "@/components/media/AlbumCard";
import { ArtworkFrame } from "@/components/media/ArtworkFrame";
import { MediaGrid, MediaShelf, SectionHeader } from "@/components/media/MediaSections";
import { Button } from "@/components/primitives/Button";
import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

type DiscographyFilter = "all" | "albums" | "singles";

function parseNumericYear(year: string | null | undefined): number {
  if (!year) return 0;
  const match = year.match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : 0;
}

function formatReleaseSubtitle(al: AlbumSummary): string {
  return [al.year, al.album_type].filter(Boolean).join(" · ");
}

export function ArtistDiscography({
  albums,
  singles,
}: {
  albums: AlbumSummary[];
  singles: AlbumSummary[];
}) {
  const navigate = useNavigationStore((s) => s.navigate);
  const pushToast = useUiStore((s) => s.pushToast);

  const [filter, setFilter] = useState<DiscographyFilter>("all");
  const [gridView, setGridView] = useState(false);

  const allReleases = useMemo(() => {
    const seen = new Set<string>();
    const merged: AlbumSummary[] = [];
    for (const item of [...albums, ...singles]) {
      if (!seen.has(item.browse_id)) {
        seen.add(item.browse_id);
        merged.push(item);
      }
    }
    return merged.sort((a, b) => parseNumericYear(b.year) - parseNumericYear(a.year));
  }, [albums, singles]);

  const latestRelease = allReleases[0] ?? null;

  const visibleReleases = useMemo(() => {
    if (filter === "albums") return albums;
    if (filter === "singles") return singles;
    return allReleases;
  }, [filter, albums, singles, allReleases]);

  if (allReleases.length === 0) return null;

  const playAlbumById = async (al: AlbumSummary) => {
    try {
      const detail = await api.getAlbum(al.browse_id);
      if (detail.tracks.length === 0) {
        pushToast(`"${al.title}" has no playable tracks`);
        return;
      }
      await api.playTracks(detail.tracks, 0, false);
    } catch {
      pushToast(`Failed to start "${al.title}"`, "error");
    }
  };

  const tabs: Array<{ id: DiscographyFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: allReleases.length },
    ...(albums.length > 0
      ? [{ id: "albums" as const, label: "Albums", count: albums.length }]
      : []),
    ...(singles.length > 0
      ? [{ id: "singles" as const, label: "Singles & EPs", count: singles.length }]
      : []),
  ];

  const cards = visibleReleases.map((al) => (
    <AlbumCard key={al.browse_id} album={al} subtitle={formatReleaseSubtitle(al)} />
  ));

  return (
    <section className="space-y-5">
      <SectionHeader
        title="Discography"
        subtitle={`${allReleases.length} ${allReleases.length === 1 ? "release" : "releases"}`}
        action={
          <div className="flex items-center gap-1.5">
            {tabs.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1">
                {tabs.map((tab) => (
                  <Button
                    key={tab.id}
                    variant="pill"
                    size="sm"
                    active={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-meta opacity-70">{tab.count}</span>
                  </Button>
                ))}
              </div>
            ) : null}

            {visibleReleases.length > 4 ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setGridView((prev) => !prev)}
                aria-label={gridView ? "Switch to shelf view" : "Show all releases in grid"}
              >
                {gridView ? (
                  <>
                    <Rows3 className="h-3.5 w-3.5" strokeWidth={1.6} /> Shelf
                  </>
                ) : (
                  <>
                    <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.6} /> Show All
                  </>
                )}
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Editorial Latest Release Spotlight */}
      {latestRelease && filter === "all" && !gridView ? (
        <div className="group flex flex-wrap items-center gap-5 rounded-xl border border-border-subtle/75 bg-bg-surface/65 p-4 transition-colors duration-fast hover:border-border-strong hover:bg-bg-elevated/60">
          <button
            type="button"
            onClick={() => navigate({ page: "album", browseId: latestRelease.browse_id })}
            className="shrink-0 cursor-pointer"
          >
            <ArtworkFrame
              src={latestRelease.thumbnail_url}
              alt={latestRelease.title}
              sizeHint="card"
              rounded="md"
              className="h-24 w-24 border-border-strong/60 shadow-xl transition-transform duration-normal group-hover:scale-[1.02]"
            />
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <p className="kicker-label">
              Latest Release
              {latestRelease.year ? ` · ${latestRelease.year}` : ""}
              {latestRelease.album_type ? ` · ${latestRelease.album_type}` : ""}
            </p>
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => navigate({ page: "album", browseId: latestRelease.browse_id })}
                className="min-w-0 cursor-pointer truncate text-left text-section font-semibold text-text-primary hover:underline"
              >
                {latestRelease.title}
              </button>
              {latestRelease.explicit ? <ExplicitBadge /> : null}
            </div>
            <p className="truncate text-body text-text-secondary">{latestRelease.artist}</p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => void playAlbumById(latestRelease)}>
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} /> Play
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate({ page: "album", browseId: latestRelease.browse_id })}
            >
              View Release
            </Button>
          </div>
        </div>
      ) : null}

      <m.div
        key={`${filter}-${gridView ? "grid" : "shelf"}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      >
        {gridView ? <MediaGrid>{cards}</MediaGrid> : <MediaShelf>{cards}</MediaShelf>}
      </m.div>
    </section>
  );
}
