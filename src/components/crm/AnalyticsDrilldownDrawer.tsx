"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Phone,
  Loader2,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  Clock,
  ArrowRight,
  Users,
  PhoneCall,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatDuration } from "@/lib/utils/formatters";

export interface AnalyticsDrilldownLeadRow {
  id: number;
  leadCode?: string | null;
  name?: string | null;
  phone?: string | null;
  status?: string | null;
  dispositionName?: string | null;
  callerName?: string | null;
  callsCount?: number | null;
  totalDurationSec?: number | null;
  lastTransition?: string | null;
  lastActivityAt?: string | null;
}

export interface AnalyticsDrilldownCallRow {
  id: number | string;
  callTimestamp?: string | null;
  callTimeIst?: string | null;
  dir?: string | null;
  contactNumber?: string | null;
  callerName?: string | null;
  durationSec?: number | null;
  ringSec?: number | null;
  leadId?: number | null;
  leadCode?: string | null;
  leadName?: string | null;
  verificationStatus?: string | null;
}

export interface AnalyticsDrilldownResponse {
  mode: "leads" | "calls";
  title: string;
  total: number;
  page: number;
  pageSize: number;
  summary?: {
    totalDurationSec: number;
    matchedCount: number;
    unmatchedCount: number;
  };
  rows: (AnalyticsDrilldownLeadRow | AnalyticsDrilldownCallRow)[];
}

export interface AnalyticsDrilldownDrawerProps {
  open: boolean;
  onClose: () => void;
  drilldownType: string | null;
  callerId?: string | null;
  dispositionId?: string | null;
  title?: string;
  filterParams: URLSearchParams | Record<string, string> | string;
  onOpenLead?: (leadId: number) => void;
}

function formatIstFallback(ts?: string | null): string {
  if (!ts) return "—";
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return ts;
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return ts;
  }
}

function getStatusBadgeClass(status?: string | null): string {
  switch ((status || "").toLowerCase()) {
    case "admitted":
    case "won":
    case "converted":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "interested":
    case "hot":
      return "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30";
    case "follow-up":
    case "followup":
    case "contacted":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
    case "lost":
    case "not interested":
    case "dropped":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
    default:
      return "bg-primary/10 text-primary border-primary/20";
  }
}

