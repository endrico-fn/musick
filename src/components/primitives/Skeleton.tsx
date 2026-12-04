import { cn } from "@/lib/cn";

interface SkeletonProps {
  className?: string;
}

/**
 * Pure obsidian specular-wave placeholder with gentle fade-in (`skeleton-enter`).
 */
export function Skeleton({ className }: SkeletonProps) {
  return <div aria-hidden="true" className={cn("skeleton-shimmer rounded-sm", className)} />;
}

const HOME_TRACK_SKELS = [
  "ht1",
  "ht2",
  "ht3",
  "ht4",
  "ht5",
  "ht6",
  "ht7",
  "ht8",
  "ht9",
  "ht10",
  "ht11",
  "ht12",
] as const;
const SEARCH_ROW_SKELS = ["sr1", "sr2", "sr3", "sr4", "sr5", "sr6"] as const;
const LYRIC_SKEL_WIDTHS = ["w-3/5", "w-4/5", "w-2/3", "w-11/12", "w-1/2", "w-3/4"] as const;

/**
 * Layout-accurate Global Top Tracks skeleton matching `HomeTrendingGrid` 1:1.
 */
export function HomeFeedSkeleton() {
  return (
    <div className="@container skeleton-enter">
      <div className="grid grid-cols-1 gap-x-5 gap-y-1 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {HOME_TRACK_SKELS.map((key) => (
          <div key={key} className="flex h-14 items-center gap-2.5 rounded-md px-2">
            <Skeleton className="h-3 w-5 shrink-0" />
            <Skeleton className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-2.5 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Layout-accurate Search results skeleton (top result card + track rows).
 */
export function SearchResultsSkeleton() {
  return (
    <div className="skeleton-enter space-y-5">
      <div className="flex items-center gap-4 rounded-lg border border-border-subtle/60 bg-bg-surface/60 p-4">
        <Skeleton className="h-20 w-20 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-5 w-52 max-w-full" />
          <Skeleton className="h-3 w-36 max-w-full" />
        </div>
      </div>
      <div className="space-y-0.5">
        {SEARCH_ROW_SKELS.map((key) => (
          <div key={key} className="flex h-12 items-center gap-3 px-2.5">
            <Skeleton className="h-9 w-9 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/5 max-w-56" />
              <Skeleton className="h-2.5 w-1/4 max-w-36" />
            </div>
            <Skeleton className="h-3 w-10 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Unobtrusive lyrics loading lines aligned with the Now Playing lyrics column.
 */
export function LyricsSkeleton() {
  return (
    <div className="skeleton-enter flex h-full flex-col justify-start gap-5 py-8 pr-2 pl-0 sm:pr-4">
      {LYRIC_SKEL_WIDTHS.map((widthClass) => (
        <Skeleton key={widthClass} className={cn("h-5", widthClass)} />
      ))}
    </div>
  );
}
