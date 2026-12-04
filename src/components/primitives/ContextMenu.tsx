import * as RadixContextMenu from "@radix-ui/react-context-menu";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export const ContextMenu = RadixContextMenu.Root;
export const ContextMenuTrigger = RadixContextMenu.Trigger;

export function ContextMenuContent({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <RadixContextMenu.Portal>
      <RadixContextMenu.Content
        className={cn(
          "ui-popover z-50 min-w-48 overflow-hidden rounded-md border border-border-strong bg-bg-elevated p-1 shadow-xl",
          className,
        )}
      >
        {children}
      </RadixContextMenu.Content>
    </RadixContextMenu.Portal>
  );
}

export function ContextMenuItem({
  children,
  onSelect,
  danger,
  disabled,
}: {
  children: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <RadixContextMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-body outline-none transition-colors duration-fast data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        danger
          ? "text-danger data-[highlighted]:bg-danger/15"
          : "text-text-primary data-[highlighted]:bg-bg-hover",
      )}
    >
      {children}
    </RadixContextMenu.Item>
  );
}

export function ContextMenuSeparator() {
  return <RadixContextMenu.Separator className="my-1 h-px bg-border-subtle" />;
}
