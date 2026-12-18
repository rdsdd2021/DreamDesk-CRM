"use client";

import React from "react";
import { AnalyticsReportData } from "@/types/crm";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatDuration } from "@/lib/utils/formatters";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PhoneOutgoing,
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
} from "lucide-react";
import { STATUS_COLORS, TABLE_GRID_CLASSES, StatusDotBadge } from "./analyticsShared";

export interface RecordsTabProps {
  activeNumbersCalled: AnalyticsReportData["numbersCalled"] | null;
  numbersLoading: boolean;
  loading: boolean;
  numbersSearch: string;
  onNumbersSearchChange: (value: string) => void;
  numbersDirection: "all" | "outbound" | "inbound" | "missed";
  onNumbersDirectionChange: (value: "all" | "outbound" | "inbound" | "missed") => void;
  numbersConnected: "all" | "connected" | "unconnected";
  onNumbersConnectedChange: (value: "all" | "connected" | "unconnected") => void;
  numbersSort: string;
  onNumbersSortChange: (value: string) => void;
  numbersPage: number;
  onNumbersPageChange: React.Dispatch<React.SetStateAction<number>>;
  numbersPageSize: number;
  onExportNumbersCSV: () => void;
  sampleLeads: AnalyticsReportData["sampleLeads"];
  onOpenLead?: (leadId: number) => void;
}

