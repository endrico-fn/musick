import { Tooltip } from "@/components/primitives/Tooltip";

interface LyricsOffsetBadgeProps {
  offsetMs: number;
  onReset: () => void;
}

export function LyricsOffsetBadge({ offsetMs, onReset }: LyricsOffsetBadgeProps) {
  if (offsetMs === 0) return null;

  return (
    <div className="absolute right-4 bottom-3 sm:right-6">
      <Tooltip label="Click to reset sync offset ([ / ] ±100ms)">
        <button
          type="button"
          onClick={onReset}
          className="cursor-pointer rounded-md border border-border-subtle/80 bg-bg-elevated/85 px-2.5 py-1 font-mono text-meta tabular-nums text-text-secondary transition-colors duration-fast hover:border-border-strong hover:text-text-primary"
        >
          Offset {offsetMs > 0 ? `+${offsetMs}` : offsetMs}ms
        </button>
      </Tooltip>
    </div>
  );
}
