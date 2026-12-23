"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AnalyticsReportData, AnalyticsDrilldownType } from "@/types/crm";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatDuration } from "@/lib/utils/formatters";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  TrendingUp,
  PhoneCall,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Columns,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  AreaChart,
  Area,
  CartesianGrid,
} from "recharts";
import {
  RECHARTS_TOOLTIP_STYLE,
  RECHARTS_TOOLTIP_LABEL_STYLE,
  RECHARTS_TOOLTIP_ITEM_STYLE,
  RECHARTS_BAR_CURSOR,
  RECHARTS_TICK,
  TABLE_GRID_CLASSES,
  legendFormatter,
  DEFAULT_CARD_ORDER,
  AnalyticsLayoutPrefs,
} from "./analyticsShared";

const AUDIT_MATRIX_COLUMNS: {
  key: string;
  label: string;
  tipLabel: string;
  formula?: string;
  description: string;
}[] = [
  {
    key: "calls",
    label: "Calls",
    tipLabel: "Calls",
    formula: "Dialled + Inbound + Missed",
    description: "Total synced call log records attributed to this caller.",
  },
  {
    key: "dialled",
    label: "Dialled",
    tipLabel: "Dialled",
    description: "Outbound call attempts initiated from the caller's device.",
  },
  {
    key: "connected",
    label: "Connected ≥5s",
    tipLabel: "Connected (>=5s)",
    formula: "duration_sec >= 5",
    description: "Calls with at least 5 seconds of talk time (excludes short drops and 0s rings).",
  },
  {
    key: "uniqueNumbers",
    label: "Unique Clients",
    tipLabel: "Unique Clients",
    description: "Distinct phone numbers called or received by this caller.",
  },
  {
    key: "uniqueConnected",
    label: "Unique Conn.",
    tipLabel: "Unique Connected",
    formula: "Distinct numbers with >= 5s call",
    description: "Distinct phone numbers that reached at least one connected (>=5s) call.",
  },
  {
    key: "duration",
    label: "Total Duration",
    tipLabel: "Total Duration",
    description: "Cumulative talk time across all synced calls by this caller.",
  },
  {
    key: "avgRing",
    label: "Avg Ring",
    tipLabel: "Average Ring",
    formula: "Mean ring_sec across synced calls",
    description: "Average ring duration in seconds before answer, hangup, or timeout.",
  },
  {
    key: "missed",
    label: "Missed In",
    tipLabel: "Missed Inbound",
    description: "Incoming calls to this caller that were missed or rejected.",
  },
  {
    key: "leadsDialled",
    label: "Leads Dialled",
    tipLabel: "Leads Dialled",
    description: "Distinct CRM leads that this caller attempted to dial.",
  },
  {
    key: "verified",
    label: "Verified OK",
    tipLabel: "Verified OK",
    formula: "CRM disposition matched CallSync within 5m",
    description: "CRM call dispositions backed by a matching synced device call log.",
  },
  {
    key: "dispWithoutLog",
    label: "Disp w/o Log",
    tipLabel: "Disposition without Log",
    description: "CRM dispositions logged without a matching synced call within the 5-minute window.",
  },
  {
    key: "logWithoutDisp",
    label: "Log w/o Disp",
    tipLabel: "Log without Disposition",
    description: "Synced calls on CRM lead numbers that have no disposition recorded yet.",
  },
  {
    key: "mismatch",
    label: "Mismatch",
    tipLabel: "Outcome Mismatch",
    description: "CRM disposition outcome (e.g. Connected) conflicts with the synced call duration (e.g. 0s).",
  },
  {
    key: "unmatched",
    label: "Unmatched",
    tipLabel: "Unmatched Numbers",
    description: "Synced call logs whose phone number does not match any lead in the CRM.",
  },
];

const ALL_AUDIT_MATRIX_COL_KEYS = AUDIT_MATRIX_COLUMNS.map((c) => c.key);
const AUDIT_MATRIX_COLS_STORAGE_KEY = "dreamdesk_audit_matrix_cols";

