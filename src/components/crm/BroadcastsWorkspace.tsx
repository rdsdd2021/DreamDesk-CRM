"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BroadcastActionButton,
  BroadcastActionVariant,
  BroadcastRecipientRecord,
  BroadcastRecord,
  BroadcastTargetType,
  TaskPriority,
  User,
} from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VoiceBroadcastPanel } from "@/components/voice-broadcast/VoiceBroadcastPanel";
import { WaBroadcastPanel } from "@/components/wa-broadcast/WaBroadcastPanel";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Megaphone,
  MessageSquare,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";

interface BroadcastsWorkspaceProps {
  currentUser: User | null;
  onShowToast?: (text: string, type: "success" | "error") => void;
  onSelectLeadById?: (leadId: number) => void;
  onOpenWhatsAppSetup?: () => void;
}

const ROLE_OPTIONS: { value: string; label: string }[] = [
  { value: "counselor", label: "Counselor" },
  { value: "senior_counselor", label: "Senior Counselor" },
  { value: "telecaller", label: "Telecaller" },
  { value: "team_lead", label: "Team Lead" },
  { value: "admin", label: "Admin" },
  { value: "viewer", label: "Viewer" },
];

const BUTTON_PRESETS: BroadcastActionButton[] = [
  { id: "acknowledge", label: "Acknowledge", variant: "success" },
  { id: "on_it", label: "On It", variant: "primary" },
  { id: "need_help", label: "Need Help", variant: "warning" },
  { id: "cannot_attend", label: "Cannot Attend", variant: "danger" },
];

const VARIANT_CLASSES: Record<BroadcastActionVariant, string> = {
  primary: "bg-primary text-primary-foreground border-primary",
  secondary: "bg-muted text-foreground border-border",
  success: "bg-muted text-foreground border-border/80",
  warning: "bg-muted text-foreground border-border/80",
  danger: "bg-rose-600 text-white border-rose-600",
};

