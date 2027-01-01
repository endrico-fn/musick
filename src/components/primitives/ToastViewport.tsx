import { X } from "lucide-react";

import { cn } from "@/lib/cn";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  const focusMode = useUiStore((s) => s.focusMode);
  const onPlayerPage = useNavigationStore((s) => s.current.page === "player");
  const titlebarHidden = focusMode && onPlayerPage;

  if (toasts.length === 0) return null;

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 top-4 z-50 mx-auto flex w-fit flex-col items-center gap-2 transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
        titlebarHidden ? "translate-y-0" : "translate-y-10",
      )}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          data-state={toast.closing ? "closed" : "open"}
          className={cn(
            "ui-toast pointer-events-auto flex max-w-sm items-center gap-2 rounded-md border bg-bg-elevated py-2 pr-2 pl-3.5 text-body shadow-2xl",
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
        </div>
      ))}
    </div>
  );
}
