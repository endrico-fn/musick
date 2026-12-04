export interface TrackGridOptions {
  showAlbum?: boolean;
  showPlayCount?: boolean;
  showTime?: boolean;
  showReorder?: boolean;
}

/**
 * Single source of truth for responsive TrackRow and TrackTableHeader CSS grid columns.
 * Uses `@container` breakpoints on `<main>` so narrow/mobile windows collapse cleanly to
 * `# | Title | Time | Menu` while wider panes progressively reveal Actions (`@lg`),
 * Album (`@xl`), and Plays (`@2xl`). Every class is a static literal for Tailwind v4.
 */
export function getTrackGridCols({
  showAlbum = true,
  showPlayCount = false,
  showTime = true,
  showReorder = false,
}: TrackGridOptions): string {
  const base = showTime
    ? "grid-cols-[24px_minmax(0,1fr)_44px_28px]"
    : "grid-cols-[24px_minmax(0,1fr)_28px]";

  const lgCols = showReorder
    ? showTime
      ? "@lg:grid-cols-[28px_minmax(0,1fr)_112px_48px_28px]"
      : "@lg:grid-cols-[28px_minmax(0,1fr)_112px_28px]"
    : showTime
      ? "@lg:grid-cols-[28px_minmax(0,1fr)_60px_48px_28px]"
      : "@lg:grid-cols-[28px_minmax(0,1fr)_60px_28px]";

  const xlCols = showAlbum
    ? showReorder
      ? showTime
        ? "@xl:grid-cols-[28px_minmax(0,2fr)_minmax(110px,1fr)_112px_48px_28px]"
        : "@xl:grid-cols-[28px_minmax(0,2fr)_minmax(110px,1fr)_112px_28px]"
      : showTime
        ? "@xl:grid-cols-[28px_minmax(0,2fr)_minmax(110px,1fr)_60px_48px_28px]"
        : "@xl:grid-cols-[28px_minmax(0,2fr)_minmax(110px,1fr)_60px_28px]"
    : "";

  const xxlCols = showPlayCount
    ? showAlbum
      ? showReorder
        ? showTime
          ? "@2xl:grid-cols-[28px_minmax(0,1.7fr)_minmax(110px,1fr)_72px_112px_48px_28px]"
          : "@2xl:grid-cols-[28px_minmax(0,1.7fr)_minmax(110px,1fr)_72px_112px_28px]"
        : showTime
          ? "@2xl:grid-cols-[28px_minmax(0,1.7fr)_minmax(110px,1fr)_72px_60px_48px_28px]"
          : "@2xl:grid-cols-[28px_minmax(0,1.7fr)_minmax(110px,1fr)_72px_60px_28px]"
      : showReorder
        ? showTime
          ? "@2xl:grid-cols-[28px_minmax(0,1fr)_72px_112px_48px_28px]"
          : "@2xl:grid-cols-[28px_minmax(0,1fr)_72px_112px_28px]"
        : showTime
          ? "@2xl:grid-cols-[28px_minmax(0,1fr)_72px_60px_48px_28px]"
          : "@2xl:grid-cols-[28px_minmax(0,1fr)_72px_60px_28px]"
    : "";

  return [base, lgCols, xlCols, xxlCols].filter(Boolean).join(" ");
}
