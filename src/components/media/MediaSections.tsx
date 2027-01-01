import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { Skeleton } from "@/components/primitives/Skeleton";
import { cn } from "@/lib/cn";

import { getTrackGridCols } from "./track-grid";

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <h2 className="truncate text-section font-semibold text-text-primary">{title}</h2>
        {subtitle ? <p className="truncate text-meta text-text-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-1.5">{action}</div> : null}
    </div>
  );
}

export function TrackTableHeader({
  showAlbum = true,
  showPlayCount = false,
  showTime = true,
  showReorder = false,
}: {
  showAlbum?: boolean;
  showPlayCount?: boolean;
  showTime?: boolean;
  showReorder?: boolean;
}) {
  return (
    <div
      className={cn(
        "kicker-label grid items-center gap-2 border-b border-border-subtle/80 px-1.5 pb-2 @lg:gap-3 @lg:px-2.5",
        getTrackGridCols({ showAlbum, showPlayCount, showTime, showReorder }),
      )}
    >
      <span className="text-center">#</span>
      <span>Title</span>
      {showAlbum ? <span className="hidden @xl:block">Album</span> : null}
      {showPlayCount ? <span className="hidden text-right @2xl:block">Plays</span> : null}
      <span className="hidden @lg:block" />
      {showTime ? <span className="text-right">Time</span> : null}
      <span />
    </div>
  );
}

export function MediaShelf({
  title,
  subtitle,
  action,
  children,
  contentClassName,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    syncScrollState();
    const ro = new ResizeObserver(syncScrollState);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    return () => ro.disconnect();
  }, [syncScrollState]);

  const scrollShelf = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(320, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  const navButtons =
    canLeft || canRight ? (
      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          disabled={!canLeft}
          onClick={() => scrollShelf(-1)}
          aria-label="Scroll shelf left"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border-subtle bg-bg-surface/80 text-text-secondary transition-[color,background-color,border-color,transform] duration-fast ease-utilitarian hover:border-border-strong hover:bg-bg-elevated hover:text-text-primary active:scale-95 disabled:cursor-default disabled:opacity-30"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          disabled={!canRight}
          onClick={() => scrollShelf(1)}
          aria-label="Scroll shelf right"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border-subtle bg-bg-surface/80 text-text-secondary transition-[color,background-color,border-color,transform] duration-fast ease-utilitarian hover:border-border-strong hover:bg-bg-elevated hover:text-text-primary active:scale-95 disabled:cursor-default disabled:opacity-30"
        >
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>
    ) : null;

  return (
    <section className="shelf-perf min-w-0 space-y-3">
      {title ? (
        <SectionHeader
          title={title}
          subtitle={subtitle}
          action={
            <>
              {action}
              {navButtons}
            </>
          }
        />
      ) : null}

      <div className="relative min-w-0">
        <div
          ref={scrollerRef}
          onScroll={syncScrollState}
          onWheel={(e) => {
            if (e.shiftKey && Math.abs(e.deltaY) > 0 && scrollerRef.current) {
              e.preventDefault();
              scrollerRef.current.scrollLeft += e.deltaY;
            }
          }}
          className="no-scrollbar w-full overflow-x-auto pb-1"
        >
          <div className={cn("flex w-max gap-3 pb-1", contentClassName)}>{children}</div>
        </div>

        {canLeft ? (
          <div className="pointer-events-none absolute top-0 bottom-1 left-0 w-8 bg-gradient-to-r from-bg-void/90 to-transparent" />
        ) : null}
        {canRight ? (
          <div className="pointer-events-none absolute top-0 right-0 bottom-1 w-10 bg-gradient-to-l from-bg-void/90 to-transparent" />
        ) : null}
      </div>
    </section>
  );
}

export function MediaGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 [&>*]:w-full [&_div.group]:w-full",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-subtle/80 bg-bg-surface/40 px-6 py-12 text-center">
      <p className="text-section font-medium text-text-primary">{title}</p>
      <p className="max-w-md text-body text-text-muted">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

const SKELETON_ITEMS = ["sk1", "sk2", "sk3", "sk4", "sk5", "sk6"] as const;

export function DetailPageSkeleton({
  layout = "header",
}: {
  layout?: "header" | "banner" | "split";
}) {
  if (layout === "split") {
    return (
      <div className="ambient-backdrop skeleton-enter min-h-full px-4 py-7 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 @3xl:grid-cols-[minmax(256px,296px)_minmax(0,1fr)] @3xl:items-start @3xl:gap-10">
          <div className="space-y-4">
            <Skeleton className="aspect-square w-full max-w-[264px] rounded-md @5xl:max-w-[296px]" />
            <div className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-7 w-52 max-w-full" />
              <Skeleton className="h-3.5 w-36 max-w-full" />
            </div>
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-8 w-24 rounded-md" />
              <Skeleton className="h-8 w-24 rounded-md" />
              <Skeleton className="h-8 w-8 rounded-md" />
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="mb-1 flex items-center justify-between border-b border-border-subtle/60 px-2.5 pb-2.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-10" />
            </div>
            {SKELETON_ITEMS.map((k) => (
              <div key={k} className="flex h-12 items-center gap-3 px-2.5">
                <Skeleton className="h-3 w-4" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/5 max-w-60" />
                  <Skeleton className="h-2.5 w-1/4 max-w-36" />
                </div>
                <Skeleton className="h-3 w-10" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const isBanner = layout === "banner";
  return (
    <div className="skeleton-enter space-y-6 pb-10">
      <div
        className={
          isBanner
            ? "flex min-h-[310px] flex-col justify-end gap-3 bg-bg-surface/35 px-4 py-8 sm:px-6 @xl:min-h-[390px] @3xl:min-h-[440px] lg:px-8"
            : "flex flex-wrap items-end gap-6 border-b border-border-subtle/50 bg-bg-surface/35 px-4 py-8 sm:px-6 lg:px-8"
        }
      >
        {!isBanner ? <Skeleton className="h-40 w-40 shrink-0 rounded-lg sm:h-44 sm:w-44" /> : null}
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton className="h-3 w-20 rounded-sm" />
          <Skeleton className="h-8 w-64 max-w-full rounded-sm" />
          <Skeleton className="h-3.5 w-48 max-w-full rounded-sm" />
          <div className="flex gap-2 pt-2">
            <Skeleton className="h-8 w-24 rounded-md" />
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>
        </div>
      </div>
      <div className="space-y-1.5 px-4 sm:px-6 lg:px-8">
        {SKELETON_ITEMS.map((k) => (
          <div key={k} className="flex h-12 items-center gap-3 px-2.5">
            <Skeleton className="h-3 w-4 shrink-0 rounded-sm" />
            <Skeleton className="h-9 w-9 shrink-0 rounded-sm" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-2/5 max-w-60 rounded-sm" />
              <Skeleton className="h-2.5 w-1/4 max-w-40 rounded-sm" />
            </div>
            <Skeleton className="h-3 w-10 shrink-0 rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}
