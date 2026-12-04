import type { AudioStreamInfo } from "@/api/types";
import { Badge } from "@/components/primitives/Badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/Popover";
import { cn } from "@/lib/cn";
import { formatCompactStreamBadge } from "@/lib/format";

function formatChannels(channels: number | null): string {
  if (!channels || channels <= 0) return "—";
  if (channels === 1) return "Mono";
  if (channels === 2) return "Stereo";
  return `${channels} ch`;
}

export function PlayerBarSignalPill({
  streamInfo,
  compact = false,
  alwaysShow = false,
}: {
  streamInfo: AudioStreamInfo;
  compact?: boolean;
  alwaysShow?: boolean;
}) {
  const compactBadge = formatCompactStreamBadge(streamInfo);
  if (!compactBadge) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "shrink-0 cursor-pointer items-center gap-1.5 border border-border-subtle/80 bg-bg-surface/80 px-2.5 font-mono text-meta text-text-secondary transition-colors duration-fast hover:border-border-strong hover:bg-bg-hover hover:text-text-primary",
            alwaysShow
              ? "inline-flex h-7.5 rounded-md"
              : compact
                ? "hidden h-7 rounded-md md:inline-flex"
                : "hidden h-7 rounded-md xl:inline-flex",
          )}
          aria-label="Inspect audio signal path"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-live" />
          <span className="tabular-nums">{compactBadge}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" sideOffset={12} className="w-60 space-y-2 p-3">
        <div className="flex items-center justify-between">
          <span className="kicker-label">Signal Path</span>
          <Badge variant="live">PURE</Badge>
        </div>
        <div className="space-y-1 font-mono text-meta text-text-secondary">
          <div className="flex justify-between">
            <span className="text-text-muted">CODEC</span>
            <span className="text-text-primary">{streamInfo.codec?.toUpperCase() ?? "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">SAMPLE RATE</span>
            <span className="text-text-primary">
              {streamInfo.sample_rate_hz ? `${streamInfo.sample_rate_hz} Hz` : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">BITRATE</span>
            <span className="text-text-primary">
              {streamInfo.bitrate_kbps ? `${streamInfo.bitrate_kbps} kbps` : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">CHANNELS</span>
            <span className="text-text-primary">{formatChannels(streamInfo.channels)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">OUTPUT</span>
            <span className="text-text-primary">
              {streamInfo.output_driver?.toUpperCase() ?? "AUTO"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-text-muted">DSP / EQ</span>
            <span className="text-live">BYPASSED</span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
