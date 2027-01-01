import { api } from "@/api/commands";
import { useNavigationStore } from "@/stores/navigation";
import { getInterpolatedPositionMs, usePlaybackStore } from "@/stores/playback";
import { useUiStore } from "@/stores/ui";

const SPACE_BLOCKED_ROLES = new Set([
  "button",
  "checkbox",
  "combobox",
  "link",
  "listbox",
  "menu",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "slider",
  "switch",
  "tab",
]);

const ARROW_BLOCKED_ROLES = new Set([
  "combobox",
  "listbox",
  "menu",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "radiogroup",
  "slider",
  "tab",
  "tablist",
]);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function hasOpenModalDialog(): boolean {
  return Boolean(
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    ),
  );
}

function hasOpenPopupMenu(): boolean {
  return Boolean(
    document.querySelector('[role="menu"][data-state="open"], [role="listbox"][data-state="open"]'),
  );
}

function isSpaceProtectedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest("button, a[href], summary, [contenteditable='true']")) return true;
  const roleEl = target.closest("[role]");
  const role = roleEl?.getAttribute("role");
  return role !== null && role !== undefined && SPACE_BLOCKED_ROLES.has(role);
}

function isArrowProtectedTarget(target: EventTarget | null): boolean {
  if (hasOpenPopupMenu()) return true;
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[aria-expanded="true"]')) return true;
  const roleEl = target.closest("[role]");
  const role = roleEl?.getAttribute("role");
  return role !== null && role !== undefined && ARROW_BLOCKED_ROLES.has(role);
}

export function bindKeyboardShortcuts(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || hasOpenModalDialog()) return;
    const typing = isTypingTarget(e.target);
    const mod = e.ctrlKey || e.metaKey;
    const lower = e.key.toLowerCase();

    if (mod && lower === "k") {
      e.preventDefault();
      useUiStore.getState().triggerSearchFocus();
      return;
    }

    if (mod && lower === "b") {
      e.preventDefault();
      useUiStore.getState().toggleSidebar();
      return;
    }

    if (mod && lower === "l") {
      e.preventDefault();
      const nav = useNavigationStore.getState();
      if (nav.current.page === "player") {
        if (nav.backStack.length > 0) nav.goBack();
        else nav.navigate({ page: "home" });
      } else {
        nav.navigate({ page: "player" });
      }
      return;
    }

    if (mod && lower === "j") {
      e.preventDefault();
      useUiStore.getState().toggleQueue();
      return;
    }

    if (mod && e.key === ",") {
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
      return;
    }

    if (typing || mod || e.altKey) return;

    if (e.key === "/") {
      e.preventDefault();
      useUiStore.getState().triggerSearchFocus();
      return;
    }

    if (e.code === "Space") {
      if (isSpaceProtectedTarget(e.target)) return;
      e.preventDefault();
      void api.togglePlayPause();
      return;
    }

    if (e.shiftKey && e.key === "ArrowRight") {
      e.preventDefault();
      void api.nextTrack();
      return;
    }

    if (e.shiftKey && e.key === "ArrowLeft") {
      e.preventDefault();
      void api.prevTrack();
      return;
    }

    if (!e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      if (isArrowProtectedTarget(e.target)) return;
      const pb = usePlaybackStore.getState();
      if (!pb.track || pb.durationMs <= 0) return;
      e.preventDefault();
      const delta = e.key === "ArrowRight" ? 5000 : -5000;
      const target = Math.max(0, Math.min(pb.durationMs, getInterpolatedPositionMs(pb) + delta));
      pb.setPendingSeek(target);
      void api.seekMs(Math.round(target));
      return;
    }

    if (!e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      if (isArrowProtectedTarget(e.target)) return;
      const pb = usePlaybackStore.getState();
      e.preventDefault();
      const delta = e.key === "ArrowUp" ? 0.05 : -0.05;
      const next = Math.max(0, Math.min(1, Math.round((pb.volume + delta) * 100) / 100));
      void api.setVolume(next);
      return;
    }

    if (lower === "m") {
      e.preventDefault();
      void api.toggleMute();
      return;
    }

    if (lower === "s") {
      e.preventDefault();
      void api.toggleShuffle();
      return;
    }

    if (lower === "r") {
      e.preventDefault();
      void api.cycleRepeat();
      return;
    }

    if (lower === "f" && useNavigationStore.getState().current.page === "player") {
      e.preventDefault();
      useUiStore.getState().toggleFocusMode();
      return;
    }

    if (e.key === "[" || e.key === "]") {
      if (useNavigationStore.getState().current.page !== "player") return;
      e.preventDefault();
      usePlaybackStore.getState().nudgeLyricsOffset(e.key === "[" ? -100 : 100);
    }
  };

  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}
