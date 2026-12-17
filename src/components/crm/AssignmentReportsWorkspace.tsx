"use client";

import React, { useEffect, useState, useCallback } from "react";
import { AssignmentBatchSummary, AssignmentReportStageColumn, User } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Search,
  RefreshCw,
  Printer,
  Download,
  Filter,
  Users,
  UserPlus,
  CheckCircle2,
  Loader2,
  Layers,
  ChevronDown,
  ChevronRight,
  AlertCircle,
} from "lucide-react";

export function AssignmentReportsWorkspace() {
  const [batches, setBatches] = useState<AssignmentBatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | "auto" | "single" | "quota">("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Add Agents modal state
  const [addAgentsBatch, setAddAgentsBatch] = useState<AssignmentBatchSummary | null>(null);
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [addSource, setAddSource] = useState<"unassigned" | "rebalance_undialled">("unassigned");
  const [fromUserIds, setFromUserIds] = useState<string[]>([]);
  const [addMode, setAddMode] = useState<"auto" | "quota">("auto");
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [agentQuotas, setAgentQuotas] = useState<Record<string, number>>({});
  const [totalToAssign, setTotalToAssign] = useState<string>("");
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/assignments/report");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load assignment reports");
      const loaded: AssignmentBatchSummary[] = data.batches || [];
      setBatches(loaded);
      if (loaded.length > 0) {
        setExpandedIds((prev) =>
          Object.keys(prev).length === 0 ? { [loaded[0].id]: true } : prev
        );
      }
    } catch (err: any) {
      setError(err.message || "Failed to load assignment reports");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const openAddAgentsModal = async (batch: AssignmentBatchSummary) => {
    setAddAgentsBatch(batch);
    setAddSource(batch.remaining_unassigned_in_filter > 0 ? "unassigned" : "rebalance_undialled");
    setFromUserIds([]);
    setAddMode("auto");
    setAgentQuotas({});
    setTotalToAssign("");
    setAddError(null);

    let usersList = availableUsers;
    if (usersList.length === 0) {
      setUsersLoading(true);
      try {
        const res = await fetch("/api/users");
        const data = await res.json();
        const parsed: User[] = Array.isArray(data) ? data : data.users || [];
        usersList = parsed.filter((u) => u.status === "active");
        if (usersList.length === 0) usersList = parsed;
        setAvailableUsers(usersList);
      } catch (err: any) {
        setAddError(err.message || "Failed to load agents");
      } finally {
        setUsersLoading(false);
      }
    }

    const existingIds = new Set(batch.callers.map((c) => c.user_id));
    const newAgentIds = usersList.filter((u) => !existingIds.has(u.id)).map((u) => u.id);
    setSelectedAgentIds(newAgentIds);
  };

  const handleAddAgentsSubmit = async () => {
    if (!addAgentsBatch) return;
    setAddError(null);

    const quotaEntries = Object.entries(agentQuotas).filter(([, qty]) => qty > 0);
    const selectedIds =
      addMode === "auto"
        ? selectedAgentIds
        : quotaEntries.map(([userId]) => userId);

    if (selectedIds.length === 0) {
      setAddError(
        addMode === "auto"
          ? "Select at least one agent."
          : "Enter a positive quota for at least one agent."
      );
      return;
    }

    const batchUndialledTotal = addAgentsBatch.callers
      .filter((c) => (fromUserIds.length === 0 || fromUserIds.includes(c.user_id)) && !selectedIds.includes(c.user_id))
      .reduce((sum, c) => sum + (c.pending_new_count || 0), 0);
    const maxPoolCount =
      addSource === "unassigned" ? addAgentsBatch.remaining_unassigned_in_filter : batchUndialledTotal;

    const totalQuota = quotaEntries.reduce((sum, [, qty]) => sum + qty, 0);
    if (addMode === "quota" && totalQuota > maxPoolCount) {
      setAddError(
        `Total quota (${totalQuota}) exceeds available ${
          addSource === "unassigned" ? "unassigned" : "undialled"
        } leads (${maxPoolCount}).`
      );
      return;
    }

    const parsedCap = totalToAssign.trim() ? parseInt(totalToAssign.trim(), 10) : NaN;
    const cappedTotal =
      addMode === "auto" && Number.isFinite(parsedCap) && parsedCap > 0
        ? Math.min(parsedCap, maxPoolCount)
        : undefined;

    setSubmittingAdd(true);
    try {
      const res = await fetch(`/api/assignments/${addAgentsBatch.id}/add-agents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: addMode,
          source: addSource,
          from_user_ids: addSource === "rebalance_undialled" && fromUserIds.length > 0 ? fromUserIds : undefined,
          selected_user_ids: selectedIds,
          user_quotas: addMode === "quota" ? Object.fromEntries(quotaEntries) : undefined,
          total_to_assign: cappedTotal,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to add agents to batch");
      }

      const batchName = addAgentsBatch.name;
      setAddAgentsBatch(null);

      if (data.async) {
        window.dispatchEvent(new CustomEvent("background-job-queued", { detail: data.job }));
        setActionNotice(data.message || `Queued background assignment for "${batchName}".`);
      } else {
        setActionNotice(data.message || `Updated "${batchName}" with newly assigned leads.`);
        await loadReports();
      }
    } catch (err: any) {
      setAddError(err.message || "Failed to add agents");
    } finally {
      setSubmittingAdd(false);
    }
  };

  const filtered = batches.filter((b) => {
    if (modeFilter !== "all" && b.mode !== modeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      b.name.toLowerCase().includes(q) ||
      (b.campaign_name || "").toLowerCase().includes(q) ||
      b.filter_summary.toLowerCase().includes(q) ||
      (b.created_by_name || "").toLowerCase().includes(q) ||
      b.callers.some((c) => c.user_name.toLowerCase().includes(q))
    );
  });

  const totals = filtered.reduce(
    (acc, b) => {
      acc.assigned += b.total_assigned || 0;
      acc.claimed += b.claimed_assigned || 0;
      for (const c of b.callers) {
        acc.dialled += c.dialled_count || 0;
        acc.positive += c.positive_count || 0;
        acc.followups += c.followup_count || 0;
      }
      return acc;
    },
    { assigned: 0, claimed: 0, dialled: 0, positive: 0, followups: 0 }
  );
  const overallDialPct = totals.assigned > 0 ? Math.round((totals.dialled / totals.assigned) * 100) : 0;
  const overallConvPct = totals.dialled > 0 ? ((totals.positive / totals.dialled) * 100).toFixed(1) : "0.0";

  const handleExportCsv = () => {
    const allStageCols: AssignmentReportStageColumn[] = [];
    const seenStageKeys = new Set<string>();
    for (const b of filtered) {
      for (const col of b.stage_columns || []) {
        if (!seenStageKeys.has(col.key)) {
          seenStageKeys.add(col.key);
          allStageCols.push(col);
        }
      }
    }

    const rows: string[] = [
      [
        "Assignment Name",
        "Campaign",
        "Created At",
        "Created By",
        "Applied Filters",
        "Remaining Unassigned in Filter",
        "Caller",
        "Total Assigned",
        "Initial",
        "Claimed",
        "Dialled",
        "Pending New",
        ...allStageCols.map((col) => `"${col.label.replace(/"/g, '""')}"`),
        "Reassigned Out",
        "Conversion %",
      ].join(","),
    ];

    for (const b of filtered) {
      for (const c of b.callers) {
        rows.push(
          [
            `"${b.name.replace(/"/g, '""')}"`,
            `"${(b.campaign_name || "").replace(/"/g, '""')}"`,
            `"${b.created_at}"`,
            `"${(b.created_by_name || "Admin").replace(/"/g, '""')}"`,
            `"${b.filter_summary.replace(/"/g, '""')}"`,
            b.remaining_unassigned_in_filter,
            `"${c.user_name.replace(/"/g, '""')}"`,
            c.assigned_count,
            c.initial_count,
            c.claimed_count,
            c.dialled_count,
            c.pending_new_count,
            ...allStageCols.map((col) => c.stage_counts?.[col.key] ?? 0),
            c.reassigned_out_count || 0,
            `${c.conversion_rate}%`,
          ].join(",")
        );
      }
    }

    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `assignment-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="bg-card border border-border rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-none print:hidden">
        <div>
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <span>Named Assignment Batches &amp; Caller Reports</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track every named assignment, saved filter pool, remaining unassigned leads, and caller-wise progress.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5">
            {(["all", "auto", "single", "quota"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                  modeFilter === m
                    ? "bg-card text-foreground shadow-none border border-border"
                    : "border border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="relative w-52">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search batch, filter, caller..."
              className="h-8 pl-8 text-xs rounded-md border-border"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const allOpen = filtered.length > 0 && filtered.every((b) => expandedIds[b.id]);
              if (allOpen) {
                setExpandedIds({});
              } else {
                const next: Record<string, boolean> = {};
                for (const b of filtered) next[b.id] = true;
                setExpandedIds(next);
              }
            }}
            disabled={filtered.length === 0}
            className="h-8 text-xs gap-1 rounded-md border-border cursor-pointer"
          >
            {filtered.length > 0 && filtered.every((b) => expandedIds[b.id]) ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Collapse All</span>
              </>
            ) : (
              <>
                <ChevronRight className="w-3.5 h-3.5" />
                <span>Expand All</span>
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={loadReports}
            disabled={loading}
            className="h-8 text-xs gap-1.5 rounded-md border-border cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="h-8 text-xs gap-1.5 rounded-md border-border cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </Button>
          <Button
            size="sm"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="h-8 text-xs gap-1.5 rounded-md cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </Button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      {!loading && filtered.length > 0 && (
        <div className="bg-card border border-border rounded-lg shadow-none grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden print:hidden">
          <div className="py-2 px-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Active Batches</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-lg font-bold text-foreground tabular-nums">{filtered.length}</span>
              <span className="text-[11px] text-muted-foreground">
                {totals.assigned.toLocaleString("en-IN")} assigned
              </span>
            </div>
          </div>
          <div className="py-2 px-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Dialed Progress</div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-lg font-bold text-foreground tabular-nums">{overallDialPct}%</span>
              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, overallDialPct)}%` }} />
              </div>
            </div>
          </div>
          <div className="py-2 px-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Follow-ups Scheduled</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {totals.followups.toLocaleString("en-IN")}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {totals.claimed.toLocaleString("en-IN")} claimed
              </span>
            </div>
          </div>
          <div className="py-2 px-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Positive Conversions</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {totals.positive.toLocaleString("en-IN")}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">({overallConvPct}%)</span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs font-medium">
          {error}
        </div>
      )}

      {actionNotice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center justify-between gap-2 print:hidden">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-[11px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-card border border-border rounded-lg p-6 flex items-center justify-center gap-2 text-xs text-muted-foreground shadow-none">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading assignment batch reports...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-card border border-dashed border-border rounded-lg p-6 text-center space-y-1 shadow-none">
          <p className="text-sm font-semibold text-foreground">No named assignment batches found yet</p>
          <p className="text-xs text-muted-foreground">
            Use Bulk Lead Allocation on the Leads page and give your assignment a name to track caller progress here.
          </p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none divide-y divide-border">
          {filtered.map((batch) => {
            const isExpanded = Boolean(expandedIds[batch.id]);
            const batchDialled = batch.callers.reduce((s, c) => s + (c.dialled_count || 0), 0);
            const batchPositive = batch.callers.reduce((s, c) => s + (c.positive_count || 0), 0);
            const batchDialPct =
              batch.total_assigned > 0 ? Math.min(100, Math.round((batchDialled / batch.total_assigned) * 100)) : 0;
            return (
            <div key={batch.id} className="break-inside-avoid">
              {/* Collapsible Compact Batch Row */}
              <div
                role="button"
                tabIndex={0}
                onClick={() =>
                  setExpandedIds((prev) => ({ ...prev, [batch.id]: !prev[batch.id] }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setExpandedIds((prev) => ({ ...prev, [batch.id]: !prev[batch.id] }));
                  }
                }}
                className="w-full text-left px-4 py-3 hover:bg-muted/30 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 cursor-pointer"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5 text-muted-foreground shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-primary" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                        {batch.name}
                      </span>
                      <Badge
                        variant="outline"
                        className={`text-[10px] py-0 capitalize ${
                          batch.mode === "auto"
                            ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30"
                            : "bg-muted text-foreground"
                        }`}
                      >
                        {batch.mode}
                      </Badge>
                      {batch.campaign_name && (
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 bg-primary/10 text-primary border-primary/30 font-medium"
                        >
                          {batch.campaign_name}
                        </Badge>
                      )}
                      <span className="text-[11px] text-muted-foreground">
                        {batch.callers.length} {batch.callers.length === 1 ? "caller" : "callers"} ·{" "}
                        {batch.created_by_name || "Admin"} ·{" "}
                        {new Date(batch.created_at).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 truncate">
                      <Filter className="w-3 h-3 text-primary shrink-0" />
                      <span className="truncate">{batch.filter_summary}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0 pl-6 lg:pl-0">
                  <Badge variant="secondary" className="text-[11px] font-semibold gap-1">
                    <Users className="w-3 h-3" />
                    <span>{batch.total_assigned.toLocaleString("en-IN")} Assigned</span>
                  </Badge>
                  <Badge variant="outline" className="text-[11px] font-mono">
                    Dialed {batchDialPct}%
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[11px] font-mono ${
                      batchPositive > 0
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "text-muted-foreground"
                    }`}
                  >
                    {batchPositive} Positive
                  </Badge>
                  <Badge
                    variant="outline"
                    className={
                      batch.remaining_unassigned_in_filter > 0
                        ? "text-[11px] font-semibold border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "text-[11px] font-semibold text-muted-foreground"
                    }
                  >
                    {batch.remaining_unassigned_in_filter.toLocaleString("en-IN")} Left
                  </Badge>
                  {(batch.remaining_unassigned_in_filter > 0 ||
                    batch.callers.some((c) => (c.pending_new_count || 0) > 0)) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        openAddAgentsModal(batch);
                      }}
                      className="h-6 px-2 text-[11px] font-semibold gap-1 rounded-md border-primary/40 text-primary hover:bg-primary/10 cursor-pointer print:hidden"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>+ Add Agents</span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Caller-Wise Table (Collapsible, always visible when printing) */}
              <div className={isExpanded ? "border-t border-border bg-muted/10 overflow-x-auto" : "hidden print:block border-t border-border overflow-x-auto"}>
                <table className="w-full text-[13px] border-collapse">
                  <thead className="bg-muted/40 border-b border-border text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="text-left font-medium px-3 py-1.5 border-r border-border">Caller</th>
                      <th className="text-right font-medium px-3 py-1.5 border-r border-border">Assigned</th>
                      <th className="text-right font-medium px-3 py-1.5 border-r border-border">Claimed</th>
                      <th className="text-right font-medium px-3 py-1.5 border-r border-border">Dialled</th>
                      <th className="text-right font-medium px-3 py-1.5 border-r border-border whitespace-nowrap">Pending New</th>
                      {(batch.stage_columns || []).map((col) => (
                        <th
                          key={col.key}
                          className="text-right font-medium px-3 py-1.5 border-r border-border whitespace-nowrap"
                        >
                          <span className="inline-flex items-center justify-end gap-1.5">
                            {col.color && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: col.color }}
                              />
                            )}
                            <span>{col.label}</span>
                          </span>
                        </th>
                      ))}
                      <th className="text-right font-medium px-3 py-1.5 border-r border-border whitespace-nowrap">Reassigned Out</th>
                      <th className="text-right font-medium px-3 py-1.5 whitespace-nowrap">Conversion %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {batch.callers.map((c) => {
                      const dialPct =
                        c.assigned_count > 0 ? Math.min(100, Math.round((c.dialled_count / c.assigned_count) * 100)) : 0;
                      return (
                      <tr key={c.user_id} className="hover:bg-muted/20">
                        <td className="px-3 py-1.5 border-r border-border font-medium text-foreground">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0">
                              {(c.user_name || "U").charAt(0).toUpperCase()}
                            </span>
                            <span>{c.user_name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 border-r border-border text-right font-mono font-medium tabular-nums">{c.assigned_count}</td>
                        <td className="px-3 py-1.5 border-r border-border text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {c.claimed_count}
                        </td>
                        <td className="px-3 py-1.5 border-r border-border text-right font-mono tabular-nums">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="hidden sm:block w-14 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div className="h-full bg-primary rounded-full" style={{ width: `${dialPct}%` }} />
                            </div>
                            <span>{c.dialled_count}</span>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 border-r border-border text-right font-mono tabular-nums">
                          {c.pending_new_count > 0 ? (
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">
                              {c.pending_new_count}
                            </span>
                          ) : (
                            <span className="text-emerald-600 inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> 0
                            </span>
                          )}
                        </td>
                        {(batch.stage_columns || []).map((col) => {
                          const count = c.stage_counts?.[col.key] ?? 0;
                          return (
                            <td
                              key={col.key}
                              className={`px-3 py-1.5 border-r border-border text-right font-mono tabular-nums ${
                                col.is_positive && count > 0
                                  ? "font-medium text-emerald-600 dark:text-emerald-400"
                                  : count > 0
                                  ? "text-foreground font-medium"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {count}
                            </td>
                          );
                        })}
                        <td className="px-3 py-1.5 border-r border-border text-right font-mono tabular-nums">
                          {(c.reassigned_out_count || 0) > 0 ? (
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              {c.reassigned_out_count}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-medium tabular-nums">
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-mono ${
                              Number(c.conversion_rate) > 0
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                : "text-muted-foreground"
                            }`}
                          >
                            {c.conversion_rate}%
                          </Badge>
                        </td>
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Add Agents to Existing Batch Modal */}
      <Dialog
        open={Boolean(addAgentsBatch)}
        onOpenChange={(open) => {
          if (!open && !submittingAdd) setAddAgentsBatch(null);
        }}
      >
        <DialogContent className="max-w-xl p-0 overflow-hidden">
          <DialogHeader className="p-5 pb-3.5 bg-muted/40 border-b">
            <div className="flex items-center justify-between gap-2 pr-8">
              <div className="flex items-center gap-2 text-primary font-semibold text-xs tracking-wider uppercase">
                <UserPlus className="w-4 h-4" />
                <span>Manage Batch Team</span>
              </div>
              {addAgentsBatch?.campaign_name && (
                <Badge variant="outline" className="text-[10px] font-medium">
                  {addAgentsBatch.campaign_name}
                </Badge>
              )}
            </div>
            <DialogTitle className="text-lg font-bold tracking-tight">
              Add Agents to &ldquo;{addAgentsBatch?.name}&rdquo;
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Allocate remaining unassigned leads or rebalance undialled leads from existing agents in this batch.
            </DialogDescription>
          </DialogHeader>

          {addAgentsBatch && (() => {
            const batchUndialledAll = addAgentsBatch.callers.reduce((s, c) => s + (c.pending_new_count || 0), 0);
            const activeTargetIds =
              addMode === "auto"
                ? selectedAgentIds
                : Object.entries(agentQuotas)
                    .filter(([, q]) => q > 0)
                    .map(([uid]) => uid);
            const rebalanceAvail = addAgentsBatch.callers
              .filter((c) => (fromUserIds.length === 0 || fromUserIds.includes(c.user_id)) && !activeTargetIds.includes(c.user_id))
              .reduce((s, c) => s + (c.pending_new_count || 0), 0);
            const currentPoolMax =
              addSource === "unassigned" ? addAgentsBatch.remaining_unassigned_in_filter : rebalanceAvail;
            const parsedCapNum = totalToAssign.trim() ? parseInt(totalToAssign.trim(), 10) : NaN;
            const effectiveAutoTotal =
              Number.isFinite(parsedCapNum) && parsedCapNum > 0
                ? Math.min(parsedCapNum, currentPoolMax)
                : currentPoolMax;
            const perAgentEstimate =
              addMode === "auto" && selectedAgentIds.length > 0
                ? Math.floor(effectiveAutoTotal / selectedAgentIds.length)
                : 0;

            return (
            <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
              {/* Lead Source Switcher */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Lead Source
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={addAgentsBatch.remaining_unassigned_in_filter === 0}
                    onClick={() => setAddSource("unassigned")}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      addSource === "unassigned"
                        ? "bg-primary/5 border-primary/50"
                        : "bg-card border-border hover:bg-muted/30"
                    }`}
                  >
                    <div className="text-xs font-semibold text-foreground">Unassigned Pool</div>
                    <div className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                      {addAgentsBatch.remaining_unassigned_in_filter.toLocaleString("en-IN")} leads remaining
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={batchUndialledAll === 0}
                    onClick={() => setAddSource("rebalance_undialled")}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      addSource === "rebalance_undialled"
                        ? "bg-primary/5 border-primary/50"
                        : "bg-card border-border hover:bg-muted/30"
                    }`}
                  >
                    <div className="text-xs font-semibold text-foreground">Rebalance Undialled</div>
                    <div className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                      {batchUndialledAll.toLocaleString("en-IN")} New / unworked in batch
                    </div>
                  </button>
                </div>
              </div>

              {/* Optional Source Agent Filter when Rebalancing */}
              {addSource === "rebalance_undialled" && addAgentsBatch.callers.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-foreground">Pull undialled leads from:</span>
                    <button
                      type="button"
                      onClick={() => setFromUserIds([])}
                      className="text-muted-foreground hover:text-foreground underline cursor-pointer"
                    >
                      {fromUserIds.length === 0 ? "All batch agents" : "Reset to all"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {addAgentsBatch.callers
                      .filter((c) => (c.pending_new_count || 0) > 0)
                      .map((c) => {
                        const selected = fromUserIds.includes(c.user_id);
                        return (
                          <button
                            key={c.user_id}
                            type="button"
                            onClick={() =>
                              setFromUserIds((prev) =>
                                prev.includes(c.user_id)
                                  ? prev.filter((id) => id !== c.user_id)
                                  : [...prev, c.user_id]
                              )
                            }
                            className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                              selected
                                ? "bg-foreground text-background border-foreground"
                                : "bg-background text-foreground border-border hover:bg-muted"
                            }`}
                          >
                            {c.user_name} ({c.pending_new_count})
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-muted/50 border border-border">
                <button
                  type="button"
                  onClick={() => setAddMode("auto")}
                  className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    addMode === "auto"
                      ? "bg-card text-foreground border border-border shadow-none"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Equal Split (Auto)
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode("quota")}
                  className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    addMode === "quota"
                      ? "bg-card text-foreground border border-border shadow-none"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Custom Quota
                </button>
              </div>

              {addMode === "auto" && (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label className="text-xs font-medium text-foreground block">
                      Cap total leads to assign (optional)
                    </label>
                    {selectedAgentIds.length > 0 && currentPoolMax > 0 && (
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        ~{perAgentEstimate.toLocaleString("en-IN")} leads per selected agent
                      </span>
                    )}
                  </div>
                  <Input
                    type="number"
                    min={1}
                    max={currentPoolMax}
                    value={totalToAssign}
                    onChange={(e) => setTotalToAssign(e.target.value)}
                    placeholder={`All (${currentPoolMax})`}
                    className="h-8 w-36 text-xs font-mono"
                  />
                </div>
              )}

              {/* Agent Selection List */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Assign to agents ({availableUsers.length})</span>
                  {addMode === "auto" && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const existing = new Set(addAgentsBatch.callers.map((c) => c.user_id));
                          setSelectedAgentIds(
                            availableUsers.filter((u) => !existing.has(u.id)).map((u) => u.id)
                          );
                        }}
                        className="hover:text-foreground underline cursor-pointer"
                      >
                        New only
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedAgentIds(availableUsers.map((u) => u.id))}
                        className="hover:text-foreground underline cursor-pointer"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedAgentIds([])}
                        className="hover:text-foreground underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {usersLoading ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading agents...</span>
                  </div>
                ) : (
                  <div className="max-h-52 overflow-y-auto border border-border rounded-md divide-y divide-border">
                    {availableUsers.map((u) => {
                      const inBatch = addAgentsBatch.callers.some((c) => c.user_id === u.id);
                      const isChecked =
                        addMode === "auto"
                          ? selectedAgentIds.includes(u.id)
                          : (agentQuotas[u.id] || 0) > 0;
                      return (
                        <div
                          key={u.id}
                          className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                            inBatch ? "bg-muted/20" : "bg-card"
                          }`}
                        >
                          <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(checked) => {
                                if (addMode === "auto") {
                                  setSelectedAgentIds((prev) =>
                                    checked
                                      ? [...prev, u.id]
                                      : prev.filter((id) => id !== u.id)
                                  );
                                } else {
                                  setAgentQuotas((prev) => ({
                                    ...prev,
                                    [u.id]: checked ? prev[u.id] || 10 : 0,
                                  }));
                                }
                              }}
                            />
                            <span className="font-medium text-foreground truncate">{u.name}</span>
                            <Badge
                              variant="outline"
                              className={`text-[10px] py-0 shrink-0 ${
                                inBatch
                                  ? "bg-muted text-muted-foreground"
                                  : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                              }`}
                            >
                              {inBatch ? "In batch" : "New"}
                            </Badge>
                          </label>

                          {addMode === "quota" && (
                            <Input
                              type="number"
                              min={0}
                              max={currentPoolMax}
                              value={agentQuotas[u.id] || ""}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                setAgentQuotas((prev) => ({ ...prev, [u.id]: val }));
                              }}
                              placeholder="0"
                              className="h-7 w-20 text-xs font-mono text-right"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {addMode === "quota" && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Total Quota Allocated</span>
                  <span className="font-mono font-semibold text-foreground">
                    {Object.values(agentQuotas).reduce((s, n) => s + (n || 0), 0)} /{" "}
                    {currentPoolMax}
                  </span>
                </div>
              )}

              {addError && (
                <div className="p-2.5 rounded-md bg-destructive/10 border border-destructive/30 text-destructive text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{addError}</span>
                </div>
              )}
            </div>
            );
          })()}

          <DialogFooter className="px-5 py-3.5 bg-muted/20 border-t">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddAgentsBatch(null)}
              disabled={submittingAdd}
              className="h-9 px-4 text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleAddAgentsSubmit}
              disabled={submittingAdd || usersLoading}
              className="h-9 px-4 text-xs gap-1.5 font-semibold cursor-pointer"
            >
              {submittingAdd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{addSource === "rebalance_undialled" ? "Rebalance Undialled Leads" : "Assign Remaining Leads"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
