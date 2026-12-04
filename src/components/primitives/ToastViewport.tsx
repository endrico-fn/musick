import { X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";

import { cn } from "@/lib/cn";
import { useUiStore } from "@/stores/ui";

const TOAST_EASE = [0.22, 1, 0.36, 1] as const;

export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed right-5 bottom-[76px] z-50 flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <m.div
            key={toast.id}
            layout="position"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.2, ease: TOAST_EASE }}
            className={cn(
              "pointer-events-auto flex max-w-sm items-center gap-2 rounded-md border bg-bg-elevated py-2 pr-2 pl-3.5 text-body shadow-2xl",
              toast.kind === "error"
                ? "border-danger/55 text-danger"
                : toast.kind === "success"
                  ? "border-live/45 text-text-primary"
                  : "border-border-strong text-text-primary",
            )}
          >
            <span className="flex-1 truncate">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-muted transition-colors duration-fast hover:bg-bg-hover hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </m.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
