import { m } from "motion/react";
import type { ReactNode } from "react";

import { Tooltip } from "@/components/primitives/Tooltip";
import { cn } from "@/lib/cn";
import { SPRING_INDICATOR } from "@/lib/motion";

export function SidebarNavItem({
  icon,
  label,
  trailing,
  collapsed,
  active,
  disabled,
  indicatorScope = "desktop",
  onClick,
}: {
  icon: ReactNode;
  label: string;
  trailing?: ReactNode;
  collapsed: boolean;
  active: boolean;
  disabled?: boolean;
  indicatorScope?: string;
  onClick: () => void;
}) {
  const button = (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      tabIndex={disabled ? -1 : undefined}
      className={cn(
        "relative flex h-9 w-full cursor-pointer items-center rounded-md px-0 text-body transition-[color,transform] duration-fast ease-utilitarian active:scale-[0.985]",
        active
          ? "font-medium text-text-primary"
          : "text-text-secondary hover:bg-bg-hover/75 hover:text-text-primary",
      )}
    >
      {active ? (
        <m.span
          layoutId={`sidebar-active-pill-${indicatorScope}`}
          transition={SPRING_INDICATOR}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-md bg-bg-active/90"
        />
      ) : null}
      {/* Constant 48px icon slot centers mathematically inside w-16 (px-2) with zero horizontal snap */}
      <span className="relative z-10 flex h-8 w-12 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span
        aria-hidden={collapsed}
        className={cn(
          "relative z-10 flex min-w-0 flex-1 items-center justify-between gap-2 overflow-hidden whitespace-nowrap pr-2.5 transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          collapsed
            ? "pointer-events-none -translate-x-1.5 opacity-0"
            : "translate-x-0 opacity-100",
        )}
      >
        <span className="truncate">{label}</span>
        {trailing ? <span className="shrink-0">{trailing}</span> : null}
      </span>
    </button>
  );

  return collapsed && !disabled ? (
    <Tooltip label={label} side="right">
      {button}
    </Tooltip>
  ) : (
    button
  );
}
