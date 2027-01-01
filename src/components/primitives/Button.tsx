import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 font-medium transition-[color,background-color,border-color,opacity,transform] duration-fast ease-utilitarian cursor-pointer select-none active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg rounded-md hover:bg-text-primary/90",
        secondary:
          "bg-bg-elevated text-text-primary border border-border-subtle rounded-md hover:bg-bg-hover hover:border-border-strong",
        ghost: "text-text-secondary rounded-md hover:bg-bg-hover hover:text-text-primary",
        danger:
          "bg-bg-elevated text-danger border border-border-subtle rounded-md hover:bg-danger/10 hover:border-danger/40",
        pill: "rounded-full border border-border-subtle bg-bg-surface text-text-secondary hover:bg-bg-hover hover:text-text-primary data-[active=true]:bg-accent data-[active=true]:text-accent-fg data-[active=true]:border-accent",
      },
      size: {
        sm: "h-7 px-2.5 text-meta",
        md: "h-8 px-3.5 text-body",
        icon: "h-8 w-8 p-0 text-body",
        iconSm: "h-7 w-7 p-0 text-meta",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  active?: boolean;
}

export function Button({
  className,
  variant,
  size,
  active,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-active={active ? "true" : undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