function getDirectionBadge(dir?: string | null) {
  const normalized = (dir || "").toLowerCase();
  if (normalized.includes("miss")) {
    return (
      <Badge variant="outline" className="gap-1 bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30">
        <PhoneMissed className="w-3 h-3" />
        Missed
      </Badge>
    );
  }
  if (normalized === "in" || normalized.includes("in")) {
    return (
      <Badge variant="outline" className="gap-1 bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30">
        <PhoneIncoming className="w-3 h-3" />
        Inbound
      </Badge>
    );
  }
  if (normalized === "out" || normalized.includes("out")) {
    return (
      <Badge variant="outline" className="gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
        <PhoneOutgoing className="w-3 h-3" />
        Outbound
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1">
      <Phone className="w-3 h-3" />
      {dir || "Unknown"}
    </Badge>
  );
}

function getVerificationBadge(status?: string | null) {
  const normalized = (status || "").toLowerCase();
  if (normalized === "verified" || normalized === "matched" || normalized === "true") {
    return (
      <Badge variant="outline" className="gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
        <ShieldCheck className="w-3 h-3" />
        Verified
      </Badge>
    );
  }
  if (normalized === "exempt") {
    return (
      <Badge variant="outline" className="gap-1 bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30">
        Exempt
      </Badge>
    );
  }
  if (normalized === "unlogged" || normalized === "unverified" || normalized === "mismatch") {
    return (
      <Badge variant="outline" className="gap-1 bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30">
        <ShieldAlert className="w-3 h-3" />
        {status}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      {status || "Pending"}
    </Badge>
  );
}

export function AnalyticsDrilldownDrawer({
  open,
  onClose,
  drilldownType,
  callerId,
  dispositionId,
  title,
  filterParams,
  onOpenLead,
}: AnalyticsDrilldownDrawerProps) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AnalyticsDrilldownResponse | null>(null);

  // Serialize filterParams deterministically so effect dependencies stay stable
  const baseFilterString = useMemo(() => {
    if (!filterParams) return "";
    if (filterParams instanceof URLSearchParams) {
      return filterParams.toString();
    }
    if (typeof filterParams === "string") {
      return filterParams.startsWith("?") ? filterParams.slice(1) : filterParams;
    }
    const params = new URLSearchParams();
    Object.entries(filterParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        params.set(k, String(v));
      }
    });
    return params.toString();
  }, [filterParams]);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Reset pagination & search when drilldown target changes or drawer closes
  useEffect(() => {
    if (!open) {
      setSearchInput("");
      setDebouncedSearch("");
      setPage(1);
      setError(null);
    } else {
      setPage(1);
    }
  }, [open, drilldownType, callerId, dispositionId]);

  // Reset to page 1 when search query changes
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, baseFilterString]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const fetchDrilldown = useCallback(
    async (signal?: AbortSignal) => {
      if (!open || !drilldownType) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams(baseFilterString);
        params.set("type", drilldownType);
        if (callerId) params.set("caller_id", callerId);
        else params.delete("caller_id");
        if (dispositionId) params.set("disposition_id", dispositionId);
        else params.delete("disposition_id");
        if (debouncedSearch) params.set("search", debouncedSearch);
        else params.delete("search");
        params.set("page", String(page));

        const res = await fetch(`/api/analytics/drilldown?${params.toString()}`, {
          signal,
        });
        if (!res.ok) {
          let errMsg = `Failed to load drilldown (${res.status})`;
          try {
            const errBody = await res.json();
            if (errBody?.error) errMsg = errBody.error;
          } catch {
            // ignore json parse failure
          }
          throw new Error(errMsg);
        }
        const json: AnalyticsDrilldownResponse = await res.json();
        setData(json);
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        setError(err?.message || "Failed to load drilldown records");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [open, drilldownType, callerId, dispositionId, baseFilterString, debouncedSearch, page]
  );

  useEffect(() => {
    if (!open || !drilldownType) return;
    const controller = new AbortController();
    fetchDrilldown(controller.signal);
    return () => controller.abort();
  }, [fetchDrilldown, open, drilldownType]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize || 25;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startItem = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(total, currentPage * pageSize);
  const mode = data?.mode || "leads";
  const resolvedTitle = title || data?.title || "Analytics Drilldown";

  const handleOpenLead = (leadId?: number | null) => {
    if (!leadId || !onOpenLead) return;
    onOpenLead(leadId);
    onClose();
  };

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={resolvedTitle}
        className="fixed inset-y-0 right-0 z-50 h-dvh max-h-dvh w-full max-w-4xl bg-card border-l border-border shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-250 ease-out"
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-border bg-muted/30 flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                {mode === "calls" ? (
                  <PhoneCall className="w-3.5 h-3.5" />
                ) : (
                  <Users className="w-3.5 h-3.5" />
                )}
                <span>{mode === "calls" ? "Call Audit Drilldown" : "Lead Drilldown"}</span>
              </div>
              <Badge variant="secondary" className="font-mono text-xs">
                {total.toLocaleString()} {mode === "calls" ? "calls" : "leads"}
              </Badge>
            </div>
            <h2 className="text-lg font-semibold text-foreground truncate">
              {resolvedTitle}
            </h2>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close drilldown drawer"
            className="shrink-0 transition-transform duration-150 active:scale-95"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Search & Filter Bar */}
        <div className="shrink-0 px-6 py-3 border-b border-border/70 bg-background/50 flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                mode === "calls"
                  ? "Search by phone, caller, or matched lead..."
                  : "Search by lead code, name, phone, or caller..."
              }
              className="pl-9 pr-8 h-9 text-sm"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors animate-in fade-in duration-150"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="text-xs text-muted-foreground hidden sm:flex items-center gap-1.5">
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
            <span>
              {total > 0 ? `Showing ${startItem}–${endItem} of ${total}` : "0 records"}
              {data?.summary && (
                <span className="ml-2 text-foreground font-mono font-medium">
                  · Total: {formatDuration(data.summary.totalDurationSec)}
                  {(data.summary.matchedCount > 0 || data.summary.unmatchedCount > 0) &&
                    ` (${data.summary.matchedCount} matched, ${data.summary.unmatchedCount} unmatched)`}
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 min-h-0 overflow-auto overscroll-contain">
          {error ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-3 animate-in fade-in duration-150">
              <div className="w-10 h-10 rounded-full bg-rose-500/10 flex items-center justify-center text-rose-500">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-medium text-foreground">Unable to load drilldown</p>
                <p className="text-xs text-muted-foreground">{error}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => fetchDrilldown()} className="transition-transform duration-150 active:scale-[0.98]">
                Retry
              </Button>
            </div>
          ) : loading && !data ? (
            <div className="h-full flex flex-col items-center justify-center p-12 gap-3 text-muted-foreground animate-in fade-in duration-150">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-sm">Loading drilldown records...</p>
            </div>
          ) : !data || data.rows.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-12 text-center gap-2 text-muted-foreground animate-in fade-in duration-150">
              <Search className="w-8 h-8 opacity-30" />
              <p className="text-sm font-medium text-foreground">No matching records found</p>
              <p className="text-xs">
                {debouncedSearch
                  ? "Try clearing or adjusting your search query."
                  : "No records matched this metric in the selected date/filter window."}
              </p>
            </div>
          ) : mode === "leads" ? (
            <table className="w-full text-sm border-collapse animate-in fade-in duration-150">
              <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Lead Code</th>
                  <th className="text-left font-medium px-4 py-2.5">Name &amp; Phone</th>
                  <th className="text-left font-medium px-4 py-2.5">Stage / Transition</th>
                  <th className="text-left font-medium px-4 py-2.5">Disposition</th>
                  <th className="text-left font-medium px-4 py-2.5">Caller</th>
                  <th className="text-right font-medium px-3 py-2.5">Calls</th>
                  <th className="text-right font-medium px-3 py-2.5">Talk Time</th>
                  <th className="text-right font-medium px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(data.rows as AnalyticsDrilldownLeadRow[]).map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-muted/40 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {row.leadCode || `#${row.id}`}
                    </td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <div className="font-medium text-foreground truncate max-w-[200px]">
                        {row.name || "Unnamed Lead"}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">
                        {row.phone || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge
                          variant="outline"
                          className={`text-[11px] ${getStatusBadgeClass(row.status)}`}
                        >
                          {row.status || "New"}
                        </Badge>
                        {row.lastTransition && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <ArrowRight className="w-3 h-3 shrink-0" />
                            {row.lastTransition}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground">
                      {row.dispositionName ? (
                        <Badge variant="secondary" className="font-normal">
                          {row.dispositionName}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground whitespace-nowrap">
                      {row.callerName || (
                        <span className="text-muted-foreground">Unassigned</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {row.callsCount ?? 0}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {formatDuration(row.totalDurationSec)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {onOpenLead && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs gap-1 transition-transform duration-150 active:scale-[0.98]"
                          onClick={() => handleOpenLead(row.id)}
                        >
                          Open in CRM
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm border-collapse animate-in fade-in duration-150">
              <thead className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Time (IST)</th>
                  <th className="text-left font-medium px-3 py-2.5">Direction</th>
                  <th className="text-left font-medium px-4 py-2.5">Number</th>
                  <th className="text-left font-medium px-4 py-2.5">Caller</th>
                  <th className="text-right font-medium px-3 py-2.5">Duration</th>
                  <th className="text-right font-medium px-3 py-2.5">Ring</th>
                  <th className="text-left font-medium px-4 py-2.5">Matched Lead</th>
                  <th className="text-left font-medium px-4 py-2.5">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(data.rows as AnalyticsDrilldownCallRow[]).map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-muted/40 transition-colors"
                  >
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap font-mono">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 opacity-60" />
                        {row.callTimeIst || formatIstFallback(row.callTimestamp)}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {getDirectionBadge(row.dir)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-foreground whitespace-nowrap">
                      {row.contactNumber || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground whitespace-nowrap">
                      {row.callerName || (
                        <span className="text-muted-foreground">Unknown</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {formatDuration(row.durationSec)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
                      {formatDuration(row.ringSec)}
                    </td>
                    <td className="px-4 py-3">
                      {row.leadId ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-foreground truncate max-w-[160px]">
                              {row.leadName || `Lead #${row.leadId}`}
                            </div>
                            {row.leadCode && (
                              <div className="text-[11px] font-mono text-muted-foreground">
                                {row.leadCode}
                              </div>
                            )}
                          </div>
                          {onOpenLead && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs gap-1 shrink-0 transition-transform duration-150 active:scale-[0.98]"
                              onClick={() => handleOpenLead(row.leadId)}
                            >
                              Open Lead
                              <ExternalLink className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          Unmatched
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {getVerificationBadge(row.verificationStatus)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        <div className="shrink-0 px-6 py-3 border-t border-border bg-muted/20 flex items-center justify-between gap-4">
          <div className="text-xs text-muted-foreground">
            Page <span className="font-medium text-foreground">{currentPage}</span> of{" "}
            <span className="font-medium text-foreground">{totalPages}</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs gap-1 transition-transform duration-150 active:scale-[0.98]"
              disabled={currentPage <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs gap-1 transition-transform duration-150 active:scale-[0.98]"
              disabled={currentPage >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </aside>
    </>,
    document.body
  );
}
