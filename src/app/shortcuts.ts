import { api } from "@/api/commands";
import { useNavigationStore } from "@/stores/navigation";
import { useUiStore } from "@/stores/ui";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function bindKeyboardShortcuts(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    const typing = isTypingTarget(e.target);

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      useUiStore.getState().triggerSearchFocus();
      return;
    }

    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === "/") {
      e.preventDefault();
      useUiStore.getState().triggerSearchFocus();
      return;
    }

    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.code === "Space") {
      e.preventDefault();
      void api.togglePlayPause();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
      e.preventDefault();
      useUiStore.getState().toggleSidePanel("lyrics");
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
      e.preventDefault();
      useUiStore.getState().toggleSidePanel("queue");
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === ",") {
      e.preventDefault();
      useNavigationStore.getState().navigate({ page: "settings" });
      return;
    }

    if (e.altKey && e.key === "ArrowLeft") {
      e.preventDefault();
      useNavigationStore.getState().goBack();
      return;
    }

    if (e.altKey && e.key === "ArrowRight") {
      e.preventDefault();
      useNavigationStore.getState().goForward();
    }
  };

  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}
