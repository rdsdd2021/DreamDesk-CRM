"use client"

import { Info } from "lucide-react"
import { cn } from "cn"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface InfoTipProps {
  label?: string
  formula?: string
  description: string
  side?: "top" | "bottom" | "left" | "right"
  className?: string
}

export function InfoTip({
  label,
  formula,
  description,
  side = "top",
  className,
}: InfoTipProps) {
  return (
    <TooltipProvider delay={120}>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={label ? `${label} info` : "Calculation info"}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "inline-flex items-center justify-center rounded-full text-muted-foreground/70 hover:text-foreground focus:outline-none focus-visible:ring-1 focus-visible:ring-ring align-middle cursor-help transition-colors",
                className
              )}
            >
              <Info className="w-3 h-3" />
            </button>
          }
        />
        <TooltipContent
          side={side}
          className="max-w-[260px] flex-col items-start gap-1 py-2 px-2.5 text-left leading-snug"
        >
          {label && <div className="font-semibold text-[11px]">{label}</div>}
          {formula && (
            <div className="font-mono text-[10px] opacity-85 bg-background/15 px-1.5 py-0.5 rounded w-full">
              {formula}
            </div>
          )}
          <div className="text-[11px] opacity-95 font-normal">{description}</div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
