import type { ReactNode } from "react";

import { ScrollArea } from "@/components/primitives/ScrollArea";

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
      <div className="space-y-0.5">
        <h2 className="text-section font-semibold text-text-primary">{title}</h2>
        {subtitle ? <p className="text-meta text-text-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function TrackTableHeader({ showAlbum = true }: { showAlbum?: boolean }) {
  return (
    <div
      className={
        showAlbum
          ? "grid grid-cols-[24px_minmax(0,2fr)_minmax(0,1fr)_auto_48px] items-center gap-3 border-b border-border-subtle px-2.5 pb-2 text-meta uppercase tracking-wider text-text-muted"
          : "grid grid-cols-[24px_minmax(0,1fr)_auto_48px] items-center gap-3 border-b border-border-subtle px-2.5 pb-2 text-meta uppercase tracking-wider text-text-muted"
      }
    >
      <span className="text-center">#</span>
      <span>Title</span>
      {showAlbum ? <span>Album</span> : null}
      <span className="w-7" />
      <span className="text-right">Time</span>
    </div>
  );
}

export function MediaShelf({ children }: { children: ReactNode }) {
  return (
    <ScrollArea orientation="horizontal" className="w-full pb-2">
      <div className="flex gap-3 pb-1">{children}</div>
    </ScrollArea>
  );
}

export function MediaGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">{children}</div>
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
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-subtle bg-bg-surface/50 px-6 py-12 text-center">
      <p className="text-section font-medium text-text-primary">{title}</p>
      <p className="max-w-md text-body text-text-muted">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
