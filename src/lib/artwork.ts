import type { ArtworkAspect, TrackSourceKind } from "@/api/types";

export interface ArtworkDisplayPlan {
  isLandscapeFrame: boolean;
  needsLetterboxZoom: boolean;
  isVideoSource: boolean;
}

/**
 * Computes consistent utilitarian artwork rendering behavior:
 * - In "square" containers (lists, cards, mini player bar): always 1:1 with
 *   intelligent zoom on 4:3 YouTube letterboxed thumbnails so black bars never appear.
 * - In "adaptive" containers (Expanded Player): falls back cleanly to 16:9 landscape
 *   when the underlying source is a YouTube video.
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
