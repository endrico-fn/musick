import * as RadixTabs from "@radix-ui/react-tabs";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export const Tabs = RadixTabs.Root;
export const TabsContent = RadixTabs.Content;

export function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <RadixTabs.List
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border-subtle bg-bg-surface p-0.5",
        className,
      )}
    >
      {children}
    </RadixTabs.List>
  );
}

export function TabsTrigger({
  value,
  children,
  className,
}: {
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <RadixTabs.Trigger
      value={value}
      className={cn(
        "cursor-pointer rounded-sm px-3 py-1 text-meta font-medium text-text-secondary transition-colors duration-fast ease-utilitarian hover:text-text-primary data-[state=active]:bg-accent data-[state=active]:text-accent-fg",
        className,
      )}
    >
      {children}
    </RadixTabs.Trigger>
  );
}
