"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, CheckCircle2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { LeadImpactPreview } from "@/components/crm/ChangeImpactWarningModal";

export interface CampaignDistributionCardProps {
  preview: LeadImpactPreview | null;
  targetCampaignName?: string;
  loading?: boolean;
  skipOtherCampaigns?: boolean;
  onToggleSkipOtherCampaigns?: (checked: boolean) => void;
}

const TOP_SEGMENT_COLORS = [
  "bg-amber-500",
  "bg-orange-400",
  "bg-rose-400",
] as const;

export function CampaignDistributionCard({
  preview,
  targetCampaignName,
  loading = false,
  skipOtherCampaigns = false,
  onToggleSkipOtherCampaigns,
}: CampaignDistributionCardProps) {
  const [expanded, setExpanded] = useState(false);

  if (loading && !preview) {
    return (
      <div className="h-14 rounded-lg bg-amber-500/5 border border-amber-500/15 px-3 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500 shrink-0" />
        <span>Analyzing campaign distribution...</span>
      </div>
    );
  }

  if (!preview) {
    return null;
  }

  if (preview.different_campaign_count === 0) {
    if (!onToggleSkipOtherCampaigns || preview.total_leads === 0) {
      return null;
    }

    return (
      <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 px-1 py-0.5">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>
          {preview.total_leads === 1
            ? "1 lead is unassigned or already in this campaign"
            : `All ${preview.total_leads.toLocaleString()} leads are unassigned or already in this campaign`}
        </span>
      </div>
    );
  }

  const readyCount = Math.max(
    0,
    preview.total_leads - preview.different_campaign_count
  );
  const totalForBar =
    preview.total_leads > 0
      ? preview.total_leads
      : preview.different_campaign_count;

  const top3 = preview.affected_campaigns.slice(0, 3);
  const remaining = preview.affected_campaigns.slice(3);
  const top3Sum = top3.reduce((sum, c) => sum + c.count, 0);
  const overflowCount = Math.max(0, preview.different_campaign_count - top3Sum);

  const otherCampaignCount =
    preview.other_campaigns_total_count || preview.affected_campaigns.length;
  const hasMore =
    preview.affected_campaigns.length > 3 ||
    (preview.other_campaigns_total_count ?? 0) > 3;
  const moreCount = Math.max(0, otherCampaignCount - 3);

  return (
    <div
      className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-2.5 py-2 space-y-1.5"
      data-target-campaign={targetCampaignName || undefined}
    >
      {/* Headline */}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
        <div className="font-medium text-foreground">
          <span>
            {preview.different_campaign_count.toLocaleString()}{" "}
            {preview.different_campaign_count === 1 ? "lead" : "leads"} in{" "}
            {otherCampaignCount} other{" "}
            {otherCampaignCount === 1 ? "campaign" : "campaigns"}
          </span>
          <span className="text-muted-foreground font-normal">
            {" "}
            · {readyCount.toLocaleString()} ready
          </span>
        </div>
        {loading && (
          <Loader2 className="w-3 h-3 animate-spin text-amber-500 shrink-0" />
        )}
      </div>

      {/* Proportional Segmented Bar */}
      <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-muted/50">
        {top3.map((camp, idx) => {
          if (camp.count <= 0 || totalForBar <= 0) return null;
          const pct = (camp.count / totalForBar) * 100;
          return (
            <div
              key={camp.id}
              className={`${TOP_SEGMENT_COLORS[idx]} h-full transition-all`}
              style={{ width: `${pct}%` }}
              title={`${camp.name}: ${camp.count.toLocaleString()}`}
            />
          );
        })}
        {overflowCount > 0 && totalForBar > 0 && (
          <div
            className="bg-slate-400/80 h-full transition-all"
            style={{ width: `${(overflowCount / totalForBar) * 100}%` }}
            title={`+${moreCount} other campaigns: ${overflowCount.toLocaleString()}`}
          />
        )}
        {readyCount > 0 && totalForBar > 0 && (
          <div
            className="bg-emerald-500/70 h-full transition-all"
            style={{ width: `${(readyCount / totalForBar) * 100}%` }}
            title={`Ready / unassigned: ${readyCount.toLocaleString()}`}
          />
        )}
      </div>

      {/* Top-3 Compact Pills + +N more expandable toggle */}
      {(top3.length > 0 || hasMore) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {top3.map((camp, idx) => (
            <span
              key={camp.id}
              className="inline-flex items-center gap-1.5 rounded-md bg-background/80 border border-border/60 px-2 py-0.5 text-[11px] font-medium text-foreground"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${TOP_SEGMENT_COLORS[idx]}`}
              />
              <span className="truncate max-w-[140px]">{camp.name}</span>
              <span className="text-muted-foreground">
                · {camp.count.toLocaleString()}
              </span>
            </span>
          ))}

          {hasMore && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md bg-muted/70 hover:bg-muted border border-border/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <span>
                +{moreCount} more ({overflowCount.toLocaleString()})
              </span>
              {expanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Expandable remaining campaigns list */}
      {expanded && remaining.length > 0 && (
        <div className="max-h-28 overflow-y-auto rounded-md border border-border/60 bg-background/60 p-1.5 space-y-1">
          {remaining.map((camp) => (
            <div
              key={camp.id}
              className="flex items-center justify-between gap-2 px-1.5 py-0.5 text-[11px] rounded hover:bg-muted/40"
            >
              <span className="truncate text-foreground">{camp.name}</span>
              <span className="text-muted-foreground tabular-nums shrink-0">
                {camp.count.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Dynamic Checkbox (BulkAssign inline view) */}
      {onToggleSkipOtherCampaigns && (
        <label className="flex items-start gap-2 pt-1 border-t border-amber-500/15 cursor-pointer select-none">
          <Checkbox
            checked={skipOtherCampaigns}
            onCheckedChange={(checked) =>
              onToggleSkipOtherCampaigns(Boolean(checked))
            }
            className="mt-0.5"
          />
          <span className="text-xs text-foreground leading-snug">
            Skip {preview.different_campaign_count.toLocaleString()}{" "}
            {preview.different_campaign_count === 1 ? "lead" : "leads"} in other
            campaigns (assign {readyCount.toLocaleString()} remaining)
          </span>
        </label>
      )}
    </div>
  );
}
