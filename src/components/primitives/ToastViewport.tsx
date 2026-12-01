import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { cn } from "@/lib/cn";
import { useUiStore } from "@/stores/ui";

export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed right-4 bottom-22 z-50 flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
            className={cn(
              "pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-md border bg-bg-elevated px-3.5 py-2 text-body shadow-2xl",
              toast.kind === "error"
                ? "border-danger/50 text-danger"
                : toast.kind === "success"
                  ? "border-live/40 text-text-primary"
                  : "border-border-strong text-text-primary",
            )}
          >
            <span className="flex-1 truncate">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="cursor-pointer text-text-muted hover:text-text-primary"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
