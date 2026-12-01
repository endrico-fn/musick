import { Play } from "lucide-react";

import { ArtworkFrame } from "./ArtworkFrame";

interface MediaCardProps {
  title: string;
  subtitle?: string | null;
  thumbnailUrl: string | null;
  circular?: boolean;
  onClick: () => void;
  onQuickPlay?: () => void;
}

export function MediaCard({
  title,
  subtitle,
  thumbnailUrl,
  circular = false,
  onClick,
  onQuickPlay,
}: MediaCardProps) {
  return (
    <div className="group relative flex w-40 shrink-0 flex-col gap-2.5 rounded-lg border border-border-subtle bg-bg-surface p-2.5 transition-colors duration-fast ease-utilitarian hover:border-border-strong hover:bg-bg-elevated">
      <button
        type="button"
        onClick={onClick}
        className="flex w-full cursor-pointer flex-col gap-2.5 text-left focus:outline-none"
      >
        <ArtworkFrame
          src={thumbnailUrl}
          alt={title}
          variant="square"
          rounded={circular ? "full" : "md"}
          className="w-full"
        />

        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-body font-medium text-text-primary">{title}</p>
          {subtitle ? <p className="truncate text-meta text-text-muted">{subtitle}</p> : null}
        </div>
      </button>

      {onQuickPlay ? (
        <button
          type="button"
          aria-label={`Play ${title}`}
          onClick={onQuickPlay}
          className="absolute right-4 bottom-14 flex h-8 w-8 translate-y-1 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 shadow-lg transition-all duration-fast ease-utilitarian group-hover:translate-y-0 group-hover:opacity-100"
        >
          <Play className="ml-0.5 h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
        </button>
      ) : null}
    </div>
  );
}
