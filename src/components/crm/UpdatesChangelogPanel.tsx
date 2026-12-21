"use client";

import React, { useState, useEffect } from "react";
import { APP_VERSION } from "@/lib/version";
import { ApiClient } from "@/lib/api/apiClient";
import { appToast, appConfirm } from "@/components/ui/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import {
  Sparkles,
  RefreshCw,
  Database,
  Layers,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Check,
  Trash2,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export function UpdatesChangelogPanel() {
  const [loading, setLoading] = useState(true);
  const [purging, setPurging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedVersion, setExpandedVersion] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ApiClient.fetchJson<any>("/api/diagnostics");
      if (res.error || !res.data) {
        throw new Error(res.error?.message || "Failed to load updates & diagnostics");
      }
      setData(res.data);
      if (res.data.changelog?.length > 0 && !expandedVersion) {
        setExpandedVersion(res.data.changelog[0].version);
      }
    } catch (err: any) {
      setError(err?.message || "Could not load system updates");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopyBundle = () => {
    if (!data) return;
    navigator.clipboard.writeText(JSON.stringify(data, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePurgeErrors = async () => {
    if (!(await appConfirm("Clear all recorded system error logs?"))) return;
    setPurging(true);
    try {
      await ApiClient.fetchJson("/api/diagnostics", { method: "DELETE" });
      appToast.success("Error logs cleared");
      await loadData();
    } catch (err: any) {
      appToast.error("Failed to clear logs: " + err.message);
    } finally {
      setPurging(false);
    }
  };

  const versionLabel = data?.app?.version ? `v${data.app.version}` : APP_VERSION;
  const changelog: Array<{
    version: string;
    date: string;
    sections: Array<{ title: string; items: string[] }>;
  }> = data?.changelog || [];
  const maintenanceRuns: any[] = data?.maintenanceRuns || [];
  const recentErrors: any[] = data?.recentErrors || [];

  return (
    <div className="space-y-5">
      {/* Top Release & Health Summary Card */}
      <div className="bento-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-foreground">
                DreamDesk CRM {versionLabel}
              </h3>
              <StatusDotBadge tone="positive" className="text-[10px]">
                {data?.status === "healthy" ? "Healthy" : "Online"}
              </StatusDotBadge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {data ? (
                <>
                  {(data.counts?.leads || 0).toLocaleString()} leads ·{" "}
                  {data.database?.dbSizeMb || "0"} MB SQLite ({data.database?.journalMode?.toUpperCase()}) ·{" "}
                  {data.indexHealth?.dynamicIndexCount || 0} dynamic indexes
                </>
              ) : (
                "Checking live version & database health..."
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyBundle}
            disabled={!data}
            className="h-8 rounded-xl text-xs gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copied" : "Copy Bundle"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
            className="h-8 rounded-xl text-xs gap-1.5"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="bento-card p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading release notes &amp; system logs...</span>
        </div>
      ) : (
        <>
          {/* Release Changelog */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Release Changelog
              </h4>
              <span className="text-[11px] font-mono text-muted-foreground">
                {changelog.length} releases
              </span>
            </div>

            {changelog.length === 0 ? (
              <div className="bento-card p-6 text-center text-xs text-muted-foreground">
                No release notes found in CHANGELOG.md.
              </div>
            ) : (
              <div className="space-y-2.5">
                {changelog.map((rel) => {
                  const isOpen = expandedVersion === rel.version;
                  return (
                    <div
                      key={rel.version}
                      className="rounded-2xl border border-border/80 bg-card overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedVersion(isOpen ? null : rel.version)
                        }
                        className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-muted/40 transition-colors cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                          )}
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-[var(--brand-orange-soft)] text-[var(--brand-orange)]">
                            {rel.version}
                          </span>
                          {rel.date && (
                            <span className="text-xs text-muted-foreground truncate">
                              {rel.date}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {rel.sections.reduce((acc, s) => acc + s.items.length, 0)} updates
                        </span>
                      </button>

                      {isOpen && (
                        <div className="px-5 pb-4 pt-2 border-t border-border/60 space-y-3 bg-muted/10">
                          {rel.sections.map((sec, idx) => (
                            <div key={idx} className="space-y-1.5">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-foreground/80">
                                {sec.title}
                              </div>
                              <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
                                {sec.items.map((item, i) => (
                                  <li key={i} className="leading-relaxed">
                                    {item}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Automated Maintenance & Deploy History */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" />
              <span>Automated DB Maintenance &amp; Deploy Runs</span>
            </h4>

            <div className="rounded-2xl border border-border/80 bg-card divide-y divide-border/70 overflow-hidden">
              {maintenanceRuns.length === 0 ? (
                <div className="p-5 text-center text-xs text-muted-foreground">
                  No automated maintenance runs logged yet.
                </div>
              ) : (
                maintenanceRuns.slice(0, 6).map((run) => (
                  <div
                    key={run.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <StatusDotBadge
                        tone={run.status === "ok" ? "positive" : "warning"}
                        className="text-[10px]"
                      >
                        {run.trigger || "deploy"}
                      </StatusDotBadge>
                      <span className="font-mono text-[11px] text-foreground">
                        v{run.app_version || "2.2.0"}
                      </span>
                      <span className="text-muted-foreground truncate">
                        {run.core_indexes || 0} core · {run.attr_indexes || 0} dynamic indexes
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground font-mono tabular-nums">
                      <span>{run.duration_ms ? `${run.duration_ms}ms` : "—"}</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {run.finished_at
                          ? new Date(run.finished_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* System Error Log */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                <span>Recent System Errors ({recentErrors.length})</span>
              </h4>
              {recentErrors.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={handlePurgeErrors}
                  disabled={purging}
                  className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-500/10 gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{purging ? "Clearing..." : "Clear Logs"}</span>
                </Button>
              )}
            </div>

            <div className="rounded-2xl border border-border/80 bg-card divide-y divide-border/70 overflow-hidden">
              {recentErrors.length === 0 ? (
                <div className="p-5 text-center text-xs text-muted-foreground">
                  Zero server errors recorded.
                </div>
              ) : (
                recentErrors.slice(0, 10).map((errItem) => (
                  <div key={errItem.id} className="px-4 py-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-rose-600 dark:text-rose-400 truncate">
                        {errItem.context || errItem.route || "Server Error"}
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                        {errItem.created_at
                          ? new Date(errItem.created_at).toLocaleString()
                          : ""}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground break-words">
                      {errItem.message}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
