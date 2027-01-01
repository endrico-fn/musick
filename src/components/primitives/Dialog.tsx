import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export const Dialog = RadixDialog.Root;

interface DialogContentProps {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Viewport-centered modal dialog mounted directly inside the Radix Portal so
 * Overlay and Content each maintain an independent Radix Presence lifecycle
 * and play smooth open/close animations (`ui-dialog-in` / `ui-dialog-out`).
 */
export function DialogContent({ title, description, children, className }: DialogContentProps) {
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="ui-overlay fixed inset-0 z-50 bg-bg-void/80" />
      <RadixDialog.Content
        {...(!description ? { "aria-describedby": undefined } : {})}
        className={cn(
          "ui-dialog fixed inset-0 z-50 m-auto h-fit max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-lg border border-border-strong bg-bg-surface p-5 shadow-2xl focus:outline-none",
          className,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <RadixDialog.Title className="text-section font-semibold text-text-primary">
              {title}
            </RadixDialog.Title>
            {description ? (
              <RadixDialog.Description className="text-meta text-text-muted">
                {description}
              </RadixDialog.Description>
            ) : null}
          </div>
          <RadixDialog.Close
            aria-label="Close dialog"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors duration-fast hover:bg-bg-hover hover:text-text-primary"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </RadixDialog.Close>
        </div>
        {children}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
