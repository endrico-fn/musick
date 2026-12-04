import * as RadixSelect from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
  badge?: string;
}

interface SelectProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
}

export function Select({
  id,
  value,
  onValueChange,
  options,
  ariaLabel,
  placeholder = "Select…",
  className,
}: SelectProps) {
  return (
    <RadixSelect.Root value={value} onValueChange={onValueChange}>
      <RadixSelect.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          "inline-flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-subtle bg-bg-elevated/90 px-3 text-body text-text-primary transition-colors duration-fast ease-utilitarian hover:border-border-strong focus:border-border-strong focus:outline-none",
          className,
        )}
      >
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className="shrink-0 text-text-muted">
          <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.7} />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>

      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={6}
          className="ui-popover z-50 max-h-68 w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border-strong bg-bg-elevated p-1 shadow-2xl"
        >
          <RadixSelect.Viewport className="dark-scrollbar max-h-64 overflow-y-auto p-0.5">
            {options.map((opt) => (
              <RadixSelect.Item
                key={opt.value}
                value={opt.value}
                className="relative flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 pr-8 text-body text-text-primary outline-none transition-colors duration-fast select-none data-[highlighted]:bg-bg-hover data-[state=checked]:bg-bg-active data-[state=checked]:font-medium"
              >
                {opt.badge ? (
                  <span className="w-7 shrink-0 font-mono text-meta text-text-muted">
                    {opt.badge}
                  </span>
                ) : null}
                <RadixSelect.ItemText>{opt.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className="absolute right-2 inline-flex items-center justify-center text-text-primary">
                  <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
