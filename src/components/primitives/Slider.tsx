import * as RadixSlider from "@radix-ui/react-slider";

import { cn } from "@/lib/cn";

interface SliderProps {
  value: number;
  min?: number;
  max: number;
  step?: number;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
  onValueChange?: (value: number) => void;
  onValueCommit?: (value: number) => void;
}

export function Slider({
  value,
  min = 0,
  max,
  step = 1,
  disabled,
  ariaLabel,
  className,
  onValueChange,
  onValueCommit,
}: SliderProps) {
  const safeMax = Math.max(max, min + step);
  const clamped = Math.min(Math.max(value, min), safeMax);

  return (
    <RadixSlider.Root
      value={[clamped]}
      min={min}
      max={safeMax}
      step={step}
      disabled={disabled}
      aria-label={ariaLabel}
      onValueChange={(vals) => {
        const next = vals[0];
        if (next !== undefined) onValueChange?.(next);
      }}
      onValueCommit={(vals) => {
        const next = vals[0];
        if (next !== undefined) onValueCommit?.(next);
      }}
      className={cn(
        "group relative flex h-4 w-full cursor-pointer touch-none items-center select-none data-[disabled]:cursor-default data-[disabled]:opacity-40",
        className,
      )}
    >
      <RadixSlider.Track className="relative h-1 w-full grow overflow-hidden rounded-full bg-bg-active">
        <RadixSlider.Range className="absolute h-full bg-accent transition-colors duration-fast" />
      </RadixSlider.Track>
      <RadixSlider.Thumb className="block h-2.5 w-2.5 rounded-full bg-accent opacity-0 shadow-sm transition-opacity duration-fast group-hover:opacity-100 focus-visible:opacity-100" />
    </RadixSlider.Root>
  );
}