export interface CallingAuditTabProps {
  layoutPrefs: AnalyticsLayoutPrefs;
  reportData: AnalyticsReportData | null;
  counselorCallTotals: {
    leadsDialled: number;
    dispWithoutLogCount: number;
  };
  callingTrendData: {
    date: string;
    total_calls: number;
    connected_calls: number;
    unreachable_calls: number;
    admitted_count: number;
    time_label?: string;
  }[];
  callingStats: {
    dials: number;
    connected: number;
    unreachable: number;
    rate: number;
  };
  openDrilldown: (
    drilldownType: AnalyticsDrilldownType,
    opts?: { callerId?: string | null; dispositionId?: string | null; title?: string }
  ) => void;
}

export function CallingAuditTab({
  layoutPrefs,
  reportData,
  counselorCallTotals,
  callingTrendData,
  callingStats,
  openDrilldown,
}: CallingAuditTabProps) {
  const [callSyncTrendMode, setCallSyncTrendMode] = useState<"volume" | "duration">("volume");
  const [auditSortKey, setAuditSortKey] = useState<string | null>(null);
  const [auditSortDir, setAuditSortDir] = useState<"asc" | "desc">("desc");
  const [visibleAuditCols, setVisibleAuditCols] = useState<string[]>(ALL_AUDIT_MATRIX_COL_KEYS);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(AUDIT_MATRIX_COLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setVisibleAuditCols(parsed.filter((k) => ALL_AUDIT_MATRIX_COL_KEYS.includes(k)));
        }
      }
    } catch {}
  }, []);

  const toggleAuditCol = useCallback((key: string) => {
    setVisibleAuditCols((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(AUDIT_MATRIX_COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const resetAuditCols = useCallback(() => {
    setVisibleAuditCols(ALL_AUDIT_MATRIX_COL_KEYS);
    try {
      localStorage.removeItem(AUDIT_MATRIX_COLS_STORAGE_KEY);
    } catch {}
  }, []);

  const toggleAuditSort = useCallback(
    (key: string) => {
      if (auditSortKey === key) {
        setAuditSortDir((d) => (d === "desc" ? "asc" : "desc"));
      } else {
        setAuditSortKey(key);
        setAuditSortDir(key === "name" ? "asc" : "desc");
      }
    },
    [auditSortKey]
  );

  return (
    <div key="calling" className="space-y-3.5 animate-tab-in">
      {(layoutPrefs.cardOrder.calling || DEFAULT_CARD_ORDER.calling).map((cardId) => {
        if (layoutPrefs.hiddenCards.includes(cardId)) return null;

        if (cardId === "calling_kpi_strip") {
          if (!reportData?.callSync) return null;
          return (
            <div key="calling_kpi_strip" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              <button
                type="button"
                onClick={() => openDrilldown("leads_dialled", { title: "Leads Dialled" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Leads Dialled</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {(reportData.callSync.leadsDialled ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {reportData.callSync.totalUniqueDialled.toLocaleString()} unique numbers
                </p>
              </button>

              <button
                type="button"
                onClick={() => openDrilldown("dialled_calls", { title: "All Dialled Calls" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Total Dialled</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {reportData.callSync.totalDialled.toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {reportData.callSync.totalCalls.toLocaleString()} total · {reportData.callSync.totalInbound.toLocaleString()} in
                </p>
              </button>

              <button
                type="button"
                onClick={() => openDrilldown("connected_calls", { title: "All Connected Calls (>=5s)" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Total Connected</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {reportData.callSync.connectedCalls.toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {reportData.callSync.uniqueConnectRate}% unique · {formatDuration(reportData.callSync.totalDurationSec)}
                </p>
              </button>

              <button
                type="button"
                onClick={() => openDrilldown("missed_inbound", { title: "All Missed Inbound Calls" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Missed Calls</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-rose-600 dark:text-rose-400 tabular-nums">
                  {(reportData.callSync.totalMissed + reportData.callSync.totalRejected).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {reportData.callSync.totalMissed.toLocaleString()} missed · {reportData.callSync.totalRejected.toLocaleString()} rej
                </p>
              </button>

              <button
                type="button"
                onClick={() => openDrilldown("log_without_disp", { title: "Unlogged Connected Calls" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Unlogged Connected</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
                  {reportData.callSync.unloggedConnectedCount.toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Connected without disposition
                </p>
              </button>

              <button
                type="button"
                onClick={() => openDrilldown("unmatched_calls", { title: "All Unmatched Call Logs" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Unmatched Calls</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
                  {reportData.callSync.unmatchedCallsCount.toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  No matching CRM lead
                </p>
              </button>

              <button
                type="button"
                onClick={() => openDrilldown("disp_without_log", { title: "Unverified Dispositions" })}
                className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
              >
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Unverified Disp.</span>
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
                </div>
                <div className="text-xl font-semibold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
                  {reportData.callSync.unverifiedDispositions.toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {reportData.callSync.verifiedDispositions.toLocaleString()} verified dials
                </p>
              </button>
            </div>
          );
        }

        if (cardId === "audit_matrix") {
          if (!reportData?.callSync) return null;
          return (
            <Card key="audit_matrix" className="py-0 gap-0 shadow-none border border-border overflow-hidden">
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold text-foreground">
                      Dialling vs. Call Log Audit Matrix (by Caller)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Click any metric cell to inspect matching CRM leads or synced call logs in the drill-down drawer
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="font-mono tabular-nums text-[11px] w-fit">
                      {reportData.callSync.uniqueConnectRate}% unique connect · {reportData.callSync.verifiedDispositions} verified
                    </Badge>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex items-center justify-center rounded-md text-xs font-medium h-7 px-2.5 gap-1.5 border border-input bg-background shadow-2xs hover:bg-accent hover:text-accent-foreground cursor-pointer">
                        <Columns className="w-3.5 h-3.5" />
                        <span>Columns</span>
                        {visibleAuditCols.length < ALL_AUDIT_MATRIX_COL_KEYS.length && (
                          <span className="rounded bg-muted px-1 py-0.5 text-[10px] tabular-nums leading-none">
                            {visibleAuditCols.length}/{ALL_AUDIT_MATRIX_COL_KEYS.length}
                          </span>
                        )}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel className="text-xs flex items-center justify-between">
                          <span>Customize Table Columns</span>
                          {visibleAuditCols.length < ALL_AUDIT_MATRIX_COL_KEYS.length && (
                            <button
                              type="button"
                              onClick={resetAuditCols}
                              className="text-[11px] font-normal text-primary hover:underline cursor-pointer"
                            >
                              Show All
                            </button>
                          )}
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <div className="max-h-64 overflow-y-auto">
                          {AUDIT_MATRIX_COLUMNS.map((col) => (
                            <DropdownMenuCheckboxItem
                              key={col.key}
                              checked={visibleAuditCols.includes(col.key)}
                              onCheckedChange={() => toggleAuditCol(col.key)}
                              className="text-xs"
                            >
                              {col.label}
                            </DropdownMenuCheckboxItem>
                          ))}
                        </div>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 text-left font-medium whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleAuditSort("name")}
                            className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                            title="Sort by Caller"
                          >
                            <span>Caller</span>
                            {auditSortKey === "name" ? (
                              auditSortDir === "asc" ? <ArrowUp className="w-3 h-3 text-foreground" /> : <ArrowDown className="w-3 h-3 text-foreground" />
                            ) : (
                              <ArrowUpDown className="w-3 h-3 opacity-40" />
                            )}
                          </button>
                        </th>
                        {AUDIT_MATRIX_COLUMNS.filter((col) => visibleAuditCols.includes(col.key)).map((col, idx, arr) => {
                          const isSorted = auditSortKey === col.key;
                          const isLast = idx === arr.length - 1;
                          return (
                            <th
                              key={col.key}
                              className={`py-2 ${isLast ? "px-3" : "px-2"} text-right font-medium whitespace-nowrap`}
                            >
                              <span className="inline-flex items-center gap-1 justify-end">
                                <button
                                  type="button"
                                  onClick={() => toggleAuditSort(col.key)}
                                  className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                                  title={`Sort by ${col.tipLabel}`}
                                >
                                  <span>{col.label}</span>
                                  {isSorted ? (
                                    auditSortDir === "asc" ? (
                                      <ArrowUp className="w-3 h-3 text-foreground shrink-0" />
                                    ) : (
                                      <ArrowDown className="w-3 h-3 text-foreground shrink-0" />
                                    )
                                  ) : (
                                    <ArrowUpDown className="w-3 h-3 opacity-40 shrink-0" />
                                  )}
                                </button>
                                <InfoTip
                                  label={col.tipLabel}
                                  formula={col.formula}
                                  description={col.description}
                                />
                              </span>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {[...(reportData.counselorBreakdown || [])]
                        .sort((a, b) => {
                          if (!auditSortKey) return 0;
                          const mult = auditSortDir === "asc" ? 1 : -1;
                          if (auditSortKey === "name") {
                            return mult * String(a.name || "").localeCompare(String(b.name || ""));
                          }
                          const getVal = (row: typeof a): number => {
                            switch (auditSortKey) {
                              case "calls":
                                return row.totalCalls ?? row.calls_in_period ?? 0;
                              case "dialled":
                                return row.totalDialled ?? 0;
                              case "connected":
                                return row.connectedCalls ?? row.connected_calls ?? 0;
                              case "uniqueNumbers":
                                return row.uniqueNumbers ?? 0;
                              case "uniqueConnected":
                                return row.uniqueConnected ?? 0;
                              case "duration":
                                return row.totalDurationSec ?? 0;
                              case "avgRing":
                                return row.avgRingSec ?? 0;
                              case "missed":
                                return row.totalMissed ?? 0;
                              case "leadsDialled":
                                return row.leadsDialled ?? 0;
                              case "verified":
                                return row.verifiedCount ?? 0;
                              case "dispWithoutLog":
                                return row.dispWithoutLogCount ?? 0;
                              case "logWithoutDisp":
                                return row.logWithoutDispCount ?? 0;
                              case "mismatch":
                                return row.mismatchCount ?? 0;
                              case "unmatched":
                                return row.unmatchedCallsCount ?? 0;
                              default:
                                return 0;
                            }
                          };
                          return mult * (getVal(a) - getVal(b));
                        })
                        .map((c) => {
                          const cTotal = c.totalCalls ?? c.calls_in_period ?? 0;
                          const cConn = c.connectedCalls ?? c.connected_calls ?? 0;
                          const dispNoLog = c.dispWithoutLogCount ?? 0;
                          const logNoDisp = c.logWithoutDispCount ?? 0;
                          const mismatch = c.mismatchCount ?? 0;
                          return (
                            <tr key={c.counselor_id} className="hover:bg-muted/30 transition-colors">
                              <td className="py-1.5 px-3 font-medium">
                                <div className="flex items-center gap-2">
                                  <div
                                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                                    style={{ backgroundColor: c.avatar_color }}
                                  >
                                    {c.name.charAt(0)}
                                  </div>
                                  <span className="text-foreground whitespace-nowrap">{c.name}</span>
                                </div>
                              </td>
                              {visibleAuditCols.includes("calls") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("all_calls", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — All Calls`,
                                      })
                                    }
                                    className="hover:underline font-semibold text-foreground cursor-pointer"
                                  >
                                    {cTotal.toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("dialled") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("dialled_calls", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Dialled Calls`,
                                      })
                                    }
                                    className="hover:underline text-blue-600 dark:text-blue-400 cursor-pointer"
                                  >
                                    {(c.totalDialled ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("connected") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("connected_calls", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Connected Calls (>=5s)`,
                                      })
                                    }
                                    className="hover:underline text-emerald-600 dark:text-emerald-400 font-medium cursor-pointer"
                                  >
                                    {cConn.toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("uniqueNumbers") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("unique_numbers", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Unique Clients`,
                                      })
                                    }
                                    className="hover:underline text-foreground cursor-pointer"
                                  >
                                    {(c.uniqueNumbers ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("uniqueConnected") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("unique_connected", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Unique Connected (>=5s)`,
                                      })
                                    }
                                    className="hover:underline text-emerald-600 dark:text-emerald-400 cursor-pointer"
                                  >
                                    {(c.uniqueConnected ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("duration") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("duration_calls", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Talk Duration Calls`,
                                      })
                                    }
                                    className="hover:underline text-foreground cursor-pointer"
                                  >
                                    {formatDuration(c.totalDurationSec)}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("avgRing") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("all_calls", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Call Ring Logs`,
                                      })
                                    }
                                    className="hover:underline text-muted-foreground cursor-pointer"
                                  >
                                    {c.avgRingSec ? formatDuration(c.avgRingSec) : "—"}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("missed") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("missed_inbound", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Missed Inbound`,
                                      })
                                    }
                                    className="hover:underline text-amber-600 dark:text-amber-400 cursor-pointer"
                                  >
                                    {(c.totalMissed ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("leadsDialled") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("leads_dialled", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Leads Dialled`,
                                      })
                                    }
                                    className="hover:underline text-foreground font-medium cursor-pointer"
                                  >
                                    {(c.leadsDialled ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("verified") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("verified_leads", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Verified Dispositions`,
                                      })
                                    }
                                    className="hover:underline text-emerald-600 dark:text-emerald-400 font-medium cursor-pointer"
                                  >
                                    {(c.verifiedCount ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("dispWithoutLog") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("disp_without_log", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Dispositions Without Log`,
                                      })
                                    }
                                    className={`hover:underline cursor-pointer ${
                                      dispNoLog > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-muted-foreground"
                                    }`}
                                  >
                                    {dispNoLog.toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("logWithoutDisp") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("log_without_disp", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Logs Without Disposition`,
                                      })
                                    }
                                    className={`hover:underline cursor-pointer ${
                                      logNoDisp > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-muted-foreground"
                                    }`}
                                  >
                                    {logNoDisp.toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("mismatch") && (
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("mismatch_dials", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Verification Mismatches`,
                                      })
                                    }
                                    className={`hover:underline cursor-pointer ${
                                      mismatch > 0 ? "text-rose-600 dark:text-rose-400 font-semibold" : "text-muted-foreground"
                                    }`}
                                  >
                                    {mismatch.toLocaleString()}
                                  </button>
                                </td>
                              )}
                              {visibleAuditCols.includes("unmatched") && (
                                <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDrilldown("unmatched_calls", {
                                        callerId: c.counselor_id,
                                        title: `${c.name} — Unmatched Calls`,
                                      })
                                    }
                                    className="hover:underline text-muted-foreground cursor-pointer"
                                  >
                                    {(c.unmatchedCallsCount ?? 0).toLocaleString()}
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                    </tbody>
                    <tfoot className="bg-muted/50 border-t border-border font-semibold text-foreground">
                      <tr>
                        <td className="py-2 px-3 text-xs font-medium">TOTAL</td>
                        {visibleAuditCols.includes("calls") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() => openDrilldown("all_calls", { title: "All Synced Calls" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.totalCalls.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("dialled") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("dialled_calls", { title: "All Dialled Calls" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.totalDialled.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("connected") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("connected_calls", { title: "All Connected Calls (>=5s)" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.connectedCalls.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("uniqueNumbers") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() => openDrilldown("unique_numbers", { title: "All Unique Clients" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.totalUniqueCalls.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("uniqueConnected") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("unique_connected", { title: "All Unique Connected (>=5s)" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.totalUniqueConnected.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("duration") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openDrilldown("duration_calls", { title: "All Talk Duration Calls" })}
                              className="hover:underline cursor-pointer"
                            >
                              {formatDuration(reportData.callSync.totalDurationSec)}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("avgRing") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                            <button
                              type="button"
                              onClick={() => openDrilldown("all_calls", { title: "All Calls — Ring Duration" })}
                              className="hover:underline cursor-pointer"
                            >
                              {formatDuration(reportData.callSync.avgRingSec)}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("missed") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("missed_inbound", { title: "All Missed Inbound Calls" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.totalMissed.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("leadsDialled") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() => openDrilldown("leads_dialled", { title: "All Leads Dialled" })}
                              className="hover:underline cursor-pointer"
                            >
                              {counselorCallTotals.leadsDialled.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("verified") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("verified_leads", { title: "All Verified Dispositions" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.verifiedDispositions.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("dispWithoutLog") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("disp_without_log", { title: "Dispositions Without Call Log" })}
                              className="hover:underline cursor-pointer"
                            >
                              {counselorCallTotals.dispWithoutLogCount.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("logWithoutDisp") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("log_without_disp", { title: "Call Logs Without Disposition" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.unloggedConnectedCount.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("mismatch") && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                            <button
                              type="button"
                              onClick={() => openDrilldown("mismatch_dials", { title: "All Verification Mismatches" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.mismatchCount.toLocaleString()}
                            </button>
                          </td>
                        )}
                        {visibleAuditCols.includes("unmatched") && (
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-muted-foreground">
                            <button
                              type="button"
                              onClick={() => openDrilldown("unmatched_calls", { title: "All Unmatched Call Logs" })}
                              className="hover:underline cursor-pointer"
                            >
                              {reportData.callSync.unmatchedCallsCount.toLocaleString()}
                            </button>
                          </td>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "call_sync_trend") {
          if (!reportData?.callSyncTrend || reportData.callSyncTrend.length === 0) return null;
          return (
            <Card key="call_sync_trend" size="sm" className="shadow-none border border-border">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-muted-foreground" />
                      <span>Call Sync Trend ({callSyncTrendMode === "volume" ? "Call Volume" : "Talk Duration"})</span>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Synced phone activity across IST hours or dates
                    </CardDescription>
                  </div>
                  <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setCallSyncTrendMode("volume")}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        callSyncTrendMode === "volume"
                          ? "bg-card text-foreground border border-border"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      Volume
                    </button>
                    <button
                      type="button"
                      onClick={() => setCallSyncTrendMode("duration")}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        callSyncTrendMode === "duration"
                          ? "bg-card text-foreground border border-border"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      Talk Duration
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    {callSyncTrendMode === "volume" ? (
                      <AreaChart data={reportData.callSyncTrend} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                        <defs>
                          <linearGradient id="csDialledGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#2f66e8" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#2f66e8" stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="csConnectedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="csInboundGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#4daee8" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#4daee8" stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="csMissedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={RECHARTS_TICK} stroke="var(--border)" />
                        <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload || !payload.length) return null;
                            const p = payload[0]?.payload;
                            return (
                              <div className="bg-popover/95 backdrop-blur-md border border-border p-3 rounded-lg shadow-lg text-xs space-y-1 min-w-[190px]">
                                <div className="font-semibold text-foreground border-b border-border pb-1">
                                  {label}
                                </div>
                                <div className="flex justify-between text-blue-600 dark:text-blue-400">
                                  <span>Dialled:</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.dialled}</span>
                                </div>
                                <div className="flex justify-between text-sky-600 dark:text-sky-400">
                                  <span>Inbound:</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.inbound}</span>
                                </div>
                                <div className="flex justify-between text-amber-600 dark:text-amber-400">
                                  <span>Missed / Rejected:</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.missed}</span>
                                </div>
                                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                  <span>Connected (&ge;5s):</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.connected}</span>
                                </div>
                                <div className="flex justify-between text-muted-foreground pt-1 border-t border-border">
                                  <span>Talk Duration:</span>
                                  <span className="font-mono font-semibold tabular-nums text-foreground">{formatDuration(p.durationSec)}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend verticalAlign="bottom" iconType="circle" formatter={legendFormatter} wrapperStyle={{ fontSize: "11px" }} />
                        <Area type="monotone" dataKey="dialled" name="Dialled" stroke="#2f66e8" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csDialledGrad)" animationDuration={450} />
                        <Area type="monotone" dataKey="inbound" name="Inbound" stroke="#4daee8" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csInboundGrad)" animationDuration={450} />
                        <Area type="monotone" dataKey="missed" name="Missed/Rejected" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csMissedGrad)" animationDuration={450} />
                        <Area type="monotone" dataKey="connected" name="Connected" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csConnectedGrad)" animationDuration={450} />
                      </AreaChart>
                    ) : (
                      <BarChart data={reportData.callSyncTrend} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={RECHARTS_TICK} stroke="var(--border)" />
                        <YAxis tick={RECHARTS_TICK} stroke="var(--border)" tickFormatter={(v) => formatDuration(Number(v))} />
                        <Tooltip
                          cursor={RECHARTS_BAR_CURSOR}
                          formatter={(val: any) => [formatDuration(Number(val)), "Talk Duration"]}
                          contentStyle={RECHARTS_TOOLTIP_STYLE}
                          labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                          itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                        />
                        <Bar dataKey="durationSec" name="Talk Duration" fill="#4daee8" radius={[4, 4, 0, 0]} animationDuration={450} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "calling_velocity") {
          if (callingTrendData.length === 0) return null;
          return (
            <Card key="calling_velocity" size="sm" className="shadow-none border border-border">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <PhoneCall className="w-4 h-4 text-muted-foreground" />
                      <span>Daily Calling &amp; Outreach Velocity Trend</span>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Operational outreach output: Total dials, answered conversations, and unreachable attempts over time
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-xs font-medium gap-1.5 py-0.5 px-2 bg-muted/30 border-border">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2f66e8]" />
                      <span className="text-muted-foreground">Total Dials:</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">{callingStats.dials.toLocaleString()}</span>
                    </Badge>

                    <Badge variant="outline" className="text-xs font-medium gap-1.5 py-0.5 px-2 bg-muted/30 border-border">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span className="text-muted-foreground">Connected:</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">{callingStats.connected.toLocaleString()} ({callingStats.rate}%)</span>
                    </Badge>

                    <Badge variant="outline" className="text-xs font-medium gap-1.5 py-0.5 px-2 bg-muted/30 border-border">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      <span className="text-muted-foreground">Unreachable:</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">{callingStats.unreachable.toLocaleString()}</span>
                    </Badge>

                    <Badge variant="secondary" className="font-mono tabular-nums text-xs">
                      {callingTrendData.length} {callingTrendData[0]?.time_label ? "Hour Slots" : callingTrendData.length === 1 ? "Day" : "Days"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={callingTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                      <defs>
                        <linearGradient id="connectedGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                        <linearGradient id="unreachableGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                        </linearGradient>
                        <linearGradient id="totalCallsGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2f66e8" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#2f66e8" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="date"
                        tick={RECHARTS_TICK}
                        stroke="var(--border)"
                        tickFormatter={(val: string) => {
                          if (val && val.length === 10 && val.includes("-")) {
                            try {
                              const parts = val.split("-");
                              const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                              return d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
                            } catch {
                              return val;
                            }
                          }
                          return val;
                        }}
                      />
                      <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (!active || !payload || !payload.length) return null;
                          const item = payload[0]?.payload;
                          const total = item?.total_calls ?? item?.calls ?? 0;
                          const connected = item?.connected_calls ?? item?.connected ?? 0;
                          const unreachable = item?.unreachable_calls ?? item?.unreachable ?? 0;
                          const rate = total > 0 ? Math.round((connected / total) * 100) : 0;
                          let formattedLabel = String(label);
                          if (formattedLabel.length === 10 && formattedLabel.includes("-")) {
                            const parts = formattedLabel.split("-");
                            const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                            formattedLabel = d.toLocaleDateString("en-IN", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
                          } else if (item?.time_label) {
                            formattedLabel = `Time Slot: ${item.time_label}`;
                          }

                          return (
                            <div className="bg-popover/95 backdrop-blur-md border border-border p-3 rounded-lg shadow-lg text-xs space-y-1.5 min-w-[200px]">
                              <div className="font-semibold text-foreground border-b border-border pb-1.5 flex items-center justify-between gap-2">
                                <span>{formattedLabel}</span>
                                <Badge variant="outline" className="text-[10px] font-mono tabular-nums px-1.5 py-0 border-border text-foreground">
                                  {rate}% Connected
                                </Badge>
                              </div>
                              <div className="flex items-center justify-between text-muted-foreground pt-0.5">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#2f66e8]" />
                                  Total Calls Dialed:
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-foreground">{Number(total).toLocaleString()}</span>
                              </div>
                              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Connected Calls:
                                </span>
                                <span className="font-mono font-semibold tabular-nums">{Number(connected).toLocaleString()}</span>
                              </div>
                              <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                  Unreachable Attempts:
                                </span>
                                <span className="font-mono font-semibold tabular-nums">{Number(unreachable).toLocaleString()}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Area type="monotone" dataKey="unreachable_calls" name="Unreachable Attempts" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3.5 }} activeDot={{ r: 5 }} fillOpacity={1} fill="url(#unreachableGrad)" animationDuration={450} />
                      <Area type="monotone" dataKey="connected_calls" name="Connected Calls" stroke="#10b981" strokeWidth={2} dot={{ r: 3.5 }} activeDot={{ r: 5 }} fillOpacity={1} fill="url(#connectedGrad)" animationDuration={450} />
                      <Area type="monotone" dataKey="total_calls" name="Total Dials" stroke="#2f66e8" strokeWidth={2} dot={{ r: 3.5 }} activeDot={{ r: 5 }} fillOpacity={1} fill="url(#totalCallsGrad)" animationDuration={450} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "disposition_breakdown") {
          if (!reportData?.dispositionBreakdown || reportData.dispositionBreakdown.length === 0) return null;
          return (
            <Card key="disposition_breakdown" className="py-0 gap-0 shadow-none border border-border overflow-hidden">
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground">
                  Leads Dialled by Disposition (with Callers)
                </CardTitle>
                <CardDescription className="text-xs">
                  Click any disposition row to inspect dialled leads in the drill-down drawer
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 font-medium">Disposition</th>
                        <th className="py-2 px-2.5 font-medium">Callers</th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Leads Dialled
                            <InfoTip
                              label="Leads Dialled"
                              description="Distinct leads with this disposition that were dialled in the selected window."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Total Dials
                            <InfoTip
                              label="Total Dials"
                              description="Total outbound call attempts across leads with this disposition."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Connected (&ge;5s)
                            <InfoTip
                              label="Connected (>=5s)"
                              formula="duration_sec >= 5"
                              description="Synced calls lasting at least 5 seconds for leads in this disposition."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Talk Duration
                            <InfoTip
                              label="Talk Duration"
                              description="Total synced talk time across calls for leads in this disposition."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Won
                            <InfoTip
                              label="Won Leads"
                              description="Number of dialled leads in this disposition that converted to Won / Admitted."
                            />
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.dispositionBreakdown.map((d) => (
                        <tr
                          key={d.id || d.name}
                          onClick={() =>
                            openDrilldown("disposition_dialled", {
                              dispositionId: d.id || d.name,
                              title: `${d.fullName || d.name} — Leads Dialled`,
                            })
                          }
                          className="hover:bg-muted/40 transition-colors cursor-pointer"
                        >
                          <td className="py-1.5 px-3 font-medium">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: d.color || "#64748b" }}
                              />
                              <span className="text-foreground whitespace-nowrap">{d.fullName || d.name}</span>
                              {d.category && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-normal text-muted-foreground">
                                  {d.category}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5">
                            <div className="flex flex-wrap gap-1">
                              {(d.callers || []).length > 0 ? (
                                d.callers!.map((c) => (
                                  <span
                                    key={c.name}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground"
                                  >
                                    {c.name}
                                    <span className="font-mono text-muted-foreground">({c.count})</span>
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums text-foreground">
                            {(d.leadsDialled ?? d.count).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                            {(d.totalDials ?? 0).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {(d.connectedCalls ?? 0).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatDuration(d.totalDurationSec ?? 0)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {(d.wonCount ?? 0).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          );
        }

        return null;
      })}
    </div>
  );
}
