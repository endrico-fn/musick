import type { ArtworkAspect, TrackSourceKind } from "@/api/types";

export type ArtworkSizeHint = "thumb" | "card" | "hero" | "raw";

interface ArtworkDisplayPlan {
  isLandscapeFrame: boolean;
  needsLetterboxZoom: boolean;
  isVideoSource: boolean;
}

const GOOGLE_ART_DIM_RE = /=w\d+-h\d+([^&]*)$/;

const SIZE_PIXELS: Record<Exclude<ArtworkSizeHint, "raw">, number> = {
  thumb: 120,
  card: 360,
  hero: 544,
};

/**
 * Scales Google CDN artwork URLs (`lh3.googleusercontent.com` / `yt3.ggpht.com`) to match
 * the target slot dimensions so 36x36 track rows do not decode 544x544 RGBA bitmaps.
 */
export function sizeArtworkUrl(
  url: string | null | undefined,
  size: ArtworkSizeHint = "raw",
): string | null {
  if (!url) return null;
  if (size === "raw") return url;
  if (!url.includes("googleusercontent.com") && !url.includes("ggpht.com")) {
    return url;
  }
  const px = SIZE_PIXELS[size];
  if (GOOGLE_ART_DIM_RE.test(url)) {
    return url.replace(GOOGLE_ART_DIM_RE, `=w${px}-h${px}$1`);
  }
  return url;
}

/**
 * Computes consistent artwork rendering behavior:
 * - In "square" containers (lists, cards, mini dock): always 1:1 with intelligent zoom
 *   on 4:3 YouTube letterboxed thumbnails so black bars never appear.
 * - In "adaptive" containers (video cards / expanded player): falls back cleanly to 16:9
 *   landscape when the underlying source is a YouTube video.
 */
export function resolveArtworkPlan(
  url: string | null | undefined,
  variant: "square" | "adaptive",
  sourceKind: TrackSourceKind = "audio_track",
  aspect: ArtworkAspect = "square",
): ArtworkDisplayPlan {
  const isYtThumb = Boolean(url?.includes("i.ytimg.com/vi/"));
  const isVideoSource = sourceKind === "video" || aspect === "landscape" || isYtThumb;
  const isLetterboxed43 = Boolean(
    url && (url.includes("/hqdefault.jpg") || url.includes("/sddefault.jpg")),
  );

  return {
    isLandscapeFrame: variant === "adaptive" && isVideoSource,
    needsLetterboxZoom: isLetterboxed43,
    isVideoSource,
  };
}
