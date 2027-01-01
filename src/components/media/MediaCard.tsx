import { Play } from "lucide-react";

import { ExplicitBadge } from "@/components/primitives/ExplicitBadge";
import { TruncatedText } from "@/components/primitives/TruncatedText";
import { cn } from "@/lib/cn";

import { ArtworkFrame } from "./ArtworkFrame";

interface MediaCardProps {
  title: string;
  subtitle?: string | null;
  thumbnailUrl: string | null;
  circular?: boolean;
  landscape?: boolean;
  explicit?: boolean;
  onClick: () => void;
  onQuickPlay?: () => void;
}

export function MediaCard({
  title,
  subtitle,
  thumbnailUrl,
  circular = false,
  landscape = false,
  explicit = false,
  onClick,
  onQuickPlay,
}: MediaCardProps) {
  return (
    <div
      className={cn(
        "group relative flex shrink-0 flex-col gap-2.5 rounded-lg p-1.5 transition-colors duration-fast ease-utilitarian hover:bg-bg-elevated/75",
        landscape ? "w-56" : "w-40",
      )}
    >
      <div className="relative w-full">
        <button
          type="button"
          onClick={onClick}
          aria-label={`Open ${title}`}
          className="block w-full cursor-pointer rounded-md text-left transition-transform duration-fast ease-utilitarian active:scale-[0.985] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
        >
          <ArtworkFrame
            src={thumbnailUrl}
            alt={title}
            variant={landscape ? "adaptive" : "square"}
            sizeHint="card"
            sourceKind={landscape ? "video" : "audio_track"}
            aspect={landscape ? "landscape" : "square"}
            objectPosition={circular ? "top" : "center"}
            rounded={circular ? "full" : "md"}
            className="w-full border-border-subtle/80 transition-[border-color,transform] duration-normal ease-utilitarian group-hover:scale-[1.015] group-hover:border-border-strong"
          />
        </button>

        {onQuickPlay ? (
          <button
            type="button"
            aria-label={`Play ${title}`}
            onClick={onQuickPlay}
            className="absolute right-2.5 bottom-2.5 flex h-9 w-9 translate-y-1.5 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 shadow-xl transition-[opacity,transform] duration-fast ease-utilitarian hover:scale-105 active:scale-95 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100"
          >
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onClick}
        className="min-w-0 w-full cursor-pointer space-y-0.5 rounded-sm px-0.5 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <TruncatedText
            text={title}
            className="min-w-0 flex-1 text-body font-medium text-text-primary"
          />
          {explicit ? <ExplicitBadge /> : null}
        </div>
        {subtitle ? <TruncatedText text={subtitle} className="text-meta text-text-muted" /> : null}
      </button>
    </div>
  );
}
