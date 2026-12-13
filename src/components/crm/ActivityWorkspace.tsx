"use client";

import React, { useEffect, useState } from "react";
import { ActivityLog } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  History,
  Search,
  RefreshCw,
  FileText,
} from "lucide-react";

export function ActivityWorkspace() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("all");
  const [payloadModalLog, setPayloadModalLog] = useState<{ log: ActivityLog; parsedMeta: any } | null>(null);

  const fetchLogs = () => {
    setLoading(true);
    fetch("/api/activity")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) setLogs(data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const parseMetadata = (raw: string | null | undefined) => {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  };

  const getActionBadge = (actionType: string) => {
    switch (actionType.toLowerCase()) {
      case "bulk_assign":
        return <StatusDotBadge tone="info">Bulk Assign</StatusDotBadge>;
      case "status_update":
        return <StatusDotBadge tone="warning">Status Update</StatusDotBadge>;
      case "import":
        return <StatusDotBadge tone="positive">CSV Import</StatusDotBadge>;
      case "bulk_delete":
        return <StatusDotBadge tone="danger">Bulk Delete</StatusDotBadge>;
      case "lead_merge":
        return <StatusDotBadge tone="neutral">Duplicate Merge</StatusDotBadge>;
      case "auto_distribute":
        return <StatusDotBadge tone="info">Auto-Routing</StatusDotBadge>;
      case "disposition_logged":
      case "call_logged":
        return <StatusDotBadge tone="info">Call Logged</StatusDotBadge>;
      case "whatsapp_sent":
        return <StatusDotBadge tone="positive">WhatsApp</StatusDotBadge>;
      default:
        return <StatusDotBadge tone="neutral">{actionType}</StatusDotBadge>;
    }
  };

  const filteredLogs = logs.filter((log) => {
    const matchesFilter =
      selectedFilter === "all" ||
      log.action_type.toLowerCase().includes(selectedFilter.toLowerCase());

    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      log.description.toLowerCase().includes(q) ||
      (log.performed_by || "").toLowerCase().includes(q) ||
      log.action_type.toLowerCase().includes(q);

    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-3 max-w-7xl mx-auto pb-6">
      {/* Compact Header + Filter Toolbar */}
      <div className="bg-card border border-border rounded-lg p-3 shadow-none space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-muted text-muted-foreground flex items-center justify-center border border-border shrink-0">
              <History className="w-3.5 h-3.5" />
            </div>
            <h1 className="text-base font-bold tracking-tight text-foreground">
              Audit &amp; Activity Log
            </h1>
            <Badge variant="outline" className="text-[10px] font-mono text-muted-foreground">
              {filteredLogs.length} events
            </Badge>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchLogs}
            disabled={loading}
            className="h-7 text-xs gap-1.5 px-2.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-border/60">
          {/* Filter Pills */}
          <div className="flex items-center gap-1 p-0.5 bg-muted/40 rounded-md border border-border overflow-x-auto">
            {[
              { id: "all", label: "All Events" },
              { id: "import", label: "CSV Ingestion" },
              { id: "assign", label: "Assignments" },
              { id: "merge", label: "Merges" },
              { id: "status", label: "Status Changes" },
            ].map((pill) => (
              <button
                key={pill.id}
                onClick={() => setSelectedFilter(pill.id)}
                className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors shrink-0 cursor-pointer ${
                  selectedFilter === pill.id
                    ? "bg-card text-foreground shadow-none border border-border font-semibold"
                    : "border border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search events, actor, description..."
              className="h-8 pl-8 text-xs rounded-md border-border bg-background"
            />
          </div>
        </div>
      </div>

      {/* Dense Log Table */}
      {loading ? (
        <div className="py-8 text-center text-xs text-muted-foreground bg-card border border-border rounded-lg shadow-none">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1.5 text-primary opacity-60" />
          <span>Loading activity history...</span>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="py-8 text-center bg-card border border-border rounded-lg shadow-none space-y-1.5">
          <History className="w-7 h-7 text-muted-foreground mx-auto opacity-40" />
          <h3 className="text-sm font-semibold text-foreground">No matching activity records</h3>
          <p className="text-xs text-muted-foreground">Try adjusting your search or category filter.</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                  <th className="py-1.5 px-3 border-r border-border whitespace-nowrap">Timestamp</th>
                  <th className="py-1.5 px-3 border-r border-border whitespace-nowrap">Action</th>
                  <th className="py-1.5 px-3 border-r border-border">Description</th>
                  <th className="py-1.5 px-3 border-r border-border whitespace-nowrap">Actor</th>
                  <th className="py-1.5 px-3 border-r border-border text-right whitespace-nowrap">Affected</th>
                  <th className="py-1.5 px-3 text-right whitespace-nowrap">Payload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLogs.map((log) => {
                  const parsedMeta = parseMetadata(log.metadata);
                  return (
                    <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-1.5 px-3 border-r border-border font-mono text-[11px] text-muted-foreground whitespace-nowrap tabular-nums">
                        {new Date(log.created_at).toLocaleString("en-IN", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </td>
                      <td className="py-1.5 px-3 border-r border-border whitespace-nowrap">{getActionBadge(log.action_type)}</td>
                      <td className="py-1.5 px-3 border-r border-border font-medium text-foreground max-w-md truncate" title={log.description}>
                        {log.description}
                      </td>
                      <td className="py-1.5 px-3 border-r border-border text-muted-foreground whitespace-nowrap">
                        {log.performed_by || "System"}
                      </td>
                      <td className="py-1.5 px-3 border-r border-border text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                        {log.affected_count > 0 ? log.affected_count.toLocaleString() : "—"}
                      </td>
                      <td className="py-1.5 px-3 text-right whitespace-nowrap">
                        {parsedMeta ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPayloadModalLog({ log, parsedMeta })}
                            className="h-6 px-2 text-[11px] gap-1 text-primary hover:bg-primary/10"
                          >
                            <FileText className="w-3 h-3" />
                            <span>JSON</span>
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground/50">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Compact JSON Payload Inspector Dialog */}
      <Dialog open={Boolean(payloadModalLog)} onOpenChange={(open) => !open && setPayloadModalLog(null)}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
          {payloadModalLog && (
            <>
              <DialogHeader>
                <DialogTitle className="text-sm font-bold flex items-center gap-2">
                  <span>Event Payload</span>
                  {getActionBadge(payloadModalLog.log.action_type)}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {payloadModalLog.log.description} ·{" "}
                  {new Date(payloadModalLog.log.created_at).toLocaleString()}
                </DialogDescription>
              </DialogHeader>
              <div className="p-3 rounded-lg bg-muted/50 border border-border/80 font-mono text-[11px] text-foreground overflow-x-auto">
                <pre className="whitespace-pre-wrap">
                  {typeof payloadModalLog.parsedMeta === "object"
                    ? JSON.stringify(payloadModalLog.parsedMeta, null, 2)
                    : String(payloadModalLog.parsedMeta)}
                </pre>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
