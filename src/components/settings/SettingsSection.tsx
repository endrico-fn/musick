import type { ReactNode } from "react";

import { Switch } from "@/components/primitives/Switch";
import { cn } from "@/lib/cn";

export function SettingsCard({
  kicker,
  subtitle,
  children,
}: {
  kicker: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-lg border border-border-subtle bg-bg-surface p-5">
      <div className="space-y-0.5">
        <p className="kicker-label">{kicker}</p>
        <p className="text-meta text-text-muted">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

export function SettingsToggleRow({
  title,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-4", disabled && "opacity-60")}>
      <div className="space-y-0.5">
        <p className="text-body font-medium text-text-primary">{title}</p>
        <p className="text-meta text-text-muted">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} ariaLabel={title} disabled={disabled} />
    </div>
  );
}
