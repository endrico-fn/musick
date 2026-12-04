import type { AlbumSummary } from "@/api/types";
import { AlbumCard } from "@/components/media/AlbumCard";
import { MediaShelf } from "@/components/media/MediaSections";

export function AlbumOtherVersions({
  versions,
  parentExplicit,
}: {
  versions: readonly AlbumSummary[];
  parentExplicit: boolean;
}) {
  if (versions.length === 0) return null;

  return (
    <div className="border-t border-border-subtle/50 pt-6">
      <MediaShelf title="Other Versions" subtitle="Clean, explicit, or alternate editions">
        {versions.map((ver) => {
          const tag =
            parentExplicit && !ver.explicit
              ? "Clean Edition"
              : !parentExplicit && ver.explicit
                ? "Explicit"
                : null;
          const sub = [tag, ver.year, ver.album_type].filter(Boolean).join(" · ");
          return <AlbumCard key={ver.browse_id} album={ver} subtitle={sub || ver.artist} />;
        })}
      </MediaShelf>
    </div>
  );
}
