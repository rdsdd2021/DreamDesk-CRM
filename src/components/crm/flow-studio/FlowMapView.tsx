"use client";

import React, { useState } from "react";
import { Campaign } from "@/types/crm";
import {
  BEHAVIOR_META,
  FOLLOW_UP_PRESET_OPTIONS,
  FlowBlueprint,
} from "@/types/flow";
import {
  getFunnelColorClasses,
  getFunnelIcon,
} from "@/lib/utils/funnelTheme";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRight,
  Megaphone,
  Globe2,
  Clock,
  Trophy,
  CircleSlash,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { EditorSelection } from "./FlowEditorDrawer";

interface FlowMapViewProps {
  flow: FlowBlueprint;
  campaigns: Campaign[];
  onSelect: (sel: EditorSelection) => void;
}

export function FlowMapView({ flow, campaigns, onSelect }: FlowMapViewProps) {
  const [hoveredStageId, setHoveredStageId] = useState<string | null>(null);

  const stageIdxMap = new Map<string, number>();
  const stageMap = new Map(flow.stages.map((s) => [s.id, s]));
  flow.stages.forEach((s, idx) => stageIdxMap.set(s.id, idx));

  const linkedCampaigns = campaigns.filter((c) =>
    flow.campaign_ids.includes(c.id)
  );
  const globalOutcomes = flow.outcomes.filter((o) => !o.stage_id);

  const getFollowUpShort = (preset: string) =>
    FOLLOW_UP_PRESET_OPTIONS.find((p) => p.value === preset)?.shortLabel;

  return (
    <div className="rounded-2xl border border-border/80 bg-gradient-to-b from-muted/30 via-card to-muted/20 p-5 sm:p-6 space-y-6">
      {/* Row 1: Trigger Campaigns */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-5 border-b border-dashed border-border">
        <div className="flex items-center gap-2 shrink-0 sm:w-44">
          <span className="w-8 h-8 rounded-xl bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center">
            <Megaphone className="w-4 h-4" />
          </span>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Trigger
            </div>
            <div className="text-xs font-bold text-foreground">
              Campaigns
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1">
          {linkedCampaigns.length > 0 ? (
            linkedCampaigns.map((camp) => (
              <span
                key={camp.id}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border shadow-xs text-xs font-semibold text-foreground"
              >
                <span className="w-2 h-2 rounded-full bg-[var(--brand-orange)]" />
                {camp.name}
              </span>
            ))
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-dashed border-border text-xs font-medium text-muted-foreground">
              <Sparkles className="w-3.5 h-3.5 text-[var(--brand-orange)]" />
              {flow.is_default
                ? "Default fallback for all unassigned campaigns"
                : "No campaigns assigned yet"}
            </span>
          )}
        </div>
      </div>

      {/* Row 2: Visual Journey Pipeline */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Stage Journey &amp; Outcome Routing
          </span>
          <span className="text-[11px] text-muted-foreground">
            Click any stage or outcome to edit rules
          </span>
        </div>

        <div className="space-y-3">
          {flow.stages.map((stage, idx) => {
            const colors = getFunnelColorClasses(stage.color);
            const StageIcon = getFunnelIcon(stage.icon);
            const stageOutcomes = flow.outcomes.filter(
              (o) => o.stage_id === stage.id
            );
            const isHighlighted = hoveredStageId === stage.id;

            // Count incoming auto-advance transitions
            const incomingCount = flow.outcomes.filter(
              (o) => o.next_stage_id === stage.id
            ).length;

            return (
              <div
                key={stage.id}
                onMouseEnter={() => setHoveredStageId(stage.id)}
                onMouseLeave={() => setHoveredStageId(null)}
                className={cn(
                  "rounded-2xl border bg-card p-4 transition-all grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 items-start",
                  isHighlighted
                    ? "border-[var(--brand-orange)]/60 shadow-md ring-1 ring-[var(--brand-orange)]/15"
                    : "border-border/80"
                )}
              >
                {/* Left: Stage Node */}
                <button
                  type="button"
                  onClick={() => onSelect({ type: "stage", id: stage.id })}
                  className="text-left flex items-start gap-3 cursor-pointer group"
                >
                  <div
                    className={cn(
                      "w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 font-mono text-[11px] font-bold",
                      colors.iconBg
                    )}
                  >
                    <span>S{idx}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <StageIcon
                        className={cn("w-3.5 h-3.5 shrink-0", colors.iconText)}
                      />
                      <span className="text-sm font-bold text-foreground truncate group-hover:text-[var(--brand-orange)] transition-colors">
                        {stage.name}
                      </span>
                    </div>
                    {stage.subtitle && (
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                        {stage.subtitle}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {stage.is_won && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 h-4.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-0.5"
                        >
                          <Trophy className="w-2.5 h-2.5" /> Won
                        </Badge>
                      )}
                      {stage.is_terminal && !stage.is_won && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 h-4.5 border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 gap-0.5"
                        >
                          <CircleSlash className="w-2.5 h-2.5" /> Terminal
                        </Badge>
                      )}
                      {incomingCount > 0 && (
                        <span className="text-[10px] text-muted-foreground font-medium">
                          {incomingCount} incoming
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {/* Right: Outcome Branches & Auto-Advance Destinations */}
                <div className="flex flex-wrap gap-2 lg:pl-4 lg:border-l border-border/60">
                  {stageOutcomes.length > 0 ? (
                    stageOutcomes.map((oc) => {
                      const beh = BEHAVIOR_META[oc.behavior];
                      const nextStage = oc.next_stage_id
                        ? stageMap.get(oc.next_stage_id)
                        : null;
                      const nextIdx = oc.next_stage_id
                        ? stageIdxMap.get(oc.next_stage_id)
                        : undefined;
                      const timerLabel =
                        oc.follow_up_preset !== "none"
                          ? getFollowUpShort(oc.follow_up_preset)
                          : null;

                      return (
                        <button
                          key={oc.id}
                          type="button"
                          onClick={() =>
                            onSelect({ type: "outcome", id: oc.id })
                          }
                          className={cn(
                            "flex items-center gap-2 px-3 py-2 rounded-xl border text-left cursor-pointer transition-all hover:shadow-xs",
                            beh.bgClass,
                            beh.borderClass
                          )}
                        >
                          <span
                            className={cn(
                              "w-2 h-2 rounded-full shrink-0",
                              beh.dotClass
                            )}
                          />
                          <span className="text-xs font-semibold text-foreground whitespace-nowrap">
                            {oc.name}
                          </span>
                          <span className="font-mono text-[10px] font-bold text-muted-foreground">
                            {oc.score_delta > 0
                              ? `+${oc.score_delta}`
                              : oc.score_delta}
                          </span>
                          {timerLabel && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                              <Clock className="w-2.5 h-2.5" />
                              {timerLabel}
                            </span>
                          )}
                          <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                          {nextStage && nextIdx !== undefined ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-card border border-border text-[10px] font-bold text-foreground whitespace-nowrap">
                              <span className="font-mono text-[var(--brand-orange)]">
                                S{nextIdx}
                              </span>
                              <span>{nextStage.name}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-card/70 border border-dashed border-border text-[10px] font-medium text-muted-foreground whitespace-nowrap">
                              <RotateCcw className="w-2.5 h-2.5" />
                              Stay
                            </span>
                          )}
                        </button>
                      );
                    })
                  ) : (
                    <div className="text-xs text-muted-foreground py-2 italic">
                      {stage.is_terminal
                        ? "Journey ends at this stage."
                        : "No stage-specific outcomes configured (global outcomes still apply)."}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 3: Global Outcomes Loop */}
      <div className="pt-4 border-t border-dashed border-border">
        <div className="flex items-center gap-2 mb-3">
          <span className="w-7 h-7 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Globe2 className="w-4 h-4" />
          </span>
          <span className="text-xs font-bold text-foreground">
            Global Outcomes (Available at Every Stage)
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {globalOutcomes.length > 0 ? (
            globalOutcomes.map((oc) => {
              const beh = BEHAVIOR_META[oc.behavior];
              const nextStage = oc.next_stage_id
                ? stageMap.get(oc.next_stage_id)
                : null;
              const nextIdx = oc.next_stage_id
                ? stageIdxMap.get(oc.next_stage_id)
                : undefined;

              return (
                <button
                  key={oc.id}
                  type="button"
                  onClick={() => onSelect({ type: "outcome", id: oc.id })}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-full border cursor-pointer transition-all hover:shadow-xs",
                    beh.bgClass,
                    beh.borderClass
                  )}
                >
                  <span
                    className={cn("w-2 h-2 rounded-full shrink-0", beh.dotClass)}
                  />
                  <span className="text-xs font-semibold text-foreground">
                    {oc.name}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-muted-foreground">
                    {oc.score_delta > 0 ? `+${oc.score_delta}` : oc.score_delta}
                  </span>
                  <ArrowRight className="w-3 h-3 text-muted-foreground" />
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    {nextStage && nextIdx !== undefined
                      ? `S${nextIdx} ${nextStage.name}`
                      : "Stay"}
                  </span>
                </button>
              );
            })
          ) : (
            <span className="text-xs text-muted-foreground">
              No global outcomes configured.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
