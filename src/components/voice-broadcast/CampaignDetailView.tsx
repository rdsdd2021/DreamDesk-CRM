"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Hash,
  KeyRound,
  Link2,
  Loader2,
  Pause,
  Pencil,
  PhoneMissed,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  UserPlus,
  Users,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/InfoTip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { HelpCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  CAMPAIGN_STATUS_TONE,
  LEAD_STATUS_TONE,
  VbCampaign,
  VbCampaignLead,
  formatDuration,
  formatStatusLabel,
} from "./types";

export interface CampaignDetailViewProps {
  campaign: VbCampaign | null;
  onEdit: (campaign: VbCampaign) => void;
  onOpenEnroll: () => void;
  onRefreshCampaigns: () => Promise<void> | void;
  onRefreshTrunk: () => Promise<void> | void;
  onShowToast?: (text: string, type: "success" | "error") => void;
  refreshKey?: number;
}

const LEAD_STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All Statuses" },
  { value: "pending", label: "Pending" },
  { value: "dialing", label: "Dialing" },
  { value: "ringing", label: "Ringing" },
  { value: "connected", label: "Connected" },
  { value: "completed", label: "Completed" },
  { value: "no_answer", label: "No Answer" },
  { value: "quick_hangup", label: "Quick Hangup" },
  { value: "busy", label: "Busy" },
  { value: "rejected", label: "Rejected" },
  { value: "unreachable", label: "Unreachable" },
  { value: "invalid_number", label: "Invalid Number" },
  { value: "failed", label: "Failed" },
];

const STATUS_GUIDE: Array<{ status: string; label: string; description: string }> = [
  { status: "pending", label: "Pending", description: "Queued and waiting for an available trunk channel." },
  { status: "dialing", label: "Dialing", description: "Initiating outbound call request to Smartflo." },
  { status: "ringing", label: "Ringing", description: "Call originated; recipient's phone is ringing." },
  { status: "connected", label: "Connected", description: "Call active; waiting for final Smartflo CDR." },
  { status: "completed", label: "Completed", description: "Answered by recipient (talk time > 0s or DTMF pressed)." },
  { status: "no_answer", label: "No Answer", description: "Rang out with no pickup before timeout." },
  { status: "quick_hangup", label: "Quick Hangup", description: "Ended with Normal clearing before pickup (0s talk, no DTMF)." },
  { status: "busy", label: "Busy", description: "Recipient's line was busy." },
  { status: "rejected", label: "Rejected", description: "Recipient declined or cut the call." },
  { status: "unreachable", label: "Unreachable", description: "Switched off, out of coverage, or unallocated." },
  { status: "invalid_number", label: "Invalid Number", description: "Phone number rejected as invalid by carrier." },
  { status: "failed", label: "Failed", description: "Smartflo rejected the call originate request (API/DID error)." },
  { status: "interrupted", label: "Interrupted", description: "In-flight call interrupted by stop or server restart." },
];

const STATUS_DESCRIPTION_MAP: Record<string, string> = Object.fromEntries(
  STATUS_GUIDE.map((item) => [item.status, item.description])
);

