"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Square,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { WaCampaignFormModal } from "./WaCampaignFormModal";
import { WaEnrollDialog } from "./WaEnrollDialog";
import type {
  User,
  WaBroadcastCampaign,
  WaBroadcastCapabilities,
  WaBroadcastRecipient,
} from "@/types/crm";
import { appConfirm } from "@/components/ui/FeedbackProvider";
import { cn } from "@/lib/utils";

interface WaBroadcastPanelProps {
  currentUser: User | null;
  onShowToast?: (text: string, type?: "success" | "error") => void;
  onSelectLeadById?: (leadId: number) => void;
  onOpenWhatsAppSetup?: () => void;
}

const CAMPAIGN_TONE: Record<string, "positive" | "warning" | "info" | "danger" | "neutral"> = {
  draft: "neutral",
  running: "positive",
  paused: "warning",
  completed: "info",
  stopped: "danger",
};

const REC_TONE: Record<string, "positive" | "warning" | "info" | "danger" | "neutral"> = {
  pending: "neutral",
  sending: "warning",
  sent: "info",
  delivered: "info",
  read: "positive",
  replied: "positive",
  failed: "danger",
  skipped: "neutral",
};

export function WaBroadcastPanel({
  currentUser,
  onShowToast,
  onSelectLeadById,
  onOpenWhatsAppSetup,
}: WaBroadcastPanelProps) {
  void currentUser;

  const [loading, setLoading] = useState(true);
  const [capabilities, setCapabilities] = useState<WaBroadcastCapabilities | null>(null);
  const [campaigns, setCampaigns] = useState<WaBroadcastCampaign[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [controlling, setControlling] = useState(false);

  // Recipients list state
  const [recipients, setRecipients] = useState<WaBroadcastRecipient[]>([]);
  const [recTotal, setRecTotal] = useState(0);
  const [recPage, setRecPage] = useState(1);
  const [recStatus, setRecStatus] = useState("all");
  const [recSearch, setRecSearch] = useState("");
  const [loadingRecs, setLoadingRecs] = useState(false);

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/wa-broadcast/campaigns", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.capabilities) setCapabilities(data.capabilities);
      const list = Array.isArray(data.campaigns) ? data.campaigns : [];
      setCampaigns(list);
      setSelectedId((prev) =>
        prev && list.some((c: WaBroadcastCampaign) => c.id === prev)
          ? prev
          : list[0]?.id || null
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRecipients = useCallback(async () => {
    if (!selectedId) {
      setRecipients([]);
      setRecTotal(0);
      return;
    }
    setLoadingRecs(true);
    try {
      const sp = new URLSearchParams({
        page: String(recPage),
        limit: "25",
        status: recStatus,
        search: recSearch,
      });
      const res = await fetch(
        `/api/wa-broadcast/campaigns/${selectedId}/recipients?${sp.toString()}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      setRecipients(Array.isArray(data.rows) ? data.rows : []);
      setRecTotal(Number(data.total || 0));
    } finally {
      setLoadingRecs(false);
    }
  }, [selectedId, recPage, recStatus, recSearch]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  useEffect(() => {
    fetchRecipients();
  }, [fetchRecipients]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedId) || null,
    [campaigns, selectedId]
  );

  // Auto-poll when a campaign is actively running
  useEffect(() => {
    if (!campaigns.some((c) => c.status === "running")) return;
    const iv = setInterval(() => {
      fetchCampaigns();
      fetchRecipients();
    }, 4000);
    return () => clearInterval(iv);
  }, [campaigns, fetchCampaigns, fetchRecipients]);

  const handleControl = async (
    action: "start" | "pause" | "resume" | "stop" | "retry_failed"
  ) => {
    if (!selectedCampaign) return;
    setControlling(true);
    try {
      const res = await fetch(`/api/wa-broadcast/campaigns/${selectedCampaign.id}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update campaign");
      await fetchCampaigns();
      await fetchRecipients();
    } catch (err: any) {
      onShowToast?.(err?.message || "Control failed", "error");
    } finally {
      setControlling(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedCampaign) return;
    if (!(await appConfirm(`Delete WhatsApp broadcast "${selectedCampaign.name}"?`))) return;
    try {
      const res = await fetch(`/api/wa-broadcast/campaigns/${selectedCampaign.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete campaign");
      onShowToast?.("Campaign deleted", "success");
      await fetchCampaigns();
    } catch (err: any) {
      onShowToast?.(err?.message || "Delete failed", "error");
    }
  };

  if (loading) {
    return (
      <div className="bento-card p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Checking WhatsApp configuration...</span>
      </div>
    );
  }

  if (!capabilities?.configured) {
    return (
      <div className="bento-card p-8 text-center max-w-xl mx-auto space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center mx-auto">
          <MessageSquare className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-foreground">
          WhatsApp Is Not Configured
        </h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Connect either <strong>Meta Cloud API</strong> (for templates, media, maps, buttons &amp; WhatsApp Forms) or <strong>Evolution API</strong> in Settings to enable WhatsApp Broadcasting.
        </p>
        {onOpenWhatsAppSetup && (
          <Button
            type="button"
            variant="brand"
            size="sm"
            onClick={onOpenWhatsAppSetup}
            className="gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Configure WhatsApp in Settings</span>
          </Button>
        )}
      </div>
    );
  }

  const stats = selectedCampaign?.stats || {
    total: 0,
    pending: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    replied: 0,
    failed: 0,
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[11px] font-medium">
            Provider: {capabilities.provider === "meta_direct" ? "Meta Cloud API" : "Evolution API"}
          </Badge>
          {!capabilities.supportsTemplates && (
            <span className="text-[11px] text-amber-700 dark:text-amber-300">
              Text, Media &amp; Map Pins enabled (Forms/Templates require Meta Cloud API)
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              fetchCampaigns();
              fetchRecipients();
            }}
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            variant="brand"
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="h-8 text-xs gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New WA Broadcast</span>
          </Button>
        </div>
      </div>

      {/* 2-Column Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 items-start">
        {/* Left Campaign List */}
        <aside className="rounded-2xl border border-border bg-card p-3 space-y-2">
          <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Campaigns ({campaigns.length})
          </div>
          {campaigns.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">
              No WhatsApp broadcasts yet. Click <strong>New WA Broadcast</strong> to start.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
              {campaigns.map((c) => {
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(c.id);
                      setRecPage(1);
                    }}
                    className={cn(
                      "w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1",
                      active
                        ? "bg-[var(--brand-orange-soft)] border-[var(--brand-orange)]/40"
                        : "bg-card border-border/70 hover:bg-muted/50"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {c.name}
                      </span>
                      <StatusDotBadge
                        tone={CAMPAIGN_TONE[c.status] || "neutral"}
                        className="text-[10px] capitalize shrink-0"
                      >
                        {c.status}
                      </StatusDotBadge>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                      <span className="truncate">{c.template_name || "Custom Message"}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {c.stats?.sent || 0}/{c.stats?.total || 0}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Detail View */}
        <div className="space-y-4 min-w-0">
          {!selectedCampaign ? (
            <div className="bento-card p-10 text-center text-xs text-muted-foreground">
              Select or create a WhatsApp Broadcast campaign.
            </div>
          ) : (
            <>
              {/* Campaign Header & Controls */}
              <div className="bento-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-foreground truncate">
                      {selectedCampaign.name}
                    </h3>
                    <StatusDotBadge
                      tone={CAMPAIGN_TONE[selectedCampaign.status] || "neutral"}
                      className="capitalize"
                    >
                      {selectedCampaign.status}
                    </StatusDotBadge>
                    {selectedCampaign.header_type &&
                      selectedCampaign.header_type !== "NONE" && (
                        <Badge variant="outline" className="text-[10px]">
                          {selectedCampaign.header_type} Header
                        </Badge>
                      )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {selectedCampaign.template_name
                      ? `Template: ${selectedCampaign.template_name} (${selectedCampaign.template_language})`
                      : "Custom Broadcast"}{" "}
                    · {selectedCampaign.rate_per_minute} msgs/min
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEnrollOpen(true)}
                    className="h-8 text-xs gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Enroll Leads</span>
                  </Button>

                  {["draft", "paused", "stopped"].includes(selectedCampaign.status) && (
                    <Button
                      type="button"
                      variant="brand"
                      size="sm"
                      disabled={controlling || stats.pending === 0}
                      onClick={() =>
                        handleControl(
                          selectedCampaign.status === "paused" ? "resume" : "start"
                        )
                      }
                      className="h-8 text-xs gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{selectedCampaign.status === "paused" ? "Resume" : "Start"}</span>
                    </Button>
                  )}

                  {selectedCampaign.status === "running" && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={controlling}
                        onClick={() => handleControl("pause")}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={controlling}
                        onClick={() => handleControl("stop")}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Stop</span>
                      </Button>
                    </>
                  )}

                  {stats.failed > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={controlling}
                      onClick={() => handleControl("retry_failed")}
                      className="h-8 text-xs gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry Failed ({stats.failed})</span>
                    </Button>
                  )}

                  <a
                    href={`/api/wa-broadcast/campaigns/${selectedCampaign.id}/export`}
                    className="h-8 px-2.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </a>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={handleDelete}
                    className="text-rose-600 hover:bg-rose-500/10"
                    title="Delete campaign"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              {/* 6-Card KPI Strip */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {[
                  { label: "Total", value: stats.total },
                  { label: "Sent", value: stats.sent },
                  { label: "Delivered", value: stats.delivered },
                  { label: "Read", value: stats.read },
                  { label: "Replied", value: stats.replied },
                  { label: "Failed", value: stats.failed },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-2xl border border-border bg-card px-3 py-2.5"
                  >
                    <div className="text-[11px] text-muted-foreground">{k.label}</div>
                    <div className="text-lg font-bold tabular-nums text-foreground mt-0.5">
                      {k.value.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recipients & Client Responses Table */}
              <div className="rounded-2xl border border-border bg-card overflow-hidden">
                <div className="p-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={recSearch}
                      onChange={(e) => {
                        setRecSearch(e.target.value);
                        setRecPage(1);
                      }}
                      placeholder="Search lead, phone, or client reply..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <select
                    value={recStatus}
                    onChange={(e) => {
                      setRecStatus(e.target.value);
                      setRecPage(1);
                    }}
                    className="h-8 rounded-xl border border-input bg-card px-2.5 text-xs"
                  >
                    <option value="all">All Statuses ({stats.total})</option>
                    <option value="replied">Replied ({stats.replied})</option>
                    <option value="read">Read ({stats.read})</option>
                    <option value="delivered">Delivered ({stats.delivered})</option>
                    <option value="sent">Sent ({stats.sent})</option>
                    <option value="pending">Pending ({stats.pending})</option>
                    <option value="failed">Failed ({stats.failed})</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Lead</th>
                        <th className="py-2 px-3 font-semibold">Phone</th>
                        <th className="py-2 px-3 font-semibold">Status</th>
                        <th className="py-2 px-3 font-semibold">Client Response / Form</th>
                        <th className="py-2 px-3 font-semibold">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {loadingRecs && recipients.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            Loading recipients...
                          </td>
                        </tr>
                      ) : recipients.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            No recipients enrolled yet. Click <strong>Enroll Leads</strong> to add from CRM or CSV.
                          </td>
                        </tr>
                      ) : (
                        recipients.map((r) => (
                          <tr key={r.id} className="hover:bg-muted/30">
                            <td className="py-2.5 px-3 font-medium">
                              {r.lead_id && onSelectLeadById ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectLeadById(r.lead_id!)}
                                  className="text-[var(--brand-orange)] hover:underline font-semibold cursor-pointer text-left"
                                >
                                  {r.lead_name || `Lead #${r.lead_id}`}
                                </button>
                              ) : (
                                <span>{r.lead_name || "Unmatched"}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-muted-foreground">
                              {r.phone}
                            </td>
                            <td className="py-2.5 px-3">
                              <StatusDotBadge
                                tone={REC_TONE[r.status] || "neutral"}
                                className="text-[10px] capitalize"
                              >
                                {r.status}
                              </StatusDotBadge>
                            </td>
                            <td className="py-2.5 px-3 max-w-xs">
                              {r.reply_text ? (
                                <span className="text-foreground font-medium break-words">
                                  {r.reply_text}
                                </span>
                              ) : r.error_message ? (
                                <span className="text-rose-600 text-[11px]">
                                  {r.error_message}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-muted-foreground font-mono text-[11px] tabular-nums">
                              {r.replied_at || r.read_at || r.delivered_at || r.sent_at
                                ? new Date(
                                    r.replied_at ||
                                      r.read_at ||
                                      r.delivered_at ||
                                      r.sent_at ||
                                      r.created_at
                                  ).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })
                                : "Queued"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {recTotal > 25 && (
                  <div className="p-2.5 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page {recPage} of {Math.ceil(recTotal / 25)} ({recTotal.toLocaleString()} total)
                    </span>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={recPage <= 1}
                        onClick={() => setRecPage((p) => p - 1)}
                      >
                        Prev
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={recPage >= Math.ceil(recTotal / 25)}
                        onClick={() => setRecPage((p) => p + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <WaCampaignFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        capabilities={capabilities}
        onCreated={(camp) => {
          fetchCampaigns();
          setSelectedId(camp.id);
        }}
        onShowToast={onShowToast}
      />

      <WaEnrollDialog
        open={enrollOpen}
        onOpenChange={setEnrollOpen}
        campaign={selectedCampaign}
        onEnrolled={() => {
          fetchCampaigns();
          fetchRecipients();
        }}
        onShowToast={onShowToast}
      />
    </div>
  );
}
