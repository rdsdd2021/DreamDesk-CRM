import * as React from "react";
import { cn } from "cn";

export type StatusDotTone = "positive" | "warning" | "info" | "danger" | "neutral";

const DOT_TONES: Record<StatusDotTone, string> = {
  positive: "bg-emerald-500",
  warning: "bg-amber-500",
  info: "bg-blue-500",
  danger: "bg-rose-500",
  neutral: "bg-slate-400 dark:bg-slate-500",
};

interface StatusDotBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: StatusDotTone;
  dotClassName?: string;
}

export function StatusDotBadge({
  tone = "neutral",
  dotClassName,
  className,
  children,
  ...props
}: StatusDotBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-foreground whitespace-nowrap",
        className
      )}
      {...props}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOT_TONES[tone], dotClassName)} />
      {children}
    </span>
  );
}
