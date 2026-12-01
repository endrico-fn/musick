import { Disc3 } from "lucide-react";
import { useState } from "react";

import type { ArtworkAspect, TrackSourceKind } from "@/api/types";
import { resolveArtworkPlan } from "@/lib/artwork";
import { cn } from "@/lib/cn";

interface ArtworkFrameProps {
  src: string | null | undefined;
  alt: string;
  variant?: "square" | "adaptive";
  sourceKind?: TrackSourceKind;
  aspect?: ArtworkAspect;
  rounded?: "sm" | "md" | "lg" | "full";
  className?: string;
}

const ROUNDED_MAP = {
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-full",
} as const;

export function ArtworkFrame({
  src,
  alt,
  variant = "square",
  sourceKind = "audio_track",
  aspect = "square",
  rounded = "md",
  className,
}: ArtworkFrameProps) {
  const [failed, setFailed] = useState(false);
  const plan = resolveArtworkPlan(src, variant, sourceKind, aspect);

  return (
    <div
      className={cn(
        "relative overflow-hidden border border-border-subtle bg-bg-elevated shrink-0",
        plan.isLandscapeFrame ? "aspect-video" : "aspect-square",
        ROUNDED_MAP[rounded],
        className,
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={cn(
            "h-full w-full object-cover object-center transition-transform duration-normal ease-utilitarian",
            plan.needsLetterboxZoom && "scale-[1.35]",
          )}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-text-muted">
          <Disc3 className="h-1/3 w-1/3" strokeWidth={1.4} />
        </div>
      )}
    </div>
  );
}
