import { cn } from "@/lib/cn";

export function EqualizerBars({
  active = true,
  className,
}: {
  active?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn("inline-flex h-3 items-end gap-0.5", className)}>
      <span
        className={cn(
          "w-0.5 origin-bottom rounded-full bg-live will-change-transform",
          active ? "animate-eq-1 h-full" : "h-1.5 opacity-55",
        )}
      />
      <span
        className={cn(
          "w-0.5 origin-bottom rounded-full bg-live will-change-transform",
          active ? "animate-eq-2 h-full" : "h-2.5 opacity-55",
        )}
      />
      <span
        className={cn(
          "w-0.5 origin-bottom rounded-full bg-live will-change-transform",
          active ? "animate-eq-3 h-full" : "h-1 opacity-55",
        )}
      />
    </span>
  );
}
