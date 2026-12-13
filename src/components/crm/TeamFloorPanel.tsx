"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DailyTarget, PresenceStatus, TeamFloorMember, User } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge, StatusDotTone } from "@/components/ui/StatusDotBadge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Coffee,
  FileText,
  PhoneCall,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Target,
  Users,
} from "lucide-react";

interface TeamFloorPanelProps {
  users: User[];
  currentUser?: User | null;
}

const PRESENCE_META: Record<
  PresenceStatus,
  { label: string; dotClass: string; tone: StatusDotTone; icon: React.ReactNode }
> = {
  available: {
    label: "Available",
    dotClass: "bg-emerald-500",
    tone: "positive",
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  busy: {
    label: "Busy",
    dotClass: "bg-rose-500",
    tone: "danger",
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  break: {
    label: "Break",
    dotClass: "bg-amber-500",
    tone: "warning",
    icon: <Coffee className="h-3 w-3" />,
  },
  wrap_up: {
    label: "Wrap Up / EOD",
    dotClass: "bg-blue-500",
    tone: "info",
    icon: <ClipboardCheck className="h-3 w-3" />,
  },
  offline: {
    label: "Not Checked In",
    dotClass: "bg-slate-400 dark:bg-slate-500",
    tone: "neutral",
    icon: <Clock className="h-3 w-3" />,
  },
};

export function TeamFloorPanel({ users, currentUser }: TeamFloorPanelProps) {
  const [members, setMembers] = useState<TeamFloorMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"attendance" | "cards">("attendance");
  const [teamLeadFilter, setTeamLeadFilter] = useState<string>("all");
  const [eodPreviewMember, setEodPreviewMember] = useState<TeamFloorMember | null>(null);

  // Daily Targets Config Modal
  const [showTargetsModal, setShowTargetsModal] = useState(false);
  const [targetScopeUserId, setTargetScopeUserId] = useState<string>("__default__");
  const [targetForm, setTargetForm] = useState<DailyTarget>({
    user_id: null,
    calls_target: 50,
    connected_target: 15,
    whatsapp_target: 15,
    tasks_target: 5,
    conversions_target: 1,
  });
  const [allTargets, setAllTargets] = useState<{ defaultTarget: DailyTarget; overrides: DailyTarget[] }>({
    defaultTarget: {
      user_id: null,
      calls_target: 50,
      connected_target: 15,
      whatsapp_target: 15,
      tasks_target: 5,
      conversions_target: 1,
    },
    overrides: [],
  });
  const [savingTarget, setSavingTarget] = useState(false);

  const teamLeads = users.filter(
    (u) => u.status === "active" && ["team_lead", "admin", "senior_counselor"].includes(u.role)
  );
  const isAdmin = currentUser?.role === "admin";

  const fetchFloor = useCallback(async () => {
    setLoading(true);
    try {
      const qs = teamLeadFilter !== "all" ? `?team_lead_id=${encodeURIComponent(teamLeadFilter)}` : "";
      const res = await fetch(`/api/daily-ops/floor${qs}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMembers(data.members || []);
      }
    } finally {
      setLoading(false);
    }
  }, [teamLeadFilter]);

  const fetchTargets = useCallback(async () => {
    const res = await fetch("/api/daily-ops/targets", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAllTargets(data);
      setTargetForm(data.defaultTarget);
      setTargetScopeUserId("__default__");
    }
  }, []);

  useEffect(() => {
    fetchFloor();
  }, [fetchFloor]);

  const handleOpenTargets = async () => {
    await fetchTargets();
    setShowTargetsModal(true);
  };

  const handleScopeChange = (val: string) => {
    setTargetScopeUserId(val);
    if (val === "__default__") {
      setTargetForm(allTargets.defaultTarget);
    } else {
      const found = allTargets.overrides.find((o) => o.user_id === val);
      setTargetForm(found ? { ...found } : { ...allTargets.defaultTarget, user_id: val });
    }
  };

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTarget(true);
    try {
      const res = await fetch("/api/daily-ops/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: targetScopeUserId === "__default__" ? null : targetScopeUserId,
          calls_target: Number(targetForm.calls_target),
          connected_target: Number(targetForm.connected_target),
          whatsapp_target: Number(targetForm.whatsapp_target),
          tasks_target: Number(targetForm.tasks_target),
          conversions_target: Number(targetForm.conversions_target),
        }),
      });
      if (res.ok) {
        setShowTargetsModal(false);
        fetchFloor();
      }
    } finally {
      setSavingTarget(false);
    }
  };

  const checkedInCount = members.filter((m) => m.checkin?.checked_in_at).length;
  const availableCount = members.filter((m) => m.checkin?.presence_status === "available").length;
  const overdueTotal = members.reduce((acc, m) => acc + m.tasks.overdue, 0);
  const pendingReviewTotal = members.reduce((acc, m) => acc + m.tasks.pendingReview, 0);
  const eodCount = members.filter((m) => m.checkin?.eod_submitted_at).length;

  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-none space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-[15px] font-semibold text-foreground tracking-tight">
              Live Team Floor & Daily Standup
            </h3>
            <Badge variant="outline" className="text-[10px] bg-muted/60 text-foreground border-border">
              {currentUser?.role === "team_lead" ? "My Team Pod" : "All Teams"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time caller presence, daily quota attainment, task bottlenecks, and EOD check-outs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("attendance")}
              className={`h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                viewMode === "attendance"
                  ? "bg-card text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              Check-In Log
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                viewMode === "cards"
                  ? "bg-card text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              Floor Cards
            </button>
          </div>
          {isAdmin && teamLeads.length > 0 && (
            <select
              value={teamLeadFilter}
              onChange={(e) => setTeamLeadFilter(e.target.value)}
              className="h-8 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground"
            >
              <option value="all">All Team Leads</option>
              {teamLeads.map((tl) => (
                <option key={tl.id} value={tl.id}>
                  Pod: {tl.name}
                </option>
              ))}
              <option value="__unassigned__">Unassigned (Admin)</option>
            </select>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={handleOpenTargets}
            className="h-8 rounded-md border-border text-xs gap-1.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
            Daily Targets
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={fetchFloor}
            disabled={loading}
            className="h-8 rounded-md text-xs gap-1"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-none">
          <div className="text-[11px] font-medium text-muted-foreground">Checked In</div>
          <div className="text-lg font-semibold tabular-nums text-foreground">
            {checkedInCount} <span className="text-xs font-normal text-muted-foreground">/ {members.length}</span>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-none">
          <div className="text-[11px] font-medium text-muted-foreground">Available Now</div>
          <div className="text-lg font-semibold tabular-nums text-foreground">{availableCount}</div>
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-none">
          <div className="text-[11px] font-medium text-muted-foreground">Overdue Tasks</div>
          <div className={`text-lg font-semibold tabular-nums ${overdueTotal > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`}>
            {overdueTotal}
          </div>
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-none">
          <div className="text-[11px] font-medium text-muted-foreground">Pending Sign-off</div>
          <div className="text-lg font-semibold tabular-nums text-foreground">{pendingReviewTotal}</div>
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-none">
          <div className="text-[11px] font-medium text-muted-foreground">EOD Submitted</div>
          <div className="text-lg font-semibold tabular-nums text-foreground">
            {eodCount} <span className="text-xs font-normal text-muted-foreground">/ {members.length}</span>
          </div>
        </div>
      </div>

      {/* Caller Attendance Table OR Floor Cards */}
      {members.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
          <Users className="h-6 w-6 mx-auto mb-1.5 text-muted-foreground/50" />
          No callers found in this team scope yet. Assign callers to a Team Lead below to build pods.
        </div>
      ) : viewMode === "attendance" ? (
        <div className="rounded-lg border border-border overflow-x-auto bg-card shadow-none">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-muted/30 border-b border-border text-xs font-medium text-muted-foreground">
                <th className="py-1.5 px-3 border-r border-border">Staff Member</th>
                <th className="py-1.5 px-3 border-r border-border">Check-In Time</th>
                <th className="py-1.5 px-3 border-r border-border">Live Status</th>
                <th className="py-1.5 px-3 border-r border-border">Morning Message / Focus</th>
                <th className="py-1.5 px-3 border-r border-border">Quota Progress</th>
                <th className="py-1.5 px-3 text-right">EOD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {members.map((m) => {
                const pStatus: PresenceStatus = m.checkin?.presence_status
                  ? m.checkin.presence_status
                  : m.checkin?.checked_in_at
                  ? "available"
                  : "offline";
                const meta = PRESENCE_META[pStatus] || PRESENCE_META.offline;
                const checkinTimeStr = m.checkin?.checked_in_at
                  ? new Date(m.checkin.checked_in_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : null;
                const eodTimeStr = m.checkin?.eod_submitted_at
                  ? new Date(m.checkin.eod_submitted_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : null;

                return (
                  <tr key={m.user.id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-1.5 px-3 border-r border-border">
                      <div className="flex items-center gap-2">
                        <div
                          className="h-7 w-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                          style={{ backgroundColor: m.user.avatar_color || "#4f46e5" }}
                        >
                          {m.user.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-foreground">{m.user.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {m.user.team_lead_name ? `Pod: ${m.user.team_lead_name}` : m.user.role.replace("_", " ")}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-1.5 px-3 border-r border-border whitespace-nowrap">
                      {checkinTimeStr ? (
                        <StatusDotBadge tone="positive" className="text-[11px] font-mono tabular-nums">
                          {checkinTimeStr}
                        </StatusDotBadge>
                      ) : (
                        <Badge variant="outline" className="text-[11px] rounded-md bg-muted/40 text-muted-foreground border-border">
                          Not Checked In
                        </Badge>
                      )}
                    </td>
                    <td className="py-1.5 px-3 border-r border-border whitespace-nowrap">
                      <StatusDotBadge tone={meta.tone} className="text-[11px]">
                        {meta.label}
                      </StatusDotBadge>
                    </td>
                    <td className="py-1.5 px-3 border-r border-border max-w-[260px]">
                      {m.checkin?.morning_focus ? (
                        <span className="text-foreground/90 line-clamp-2">{m.checkin.morning_focus}</span>
                      ) : (
                        <span className="italic text-muted-foreground">No message yet</span>
                      )}
                    </td>
                    <td className="py-1.5 px-3 border-r border-border whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      <span className="font-medium text-foreground">{m.autoStats.callsMade}</span>/{m.target.calls_target} calls ·{" "}
                      <span className="font-medium text-foreground">{m.autoStats.tasksCompleted}</span>/{m.target.tasks_target} tasks
                    </td>
                    <td className="py-1.5 px-3 text-right whitespace-nowrap">
                      {eodTimeStr ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEodPreviewMember(m)}
                          className="h-7 rounded-md border-border text-[11px] gap-1 tabular-nums"
                        >
                          <FileText className="h-3 w-3 text-muted-foreground" />
                          {eodTimeStr}
                        </Button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Pending</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {members.map((m) => {
            const pStatus: PresenceStatus = m.checkin?.checked_in_at
              ? m.checkin.presence_status
              : "offline";
            const meta = PRESENCE_META[pStatus] || PRESENCE_META.offline;
            const callsPct = Math.min(100, Math.round((m.autoStats.callsMade / Math.max(1, m.target.calls_target)) * 100));
            const tasksPct = Math.min(100, Math.round((m.autoStats.tasksCompleted / Math.max(1, m.target.tasks_target)) * 100));

            return (
              <div
                key={m.user.id}
                className="rounded-lg border border-border bg-card shadow-none p-3 space-y-2.5 hover:border-foreground/25 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="relative h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ backgroundColor: m.user.avatar_color || "#4f46e5" }}
                    >
                      {m.user.name.slice(0, 2).toUpperCase()}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-background ${meta.dotClass}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-foreground truncate">{m.user.name}</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {m.user.team_lead_name ? `Pod: ${m.user.team_lead_name}` : m.user.role.replace("_", " ")}
                      </div>
                    </div>
                  </div>
                  <StatusDotBadge tone={meta.tone} className="text-[10px] shrink-0">
                    {meta.label}
                  </StatusDotBadge>
                </div>

                {m.checkin?.morning_focus ? (
                  <div className="rounded-md bg-muted/40 border border-border px-2.5 py-1.5 text-[11px] text-foreground">
                    <span className="font-semibold text-foreground">Focus: </span>
                    {m.checkin.morning_focus}
                  </div>
                ) : (
                  <div className="text-[11px] italic text-muted-foreground">No morning focus set yet</div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground font-medium">Calls Today</span>
                    <span className="font-semibold tabular-nums text-foreground/90">
                      {m.autoStats.callsMade} / {m.target.calls_target} ({callsPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-foreground/80 rounded-full" style={{ width: `${callsPct}%` }} />
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-0.5">
                    <span className="text-muted-foreground font-medium">Tasks Done</span>
                    <span className="font-semibold tabular-nums text-foreground/90">
                      {m.autoStats.tasksCompleted} / {m.target.tasks_target} ({tasksPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-foreground/80 rounded-full" style={{ width: `${tasksPct}%` }} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Badge variant="secondary" className="text-[10px]">
                    {m.autoStats.connectedCalls} Connected
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {m.autoStats.conversions} Converted
                  </Badge>
                  {m.bottlenecks.map((b, i) => (
                    <StatusDotBadge
                      key={i}
                      tone="danger"
                      className="text-[10px]"
                    >
                      {b}
                    </StatusDotBadge>
                  ))}
                </div>

                {m.checkin?.eod_submitted_at && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEodPreviewMember(m)}
                    className="w-full h-7 rounded-md border-border text-[11px] gap-1.5 bg-card"
                  >
                    <FileText className="h-3 w-3 text-muted-foreground" />
                    View EOD Summary
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* EOD Summary Modal */}
      <Dialog open={Boolean(eodPreviewMember)} onOpenChange={(o) => !o && setEodPreviewMember(null)}>
        <DialogContent className="sm:max-w-lg p-0">
          <DialogHeader className="px-6 py-4 border-b border-border/70 bg-muted/25">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Sparkles className="h-4 w-4 text-muted-foreground" />
              EOD Summary — {eodPreviewMember?.user.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Submitted at{" "}
              {eodPreviewMember?.checkin?.eod_submitted_at
                ? new Date(eodPreviewMember.checkin.eod_submitted_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          {eodPreviewMember && (
            <div className="px-6 py-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg bg-muted/30 p-3 text-center border border-border">
                  <div className="text-[11px] text-muted-foreground">Calls</div>
                  <div className="text-lg font-semibold tabular-nums text-foreground mt-0.5">
                    {eodPreviewMember.checkin?.eod_auto_stats?.callsMade ?? eodPreviewMember.autoStats.callsMade}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-center border border-border">
                  <div className="text-[11px] text-muted-foreground">Connected</div>
                  <div className="text-lg font-semibold tabular-nums text-foreground mt-0.5">
                    {eodPreviewMember.checkin?.eod_auto_stats?.connectedCalls ??
                      eodPreviewMember.autoStats.connectedCalls}
                  </div>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-center border border-border">
                  <div className="text-[11px] text-muted-foreground">Tasks Done</div>
                  <div className="text-lg font-semibold tabular-nums text-foreground mt-0.5">
                    {eodPreviewMember.checkin?.eod_auto_stats?.tasksCompleted ??
                      eodPreviewMember.autoStats.tasksCompleted}
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-border p-3 bg-muted/20">
                <div className="font-semibold text-foreground mb-1">Caller Notes</div>
                <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {eodPreviewMember.checkin?.eod_notes || "No notes provided."}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3 bg-muted/40">
                <div className="font-semibold text-foreground mb-1">Blockers / Help Needed</div>
                <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {eodPreviewMember.checkin?.eod_blockers || "None reported."}
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Daily Targets Config Modal */}
      <Dialog open={showTargetsModal} onOpenChange={setShowTargetsModal}>
        <DialogContent className="sm:max-w-md p-0">
          <DialogHeader className="px-6 py-4 border-b border-border/70 bg-muted/25">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Target className="h-4 w-4 text-muted-foreground" />
              Configure Daily Quotas & Targets
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Set the team-wide daily baseline or override targets for a specific caller.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTargets}>
            <div className="px-6 py-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="block font-semibold text-foreground">Target Scope</label>
                <select
                  value={targetScopeUserId}
                  onChange={(e) => handleScopeChange(e.target.value)}
                  className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                >
                  <option value="__default__">Team-Wide Default (All Callers)</option>
                  {users
                    .filter((u) => u.status === "active" && u.role !== "admin")
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        Override: {u.name} ({u.role.replace("_", " ")})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-medium text-muted-foreground">Calls / Day</label>
                  <Input
                    type="number"
                    min={1}
                    className="h-8 rounded-md border-border tabular-nums"
                    value={targetForm.calls_target}
                    onChange={(e) => setTargetForm({ ...targetForm, calls_target: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-muted-foreground">Connected Calls</label>
                  <Input
                    type="number"
                    min={0}
                    className="h-8 rounded-md border-border tabular-nums"
                    value={targetForm.connected_target}
                    onChange={(e) => setTargetForm({ ...targetForm, connected_target: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-muted-foreground">WhatsApp Sent</label>
                  <Input
                    type="number"
                    min={0}
                    className="h-8 rounded-md border-border tabular-nums"
                    value={targetForm.whatsapp_target}
                    onChange={(e) => setTargetForm({ ...targetForm, whatsapp_target: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-muted-foreground">Work Tasks Done</label>
                  <Input
                    type="number"
                    min={1}
                    className="h-8 rounded-md border-border tabular-nums"
                    value={targetForm.tasks_target}
                    onChange={(e) => setTargetForm({ ...targetForm, tasks_target: Number(e.target.value) })}
                  />
                </div>
                <div className="col-span-2 space-y-1">
                  <label className="block font-medium text-muted-foreground">Admissions / Conversions</label>
                  <Input
                    type="number"
                    min={0}
                    className="h-8 rounded-md border-border tabular-nums"
                    value={targetForm.conversions_target}
                    onChange={(e) => setTargetForm({ ...targetForm, conversions_target: Number(e.target.value) })}
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-border bg-muted/20 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" className="h-8 px-3 rounded-md border-border" onClick={() => setShowTargetsModal(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" className="h-8 px-4 rounded-md" disabled={savingTarget}>
                {savingTarget ? "Saving..." : "Save Targets"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