export function BroadcastsWorkspace({
  currentUser,
  onShowToast,
  onSelectLeadById,
  onOpenWhatsAppSetup,
}: BroadcastsWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<"team" | "voice" | "whatsapp">("team");
  const [waConfigured, setWaConfigured] = useState<boolean>(false);

  useEffect(() => {
    fetch("/api/wa-broadcast/campaigns", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.capabilities?.configured) setWaConfigured(true);
      })
      .catch(() => {});
  }, []);
  const [broadcasts, setBroadcasts] = useState<BroadcastRecord[]>([]);
  const [eligibleUsers, setEligibleUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  // Composer State
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [targetType, setTargetType] = useState<BroadcastTargetType>("all");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [actionButtons, setActionButtons] = useState<BroadcastActionButton[]>([
    { id: "acknowledge", label: "Acknowledge", variant: "success" },
  ]);
  const [newBtnLabel, setNewBtnLabel] = useState("");
  const [newBtnVariant, setNewBtnVariant] = useState<BroadcastActionVariant>("primary");
  const [requireAck, setRequireAck] = useState(false);

  // Inline Audit Accordion State
  const [expandedAuditId, setExpandedAuditId] = useState<number | null>(null);
  const [auditLoadingId, setAuditLoadingId] = useState<number | null>(null);
  const [auditCache, setAuditCache] = useState<
    Record<
      number,
      {
        broadcast: BroadcastRecord;
        recipients: BroadcastRecipientRecord[];
      }
    >
  >({});

  const loadBroadcasts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/broadcasts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setBroadcasts(data.broadcasts || []);
        setEligibleUsers(data.eligibleRecipients || []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBroadcasts();
  }, [loadBroadcasts]);

  const availableRoles = useMemo(() => {
    const present = new Set(eligibleUsers.map((u) => u.role));
    return ROLE_OPTIONS.filter((r) => present.has(r.value as any));
  }, [eligibleUsers]);

  const previewRecipientCount = useMemo(() => {
    if (targetType === "all") return eligibleUsers.length;
    if (targetType === "roles") {
      const set = new Set(selectedRoles);
      return eligibleUsers.filter((u) => set.has(u.role)).length;
    }
    const set = new Set(selectedUserIds);
    return eligibleUsers.filter((u) => set.has(u.id)).length;
  }, [eligibleUsers, targetType, selectedRoles, selectedUserIds]);

  const toggleRole = (role: string) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const toggleUser = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleAddButton = () => {
    const clean = newBtnLabel.trim();
    if (!clean || actionButtons.length >= 6) return;
    const id =
      clean
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "") || `action_${Date.now()}`;
    setActionButtons((prev) => [
      ...prev,
      { id: prev.some((b) => b.id === id) ? `${id}_${prev.length + 1}` : id, label: clean, variant: newBtnVariant },
    ]);
    setNewBtnLabel("");
  };

  const handleAddPreset = (preset: BroadcastActionButton) => {
    if (actionButtons.length >= 6) return;
    if (actionButtons.some((b) => b.label.toLowerCase() === preset.label.toLowerCase())) return;
    setActionButtons((prev) => [...prev, preset]);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      onShowToast?.("Title and message are required.", "error");
      return;
    }
    if (previewRecipientCount === 0) {
      onShowToast?.("Select at least one recipient.", "error");
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/broadcasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          priority,
          target_type: targetType,
          target_values: targetType === "roles" ? selectedRoles : targetType === "users" ? selectedUserIds : [],
          action_buttons: actionButtons,
          require_ack: requireAck && actionButtons.length > 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to send broadcast");
      }

      onShowToast?.(`Broadcast sent to ${data.broadcast?.total_recipients || previewRecipientCount} user(s)`, "success");
      setTitle("");
      setMessage("");
      setRequireAck(false);
      await loadBroadcasts();
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to send broadcast", "error");
    } finally {
      setSending(false);
    }
  };

  const toggleAudit = async (broadcastId: number) => {
    if (expandedAuditId === broadcastId) {
      setExpandedAuditId(null);
      return;
    }
    setExpandedAuditId(broadcastId);
    if (auditCache[broadcastId]) return;
    setAuditLoadingId(broadcastId);
    try {
      const res = await fetch(`/api/broadcasts/${broadcastId}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAuditCache((prev) => ({ ...prev, [broadcastId]: data }));
      }
    } finally {
      setAuditLoadingId(null);
    }
  };

  return (
    <div className="p-3 sm:p-4 max-w-7xl mx-auto space-y-3">
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab((v as "team" | "voice" | "whatsapp") || "team")}>
        <div className="flex items-center justify-between border-b border-border pb-2">
          <TabsList variant="line" className="h-8">
            <TabsTrigger value="team" className="text-xs px-3 gap-1.5 cursor-pointer">
              <Megaphone className="w-3.5 h-3.5" />
              <span>Team Alerts</span>
            </TabsTrigger>
            <TabsTrigger value="voice" className="text-xs px-3 gap-1.5 cursor-pointer">
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Voice / IVR Broadcasts</span>
            </TabsTrigger>
            {waConfigured && (
              <TabsTrigger value="whatsapp" className="text-xs px-3 gap-1.5 cursor-pointer">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                <span>WhatsApp Broadcasts</span>
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        <TabsContent value="team" className="space-y-3 pt-1">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Megaphone className="w-4 h-4 text-muted-foreground shrink-0" />
          <h2 className="text-base font-bold text-foreground truncate">Broadcast & Action Alerts</h2>
          <span className="hidden md:inline text-xs text-muted-foreground truncate">
            ·{" "}
            {currentUser?.role === "team_lead"
              ? "Team pod announcements & response tracking"
              : "Targeted announcements & action prompts across web & Android"}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={loadBroadcasts} disabled={loading} className="h-7 gap-1.5 text-xs shrink-0">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Composer Card */}
        <form
          onSubmit={handleSend}
          className="lg:col-span-5 bg-card border border-border rounded-lg p-3.5 space-y-2.5 shadow-none"
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-foreground">Compose Broadcast</span>
            <Badge variant="outline" className="text-[11px] font-semibold bg-muted text-muted-foreground border-border/80">
              {previewRecipientCount} recipient{previewRecipientCount === 1 ? "" : "s"}
            </Badge>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">Title *</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Urgent: Evening Calling Sprint at 5 PM"
              className="h-8 text-xs rounded-md border-border"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">Message *</label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write clear instructions for your team..."
              className="w-full rounded-md border border-border bg-background p-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring/30 resize-y"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground">Target Audience</label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as BroadcastTargetType)}
                className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs"
              >
                <option value="all">
                  {currentUser?.role === "team_lead" ? "All My Team Pod" : "All Active Users"}
                </option>
                <option value="roles">Specific User Type / Role</option>
                <option value="users">Specific User(s)</option>
              </select>
            </div>
          </div>

          {targetType === "roles" && (
            <div className="space-y-1 p-2.5 rounded-lg bg-muted/30 border border-border/60">
              <div className="text-[11px] font-semibold text-muted-foreground">Select Roles</div>
              <div className="flex flex-wrap gap-1">
                {availableRoles.map((r) => {
                  const active = selectedRoles.includes(r.value);
                  return (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => toggleRole(r.value)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                        active
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-foreground border-border hover:bg-muted"
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {targetType === "users" && (
            <div className="space-y-1 p-2.5 rounded-lg bg-muted/30 border border-border/60 max-h-32 overflow-y-auto">
              <div className="text-[11px] font-semibold text-muted-foreground">Select Users</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {eligibleUsers.map((u) => {
                  const active = selectedUserIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleUser(u.id)}
                      className={`px-2 py-1 rounded-md text-left text-[11px] border cursor-pointer flex items-center justify-between gap-1 ${
                        active
                          ? "bg-muted text-foreground border-foreground/30 font-semibold"
                          : "bg-background text-foreground border-border hover:bg-muted"
                      }`}
                    >
                      <span className="truncate">{u.name}</span>
                      <span className="text-[10px] text-muted-foreground capitalize shrink-0">
                        {u.role.replace("_", " ")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Dynamic Action Buttons Builder */}
          <div className="space-y-2 p-2.5 rounded-lg bg-muted/20 border border-border/60">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-foreground">
                Action Buttons ({actionButtons.length}/6)
              </label>
              <span className="text-[10px] text-muted-foreground">Single-click tracked</span>
            </div>

            {actionButtons.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {actionButtons.map((btn) => (
                  <span
                    key={btn.id}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${VARIANT_CLASSES[btn.variant]}`}
                  >
                    <span>{btn.label}</span>
                    <button
                      type="button"
                      onClick={() => setActionButtons((prev) => prev.filter((b) => b.id !== btn.id))}
                      className="opacity-80 hover:opacity-100 cursor-pointer"
                      title="Remove button"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <Input
                value={newBtnLabel}
                onChange={(e) => setNewBtnLabel(e.target.value)}
                placeholder="Custom button label..."
                className="h-7 text-xs flex-1"
              />
              <select
                value={newBtnVariant}
                onChange={(e) => setNewBtnVariant(e.target.value as BroadcastActionVariant)}
                className="h-7 rounded-md border border-border bg-background px-1.5 text-[11px]"
              >
                <option value="primary">Primary</option>
                <option value="success">Success</option>
                <option value="warning">Warning</option>
                <option value="danger">Danger</option>
                <option value="secondary">Neutral</option>
              </select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddButton}
                disabled={!newBtnLabel.trim() || actionButtons.length >= 6}
                className="h-7 px-2 text-xs gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-muted-foreground font-medium">Presets:</span>
              {BUTTON_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddPreset(p)}
                  className="text-[10px] px-1.5 py-0.5 rounded border border-border bg-background hover:bg-muted text-foreground cursor-pointer"
                >
                  + {p.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-[11px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={requireAck}
              onChange={(e) => setRequireAck(e.target.checked)}
              disabled={actionButtons.length === 0}
              className="rounded border-border"
            />
            <span className="font-medium text-foreground">
              Require acknowledgement popup until recipient clicks an action
            </span>
          </label>

          <Button
            type="submit"
            disabled={sending || previewRecipientCount === 0}
            className="w-full h-8 text-xs font-semibold gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? "Sending Broadcast..." : `Send Broadcast (${previewRecipientCount})`}</span>
          </Button>
        </form>

        {/* Broadcast History & Inline Audit Accordion */}
        <div className="lg:col-span-7 bg-card border border-border rounded-lg p-3.5 space-y-2.5 shadow-none">
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-foreground">Broadcast History & Audit</span>
            <span className="text-[11px] text-muted-foreground">{broadcasts.length} recorded</span>
          </div>

          {broadcasts.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground space-y-1">
              <Megaphone className="w-7 h-7 text-muted-foreground/30 mx-auto" />
              <p className="font-semibold text-foreground">No broadcasts sent yet</p>
              <p>Use the composer to send your first team or role broadcast.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {broadcasts.map((b) => {
                const isExpanded = expandedAuditId === b.id;
                const detail = auditCache[b.id];
                const isLoadingDetail = auditLoadingId === b.id;

                return (
                  <div
                    key={b.id}
                    className="rounded-lg border border-border/70 bg-muted/15 overflow-hidden"
                  >
                    <div className="p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-foreground">{b.title}</span>
                            <StatusDotBadge
                              tone={
                                b.priority === "urgent"
                                  ? "danger"
                                  : b.priority === "high"
                                  ? "warning"
                                  : "neutral"
                              }
                              className="text-[10px] py-0 capitalize"
                            >
                              {b.priority}
                            </StatusDotBadge>
                            {b.require_ack && (
                              <Badge variant="destructive" className="text-[10px] py-0 gap-1">
                                <ShieldAlert className="w-2.5 h-2.5" />
                                <span>Ack Required</span>
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{b.message}</p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => toggleAudit(b.id)}
                          className="h-7 px-2 text-[11px] gap-1 shrink-0 cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3 h-3 text-primary" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )}
                          <span>{isExpanded ? "Hide Audit" : "Audit"}</span>
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/50 text-[11px] text-muted-foreground">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            <span>
                              {b.read_count ?? 0}/{b.total_recipients} read
                            </span>
                          </span>
                          <span className="flex items-center gap-1 text-foreground font-medium">
                            <CheckCircle2 className="w-3 h-3 text-muted-foreground" />
                            <span>
                              {b.responded_count ?? 0}/{b.total_recipients} responded
                            </span>
                          </span>
                          {b.action_breakdown &&
                            Object.entries(b.action_breakdown).map(([label, count]) => (
                              <Badge key={label} variant="outline" className="text-[10px] py-0 bg-background">
                                {label}: {count}
                              </Badge>
                            ))}
                        </div>
                        <span className="flex items-center gap-1 font-mono text-[10px]">
                          <Clock className="w-3 h-3" />
                          {new Date(b.created_at).toLocaleString("en-IN", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                          {" · "}
                          {b.created_by_name}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-border/60 bg-background/70">
                        {isLoadingDetail && !detail ? (
                          <div className="p-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Loading recipient audit...</span>
                          </div>
                        ) : detail ? (
                          <div className="overflow-x-auto max-h-64 overflow-y-auto">
                            <table className="w-full text-[13px] border-collapse">
                              <thead className="bg-muted/40 text-xs font-medium text-muted-foreground border-b border-border">
                                <tr>
                                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Recipient</th>
                                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Role</th>
                                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Read At</th>
                                  <th className="text-left px-3 py-1.5 border-r border-border font-medium">Response</th>
                                  <th className="text-left px-3 py-1.5 font-medium">Responded At</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {detail.recipients.map((r) => (
                                  <tr key={r.id} className="hover:bg-muted/20">
                                    <td className="px-3 py-1.5 border-r border-border font-medium text-foreground">
                                      <div>{r.user_name}</div>
                                      <div className="text-[11px] text-muted-foreground">{r.user_email}</div>
                                    </td>
                                    <td className="px-3 py-1.5 border-r border-border capitalize text-muted-foreground">
                                      {r.user_role.replace("_", " ")}
                                    </td>
                                    <td className="px-3 py-1.5 border-r border-border text-muted-foreground tabular-nums">
                                      {r.read_at
                                        ? new Date(r.read_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })
                                        : "Unread"}
                                    </td>
                                    <td className="px-3 py-1.5 border-r border-border">
                                      {r.response_action_label ? (
                                        <StatusDotBadge tone="positive" className="text-[11px] py-0">
                                          {r.response_action_label}
                                        </StatusDotBadge>
                                      ) : (
                                        <span className="text-muted-foreground italic">Pending</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-1.5 text-muted-foreground tabular-nums">
                                      {r.responded_at
                                        ? new Date(r.responded_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })
                                        : "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="p-3 text-xs text-muted-foreground text-center">
                            Unable to load recipient details.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
        </TabsContent>

        <TabsContent value="voice" className="pt-1">
          <VoiceBroadcastPanel currentUser={currentUser} onShowToast={onShowToast} />
        </TabsContent>

        {waConfigured && (
          <TabsContent value="whatsapp" className="pt-1">
            <WaBroadcastPanel
              currentUser={currentUser}
              onShowToast={(msg, tp) => onShowToast?.(msg, tp || "success")}
              onSelectLeadById={onSelectLeadById}
              onOpenWhatsAppSetup={onOpenWhatsAppSetup}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