export function RecordsTab({
  activeNumbersCalled,
  numbersLoading,
  loading,
  numbersSearch,
  onNumbersSearchChange,
  numbersDirection,
  onNumbersDirectionChange,
  numbersConnected,
  onNumbersConnectedChange,
  numbersSort,
  onNumbersSortChange,
  numbersPage,
  onNumbersPageChange,
  numbersPageSize,
  onExportNumbersCSV,
  sampleLeads,
  onOpenLead,
}: RecordsTabProps) {
  return (
    <div key="records" className="space-y-4 animate-tab-in">
      {/* Numbers Called Drill-Down Table */}
      {activeNumbersCalled && (
        <Card className="py-0 gap-0 shadow-none border border-border overflow-hidden">
          <CardHeader className="p-3 bg-muted/20 border-b border-border space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <PhoneOutgoing className="w-4 h-4 text-muted-foreground" />
                  <span>Numbers Called Drill-Down</span>
                  <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                    {activeNumbersCalled.total.toLocaleString()} unique
                  </Badge>
                  {numbersLoading && (
                    <span className="w-3 h-3 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
                  )}
                </CardTitle>
                <CardDescription className="text-xs">
                  Per-phone-number call frequency, outcomes, talk time, and matched CRM lead details
                </CardDescription>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={onExportNumbersCSV}
                disabled={activeNumbersCalled.total === 0}
                className="h-7 rounded-md text-xs font-medium gap-1.5 border-border self-start sm:self-auto cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Export CSV</span>
              </Button>
            </div>

            {/* Drill-down Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={numbersSearch}
                  onChange={(e) => onNumbersSearchChange(e.target.value)}
                  placeholder="Search phone, lead name, or code..."
                  className="h-7 rounded-md pl-8 text-xs bg-background border-border"
                />
              </div>

              <select
                value={numbersDirection}
                onChange={(e) => {
                  onNumbersDirectionChange(e.target.value as "all" | "outbound" | "inbound" | "missed");
                  onNumbersPageChange(1);
                }}
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground cursor-pointer"
              >
                <option value="all">Direction: All</option>
                <option value="outbound">Outbound (Dialled)</option>
                <option value="inbound">Inbound</option>
                <option value="missed">Missed / Rejected</option>
              </select>

              <select
                value={numbersConnected}
                onChange={(e) => {
                  onNumbersConnectedChange(e.target.value as "all" | "connected" | "unconnected");
                  onNumbersPageChange(1);
                }}
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground cursor-pointer"
              >
                <option value="all">Connection: All</option>
                <option value="connected">Connected (&ge;5s)</option>
                <option value="unconnected">Unconnected (0–4s)</option>
              </select>

              <select
                value={numbersSort}
                onChange={(e) => {
                  onNumbersSortChange(e.target.value);
                  onNumbersPageChange(1);
                }}
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground cursor-pointer"
              >
                <option value="last_call">Sort: Most Recent Call</option>
                <option value="total_calls">Sort: Most Calls</option>
                <option value="duration">Sort: Longest Talk Time</option>
                <option value="connected">Sort: Most Connected</option>
              </select>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className={TABLE_GRID_CLASSES}>
                <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                  <tr>
                    <th className="py-2 px-3 font-medium">Number &amp; Lead</th>
                    <th className="py-2 px-3 font-medium">Callers</th>
                    <th className="py-2 px-2.5 text-right font-medium">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Calls
                        <InfoTip
                          label="Total Calls"
                          formula="Dialled + Inbound + Missed"
                          description="All synced calls on this phone number in the selected window."
                        />
                      </span>
                    </th>
                    <th className="py-2 px-2.5 text-right font-medium">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Dial / In / Miss
                        <InfoTip
                          label="Direction Breakdown"
                          description="Outbound dialled attempts, inbound answered calls, and missed or rejected calls."
                        />
                      </span>
                    </th>
                    <th className="py-2 px-2.5 text-right font-medium">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Conn / Short / 0s
                        <InfoTip
                          label="Connection Breakdown"
                          formula="Conn >=5s · Short Drop 1–4s · Unanswered 0s"
                          description="Calls split by >=5s connected, 1–4s short drops, and 0s unanswered rings."
                        />
                      </span>
                    </th>
                    <th className="py-2 px-2.5 text-right font-medium">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Duration (Avg)
                        <InfoTip
                          label="Talk Time & Ring"
                          description="Total talk duration for this number, with average call duration and ring time."
                        />
                      </span>
                    </th>
                    <th className="py-2 px-3 text-right font-medium">Last Call &amp; Disposition</th>
                  </tr>
                </thead>
                <tbody>
                  {activeNumbersCalled.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-muted-foreground text-xs">
                        No called numbers match the current filters.
                      </td>
                    </tr>
                  ) : (
                    activeNumbersCalled.rows.map((row) => (
                      <tr key={row.phoneDigits} className="hover:bg-muted/30 transition-colors">
                        <td className="py-1.5 px-3">
                          <div className="font-mono font-medium tabular-nums text-foreground">{row.displayNumber}</div>
                          {row.leadName ? (
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-foreground/90">{row.leadName}</span>
                              {row.leadCode && <span className="font-mono tabular-nums text-[10px]">({row.leadCode})</span>}
                              {row.leadStatus && (
                                <StatusDotBadge
                                  status={row.leadStatus}
                                  color={STATUS_COLORS[row.leadStatus] || "#94a3b8"}
                                />
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] italic text-amber-600 dark:text-amber-400">Unmatched number</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 max-w-[160px]">
                          <div className="truncate text-foreground/90" title={row.callerNames.join(", ")}>
                            {row.callerNames.length > 0 ? row.callerNames.join(", ") : "—"}
                          </div>
                          {row.campaignName && (
                            <div className="text-[11px] text-muted-foreground truncate">{row.campaignName}</div>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums">
                          {row.totalCalls}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-blue-600 dark:text-blue-400">{row.dialledCount}</span>
                          {" / "}
                          <span className="text-sky-600 dark:text-sky-400">{row.inboundCount}</span>
                          {" / "}
                          <span className="text-amber-600 dark:text-amber-400">{row.missedCount}</span>
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">{row.connectedCount}</span>
                          {" / "}
                          <span className="text-amber-600 dark:text-amber-400">{row.shortDropCount}</span>
                          {" / "}
                          <span className="text-muted-foreground">{row.unansweredCount}</span>
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-medium text-foreground">{formatDuration(row.totalDurationSec)}</div>
                          <div className="text-[11px] text-muted-foreground">avg {formatDuration(row.avgDurationSec)}</div>
                        </td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          <div className="font-mono tabular-nums text-[11px] text-foreground">
                            {row.lastCallAt} · {formatDuration(row.lastDurationSec)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {row.lastCallType}
                            {row.lastDisposition ? ` · ${row.lastDisposition}` : ""}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {(() => {
              const total = activeNumbersCalled.total;
              const page = activeNumbersCalled.page || numbersPage;
              const pageSize = activeNumbersCalled.pageSize || numbersPageSize;
              const totalPages = Math.max(1, Math.ceil(total / pageSize));
              const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
              const endIdx = Math.min(total, page * pageSize);

              return (
                <div className="px-3 py-2 border-t border-border bg-muted/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground tabular-nums">
                    Showing <strong className="text-foreground font-mono font-medium">{startIdx}-{endIdx}</strong> of{" "}
                    <strong className="text-foreground font-mono font-medium">{total.toLocaleString()}</strong> Total Unique Calls
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page <= 1 || loading || numbersLoading}
                      onClick={() => onNumbersPageChange((p) => Math.max(1, p - 1))}
                      className="h-7 rounded-md px-2.5 text-xs gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </Button>
                    <span className="px-2 font-mono tabular-nums text-[11px] text-muted-foreground">
                      Page {page} / {totalPages}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page >= totalPages || loading || numbersLoading}
                      onClick={() => onNumbersPageChange((p) => Math.min(totalPages, p + 1))}
                      className="h-7 rounded-md px-2.5 text-xs gap-1 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* MATCHING CRM LEADS */}
      <Card className="py-0 gap-0 shadow-none border border-border overflow-hidden">
        <CardHeader className="p-3 bg-muted/20 border-b border-border">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-muted-foreground" />
            <span>Matching CRM Leads</span>
            <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
              {sampleLeads?.length || 0}
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs">
            Sample of leads matching your active dashboard filters (click any lead to open)
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className={TABLE_GRID_CLASSES}>
              <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                <tr>
                  <th className="py-2 px-3 font-medium">Lead</th>
                  <th className="py-2 px-3 font-medium">Contact</th>
                  <th className="py-2 px-3 font-medium">Details &amp; Attribute</th>
                  <th className="py-2 px-3 text-right font-medium">Score</th>
                  <th className="py-2 px-3 font-medium">Stage</th>
                  <th className="py-2 px-3 font-medium">Assigned Counselor</th>
                  <th className="py-2 px-3 text-right font-medium">Date Added</th>
                </tr>
              </thead>
              <tbody>
                {(sampleLeads || []).map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => onOpenLead?.(lead.id)}
                    className={`hover:bg-muted/30 transition-colors ${onOpenLead ? "cursor-pointer" : ""}`}
                  >
                    <td className="py-1.5 px-3">
                      <div className="font-medium text-foreground">{lead.name}</div>
                      <div className="text-[10px] text-muted-foreground font-mono tabular-nums">{lead.lead_code}</div>
                    </td>
                    <td className="py-1.5 px-3 font-mono tabular-nums text-[11px] text-muted-foreground whitespace-nowrap">
                      {lead.phone}
                    </td>
                    <td className="py-1.5 px-3">
                      <div className="text-foreground truncate max-w-[180px]">{lead.school}</div>
                      <div className="text-[11px] text-muted-foreground">{lead.stream}</div>
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground whitespace-nowrap">
                      {lead.score} pts
                    </td>
                    <td className="py-1.5 px-3">
                      <StatusDotBadge
                        status={lead.status}
                        color={STATUS_COLORS[lead.status] || "#94a3b8"}
                      />
                    </td>
                    <td className="py-1.5 px-3 text-foreground font-medium">
                      {lead.assigned_user_name || (
                        <span className="text-amber-600 dark:text-amber-400 font-normal">Unassigned</span>
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[11px] text-muted-foreground whitespace-nowrap">
                      {lead.created_at}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
