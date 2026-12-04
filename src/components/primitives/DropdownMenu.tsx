import * as RadixDropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export const DropdownMenu = RadixDropdown.Root;
export const DropdownMenuTrigger = RadixDropdown.Trigger;

export function DropdownMenuContent({
  children,
  className,
  align = "end",
  sideOffset = 6,
}: {
  children: ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  sideOffset?: number;
}) {
  return (
    <RadixDropdown.Portal>
      <RadixDropdown.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "ui-popover z-50 min-w-44 overflow-hidden rounded-md border border-border-strong bg-bg-elevated p-1 shadow-2xl",
          className,
        )}
      >
        {children}
      </RadixDropdown.Content>
    </RadixDropdown.Portal>
  );
}

export function DropdownMenuItem({
  children,
  onSelect,
  danger,
  active,
  disabled,
}: {
  children: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <RadixDropdown.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-body outline-none transition-colors duration-fast data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
        danger
          ? "text-danger data-[highlighted]:bg-danger/15"
          : active
            ? "bg-bg-active font-medium text-text-primary data-[highlighted]:bg-bg-active"
            : "text-text-primary data-[highlighted]:bg-bg-hover",
      )}
    >
      {children}
    </RadixDropdown.Item>
  );
}

export function DropdownMenuSeparator() {
  return <RadixDropdown.Separator className="my-1 h-px bg-border-subtle" />;
}
