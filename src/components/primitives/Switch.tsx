import * as RadixSwitch from "@radix-ui/react-switch";

import { cn } from "@/lib/cn";

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
  className?: string;
}

export function Switch({ checked, onCheckedChange, ariaLabel, className }: SwitchProps) {
  return (
    <RadixSwitch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-border-strong bg-bg-elevated transition-colors duration-fast ease-utilitarian data-[state=checked]:border-accent data-[state=checked]:bg-accent",
        className,
      )}
    >
      <RadixSwitch.Thumb className="block h-3.5 w-3.5 translate-x-0.5 rounded-full bg-text-secondary transition-transform duration-fast ease-utilitarian data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-accent-fg" />
    </RadixSwitch.Root>
  );
}
