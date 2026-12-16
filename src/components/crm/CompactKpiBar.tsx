"use client";

import React, { useState } from "react";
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
}: CompactKpiBarProps) {
  const [isExpanded, setIsExpanded] = useState(false);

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
    <div className="rounded-md border border-border bg-card shadow-none overflow-hidden">
      {/* Slim 1-Line KPI Ribbon */}
      <div className="flex items-center justify-between px-3 py-1.5 text-xs text-muted-foreground tabular-nums gap-2">
        {/* Left: Key Metrics in Clean Hairline Strip */}
        <div className="flex items-center gap-3 flex-wrap min-w-0 divide-x divide-border">
          {/* Metric 1: Total / Filtered */}
          <div className="flex items-center gap-1.5 pr-1">
            {summary.isFiltered ? (
              <span className="w-1.5 h-1.5 rounded-full bg-foreground shrink-0" />
            ) : (
              <GraduationCap className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            )}
            <span className="font-medium text-foreground tabular-nums">
              {totalDisplay}
            </span>
            <span className="text-muted-foreground">
              {summary.isFiltered ? (
                <>
                  <span className="hidden sm:inline">matching ({conversionPct}% of {globalTotalDisplay})</span>
                  <span className="sm:hidden">filtered</span>
                </>
              ) : (
                "leads"
              )}
            </span>
          </div>

          {/* Metric 2: Unallocated or Callbacks */}
          {isRestrictedCounselor ? (
            <button
              onClick={() => onFilterStatus("Follow-up")}
              className="flex items-center gap-1.5 pl-3 pr-1 hover:text-foreground transition-[color,transform] duration-150 active:scale-[0.98] cursor-pointer text-xs tabular-nums"
              title="Click to view urgent follow-ups"
            >
              <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
              <span className="font-medium text-foreground tabular-nums">
                {(summary.statusBreakdown["Follow-up"] || 0).toLocaleString()}
              </span>
              <span className="text-muted-foreground">callbacks</span>
            </button>
          ) : (
            <button
              onClick={onFilterUnassigned}
              className="flex items-center gap-1.5 pl-3 pr-1 hover:text-foreground transition-[color,transform] duration-150 active:scale-[0.98] cursor-pointer text-xs tabular-nums"
              title="Click to view unassigned leads"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60 shrink-0" />
              <span className="font-medium text-foreground tabular-nums">
                {summary.unassignedCount.toLocaleString()}
              </span>
              <span className="text-muted-foreground">unassigned</span>
            </button>
          )}

          {/* Metric 3: High Intent / Conversion */}
          <div className="hidden sm:flex items-center gap-1.5 pl-3 pr-1 text-xs tabular-nums">
            <CheckCircle2 className="w-3 h-3 text-muted-foreground shrink-0" />
            <span className="font-medium text-foreground tabular-nums">
              {interestedAndWonCount.toLocaleString()}
            </span>
            <span className="text-muted-foreground">
              interested ({conversionPct}%)
            </span>
          </div>

          {/* Metric 4: Outreach / Assigned */}
          <div className="hidden md:flex items-center gap-1.5 pl-3 text-muted-foreground text-xs tabular-nums">
            {isRestrictedCounselor ? (
              <>
                <PhoneCall className="w-3 h-3 text-muted-foreground shrink-0" />
                <span>
                  <span className="text-foreground font-medium tabular-nums">{reachedPct}%</span> reached
                </span>
              </>
            ) : (
              <>
                <Users className="w-3 h-3 text-muted-foreground shrink-0" />
                <span>
                  <span className="text-foreground font-medium tabular-nums">{users.length}</span> counselors (
                  {summary.assignedCount.toLocaleString()} assigned)
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: Expand/Collapse Toggle Button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsExpanded(!isExpanded)}
          className="h-6 px-2 text-xs font-medium text-muted-foreground hover:text-foreground shrink-0 gap-1 rounded-md cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.98]"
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

      {/* Expandable Visual Cards (Full 4-Card View) */}
      <div className="collapsible-grid" data-open={isExpanded}>
        <div className="min-h-0 overflow-hidden">
          <div className="p-3 border-t border-border bg-muted/20 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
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
  );
}
