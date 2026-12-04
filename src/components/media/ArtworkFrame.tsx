import { Disc3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { ArtworkAspect, TrackSourceKind } from "@/api/types";
import { type ArtworkSizeHint, resolveArtworkPlan, sizeArtworkUrl } from "@/lib/artwork";
import { cn } from "@/lib/cn";

interface ArtworkFrameProps {
  src: string | null | undefined;
  alt: string;
  variant?: "square" | "adaptive";
  sizeHint?: ArtworkSizeHint;
  sourceKind?: TrackSourceKind;
  aspect?: ArtworkAspect;
  objectPosition?: "center" | "top";
  rounded?: "none" | "sm" | "md" | "lg" | "full";
  className?: string;
}

const ROUNDED_MAP = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-full",
} as const;

const DECODED_URL_CACHE = new Set<string>();
const MAX_DECODED_URLS = 256;

function markUrlDecoded(url: string): void {
  if (DECODED_URL_CACHE.has(url)) return;
  if (DECODED_URL_CACHE.size >= MAX_DECODED_URLS) {
    const first = DECODED_URL_CACHE.values().next().value;
    if (first !== undefined) DECODED_URL_CACHE.delete(first);
  }
  DECODED_URL_CACHE.add(url);
}

/**
 * Warms the decoded-image cache for an artwork size that is about to be shown
 * (e.g. the Now Playing hero) so it mounts fully painted instead of fading in from blank.
 */
export function preloadArtwork(src: string | null | undefined, sizeHint: ArtworkSizeHint): void {
  const sized = sizeArtworkUrl(src, sizeHint);
  if (!sized || DECODED_URL_CACHE.has(sized) || typeof Image === "undefined") return;
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.decoding = "async";
  img.src = sized;
  img
    .decode()
    .then(() => markUrlDecoded(sized))
    .catch(() => {
      // Decode failures are handled by ArtworkImage's own retry path on mount.
    });
}

interface ArtworkImageProps {
  src: string;
  alt: string;
  needsLetterboxZoom: boolean;
  objectPosition: "center" | "top";
}

function ArtworkImage({ src, alt, needsLetterboxZoom, objectPosition }: ArtworkImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(() => DECODED_URL_CACHE.has(src));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pendingRetry, setPendingRetry] = useState(false);

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      markUrlDecoded(src);
      setLoaded(true);
    }
  }, [src]);

  useEffect(() => {
    if (!pendingRetry) {
      return;
    }
    const timer = window.setTimeout(() => {
      setPendingRetry(false);
      setAttempt((prev) => prev + 1);
    }, 750);
    return () => window.clearTimeout(timer);
  }, [pendingRetry]);

  if (failed || pendingRetry) {
    return (
      <div className="absolute inset-0 flex items-center justify-center text-text-muted">
        <Disc3 className="h-1/3 w-1/3" strokeWidth={1.4} />
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      key={`${src}-${attempt}`}
      src={src}
      alt={alt}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={() => {
        markUrlDecoded(src);
        setLoaded(true);
      }}
      onError={() => {
        if (attempt < 1) {
          setPendingRetry(true);
        } else {
          setFailed(true);
        }
      }}
      className={cn(
        "absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-normal ease-utilitarian",
        loaded ? "opacity-100" : "opacity-0",
        objectPosition === "top" ? "object-[center_20%]" : "object-center",
        needsLetterboxZoom && "scale-[1.35]",
      )}
    />
  );
}

export function ArtworkFrame({
  src,
  alt,
  variant = "square",
  sizeHint = "card",
  sourceKind = "audio_track",
  aspect = "square",
  objectPosition = "center",
  rounded = "md",
  className,
}: ArtworkFrameProps) {
  const sizedSrc = sizeArtworkUrl(src, sizeHint);
  const plan = resolveArtworkPlan(sizedSrc, variant, sourceKind, aspect);

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden border border-border-subtle/75 bg-bg-elevated",
        plan.isLandscapeFrame ? "aspect-video" : "aspect-square",
        ROUNDED_MAP[rounded],
        className,
      )}
    >
      {sizedSrc ? (
        <ArtworkImage
          key={sizedSrc}
          src={sizedSrc}
          alt={alt}
          needsLetterboxZoom={plan.needsLetterboxZoom}
          objectPosition={objectPosition}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-text-muted">
          <Disc3 className="h-1/3 w-1/3" strokeWidth={1.4} />
        </div>
      )}
    </div>
  );
}