export function CampaignDetailView({
  campaign,
  onEdit,
  onOpenEnroll,
  onRefreshCampaigns,
  onRefreshTrunk,
  onShowToast,
  refreshKey = 0,
}: CampaignDetailViewProps) {
  const [leads, setLeads] = useState<VbCampaignLead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadStatusFilter, setLeadStatusFilter] = useState<string>("all");
  const [leadSearch, setLeadSearch] = useState<string>("");
  const [debouncedLeadSearch, setDebouncedLeadSearch] = useState<string>("");
  const [leadPage, setLeadPage] = useState<number>(1);
  const [leadTotalCount, setLeadTotalCount] = useState<number>(0);
  const [leadTotalPages, setLeadTotalPages] = useState<number>(1);
  const [controllingAction, setControllingAction] = useState<string | null>(null);

  const campaignId = campaign ? String(campaign.id) : null;

  // Reset pagination & filters when switching campaigns
  useEffect(() => {
    setLeadPage(1);
    setLeadStatusFilter("all");
    setLeadSearch("");
    setDebouncedLeadSearch("");
  }, [campaignId]);

  // Debounce lead search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedLeadSearch(leadSearch.trim());
      setLeadPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [leadSearch]);

  const fetchLeads = useCallback(async () => {
    if (!campaignId) {
      setLeads([]);
      setLeadTotalCount(0);
      setLeadTotalPages(1);
      return;
    }
    setLeadsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(leadPage),
        limit: "50",
      });
      if (leadStatusFilter !== "all") params.set("status", leadStatusFilter);
      if (debouncedLeadSearch) params.set("search", debouncedLeadSearch);

      const res = await fetch(
        `/api/voice-broadcast/campaigns/${campaignId}/leads?${params.toString()}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setLeads(data.items || []);
        setLeadTotalCount(data.total_count ?? 0);
        setLeadTotalPages(Math.max(1, data.total_pages ?? 1));
      }
    } catch {
      // ignore
    } finally {
      setLeadsLoading(false);
    }
  }, [campaignId, leadPage, leadStatusFilter, debouncedLeadSearch]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads, refreshKey]);

  const handleControl = async (action: "start" | "pause" | "resume" | "stop" | "retry-missed") => {
    if (!campaign) return;
    setControllingAction(action);
    try {
      const res = await fetch(`/api/voice-broadcast/campaigns/${campaign.id}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${action} campaign`);

      await Promise.all([onRefreshCampaigns(), onRefreshTrunk(), fetchLeads()]);
      onShowToast?.(`Campaign ${action.replace("-", " ")} executed`, "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Failed to ${action} campaign`;
      onShowToast?.(msg, "error");
    } finally {
      setControllingAction(null);
    }
  };

  const handleExportCsv = () => {
    if (!campaign) return;
    window.open(`/api/voice-broadcast/campaigns/${campaign.id}/export`, "_blank");
  };

  const stats = useMemo(() => {
    if (!campaign) {
      return { total: 0, answered: 0, missed: 0, dtmf: 0, answerRate: "0.0%" };
    }
    const total = campaign.total_leads ?? 0;
    const answered = campaign.answered_count ?? 0;
    const missed = (campaign.missed_count ?? 0) + (campaign.failed_count ?? 0);
    const dtmf = campaign.dtmf_count ?? 0;
    const attempted = answered + missed;
    const rate = attempted > 0 ? ((answered / attempted) * 100).toFixed(1) : "0.0";
    return { total, answered, missed, dtmf, answerRate: `${rate}%` };
  }, [campaign]);

  const dtmfBreakdown = useMemo(() => {
    if (!campaign || stats.dtmf <= 0) return [];
    const counts: Record<string, number> = {};

    if (campaign.dtmf_breakdown && Object.keys(campaign.dtmf_breakdown).length > 0) {
      Object.entries(campaign.dtmf_breakdown).forEach(([key, count]) => {
        if (count > 0) counts[key] = count;
      });
    } else {
      leads.forEach((row) => {
        const digit = row.dtmf_digit ?? row.dtmf;
        if (digit !== null && digit !== undefined && String(digit).trim() !== "") {
          const k = String(digit).trim();
          counts[k] = (counts[k] || 0) + 1;
        }
      });
    }

    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  }, [campaign, stats.dtmf, leads]);

  if (!campaign) {
    return (
      <div className="lg:col-span-8 space-y-3">
        <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          Select a voice broadcast campaign on the left or create a new one.
        </div>
      </div>
    );
  }

  const showStart =
    campaign.status === "draft" ||
    campaign.status === "stopped" ||
    campaign.status === "completed";
  const showPause = campaign.status === "running";
  const showResume = campaign.status === "paused";
  const showStop = campaign.status === "running" || campaign.status === "paused";
  const showRetryMissed =
    ((campaign.missed_count ?? 0) > 0 || (campaign.failed_count ?? 0) > 0) &&
    campaign.status !== "running";

  return (
    <div className="lg:col-span-8 space-y-3">
      {/* Campaign Control Header + 5-Column KPI Strip */}
      <div className="rounded-lg border border-border bg-card p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-foreground truncate">{campaign.name}</h3>
              <StatusDotBadge
                tone={CAMPAIGN_STATUS_TONE[campaign.status] || "neutral"}
                className="capitalize"
              >
                {formatStatusLabel(campaign.status)}
              </StatusDotBadge>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap tabular-nums">
              <span className="flex items-center gap-1">
                <Volume2 className="w-3 h-3" />
                IVR: {campaign.ivr_name || campaign.ivr_id}
              </span>
              <span>
                DID:{" "}
                {campaign.did_mode === "single"
                  ? campaign.single_did || "Single"
                  : "Rotate Active DIDs"}
              </span>
              <span>Concurrency: {campaign.concurrency} ch</span>
            </div>
          </div>

          {/* Grouped Action Header */}
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {/* Primary Lifecycle Group */}
            {showStart && (
              <Button
                size="sm"
                onClick={() => handleControl("start")}
                disabled={Boolean(controllingAction)}
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
              >
                {controllingAction === "start" ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                <span>Start</span>
              </Button>
            )}

            {showPause && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleControl("pause")}
                disabled={Boolean(controllingAction)}
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
              >
                {controllingAction === "pause" ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Pause className="w-3 h-3" />
                )}
                <span>Pause</span>
              </Button>
            )}

            {showResume && (
              <Button
                size="sm"
                onClick={() => handleControl("resume")}
                disabled={Boolean(controllingAction)}
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
              >
                {controllingAction === "resume" ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                <span>Resume</span>
              </Button>
            )}

            {showStop && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleControl("stop")}
                disabled={Boolean(controllingAction)}
                className="h-7 px-2.5 text-xs gap-1 text-destructive hover:text-destructive cursor-pointer"
              >
                {controllingAction === "stop" ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
                <span>Stop</span>
              </Button>
            )}

            <span className="h-4 w-px bg-border mx-0.5 hidden sm:inline-block" aria-hidden="true" />

            {/* Audience Group */}
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenEnroll}
              className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
            >
              <UserPlus className="w-3 h-3" />
              <span>Add Numbers</span>
            </Button>

            <span className="h-4 w-px bg-border mx-0.5 hidden sm:inline-block" aria-hidden="true" />

            {/* Secondary Group */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => onEdit(campaign)}
              className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </Button>

            {showRetryMissed && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleControl("retry-missed")}
                disabled={Boolean(controllingAction)}
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
              >
                {controllingAction === "retry-missed" ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RotateCcw className="w-3 h-3" />
                )}
                <span>Retry Missed</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export CSV</span>
            </Button>
          </div>
        </div>

        {/* 5-Column KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Total</span>
              <Users className="w-3 h-3 text-muted-foreground/70" />
            </div>
            <div className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
              {stats.total}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Answered</span>
              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            </div>
            <div className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
              {stats.answered}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Missed</span>
              <PhoneMissed className="w-3 h-3 text-amber-500" />
            </div>
            <div className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
              {stats.missed}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>DTMF</span>
              <Hash className="w-3 h-3 text-blue-500" />
            </div>
            <div className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
              {stats.dtmf}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span>Answer Rate</span>
                <InfoTip
                  label="Answer Rate"
                  formula="answered / (answered + missed)"
                  description="Percentage of attempted calls that were answered, excluding pending or queued numbers."
                />
              </span>
              <Activity className="w-3 h-3 text-muted-foreground/70" />
            </div>
            <div className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
              {stats.answerRate}
            </div>
          </div>
        </div>

        {/* Inline DTMF Keypress Breakdown Chip Row */}
        {stats.dtmf > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-border/70">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground mr-1">
              <KeyRound className="w-3 h-3 text-blue-500" />
              <span>DTMF Breakdown:</span>
            </span>
            {dtmfBreakdown.length > 0 ? (
              dtmfBreakdown.map(([key, count]) => (
                <span
                  key={key}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-muted/40 font-mono text-[11px] text-foreground tabular-nums"
                >
                  <span>Key {key}:</span>
                  <span className="font-semibold">{count}</span>
                </span>
              ))
            ) : (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {stats.dtmf} DTMF keypress{stats.dtmf === 1 ? "" : "es"} recorded (load page with DTMF rows to view key distribution)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Paginated Results Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 border-b border-border bg-muted/20">
          <div className="flex items-center gap-2 flex-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={leadSearch}
                onChange={(e) => setLeadSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="h-7 pl-8 text-xs"
              />
            </div>
            <Select
              value={leadStatusFilter}
              onValueChange={(val) => {
                setLeadStatusFilter(val || "all");
                setLeadPage(1);
              }}
            >
              <SelectTrigger size="sm" className="h-7 w-40 text-xs">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                {LEAD_STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Popover>
              <PopoverTrigger className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-background text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 cursor-pointer">
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Status Guide</span>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 p-3">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-foreground border-b border-border pb-1.5">
                    Call Status Meanings
                  </div>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {STATUS_GUIDE.map((item) => (
                      <div key={item.status} className="flex items-start gap-2 text-[11px]">
                        <StatusDotBadge
                          tone={LEAD_STATUS_TONE[item.status] || "neutral"}
                          className="shrink-0 mt-0.5"
                        >
                          {item.label}
                        </StatusDotBadge>
                        <span className="text-muted-foreground leading-snug">{item.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
            <span>{leadTotalCount} records</span>
            <Button
              variant="ghost"
              size="icon"
              onClick={fetchLeads}
              disabled={leadsLoading}
              className="h-6 w-6 cursor-pointer"
              title="Refresh results"
            >
              <RefreshCw className={`w-3 h-3 ${leadsLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        {/* Table */}
        <TooltipProvider delay={150}>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead className="bg-muted/30 text-xs font-medium text-muted-foreground border-b border-border">
                <tr>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Name</th>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Phone</th>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">CRM</th>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Status</th>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">DTMF</th>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Duration</th>
                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Hangup Cause</th>
                  <th className="text-left px-3 py-1.5 font-medium">DID Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {leadsLoading && leads.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-xs text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />
                      Loading campaign results...
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-xs text-muted-foreground">
                      No numbers enrolled or matching the current filter.
                    </td>
                  </tr>
                ) : (
                  leads.map((row) => {
                    const dtmfVal = row.dtmf_digit ?? row.dtmf;
                    const durVal = row.duration_sec ?? row.duration;
                    const tone = LEAD_STATUS_TONE[row.status] || "neutral";
                    return (
                      <tr key={row.id} className="hover:bg-muted/20">
                        <td className="px-3 py-1.5 border-r border-border font-medium text-foreground max-w-[160px] truncate">
                          {row.name || "—"}
                        </td>
                        <td className="px-3 py-1.5 border-r border-border font-mono text-xs text-foreground tabular-nums whitespace-nowrap">
                          {row.phone}
                        </td>
                        <td className="px-3 py-1.5 border-r border-border whitespace-nowrap">
                          {row.lead_id ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] py-0 gap-1 bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"
                            >
                              <Link2 className="w-2.5 h-2.5" />
                              CRM Linked
                            </Badge>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 border-r border-border whitespace-nowrap">
                          <StatusDotBadge
                            tone={tone}
                            className="capitalize"
                            title={STATUS_DESCRIPTION_MAP[row.status] || formatStatusLabel(row.status)}
                          >
                            {formatStatusLabel(row.status)}
                          </StatusDotBadge>
                        </td>
                        <td className="px-3 py-1.5 border-r border-border whitespace-nowrap">
                          {dtmfVal ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-[11px] font-semibold text-foreground">
                              Key {dtmfVal}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5 border-r border-border text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatDuration(durVal)}
                        </td>
                        <td className="px-3 py-1.5 border-r border-border text-xs text-muted-foreground max-w-[160px]">
                          {row.hangup_cause ? (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <span className="block truncate cursor-default">
                                    {row.hangup_cause}
                                  </span>
                                }
                              />
                              <TooltipContent
                                side="top"
                                className="max-w-xs break-words text-[11px] leading-snug"
                              >
                                {row.hangup_cause}
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {row.did_used || "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </TooltipProvider>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between px-3 py-2 border-t border-border bg-muted/10 text-xs text-muted-foreground tabular-nums">
          <span>
            Page {leadPage} of {leadTotalPages}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled={leadPage <= 1 || leadsLoading}
              onClick={() => setLeadPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2 text-xs gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={leadPage >= leadTotalPages || leadsLoading}
              onClick={() => setLeadPage((p) => Math.min(leadTotalPages, p + 1))}
              className="h-7 px-2 text-xs gap-1 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
