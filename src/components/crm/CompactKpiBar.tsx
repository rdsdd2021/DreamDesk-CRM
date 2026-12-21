"use client";

import React, { useState, useEffect } from "react";
import { LeadSummaryStats, User } from "@/types/crm";
import {
  GraduationCap,
  Clock,
  CheckCircle2,
  PhoneCall,
  Users,
  ChevronDown,
  Sparkles,
  Filter,
  PhoneOff,
  Link2Off,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CompactKpiBarProps {
  summary: LeadSummaryStats;
  globalSummary: LeadSummaryStats;
  totalCount: number;
  users: User[];
  isRestrictedCounselor: boolean;
  onFilterStatus: (status: string) => void;
  onFilterUnassigned: () => void;
  onManageTeam?: () => void;
  onOpenCallSync?: () => void;
}

function formatCallDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec >= 3600) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `${h}h ${m}m`;
  }
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  }
  return `${sec}s`;
}

export function CompactKpiBar({
  summary,
  globalSummary,
  totalCount,
  users,
  isRestrictedCounselor,
  onFilterStatus,
  onFilterUnassigned,
  onManageTeam,
  onOpenCallSync,
}: CompactKpiBarProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [callKpis, setCallKpis] = useState({
    totalDurationSec: 0,
    uniqueNumbersDialed: 0,
    totalCalls: 0,
    unloggedCount: 0,
    unmatchedCount: 0,
  });

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/callsync/reconciliation", { signal: ctrl.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const ts = data.todayStats;
        setCallKpis({
          totalDurationSec: Number(ts?.totalDurationSec || 0),
          uniqueNumbersDialed: Number(ts?.uniqueNumbersDialed || 0),
          totalCalls: Number(ts?.totalCalls || 0),
          unloggedCount: Number(ts?.unloggedCount ?? (Array.isArray(data.unloggedCalls) ? data.unloggedCalls.length : 0)),
          unmatchedCount: Number(ts?.unmatchedCount ?? (Array.isArray(data.unmatchedCalls) ? data.unmatchedCalls.length : 0)),
        });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [summary.totalLeads, totalCount]);

  const totalDisplay = summary.totalLeads.toLocaleString();
  const globalTotalDisplay = (globalSummary.totalLeads || totalCount).toLocaleString();
  const wonCount =
    (summary.statusBreakdown["Converted"] || 0) +
    (summary.statusBreakdown["Won"] || 0) +
    (summary.statusBreakdown["Admitted"] || 0);
  const interestedAndWonCount = (summary.statusBreakdown["Interested"] || 0) + wonCount;
  const conversionPct =
    summary.totalLeads > 0
      ? ((interestedAndWonCount / summary.totalLeads) * 100).toFixed(1)
      : "0";
  const reachedCount =
    (summary.statusBreakdown["Contacted"] || 0) +
    (summary.statusBreakdown["Follow-up"] || 0) +
    interestedAndWonCount;
  const reachedPct =
    summary.totalLeads > 0 ? ((reachedCount / summary.totalLeads) * 100).toFixed(0) : "0";

  return (
    <div className="space-y-2.5">
      {/* Mobile Call-Centric 2x2 KPI Grid (< md) */}
      <div className="md:hidden grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-border bg-card px-3.5 py-2.5 flex flex-col justify-between">
          <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#F26B21] shrink-0" />
            <span className="truncate">Call Duration</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5">
            <span className="text-lg font-bold tracking-tight text-foreground tabular-nums">
              {formatCallDuration(callKpis.totalDurationSec)}
            </span>
            <span className="text-[10px] font-medium text-muted-foreground tabular-nums truncate">
              {callKpis.totalCalls} calls
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card px-3.5 py-2.5 flex flex-col justify-between">
          <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <PhoneCall className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Unique Dialed</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5">
            <span className="text-lg font-bold tracking-tight text-foreground tabular-nums">
              {callKpis.uniqueNumbersDialed.toLocaleString()}
            </span>
            <span className="text-[10px] font-medium text-muted-foreground truncate">
              Today
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenCallSync?.()}
          className="text-left rounded-2xl border border-border bg-card active:scale-[0.98] px-3.5 py-2.5 flex flex-col justify-between transition-transform"
        >
          <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <PhoneOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="truncate">Unlogged Calls</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5">
            <span className={cn(
              "text-lg font-bold tracking-tight tabular-nums",
              callKpis.unloggedCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground"
            )}>
              {callKpis.unloggedCount.toLocaleString()}
            </span>
            <span className="text-[10px] font-medium text-muted-foreground truncate">
              {callKpis.unloggedCount > 0 ? "Tap to log" : "All logged"}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenCallSync?.()}
          className="text-left rounded-2xl border border-border bg-card active:scale-[0.98] px-3.5 py-2.5 flex flex-col justify-between transition-transform"
        >
          <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Link2Off className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="truncate">Unmatched Logs</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5">
            <span className={cn(
              "text-lg font-bold tracking-tight tabular-nums",
              callKpis.unmatchedCount > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-foreground"
            )}>
              {callKpis.unmatchedCount.toLocaleString()}
            </span>
            <span className="text-[10px] font-medium text-muted-foreground truncate">
              {callKpis.unmatchedCount > 0 ? "Tap to link" : "All matched"}
            </span>
          </div>
        </button>
      </div>

      {/* Desktop 3-Card KPI Strip (md+) */}
      <div className="hidden md:block space-y-2.5">
      {/* Conceptzilla 3-Card KPI Strip with Inline SVG Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Card 1: Total / Filtered Leads */}
        <div className="rounded-2xl border border-border bg-card px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              {summary.isFiltered ? (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-orange)] shrink-0" />
              ) : (
                <GraduationCap className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              )}
              <span className="truncate">
                {summary.isFiltered ? "Matching Leads" : isRestrictedCounselor ? "My Leads" : "Total Leads"}
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold tracking-tight text-foreground tabular-nums">
                {totalDisplay}
              </span>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
                {summary.isFiltered ? `of ${globalTotalDisplay}` : `${reachedPct}% reached`}
              </span>
            </div>
          </div>
          <svg viewBox="0 0 88 30" className="w-20 h-7 shrink-0 hidden md:block" fill="none" aria-hidden="true">
            <polyline
              points="2,24 16,18 30,21 44,12 58,15 72,8 86,5"
              stroke="#F26B21"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Card 2: Unassigned / Pending Callbacks */}
        <button
          type="button"
          onClick={() =>
            isRestrictedCounselor ? onFilterStatus("Follow-up") : onFilterUnassigned()
          }
          className="text-left rounded-2xl border border-border bg-card hover:border-[var(--brand-orange)]/40 px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[var(--brand-orange)] shrink-0" />
              <span className="truncate">
                {isRestrictedCounselor ? "Callbacks Due" : "Unassigned Leads"}
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold tracking-tight text-foreground tabular-nums">
                {isRestrictedCounselor
                  ? (summary.statusBreakdown["Follow-up"] || 0).toLocaleString()
                  : summary.unassignedCount.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground truncate">
                Click to filter
              </span>
            </div>
          </div>
          <svg viewBox="0 0 88 30" className="w-20 h-7 shrink-0 hidden md:block" fill="none" aria-hidden="true">
            <polyline
              points="2,10 18,16 32,9 48,20 62,14 74,22 86,18"
              stroke="#F26B21"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {/* Card 3: Interested & Conversion + Details Toggle */}
        <div className="rounded-2xl border border-border bg-card px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">Interested &amp; Won</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold tracking-tight text-foreground tabular-nums">
                {interestedAndWonCount.toLocaleString()}
              </span>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {conversionPct}%
              </span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <svg viewBox="0 0 88 26" className="w-16 h-6 hidden md:block" fill="none" aria-hidden="true">
              <polyline
                points="2,20 18,17 34,19 50,11 66,13 86,4"
                stroke="#16A34A"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsExpanded(!isExpanded)}
              className="h-5 px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground gap-0.5 rounded-md cursor-pointer"
            >
              <span>{isExpanded ? "Hide" : "Details"}</span>
              <ChevronDown
                className={cn(
                  "w-3 h-3 transition-transform duration-200",
                  isExpanded && "rotate-180"
                )}
              />
            </Button>
          </div>
        </div>
      </div>

      {/* Expandable Visual Cards (Full 4-Card View) */}
      <div className="collapsible-grid rounded-2xl border border-border bg-card overflow-hidden" data-open={isExpanded}>
        <div className="min-h-0 overflow-hidden">
          <div className="p-3 bg-muted/20 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Card 1: Volume */}
          <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card shadow-none space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">
                {summary.isFiltered ? "Filtered Cohort" : isRestrictedCounselor ? "My Assigned Desk" : "Total Database"}
              </span>
              <GraduationCap className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
            <div className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
              {totalDisplay}
            </div>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {summary.isFiltered
                ? `${summary.totalLeads} of ${globalTotalDisplay} total`
                : isRestrictedCounselor
                ? "Assigned to you"
                : "All leads in CRM"}
            </div>
          </div>

          {/* Card 2: Outreach / Unallocated */}
          {isRestrictedCounselor ? (
            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card shadow-none space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">Pending Callbacks</span>
                <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </div>
              <div className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
                {(summary.statusBreakdown["Follow-up"] || 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                <span>Requires outreach</span>
                <button
                  onClick={() => onFilterStatus("Follow-up")}
                  className="text-foreground hover:underline font-medium cursor-pointer transition-transform duration-150 active:scale-[0.98]"
                >
                  Filter
                </button>
              </div>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card shadow-none space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">
                  {summary.isFiltered ? "Unallocated in Filter" : "Unallocated Pool"}
                </span>
                <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </div>
              <div className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
                {summary.unassignedCount.toLocaleString()}
              </div>
              <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                <span>Awaiting counselor</span>
                {summary.unassignedCount > 0 && (
                  <button
                    onClick={onFilterUnassigned}
                    className="text-foreground hover:underline font-medium cursor-pointer transition-transform duration-150 active:scale-[0.98]"
                  >
                    Filter Pool
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Card 3: High Intent / Conversion */}
          <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card shadow-none space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Interested & Won</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
            <div className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
              {interestedAndWonCount.toLocaleString()}
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center gap-1 tabular-nums">
              <span className="font-medium text-foreground">
                {conversionPct}%
              </span>
              <span>conversion pipeline</span>
            </div>
          </div>

          {/* Card 4: Outreach / Assigned */}
          <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card shadow-none space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">
                {isRestrictedCounselor ? "Outreach Progress" : summary.isFiltered ? "Assigned in Filter" : "Counselor Roster"}
              </span>
              {isRestrictedCounselor ? (
                <PhoneCall className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              ) : (
                <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              )}
            </div>
            <div className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
              {isRestrictedCounselor
                ? reachedCount.toLocaleString()
                : summary.isFiltered
                ? summary.assignedCount.toLocaleString()
                : `${users.length} Counselors`}
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center justify-between tabular-nums">
              <span>
                {isRestrictedCounselor
                  ? `${reachedPct}% reached`
                  : summary.isFiltered
                  ? `${summary.totalLeads > 0 ? ((summary.assignedCount / summary.totalLeads) * 100).toFixed(0) : 0}% assigned`
                  : `${(globalSummary.assignedCount || summary.assignedCount).toLocaleString()} assigned`}
              </span>
              {!isRestrictedCounselor && !summary.isFiltered && onManageTeam && (
                <button
                  onClick={onManageTeam}
                  className="text-foreground hover:underline font-medium cursor-pointer transition-transform duration-150 active:scale-[0.98]"
                >
                  Manage Team
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      </div>
      </div>
    </div>
  );
}
