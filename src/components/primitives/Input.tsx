import type { InputHTMLAttributes, Ref } from "react";

import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
}

export function Input({ className, ref, ...props }: InputProps) {
  return (
    <input
      ref={ref}
      className={cn(
        "h-8 w-full rounded-md border border-border-subtle bg-bg-elevated px-3 text-body text-text-primary placeholder:text-text-muted transition-colors duration-fast ease-utilitarian hover:border-border-strong focus:border-border-strong focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
