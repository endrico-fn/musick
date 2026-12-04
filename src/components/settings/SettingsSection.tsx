import type { ReactNode } from "react";

import { Switch } from "@/components/primitives/Switch";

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
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <p className="text-body font-medium text-text-primary">{title}</p>
        <p className="text-meta text-text-muted">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} ariaLabel={title} />
    </div>
  );
}
