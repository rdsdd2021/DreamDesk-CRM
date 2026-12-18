"use client";

import React, { useState } from "react";
import {
  HealthPillarConfig,
  HealthPillarId,
  Lead,
  LeadScoringPolicyConfig,
  ScoreBreakdown,
} from "@/types/crm";
import { cn } from "@/lib/utils";
import { StatusDotBadge, StatusDotTone } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
import {
  Activity,
  Award,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  PhoneCall,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";

interface LeadProfileHealthCardProps {
  score: number;
  breakdown?: ScoreBreakdown | null;
  config?: LeadScoringPolicyConfig | null;
  lead: Lead;
}

const DEFAULT_VISIBLE_PILLARS: HealthPillarConfig[] = [
  { id: "profile_fit", label: "Profile Baseline", enabled: true },
  { id: "outcomes", label: "Outcomes", enabled: true },
  { id: "engagement", label: "Engagement", enabled: true },
  { id: "reachability", label: "Reachability", enabled: true },
];

const clampScore = (val: number) => Math.max(0, Math.min(100, Math.round(val)));

export function LeadProfileHealthCard({
  score,
  breakdown,
  config,
  lead,
}: LeadProfileHealthCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [formulaExpanded, setFormulaExpanded] = useState(false);

  const displayScore = clampScore(
    Number.isFinite(score) ? score : breakdown?.final_score ?? lead.priority_score ?? 0
  );
  const threshold = Number(config?.high_intent_threshold ?? 75);

  const tier: {
    label: string;
    caption: string;
    statusTone: StatusDotTone;
    strokeClass: string;
  } =
    displayScore >= threshold
      ? {
          label: "Healthy",
          caption: "High-intent profile ready for conversion",
          statusTone: "positive",
          strokeClass: "stroke-emerald-600/75",
        }
      : displayScore >= 40
      ? {
          label: "Warming Up",
          caption: "Active signals — continue nurturing",
          statusTone: "warning",
          strokeClass: "stroke-foreground/80",
        }
      : {
          label: "Needs Attention",
          caption: "Low engagement or unanswered attempts",
          statusTone: "neutral",
          strokeClass: "stroke-foreground/65",
        };

  // Semi-circle SVG arc geometry
  const radius = 58;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - displayScore / 100);

  // Pillar 1: Profile Baseline (academic_part / academic_weight normalized 0-100)
  const academicWeight = Number(config?.academic_weight ?? 40);
  const profileFitScore = breakdown
    ? academicWeight > 0
      ? clampScore((breakdown.academic_part / academicWeight) * 100)
      : clampScore(breakdown.baseline_value ?? config?.default_baseline ?? 50)
    : clampScore(config?.default_baseline ?? 50);
  const profileFitSubtitle = breakdown?.baseline_source
    ? `${breakdown.baseline_source}: ${Math.round(breakdown.baseline_value)}%`
    : "Default profile baseline";

  // Pillar 2: Outcomes (disposition_part / disposition_weight normalized 0-100)
  const dispositionWeight = Number(config?.disposition_weight ?? 60);
  const outcomesScore = breakdown
    ? dispositionWeight > 0
      ? clampScore((breakdown.disposition_part / dispositionWeight) * 100)
      : 0
    : 0;
  const outcomesSubtitle =
    lead.disposition_name || lead.status || "No disposition yet";

  // Pillar 3: Engagement (call + talk + inbound + WA + VB points normalized 0-100)
  const actDetails = breakdown?.activity_details;
  const engagementPts = actDetails
    ? (actDetails.connected_pts || 0) +
      (actDetails.duration_pts || 0) +
      (actDetails.inbound_pts || 0) +
      (actDetails.whatsapp_pts || 0) +
      (actDetails.vb_answered_pts || 0) +
      (actDetails.vb_dtmf_pts || 0)
    : 0;
  const maxEngagementPts =
    Number(config?.max_connected_call_points ?? 16) +
    Number(config?.max_talk_duration_points ?? 14) +
    Number(config?.points_per_inbound_callback ?? 6) +
    Number(config?.points_per_whatsapp_reply ?? 5) +
    Number(config?.points_per_vb_answered ?? 3) +
    Number(config?.points_per_vb_dtmf ?? 8);
  const engagementScore =
    maxEngagementPts > 0
      ? clampScore((engagementPts / maxEngagementPts) * 100)
      : 0;
  const connectedCalls = actDetails?.connected_calls ?? 0;
  const waReplies = actDetails?.whatsapp_replies ?? 0;
  const vbAnswered = actDetails?.vb_answered ?? 0;
  const vbDtmfCount = actDetails?.vb_dtmf_count ?? 0;
  const vbCount = Math.max(vbAnswered, vbDtmfCount);
  const engagementSubtitle = `${connectedCalls} connected · ${waReplies} WA ${
    waReplies === 1 ? "reply" : "replies"
  }${vbCount > 0 ? ` · ${vbCount} VB` : ""}`;

  // Pillar 4: Reachability (100 - attempt_penalty - not_received_penalty)
  const attempts = breakdown?.attempt_count ?? lead.attempt_count ?? 0;
  const maxAttempts = breakdown?.max_attempts ?? 3;
  const attemptPenaltyPerTry = Number(config?.attempt_penalty ?? 5);
  const notReceivedPenaltyPerCall = Number(config?.penalty_per_not_received ?? 3);
  const attemptPenalty =
    breakdown?.attempt_penalty ?? attempts * attemptPenaltyPerTry;
  const notReceivedPenalty = actDetails?.not_received_penalty ?? 0;
  const totalCalls =
    (actDetails as { total_calls?: number } | undefined)?.total_calls ?? 0;
  const hasDialActivity =
    attempts > 0 ||
    totalCalls > 0 ||
    (actDetails?.connected_calls ?? 0) > 0 ||
    (actDetails?.not_received_calls ?? 0) > 0;
  const reachabilityScore = hasDialActivity
    ? clampScore(100 - attemptPenalty - notReceivedPenalty)
    : 0;
  const reachabilityDisplayValue = hasDialActivity ? undefined : "—";
  const reachabilitySubtitle = hasDialActivity
    ? `${attempts}/${maxAttempts} attempts`
    : `Untested · 0/${maxAttempts} attempts`;

  // Pillar 5: Custom Rules (breakdown.matched_rules / enabled rules)
  const enabledRules = (config?.rules ?? []).filter((r) => r.enabled);
  const maxRulePts = enabledRules.reduce(
    (sum, r) => sum + Math.max(0, Number(r.points) || 0),
    0
  );
  const matchedRules = breakdown?.matched_rules ?? [];
  const rulesPts =
    breakdown?.rules_part ??
    matchedRules.reduce((sum, r) => sum + (Number(r.points) || 0), 0);
  const customRulesScore =
    maxRulePts > 0
      ? clampScore((Math.max(0, rulesPts) / maxRulePts) * 100)
      : rulesPts > 0
      ? 100
      : 0;
  const customRulesSubtitle =
    matchedRules.length > 0
      ? `${matchedRules.length} matched (${rulesPts >= 0 ? `+${rulesPts}` : rulesPts} pts)`
      : enabledRules.length > 0
      ? "No rules matched"
      : "No active rules";

  const autoHideZeroWeight = config?.auto_hide_zero_weight !== false;

  const pillarMetrics: Record<
    HealthPillarId,
    {
      defaultLabel: string;
      value: number;
      displayValue?: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      hasWeight: boolean;
    }
  > = {
    profile_fit: {
      defaultLabel: "Profile Baseline",
      value: profileFitScore,
      subtitle: profileFitSubtitle,
      icon: UserCheck,
      hasWeight: academicWeight > 0,
    },
    outcomes: {
      defaultLabel: "Outcomes",
      value: outcomesScore,
      subtitle: outcomesSubtitle,
      icon: Award,
      hasWeight: dispositionWeight > 0,
    },
    engagement: {
      defaultLabel: "Engagement",
      value: engagementScore,
      subtitle: engagementSubtitle,
      icon: MessageSquare,
      hasWeight: maxEngagementPts > 0,
    },
    reachability: {
      defaultLabel: "Reachability",
      value: reachabilityScore,
      displayValue: reachabilityDisplayValue,
      subtitle: reachabilitySubtitle,
      icon: PhoneCall,
      hasWeight: attemptPenaltyPerTry > 0 || notReceivedPenaltyPerCall > 0,
    },
    custom_rules: {
      defaultLabel: "Custom Rules",
      value: customRulesScore,
      subtitle: customRulesSubtitle,
      icon: SlidersHorizontal,
      hasWeight: maxRulePts > 0 || matchedRules.length > 0,
    },
  };

  const configuredPillars =
    config?.health_pillars && config.health_pillars.length > 0
      ? config.health_pillars
      : DEFAULT_VISIBLE_PILLARS;

  const visiblePillars = configuredPillars
    .filter((p) => p.enabled)
    .filter((p) => {
      const metric = pillarMetrics[p.id];
      if (!metric) return false;
      if (autoHideZeroWeight && !metric.hasWeight) return false;
      return true;
    })
    .map((p) => {
      const metric = pillarMetrics[p.id];
      return {
        key: p.id,
        label: p.label?.trim() || metric.defaultLabel,
        value: metric.value,
        displayValue: metric.displayValue,
        subtitle: metric.subtitle,
        icon: metric.icon,
      };
    });

  const formulaSummary = `Profile Baseline (${academicWeight}%) + Outcomes (${dispositionWeight}%) + Engagement (up to +${maxEngagementPts} pts) + Rules - Reachability (-${attemptPenaltyPerTry}/attempt, -${notReceivedPenaltyPerCall}/missed)`;

  return (
    <div className="rounded-xl border border-border/80 bg-card px-3.5 py-2.5">
      {/* Compact Single-Row Summary Header */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-foreground">
            <Activity className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            Profile Health
          </span>
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {displayScore} / 100
          </span>
          <StatusDotBadge tone={tier.statusTone} className="shrink-0">
            {tier.label}
          </StatusDotBadge>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {expanded && (
            <InfoTip
              label="How it's calculated"
              formula={formulaSummary}
              description={`Composite 0–100 score combining Profile Baseline, Outcomes, Engagement, and Reachability. High-intent threshold: ${threshold}.`}
            />
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/30 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
          >
            <span>Details</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Details: Gauge + Pillar Grid + Formula Breakdown */}
      {expanded && (
        <div className="mt-3 pt-3 border-t border-border/60 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground truncate">
              {breakdown?.policy_source === "campaign"
                ? "Campaign scoring policy"
                : "Global scoring policy"}{" "}
              · Composite 0–100 intent index
            </p>
          </div>

          {/* Body: Left Gauge + Right Pillar Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-[156px_1fr] gap-4 items-center">
            {/* Left: SVG Semi-Circle Arc Gauge */}
            <div className="flex flex-col items-center justify-center rounded-lg border border-border/60 bg-muted/20 px-3 py-3">
              <div className="relative w-[136px] h-[80px] flex items-end justify-center">
                <svg
                  viewBox="0 0 140 82"
                  className="w-full h-full overflow-visible"
                  aria-label={`Profile Health Score ${displayScore} out of 100`}
                >
                  <path
                    d="M 12 72 A 58 58 0 0 1 128 72"
                    fill="none"
                    strokeWidth="10"
                    strokeLinecap="round"
                    className="stroke-muted"
                  />
                  <path
                    d="M 12 72 A 58 58 0 0 1 128 72"
                    fill="none"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={arcLength}
                    strokeDashoffset={dashOffset}
                    className={cn(
                      "transition-all duration-500 ease-out",
                      tier.strokeClass
                    )}
                  />
                </svg>
                <div className="absolute bottom-0.5 flex flex-col items-center leading-none">
                  <span className="text-2xl font-bold tabular-nums tracking-tight text-foreground">
                    {displayScore}
                  </span>
                  <span className="text-[10px] font-medium text-muted-foreground mt-0.5 tabular-nums">
                    / 100
                  </span>
                </div>
              </div>
              <p className="mt-2 text-center text-[11px] leading-snug text-muted-foreground">
                {tier.caption}
              </p>
            </div>

            {/* Right: Sub-Score Pillar Grid */}
            <div className="grid grid-cols-2 gap-2.5 min-w-0">
              {visiblePillars.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    className="rounded-lg border border-border/70 bg-background/60 px-2.5 py-2 space-y-1.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground min-w-0">
                        <Icon className="h-3 w-3 shrink-0 text-muted-foreground/80" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="text-xs font-semibold text-foreground tabular-nums shrink-0">
                        {item.displayValue ?? item.value}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-foreground/75 transition-all duration-500 ease-out"
                        style={{ width: `${item.value}%` }}
                      />
                    </div>
                    <p
                      className="text-[10px] text-muted-foreground truncate"
                      title={item.subtitle}
                    >
                      {item.subtitle}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Expandable Formula Strip */}
          <div className="pt-0.5 border-t border-border/60">
            <button
              type="button"
              onClick={() => setFormulaExpanded((v) => !v)}
              className="flex w-full items-center justify-between text-[11px] text-muted-foreground hover:text-foreground transition-colors py-1 cursor-pointer"
            >
              <span className="font-medium">How it&apos;s calculated</span>
              {formulaExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              )}
            </button>

            {formulaExpanded && (
              <div className="mt-1.5 rounded-lg border border-border/60 bg-muted/25 px-3 py-2 text-[11px] text-muted-foreground space-y-1.5">
                <div className="font-mono text-[10px] text-foreground/90 leading-relaxed">
                  {formulaSummary}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] tabular-nums">
                  <span>
                    Profile Baseline:{" "}
                    <strong className="text-foreground font-medium">
                      {breakdown ? breakdown.academic_part.toFixed(1) : "—"}
                    </strong>{" "}
                    / {academicWeight}
                  </span>
                  <span>
                    Outcomes:{" "}
                    <strong className="text-foreground font-medium">
                      {breakdown ? breakdown.disposition_part.toFixed(1) : "—"}
                    </strong>{" "}
                    / {dispositionWeight}
                  </span>
                  <span>
                    Engagement:{" "}
                    <strong className="text-foreground font-medium">
                      +{engagementPts}
                    </strong>{" "}
                    / {maxEngagementPts}
                  </span>
                  <span>
                    Reachability Penalty:{" "}
                    <strong className="text-foreground font-medium">
                      -{attemptPenalty + notReceivedPenalty}
                    </strong>
                  </span>
                  {(maxRulePts > 0 || matchedRules.length > 0) && (
                    <span>
                      Custom Rules:{" "}
                      <strong className="text-foreground font-medium">
                        {rulesPts >= 0 ? `+${rulesPts}` : rulesPts}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
